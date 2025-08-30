import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest, validateQuery } from '../middleware/error-handler';
import { cachingStrategies } from '../middleware/cache-middleware-enhanced';
import { 
  createLeadSchema, 
  updateLeadSchema, 
  leadQuerySchema,
  CreateLeadInput,
  UpdateLeadInput,
  LeadQueryInput
} from '../lib/validation-schemas';
import { leadScoringService } from '../services/lead-scoring';
import { leadAttributionService } from '../services/lead-attribution';
import { LeadStatus } from '@prisma/client';
import { ZodError } from 'zod';
import { SalesCaseStage, ProjectStatus, EstimateStatus } from '@prisma/client';
import { z } from 'zod';

const router = Router();

// Validation schema for lead to project conversion
const convertLeadToProjectSchema = z.object({
  projectName: z.string().min(1, 'Project name is required').optional(),
  projectDescription: z.string().optional(),
  createSalesCase: z.boolean().default(true),
  salesCaseTitle: z.string().optional(),
  expectedRevenue: z.number().positive().optional()
});

/**
 * @openapi
 * /leads:
 *   post:
 *     summary: Create a new lead
 *     description: Adds a new lead to the CRM system with optional UTM tracking
 *     tags:
 *       - Leads
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               email:
 *                 type: string
 *               phone:
 *                 type: string
 *               company:
 *                 type: string
 *               source:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [NEW, CONTACTED, QUALIFIED, PROPOSAL, NEGOTIATION, CLOSED_WON, CLOSED_LOST]
 *               utmParams:
 *                 type: object
 *                 properties:
 *                   utmSource:
 *                     type: string
 *                   utmMedium:
 *                     type: string
 *                   utmCampaign:
 *                     type: string
 *     responses:
 *       201:
 *         description: Lead created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Lead'
 *       400:
 *         description: Validation error
 *       500:
 *         description: Server error
 *     security:
 *       - bearerAuth: []
 */
router.post('/leads', validateRequest(createLeadSchema), asyncHandler(async (req: Request, res: Response) => {
  // Data is already validated by middleware
  const validatedData = req.body as CreateLeadInput;
  
  // Extract UTM parameters if provided
  const utmParams = req.body.utmParams || {};
  const userAgent = req.get('User-Agent') || undefined;
  const ipAddress = req.ip || undefined;
  
  // Handle name splitting if single 'name' field is provided
  let firstName: string;
  let lastName: string;
  
  if (validatedData.name) {
    // Split the name into firstName and lastName
    const nameParts = validatedData.name.trim().split(/\s+/);
    firstName = nameParts[0] || '';
    lastName = nameParts.slice(1).join(' ') || nameParts[0]; // Use first name as last name if no space
  } else {
    // Use provided firstName and lastName
    firstName = validatedData.firstName || '';
    lastName = validatedData.lastName || '';
  }
  
  // Remove 'name' field and prepare data for database
  const { name, description, firstName: _, lastName: __, ...restData } = validatedData;
  
  // Ensure we have a valid email (required in DB schema)
  const email = validatedData.email || `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${Date.now()}@placeholder.com`;
  
  // Build the create data object, filtering out undefined values
  const createData: any = {
    firstName,
    lastName,
    email,
    status: validatedData.status as LeadStatus || LeadStatus.NEW,
    notes: description || validatedData.notes || undefined, // Map description to notes if provided
    phone: validatedData.phone || undefined,
    company: validatedData.company || undefined,
    source: validatedData.source || undefined,
    utmSource: utmParams.utmSource || undefined,
    utmMedium: utmParams.utmMedium || undefined,
    utmCampaign: utmParams.utmCampaign || undefined,
    utmTerm: utmParams.utmTerm || undefined,
    utmContent: utmParams.utmContent || undefined,
    referralUrl: req.body.referralUrl || undefined,
    landingPage: req.body.landingPage || undefined,
    userAgent: userAgent || undefined,
    ipAddress: ipAddress || undefined
  };
  
  // Remove undefined values
  Object.keys(createData).forEach(key => {
    if (createData[key] === undefined) {
      delete createData[key];
    }
  });
  
  // Create lead in database
  const lead = await prisma.lead.create({
    data: createData
  });

  // Track initial attribution touchpoint if we have source data
  if (lead.source || utmParams.utmSource) {
    try {
      await leadAttributionService.trackTouchpoint(lead.id, {
        channel: determineChannel(lead.source, utmParams.utmMedium),
        source: lead.source || utmParams.utmSource || 'direct',
        medium: utmParams.utmMedium || 'unknown',
        campaign: utmParams.utmCampaign,
        content: utmParams.utmContent,
        term: utmParams.utmTerm,
        referrerUrl: req.body.referralUrl,
        landingPage: req.body.landingPage,
        touchedAt: new Date(),
        metadata: {
          userAgent,
          ipAddress,
          initialLead: true
        }
      });
    } catch (error) {
      console.error('Failed to track initial attribution for lead:', error);
    }
  }

  // Trigger initial lead scoring asynchronously
  leadScoringService.calculateLeadScore(lead.id).catch(error => {
    console.error('Failed to calculate initial score for lead:', error);
  });

  // Return data with consistent status format
  res.status(201).json(lead);
}));

