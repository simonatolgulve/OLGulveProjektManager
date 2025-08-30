import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest } from '../middleware/error-handler';
import { funnelAnalyticsService } from '../services/funnel-analytics';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { FunnelStage, ConversionEventType } from '@prisma/client';

const router = Router();

// Validation schemas
const createStageDefinitionSchema = z.object({
  name: z.string().min(1, 'Stage name is required'),
  stage: z.nativeEnum(FunnelStage),
  description: z.string().optional(),
  conditions: z.object({
    leadScore: z.object({
      min: z.number().optional(),
      max: z.number().optional()
    }).optional(),
    engagementThreshold: z.number().optional(),
    requiredActions: z.array(z.string()).optional(),
    timeInStage: z.object({
      min: z.number().optional(), // minutes
      max: z.number().optional()
    }).optional()
  }),
  order: z.number().positive()
});

const trackConversionEventSchema = z.object({
  leadId: z.string().cuid(),
  eventType: z.nativeEnum(ConversionEventType),
  eventData: z.object({}).passthrough().optional(),
  value: z.number().positive().optional(),
  source: z.string().optional(),
  campaign: z.string().optional(),
  sessionId: z.string().optional(),
  metadata: z.object({}).passthrough().optional()
});

const createCohortSchema = z.object({
  name: z.string().min(1, 'Cohort name is required'),
  description: z.string().optional(),
  criteria: z.object({
    dateRange: z.object({
      start: z.string().datetime(),
      end: z.string().datetime()
    }),
    leadSources: z.array(z.string()).optional(),
    campaignIds: z.array(z.string()).optional(),
    leadScore: z.object({
      min: z.number().optional(),
      max: z.number().optional()
    }).optional(),
    engagementLevel: z.enum(['low', 'medium', 'high']).optional(),
    customFilters: z.object({}).passthrough().optional()
  }),
  startDate: z.string().datetime(),
  endDate: z.string().datetime().optional()
});

// GET /api/funnel-analytics/stages - List funnel stage definitions
router.get('/funnel-analytics/stages', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { isActive = true } = req.query;

  const stages = await prisma.funnelStageDefinition.findMany({
    where: { 
      ...(isActive !== undefined ? { isActive: isActive === 'true' } : {})
    },
    orderBy: { order: 'asc' },
    include: {
      _count: {
        select: {
          progressions: true,
          analytics: true
        }
      }
    }
  });

  sendSuccess(res, { stages });
}));

// POST /api/funnel-analytics/stages - Create stage definition
router.post('/funnel-analytics/stages', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(createStageDefinitionSchema), asyncHandler(async (req: Request, res: Response) => {
  const data = req.body;

  // Check if order is unique
  const existingStage = await prisma.funnelStageDefinition.findFirst({
    where: { 
      order: data.order,
      isActive: true
    }
  });

  if (existingStage) {
    return sendValidationError(res, 'A stage with this order already exists');
  }

  const stage = await prisma.funnelStageDefinition.create({
    data: {
      name: data.name,
      stage: data.stage,
      description: data.description,
      conditions: data.conditions,
      order: data.order
    }
  });

  sendSuccess(res, { stage }, 'Stage definition created successfully', 201);
}));

// PUT /api/funnel-analytics/stages/:id - Update stage definition
router.put('/funnel-analytics/stages/:id', requireAuth, requireRole(['ADMIN', 'MANAGER']), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const data = req.body;

  const existingStage = await prisma.funnelStageDefinition.findUnique({
    where: { id }
  });

  if (!existingStage) {
    return sendError(res, 'Stage definition not found', 404);
  }

  // Check order uniqueness if order is being changed
  if (data.order && data.order !== existingStage.order) {
    const conflictingStage = await prisma.funnelStageDefinition.findFirst({
      where: {
        order: data.order,
        isActive: true,
        id: { not: id }
      }
    });

    if (conflictingStage) {
      return sendValidationError(res, 'A stage with this order already exists');
    }
  }

  const stage = await prisma.funnelStageDefinition.update({
    where: { id },
    data: {
      name: data.name,
      description: data.description,
      conditions: data.conditions,
      order: data.order,
      isActive: data.isActive,
      updatedAt: new Date()
    }
  });

  sendSuccess(res, { stage }, 'Stage definition updated successfully');
}));

