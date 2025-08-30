import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { leadAnalyticsService } from '../services/lead-analytics';
import { z } from 'zod';

const router = Router();

// Validation schemas
const generateAnalyticsSchema = z.object({
  date: z.string().datetime(),
  forceRegenerate: z.boolean().default(false)
});

const dateRangeSchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  period: z.enum(['daily', 'weekly', 'monthly']).default('daily')
});

const batchGenerateSchema = z.object({
  startDate: z.string().datetime(),
  endDate: z.string().datetime()
});

// GET /api/lead-analytics/dashboard - Get comprehensive dashboard metrics
router.get('/dashboard', asyncHandler(async (req: Request, res: Response) => {
  const validation = dateRangeSchema.safeParse(req.query);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { startDate, endDate, period } = validation.data;

  try {
    const metrics = await leadAnalyticsService.getDashboardMetrics(
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined,
      period
    );

    sendSuccess(res, 'Dashboard metrics retrieved successfully', { metrics });
  } catch (error) {
    console.error('Error retrieving dashboard metrics:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve dashboard metrics', 500);
  }
}));

// GET /api/lead-analytics/funnel - Get lead conversion funnel
router.get('/funnel', asyncHandler(async (req: Request, res: Response) => {
  try {
    const funnel = await leadAnalyticsService.getFunnelAnalysis();
    
    sendSuccess(res, 'Lead funnel retrieved successfully', { funnel });
  } catch (error) {
    console.error('Error retrieving lead funnel:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve lead funnel', 500);
  }
}));

// GET /api/lead-analytics/sources - Get lead performance by source
router.get('/sources', asyncHandler(async (req: Request, res: Response) => {
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : 
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // Default to last 30 days
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();

  try {
    const sources = await leadAnalyticsService.getSourcePerformance(startDate, endDate);
    
    sendSuccess(res, 'Source performance retrieved successfully', { sources });
  } catch (error) {
    console.error('Error retrieving source performance:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve source performance', 500);
  }
}));

// GET /api/lead-analytics/top-performers - Get top performing leads
router.get('/top-performers', asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 10;

  try {
    const topPerformers = await leadAnalyticsService.getTopPerformers(limit);
    
    sendSuccess(res, 'Top performers retrieved successfully', { topPerformers });
  } catch (error) {
    console.error('Error retrieving top performers:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve top performers', 500);
  }
}));

// GET /api/lead-analytics/score-distribution - Get lead score distribution
router.get('/score-distribution', asyncHandler(async (req: Request, res: Response) => {
  try {
    const distribution = await leadAnalyticsService.getScoreDistribution();
    
    sendSuccess(res, 'Score distribution retrieved successfully', { distribution });
  } catch (error) {
    console.error('Error retrieving score distribution:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve score distribution', 500);
  }
}));

// GET /api/lead-analytics/leads/:id/lifecycle - Get lead lifecycle analytics
router.get('/leads/:id/lifecycle', asyncHandler(async (req: Request, res: Response) => {
  const { id: leadId } = req.params;

  try {
    const lifecycle = await leadAnalyticsService.getLeadLifecycleAnalytics(leadId);
    
    sendSuccess(res, 'Lead lifecycle analytics retrieved successfully', { lifecycle });
  } catch (error) {
    console.error('Error retrieving lead lifecycle:', error);
    
    if (error instanceof Error && error.message.includes('not found')) {
      sendError(res, 'Not Found', error.message, 404);
    } else {
      sendError(res, 'Internal Server Error', 'Failed to retrieve lead lifecycle', 500);
    }
  }
}));

// POST /api/lead-analytics/generate - Generate analytics for a specific date
router.post('/generate', asyncHandler(async (req: Request, res: Response) => {
  const validation = generateAnalyticsSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { date, forceRegenerate } = validation.data;

  try {
    const targetDate = new Date(date);
    
    // Check if analytics already exist for this date
    if (!forceRegenerate) {
      const existing = await prisma.leadAnalytics.findUnique({
        where: {
          date_period: {
            date: targetDate,
            period: 'daily'
          }
        }
      });

      if (existing) {
        return sendSuccess(res, 'Analytics already exist for this date', { 
          analytics: existing,
          regenerated: false 
        });
      }
    }

    await leadAnalyticsService.generateDailyAnalytics(targetDate);
    
    const analytics = await prisma.leadAnalytics.findUnique({
      where: {
        date_period: {
          date: targetDate,
          period: 'daily'
        }
      }
    });

    sendSuccess(res, 'Analytics generated successfully', { 
      analytics,
      regenerated: forceRegenerate 
    });
  } catch (error) {
    console.error('Error generating analytics:', error);
    sendError(res, 'Internal Server Error', 'Failed to generate analytics', 500);
  }
}));

