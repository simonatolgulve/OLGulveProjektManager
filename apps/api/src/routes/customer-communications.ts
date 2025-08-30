import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { body, param, query, validationResult } from 'express-validator';
import { authenticate, authorize } from '../middleware/auth';
import { prisma } from '../lib/prisma';
const nodemailer = require('nodemailer');
const twilio = require('twilio');

const router = Router();
// Using singleton prisma instance from lib/prisma

// Email transporter (configure based on your email service)
let emailTransporter: any;
try {
  emailTransporter = nodemailer?.createTransporter?.({
    // Configure your email service here
    service: process.env.EMAIL_SERVICE || 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD
    }
  });
} catch (e) {
  console.warn('⚠️ Email transporter not configured:', e.message);
}

// SMS client (configure Twilio or similar)
const smsClient = process.env.TWILIO_ACCOUNT_SID ? 
  twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN) : null;

// GET /api/customer-communications/templates
// Get all email templates with filtering
router.get('/templates', 
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    query('category').optional().isString(),
    query('language').optional().isString(),
    query('active').optional().isBoolean()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { category, language = 'da', active } = req.query;

      const templates = await prisma.emailTemplate.findMany({
        where: {
          ...(category && { category: category as any }),
          ...(language && { language: language as string }),
          ...(active !== undefined && { isActive: active === 'true' })
        },
        orderBy: [
          { category: 'asc' },
          { name: 'asc' }
        ]
      });

      res.json(templates);
    } catch (error) {
      console.error('Error fetching email templates:', error);
      res.status(500).json({ error: 'Failed to fetch email templates' });
    }
  }
);

// POST /api/customer-communications/templates
// Create a new email template
router.post('/templates',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    body('name').notEmpty().withMessage('Template name is required'),
    body('category').isIn(['WELCOME', 'PROJECT_UPDATE', 'INVOICE', 'REMINDER', 'COMPLETION', 'MARKETING', 'TRANSACTIONAL', 'NOTIFICATION']),
    body('subject').notEmpty().withMessage('Subject is required'),
    body('htmlContent').notEmpty().withMessage('HTML content is required'),
    body('language').optional().isString(),
    body('priority').optional().isIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const template = await prisma.emailTemplate.create({
        data: {
          ...req.body,
          createdById: req.user.id
        }
      });

      res.status(201).json(template);
    } catch (error) {
      console.error('Error creating email template:', error);
      res.status(500).json({ error: 'Failed to create email template' });
    }
  }
);

// PUT /api/customer-communications/templates/:id
// Update an email template
router.put('/templates/:id',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    param('id').isString().notEmpty(),
    body('name').optional().notEmpty(),
    body('subject').optional().notEmpty(),
    body('htmlContent').optional().notEmpty()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;

      const template = await prisma.emailTemplate.update({
        where: { id },
        data: req.body
      });

      res.json(template);
    } catch (error) {
      console.error('Error updating email template:', error);
      res.status(500).json({ error: 'Failed to update email template' });
    }
  }
);

// GET /api/customer-communications/workflows
// Get communication workflows
router.get('/workflows',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    query('trigger').optional().isString(),
    query('active').optional().isBoolean()
  ],
  async (req, res) => {
    try {
      const { trigger, active } = req.query;

      const workflows = await prisma.communicationWorkflow.findMany({
        where: {
          ...(trigger && { trigger: trigger as any }),
          ...(active !== undefined && { isActive: active === 'true' })
        },
        include: {
          steps: {
            include: {
              template: true
            },
            orderBy: { stepOrder: 'asc' }
          },
          _count: {
            select: {
              executions: true
            }
          }
        },
        orderBy: { name: 'asc' }
      });

      res.json(workflows);
    } catch (error) {
      console.error('Error fetching workflows:', error);
      res.status(500).json({ error: 'Failed to fetch workflows' });
    }
  }
);

