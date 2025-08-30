import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { body, param, query, validationResult } from 'express-validator';
// Regular user auth middleware - only used for admin endpoints like /register
import { authenticate } from '../middleware/auth';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { emailService } from '../services/email-service';
import { notificationService } from '../services/notification-service';
import { settingsService } from '../services/settings-service';
import rateLimit from '../middleware/rate-limit';
import Redis from 'ioredis';

// Initialize Redis for session management
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

const router = Router();
// Using singleton prisma instance from lib/prisma

// Test route to verify router is working
router.get('/test', (req, res) => {
  console.log('[CUSTOMER-PORTAL] Test route hit!');
  res.json({ message: 'Customer portal router is working!', timestamp: new Date().toISOString() });
});

// Customer authentication middleware with Redis session management
const authenticateCustomer = async (req: any, res: any, next: any) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ error: 'Access denied. No token provided.' });
    }

    const decoded = jwt.verify(token, process.env.CUSTOMER_JWT_SECRET || process.env.NEXTAUTH_SECRET) as any;
    
    // Check Redis session first for performance
    const sessionKey = `customer_session:${decoded.customerId}:${token}`;
    const sessionData = await redis.get(sessionKey);
    
    let customer;
    if (sessionData) {
      // Session exists in Redis, extend it
      await redis.expire(sessionKey, 24 * 60 * 60); // Extend by 24 hours
      
      // Get customer data (could be cached or from DB)
      customer = await prisma.customer.findUnique({
        where: { id: decoded.customerId },
        include: {
          projects: {
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                  startDate: true,
                  endDate: true
                }
              }
            }
          }
        }
      });
    } else {
      // Session not in Redis, verify against database
      const dbSession = await prisma.customerPortalSession.findFirst({
        where: {
          customerId: decoded.customerId,
          isActive: true
        },
        include: {
          customer: {
            include: {
              projects: {
                include: {
                  project: {
                    select: {
                      id: true,
                      name: true,
                      status: true,
                      startDate: true,
                      endDate: true
                    }
                  }
                }
              }
            }
          }
        }
      });
      
      if (!dbSession) {
        return res.status(401).json({ error: 'Session expired or invalid' });
      }
      
      customer = dbSession.customer;
      
      // Restore session to Redis
      await redis.setex(sessionKey, 24 * 60 * 60, JSON.stringify({
        customerId: customer.id,
        sessionToken: dbSession.sessionToken,
        lastActivity: new Date().toISOString(),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }));
    }

    if (!customer || !customer.isPortalEnabled) {
      return res.status(401).json({ error: 'Customer not found or portal access disabled' });
    }

    // Check if email is verified for certain operations
    if (!customer.emailVerifiedAt && req.path !== '/verify-email' && req.path !== '/resend-verification') {
      return res.status(403).json({ 
        error: 'Email verification required', 
        requiresVerification: true 
      });
    }

    req.customer = customer;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    if (error.name === 'TokenExpiredError') {
      res.status(401).json({ error: 'Token expired' });
    } else {
      res.status(400).json({ error: 'Invalid token' });
    }
  }
};

// POST /api/customer-portal/register
// Register a new customer for portal access
router.post('/register',
  authenticate, // Admin/Manager only
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('firstName').notEmpty().withMessage('First name is required'),
    body('lastName').notEmpty().withMessage('Last name is required'),
    body('phone').optional().isString(),
    body('company').optional().isString(),
    body('password').optional().isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, firstName, lastName, phone, company, password } = req.body;

      // Check if customer already exists
      const existingCustomer = await prisma.customer.findUnique({
        where: { email }
      });

      if (existingCustomer) {
        return res.status(400).json({ error: 'Customer already exists with this email' });
      }

      // Hash password if provided
      let passwordHash;
      if (password) {
        passwordHash = await bcrypt.hash(password, 10);
      }

      const customer = await prisma.customer.create({
        data: {
          email,
          firstName,
          lastName,
          phone,
          company,
          passwordHash,
          isPortalEnabled: false, // Disabled until email is verified
          emailVerifiedAt: null
        }
      });

      // Send email verification if password was provided
      let emailSent = false;
      if (passwordHash) {
        emailSent = await emailService.sendEmailVerification(email, firstName);
      } else {
        // Send welcome email with temporary password setup link
        const tempPassword = crypto.randomBytes(8).toString('hex');
        const tempPasswordHash = await bcrypt.hash(tempPassword, 10);
        
        await prisma.customer.update({
          where: { id: customer.id },
          data: { passwordHash: tempPasswordHash }
        });
        
        emailSent = await emailService.sendWelcomeEmail(email, firstName, tempPassword);
      }

      // Remove password hash from response
      const { passwordHash: _, ...customerResponse } = customer;

      res.status(201).json({
        message: passwordHash ? 
          'Customer registered successfully. Please check your email for verification.' :
          'Customer registered successfully. Welcome email sent with login credentials.',
        customer: customerResponse,
        emailSent,
        requiresVerification: !customer.emailVerifiedAt
      });
    } catch (error) {
      console.error('Error registering customer:', error);
      res.status(500).json({ error: 'Failed to register customer' });
    }
  }
);