/**
 * @openapi
 * /leads/status-transitions:
 *   get:
 *     summary: Get valid lead status transitions
 *     description: Returns a list of valid status transitions for leads
 *     tags:
 *       - Leads
 *     responses:
 *       200:
 *         description: List of valid status transitions
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 transitions:
 *                   type: object
 *                   additionalProperties:
 *                     type: array
 *                     items:
 *                       type: string
 *                       enum: [NEW, CONTACTED, QUALIFIED, PROPOSAL, NEGOTIATION, CLOSED_WON, CLOSED_LOST]
 *     security:
 *       - bearerAuth: []
 */
router.get('/leads/status-transitions', asyncHandler(async (req: Request, res: Response) => {
  // Return status transitions as-is (uppercase enum values)
  res.status(200).json({ transitions: STATUS_TRANSITIONS });
}));

// GET /api/leads/:id/status-history - Get status history for a lead
router.get('/leads/:id/status-history', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Check if lead exists
  const lead = await prisma.lead.findUnique({
    where: { id },
    select: { id: true }
  });
  
  if (!lead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  // Get status history
  const statusHistory = await prisma.leadStatusHistory.findMany({
    where: { leadId: id },
    include: {
      changedBy: {
        select: { id: true, name: true, email: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  res.status(200).json(statusHistory);
}));

// POST /api/leads/:id/status - Update lead status with reason
router.post('/leads/:id/status', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { toStatus, reason, metadata } = req.body;
  
  if (!toStatus) {
    sendError(res, 'Validation Error', 'toStatus is required', 400);
    return;
  }
  
  // Get current lead
  const currentLead = await prisma.lead.findUnique({ 
    where: { id },
    select: { status: true }
  });
  
  if (!currentLead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  const fromStatus = currentLead.status;
  const newStatus = toStatus as LeadStatus;
  
  // Validate transition
  if (!isValidStatusTransition(fromStatus, newStatus)) {
    sendError(res, 'Validation Error', 
      `Invalid status transition from ${fromStatus} to ${newStatus}. ` +
      `Valid transitions from ${fromStatus} are: ` +
      getValidNextStatuses(fromStatus).join(', '), 
      400);
    return;
  }
  
  // Update status with audit trail
  const result = await prisma.$transaction(async (tx) => {
    // Update lead status
    const updatedLead = await tx.lead.update({
      where: { id },
      data: { 
        status: newStatus,
        updatedAt: new Date()
      },
      include: {
        assignedTo: {
          select: { id: true, name: true, email: true }
        },
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });
    
    // Record status change
    const statusHistory = await tx.leadStatusHistory.create({
      data: {
        leadId: id,
        fromStatus,
        toStatus: newStatus,
        reason: reason || `Status changed to ${newStatus}`,
        changedById: null, // TODO: Get from auth middleware
        metadata: {
          ...metadata,
          userAgent: req.get('User-Agent'),
          timestamp: new Date().toISOString()
        }
      },
      include: {
        changedBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });
    
    return { lead: updatedLead, statusHistory };
  });
  
  res.status(200).json(result);
}));

// GET /api/users - Get list of users for assignment dropdown
router.get('/users', asyncHandler(async (req: Request, res: Response) => {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    },
    orderBy: {
      name: 'asc'
    }
  });
  
  res.status(200).json(users);
}));

// GET /api/leads/:id - Get a specific lead by ID
// Cached for 1 minute per lead
router.get('/leads/:id', 
  cachingStrategies.shortCache(['leads']),
  asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Find lead with related data including status history, scores, and attributions
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      assignedTo: {
        select: { id: true, name: true, email: true }
      },
      createdBy: {
        select: { id: true, name: true, email: true }
      },
      statusHistory: {
        include: {
          changedBy: {
            select: { id: true, name: true, email: true }
          }
        },
        orderBy: { createdAt: 'desc' }
      },
      scores: {
        include: {
          algorithm: {
            select: { name: true, version: true }
          }
        },
        orderBy: { calculatedAt: 'desc' },
        take: 1
      },
      attributions: {
        orderBy: { touchedAt: 'asc' },
        take: 10
      },
      engagements: {
        select: {
          type: true,
          channel: true,
          timestamp: true
        },
        orderBy: { timestamp: 'desc' },
        take: 5
      }
    }
  });
  
  if (!lead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  // Return data with consistent status format and enhanced CRM data
  const enrichedLead = {
    ...lead,
    currentScore: lead.scores[0] || null,
    recentEngagements: lead.engagements,
    attributionPath: lead.attributions.map(attr => ({
      channel: attr.channel,
      source: attr.source,
      medium: attr.medium,
      touchedAt: attr.touchedAt
    }))
  };
  
  res.status(200).json(enrichedLead);
}));

