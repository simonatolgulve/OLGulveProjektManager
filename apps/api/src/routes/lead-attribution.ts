import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { leadAttributionService, AttributionTouchpoint } from '../services/lead-attribution';
import { z } from 'zod';

const router = Router();

// Validation schemas
const trackTouchpointSchema = z.object({
  leadId: z.string().cuid(),
  channel: z.string().min(1),
  source: z.string().min(1),
  medium: z.string().min(1),
  campaign: z.string().optional(),
  content: z.string().optional(),
  term: z.string().optional(),
  referrerUrl: z.string().url().optional(),
  landingPage: z.string().url().optional(),
  sessionId: z.string().optional(),
  touchedAt: z.string().datetime().optional(),
  metadata: z.record(z.any()).optional()
});

const markConvertedSchema = z.object({
  leadId: z.string().cuid(),
  conversionValue: z.number().positive(),
  modelType: z.enum(['first_touch', 'last_touch', 'linear', 'time_decay', 'position_based']).default('linear')
});

const updateCampaignSchema = z.object({
  campaignId: z.string().min(1),
  campaignName: z.string().min(1),
  impressions: z.number().int().min(0).optional(),
  clicks: z.number().int().min(0).optional(),
  leads: z.number().int().min(0).optional(),
  conversions: z.number().int().min(0).optional(),
  revenue: z.number().min(0).optional(),
  cost: z.number().min(0).optional(),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime()
});

const parseUtmSchema = z.object({
  url: z.string().url()
});

// POST /api/lead-attribution/touchpoints - Track a new touchpoint
router.post('/touchpoints', asyncHandler(async (req: Request, res: Response) => {
  const validation = trackTouchpointSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const touchpoint: AttributionTouchpoint = {
      channel: data.channel,
      source: data.source,
      medium: data.medium,
      campaign: data.campaign,
      content: data.content,
      term: data.term,
      referrerUrl: data.referrerUrl,
      landingPage: data.landingPage,
      sessionId: data.sessionId,
      touchedAt: data.touchedAt ? new Date(data.touchedAt) : new Date(),
      metadata: data.metadata
    };

    const attribution = await leadAttributionService.trackTouchpoint(data.leadId, touchpoint);

    sendSuccess(res, 'Touchpoint tracked successfully', { attribution });
  } catch (error) {
    console.error('Error tracking touchpoint:', error);
    
    if (error instanceof Error && error.message.includes('not found')) {
      sendError(res, 'Not Found', error.message, 404);
    } else {
      sendError(res, 'Internal Server Error', 'Failed to track touchpoint', 500);
    }
  }
}));

// POST /api/lead-attribution/conversions - Mark lead as converted
router.post('/conversions', asyncHandler(async (req: Request, res: Response) => {
  const validation = markConvertedSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { leadId, conversionValue, modelType } = validation.data;

  try {
    await leadAttributionService.markLeadConverted(leadId, conversionValue, modelType);
    
    sendSuccess(res, 'Lead marked as converted successfully', {
      leadId,
      conversionValue,
      modelType
    });
  } catch (error) {
    console.error('Error marking lead as converted:', error);
    sendError(res, 'Internal Server Error', 'Failed to mark lead as converted', 500);
  }
}));

// GET /api/lead-attribution/leads/:id/report - Get attribution report for a lead
router.get('/leads/:id/report', asyncHandler(async (req: Request, res: Response) => {
  const { id: leadId } = req.params;

  try {
    const report = await leadAttributionService.getLeadAttributionReport(leadId);
    
    sendSuccess(res, 'Attribution report retrieved successfully', { report });
  } catch (error) {
    console.error('Error retrieving attribution report:', error);
    
    if (error instanceof Error && error.message.includes('not found')) {
      sendError(res, 'Not Found', error.message, 404);
    } else {
      sendError(res, 'Internal Server Error', 'Failed to retrieve attribution report', 500);
    }
  }
}));

// GET /api/lead-attribution/campaigns - Get campaign performance
router.get('/campaigns', asyncHandler(async (req: Request, res: Response) => {
  const campaignId = req.query.campaignId as string;
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

  try {
    const campaigns = await leadAttributionService.getCampaignPerformance(campaignId, startDate, endDate);
    
    sendSuccess(res, 'Campaign performance retrieved successfully', { campaigns });
  } catch (error) {
    console.error('Error retrieving campaign performance:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve campaign performance', 500);
  }
}));

