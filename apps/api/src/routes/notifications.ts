import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest } from '../middleware/error-handler';
import { requireAuth, requireRole } from '../middleware/auth';
import { notificationService, NotificationTemplate } from '../services/notification';
import { campaignAutomationService } from '../services/campaign-automation';
import { z } from 'zod';

const router = Router();

// Validation schemas
const testNotificationSchema = z.object({
  leadId: z.string().cuid('Invalid lead ID'),
  type: z.enum(['EMAIL', 'SMS', 'BOTH']),
  template: z.enum(['WELCOME', 'FOLLOW_UP', 'RE_ENGAGEMENT', 'APPOINTMENT_REMINDER']).optional(),
  customTemplate: z.object({
    email: z.object({
      subject: z.string(),
      body: z.string(),
      attachments: z.array(z.object({
        filename: z.string(),
        content: z.string(),
        contentType: z.string().optional()
      })).optional()
    }).optional(),
    sms: z.object({
      body: z.string(),
      mediaUrls: z.array(z.string()).optional()
    }).optional()
  }).optional()
});

const sendBulkNotificationSchema = z.object({
  leadIds: z.array(z.string().cuid()).max(100, 'Maximum 100 leads per bulk send'),
  type: z.enum(['EMAIL', 'SMS', 'BOTH']),
  template: z.enum(['WELCOME', 'FOLLOW_UP', 'RE_ENGAGEMENT', 'APPOINTMENT_REMINDER']).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  campaign: z.string().optional(),
  respectUnsubscribe: z.boolean().default(true)
});

const triggerCampaignSchema = z.object({
  campaignId: z.string().cuid('Invalid campaign ID'),
  leadId: z.string().cuid('Invalid lead ID').optional(),
  leadIds: z.array(z.string().cuid()).optional(),
  forceStart: z.boolean().default(false)
});

// GET /api/notifications/status - Get notification service status
router.get('/notifications/status', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const serviceStatus = await notificationService.testServices();
  
  // Get recent notification statistics
  const since = new Date();
  since.setHours(since.getHours() - 24); // Last 24 hours
  
  const stats = await prisma.leadEngagement.groupBy({
    by: ['type'],
    where: {
      type: 'CUSTOM',
      timestamp: {
        gte: since
      }
    },
    _count: {
      id: true
    }
  });

  const notificationStats = stats.reduce((acc, stat) => {
    acc[stat.type] = stat._count.id;
    return acc;
  }, {} as any);

  sendSuccess(res, {
    services: serviceStatus,
    statistics: {
      period: '24h',
      emailsSent: notificationStats.EMAIL_SENT || 0,
      smsSent: notificationStats.SMS_SENT || 0,
      totalNotifications: notificationStats.NOTIFICATION_SENT || 0
    }
  });
}));

// POST /api/notifications/test - Test notification sending
router.post('/notifications/test', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(testNotificationSchema), asyncHandler(async (req: Request, res: Response) => {
  const { leadId, type, template, customTemplate } = req.body;

  // Get lead
  const lead = await prisma.lead.findUnique({
    where: { id: leadId }
  });

  if (!lead) {
    return sendError(res, 'Lead not found', 404);
  }

  let notificationTemplate: NotificationTemplate;

  // Use predefined template or custom template
  if (template) {
    switch (template) {
      case 'WELCOME':
        notificationTemplate = notificationService.getWelcomeNotification();
        break;
      case 'FOLLOW_UP':
        notificationTemplate = notificationService.getFollowUpNotification();
        break;
      case 'RE_ENGAGEMENT':
        notificationTemplate = notificationService.getReEngagementNotification();
        break;
      case 'APPOINTMENT_REMINDER':
        notificationTemplate = notificationService.getAppointmentReminderNotification();
        break;
      default:
        return sendValidationError(res, 'Invalid template type');
    }
  } else if (customTemplate) {
    notificationTemplate = {
      type,
      email: customTemplate.email,
      sms: customTemplate.sms,
      priority: 'NORMAL',
      campaign: 'test',
      tags: ['test']
    };
  } else {
    return sendValidationError(res, 'Either template or customTemplate must be provided');
  }

  // Override type if specified
  notificationTemplate.type = type;

  const recipient = notificationService.leadToRecipient(lead);
  const result = await notificationService.sendNotification(recipient, notificationTemplate);

  sendSuccess(res, {
    result,
    lead: {
      id: lead.id,
      name: `${lead.firstName} ${lead.lastName}`.trim(),
      email: lead.email,
      phone: lead.phone
    }
  }, result.success ? 'Test notification sent successfully' : 'Test notification failed');
}));

