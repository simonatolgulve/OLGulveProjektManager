import { prisma } from '../lib/prisma';
import { Lead, LeadAttribution, CampaignPerformance } from '@prisma/client';

export interface AttributionTouchpoint {
  channel: string;
  source: string;
  medium: string;
  campaign?: string;
  content?: string;
  term?: string;
  referrerUrl?: string;
  landingPage?: string;
  sessionId?: string;
  touchedAt: Date;
  metadata?: any;
}

export interface AttributionModel {
  name: string;
  type: 'first_touch' | 'last_touch' | 'linear' | 'time_decay' | 'position_based' | 'data_driven';
  description: string;
  weights?: { [position: string]: number };
}

export interface CampaignMetrics {
  campaignId: string;
  campaignName: string;
  channel: string;
  source: string;
  period: {
    start: Date;
    end: Date;
  };
  metrics: {
    impressions: number;
    clicks: number;
    leads: number;
    conversions: number;
    revenue: number;
    cost: number;
    ctr: number;
    cpl: number;
    cpc: number;
    roas: number;
    conversionRate: number;
  };
}

export class LeadAttributionService {
  private attributionModels: AttributionModel[] = [
    {
      name: 'First Touch',
      type: 'first_touch',
      description: 'Attributes 100% credit to the first touchpoint'
    },
    {
      name: 'Last Touch',
      type: 'last_touch', 
      description: 'Attributes 100% credit to the last touchpoint before conversion'
    },
    {
      name: 'Linear',
      type: 'linear',
      description: 'Distributes credit equally across all touchpoints'
    },
    {
      name: 'Time Decay',
      type: 'time_decay',
      description: 'Gives more credit to touchpoints closer to conversion'
    },
    {
      name: 'Position Based (40-20-40)',
      type: 'position_based',
      description: 'Gives 40% to first and last touch, 20% distributed among middle touches',
      weights: { first: 0.4, last: 0.4, middle: 0.2 }
    }
  ];