// POST /api/customer-portal/login
// Customer login
router.post('/login',
  rateLimit.sensitiveOperationsRateLimit,
  rateLimit.rateLimitLogger,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required')
  ],
  async (req, res) => {
    console.log('[CUSTOMER-PORTAL] Login request received:', req.body?.email);
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, password } = req.body;

      const customer = await prisma.customer.findUnique({
        where: { email },
        include: {
          projects: {
            where: { isActive: true },
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                  startDate: true,
                  endDate: true
                }
              }
            }
          }
        }
      });

      if (!customer || !customer.isPortalEnabled) {
        return res.status(401).json({ error: 'Invalid credentials or portal access disabled' });
      }

      if (!customer.passwordHash) {
        return res.status(401).json({ error: 'Password not set. Please contact support.' });
      }

      const isPasswordValid = await bcrypt.compare(password, customer.passwordHash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Generate JWT token
      const token = jwt.sign(
        { customerId: customer.id, email: customer.email },
        process.env.CUSTOMER_JWT_SECRET || process.env.NEXTAUTH_SECRET,
        { expiresIn: '7d' }
      );

      // Create portal session
      const sessionToken = crypto.randomBytes(32).toString('hex');
      await prisma.customerPortalSession.create({
        data: {
          customerId: customer.id,
          sessionToken,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          isActive: true
        }
      });

      // Store session in Redis for fast lookup (24 hours)
      const sessionKey = `customer_session:${customer.id}:${token}`;
      await redis.setex(sessionKey, 24 * 60 * 60, JSON.stringify({
        customerId: customer.id,
        sessionToken,
        loginTime: new Date().toISOString(),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }));

      // Update last login
      await prisma.customer.update({
        where: { id: customer.id },
        data: { lastLoginAt: new Date() }
      });

      // Log login activity
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: sessionToken,
          customerId: customer.id,
          activityType: 'LOGIN',
          description: 'Customer logged in'
        }
      });

      const { passwordHash: _, ...customerResponse } = customer;

      res.json({
        message: 'Login successful',
        token,
        customer: customerResponse
      });
    } catch (error) {
      console.error('Error during customer login:', error);
      res.status(500).json({ error: 'Login failed' });
    }
  }
);