// POST /api/notifications/bulk - Send bulk notifications
router.post('/notifications/bulk', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(sendBulkNotificationSchema), asyncHandler(async (req: Request, res: Response) => {
  const { leadIds, type, template, priority, campaign, respectUnsubscribe } = req.body;

  // Get leads
  const leads = await prisma.lead.findMany({
    where: {
      id: { in: leadIds }
    }
  });

  if (leads.length === 0) {
    return sendError(res, 'No leads found', 404);
  }

  // Get template
  let notificationTemplate: NotificationTemplate;
  switch (template) {
    case 'WELCOME':
      notificationTemplate = notificationService.getWelcomeNotification();
      break;
    case 'FOLLOW_UP':
      notificationTemplate = notificationService.getFollowUpNotification();
      break;
    case 'RE_ENGAGEMENT':
      notificationTemplate = notificationService.getReEngagementNotification();
      break;
    case 'APPOINTMENT_REMINDER':
      notificationTemplate = notificationService.getAppointmentReminderNotification();
      break;
    default:
      return sendValidationError(res, 'Invalid template type');
  }

  // Override properties
  notificationTemplate.type = type;
  notificationTemplate.priority = priority;
  if (campaign) {
    notificationTemplate.campaign = campaign;
  }

  const recipients = leads.map(lead => notificationService.leadToRecipient(lead));
  const results = await notificationService.sendBulkNotifications(recipients, notificationTemplate, {
    respectUnsubscribe
  });

  const summary = {
    total: results.length,
    successful: results.filter(r => r.success).length,
    failed: results.filter(r => !r.success).length,
    errors: results.filter(r => !r.success).map(r => ({
      recipient: r.recipient.email || r.recipient.phone,
      errors: r.errors
    }))
  };

  sendSuccess(res, {
    summary,
    results: results.map(r => ({
      recipient: {
        id: r.recipient.id,
        email: r.recipient.email,
        phone: r.recipient.phone,
        name: `${r.recipient.firstName || ''} ${r.recipient.lastName || ''}`.trim()
      },
      success: r.success,
      errors: r.errors,
      timestamp: r.timestamp
    }))
  }, `Bulk notification completed: ${summary.successful}/${summary.total} successful`);
}));

