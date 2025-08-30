import { prisma } from '../lib/prisma';
import { LeadStatus } from '@prisma/client';

export interface LeadMetrics {
  date: Date;
  period: 'daily' | 'weekly' | 'monthly';
  metrics: {
    newLeads: number;
    qualifiedLeads: number;
    convertedLeads: number;
    lostLeads: number;
    averageScore: number;
    highScoreLeads: number;
    mediumScoreLeads: number;
    lowScoreLeads: number;
    totalRevenue: number;
    averageDealSize: number;
    conversionRate: number;
    averageConversionTime: number;
    sourceBreakdown: Array<{
      source: string;
      leads: number;
      conversions: number;
      conversionRate: number;
      revenue: number;
    }>;
  };
}

export interface LeadFunnel {
  stage: string;
  count: number;
  percentage: number;
  conversionRate?: number;
}

export interface DashboardMetrics {
  summary: {
    totalLeads: number;
    qualifiedLeads: number;
    convertedLeads: number;
    conversionRate: number;
    totalRevenue: number;
    averageDealSize: number;
    averageScore: number;
  };
  trends: {
    period: string;
    leads: Array<{ date: string; count: number }>;
    conversions: Array<{ date: string; count: number }>;
    revenue: Array<{ date: string; amount: number }>;
    scores: Array<{ date: string; average: number }>;
  };
  funnel: LeadFunnel[];
  sources: Array<{
    source: string;
    leads: number;
    conversions: number;
    revenue: number;
    conversionRate: number;
    costPerLead?: number;
    roas?: number;
  }>;
  scoreDistribution: {
    high: number;
    medium: number;
    low: number;
  };
  topPerformers: Array<{
    leadId: string;
    name: string;
    email: string;
    score: number;
    source: string;
    expectedRevenue?: number;
  }>;
}