// GET /api/customer-portal/projects
// Get customer projects
router.get('/projects', 
  authenticateCustomer, 
  rateLimit.customerOperationsRateLimit, 
  async (req, res) => {
  try {
    const customerId = req.customer.id;

    // Get active projects with progress
    const customerProjects = await prisma.customerProject.findMany({
      where: {
        customerId,
        isActive: true
      },
      include: {
        project: {
          include: {
            documents: {
              where: { isVisibleToCustomer: true },
              orderBy: { createdAt: 'desc' },
              take: 5
            },
            qaEntries: {
              include: {
                photos: true
              },
              orderBy: { createdAt: 'desc' },
              take: 3
            }
          }
        }
      }
    });

    const projects = customerProjects.map(cp => {
      // Calculate progress based on existing data
      const now = new Date();
      const start = cp.project.startDate ? new Date(cp.project.startDate) : now;
      const end = cp.project.endDate ? new Date(cp.project.endDate) : now;
      const totalDays = Math.max(1, (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      const elapsedDays = Math.max(0, (now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      const calculatedProgress = Math.min(100, Math.max(0, (elapsedDays / totalDays) * 100));

      return {
        id: cp.project.id,
        name: cp.project.name,
        description: cp.project.description || '',
        status: cp.project.status,
        startDate: cp.project.startDate?.toISOString() || '',
        endDate: cp.project.endDate?.toISOString() || '',
        progressPercent: calculatedProgress,
        
        // Use project milestones based on status
        milestones: [
          {
            id: 'planning',
            name: 'Project Planning',
            status: cp.project.status === 'PLANNING' ? 'active' : 
                   ['IN_PROGRESS', 'COMPLETED', 'CLOSED'].includes(cp.project.status) ? 'completed' : 'pending',
            progressPercent: ['IN_PROGRESS', 'COMPLETED', 'CLOSED'].includes(cp.project.status) ? 100 : 
                           cp.project.status === 'PLANNING' ? 50 : 0,
            targetDate: cp.project.startDate?.toISOString()
          },
          {
            id: 'in_progress',
            name: 'In Progress',
            status: cp.project.status === 'IN_PROGRESS' ? 'active' : 
                   ['COMPLETED', 'CLOSED'].includes(cp.project.status) ? 'completed' : 'pending',
            progressPercent: ['COMPLETED', 'CLOSED'].includes(cp.project.status) ? 100 : 
                           cp.project.status === 'IN_PROGRESS' ? calculatedProgress : 0,
            targetDate: cp.project.endDate?.toISOString()
          },
          {
            id: 'completion',
            name: 'Project Completion',
            status: ['COMPLETED', 'CLOSED'].includes(cp.project.status) ? 'completed' : 'pending',
            progressPercent: ['COMPLETED', 'CLOSED'].includes(cp.project.status) ? 100 : 0,
            targetDate: cp.project.endDate?.toISOString()
          }
        ],
        
        // Convert QA entries to progress updates with proper photo handling
        progressUpdates: cp.project.qaEntries.map(qa => ({
          id: qa.id,
          title: `Quality Check - ${qa.type}`,
          description: qa.observations || 'Quality assurance check completed',
          createdAt: qa.createdAt.toISOString(),
          photos: qa.photos.map(photo => ({
            id: photo.id,
            filename: photo.filename,
            url: `/api/qa/photos/${photo.id}/url`,
            thumbnailUrl: `/api/qa/photos/${photo.id}/url?size=thumbnail`,
            originalName: photo.originalName,
            fileSize: photo.fileSize,
            mimeType: photo.mimeType,
            uploadedAt: photo.createdAt.toISOString()
          }))
        })),
        
        // Convert documents to messages format for now
        messages: cp.project.documents.slice(0, 3).map(doc => ({
          id: doc.id,
          content: `Document uploaded: ${doc.filename}`,
          isRead: true,
          createdAt: doc.createdAt.toISOString()
        }))
      };
    });

    res.json({ projects });
  } catch (error) {
    console.error('Error fetching customer projects:', error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// GET /api/customer-portal/dashboard
// Get customer dashboard data
router.get('/dashboard', authenticateCustomer, async (req, res) => {
  try {
    const customerId = req.customer.id;

    // Get active projects with progress (dashboard)
    const projects = await prisma.customerProject.findMany({
      where: {
        customerId,
        isActive: true
      },
      include: {
        project: true
      }
    });

    // Get recent notifications
    const notifications = await prisma.customerNotification.findMany({
      where: {
        customerId,
        isRead: false
      },
      orderBy: { createdAt: 'desc' },
      take: 5
    });

    // Get unread message count
    const unreadMessages = await prisma.projectMessage.count({
      where: {
        senderType: 'TEAM_MEMBER',
        project: {
          customers: {
            some: { customerId }
          }
        },
        isRead: false
      }
    });

    res.json({
      projects: projects.map(cp => ({
        id: cp.project.id,
        name: cp.project.name,
        status: cp.project.status,
        progressPercent: cp.project.progressPercent || 0
      })),
      notifications,
      unreadMessages,
      totalProjects: projects.length
    });
  } catch (error) {
    console.error('Error fetching dashboard:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
});

// GET /api/customer-portal/projects/:projectId
// Get detailed project information
router.get('/projects/:projectId',
  authenticateCustomer,
  [param('projectId').isString().notEmpty()],
  async (req, res) => {
    try {
      const { projectId } = req.params;
      const customerId = req.customer.id;

      // Verify customer has access to this project
      const customerProject = await prisma.customerProject.findFirst({
        where: {
          customerId,
          projectId,
          isActive: true
        }
      });

      if (!customerProject) {
        return res.status(403).json({ error: 'Access denied to this project' });
      }

      const project = await prisma.project.findUnique({
        where: { id: projectId },
        include: {
          documents: {
            where: {
              // Only show documents based on customer permissions
              status: 'COMPLETED',
              isVisibleToCustomer: true
            },
            select: {
              id: true,
              filename: true,
              originalName: true,
              mimeType: true,
              fileSize: true,
              createdAt: true
            }
          },
          qaEntries: {
            include: {
              photos: true
            },
            orderBy: { createdAt: 'desc' },
            take: 10
          }
        }
      });

      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // Log project view activity
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: req.customer.portalSessions[0]?.sessionToken || 'unknown',
          customerId,
          projectId,
          activityType: 'VIEW_PROJECT',
          description: `Viewed project: ${project.name}`
        }
      });

      res.json({
        ...project,
        permissions: {
          canViewProgress: customerProject.canViewProgress,
          canViewDocuments: customerProject.canViewDocuments,
          canViewInvoices: customerProject.canViewInvoices,
          canMessage: customerProject.canMessage,
          canSchedule: customerProject.canSchedule
        }
      });
    } catch (error) {
      console.error('Error fetching project:', error);
      res.status(500).json({ error: 'Failed to fetch project details' });
    }
  }
);

// GET /api/customer-portal/messages
// Get all customer messages
router.get('/messages',
  authenticateCustomer,
  [
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    query('projectId').optional().isString()
  ],
  async (req, res) => {
    try {
      const { limit = 20, offset = 0, projectId } = req.query;
      const customerId = req.customer.id;

      const whereClause: any = {
        project: {
          customers: {
            some: { customerId, isActive: true }
          }
        }
      };

      if (projectId) {
        whereClause.projectId = projectId as string;
      }

      const messages = await prisma.projectMessage.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        skip: Number(offset),
        include: {
          senderUser: {
            select: { name: true, email: true }
          },
          senderCustomer: {
            select: { firstName: true, lastName: true, email: true }
          },
          project: {
            select: { name: true }
          },
          replies: {
            include: {
              senderUser: { select: { name: true, email: true } },
              senderCustomer: { select: { firstName: true, lastName: true, email: true } }
            }
          }
        }
      });

      const formattedMessages = messages.map(msg => ({
        id: msg.id,
        subject: msg.subject,
        content: msg.content,
        senderId: msg.senderUserId || msg.senderCustomerId,
        senderName: msg.senderUser?.name || `${msg.senderCustomer?.firstName} ${msg.senderCustomer?.lastName}`,
        isRead: msg.isRead,
        createdAt: msg.createdAt.toISOString(),
        projectId: msg.projectId,
        projectName: msg.project?.name,
        replies: msg.replies
      }));

      res.json({ messages: formattedMessages });
    } catch (error) {
      console.error('Error fetching messages:', error);
      res.status(500).json({ error: 'Failed to fetch messages' });
    }
  }
);

// POST /api/customer-portal/messages
// Send a message
router.post('/messages',
  authenticateCustomer,
  rateLimit.messageSendingRateLimit,
  [
    body('content').notEmpty().withMessage('Message content is required'),
    body('subject').optional().isString(),
    body('projectId').optional().isString(),
    body('priority').optional().isIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { content, subject, projectId, priority = 'NORMAL' } = req.body;
      const customerId = req.customer.id;

      // If projectId provided, verify access
      if (projectId) {
        const customerProject = await prisma.customerProject.findFirst({
          where: { customerId, projectId, isActive: true }
        });

        if (!customerProject) {
          return res.status(403).json({ error: 'Access denied to this project' });
        }
      }

      const message = await prisma.projectMessage.create({
        data: {
          projectId,
          content,
          subject,
          messageType: 'GENERAL',
          priority,
          senderType: 'CUSTOMER',
          senderCustomerId: customerId,
          senderName: `${req.customer.firstName} ${req.customer.lastName}`,
          senderEmail: req.customer.email,
          threadId: crypto.randomUUID()
        },
        include: {
          senderCustomer: {
            select: { firstName: true, lastName: true, email: true }
          }
        }
      });

      res.status(201).json(message);
    } catch (error) {
      console.error('Error sending message:', error);
      res.status(500).json({ error: 'Failed to send message' });
    }
  }
);

// POST /api/customer-portal/messages/:messageId/read
// Mark message as read
router.post('/messages/:messageId/read',
  authenticateCustomer,
  [param('messageId').isString().notEmpty()],
  async (req, res) => {
    try {
      const { messageId } = req.params;
      const customerId = req.customer.id;

      // Verify the customer has access to this message
      const message = await prisma.projectMessage.findFirst({
        where: {
          id: messageId,
          project: {
            customers: {
              some: { customerId, isActive: true }
            }
          }
        }
      });

      if (!message) {
        return res.status(404).json({ error: 'Message not found' });
      }

      await prisma.projectMessage.update({
        where: { id: messageId },
        data: { isRead: true }
      });

      res.json({ message: 'Message marked as read' });
    } catch (error) {
      console.error('Error marking message as read:', error);
      res.status(500).json({ error: 'Failed to mark message as read' });
    }
  }
);

// GET /api/customer-portal/projects/:projectId/messages
// Get project messages
router.get('/projects/:projectId/messages',
  authenticateCustomer,
  [
    param('projectId').isString().notEmpty(),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    try {
      const { projectId } = req.params;
      const { limit = 20, offset = 0 } = req.query;
      const customerId = req.customer.id;

      // Verify access
      const customerProject = await prisma.customerProject.findFirst({
        where: { customerId, projectId, isActive: true }
      });

      if (!customerProject || !customerProject.canMessage) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const messages = await prisma.projectMessage.findMany({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        skip: Number(offset),
        include: {
          senderUser: {
            select: { name: true, email: true }
          },
          senderCustomer: {
            select: { firstName: true, lastName: true, email: true }
          },
          replies: {
            include: {
              senderUser: { select: { name: true, email: true } },
              senderCustomer: { select: { firstName: true, lastName: true, email: true } }
            }
          }
        }
      });

      res.json(messages);
    } catch (error) {
      console.error('Error fetching messages:', error);
      res.status(500).json({ error: 'Failed to fetch messages' });
    }
  }
);

// POST /api/customer-portal/projects/:projectId/messages
// Send a message
router.post('/projects/:projectId/messages',
  authenticateCustomer,
  [
    param('projectId').isString().notEmpty(),
    body('content').notEmpty().withMessage('Message content is required'),
    body('subject').optional().isString(),
    body('messageType').optional().isIn(['GENERAL', 'QUESTION', 'CONCERN', 'CHANGE_REQUEST', 'SCHEDULE', 'PAYMENT', 'QUALITY', 'EMERGENCY']),
    body('priority').optional().isIn(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
    body('parentMessageId').optional().isString()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { projectId } = req.params;
      const { content, subject, messageType = 'GENERAL', priority = 'NORMAL', parentMessageId } = req.body;
      const customerId = req.customer.id;

      // Verify access
      const customerProject = await prisma.customerProject.findFirst({
        where: { customerId, projectId, isActive: true }
      });

      if (!customerProject || !customerProject.canMessage) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const message = await prisma.projectMessage.create({
        data: {
          projectId,
          content,
          subject,
          messageType,
          priority,
          senderType: 'CUSTOMER',
          senderCustomerId: customerId,
          senderName: `${req.customer.firstName} ${req.customer.lastName}`,
          senderEmail: req.customer.email,
          parentMessageId,
          threadId: parentMessageId ? undefined : crypto.randomUUID() // Create new thread if not a reply
        },
        include: {
          senderCustomer: {
            select: { firstName: true, lastName: true, email: true }
          }
        }
      });

      // Create notification for project team
      // This would typically trigger a workflow to notify team members
      
      res.status(201).json(message);
    } catch (error) {
      console.error('Error sending message:', error);
      res.status(500).json({ error: 'Failed to send message' });
    }
  }
);

// GET /api/customer-portal/projects/:projectId/documents
// Get project documents
router.get('/projects/:projectId/documents',
  authenticateCustomer,
  [param('projectId').isString().notEmpty()],
  async (req, res) => {
    try {
      const { projectId } = req.params;
      const customerId = req.customer.id;

      // Verify access
      const customerProject = await prisma.customerProject.findFirst({
        where: { customerId, projectId, isActive: true }
      });

      if (!customerProject || !customerProject.canViewDocuments) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const documents = await prisma.document.findMany({
        where: {
          projectId,
          status: 'COMPLETED'
        },
        select: {
          id: true,
          filename: true,
          originalName: true,
          mimeType: true,
          fileSize: true,
          createdAt: true,
          metadata: true
        },
        orderBy: { createdAt: 'desc' }
      });

      res.json(documents);
    } catch (error) {
      console.error('Error fetching documents:', error);
      res.status(500).json({ error: 'Failed to fetch documents' });
    }
  }
);

// GET /api/customer-portal/documents/:documentId/download
// Download a document
router.get('/documents/:documentId/download',
  authenticateCustomer,
  rateLimit.fileDownloadRateLimit,
  [param('documentId').isString().notEmpty()],
  async (req, res) => {
    try {
      const { documentId } = req.params;
      const customerId = req.customer.id;

      const document = await prisma.document.findUnique({
        where: { id: documentId },
        include: {
          project: {
            include: {
              customers: {
                where: { customerId, isActive: true }
              }
            }
          }
        }
      });

      if (!document || !document.project?.customers.length) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Check document access permission
      const customerProject = document.project.customers[0];
      if (!customerProject.canViewDocuments) {
        return res.status(403).json({ error: 'Document access not allowed' });
      }

      // Log document access
      await prisma.customerDocumentAccess.create({
        data: {
          customerId,
          projectId: document.projectId!,
          documentId,
          accessType: 'DOWNLOAD',
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        }
      });

      // In a real implementation, you would serve the file from cloud storage
      // For now, return the file path/URL
      res.json({
        downloadUrl: `/files/${document.uploadPath}`,
        filename: document.originalName,
        mimeType: document.mimeType
      });
    } catch (error) {
      console.error('Error downloading document:', error);
      res.status(500).json({ error: 'Failed to download document' });
    }
  }
);

// POST /api/customer-portal/feedback
// Submit customer feedback
router.post('/feedback',
  authenticateCustomer,
  rateLimit.customerOperationsRateLimit,
  [
    body('feedbackType').isIn(['GENERAL', 'PROJECT_QUALITY', 'SERVICE_QUALITY', 'COMMUNICATION', 'PRICING', 'SPEED', 'COMPLAINT', 'SUGGESTION', 'TESTIMONIAL']),
    body('content').notEmpty().withMessage('Feedback content is required'),
    body('rating').optional().isInt({ min: 1, max: 5 }),
    body('projectId').optional().isString(),
    body('title').optional().isString()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { feedbackType, content, rating, projectId, title } = req.body;
      const customerId = req.customer.id;

      // If projectId provided, verify access
      if (projectId) {
        const customerProject = await prisma.customerProject.findFirst({
          where: { customerId, projectId, isActive: true }
        });

        if (!customerProject) {
          return res.status(403).json({ error: 'Access denied to this project' });
        }
      }

      const feedback = await prisma.customerFeedback.create({
        data: {
          customerId,
          projectId,
          feedbackType,
          content,
          rating,
          title
        }
      });

      res.status(201).json({
        message: 'Feedback submitted successfully',
        feedback
      });
    } catch (error) {
      console.error('Error submitting feedback:', error);
      res.status(500).json({ error: 'Failed to submit feedback' });
    }
  }
);

// GET /api/customer-portal/notifications
// Get customer notifications
router.get('/notifications',
  authenticateCustomer,
  [
    query('unreadOnly').optional().isBoolean(),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  async (req, res) => {
    try {
      const { unreadOnly = false, limit = 20 } = req.query;
      const customerId = req.customer.id;

      const notifications = await prisma.customerNotification.findMany({
        where: {
          customerId,
          ...(unreadOnly === 'true' && { isRead: false })
        },
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        include: {
          project: {
            select: { name: true }
          }
        }
      });

      res.json(notifications);
    } catch (error) {
      console.error('Error fetching notifications:', error);
      res.status(500).json({ error: 'Failed to fetch notifications' });
    }
  }
);

// PUT /api/customer-portal/notifications/:id/read
// Mark notification as read
router.put('/notifications/:id/read',
  authenticateCustomer,
  [param('id').isString().notEmpty()],
  async (req, res) => {
    try {
      const { id } = req.params;
      const customerId = req.customer.id;

      const notification = await prisma.customerNotification.updateMany({
        where: {
          id,
          customerId
        },
        data: {
          isRead: true,
          readAt: new Date()
        }
      });

      if (notification.count === 0) {
        return res.status(404).json({ error: 'Notification not found' });
      }

      res.json({ message: 'Notification marked as read' });
    } catch (error) {
      console.error('Error marking notification as read:', error);
      res.status(500).json({ error: 'Failed to update notification' });
    }
  }
);

// GET /api/customer-portal/settings
// Get portal settings (public endpoint)
router.get('/settings', async (req, res) => {
  try {
    const settings = await settingsService.getPortalSettings();
    
    // Return only public settings
    res.json({
      isEnabled: settings.isEnabled,
      requireEmailVerification: settings.requireEmailVerification,
      allowSelfRegistration: settings.allowSelfRegistration,
      maintenanceMode: settings.maintenanceMode,
      maintenanceMessage: settings.maintenanceMessage,
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      companyName: settings.companyName,
      logoUrl: settings.logoUrl,
      primaryColor: settings.primaryColor
    });
  } catch (error) {
    console.error('Error fetching portal settings:', error);
    res.status(500).json({ error: 'Failed to fetch portal settings' });
  }
});

// GET /api/customer-portal/profile
// Get customer profile
router.get('/profile',
  authenticateCustomer,
  async (req, res) => {
    try {
      const customerId = req.customer.id;
      
      const customer = await prisma.customer.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          company: true,
          emailVerifiedAt: true,
          lastLoginAt: true,
          createdAt: true
        }
      });
      
      if (!customer) {
        return res.status(404).json({ error: 'Customer not found' });
      }
      
      res.json(customer);
    } catch (error) {
      console.error('Error fetching customer profile:', error);
      res.status(500).json({ error: 'Failed to fetch profile' });
    }
  }
);

// PUT /api/customer-portal/profile
// Update customer profile
router.put('/profile',
  authenticateCustomer,
  rateLimit.customerOperationsRateLimit,
  [
    body('firstName').optional().isString().trim().isLength({ min: 1, max: 50 }),
    body('lastName').optional().isString().trim().isLength({ min: 1, max: 50 }),
    body('phone').optional().isString().trim(),
    body('company').optional().isString().trim().isLength({ max: 100 })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }
      
      const customerId = req.customer.id;
      const { firstName, lastName, phone, company } = req.body;
      
      const updatedCustomer = await prisma.customer.update({
        where: { id: customerId },
        data: {
          ...(firstName && { firstName }),
          ...(lastName && { lastName }),
          ...(phone && { phone }),
          ...(company && { company }),
          updatedAt: new Date()
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          company: true,
          emailVerifiedAt: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true
        }
      });
      
      // Log profile update activity
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: 'profile-update',
          customerId,
          activityType: 'PROFILE_UPDATE',
          description: 'Profile information updated'
        }
      });
      
      res.json({
        message: 'Profile updated successfully',
        customer: updatedCustomer
      });
    } catch (error) {
      console.error('Error updating customer profile:', error);
      res.status(500).json({ error: 'Failed to update profile' });
    }
  }
);