// GET /api/leads - Get list of leads with pagination and filtering
// Cached for 30 seconds as leads change frequently
router.get('/leads', 
  cachingStrategies.shortCache(['leads', 'list']),
  validateQuery(leadQuerySchema), 
  asyncHandler(async (req: Request, res: Response) => {
  // Query parameters are already validated by middleware
  const validatedQuery = req.query as unknown as LeadQueryInput;
  
  const { page = 1, limit = 10, status, assignedUserId: assignedToId, search } = validatedQuery;
  const skip = (page - 1) * limit;

  // Build where clause
  const where: any = {};
  if (status) {
    where.status = status as LeadStatus;
  }
  if (assignedToId) {
    where.assignedToId = assignedToId;
  }
  if (search) {
    where.OR = [
      { firstName: { contains: search, mode: 'insensitive' } },
      { lastName: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { company: { contains: search, mode: 'insensitive' } }
    ];
  }

  // Get leads with pagination and related data
  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      skip,
      take: limit,
      include: {
        assignedTo: {
          select: { id: true, name: true, email: true }
        },
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    prisma.lead.count({ where })
  ]);

  // Return data with consistent status format
  res.status(200).json({
    leads,
    total,
    page,
    limit
  });
}));

// Status transition configuration
const STATUS_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'CLOSED_LOST'],
  CONTACTED: ['QUALIFIED', 'CLOSED_LOST'],
  QUALIFIED: ['PROPOSAL', 'CLOSED_LOST'],
  PROPOSAL: ['NEGOTIATION', 'CLOSED_LOST'],
  NEGOTIATION: ['CLOSED_WON', 'CLOSED_LOST'],
  CLOSED_WON: [],
  CLOSED_LOST: []
};