// PUT /api/lead-attribution/campaigns/:id - Update campaign performance
router.put('/campaigns/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id: campaignId } = req.params;
  const validation = updateCampaignSchema.safeParse({ ...req.body, campaignId });
  
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const campaign = await leadAttributionService.updateCampaignPerformance({
      ...data,
      periodStart: new Date(data.periodStart),
      periodEnd: new Date(data.periodEnd)
    });

    sendSuccess(res, 'Campaign performance updated successfully', { campaign });
  } catch (error) {
    console.error('Error updating campaign performance:', error);
    sendError(res, 'Internal Server Error', 'Failed to update campaign performance', 500);
  }
}));

// GET /api/lead-attribution/analytics - Get attribution analytics dashboard
router.get('/analytics', asyncHandler(async (req: Request, res: Response) => {
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

  try {
    const analytics = await leadAttributionService.getAttributionAnalytics(startDate, endDate);
    
    sendSuccess(res, 'Attribution analytics retrieved successfully', { analytics });
  } catch (error) {
    console.error('Error retrieving attribution analytics:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve attribution analytics', 500);
  }
}));

// POST /api/lead-attribution/parse-utm - Parse UTM parameters from URL
router.post('/parse-utm', asyncHandler(async (req: Request, res: Response) => {
  const validation = parseUtmSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { url } = validation.data;

  try {
    const utmParams = leadAttributionService.parseUtmParameters(url);
    
    sendSuccess(res, 'UTM parameters parsed successfully', { utmParams });
  } catch (error) {
    console.error('Error parsing UTM parameters:', error);
    sendError(res, 'Internal Server Error', 'Failed to parse UTM parameters', 500);
  }
}));

// GET /api/lead-attribution/touchpoints - Get touchpoints with filtering
router.get('/touchpoints', asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = parseInt(req.query.offset as string) || 0;
  const leadId = req.query.leadId as string;
  const channel = req.query.channel as string;
  const source = req.query.source as string;
  const campaign = req.query.campaign as string;
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

  try {
    const whereClause: any = {};
    
    if (leadId) whereClause.leadId = leadId;
    if (channel) whereClause.channel = channel;
    if (source) whereClause.source = source;
    if (campaign) whereClause.campaign = campaign;
    
    if (startDate || endDate) {
      whereClause.touchedAt = {};
      if (startDate) whereClause.touchedAt.gte = startDate;
      if (endDate) whereClause.touchedAt.lte = endDate;
    }

    const [touchpoints, total] = await Promise.all([
      prisma.leadAttribution.findMany({
        where: whereClause,
        include: {
          lead: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              company: true,
              status: true
            }
          }
        },
        orderBy: { touchedAt: 'desc' },
        skip: offset,
        take: limit
      }),
      prisma.leadAttribution.count({ where: whereClause })
    ]);

    const enhancedTouchpoints = touchpoints.map(tp => ({
      ...tp,
      lead: {
        ...tp.lead,
        name: `${tp.lead.firstName} ${tp.lead.lastName}`
      },
      metadata: typeof tp.metadata === 'string' ? JSON.parse(tp.metadata) : tp.metadata
    }));

    sendSuccess(res, 'Touchpoints retrieved successfully', {
      touchpoints: enhancedTouchpoints,
      pagination: {
        total,
        offset,
        limit,
        hasMore: offset + limit < total
      }
    });
  } catch (error) {
    console.error('Error retrieving touchpoints:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve touchpoints', 500);
  }
}));

// GET /api/lead-attribution/sources - Get unique sources for filtering
router.get('/sources', asyncHandler(async (req: Request, res: Response) => {
  try {
    const sources = await prisma.leadAttribution.findMany({
      select: {
        source: true,
        channel: true,
        medium: true,
        _count: {
          select: { id: true }
        }
      },
      distinct: ['source', 'channel', 'medium'],
      orderBy: { source: 'asc' }
    });

    const groupedSources = sources.reduce((acc, item) => {
      const key = `${item.channel}-${item.source}`;
      if (!acc[key]) {
        acc[key] = {
          channel: item.channel,
          source: item.source,
          mediums: [],
          totalTouchpoints: 0
        };
      }
      acc[key].mediums.push(item.medium);
      acc[key].totalTouchpoints += item._count.id;
      return acc;
    }, {} as any);

    const sourceList = Object.values(groupedSources);

    sendSuccess(res, 'Sources retrieved successfully', { sources: sourceList });
  } catch (error) {
    console.error('Error retrieving sources:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve sources', 500);
  }
}));