// POST /api/customer-portal/change-password
// Change password (authenticated customer)
router.post('/change-password',
  authenticateCustomer,
  rateLimit.sensitiveOperationsRateLimit,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters'),
    body('confirmPassword').custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Passwords do not match');
      }
      return true;
    })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }
      
      const customerId = req.customer.id;
      const { currentPassword, newPassword } = req.body;
      
      // Get customer with password hash
      const customer = await prisma.customer.findUnique({
        where: { id: customerId },
        select: { passwordHash: true }
      });
      
      if (!customer?.passwordHash) {
        return res.status(400).json({ error: 'Password not set. Please contact support.' });
      }
      
      // Verify current password
      const isCurrentPasswordValid = await bcrypt.compare(currentPassword, customer.passwordHash);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }
      
      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, 10);
      
      // Update password
      await prisma.customer.update({
        where: { id: customerId },
        data: { 
          passwordHash,
          updatedAt: new Date()
        }
      });
      
      // Log password change activity
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: 'password-change',
          customerId,
          activityType: 'PASSWORD_CHANGE',
          description: 'Password changed successfully',
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        }
      });
      
      res.json({ message: 'Password changed successfully' });
    } catch (error) {
      console.error('Error changing password:', error);
      res.status(500).json({ error: 'Failed to change password' });
    }
  }
);