// Helper function for status transition validation
function isValidStatusTransition(from: LeadStatus, to: LeadStatus): boolean {
  return STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

// Helper function to get valid next statuses
function getValidNextStatuses(from: LeadStatus): LeadStatus[] {
  return STATUS_TRANSITIONS[from] || [];
}

// GET /api/leads/:id/summary - Get lead summary for workspace
router.get('/leads/:id/summary', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Find lead with related data
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      salesCases: {
        include: {
          project: {
            include: {
              documents: {
                select: {
                  status: true
                }
              },
              rooms: {
                select: {
                  area: true,
                  roomType: true
                }
              },
              _count: {
                select: {
                  documents: true,
                  rooms: true,
                  estimates: true
                }
              }
            }
          },
          estimates: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              status: true,
              totalAmount: true,
              createdAt: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 1
      }
    }
  });
  
  if (!lead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  // Process project data if available
  let projectStats = null;
  let processingInfo = null;
  
  if (lead.salesCases.length > 0 && lead.salesCases[0].project) {
    const project = lead.salesCases[0].project;
    const salesCase = lead.salesCases[0];
    
    // Calculate document processing status
    const docStats = project.documents.reduce((acc, doc) => {
      acc[doc.status.toLowerCase()] = (acc[doc.status.toLowerCase()] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    const totalDocs = project._count.documents;
    const completedDocs = docStats.completed || 0;
    const processingDocs = (docStats.processing || 0) + (docStats.pending || 0);
    const failedDocs = docStats.failed || 0;
    
    // Calculate total area
    const totalArea = project.rooms.reduce((sum, room) => sum + (room.area || 0), 0);
    
    // Calculate AI processing status
    let aiConfidence = 0;
    let processingStatus = 'pending';
    
    if (totalDocs === 0) {
      processingStatus = 'no_documents';
      aiConfidence = 0;
    } else if (failedDocs > 0) {
      processingStatus = 'failed';
      aiConfidence = 0;
    } else if (processingDocs > 0) {
      processingStatus = 'processing';
      aiConfidence = Math.round((completedDocs / totalDocs) * 50);
    } else if (completedDocs === totalDocs) {
      processingStatus = 'completed';
      const roomCount = project._count.rooms;
      if (roomCount > 0) {
        aiConfidence = Math.min(85 + Math.round(roomCount * 2), 95);
      } else {
        aiConfidence = 60;
      }
    }
    
    projectStats = {
      floorPlanCount: totalDocs,
      totalArea: totalArea,
      roomCount: project._count.rooms,
      estimateCount: project._count.estimates
    };
    
    processingInfo = {
      status: processingStatus,
      confidence: aiConfidence,
      documentsCompleted: completedDocs,
      documentsProcessing: processingDocs,
      documentsFailed: failedDocs,
      totalDocuments: totalDocs
    };
  }
  
  const summary = {
    lead: {
      id: lead.id,
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      company: lead.company,
      status: lead.status,
      source: lead.source,
      createdAt: lead.createdAt,
      lastUpdated: lead.updatedAt
    },
    salesCase: lead.salesCases.length > 0 ? {
      id: lead.salesCases[0].id,
      caseNumber: lead.salesCases[0].caseNumber,
      title: lead.salesCases[0].title,
      stage: lead.salesCases[0].stage,
      probability: lead.salesCases[0].probability,
      expectedRevenue: lead.salesCases[0].expectedRevenue
    } : null,
    project: projectStats,
    processing: processingInfo,
    latestEstimate: lead.salesCases.length > 0 && lead.salesCases[0].estimates.length > 0 ? {
      status: lead.salesCases[0].estimates[0].status,
      amount: lead.salesCases[0].estimates[0].totalAmount,
      createdAt: lead.salesCases[0].estimates[0].createdAt
    } : null
  };
  
  res.status(200).json(summary);
}));

// PUT /api/leads/:id - Update an existing lead
router.put('/leads/:id', validateRequest(updateLeadSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Data is already validated by middleware
  const validatedData = req.body as UpdateLeadInput;
  const { statusChangeReason, ...leadUpdate } = validatedData;
  
  // Get current lead data for comparison
  const currentLead = await prisma.lead.findUnique({ 
    where: { id },
    select: { status: true, assignedToId: true }
  });
  
  if (!currentLead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  let statusChanged = false;
  let fromStatus: LeadStatus | undefined;
  let toStatus: LeadStatus | undefined;
  
  // If status is being updated, validate the transition
  if (leadUpdate.status && leadUpdate.status !== currentLead.status) {
    fromStatus = currentLead.status;
    toStatus = leadUpdate.status as LeadStatus;
    statusChanged = true;
    
    if (!isValidStatusTransition(fromStatus, toStatus)) {
      sendError(res, 'Validation Error', 
        `Invalid status transition from ${fromStatus} to ${toStatus}. ` +
        `Valid transitions from ${fromStatus} are: ` +
        getValidNextStatuses(fromStatus).join(', '), 
        400);
      return;
    }
  }
  
  // Use transaction to ensure data consistency
  const result = await prisma.$transaction(async (tx) => {
    // Update the lead
    const updatedLead = await tx.lead.update({
      where: { id },
      data: {
        ...leadUpdate,
        ...(leadUpdate.status && { status: leadUpdate.status as LeadStatus }),
        updatedAt: new Date()
      } as any,
      include: {
        assignedTo: {
          select: { id: true, name: true, email: true }
        },
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });
    
    // If status changed, record it in the audit trail
    if (statusChanged && fromStatus && toStatus) {
      await tx.leadStatusHistory.create({
        data: {
          leadId: id,
          fromStatus,
          toStatus,
          reason: statusChangeReason || 'Status updated',
          // Note: In a real app, you'd get this from auth middleware
          // For now, we'll leave changedById as null
          changedById: null,
          metadata: {
            userAgent: req.get('User-Agent'),
            timestamp: new Date().toISOString()
          }
        }
      });
    }
    
    return updatedLead;
  });

  // Return updated lead data
  res.status(200).json(result);
}));

// DELETE /api/leads/:id - Delete a lead
router.delete('/leads/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Check if lead exists
  const existingLead = await prisma.lead.findUnique({
    where: { id },
    include: {
      salesCases: {
        include: {
          project: {
            include: {
              documents: true,
              estimates: true,
              rooms: true
            }
          },
          estimates: true
        }
      }
    }
  });
  
  if (!existingLead) {
    sendError(res, 'Not Found', 'Lead not found', 404);
    return;
  }
  
  // Business rule: Cannot delete leads with associated sales cases that have significant data
  if (existingLead.salesCases.length > 0) {
    const hasSignificantData = existingLead.salesCases.some(salesCase => {
      return (
        salesCase.project &&
        (
          salesCase.project.documents.length > 0 ||
          salesCase.project.estimates.length > 0 ||
          salesCase.project.rooms.length > 0
        )
      ) || salesCase.estimates.length > 0;
    });
    
    if (hasSignificantData) {
      sendError(res, 'Conflict', 
        'Cannot delete lead with associated projects containing documents, estimates, or rooms. ' +
        'Consider setting lead status to CLOSED_LOST instead.',
        409);
      return;
    }
  }
  
  // Safe to delete - using transaction to ensure data consistency
  await prisma.$transaction(async (tx) => {
    // Delete related sales cases first (cascade will handle projects)
    if (existingLead.salesCases.length > 0) {
      const salesCaseIds = existingLead.salesCases.map(sc => sc.id);
      await tx.salesCase.deleteMany({
        where: {
          id: { in: salesCaseIds }
        }
      });
    }
    
    // Delete the lead
    await tx.lead.delete({
      where: { id }
    });
  });
  
  // Return success response
  res.status(200).json({
    message: 'Lead deleted successfully',
    deletedLead: {
      id: existingLead.id,
      firstName: existingLead.firstName,
      lastName: existingLead.lastName,
      email: existingLead.email
    }
  });
}));