// GET /api/lead-attribution/conversion-paths - Get common conversion paths
router.get('/conversion-paths', asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 20;

  try {
    // Get leads with their complete attribution paths
    const convertedLeads = await prisma.lead.findMany({
      where: {
        status: 'CLOSED_WON',
        attributions: {
          some: {
            conversionAt: { not: null }
          }
        }
      },
      include: {
        attributions: {
          orderBy: { touchedAt: 'asc' }
        }
      },
      take: limit
    });

    // Analyze conversion paths
    const pathAnalysis = convertedLeads.map(lead => {
      const path = lead.attributions.map(attr => `${attr.channel}:${attr.source}`);
      const pathLength = path.length;
      const firstTouch = lead.attributions[0];
      const lastTouch = lead.attributions[lead.attributions.length - 1];
      const totalAttribution = lead.attributions.reduce((sum, attr) => 
        sum + parseFloat(attr.revenueAttribution?.toString() || '0'), 0);

      return {
        leadId: lead.id,
        leadName: `${lead.firstName} ${lead.lastName}`,
        pathLength,
        path: path.join(' → '),
        pathArray: path,
        firstTouch: {
          channel: firstTouch.channel,
          source: firstTouch.source,
          touchedAt: firstTouch.touchedAt
        },
        lastTouch: {
          channel: lastTouch.channel,
          source: lastTouch.source,
          touchedAt: lastTouch.touchedAt
        },
        totalRevenue: totalAttribution,
        conversionTime: lastTouch.conversionAt
      };
    });

    // Group by common paths
    const pathGroups = pathAnalysis.reduce((acc, item) => {
      const pathKey = item.path;
      if (!acc[pathKey]) {
        acc[pathKey] = {
          path: pathKey,
          pathArray: item.pathArray,
          count: 0,
          totalRevenue: 0,
          leads: []
        };
      }
      acc[pathKey].count++;
      acc[pathKey].totalRevenue += item.totalRevenue;
      acc[pathKey].leads.push({
        id: item.leadId,
        name: item.leadName,
        revenue: item.totalRevenue
      });
      return acc;
    }, {} as any);

    const commonPaths = Object.values(pathGroups)
      .sort((a: any, b: any) => b.count - a.count)
      .slice(0, 10);

    sendSuccess(res, 'Conversion paths analyzed successfully', {
      paths: pathAnalysis,
      commonPaths,
      summary: {
        totalAnalyzed: convertedLeads.length,
        averagePathLength: pathAnalysis.reduce((sum, p) => sum + p.pathLength, 0) / pathAnalysis.length,
        totalRevenue: pathAnalysis.reduce((sum, p) => sum + p.totalRevenue, 0)
      }
    });
  } catch (error) {
    console.error('Error analyzing conversion paths:', error);
    sendError(res, 'Internal Server Error', 'Failed to analyze conversion paths', 500);
  }
}));

// GET /api/lead-attribution/models - Get available attribution models
router.get('/models', asyncHandler(async (req: Request, res: Response) => {
  const models = [
    {
      name: 'First Touch',
      type: 'first_touch',
      description: 'Attributes 100% credit to the first touchpoint',
      useCase: 'Best for understanding initial awareness drivers'
    },
    {
      name: 'Last Touch',
      type: 'last_touch', 
      description: 'Attributes 100% credit to the last touchpoint before conversion',
      useCase: 'Best for understanding final conversion drivers'
    },
    {
      name: 'Linear',
      type: 'linear',
      description: 'Distributes credit equally across all touchpoints',
      useCase: 'Best for understanding the complete customer journey'
    },
    {
      name: 'Time Decay',
      type: 'time_decay',
      description: 'Gives more credit to touchpoints closer to conversion',
      useCase: 'Best when recent interactions are more influential'
    },
    {
      name: 'Position Based (40-20-40)',
      type: 'position_based',
      description: 'Gives 40% to first and last touch, 20% distributed among middle touches',
      useCase: 'Best for balancing awareness and conversion drivers'
    }
  ];

  sendSuccess(res, 'Attribution models retrieved successfully', { models });
}));

export default router;