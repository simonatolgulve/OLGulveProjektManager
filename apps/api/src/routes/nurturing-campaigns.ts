import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest } from '../middleware/error-handler';
import { campaignAutomationService } from '../services/campaign-automation';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { CampaignStatus, CampaignTriggerType, CampaignContentType } from '@prisma/client';

const router = Router();

// Validation schemas
const createCampaignSchema = z.object({
  name: z.string().min(1, 'Campaign name is required'),
  description: z.string().optional(),
  triggerType: z.nativeEnum(CampaignTriggerType),
  targetAudience: z.object({
    leadStatus: z.array(z.string()).optional(),
    scoreRange: z.object({
      min: z.number().optional(),
      max: z.number().optional()
    }).optional(),
    sources: z.array(z.string()).optional(),
    engagementThreshold: z.number().optional(),
    tags: z.array(z.string()).optional()
  }),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  maxDuration: z.number().positive().optional(),
  frequency: z.object({
    maxPerDay: z.number().positive().optional(),
    maxPerWeek: z.number().positive().optional(),
    respectUnsubscribe: z.boolean().default(true)
  }).optional(),
  personalization: z.object({
    useFirstName: z.boolean().default(true),
    useCompany: z.boolean().default(true),
    useBehaviorData: z.boolean().default(true),
    useEngagementHistory: z.boolean().default(true)
  }).optional(),
  timingRules: z.object({
    respectTimeZone: z.boolean().default(true),
    avoidWeekends: z.boolean().default(true),
    preferredHours: z.array(z.number().min(0).max(23)).optional(),
    preferredDays: z.array(z.number().min(0).max(6)).optional()
  }).optional()
});

const createCampaignStepSchema = z.object({
  campaignId: z.string().cuid(),
  stepNumber: z.number().positive(),
  name: z.string().min(1, 'Step name is required'),
  contentType: z.nativeEnum(CampaignContentType),
  delay: z.number().min(0), // Hours
  content: z.object({
    subject: z.string().optional(),
    body: z.string(),
    attachments: z.array(z.string()).optional(),
    ctaText: z.string().optional(),
    ctaUrl: z.string().url().optional()
  }),
  conditions: z.object({
    requiresPreviousStep: z.boolean().default(true),
    scoreThreshold: z.number().optional(),
    engagementRequired: z.boolean().default(false),
    waitForEngagement: z.number().optional() // Hours to wait for engagement
  }).optional()
});

const updateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  status: z.nativeEnum(CampaignStatus).optional(),
  targetAudience: z.object({}).passthrough().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  maxDuration: z.number().positive().optional(),
  isActive: z.boolean().optional()
});

// GET /api/nurturing-campaigns - List campaigns
router.get('/nurturing-campaigns', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const {
    status,
    triggerType,
    isActive,
    page = 1,
    limit = 50,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = req.query;

  const skip = (Number(page) - 1) * Number(limit);

  const where: any = {};
  if (status) where.status = status;
  if (triggerType) where.triggerType = triggerType;
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const [campaigns, total] = await Promise.all([
    prisma.nurturingCampaign.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { [sortBy as string]: sortOrder },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        steps: {
          orderBy: { stepNumber: 'asc' },
          select: { id: true, stepNumber: true, name: true, contentType: true, delay: true }
        },
        _count: {
          select: {
            executions: true,
            metrics: true
          }
        }
      }
    }),
    prisma.nurturingCampaign.count({ where })
  ]);

  sendSuccess(res, {
    campaigns,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

// GET /api/nurturing-campaigns/:id - Get campaign details
router.get('/nurturing-campaigns/:id', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id },
    include: {
      createdBy: {
        select: { id: true, name: true, email: true }
      },
      steps: {
        orderBy: { stepNumber: 'asc' }
      },
      executions: {
        take: 10,
        orderBy: { startedAt: 'desc' },
        include: {
          lead: {
            select: { id: true, firstName: true, lastName: true, email: true, status: true }
          }
        }
      },
      metrics: {
        take: 30,
        orderBy: { date: 'desc' }
      }
    }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  sendSuccess(res, { campaign });
}));

// POST /api/nurturing-campaigns - Create campaign
router.post('/nurturing-campaigns', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(createCampaignSchema), asyncHandler(async (req: Request, res: Response) => {
  const data = req.body;
  const userId = req.user!.id;

  const campaign = await prisma.nurturingCampaign.create({
    data: {
      ...data,
      createdById: userId,
      startDate: data.startDate ? new Date(data.startDate) : undefined,
      endDate: data.endDate ? new Date(data.endDate) : undefined,
      targetAudience: data.targetAudience,
      frequency: data.frequency || {},
      personalization: data.personalization || {},
      timingRules: data.timingRules || {}
    },
    include: {
      createdBy: {
        select: { id: true, name: true, email: true }
      }
    }
  });

  sendSuccess(res, { campaign }, 'Campaign created successfully', 201);
}));