  /**
   * Track a new touchpoint for a lead
   */
  async trackTouchpoint(leadId: string, touchpoint: AttributionTouchpoint): Promise<LeadAttribution> {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        attributions: {
          orderBy: { touchedAt: 'asc' }
        }
      }
    });

    if (!lead) {
      throw new Error(`Lead not found: ${leadId}`);
    }

    const touchpointOrder = lead.attributions.length + 1;
    const isFirstTouch = touchpointOrder === 1;

    // Create the attribution record
    const attribution = await prisma.leadAttribution.create({
      data: {
        leadId,
        touchpointId: `${leadId}-${Date.now()}-${touchpointOrder}`,
        channel: touchpoint.channel,
        source: touchpoint.source,
        medium: touchpoint.medium,
        campaign: touchpoint.campaign,
        content: touchpoint.content,
        term: touchpoint.term,
        touchpointOrder,
        isFirstTouch,
        isLastTouch: false, // Will be updated when lead converts
        touchedAt: touchpoint.touchedAt,
        referrerUrl: touchpoint.referrerUrl,
        landingPage: touchpoint.landingPage,
        sessionId: touchpoint.sessionId,
        metadata: touchpoint.metadata
      }
    });

    // Update all previous touchpoints to not be last touch
    if (!isFirstTouch) {
      await prisma.leadAttribution.updateMany({
        where: { 
          leadId,
          id: { not: attribution.id }
        },
        data: { isLastTouch: false }
      });
    }

    return attribution;
  }

  /**
   * Mark lead as converted and update attribution weights
   */
  async markLeadConverted(
    leadId: string, 
    conversionValue: number, 
    modelType: AttributionModel['type'] = 'linear'
  ): Promise<void> {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        attributions: {
          orderBy: { touchedAt: 'asc' }
        }
      }
    });

    if (!lead || lead.attributions.length === 0) {
      return;
    }

    const conversionTime = new Date();
    const weights = this.calculateAttributionWeights(lead.attributions, modelType);

    // Update attributions with weights and conversion data
    for (let i = 0; i < lead.attributions.length; i++) {
      const attribution = lead.attributions[i];
      const weight = weights[i] || 0;
      const revenueAttribution = conversionValue * weight;

      await prisma.leadAttribution.update({
        where: { 
          id: attribution.id,
          touchpointId: attribution.touchpointId 
        },
        data: {
          isLastTouch: i === lead.attributions.length - 1,
          attributionWeight: weight,
          revenueAttribution,
          conversionAt: conversionTime
        }
      });
    }
  }

  /**
   * Calculate attribution weights based on model type
   */
  private calculateAttributionWeights(
    attributions: LeadAttribution[], 
    modelType: AttributionModel['type']
  ): number[] {
    const count = attributions.length;
    if (count === 0) return [];

    switch (modelType) {
      case 'first_touch':
        return attributions.map((_, i) => i === 0 ? 1 : 0);

      case 'last_touch':
        return attributions.map((_, i) => i === count - 1 ? 1 : 0);

      case 'linear':
        const linearWeight = 1 / count;
        return Array(count).fill(linearWeight);

      case 'time_decay':
        // Exponential decay - more recent touchpoints get higher weight
        const decayRate = 0.5; // Half-life
        const weights = attributions.map((attr, i) => {
          const position = count - 1 - i; // Reverse order (most recent = 0)
          return Math.pow(decayRate, position);
        });
        const sum = weights.reduce((a, b) => a + b, 0);
        return weights.map(w => w / sum);

      case 'position_based':
        if (count === 1) return [1];
        if (count === 2) return [0.5, 0.5];
        
        const firstLastWeight = 0.4;
        const middleWeight = 0.2 / (count - 2);
        
        return attributions.map((_, i) => {
          if (i === 0 || i === count - 1) return firstLastWeight;
          return middleWeight;
        });

      default:
        return Array(count).fill(1 / count);
    }
  }

  /**
   * Get attribution report for a lead
   */
  async getLeadAttributionReport(leadId: string) {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        attributions: {
          orderBy: { touchedAt: 'asc' }
        }
      }
    });

    if (!lead) {
      throw new Error(`Lead not found: ${leadId}`);
    }

    const totalTouchpoints = lead.attributions.length;
    const conversionPath = lead.attributions.map(attr => ({
      touchpoint: attr.touchpointOrder,
      channel: attr.channel,
      source: attr.source,
      medium: attr.medium,
      campaign: attr.campaign,
      touchedAt: attr.touchedAt,
      weight: attr.attributionWeight,
      revenueAttribution: attr.revenueAttribution,
      isFirstTouch: attr.isFirstTouch,
      isLastTouch: attr.isLastTouch
    }));

    const channelBreakdown = this.groupBy(lead.attributions, 'channel');
    const sourceBreakdown = this.groupBy(lead.attributions, 'source');
    const mediumBreakdown = this.groupBy(lead.attributions, 'medium');

    return {
      leadId,
      leadInfo: {
        name: `${lead.firstName} ${lead.lastName}`,
        email: lead.email,
        company: lead.company,
        status: lead.status,
        createdAt: lead.createdAt
      },
      touchpoints: {
        total: totalTouchpoints,
        first: conversionPath[0] || null,
        last: conversionPath[conversionPath.length - 1] || null
      },
      conversionPath,
      breakdown: {
        channels: channelBreakdown,
        sources: sourceBreakdown,
        mediums: mediumBreakdown
      }
    };
  }

  /**
   * Get campaign performance metrics
   */
  async getCampaignPerformance(
    campaignId?: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<CampaignMetrics[]> {
    const whereClause: any = {};
    
    if (campaignId) {
      whereClause.campaignId = campaignId;
    }
    
    if (startDate || endDate) {
      whereClause.periodStart = {};
      if (startDate) whereClause.periodStart.gte = startDate;
      if (endDate) whereClause.periodEnd = { lte: endDate };
    }

    const campaigns = await prisma.campaignPerformance.findMany({
      where: whereClause,
      orderBy: { periodStart: 'desc' }
    });

    return campaigns.map(campaign => ({
      campaignId: campaign.campaignId,
      campaignName: campaign.campaignName,
      channel: 'unknown', // Would need additional data
      source: 'unknown',
      period: {
        start: campaign.periodStart,
        end: campaign.periodEnd
      },
      metrics: {
        impressions: campaign.impressions,
        clicks: campaign.clicks,
        leads: campaign.leads,
        conversions: campaign.conversions,
        revenue: parseFloat(campaign.revenue.toString()),
        cost: parseFloat(campaign.cost.toString()),
        ctr: campaign.ctr,
        cpl: parseFloat(campaign.cpl.toString()),
        cpc: parseFloat(campaign.cpc.toString()),
        roas: campaign.roas,
        conversionRate: campaign.conversionRate
      }
    }));
  }

  /**
   * Update campaign performance metrics
   */
  async updateCampaignPerformance(metrics: {
    campaignId: string;
    campaignName: string;
    impressions?: number;
    clicks?: number;
    leads?: number;
    conversions?: number;
    revenue?: number;
    cost?: number;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CampaignPerformance> {
    const calculatedMetrics = this.calculateCampaignMetrics(metrics);

    return await prisma.campaignPerformance.upsert({
      where: { campaignId: metrics.campaignId },
      create: {
        campaignId: metrics.campaignId,
        campaignName: metrics.campaignName,
        impressions: metrics.impressions || 0,
        clicks: metrics.clicks || 0,
        leads: metrics.leads || 0,
        conversions: metrics.conversions || 0,
        revenue: metrics.revenue || 0,
        cost: metrics.cost || 0,
        periodStart: metrics.periodStart,
        periodEnd: metrics.periodEnd,
        ...calculatedMetrics
      },
      update: {
        campaignName: metrics.campaignName,
        impressions: metrics.impressions || 0,
        clicks: metrics.clicks || 0,
        leads: metrics.leads || 0,
        conversions: metrics.conversions || 0,
        revenue: metrics.revenue || 0,
        cost: metrics.cost || 0,
        periodStart: metrics.periodStart,
        periodEnd: metrics.periodEnd,
        ...calculatedMetrics
      }
    });
  }

  /**
   * Get attribution analytics dashboard data
   */
  async getAttributionAnalytics(startDate?: Date, endDate?: Date) {
    const dateFilter = this.buildDateFilter(startDate, endDate);

    // Channel performance
    const channelPerformance = await prisma.leadAttribution.groupBy({
      by: ['channel'],
      where: dateFilter,
      _count: true,
      _sum: {
        revenueAttribution: true
      }
    });

    // Source performance  
    const sourcePerformance = await prisma.leadAttribution.groupBy({
      by: ['source'],
      where: dateFilter,
      _count: true,
      _sum: {
        revenueAttribution: true
      },
      orderBy: {
        _count: {
          id: 'desc'
        }
      },
      take: 10
    });

    // Campaign performance
    const campaignPerformance = await prisma.leadAttribution.groupBy({
      by: ['campaign'],
      where: {
        ...dateFilter,
        campaign: { not: null }
      },
      _count: true,
      _sum: {
        revenueAttribution: true
      },
      take: 10
    });

    // Conversion path length analysis
    const pathLengths = await prisma.lead.findMany({
      where: {
        attributions: {
          some: dateFilter
        }
      },
      include: {
        attributions: {
          where: dateFilter
        }
      }
    });

    const pathLengthDistribution = this.analyzePathLengths(pathLengths);

    // First vs Last touch comparison
    const firstTouchAttribution = await prisma.leadAttribution.groupBy({
      by: ['channel'],
      where: {
        ...dateFilter,
        isFirstTouch: true
      },
      _sum: {
        revenueAttribution: true
      }
    });

    const lastTouchAttribution = await prisma.leadAttribution.groupBy({
      by: ['channel'],
      where: {
        ...dateFilter,
        isLastTouch: true
      },
      _sum: {
        revenueAttribution: true
      }
    });

    return {
      summary: {
        totalTouchpoints: channelPerformance.reduce((sum, channel) => sum + channel._count, 0),
        totalRevenue: channelPerformance.reduce((sum, channel) => 
          sum + (parseFloat(channel._sum.revenueAttribution?.toString() || '0')), 0),
        uniqueChannels: channelPerformance.length,
        uniqueSources: sourcePerformance.length
      },
      channelPerformance: channelPerformance.map(channel => ({
        channel: channel.channel,
        touchpoints: channel._count,
        revenue: parseFloat(channel._sum.revenueAttribution?.toString() || '0'),
        share: 0 // Calculate percentage share
      })),
      sourcePerformance: sourcePerformance.map(source => ({
        source: source.source,
        touchpoints: source._count,
        revenue: parseFloat(source._sum.revenueAttribution?.toString() || '0')
      })),
      campaignPerformance: campaignPerformance.map(campaign => ({
        campaign: campaign.campaign,
        touchpoints: campaign._count,
        revenue: parseFloat(campaign._sum.revenueAttribution?.toString() || '0')
      })),
      pathLengthDistribution,
      attributionComparison: {
        firstTouch: firstTouchAttribution.map(item => ({
          channel: item.channel,
          revenue: parseFloat(item._sum.revenueAttribution?.toString() || '0')
        })),
        lastTouch: lastTouchAttribution.map(item => ({
          channel: item.channel,
          revenue: parseFloat(item._sum.revenueAttribution?.toString() || '0')
        }))
      }
    };
  }

  /**
   * Parse UTM parameters from URL
   */
  parseUtmParameters(url: string): {
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmTerm?: string;
    utmContent?: string;
  } {
    try {
      const urlObj = new URL(url);
      return {
        utmSource: urlObj.searchParams.get('utm_source') || undefined,
        utmMedium: urlObj.searchParams.get('utm_medium') || undefined,
        utmCampaign: urlObj.searchParams.get('utm_campaign') || undefined,
        utmTerm: urlObj.searchParams.get('utm_term') || undefined,
        utmContent: urlObj.searchParams.get('utm_content') || undefined
      };
    } catch {
      return {};
    }
  }

  /**
   * Helper methods
   */
  private groupBy<T>(array: T[], key: keyof T): { [key: string]: T[] } {
    return array.reduce((groups, item) => {
      const value = String(item[key] || 'unknown');
      groups[value] = groups[value] || [];
      groups[value].push(item);
      return groups;
    }, {} as { [key: string]: T[] });
  }

  private calculateCampaignMetrics(metrics: any) {
    const { impressions = 0, clicks = 0, leads = 0, conversions = 0, revenue = 0, cost = 0 } = metrics;
    
    return {
      ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
      cpl: leads > 0 ? cost / leads : 0,
      cpc: clicks > 0 ? cost / clicks : 0,
      roas: cost > 0 ? revenue / cost : 0,
      conversionRate: leads > 0 ? (conversions / leads) * 100 : 0
    };
  }

  private buildDateFilter(startDate?: Date, endDate?: Date) {
    const filter: any = {};
    if (startDate || endDate) {
      filter.touchedAt = {};
      if (startDate) filter.touchedAt.gte = startDate;
      if (endDate) filter.touchedAt.lte = endDate;
    }
    return filter;
  }

  private analyzePathLengths(leadsWithAttributions: any[]): { [length: number]: number } {
    const distribution: { [length: number]: number } = {};
    
    leadsWithAttributions.forEach(lead => {
      const length = lead.attributions.length;
      distribution[length] = (distribution[length] || 0) + 1;
    });
    
    return distribution;
  }
}

export const leadAttributionService = new LeadAttributionService();