// POST /api/customer-portal/request-password-reset
// Request password reset
router.post('/request-password-reset',
  rateLimit.passwordResetRateLimit,
  [
    body('email').isEmail().withMessage('Valid email is required')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email } = req.body;

      const customer = await prisma.customer.findUnique({
        where: { email }
      });

      // Always return success to prevent email enumeration
      if (!customer) {
        return res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
      }

      const success = await emailService.sendPasswordResetEmail(email, customer.firstName);
      
      if (success) {
        // Log password reset request
        await prisma.customerPortalActivity.create({
          data: {
            sessionId: 'password-reset',
            customerId: customer.id,
            activityType: 'PASSWORD_RESET_REQUEST',
            description: 'Password reset requested',
            ipAddress: req.ip,
            userAgent: req.get('User-Agent')
          }
        });
      }

      res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
    } catch (error) {
      console.error('Error requesting password reset:', error);
      res.status(500).json({ error: 'Failed to process password reset request' });
    }
  }
);

// POST /api/customer-portal/reset-password
// Reset password with verification code
router.post('/reset-password',
  rateLimit.sensitiveOperationsRateLimit,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('verificationCode').isLength({ min: 6, max: 6 }).withMessage('Verification code must be 6 characters'),
    body('newPassword').isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, verificationCode, newPassword } = req.body;

      // Verify the token
      const isValidToken = await emailService.verifyToken(email, verificationCode, 'PASSWORD_RESET');
      
      if (!isValidToken) {
        return res.status(400).json({ error: 'Invalid or expired verification code' });
      }

      // Find customer
      const customer = await prisma.customer.findUnique({
        where: { email }
      });

      if (!customer) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, 10);

      // Update password
      await prisma.customer.update({
        where: { id: customer.id },
        data: { 
          passwordHash,
          updatedAt: new Date()
        }
      });

      // Invalidate all existing sessions
      await prisma.customerPortalSession.updateMany({
        where: { customerId: customer.id },
        data: { isActive: false, logoutAt: new Date() }
      });

      // Clear Redis sessions
      const sessionKeys = await redis.keys(`customer_session:${customer.id}:*`);
      if (sessionKeys.length > 0) {
        await redis.del(...sessionKeys);
      }

      // Log password reset
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: 'password-reset',
          customerId: customer.id,
          activityType: 'PASSWORD_RESET',
          description: 'Password reset completed',
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        }
      });

      res.json({ message: 'Password reset successfully' });
    } catch (error) {
      console.error('Error resetting password:', error);
      res.status(500).json({ error: 'Failed to reset password' });
    }
  }
);