export class LeadAnalyticsService {
  /**
   * Generate daily analytics aggregation
   */
  async generateDailyAnalytics(date: Date): Promise<void> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Get lead metrics for the day
    const newLeads = await prisma.lead.count({
      where: {
        createdAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    const qualifiedLeads = await prisma.lead.count({
      where: {
        status: { in: ['QUALIFIED', 'PROPOSAL', 'NEGOTIATION'] },
        createdAt: { lte: endOfDay }
      }
    });

    const convertedLeads = await prisma.lead.count({
      where: {
        status: 'CLOSED_WON',
        updatedAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    const lostLeads = await prisma.lead.count({
      where: {
        status: 'CLOSED_LOST',
        updatedAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    // Get scoring metrics
    const scoringStats = await prisma.leadScore.aggregate({
      where: {
        calculatedAt: { gte: startOfDay, lte: endOfDay }
      },
      _avg: { score: true },
      _count: true
    });

    const highScoreLeads = await prisma.leadScore.count({
      where: {
        score: { gte: 70 },
        calculatedAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    const mediumScoreLeads = await prisma.leadScore.count({
      where: {
        score: { gte: 40, lt: 70 },
        calculatedAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    const lowScoreLeads = await prisma.leadScore.count({
      where: {
        score: { lt: 40 },
        calculatedAt: { gte: startOfDay, lte: endOfDay }
      }
    });

    // Get revenue metrics
    const revenueStats = await this.getRevenueMetrics(startOfDay, endOfDay);
    const conversionMetrics = await this.getConversionMetrics(startOfDay, endOfDay);
    const sourceBreakdown = await this.getSourceBreakdown(startOfDay, endOfDay);

    // Save analytics record
    await prisma.leadAnalytics.upsert({
      where: {
        date_period: {
          date: startOfDay,
          period: 'daily'
        }
      },
      create: {
        date: startOfDay,
        period: 'daily',
        newLeads,
        qualifiedLeads,
        convertedLeads,
        lostLeads,
        averageScore: scoringStats._avg.score || 0,
        highScoreLeads,
        mediumScoreLeads,
        lowScoreLeads,
        totalRevenue: revenueStats.totalRevenue,
        averageDealSize: revenueStats.averageDealSize,
        conversionRate: conversionMetrics.conversionRate,
        averageConversionTime: conversionMetrics.averageConversionTime,
        sourceBreakdown
      },
      update: {
        newLeads,
        qualifiedLeads,
        convertedLeads,
        lostLeads,
        averageScore: scoringStats._avg.score || 0,
        highScoreLeads,
        mediumScoreLeads,
        lowScoreLeads,
        totalRevenue: revenueStats.totalRevenue,
        averageDealSize: revenueStats.averageDealSize,
        conversionRate: conversionMetrics.conversionRate,
        averageConversionTime: conversionMetrics.averageConversionTime,
        sourceBreakdown
      }
    });
  }

  /**
   * Get comprehensive dashboard metrics
   */
  async getDashboardMetrics(
    startDate?: Date,
    endDate?: Date,
    period: 'daily' | 'weekly' | 'monthly' = 'daily'
  ): Promise<DashboardMetrics> {
    const dateRange = this.getDateRange(startDate, endDate, 30); // Default to last 30 days
    
    // Summary metrics
    const summary = await this.getSummaryMetrics(dateRange.start, dateRange.end);
    
    // Trend data
    const trends = await this.getTrendData(dateRange.start, dateRange.end, period);
    
    // Funnel analysis
    const funnel = await this.getFunnelAnalysis();
    
    // Source performance
    const sources = await this.getSourcePerformance(dateRange.start, dateRange.end);
    
    // Score distribution
    const scoreDistribution = await this.getScoreDistribution();
    
    // Top performers
    const topPerformers = await this.getTopPerformers(10);

    return {
      summary,
      trends: {
        period,
        ...trends
      },
      funnel,
      sources,
      scoreDistribution,
      topPerformers
    };
  }

  /**
   * Get lead conversion funnel
   */
  async getFunnelAnalysis(): Promise<LeadFunnel[]> {
    const statuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON'] as LeadStatus[];
    const funnel: LeadFunnel[] = [];
    
    let previousCount = 0;
    
    for (const status of statuses) {
      const count = await prisma.lead.count({
        where: { status }
      });
      
      const totalLeads = await prisma.lead.count();
      const percentage = totalLeads > 0 ? (count / totalLeads) * 100 : 0;
      const conversionRate = previousCount > 0 ? (count / previousCount) * 100 : 100;
      
      funnel.push({
        stage: this.formatStatusName(status),
        count,
        percentage: Math.round(percentage * 100) / 100,
        conversionRate: Math.round(conversionRate * 100) / 100
      });
      
      previousCount = count;
    }
    
    return funnel;
  }

  /**
   * Get lead performance by source
   */
  async getSourcePerformance(startDate: Date, endDate: Date) {
    const sourceStats = await prisma.lead.groupBy({
      by: ['source'],
      where: {
        createdAt: { gte: startDate, lte: endDate }
      },
      _count: true,
      orderBy: {
        _count: {
          _all: 'desc'
        }
      }
    });

    const sources = [];
    
    for (const stat of sourceStats) {
      const source = stat.source || 'Unknown';
      const totalLeads = stat._count;
      
      const conversions = await prisma.lead.count({
        where: {
          source,
          status: 'CLOSED_WON',
          createdAt: { gte: startDate, lte: endDate }
        }
      });
      
      // Get revenue from converted leads
      const revenueResult = await prisma.salesCase.aggregate({
        where: {
          lead: {
            source,
            status: 'CLOSED_WON',
            createdAt: { gte: startDate, lte: endDate }
          }
        },
        _sum: { actualRevenue: true }
      });
      
      const revenue = parseFloat(revenueResult._sum.actualRevenue?.toString() || '0');
      const conversionRate = totalLeads > 0 ? (conversions / totalLeads) * 100 : 0;
      
      sources.push({
        source,
        leads: totalLeads,
        conversions,
        revenue,
        conversionRate: Math.round(conversionRate * 100) / 100
      });
    }
    
    return sources;
  }

  /**
   * Get top performing leads
   */
  async getTopPerformers(limit: number = 10) {
    const topLeads = await prisma.leadScore.findMany({
      include: {
        lead: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            source: true,
            salesCases: {
              select: {
                expectedRevenue: true
              },
              take: 1,
              orderBy: { createdAt: 'desc' }
            }
          }
        }
      },
      orderBy: { score: 'desc' },
      take: limit
    });

    return topLeads.map(item => ({
      leadId: item.lead.id,
      name: `${item.lead.firstName} ${item.lead.lastName}`,
      email: item.lead.email,
      score: item.score,
      source: item.lead.source || 'Unknown',
      expectedRevenue: item.lead.salesCases[0]?.expectedRevenue 
        ? parseFloat(item.lead.salesCases[0].expectedRevenue.toString())
        : undefined
    }));
  }

  /**
   * Get score distribution
   */
  async getScoreDistribution() {
    const high = await prisma.leadScore.count({
      where: { score: { gte: 70 } }
    });
    
    const medium = await prisma.leadScore.count({
      where: { score: { gte: 40, lt: 70 } }
    });
    
    const low = await prisma.leadScore.count({
      where: { score: { lt: 40 } }
    });
    
    return { high, medium, low };
  }

  /**
   * Generate batch analytics for date range
   */
  async generateAnalyticsForDateRange(startDate: Date, endDate: Date): Promise<void> {
    const current = new Date(startDate);
    
    while (current <= endDate) {
      await this.generateDailyAnalytics(current);
      current.setDate(current.getDate() + 1);
    }
  }

  /**
   * Get lead lifecycle analytics
   */
  async getLeadLifecycleAnalytics(leadId: string) {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        statusHistory: {
          orderBy: { createdAt: 'asc' }
        },
        scores: {
          orderBy: { calculatedAt: 'desc' },
          take: 1
        },
        engagements: {
          orderBy: { timestamp: 'desc' }
        },
        attributions: {
          orderBy: { touchedAt: 'asc' }
        }
      }
    });

    if (!lead) {
      throw new Error(`Lead not found: ${leadId}`);
    }

    // Calculate stage durations
    const stageDurations = this.calculateStageDurations(lead.statusHistory);
    
    // Calculate total lifecycle time
    const lifecycleTime = lead.updatedAt.getTime() - lead.createdAt.getTime();
    const lifecycleDays = Math.floor(lifecycleTime / (1000 * 60 * 60 * 24));

    return {
      lead: {
        id: lead.id,
        name: `${lead.firstName} ${lead.lastName}`,
        email: lead.email,
        company: lead.company,
        source: lead.source,
        currentStatus: lead.status,
        createdAt: lead.createdAt,
        lifecycleDays
      },
      currentScore: lead.scores[0] || null,
      stageDurations,
      totalEngagements: lead.engagements.length,
      totalTouchpoints: lead.attributions.length,
      statusProgression: lead.statusHistory.map(history => ({
        fromStatus: history.fromStatus,
        toStatus: history.toStatus,
        changedAt: history.createdAt,
        reason: history.reason
      }))
    };
  }

  /**
   * Private helper methods
   */
  private async getSummaryMetrics(startDate: Date, endDate: Date) {
    const totalLeads = await prisma.lead.count({
      where: { createdAt: { gte: startDate, lte: endDate } }
    });
    
    const qualifiedLeads = await prisma.lead.count({
      where: {
        status: { in: ['QUALIFIED', 'PROPOSAL', 'NEGOTIATION'] },
        createdAt: { gte: startDate, lte: endDate }
      }
    });
    
    const convertedLeads = await prisma.lead.count({
      where: {
        status: 'CLOSED_WON',
        createdAt: { gte: startDate, lte: endDate }
      }
    });
    
    const conversionRate = totalLeads > 0 ? (convertedLeads / totalLeads) * 100 : 0;
    
    const revenueResult = await prisma.salesCase.aggregate({
      where: {
        lead: {
          status: 'CLOSED_WON',
          createdAt: { gte: startDate, lte: endDate }
        }
      },
      _sum: { actualRevenue: true }
    });
    
    const totalRevenue = parseFloat(revenueResult._sum.actualRevenue?.toString() || '0');
    const averageDealSize = convertedLeads > 0 ? totalRevenue / convertedLeads : 0;
    
    const scoreResult = await prisma.leadScore.aggregate({
      _avg: { score: true }
    });
    
    const averageScore = scoreResult._avg.score || 0;
    
    return {
      totalLeads,
      qualifiedLeads,
      convertedLeads,
      conversionRate: Math.round(conversionRate * 100) / 100,
      totalRevenue,
      averageDealSize: Math.round(averageDealSize * 100) / 100,
      averageScore: Math.round(averageScore * 100) / 100
    };
  }

  private async getTrendData(startDate: Date, endDate: Date, period: string) {
    const analytics = await prisma.leadAnalytics.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        period
      },
      orderBy: { date: 'asc' }
    });

    const leads = analytics.map(a => ({
      date: a.date.toISOString().split('T')[0],
      count: a.newLeads
    }));

    const conversions = analytics.map(a => ({
      date: a.date.toISOString().split('T')[0],
      count: a.convertedLeads
    }));

    const revenue = analytics.map(a => ({
      date: a.date.toISOString().split('T')[0],
      amount: parseFloat(a.totalRevenue.toString())
    }));

    const scores = analytics.map(a => ({
      date: a.date.toISOString().split('T')[0],
      average: a.averageScore
    }));

    return { leads, conversions, revenue, scores };
  }

  private async getRevenueMetrics(startDate: Date, endDate: Date) {
    const revenueResult = await prisma.salesCase.aggregate({
      where: {
        lead: {
          status: 'CLOSED_WON',
          updatedAt: { gte: startDate, lte: endDate }
        }
      },
      _sum: { actualRevenue: true },
      _avg: { actualRevenue: true },
      _count: true
    });

    return {
      totalRevenue: parseFloat(revenueResult._sum.actualRevenue?.toString() || '0'),
      averageDealSize: parseFloat(revenueResult._avg.actualRevenue?.toString() || '0'),
      dealCount: revenueResult._count
    };
  }

  private async getConversionMetrics(startDate: Date, endDate: Date) {
    const convertedLeads = await prisma.lead.findMany({
      where: {
        status: 'CLOSED_WON',
        updatedAt: { gte: startDate, lte: endDate }
      },
      select: {
        createdAt: true,
        updatedAt: true
      }
    });

    const totalLeads = await prisma.lead.count({
      where: {
        createdAt: { gte: startDate, lte: endDate }
      }
    });

    const conversionRate = totalLeads > 0 ? (convertedLeads.length / totalLeads) * 100 : 0;
    
    const conversionTimes = convertedLeads.map(lead => 
      Math.floor((lead.updatedAt.getTime() - lead.createdAt.getTime()) / (1000 * 60 * 60 * 24))
    );
    
    const averageConversionTime = conversionTimes.length > 0
      ? conversionTimes.reduce((sum, time) => sum + time, 0) / conversionTimes.length
      : 0;

    return {
      conversionRate,
      averageConversionTime: Math.round(averageConversionTime)
    };
  }

  private async getSourceBreakdown(startDate: Date, endDate: Date) {
    const sourceData = await prisma.lead.groupBy({
      by: ['source'],
      where: {
        createdAt: { gte: startDate, lte: endDate }
      },
      _count: true
    });

    const breakdown = [];
    
    for (const item of sourceData) {
      const source = item.source || 'Unknown';
      const totalLeads = item._count;
      
      const conversions = await prisma.lead.count({
        where: {
          source,
          status: 'CLOSED_WON',
          createdAt: { gte: startDate, lte: endDate }
        }
      });

      const revenueResult = await prisma.salesCase.aggregate({
        where: {
          lead: {
            source,
            status: 'CLOSED_WON',
            createdAt: { gte: startDate, lte: endDate }
          }
        },
        _sum: { actualRevenue: true }
      });

      breakdown.push({
        source,
        leads: totalLeads,
        conversions,
        conversionRate: totalLeads > 0 ? Math.round((conversions / totalLeads) * 10000) / 100 : 0,
        revenue: parseFloat(revenueResult._sum.actualRevenue?.toString() || '0')
      });
    }

    return breakdown;
  }

  private calculateStageDurations(statusHistory: any[]) {
    const durations: { [stage: string]: number } = {};
    
    if (statusHistory.length === 0) return durations;
    
    for (let i = 0; i < statusHistory.length - 1; i++) {
      const current = statusHistory[i];
      const next = statusHistory[i + 1];
      
      const duration = Math.floor(
        (next.createdAt.getTime() - current.createdAt.getTime()) / (1000 * 60 * 60 * 24)
      );
      
      durations[current.toStatus] = duration;
    }
    
    return durations;
  }

  private getDateRange(startDate?: Date, endDate?: Date, defaultDays = 30) {
    const end = endDate || new Date();
    const start = startDate || new Date(end.getTime() - defaultDays * 24 * 60 * 60 * 1000);
    return { start, end };
  }

  private formatStatusName(status: string): string {
    return status.toLowerCase()
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
}

export const leadAnalyticsService = new LeadAnalyticsService();