// POST /api/notifications/trigger-campaign - Manually trigger campaign for lead(s)
router.post('/notifications/trigger-campaign', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(triggerCampaignSchema), asyncHandler(async (req: Request, res: Response) => {
  const { campaignId, leadId, leadIds, forceStart } = req.body;

  // Get campaign
  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id: campaignId },
    include: {
      steps: {
        orderBy: { stepNumber: 'asc' }
      }
    }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  if (!campaign.isActive && !forceStart) {
    return sendError(res, 'Campaign is not active. Use forceStart=true to override.', 400);
  }

  if (campaign.steps.length === 0) {
    return sendError(res, 'Campaign has no steps configured', 400);
  }

  // Determine leads to process
  const targetLeadIds = leadId ? [leadId] : (leadIds || []);
  if (targetLeadIds.length === 0) {
    return sendValidationError(res, 'Either leadId or leadIds must be provided');
  }

  const leads = await prisma.lead.findMany({
    where: {
      id: { in: targetLeadIds }
    }
  });

  if (leads.length === 0) {
    return sendError(res, 'No leads found', 404);
  }

  // Start campaign executions
  const results = [];
  for (const lead of leads) {
    try {
      // Check if already in campaign
      const existingExecution = await prisma.campaignExecution.findUnique({
        where: {
          campaignId_leadId: {
            campaignId: campaign.id,
            leadId: lead.id
          }
        }
      });

      if (existingExecution && existingExecution.status === 'ACTIVE' && !forceStart) {
        results.push({
          leadId: lead.id,
          success: false,
          error: 'Lead already in active campaign execution'
        });
        continue;
      }

      const execution = await campaignAutomationService.startCampaignExecution(campaign, lead);
      results.push({
        leadId: lead.id,
        executionId: execution.id,
        success: true
      });
    } catch (error) {
      results.push({
        leadId: lead.id,
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  const summary = {
    total: results.length,
    successful: results.filter(r => r.success).length,
    failed: results.filter(r => !r.success).length
  };

  sendSuccess(res, {
    campaign: {
      id: campaign.id,
      name: campaign.name,
      totalSteps: campaign.steps.length
    },
    summary,
    results
  }, `Campaign triggered: ${summary.successful}/${summary.total} successful`);
}));

// GET /api/notifications/engagement/:leadId - Get notification engagement history
router.get('/notifications/engagement/:leadId', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { leadId } = req.params;
  const { limit = 50, offset = 0 } = req.query;

  const lead = await prisma.lead.findUnique({
    where: { id: leadId }
  });

  if (!lead) {
    return sendError(res, 'Lead not found', 404);
  }

  const [engagements, total] = await Promise.all([
    prisma.leadEngagement.findMany({
      where: {
        leadId,
        OR: [
          { type: 'CUSTOM' },
          { type: 'EMAIL_OPEN' },
          { type: 'EMAIL_CLICK' }
        ]
      },
      orderBy: { timestamp: 'desc' },
      take: Number(limit),
      skip: Number(offset)
    }),
    prisma.leadEngagement.count({
      where: {
        leadId,
        OR: [
          { type: 'CUSTOM' },
          { type: 'EMAIL_OPEN' },
          { type: 'EMAIL_CLICK' }
        ]
      }
    })
  ]);

  const stats = await prisma.leadEngagement.groupBy({
    by: ['type'],
    where: {
      leadId,
      OR: [
        { type: 'CUSTOM' },
        { type: 'EMAIL_OPEN' },
        { type: 'EMAIL_CLICK' }
      ]
    },
    _count: {
      id: true
    }
  });

  const engagementStats = stats.reduce((acc, stat) => {
    acc[stat.type] = stat._count.id;
    return acc;
  }, {} as any);

  sendSuccess(res, {
    lead: {
      id: lead.id,
      name: `${lead.firstName} ${lead.lastName}`.trim(),
      email: lead.email,
      phone: lead.phone
    },
    engagements,
    pagination: {
      total,
      limit: Number(limit),
      offset: Number(offset),
      hasMore: total > Number(offset) + Number(limit)
    },
    statistics: {
      emailsSent: engagementStats.EMAIL_SENT || 0,
      smsSent: engagementStats.SMS_SENT || 0,
      emailsOpened: engagementStats.EMAIL_OPENED || 0,
      emailsClicked: engagementStats.EMAIL_CLICKED || 0,
      openRate: engagementStats.EMAIL_SENT ? 
        ((engagementStats.EMAIL_OPENED || 0) / engagementStats.EMAIL_SENT * 100).toFixed(1) + '%' : 
        'N/A',
      clickRate: engagementStats.EMAIL_OPENED ? 
        ((engagementStats.EMAIL_CLICKED || 0) / engagementStats.EMAIL_OPENED * 100).toFixed(1) + '%' : 
        'N/A'
    }
  });
}));

export default router;