// POST /api/customer-communications/workflows
// Create a new communication workflow
router.post('/workflows',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    body('name').notEmpty().withMessage('Workflow name is required'),
    body('trigger').isIn(['LEAD_CREATED', 'LEAD_QUALIFIED', 'PROJECT_STARTED', 'PROJECT_MILESTONE', 'PROJECT_COMPLETED', 'INVOICE_SENT', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'CUSTOM_EVENT', 'SCHEDULED']),
    body('steps').isArray().withMessage('Steps must be an array'),
    body('steps.*.templateId').notEmpty(),
    body('steps.*.delayMinutes').isInt({ min: 0 }),
    body('steps.*.channel').isIn(['EMAIL', 'SMS', 'PUSH', 'IN_APP'])
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { name, description, trigger, triggerConditions, steps } = req.body;

      const workflow = await prisma.communicationWorkflow.create({
        data: {
          name,
          description,
          trigger,
          triggerConditions,
          createdById: req.user.id,
          steps: {
            create: steps.map((step: any, index: number) => ({
              ...step,
              stepOrder: index + 1,
              name: step.name || `Step ${index + 1}`
            }))
          }
        },
        include: {
          steps: {
            include: {
              template: true
            },
            orderBy: { stepOrder: 'asc' }
          }
        }
      });

      res.status(201).json(workflow);
    } catch (error) {
      console.error('Error creating workflow:', error);
      res.status(500).json({ error: 'Failed to create workflow' });
    }
  }
);

// POST /api/customer-communications/send
// Send individual communication
router.post('/send',
  authenticate,
  authorize(['ADMIN', 'MANAGER', 'USER']),
  [
    body('type').isIn(['EMAIL', 'SMS', 'PUSH_NOTIFICATION']),
    body('customerId').optional().isString(),
    body('recipientEmail').optional().isEmail(),
    body('recipientPhone').optional().isString(),
    body('templateId').optional().isString(),
    body('subject').optional().isString(),
    body('content').notEmpty().withMessage('Content is required'),
    body('projectId').optional().isString()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const communication = await prisma.communication.create({
        data: {
          ...req.body,
          channel: req.body.type === 'EMAIL' ? 'EMAIL' : req.body.type === 'SMS' ? 'SMS' : 'PUSH',
          status: 'QUEUED'
        }
      });

      // Queue for immediate sending
      await sendCommunication(communication);

      res.status(201).json(communication);
    } catch (error) {
      console.error('Error sending communication:', error);
      res.status(500).json({ error: 'Failed to send communication' });
    }
  }
);

// GET /api/customer-communications/analytics
// Get communication analytics
router.get('/analytics',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    query('startDate').isISO8601().withMessage('Start date must be a valid ISO date'),
    query('endDate').isISO8601().withMessage('End date must be a valid ISO date'),
    query('period').optional().isIn(['daily', 'weekly', 'monthly'])
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate, period = 'daily' } = req.query;

      const analytics = await prisma.communicationAnalytics.findMany({
        where: {
          date: {
            gte: new Date(startDate as string),
            lte: new Date(endDate as string)
          },
          period: period as string
        },
        orderBy: { date: 'asc' }
      });

      // Aggregate totals
      const totals = analytics.reduce((acc, curr) => ({
        emailsSent: acc.emailsSent + curr.emailsSent,
        emailsDelivered: acc.emailsDelivered + curr.emailsDelivered,
        emailsOpened: acc.emailsOpened + curr.emailsOpened,
        emailsClicked: acc.emailsClicked + curr.emailsClicked,
        smsSent: acc.smsSent + curr.smsSent,
        smsDelivered: acc.smsDelivered + curr.smsDelivered,
        pushSent: acc.pushSent + curr.pushSent,
        pushDelivered: acc.pushDelivered + curr.pushDelivered
      }), {
        emailsSent: 0,
        emailsDelivered: 0,
        emailsOpened: 0,
        emailsClicked: 0,
        smsSent: 0,
        smsDelivered: 0,
        pushSent: 0,
        pushDelivered: 0
      });

      // Calculate rates
      const rates = {
        emailOpenRate: totals.emailsDelivered > 0 ? (totals.emailsOpened / totals.emailsDelivered * 100) : 0,
        emailClickRate: totals.emailsOpened > 0 ? (totals.emailsClicked / totals.emailsOpened * 100) : 0,
        emailDeliveryRate: totals.emailsSent > 0 ? (totals.emailsDelivered / totals.emailsSent * 100) : 0,
        smsDeliveryRate: totals.smsSent > 0 ? (totals.smsDelivered / totals.smsSent * 100) : 0
      };

      res.json({
        analytics,
        totals,
        rates
      });
    } catch (error) {
      console.error('Error fetching communication analytics:', error);
      res.status(500).json({ error: 'Failed to fetch analytics' });
    }
  }
);