// POST /api/lead-analytics/batch-generate - Generate analytics for date range
router.post('/batch-generate', asyncHandler(async (req: Request, res: Response) => {
  const validation = batchGenerateSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { startDate, endDate } = validation.data;

  try {
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    // Validate date range
    const maxDays = 90; // Limit to prevent excessive processing
    const daysDiff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    
    if (daysDiff > maxDays) {
      return sendError(res, 'Validation Error', 
        `Date range too large. Maximum ${maxDays} days allowed.`, 400);
    }

    if (start > end) {
      return sendError(res, 'Validation Error', 'Start date must be before end date', 400);
    }

    await leadAnalyticsService.generateAnalyticsForDateRange(start, end);
    
    sendSuccess(res, 'Batch analytics generation completed', {
      startDate: start,
      endDate: end,
      daysProcessed: daysDiff + 1
    });
  } catch (error) {
    console.error('Error in batch analytics generation:', error);
    sendError(res, 'Internal Server Error', 'Failed to generate batch analytics', 500);
  }
}));

// GET /api/lead-analytics/trends - Get trend data for charts
router.get('/trends', asyncHandler(async (req: Request, res: Response) => {
  const period = req.query.period as string || 'daily';
  const days = parseInt(req.query.days as string) || 30;
  const metric = req.query.metric as string || 'leads';

  try {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

    const analytics = await prisma.leadAnalytics.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        period
      },
      orderBy: { date: 'asc' }
    });

    let trendData;
    switch (metric) {
      case 'conversions':
        trendData = analytics.map(a => ({
          date: a.date.toISOString().split('T')[0],
          value: a.convertedLeads
        }));
        break;
      case 'revenue':
        trendData = analytics.map(a => ({
          date: a.date.toISOString().split('T')[0],
          value: parseFloat(a.totalRevenue.toString())
        }));
        break;
      case 'scores':
        trendData = analytics.map(a => ({
          date: a.date.toISOString().split('T')[0],
          value: a.averageScore
        }));
        break;
      case 'qualified':
        trendData = analytics.map(a => ({
          date: a.date.toISOString().split('T')[0],
          value: a.qualifiedLeads
        }));
        break;
      default: // leads
        trendData = analytics.map(a => ({
          date: a.date.toISOString().split('T')[0],
          value: a.newLeads
        }));
    }

    sendSuccess(res, 'Trend data retrieved successfully', { 
      trends: trendData,
      metric,
      period,
      dateRange: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error) {
    console.error('Error retrieving trend data:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve trend data', 500);
  }
}));

// GET /api/lead-analytics/comparison - Compare periods
router.get('/comparison', asyncHandler(async (req: Request, res: Response) => {
  const currentStart = req.query.currentStart ? new Date(req.query.currentStart as string) : 
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const currentEnd = req.query.currentEnd ? new Date(req.query.currentEnd as string) : new Date();
  
  // Calculate previous period with same duration
  const duration = currentEnd.getTime() - currentStart.getTime();
  const previousStart = new Date(currentStart.getTime() - duration);
  const previousEnd = new Date(currentStart.getTime());

  try {
    const [currentMetrics, previousMetrics] = await Promise.all([
      leadAnalyticsService.getDashboardMetrics(currentStart, currentEnd),
      leadAnalyticsService.getDashboardMetrics(previousStart, previousEnd)
    ]);

    const comparison = {
      current: {
        period: { start: currentStart, end: currentEnd },
        metrics: currentMetrics.summary
      },
      previous: {
        period: { start: previousStart, end: previousEnd },
        metrics: previousMetrics.summary
      },
      changes: {
        totalLeads: {
          absolute: currentMetrics.summary.totalLeads - previousMetrics.summary.totalLeads,
          percentage: previousMetrics.summary.totalLeads > 0 ? 
            ((currentMetrics.summary.totalLeads - previousMetrics.summary.totalLeads) / previousMetrics.summary.totalLeads) * 100 : 0
        },
        conversions: {
          absolute: currentMetrics.summary.convertedLeads - previousMetrics.summary.convertedLeads,
          percentage: previousMetrics.summary.convertedLeads > 0 ? 
            ((currentMetrics.summary.convertedLeads - previousMetrics.summary.convertedLeads) / previousMetrics.summary.convertedLeads) * 100 : 0
        },
        revenue: {
          absolute: currentMetrics.summary.totalRevenue - previousMetrics.summary.totalRevenue,
          percentage: previousMetrics.summary.totalRevenue > 0 ? 
            ((currentMetrics.summary.totalRevenue - previousMetrics.summary.totalRevenue) / previousMetrics.summary.totalRevenue) * 100 : 0
        },
        conversionRate: {
          absolute: currentMetrics.summary.conversionRate - previousMetrics.summary.conversionRate,
          percentage: previousMetrics.summary.conversionRate > 0 ? 
            ((currentMetrics.summary.conversionRate - previousMetrics.summary.conversionRate) / previousMetrics.summary.conversionRate) * 100 : 0
        }
      }
    };

    sendSuccess(res, 'Period comparison retrieved successfully', { comparison });
  } catch (error) {
    console.error('Error retrieving period comparison:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve period comparison', 500);
  }
}));

