import { prisma } from '../lib/prisma';
import { 
  Lead, 
  FunnelStage, 
  FunnelStageDefinition, 
  FunnelProgression, 
  ConversionEvent, 
  ConversionEventType,
  FunnelAnalytics,
  CohortDefinition,
  CohortAnalysis
} from '@prisma/client';
import IORedis from 'ioredis';

export interface FunnelMetrics {
  stageId: string;
  stageName: string;
  stage: FunnelStage;
  entries: number;
  exits: number;
  conversions: number;
  dropOffs: number;
  conversionRate: number;
  dropOffRate: number;
  avgDuration: number; // in minutes
  medianDuration: number; // in minutes
  velocity: number; // leads per day
  totalValue: number;
  avgValue: number;
}

export interface FunnelAnalysis {
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  stages: FunnelMetrics[];
  overallConversionRate: number;
  totalLeads: number;
  totalRevenue: number;
  avgTimeToConversion: number; // in days
  dropOffPoints: Array<{
    fromStage: FunnelStage;
    toStage: FunnelStage;
    dropOffRate: number;
    dropOffCount: number;
  }>;
  bottlenecks: Array<{
    stage: FunnelStage;
    avgDuration: number;
    impact: 'high' | 'medium' | 'low';
  }>;
}

export interface CohortAnalysisResult {
  cohortId: string;
  cohortName: string;
  periods: Array<{
    period: number;
    periodType: string;
    totalLeads: number;
    activeLeads: number;
    convertedLeads: number;
    revenue: number;
    retentionRate: number;
    conversionRate: number;
    avgRevenuePerLead: number;
    lifetimeValue: number;
  }>;
  insights: string[];
}

export interface ConversionPathAnalysis {
  paths: Array<{
    path: FunnelStage[];
    leadCount: number;
    conversionRate: number;
    avgDuration: number;
    avgValue: number;
  }>;
  commonPaths: Array<{
    path: FunnelStage[];
    percentage: number;
  }>;
  shortestPath: {
    path: FunnelStage[];
    avgDuration: number;
  };
  highestValuePath: {
    path: FunnelStage[];
    avgValue: number;
  };
}

class FunnelAnalyticsService {
  private redis: IORedis;