// PUT /api/nurturing-campaigns/:id - Update campaign
router.put('/nurturing-campaigns/:id', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(updateCampaignSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const data = req.body;

  const existingCampaign = await prisma.nurturingCampaign.findUnique({
    where: { id }
  });

  if (!existingCampaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  const campaign = await prisma.nurturingCampaign.update({
    where: { id },
    data: {
      ...data,
      startDate: data.startDate ? new Date(data.startDate) : undefined,
      endDate: data.endDate ? new Date(data.endDate) : undefined,
      updatedAt: new Date()
    },
    include: {
      createdBy: {
        select: { id: true, name: true, email: true }
      },
      steps: {
        orderBy: { stepNumber: 'asc' }
      }
    }
  });

  sendSuccess(res, { campaign }, 'Campaign updated successfully');
}));

// DELETE /api/nurturing-campaigns/:id - Delete campaign
router.delete('/nurturing-campaigns/:id', requireAuth, requireRole(['ADMIN']), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id },
    include: {
      executions: {
        where: { status: 'ACTIVE' }
      }
    }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  if (campaign.executions.length > 0) {
    return sendError(res, 'Cannot delete campaign with active executions', 400);
  }

  await prisma.nurturingCampaign.delete({
    where: { id }
  });

  sendSuccess(res, null, 'Campaign deleted successfully');
}));

// POST /api/nurturing-campaigns/:id/steps - Add campaign step
router.post('/nurturing-campaigns/:id/steps', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(createCampaignStepSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id: campaignId } = req.params;
  const data = req.body;

  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id: campaignId }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  const step = await prisma.campaignStep.create({
    data: {
      campaignId,
      stepNumber: data.stepNumber,
      name: data.name,
      contentType: data.contentType,
      delay: data.delay,
      content: data.content,
      conditions: data.conditions || {}
    }
  });

  sendSuccess(res, { step }, 'Campaign step created successfully', 201);
}));

// PUT /api/nurturing-campaigns/steps/:stepId - Update campaign step
router.put('/nurturing-campaigns/steps/:stepId', requireAuth, requireRole(['ADMIN', 'MANAGER']), asyncHandler(async (req: Request, res: Response) => {
  const { stepId } = req.params;
  const data = req.body;

  const existingStep = await prisma.campaignStep.findUnique({
    where: { id: stepId }
  });

  if (!existingStep) {
    return sendError(res, 'Campaign step not found', 404);
  }

  const step = await prisma.campaignStep.update({
    where: { id: stepId },
    data: {
      name: data.name,
      contentType: data.contentType,
      delay: data.delay,
      content: data.content,
      conditions: data.conditions,
      isActive: data.isActive,
      updatedAt: new Date()
    }
  });

  sendSuccess(res, { step }, 'Campaign step updated successfully');
}));

// DELETE /api/nurturing-campaigns/steps/:stepId - Delete campaign step
router.delete('/nurturing-campaigns/steps/:stepId', requireAuth, requireRole(['ADMIN', 'MANAGER']), asyncHandler(async (req: Request, res: Response) => {
  const { stepId } = req.params;

  const step = await prisma.campaignStep.findUnique({
    where: { id: stepId },
    include: {
      executions: true
    }
  });

  if (!step) {
    return sendError(res, 'Campaign step not found', 404);
  }

  if (step.executions.length > 0) {
    return sendError(res, 'Cannot delete step with existing executions', 400);
  }

  await prisma.campaignStep.delete({
    where: { id: stepId }
  });

  sendSuccess(res, null, 'Campaign step deleted successfully');
}));

// POST /api/nurturing-campaigns/:id/activate - Activate campaign
router.post('/nurturing-campaigns/:id/activate', requireAuth, requireRole(['ADMIN', 'MANAGER']), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id },
    include: {
      steps: true
    }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  if (campaign.steps.length === 0) {
    return sendError(res, 'Campaign must have at least one step before activation', 400);
  }

  const updatedCampaign = await prisma.nurturingCampaign.update({
    where: { id },
    data: {
      status: CampaignStatus.ACTIVE,
      isActive: true,
      startDate: campaign.startDate || new Date(),
      updatedAt: new Date()
    }
  });

  sendSuccess(res, { campaign: updatedCampaign }, 'Campaign activated successfully');
}));