// GET /api/lead-analytics/cohort - Get cohort analysis
router.get('/cohort', asyncHandler(async (req: Request, res: Response) => {
  const cohortBy = req.query.cohortBy as string || 'month'; // month, week, source
  const metric = req.query.metric as string || 'conversion'; // conversion, revenue

  try {
    let cohortData;

    if (cohortBy === 'source') {
      // Cohort by lead source
      const sources = await prisma.lead.groupBy({
        by: ['source'],
        _count: true,
        orderBy: { _count: { _all: 'desc' } },
        take: 10
      });

      cohortData = [];
      for (const source of sources) {
        const sourceLeads = await prisma.lead.findMany({
          where: { source: source.source },
          include: {
            salesCases: {
              select: {
                actualRevenue: true,
                stage: true
              }
            }
          }
        });

        const converted = sourceLeads.filter(lead => lead.status === 'CLOSED_WON').length;
        const totalRevenue = sourceLeads.reduce((sum, lead) => {
          return sum + lead.salesCases.reduce((caseSum, salesCase) => 
            caseSum + parseFloat(salesCase.actualRevenue?.toString() || '0'), 0);
        }, 0);

        cohortData.push({
          cohort: source.source || 'Unknown',
          totalLeads: source._count,
          converted,
          conversionRate: source._count > 0 ? (converted / source._count) * 100 : 0,
          totalRevenue,
          averageRevenue: converted > 0 ? totalRevenue / converted : 0
        });
      }
    } else {
      // Time-based cohort (monthly)
      const months = await prisma.lead.findMany({
        select: {
          createdAt: true,
          status: true,
          salesCases: {
            select: {
              actualRevenue: true
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });

      const cohortMap = new Map();
      months.forEach(lead => {
        const cohortKey = lead.createdAt.toISOString().substring(0, 7); // YYYY-MM
        if (!cohortMap.has(cohortKey)) {
          cohortMap.set(cohortKey, {
            cohort: cohortKey,
            totalLeads: 0,
            converted: 0,
            totalRevenue: 0
          });
        }
        
        const cohort = cohortMap.get(cohortKey);
        cohort.totalLeads++;
        if (lead.status === 'CLOSED_WON') {
          cohort.converted++;
          cohort.totalRevenue += lead.salesCases.reduce((sum, sc) => 
            sum + parseFloat(sc.actualRevenue?.toString() || '0'), 0);
        }
      });

      cohortData = Array.from(cohortMap.values()).map(cohort => ({
        ...cohort,
        conversionRate: cohort.totalLeads > 0 ? (cohort.converted / cohort.totalLeads) * 100 : 0,
        averageRevenue: cohort.converted > 0 ? cohort.totalRevenue / cohort.converted : 0
      }));
    }

    sendSuccess(res, 'Cohort analysis retrieved successfully', { 
      cohorts: cohortData,
      cohortBy,
      metric 
    });
  } catch (error) {
    console.error('Error retrieving cohort analysis:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve cohort analysis', 500);
  }
}));

// DELETE /api/lead-analytics/:date - Delete analytics for a specific date
router.delete('/:date', asyncHandler(async (req: Request, res: Response) => {
  const { date } = req.params;
  const period = req.query.period as string || 'daily';

  try {
    const targetDate = new Date(date);
    
    const deleted = await prisma.leadAnalytics.deleteMany({
      where: {
        date: targetDate,
        period
      }
    });

    sendSuccess(res, 'Analytics deleted successfully', {
      date: targetDate,
      period,
      deletedCount: deleted.count
    });
  } catch (error) {
    console.error('Error deleting analytics:', error);
    sendError(res, 'Internal Server Error', 'Failed to delete analytics', 500);
  }
}));

export default router;