  constructor() {
    this.redis = new IORedis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryDelayOnFailure: 1000,
      maxRetriesPerRequest: 3,
    });
  }

  /**
   * Track when a lead enters a funnel stage
   */
  async trackStageEntry(leadId: string, stage: FunnelStage, metadata?: any): Promise<FunnelProgression> {
    try {
      const stageDefinition = await prisma.funnelStageDefinition.findFirst({
        where: { stage, isActive: true }
      });

      if (!stageDefinition) {
        throw new Error(`No active stage definition found for ${stage}`);
      }

      // Check if lead is already in this stage
      const existingProgression = await prisma.funnelProgression.findFirst({
        where: {
          leadId,
          stageId: stageDefinition.id,
          exitedAt: null
        }
      });

      if (existingProgression) {
        return existingProgression;
      }

      // Exit from previous stage if exists
      await this.exitCurrentStage(leadId);

      // Create new progression
      const progression = await prisma.funnelProgression.create({
        data: {
          leadId,
          stageId: stageDefinition.id,
          enteredAt: new Date(),
          metadata: metadata || {}
        }
      });

      // Update real-time analytics
      await this.updateRealTimeMetrics(stageDefinition.id, 'entry');

      // Cache current stage for quick access
      await this.redis.setex(
        `lead_stage:${leadId}`,
        60 * 60 * 24, // 24 hours TTL
        JSON.stringify({
          stageId: stageDefinition.id,
          stage,
          enteredAt: progression.enteredAt
        })
      );

      return progression;
    } catch (error) {
      console.error('Error tracking stage entry:', error);
      throw error;
    }
  }

  /**
   * Track when a lead exits a funnel stage
   */
  async trackStageExit(leadId: string, metadata?: any): Promise<void> {
    try {
      const activeProgression = await prisma.funnelProgression.findFirst({
        where: {
          leadId,
          exitedAt: null
        },
        include: {
          stage: true
        }
      });

      if (!activeProgression) {
        return;
      }

      const duration = Date.now() - activeProgression.enteredAt.getTime();
      const durationMinutes = Math.floor(duration / (1000 * 60));

      await prisma.funnelProgression.update({
        where: { id: activeProgression.id },
        data: {
          exitedAt: new Date(),
          duration: durationMinutes,
          metadata: {
            ...activeProgression.metadata,
            ...metadata,
            exitReason: metadata?.exitReason || 'stage_progression'
          }
        }
      });

      // Update real-time metrics
      await this.updateRealTimeMetrics(activeProgression.stageId, 'exit');

      // Remove from cache
      await this.redis.del(`lead_stage:${leadId}`);
    } catch (error) {
      console.error('Error tracking stage exit:', error);
      throw error;
    }
  }

  /**
   * Track conversion events
   */
  async trackConversionEvent(
    leadId: string,
    eventType: ConversionEventType,
    eventData?: any,
    value?: number
  ): Promise<ConversionEvent> {
    try {
      const conversionEvent = await prisma.conversionEvent.create({
        data: {
          leadId,
          eventType,
          eventData: eventData || {},
          value,
          source: eventData?.source,
          campaign: eventData?.campaign,
          sessionId: eventData?.sessionId,
          metadata: eventData?.metadata || {}
        }
      });

      // Update conversion metrics
      await this.updateConversionMetrics(eventType, value || 0);

      // Check if this triggers stage progression
      await this.evaluateStageProgression(leadId, eventType, eventData);

      return conversionEvent;
    } catch (error) {
      console.error('Error tracking conversion event:', error);
      throw error;
    }
  }

  /**
   * Generate comprehensive funnel analysis
   */
  async generateFunnelAnalysis(
    startDate: Date,
    endDate: Date,
    cohortId?: string
  ): Promise<FunnelAnalysis> {
    try {
      const stages = await prisma.funnelStageDefinition.findMany({
        where: { isActive: true },
        orderBy: { order: 'asc' }
      });

      const stageMetrics: FunnelMetrics[] = [];
      let totalLeads = 0;
      let totalRevenue = 0;

      // Calculate metrics for each stage
      for (const stage of stages) {
        const metrics = await this.calculateStageMetrics(
          stage.id,
          startDate,
          endDate,
          cohortId
        );
        stageMetrics.push(metrics);
        
        if (stage.order === 1) {
          totalLeads = metrics.entries;
        }
        totalRevenue += metrics.totalValue;
      }

      // Calculate overall conversion rate
      const finalStage = stageMetrics[stageMetrics.length - 1];
      const overallConversionRate = totalLeads > 0 ? (finalStage.conversions / totalLeads) * 100 : 0;

      // Identify drop-off points
      const dropOffPoints = await this.identifyDropOffPoints(stageMetrics);

      // Identify bottlenecks
      const bottlenecks = await this.identifyBottlenecks(stageMetrics);

      // Calculate average time to conversion
      const avgTimeToConversion = await this.calculateAvgTimeToConversion(startDate, endDate);

      return {
        dateRange: { startDate, endDate },
        stages: stageMetrics,
        overallConversionRate,
        totalLeads,
        totalRevenue,
        avgTimeToConversion,
        dropOffPoints,
        bottlenecks
      };
    } catch (error) {
      console.error('Error generating funnel analysis:', error);
      throw error;
    }
  }

  /**
   * Perform cohort analysis
   */
  async performCohortAnalysis(cohortId: string): Promise<CohortAnalysisResult> {
    try {
      const cohort = await prisma.cohortDefinition.findUnique({
        where: { id: cohortId },
        include: {
          analysis: {
            orderBy: [
              { periodType: 'asc' },
              { period: 'asc' }
            ]
          }
        }
      });

      if (!cohort) {
        throw new Error(`Cohort ${cohortId} not found`);
      }

      const periods = cohort.analysis.map(analysis => ({
        period: analysis.period,
        periodType: analysis.periodType,
        totalLeads: analysis.totalLeads,
        activeLeads: analysis.activeLeads,
        convertedLeads: analysis.convertedLeads,
        revenue: parseFloat(analysis.revenue.toString()),
        retentionRate: analysis.retentionRate,
        conversionRate: analysis.conversionRate,
        avgRevenuePerLead: parseFloat(analysis.avgRevenuePerLead.toString()),
        lifetimeValue: parseFloat(analysis.lifetimeValue.toString())
      }));

      // Generate insights
      const insights = await this.generateCohortInsights(periods);

      return {
        cohortId: cohort.id,
        cohortName: cohort.name,
        periods,
        insights
      };
    } catch (error) {
      console.error('Error performing cohort analysis:', error);
      throw error;
    }
  }

  /**
   * Analyze conversion paths
   */
  async analyzeConversionPaths(
    startDate: Date,
    endDate: Date
  ): Promise<ConversionPathAnalysis> {
    try {
      // Get all lead progressions in the date range
      const progressions = await prisma.funnelProgression.findMany({
        where: {
          enteredAt: {
            gte: startDate,
            lte: endDate
          }
        },
        include: {
          stage: true,
          lead: {
            include: {
              conversionEvents: {
                where: {
                  timestamp: {
                    gte: startDate,
                    lte: endDate
                  }
                }
              }
            }
          }
        },
        orderBy: [
          { leadId: 'asc' },
          { enteredAt: 'asc' }
        ]
      });

      // Group by lead and build paths
      const leadPaths = new Map<string, any>();
      
      for (const progression of progressions) {
        const leadId = progression.leadId;
        if (!leadPaths.has(leadId)) {
          leadPaths.set(leadId, {
            path: [],
            totalDuration: 0,
            totalValue: 0,
            converted: false
          });
        }

        const leadPath = leadPaths.get(leadId);
        leadPath.path.push(progression.stage.stage);
        leadPath.totalDuration += progression.duration || 0;

        // Check for conversion events
        const conversionValue = progression.lead.conversionEvents
          .reduce((sum, event) => sum + parseFloat(event.value?.toString() || '0'), 0);
        leadPath.totalValue += conversionValue;

        if (conversionValue > 0) {
          leadPath.converted = true;
        }
      }

      // Analyze paths
      const pathAnalysis = new Map<string, any>();

      for (const [leadId, pathData] of leadPaths) {
        const pathKey = pathData.path.join(' -> ');
        
        if (!pathAnalysis.has(pathKey)) {
          pathAnalysis.set(pathKey, {
            path: pathData.path,
            leadCount: 0,
            totalDuration: 0,
            totalValue: 0,
            conversions: 0
          });
        }

        const analysis = pathAnalysis.get(pathKey);
        analysis.leadCount++;
        analysis.totalDuration += pathData.totalDuration;
        analysis.totalValue += pathData.totalValue;
        if (pathData.converted) analysis.conversions++;
      }

      // Convert to result format
      const paths = Array.from(pathAnalysis.values()).map(analysis => ({
        path: analysis.path,
        leadCount: analysis.leadCount,
        conversionRate: analysis.leadCount > 0 ? (analysis.conversions / analysis.leadCount) * 100 : 0,
        avgDuration: analysis.leadCount > 0 ? analysis.totalDuration / analysis.leadCount : 0,
        avgValue: analysis.leadCount > 0 ? analysis.totalValue / analysis.leadCount : 0
      }));

      // Find common paths
      const totalLeads = Array.from(leadPaths.keys()).length;
      const commonPaths = paths
        .filter(p => p.leadCount >= totalLeads * 0.05) // At least 5% of leads
        .sort((a, b) => b.leadCount - a.leadCount)
        .slice(0, 5)
        .map(p => ({
          path: p.path,
          percentage: (p.leadCount / totalLeads) * 100
        }));

      // Find shortest and highest value paths
      const shortestPath = paths.reduce((shortest, current) =>
        current.avgDuration < shortest.avgDuration ? current : shortest
      );

      const highestValuePath = paths.reduce((highest, current) =>
        current.avgValue > highest.avgValue ? current : highest
      );

      return {
        paths,
        commonPaths,
        shortestPath: {
          path: shortestPath.path,
          avgDuration: shortestPath.avgDuration
        },
        highestValuePath: {
          path: highestValuePath.path,
          avgValue: highestValuePath.avgValue
        }
      };
    } catch (error) {
      console.error('Error analyzing conversion paths:', error);
      throw error;
    }
  }

  /**
   * Get real-time funnel metrics
   */
  async getRealTimeMetrics(): Promise<any> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const metrics = await prisma.funnelAnalytics.findMany({
        where: {
          date: today
        },
        include: {
          stage: true
        }
      });

      const realTimeData = await Promise.all(
        metrics.map(async (metric) => {
          const cacheKey = `realtime_metrics:${metric.stageId}:${today.toISOString().split('T')[0]}`;
          const realtimeData = await this.redis.hmget(
            cacheKey,
            'entries', 'exits', 'conversions'
          );

          return {
            stageId: metric.stageId,
            stageName: metric.stage.name,
            stage: metric.stage.stage,
            entries: metric.entries + parseInt(realtimeData[0] || '0'),
            exits: metric.exits + parseInt(realtimeData[1] || '0'),
            conversions: metric.conversions + parseInt(realtimeData[2] || '0'),
            conversionRate: metric.conversionRate,
            velocity: metric.velocity
          };
        })
      );

      return realTimeData;
    } catch (error) {
      console.error('Error getting real-time metrics:', error);
      throw error;
    }
  }

  /**
   * Update cohort analysis for all active cohorts
   */
  async updateCohortAnalysis(): Promise<void> {
    try {
      const activeCohorts = await prisma.cohortDefinition.findMany({
        where: { isActive: true }
      });

      for (const cohort of activeCohorts) {
        await this.calculateCohortMetrics(cohort);
      }
    } catch (error) {
      console.error('Error updating cohort analysis:', error);
      throw error;
    }
  }

  // Private helper methods
  private async exitCurrentStage(leadId: string): Promise<void> {
    await prisma.funnelProgression.updateMany({
      where: {
        leadId,
        exitedAt: null
      },
      data: {
        exitedAt: new Date()
      }
    });
  }

  private async updateRealTimeMetrics(stageId: string, metricType: 'entry' | 'exit' | 'conversion'): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const cacheKey = `realtime_metrics:${stageId}:${today}`;
    
    const field = metricType === 'entry' ? 'entries' : 
                 metricType === 'exit' ? 'exits' : 'conversions';
    
    await this.redis.hincrby(cacheKey, field, 1);
    await this.redis.expire(cacheKey, 60 * 60 * 48); // 48 hours TTL
  }

  private async updateConversionMetrics(eventType: ConversionEventType, value: number): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const cacheKey = `conversion_metrics:${today}`;
    
    await this.redis.hincrby(cacheKey, eventType, 1);
    if (value > 0) {
      await this.redis.hincrbyfloat(cacheKey, `${eventType}_value`, value);
    }
    await this.redis.expire(cacheKey, 60 * 60 * 48); // 48 hours TTL
  }

  private async evaluateStageProgression(
    leadId: string, 
    eventType: ConversionEventType, 
    eventData?: any
  ): Promise<void> {
    // Check if this event should trigger stage progression
    const currentStageData = await this.redis.get(`lead_stage:${leadId}`);
    if (!currentStageData) return;

    const currentStage = JSON.parse(currentStageData);
    
    // Define progression rules (would be configurable)
    const progressionRules = {
      [ConversionEventType.FORM_SUBMISSION]: FunnelStage.INTEREST,
      [ConversionEventType.MEETING_BOOKED]: FunnelStage.CONSIDERATION,
      [ConversionEventType.QUOTE_REQUEST]: FunnelStage.INTENT,
      [ConversionEventType.PROPOSAL_SENT]: FunnelStage.EVALUATION,
      [ConversionEventType.CONTRACT_SIGNED]: FunnelStage.PURCHASE
    };

    const nextStage = progressionRules[eventType];
    if (nextStage && nextStage !== currentStage.stage) {
      await this.trackStageEntry(leadId, nextStage, {
        triggeredBy: eventType,
        previousStage: currentStage.stage
      });
    }
  }

  private async calculateStageMetrics(
    stageId: string,
    startDate: Date,
    endDate: Date,
    cohortId?: string
  ): Promise<FunnelMetrics> {
    const stage = await prisma.funnelStageDefinition.findUnique({
      where: { id: stageId }
    });

    const progressions = await prisma.funnelProgression.findMany({
      where: {
        stageId,
        enteredAt: {
          gte: startDate,
          lte: endDate
        }
      },
      include: {
        lead: {
          include: {
            conversionEvents: {
              where: {
                timestamp: {
                  gte: startDate,
                  lte: endDate
                }
              }
            }
          }
        }
      }
    });

    const entries = progressions.length;
    const exits = progressions.filter(p => p.exitedAt).length;
    const conversions = progressions.filter(p => 
      p.lead.conversionEvents.some(e => e.value && parseFloat(e.value.toString()) > 0)
    ).length;
    const dropOffs = entries - exits;

    const durations = progressions
      .filter(p => p.duration !== null)
      .map(p => p.duration!)
      .sort((a, b) => a - b);

    const avgDuration = durations.length > 0 ? 
      durations.reduce((sum, d) => sum + d, 0) / durations.length : 0;
    
    const medianDuration = durations.length > 0 ?
      durations[Math.floor(durations.length / 2)] : 0;

    const totalValue = progressions.reduce((sum, p) => {
      return sum + p.lead.conversionEvents.reduce((eventSum, e) => 
        eventSum + parseFloat(e.value?.toString() || '0'), 0
      );
    }, 0);

    const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
    const velocity = daysDiff > 0 ? entries / daysDiff : 0;

    return {
      stageId,
      stageName: stage!.name,
      stage: stage!.stage,
      entries,
      exits,
      conversions,
      dropOffs,
      conversionRate: entries > 0 ? (conversions / entries) * 100 : 0,
      dropOffRate: entries > 0 ? (dropOffs / entries) * 100 : 0,
      avgDuration,
      medianDuration,
      velocity,
      totalValue,
      avgValue: entries > 0 ? totalValue / entries : 0
    };
  }

  private async identifyDropOffPoints(stageMetrics: FunnelMetrics[]): Promise<any[]> {
    const dropOffPoints = [];
    
    for (let i = 0; i < stageMetrics.length - 1; i++) {
      const currentStage = stageMetrics[i];
      const nextStage = stageMetrics[i + 1];
      
      const dropOffCount = currentStage.entries - nextStage.entries;
      const dropOffRate = currentStage.entries > 0 ? (dropOffCount / currentStage.entries) * 100 : 0;
      
      if (dropOffRate > 50) { // Significant drop-off threshold
        dropOffPoints.push({
          fromStage: currentStage.stage,
          toStage: nextStage.stage,
          dropOffRate,
          dropOffCount
        });
      }
    }
    
    return dropOffPoints;
  }

  private async identifyBottlenecks(stageMetrics: FunnelMetrics[]): Promise<any[]> {
    const avgDurationOverall = stageMetrics.reduce((sum, s) => sum + s.avgDuration, 0) / stageMetrics.length;
    
    return stageMetrics
      .filter(s => s.avgDuration > avgDurationOverall * 1.5) // 50% longer than average
      .map(s => ({
        stage: s.stage,
        avgDuration: s.avgDuration,
        impact: s.avgDuration > avgDurationOverall * 2 ? 'high' as const :
                s.avgDuration > avgDurationOverall * 1.75 ? 'medium' as const : 'low' as const
      }));
  }

  private async calculateAvgTimeToConversion(startDate: Date, endDate: Date): Promise<number> {
    const conversions = await prisma.conversionEvent.findMany({
      where: {
        eventType: ConversionEventType.CONTRACT_SIGNED,
        timestamp: {
          gte: startDate,
          lte: endDate
        }
      },
      include: {
        lead: {
          include: {
            funnelProgressions: {
              orderBy: { enteredAt: 'asc' },
              take: 1
            }
          }
        }
      }
    });

    if (conversions.length === 0) return 0;

    const totalDays = conversions.reduce((sum, conversion) => {
      const firstProgression = conversion.lead.funnelProgressions[0];
      if (!firstProgression) return sum;
      
      const daysDiff = Math.ceil(
        (conversion.timestamp.getTime() - firstProgression.enteredAt.getTime()) / (1000 * 60 * 60 * 24)
      );
      return sum + daysDiff;
    }, 0);

    return totalDays / conversions.length;
  }

  private async calculateCohortMetrics(cohort: CohortDefinition): Promise<void> {
    // This would implement cohort calculation logic
    // For brevity, this is a simplified implementation
    console.log(`Calculating cohort metrics for ${cohort.name}`);
  }

  private async generateCohortInsights(periods: any[]): Promise<string[]> {
    const insights: string[] = [];

    // Retention trend
    const retentionTrend = periods.map(p => p.retentionRate);
    const retentionChange = retentionTrend.length > 1 ? 
      retentionTrend[retentionTrend.length - 1] - retentionTrend[0] : 0;
    
    if (retentionChange > 10) {
      insights.push('Retention rate is improving over time');
    } else if (retentionChange < -10) {
      insights.push('Retention rate is declining - investigate churn factors');
    }

    // Conversion trend
    const conversionTrend = periods.map(p => p.conversionRate);
    const avgConversion = conversionTrend.reduce((sum, rate) => sum + rate, 0) / conversionTrend.length;
    
    if (avgConversion > 15) {
      insights.push('Strong conversion performance across cohort');
    } else if (avgConversion < 5) {
      insights.push('Low conversion rates - review nurturing strategy');
    }

    // LTV trend
    const ltvTrend = periods.map(p => p.lifetimeValue);
    const ltvGrowth = ltvTrend.length > 1 ?
      (ltvTrend[ltvTrend.length - 1] - ltvTrend[0]) / ltvTrend[0] * 100 : 0;
    
    if (ltvGrowth > 20) {
      insights.push('Customer lifetime value is growing strongly');
    }

    return insights;
  }
}

export const funnelAnalyticsService = new FunnelAnalyticsService();