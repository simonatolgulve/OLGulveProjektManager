import { prisma } from '../lib/prisma';
import { EngagementType } from '@prisma/client';
import { leadScoringService } from './lead-scoring';

export interface EngagementData {
  leadId: string;
  type: EngagementType;
  channel: string;
  action: string;
  value?: number;
  duration?: number;
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  metadata?: any;
  ipAddress?: string;
  userAgent?: string;
  timestamp?: Date;
}

export interface BulkEngagementData {
  engagements: EngagementData[];
}

export class LeadEngagementService {
  /**
   * Track a single engagement event
   */
  async trackEngagement(engagementData: EngagementData) {
    const engagement = await prisma.leadEngagement.create({
      data: {
        leadId: engagementData.leadId,
        type: engagementData.type,
        channel: engagementData.channel,
        action: engagementData.action,
        value: engagementData.value,
        duration: engagementData.duration,
        source: engagementData.source,
        medium: engagementData.medium,
        campaign: engagementData.campaign,
        content: engagementData.content,
        metadata: engagementData.metadata,
        ipAddress: engagementData.ipAddress,
        userAgent: engagementData.userAgent,
        timestamp: engagementData.timestamp || new Date()
      }
    });

    // Trigger lead score recalculation asynchronously
    this.triggerScoreRecalculation(engagementData.leadId);

    return engagement;
  }

  /**
   * Track multiple engagement events in batch
   */
  async trackBulkEngagements(bulkData: BulkEngagementData) {
    const engagements = await prisma.leadEngagement.createMany({
      data: bulkData.engagements.map(eng => ({
        leadId: eng.leadId,
        type: eng.type,
        channel: eng.channel,
        action: eng.action,
        value: eng.value,
        duration: eng.duration,
        source: eng.source,
        medium: eng.medium,
        campaign: eng.campaign,
        content: eng.content,
        metadata: eng.metadata,
        ipAddress: eng.ipAddress,
        userAgent: eng.userAgent,
        timestamp: eng.timestamp || new Date()
      })),
      skipDuplicates: true
    });

    // Trigger score recalculation for affected leads
    const uniqueLeadIds = [...new Set(bulkData.engagements.map(e => e.leadId))];
    uniqueLeadIds.forEach(leadId => this.triggerScoreRecalculation(leadId));

    return engagements;
  }

  /**
   * Get engagement history for a lead
   */
  async getLeadEngagements(
    leadId: string, 
    limit: number = 50, 
    offset: number = 0,
    type?: EngagementType
  ) {
    const whereClause: any = { leadId };
    if (type) whereClause.type = type;

    const [engagements, total] = await Promise.all([
      prisma.leadEngagement.findMany({
        where: whereClause,
        orderBy: { timestamp: 'desc' },
        skip: offset,
        take: limit
      }),
      prisma.leadEngagement.count({ where: whereClause })
    ]);

    return {
      engagements,
      total,
      hasMore: offset + limit < total
    };
  }