// POST /api/customer-portal/verify-email
// Verify email address with verification code
router.post('/verify-email',
  rateLimit.emailVerificationRateLimit,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('verificationCode').isLength({ min: 6, max: 6 }).withMessage('Verification code must be 6 characters')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, verificationCode } = req.body;

      // Verify the token
      const isValidToken = await emailService.verifyToken(email, verificationCode, 'EMAIL_VERIFICATION');
      
      if (!isValidToken) {
        return res.status(400).json({ error: 'Invalid or expired verification code' });
      }

      // Find and update customer
      const customer = await prisma.customer.update({
        where: { email },
        data: {
          emailVerifiedAt: new Date(),
          isPortalEnabled: true
        }
      });

      // Log email verification
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: 'email-verification',
          customerId: customer.id,
          activityType: 'EMAIL_VERIFICATION',
          description: 'Email verified successfully'
        }
      });

      res.json({ message: 'Email verified successfully' });
    } catch (error) {
      console.error('Error verifying email:', error);
      res.status(500).json({ error: 'Failed to verify email' });
    }
  }
);

// POST /api/customer-portal/resend-verification
// Resend email verification code
router.post('/resend-verification',
  rateLimit.emailVerificationRateLimit,
  [
    body('email').isEmail().withMessage('Valid email is required')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email } = req.body;

      const customer = await prisma.customer.findUnique({
        where: { email }
      });

      if (!customer) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      if (customer.emailVerifiedAt) {
        return res.status(400).json({ error: 'Email is already verified' });
      }

      const success = await emailService.sendEmailVerification(email, customer.firstName);
      
      if (!success) {
        return res.status(500).json({ error: 'Failed to send verification email' });
      }

      res.json({ message: 'Verification email sent successfully' });
    } catch (error) {
      console.error('Error resending verification:', error);
      res.status(500).json({ error: 'Failed to resend verification email' });
    }
  }
);