// POST /api/funnel-analytics/track-stage-entry - Track stage entry
router.post('/funnel-analytics/track-stage-entry', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { leadId, stage, metadata } = req.body;

  if (!leadId || !stage) {
    return sendValidationError(res, 'leadId and stage are required');
  }

  try {
    const progression = await funnelAnalyticsService.trackStageEntry(leadId, stage, metadata);
    sendSuccess(res, { progression }, 'Stage entry tracked successfully');
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// POST /api/funnel-analytics/track-stage-exit - Track stage exit
router.post('/funnel-analytics/track-stage-exit', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { leadId, metadata } = req.body;

  if (!leadId) {
    return sendValidationError(res, 'leadId is required');
  }

  try {
    await funnelAnalyticsService.trackStageExit(leadId, metadata);
    sendSuccess(res, null, 'Stage exit tracked successfully');
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// POST /api/funnel-analytics/track-conversion - Track conversion event
router.post('/funnel-analytics/track-conversion', requireAuth, validateRequest(trackConversionEventSchema), asyncHandler(async (req: Request, res: Response) => {
  const data = req.body;

  try {
    const conversionEvent = await funnelAnalyticsService.trackConversionEvent(
      data.leadId,
      data.eventType,
      data.eventData,
      data.value
    );
    sendSuccess(res, { conversionEvent }, 'Conversion event tracked successfully');
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/analysis - Generate funnel analysis
router.get('/funnel-analytics/analysis', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const {
    startDate,
    endDate,
    cohortId
  } = req.query;

  if (!startDate || !endDate) {
    return sendValidationError(res, 'startDate and endDate are required');
  }

  try {
    const analysis = await funnelAnalyticsService.generateFunnelAnalysis(
      new Date(startDate as string),
      new Date(endDate as string),
      cohortId as string
    );
    sendSuccess(res, { analysis });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/conversion-paths - Analyze conversion paths
router.get('/funnel-analytics/conversion-paths', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate } = req.query;

  if (!startDate || !endDate) {
    return sendValidationError(res, 'startDate and endDate are required');
  }

  try {
    const pathAnalysis = await funnelAnalyticsService.analyzeConversionPaths(
      new Date(startDate as string),
      new Date(endDate as string)
    );
    sendSuccess(res, { pathAnalysis });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/real-time - Get real-time metrics
router.get('/funnel-analytics/real-time', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  try {
    const metrics = await funnelAnalyticsService.getRealTimeMetrics();
    sendSuccess(res, { metrics });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/cohorts - List cohorts
router.get('/funnel-analytics/cohorts', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const {
    isActive = true,
    page = 1,
    limit = 50
  } = req.query;

  const skip = (Number(page) - 1) * Number(limit);
  const where: any = {};
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const [cohorts, total] = await Promise.all([
    prisma.cohortDefinition.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { analysis: true }
        }
      }
    }),
    prisma.cohortDefinition.count({ where })
  ]);

  sendSuccess(res, {
    cohorts,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

// POST /api/funnel-analytics/cohorts - Create cohort
router.post('/funnel-analytics/cohorts', requireAuth, requireRole(['ADMIN', 'MANAGER']), validateRequest(createCohortSchema), asyncHandler(async (req: Request, res: Response) => {
  const data = req.body;

  const cohort = await prisma.cohortDefinition.create({
    data: {
      name: data.name,
      description: data.description,
      criteria: data.criteria,
      startDate: new Date(data.startDate),
      endDate: data.endDate ? new Date(data.endDate) : undefined
    }
  });

  sendSuccess(res, { cohort }, 'Cohort created successfully', 201);
}));

// GET /api/funnel-analytics/cohorts/:id/analysis - Get cohort analysis
router.get('/funnel-analytics/cohorts/:id/analysis', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const cohort = await prisma.cohortDefinition.findUnique({
    where: { id }
  });

  if (!cohort) {
    return sendError(res, 'Cohort not found', 404);
  }

  try {
    const analysis = await funnelAnalyticsService.performCohortAnalysis(id);
    sendSuccess(res, { analysis });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/lead/:leadId/progression - Get lead's funnel progression
router.get('/funnel-analytics/lead/:leadId/progression', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { leadId } = req.params;

  const progressions = await prisma.funnelProgression.findMany({
    where: { leadId },
    orderBy: { enteredAt: 'asc' },
    include: {
      stage: {
        select: {
          id: true,
          name: true,
          stage: true,
          order: true
        }
      }
    }
  });

  const conversionEvents = await prisma.conversionEvent.findMany({
    where: { leadId },
    orderBy: { timestamp: 'asc' }
  });

  // Calculate progression metrics
  const totalDuration = progressions.reduce((sum, p) => sum + (p.duration || 0), 0);
  const currentStage = progressions.find(p => !p.exitedAt);
  const completedStages = progressions.filter(p => p.exitedAt).length;

  const progressionSummary = {
    totalStages: progressions.length,
    completedStages,
    currentStage: currentStage ? {
      id: currentStage.stage.id,
      name: currentStage.stage.name,
      stage: currentStage.stage.stage,
      enteredAt: currentStage.enteredAt,
      duration: currentStage.duration
    } : null,
    totalDurationMinutes: totalDuration,
    conversionEvents: conversionEvents.length,
    totalValue: conversionEvents.reduce((sum, e) => sum + parseFloat(e.value?.toString() || '0'), 0)
  };

  sendSuccess(res, {
    leadId,
    progressions,
    conversionEvents,
    summary: progressionSummary
  });
}));

// GET /api/funnel-analytics/dashboard - Get analytics dashboard data
router.get('/funnel-analytics/dashboard', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const {
    period = '30', // days
    compareWith = 'previous' // previous period or specific date
  } = req.query;

  const days = parseInt(period as string);
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  try {
    // Get current period analysis
    const currentAnalysis = await funnelAnalyticsService.generateFunnelAnalysis(startDate, endDate);

    // Get comparison period
    const compareStartDate = new Date(startDate);
    const compareEndDate = new Date(endDate);
    compareStartDate.setDate(compareStartDate.getDate() - days);
    compareEndDate.setDate(compareEndDate.getDate() - days);
    
    const compareAnalysis = await funnelAnalyticsService.generateFunnelAnalysis(
      compareStartDate, 
      compareEndDate
    );

    // Get real-time metrics
    const realTimeMetrics = await funnelAnalyticsService.getRealTimeMetrics();

    // Calculate key metrics comparison
    const comparison = {
      totalLeads: {
        current: currentAnalysis.totalLeads,
        previous: compareAnalysis.totalLeads,
        change: compareAnalysis.totalLeads > 0 ? 
          ((currentAnalysis.totalLeads - compareAnalysis.totalLeads) / compareAnalysis.totalLeads) * 100 : 0
      },
      conversionRate: {
        current: currentAnalysis.overallConversionRate,
        previous: compareAnalysis.overallConversionRate,
        change: compareAnalysis.overallConversionRate > 0 ?
          ((currentAnalysis.overallConversionRate - compareAnalysis.overallConversionRate) / compareAnalysis.overallConversionRate) * 100 : 0
      },
      totalRevenue: {
        current: currentAnalysis.totalRevenue,
        previous: compareAnalysis.totalRevenue,
        change: compareAnalysis.totalRevenue > 0 ?
          ((currentAnalysis.totalRevenue - compareAnalysis.totalRevenue) / compareAnalysis.totalRevenue) * 100 : 0
      },
      avgTimeToConversion: {
        current: currentAnalysis.avgTimeToConversion,
        previous: compareAnalysis.avgTimeToConversion,
        change: compareAnalysis.avgTimeToConversion > 0 ?
          ((currentAnalysis.avgTimeToConversion - compareAnalysis.avgTimeToConversion) / compareAnalysis.avgTimeToConversion) * 100 : 0
      }
    };

    sendSuccess(res, {
      period: {
        days,
        startDate,
        endDate
      },
      currentAnalysis,
      comparison,
      realTimeMetrics,
      insights: [
        ...currentAnalysis.bottlenecks.map(b => `${b.stage} stage is a bottleneck (${b.avgDuration} min avg duration)`),
        ...currentAnalysis.dropOffPoints.map(d => `High drop-off rate (${d.dropOffRate.toFixed(1)}%) from ${d.fromStage} to ${d.toStage}`)
      ]
    });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// GET /api/funnel-analytics/optimization-recommendations - Get optimization recommendations
router.get('/funnel-analytics/optimization-recommendations', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { period = '30' } = req.query;

  const days = parseInt(period as string);
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  try {
    const analysis = await funnelAnalyticsService.generateFunnelAnalysis(startDate, endDate);
    
    const recommendations = [];

    // Analyze bottlenecks
    for (const bottleneck of analysis.bottlenecks) {
      if (bottleneck.impact === 'high') {
        recommendations.push({
          type: 'bottleneck',
          priority: 'high',
          stage: bottleneck.stage,
          issue: `${bottleneck.stage} stage has high average duration (${bottleneck.avgDuration} minutes)`,
          recommendations: [
            'Review automation rules for this stage',
            'Implement faster lead qualification criteria',
            'Add more touchpoints to accelerate progression',
            'Analyze common delay patterns in this stage'
          ]
        });
      }
    }

    // Analyze drop-offs
    for (const dropOff of analysis.dropOffPoints) {
      if (dropOff.dropOffRate > 60) {
        recommendations.push({
          type: 'dropoff',
          priority: 'high',
          stages: [dropOff.fromStage, dropOff.toStage],
          issue: `High drop-off rate (${dropOff.dropOffRate.toFixed(1)}%) from ${dropOff.fromStage} to ${dropOff.toStage}`,
          recommendations: [
            'Review transition criteria between these stages',
            'Implement re-engagement campaigns for dropped leads',
            'Analyze content effectiveness in the first stage',
            'Consider A/B testing different approaches'
          ]
        });
      }
    }

    // Analyze conversion rate
    if (analysis.overallConversionRate < 5) {
      recommendations.push({
        type: 'conversion',
        priority: 'medium',
        issue: `Overall conversion rate is low (${analysis.overallConversionRate.toFixed(1)}%)`,
        recommendations: [
          'Review lead qualification criteria',
          'Implement lead scoring improvements',
          'Enhance nurturing campaign content',
          'Analyze successful conversion patterns',
          'Consider segmenting leads for targeted approaches'
        ]
      });
    }

    sendSuccess(res, {
      period: { days, startDate, endDate },
      totalRecommendations: recommendations.length,
      highPriority: recommendations.filter(r => r.priority === 'high').length,
      recommendations
    });
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

// POST /api/funnel-analytics/update-cohorts - Update cohort analysis (admin only)
router.post('/funnel-analytics/update-cohorts', requireAuth, requireRole(['ADMIN']), asyncHandler(async (req: Request, res: Response) => {
  try {
    await funnelAnalyticsService.updateCohortAnalysis();
    sendSuccess(res, null, 'Cohort analysis updated successfully');
  } catch (error) {
    sendError(res, error.message, 500);
  }
}));

export default router;