  /**
   * Get engagement summary for a lead
   */
  async getLeadEngagementSummary(leadId: string) {
    const engagements = await prisma.leadEngagement.findMany({
      where: { leadId },
      orderBy: { timestamp: 'desc' }
    });

    if (engagements.length === 0) {
      return {
        totalEngagements: 0,
        uniqueChannels: 0,
        uniqueTypes: 0,
        firstEngagement: null,
        lastEngagement: null,
        engagementsByType: {},
        engagementsByChannel: {},
        recentEngagements: 0,
        averageValue: 0,
        totalDuration: 0
      };
    }

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const recentEngagements = engagements.filter(e => e.timestamp >= sevenDaysAgo);

    const engagementsByType = engagements.reduce((acc, eng) => {
      acc[eng.type] = (acc[eng.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const engagementsByChannel = engagements.reduce((acc, eng) => {
      acc[eng.channel] = (acc[eng.channel] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const totalValue = engagements.reduce((sum, eng) => sum + (eng.value || 0), 0);
    const totalDuration = engagements.reduce((sum, eng) => sum + (eng.duration || 0), 0);

    return {
      totalEngagements: engagements.length,
      uniqueChannels: Object.keys(engagementsByChannel).length,
      uniqueTypes: Object.keys(engagementsByType).length,
      firstEngagement: engagements[engagements.length - 1],
      lastEngagement: engagements[0],
      engagementsByType,
      engagementsByChannel,
      recentEngagements: recentEngagements.length,
      averageValue: engagements.length > 0 ? totalValue / engagements.length : 0,
      totalDuration
    };
  }

  /**
   * Get engagement analytics across all leads
   */
  async getEngagementAnalytics(
    startDate?: Date, 
    endDate?: Date, 
    channel?: string,
    type?: EngagementType
  ) {
    const whereClause: any = {};
    
    if (startDate || endDate) {
      whereClause.timestamp = {};
      if (startDate) whereClause.timestamp.gte = startDate;
      if (endDate) whereClause.timestamp.lte = endDate;
    }
    
    if (channel) whereClause.channel = channel;
    if (type) whereClause.type = type;

    // Total engagement stats
    const totalStats = await prisma.leadEngagement.aggregate({
      where: whereClause,
      _count: true,
      _sum: { value: true, duration: true },
      _avg: { value: true, duration: true }
    });

    // Engagement by type
    const byType = await prisma.leadEngagement.groupBy({
      by: ['type'],
      where: whereClause,
      _count: true,
      _sum: { value: true },
      orderBy: { _count: { _all: 'desc' } }
    });

    // Engagement by channel
    const byChannel = await prisma.leadEngagement.groupBy({
      by: ['channel'],
      where: whereClause,
      _count: true,
      _sum: { value: true },
      orderBy: { _count: { _all: 'desc' } }
    });

    // Top performing campaigns
    const byCampaign = await prisma.leadEngagement.groupBy({
      by: ['campaign'],
      where: {
        ...whereClause,
        campaign: { not: null }
      },
      _count: true,
      _sum: { value: true },
      orderBy: { _count: { _all: 'desc' } },
      take: 10
    });

    // Engagement trends (daily)
    const trends = await this.getEngagementTrends(
      whereClause,
      startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate || new Date()
    );

    return {
      summary: {
        totalEngagements: totalStats._count,
        totalValue: totalStats._sum.value || 0,
        totalDuration: totalStats._sum.duration || 0,
        averageValue: totalStats._avg.value || 0,
        averageDuration: totalStats._avg.duration || 0
      },
      breakdown: {
        byType: byType.map(item => ({
          type: item.type,
          count: item._count,
          totalValue: item._sum.value || 0
        })),
        byChannel: byChannel.map(item => ({
          channel: item.channel,
          count: item._count,
          totalValue: item._sum.value || 0
        })),
        byCampaign: byCampaign.map(item => ({
          campaign: item.campaign,
          count: item._count,
          totalValue: item._sum.value || 0
        }))
      },
      trends
    };
  }

  /**
   * Track email engagement (opens, clicks)
   */
  async trackEmailEngagement(data: {
    leadId: string;
    emailId: string;
    type: 'EMAIL_OPEN' | 'EMAIL_CLICK';
    campaign?: string;
    content?: string;
    linkUrl?: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    return this.trackEngagement({
      leadId: data.leadId,
      type: data.type,
      channel: 'email',
      action: data.type === 'EMAIL_OPEN' ? 'opened' : 'clicked',
      source: 'email',
      medium: 'email',
      campaign: data.campaign,
      content: data.content,
      userAgent: data.userAgent,
      ipAddress: data.ipAddress,
      metadata: {
        emailId: data.emailId,
        linkUrl: data.linkUrl
      }
    });
  }

  /**
   * Track website engagement
   */
  async trackWebsiteEngagement(data: {
    leadId: string;
    type: 'WEBSITE_VISIT' | 'CONTENT_DOWNLOAD' | 'FORM_SUBMIT';
    page: string;
    duration?: number;
    source?: string;
    medium?: string;
    campaign?: string;
    userAgent?: string;
    ipAddress?: string;
    metadata?: any;
  }) {
    return this.trackEngagement({
      leadId: data.leadId,
      type: data.type,
      channel: 'website',
      action: this.getActionFromType(data.type),
      duration: data.duration,
      source: data.source || 'direct',
      medium: data.medium || 'web',
      campaign: data.campaign,
      userAgent: data.userAgent,
      ipAddress: data.ipAddress,
      metadata: {
        page: data.page,
        ...data.metadata
      }
    });
  }

  /**
   * Track phone engagement
   */
  async trackPhoneEngagement(data: {
    leadId: string;
    duration?: number;
    outcome: 'answered' | 'voicemail' | 'busy' | 'no_answer';
    notes?: string;
    userId?: string;
  }) {
    return this.trackEngagement({
      leadId: data.leadId,
      type: 'PHONE_CALL',
      channel: 'phone',
      action: data.outcome,
      duration: data.duration,
      source: 'internal',
      medium: 'phone',
      metadata: {
        outcome: data.outcome,
        notes: data.notes,
        userId: data.userId
      }
    });
  }

  /**
   * Get engagement leaderboard (most engaged leads)
   */
  async getEngagementLeaderboard(
    limit: number = 20,
    startDate?: Date,
    endDate?: Date
  ) {
    const whereClause: any = {};
    if (startDate || endDate) {
      whereClause.timestamp = {};
      if (startDate) whereClause.timestamp.gte = startDate;
      if (endDate) whereClause.timestamp.lte = endDate;
    }

    const leaderboard = await prisma.leadEngagement.groupBy({
      by: ['leadId'],
      where: whereClause,
      _count: true,
      _sum: { value: true },
      _max: { timestamp: true },
      orderBy: { _count: { _all: 'desc' } },
      take: limit
    });

    // Enrich with lead data
    const enrichedLeaderboard = await Promise.all(
      leaderboard.map(async (item) => {
        const lead = await prisma.lead.findUnique({
          where: { id: item.leadId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            status: true,
            source: true,
            scores: {
              select: { score: true },
              orderBy: { calculatedAt: 'desc' },
              take: 1
            }
          }
        });

        return {
          lead: {
            ...lead,
            name: `${lead?.firstName} ${lead?.lastName}`,
            currentScore: lead?.scores[0]?.score || 0
          },
          engagementStats: {
            totalEngagements: item._count,
            totalValue: item._sum.value || 0,
            lastEngagement: item._max.timestamp
          }
        };
      })
    );

    return enrichedLeaderboard;
  }

  /**
   * Private helper methods
   */
  private async triggerScoreRecalculation(leadId: string) {
    // Trigger asynchronous score recalculation
    // In production, this would be queued as a background job
    try {
      await leadScoringService.calculateLeadScore(leadId);
    } catch (error) {
      console.error(`Failed to recalculate score for lead ${leadId}:`, error);
    }
  }

  private getActionFromType(type: EngagementType): string {
    const actionMap: Record<EngagementType, string> = {
      'EMAIL_OPEN': 'opened',
      'EMAIL_CLICK': 'clicked',
      'WEBSITE_VISIT': 'visited',
      'CONTENT_DOWNLOAD': 'downloaded',
      'FORM_SUBMIT': 'submitted',
      'PHONE_CALL': 'called',
      'MEETING_SCHEDULED': 'scheduled',
      'DEMO_REQUEST': 'requested',
      'QUOTE_REQUEST': 'requested',
      'SOCIAL_ENGAGEMENT': 'engaged',
      'CHAT_MESSAGE': 'messaged',
      'VIDEO_VIEW': 'viewed',
      'DOCUMENT_VIEW': 'viewed',
      'CUSTOM': 'custom'
    };
    return actionMap[type] || 'engaged';
  }

  private async getEngagementTrends(
    whereClause: any,
    startDate: Date,
    endDate: Date
  ) {
    // Generate daily engagement trends
    const trends = [];
    const current = new Date(startDate);
    
    while (current <= endDate) {
      const dayStart = new Date(current);
      dayStart.setHours(0, 0, 0, 0);
      
      const dayEnd = new Date(current);
      dayEnd.setHours(23, 59, 59, 999);
      
      const dayEngagements = await prisma.leadEngagement.count({
        where: {
          ...whereClause,
          timestamp: { gte: dayStart, lte: dayEnd }
        }
      });
      
      trends.push({
        date: dayStart.toISOString().split('T')[0],
        engagements: dayEngagements
      });
      
      current.setDate(current.getDate() + 1);
    }
    
    return trends;
  }
}

export const leadEngagementService = new LeadEngagementService();