// GET /api/customer-portal/notifications/preferences
// Get notification preferences
router.get('/notifications/preferences',
  authenticateCustomer,
  async (req, res) => {
    try {
      const customerId = req.customer.id;

      const preferences = await prisma.customerNotificationPreference.findFirst({
        where: { customerId }
      });

      if (!preferences) {
        // Return default preferences
        return res.json({
          emailNotifications: true,
          projectUpdates: true,
          messageNotifications: true,
          weeklyDigest: false,
          marketingEmails: false
        });
      }

      res.json(preferences);
    } catch (error) {
      console.error('Error fetching notification preferences:', error);
      res.status(500).json({ error: 'Failed to fetch preferences' });
    }
  }
);

// PUT /api/customer-portal/notifications/preferences
// Update notification preferences
router.put('/notifications/preferences',
  authenticateCustomer,
  rateLimit.customerOperationsRateLimit,
  [
    body('emailNotifications').optional().isBoolean(),
    body('projectUpdates').optional().isBoolean(),
    body('messageNotifications').optional().isBoolean(),
    body('weeklyDigest').optional().isBoolean(),
    body('marketingEmails').optional().isBoolean()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const customerId = req.customer.id;
      const preferences = req.body;

      const updatedPreferences = await prisma.customerNotificationPreference.upsert({
        where: { customerId },
        update: { ...preferences, updatedAt: new Date() },
        create: { customerId, ...preferences }
      });

      res.json(updatedPreferences);
    } catch (error) {
      console.error('Error updating notification preferences:', error);
      res.status(500).json({ error: 'Failed to update preferences' });
    }
  }
);

// POST /api/customer-portal/notifications/:id/dismiss
// Dismiss a notification
router.post('/notifications/:id/dismiss',
  authenticateCustomer,
  rateLimit.customerOperationsRateLimit,
  [param('id').isString().notEmpty()],
  async (req, res) => {
    try {
      const { id } = req.params;
      const customerId = req.customer.id;

      const result = await prisma.customerNotification.updateMany({
        where: {
          id,
          customerId
        },
        data: {
          isRead: true,
          readAt: new Date()
        }
      });

      if (result.count === 0) {
        return res.status(404).json({ error: 'Notification not found' });
      }

      res.json({ message: 'Notification dismissed' });
    } catch (error) {
      console.error('Error dismissing notification:', error);
      res.status(500).json({ error: 'Failed to dismiss notification' });
    }
  }
);