// POST /api/nurturing-campaigns/:id/pause - Pause campaign
router.post('/nurturing-campaigns/:id/pause', requireAuth, requireRole(['ADMIN', 'MANAGER']), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const campaign = await prisma.nurturingCampaign.update({
    where: { id },
    data: {
      status: CampaignStatus.PAUSED,
      isActive: false,
      updatedAt: new Date()
    }
  });

  // Pause active executions
  await prisma.campaignExecution.updateMany({
    where: {
      campaignId: id,
      status: 'ACTIVE'
    },
    data: {
      status: 'PAUSED'
    }
  });

  sendSuccess(res, { campaign }, 'Campaign paused successfully');
}));

// GET /api/nurturing-campaigns/:id/performance - Get campaign performance
router.get('/nurturing-campaigns/:id/performance', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { 
    startDate,
    endDate,
    granularity = 'day'
  } = req.query;

  const campaign = await prisma.nurturingCampaign.findUnique({
    where: { id }
  });

  if (!campaign) {
    return sendError(res, 'Campaign not found', 404);
  }

  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate as string);
  if (endDate) dateFilter.lte = new Date(endDate as string);

  const metrics = await prisma.campaignMetrics.findMany({
    where: {
      campaignId: id,
      ...(Object.keys(dateFilter).length > 0 ? { date: dateFilter } : {})
    },
    orderBy: { date: 'asc' }
  });

  // Calculate totals
  const totals = metrics.reduce((acc, metric) => ({
    sent: acc.sent + metric.sent,
    delivered: acc.delivered + metric.delivered,
    opened: acc.opened + metric.opened,
    clicked: acc.clicked + metric.clicked,
    converted: acc.converted + metric.converted,
    unsubscribed: acc.unsubscribed + metric.unsubscribed,
    bounced: acc.bounced + metric.bounced,
    revenue: acc.revenue + parseFloat(metric.revenue.toString()),
    cost: acc.cost + parseFloat(metric.cost.toString())
  }), {
    sent: 0, delivered: 0, opened: 0, clicked: 0, converted: 0,
    unsubscribed: 0, bounced: 0, revenue: 0, cost: 0
  });

  // Calculate rates
  const rates = {
    openRate: totals.delivered > 0 ? (totals.opened / totals.delivered) * 100 : 0,
    clickRate: totals.opened > 0 ? (totals.clicked / totals.opened) * 100 : 0,
    conversionRate: totals.sent > 0 ? (totals.converted / totals.sent) * 100 : 0,
    unsubscribeRate: totals.sent > 0 ? (totals.unsubscribed / totals.sent) * 100 : 0,
    bounceRate: totals.sent > 0 ? (totals.bounced / totals.sent) * 100 : 0,
    roi: totals.cost > 0 ? ((totals.revenue - totals.cost) / totals.cost) * 100 : 0
  };

  sendSuccess(res, {
    campaign: {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status
    },
    performance: {
      totals,
      rates,
      metrics,
      summary: {
        dateRange: {
          start: metrics.length > 0 ? metrics[0].date : null,
          end: metrics.length > 0 ? metrics[metrics.length - 1].date : null
        },
        totalDays: metrics.length,
        avgDailyPerformance: {
          sent: metrics.length > 0 ? totals.sent / metrics.length : 0,
          openRate: metrics.reduce((sum, m) => sum + m.openRate, 0) / (metrics.length || 1),
          conversionRate: metrics.reduce((sum, m) => sum + m.conversionRate, 0) / (metrics.length || 1)
        }
      }
    }
  });
}));

// GET /api/nurturing-campaigns/:id/executions - Get campaign executions
router.get('/nurturing-campaigns/:id/executions', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const {
    status,
    page = 1,
    limit = 50
  } = req.query;

  const skip = (Number(page) - 1) * Number(limit);
  const where: any = { campaignId: id };
  if (status) where.status = status;

  const [executions, total] = await Promise.all([
    prisma.campaignExecution.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { startedAt: 'desc' },
      include: {
        lead: {
          select: { 
            id: true, 
            firstName: true, 
            lastName: true, 
            email: true, 
            status: true,
            scores: {
              orderBy: { calculatedAt: 'desc' },
              take: 1,
              select: { score: true }
            }
          }
        },
        stepExecutions: {
          take: 5,
          orderBy: { scheduledAt: 'desc' },
          include: {
            step: {
              select: { stepNumber: true, name: true, contentType: true }
            }
          }
        }
      }
    }),
    prisma.campaignExecution.count({ where })
  ]);

  sendSuccess(res, {
    executions,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

// POST /api/nurturing-campaigns/trigger-behavior - Trigger behavior-based evaluation
router.post('/nurturing-campaigns/trigger-behavior', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { leadId, behaviorData } = req.body;

  if (!leadId || !behaviorData) {
    return sendValidationError(res, 'leadId and behaviorData are required');
  }

  try {
    await campaignAutomationService.evaluateBehaviorTriggers(leadId, behaviorData);
    sendSuccess(res, null, 'Behavior triggers evaluated successfully');
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

export default router;