// POST /api/leads/:id/convert-to-project - Convert won lead directly to project
router.post('/leads/:id/convert-to-project', validateRequest(convertLeadToProjectSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { projectName, projectDescription, createSalesCase, salesCaseTitle, expectedRevenue } = req.body;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch lead with associated data
      const lead = await tx.lead.findUnique({
        where: { id },
        include: {
          salesCases: {
            include: {
              project: true,
              estimates: {
                orderBy: { createdAt: 'desc' }
              }
            },
            orderBy: { createdAt: 'desc' }
          }
        }
      });

      if (!lead) {
        throw new Error('Lead not found');
      }

      // 2. Validate business rules
      if (lead.status !== 'CLOSED_WON') {
        throw new Error('Only won leads can be converted to projects');
      }

      // Check if lead already has a project through any sales case
      const existingProject = lead.salesCases.find(sc => sc.project);
      if (existingProject) {
        throw new Error(`Lead already has an associated project: ${existingProject.project?.name}`);
      }

      let salesCase;
      let isNewSalesCase = false;

      // 3. Get or create sales case
      if (lead.salesCases.length > 0) {
        // Use existing sales case (prefer the latest CLOSED_WON one)
        const wonSalesCase = lead.salesCases.find(sc => sc.stage === SalesCaseStage.CLOSED_WON);
        salesCase = wonSalesCase || lead.salesCases[0];
        
        // Update to CLOSED_WON if needed
        if (salesCase.stage !== SalesCaseStage.CLOSED_WON) {
          salesCase = await tx.salesCase.update({
            where: { id: salesCase.id },
            data: {
              stage: SalesCaseStage.CLOSED_WON,
              wonDate: new Date(),
              updatedAt: new Date()
            }
          });
        }
      } else if (createSalesCase) {
        // Create new sales case
        const lastSalesCase = await tx.salesCase.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { caseNumber: true }
        });

        let caseNumber = 'SC-0001';
        if (lastSalesCase) {
          const lastNumber = parseInt(lastSalesCase.caseNumber.split('-')[1]);
          caseNumber = `SC-${String(lastNumber + 1).padStart(4, '0')}`;
        }

        // Need to get a user to be the owner - use the assignedTo or a default user
        let ownerId = lead.assignedToId;
        if (!ownerId) {
          // Try to find any user as fallback
          const anyUser = await tx.user.findFirst({
            select: { id: true }
          });
          if (!anyUser) {
            throw new Error('No users found to assign as sales case owner');
          }
          ownerId = anyUser.id;
        }

        salesCase = await tx.salesCase.create({
          data: {
            caseNumber,
            title: salesCaseTitle || `${lead.firstName} ${lead.lastName} - ${lead.company || 'Project'}`,
            description: `Sales case created from won lead: ${lead.firstName} ${lead.lastName}`,
            stage: SalesCaseStage.CLOSED_WON,
            probability: 1.0,
            expectedRevenue: expectedRevenue,
            actualRevenue: expectedRevenue,
            wonDate: new Date(),
            leadId: lead.id,
            ownerId
          },
          include: {
            estimates: {
              orderBy: { createdAt: 'desc' }
            }
          }
        });
        isNewSalesCase = true;
      } else {
        throw new Error('Lead has no sales cases and createSalesCase is false');
      }

      // 4. Determine project details
      const finalProjectName = projectName || `${lead.firstName} ${lead.lastName} Project`;
      const finalProjectDescription = projectDescription || 
        `Project converted from ${isNewSalesCase ? 'won lead' : 'sales case'}: ${salesCase.title}`;

      // 5. Create the project
      const project = await tx.project.create({
        data: {
          name: finalProjectName,
          description: finalProjectDescription,
          status: ProjectStatus.PLANNING,
          userId: salesCase.ownerId,
          salesCaseId: salesCase.id,
          address: lead.company || undefined,
          projectType: 'Flooring Project'
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          salesCase: {
            select: {
              id: true,
              caseNumber: true,
              title: true,
              stage: true,
              expectedRevenue: true,
              actualRevenue: true
            }
          }
        }
      });

      // 6. If sales case has estimates, link them to the project and approve the latest
      if (salesCase.estimates && salesCase.estimates.length > 0) {
        const latestEstimate = salesCase.estimates[0];
        
        // Update latest estimate to approved and link to project
        await tx.estimate.update({
          where: { id: latestEstimate.id },
          data: {
            status: EstimateStatus.APPROVED,
            projectId: project.id
          }
        });

        // Link other estimates to project
        const otherEstimateIds = salesCase.estimates
          .slice(1)
          .map(est => est.id);

        if (otherEstimateIds.length > 0) {
          await tx.estimate.updateMany({
            where: {
              id: { in: otherEstimateIds }
            },
            data: {
              projectId: project.id
            }
          });
        }
      }

      return {
        project,
        salesCase: {
          id: salesCase.id,
          caseNumber: salesCase.caseNumber,
          title: salesCase.title,
          stage: salesCase.stage,
          isNewlyCreated: isNewSalesCase
        },
        lead: {
          id: lead.id,
          firstName: lead.firstName,
          lastName: lead.lastName,
          email: lead.email,
          company: lead.company
        },
        conversionMetadata: {
          convertedAt: new Date(),
          originalLeadId: lead.id,
          salesCaseCreated: isNewSalesCase,
          estimatesLinked: salesCase.estimates?.length || 0
        }
      };
    });

    res.status(201).json({
      message: `Lead successfully converted to project${result.salesCase.isNewlyCreated ? ' (with new sales case)' : ''}`,
      result
    });

  } catch (error) {
    console.error('Lead to project conversion error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('not found') || 
          error.message.includes('Only won leads') ||
          error.message.includes('already has an associated') ||
          error.message.includes('has no sales cases')) {
        sendError(res, 'Validation Error', error.message, 400);
        return;
      }
    }
    
    sendError(res, 'Internal Server Error', 'Failed to convert lead to project', 500);
  }
}));

// Helper function to determine channel from source and medium
function determineChannel(source?: string | null, medium?: string | null): string {
  if (!source && !medium) return 'direct';
  
  const s = (source || '').toLowerCase();
  const m = (medium || '').toLowerCase();
  
  if (s.includes('google') || s.includes('bing') || s.includes('yahoo')) {
    return m.includes('cpc') ? 'paid_search' : 'organic_search';
  }
  
  if (s.includes('facebook') || s.includes('linkedin') || s.includes('twitter') || s.includes('instagram')) {
    return 'social';
  }
  
  if (m.includes('email')) {
    return 'email';
  }
  
  if (m.includes('referral')) {
    return 'referral';
  }
  
  return 'other';
}

export default router;