// GET /api/customer-portal/session
// Get current session info and extend session
router.get('/session',
  authenticateCustomer,
  async (req, res) => {
    try {
      const customerId = req.customer.id;
      const sessionKey = `customer_session:${customerId}:${req.get('Authorization')?.replace('Bearer ', '')}`;
      
      // Extend session in Redis (24 hours)
      await redis.setex(sessionKey, 24 * 60 * 60, JSON.stringify({
        customerId,
        lastActivity: new Date().toISOString(),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }));

      res.json({
        customer: {
          id: req.customer.id,
          email: req.customer.email,
          firstName: req.customer.firstName,
          lastName: req.customer.lastName,
          emailVerifiedAt: req.customer.emailVerifiedAt,
          lastLoginAt: req.customer.lastLoginAt
        },
        sessionValid: true,
        expiresIn: 24 * 60 * 60 // 24 hours in seconds
      });
    } catch (error) {
      console.error('Error fetching session:', error);
      res.status(500).json({ error: 'Failed to fetch session info' });
    }
  }
);

// POST /api/customer-portal/logout
// Customer logout with session cleanup
router.post('/logout', 
  authenticateCustomer, 
  async (req, res) => {
    try {
      const customerId = req.customer.id;
      const token = req.get('Authorization')?.replace('Bearer ', '');

      // Deactivate current session in database
      await prisma.customerPortalSession.updateMany({
        where: {
          customerId,
          isActive: true
        },
        data: {
          isActive: false,
          logoutAt: new Date()
        }
      });

      // Clear Redis session
      if (token) {
        const sessionKey = `customer_session:${customerId}:${token}`;
        await redis.del(sessionKey);
      }

      // Log logout activity
      await prisma.customerPortalActivity.create({
        data: {
          sessionId: token || 'unknown',
          customerId,
          activityType: 'LOGOUT',
          description: 'Customer logged out'
        }
      });

      res.json({ message: 'Logged out successfully' });
    } catch (error) {
      console.error('Error during logout:', error);
      res.status(500).json({ error: 'Logout failed' });
    }
  }
);

// POST /api/customer-portal/projects/:projectId/photos
// Upload photos for project feedback or documentation
router.post('/projects/:projectId/photos',
  authenticateCustomer,
  rateLimit.fileDownloadRateLimit, // Reuse file rate limit
  [
    param('projectId').isString().notEmpty(),
    body('description').optional().isString()
  ],
  async (req, res) => {
    try {
      const { projectId } = req.params;
      const { description } = req.body;
      const customerId = req.customer.id;
      
      // Verify access to project
      const customerProject = await prisma.customerProject.findFirst({
        where: {
          customerId,
          projectId,
          isActive: true
        }
      });
      
      if (!customerProject) {
        return res.status(403).json({ error: 'Access denied to this project' });
      }
      
      // TODO: Implement actual file upload handling with multer or similar
      // For now, return a placeholder response
      res.json({
        message: 'Photo upload feature coming soon',
        note: 'This endpoint will handle multipart file uploads for customer photos',
        projectId,
        description
      });
      
    } catch (error) {
      console.error('Error uploading photos:', error);
      res.status(500).json({ error: 'Failed to upload photos' });
    }
  }
);

// GET /api/customer-portal/activity
// Get customer activity log
router.get('/activity',
  authenticateCustomer,
  [
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    query('activityType').optional().isString()
  ],
  async (req, res) => {
    try {
      const { limit = 20, offset = 0, activityType } = req.query;
      const customerId = req.customer.id;
      
      const whereClause: any = { customerId };
      if (activityType) {
        whereClause.activityType = activityType;
      }
      
      const activities = await prisma.customerPortalActivity.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        skip: Number(offset),
        include: {
          project: {
            select: { name: true }
          }
        }
      });
      
      res.json({ activities });
    } catch (error) {
      console.error('Error fetching activity:', error);
      res.status(500).json({ error: 'Failed to fetch activity' });
    }
  }
);

// POST /api/customer-portal/notifications/mark-all-read
// Mark all notifications as read
router.post('/notifications/mark-all-read',
  authenticateCustomer,
  rateLimit.customerOperationsRateLimit,
  async (req, res) => {
    try {
      const customerId = req.customer.id;
      
      const count = await notificationService.markAllAsRead(customerId);
      
      res.json({
        message: `${count} notifications marked as read`,
        count
      });
    } catch (error) {
      console.error('Error marking notifications as read:', error);
      res.status(500).json({ error: 'Failed to mark notifications as read' });
    }
  }
);

// GET /api/customer-portal/dashboard/stats
// Get dashboard statistics
router.get('/dashboard/stats',
  authenticateCustomer,
  async (req, res) => {
    try {
      const customerId = req.customer.id;
      
      // Get various statistics
      const [projectCount, unreadNotifications, unreadMessages, totalDocuments] = await Promise.all([
        prisma.customerProject.count({
          where: { customerId, isActive: true }
        }),
        prisma.customerNotification.count({
          where: { customerId, isRead: false }
        }),
        prisma.projectMessage.count({
          where: {
            senderType: 'TEAM_MEMBER',
            project: {
              customers: {
                some: { customerId, isActive: true }
              }
            },
            isRead: false
          }
        }),
        prisma.document.count({
          where: {
            project: {
              customers: {
                some: { customerId, isActive: true }
              }
            },
            status: 'COMPLETED'
          }
        })
      ]);
      
      res.json({
        projectCount,
        unreadNotifications,
        unreadMessages,
        totalDocuments,
        lastLogin: req.customer.lastLoginAt
      });
    } catch (error) {
      console.error('Error fetching dashboard stats:', error);
      res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
    }
  }
);

export default router;