// POST /api/customer-communications/trigger-workflow
// Manually trigger a workflow
router.post('/trigger-workflow',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  [
    body('workflowId').isString().notEmpty(),
    body('customerId').optional().isString(),
    body('projectId').optional().isString(),
    body('triggerData').optional().isObject()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { workflowId, customerId, projectId, triggerData } = req.body;

      const execution = await executeWorkflow(workflowId, customerId, projectId, triggerData);

      res.status(201).json(execution);
    } catch (error) {
      console.error('Error triggering workflow:', error);
      res.status(500).json({ error: 'Failed to trigger workflow' });
    }
  }
);

// Helper function to send communication
async function sendCommunication(communication: any) {
  try {
    await prisma.communication.update({
      where: { id: communication.id },
      data: { status: 'SENDING' }
    });

    if (communication.channel === 'EMAIL' && communication.recipientEmail) {
      await emailTransporter.sendMail({
        from: process.env.FROM_EMAIL,
        to: communication.recipientEmail,
        subject: communication.subject,
        html: communication.content
      });
    } else if (communication.channel === 'SMS' && communication.recipientPhone && smsClient) {
      await smsClient.messages.create({
        body: communication.content,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: communication.recipientPhone
      });
    }

    await prisma.communication.update({
      where: { id: communication.id },
      data: { 
        status: 'SENT',
        sentAt: new Date()
      }
    });

  } catch (error) {
    console.error('Error sending communication:', error);
    await prisma.communication.update({
      where: { id: communication.id },
      data: { 
        status: 'FAILED',
        errorMessage: error.message
      }
    });
  }
}

// Helper function to execute workflow
async function executeWorkflow(workflowId: string, customerId?: string, projectId?: string, triggerData?: any) {
  const execution = await prisma.workflowExecution.create({
    data: {
      workflowId,
      customerId,
      projectId,
      triggerData,
      status: 'RUNNING'
    }
  });

  // Get workflow steps
  const workflow = await prisma.communicationWorkflow.findUnique({
    where: { id: workflowId },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
        include: { template: true }
      }
    }
  });

  if (!workflow) {
    throw new Error('Workflow not found');
  }

  // Schedule each step
  for (const step of workflow.steps) {
    const scheduledFor = new Date();
    scheduledFor.setMinutes(scheduledFor.getMinutes() + step.delayMinutes);

    await prisma.workflowStepExecution.create({
      data: {
        executionId: execution.id,
        stepId: step.id,
        scheduledFor,
        status: 'SCHEDULED'
      }
    });
  }

  return execution;
}

// GET /api/customer-communications/unsubscribes
// Get unsubscribe list
router.get('/unsubscribes',
  authenticate,
  authorize(['ADMIN', 'MANAGER']),
  async (req, res) => {
    try {
      const unsubscribes = await prisma.communicationUnsubscribe.findMany({
        orderBy: { unsubscribedAt: 'desc' }
      });

      res.json(unsubscribes);
    } catch (error) {
      console.error('Error fetching unsubscribes:', error);
      res.status(500).json({ error: 'Failed to fetch unsubscribes' });
    }
  }
);

// POST /api/customer-communications/unsubscribe
// Add email to unsubscribe list
router.post('/unsubscribe',
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('type').optional().isIn(['ALL', 'MARKETING', 'TRANSACTIONAL', 'PROJECT_UPDATES', 'REMINDERS']),
    body('reason').optional().isString()
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, type = 'ALL', reason, customerId } = req.body;

      const unsubscribe = await prisma.communicationUnsubscribe.upsert({
        where: {
          email_unsubscribeType: {
            email,
            unsubscribeType: type
          }
        },
        create: {
          email,
          unsubscribeType: type,
          reason,
          customerId
        },
        update: {
          reason,
          customerId,
          unsubscribedAt: new Date()
        }
      });

      res.status(201).json({ message: 'Successfully unsubscribed', unsubscribe });
    } catch (error) {
      console.error('Error processing unsubscribe:', error);
      res.status(500).json({ error: 'Failed to process unsubscribe' });
    }
  }
);

export default router;