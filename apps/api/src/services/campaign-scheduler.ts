import Bull from 'bull';
import IORedis from 'ioredis';
import { prisma } from '../lib/prisma';
import { campaignAutomationService } from './campaign-automation';
import { funnelAnalyticsService } from './funnel-analytics';
import { leadScoringService } from './lead-scoring';
import cron from 'node-cron';

export class CampaignSchedulerService {
  private redis: IORedis;
  private stepExecutionQueue: Bull.Queue;
  private campaignTriggerQueue: Bull.Queue;
  private analyticsQueue: Bull.Queue;

  constructor() {
    this.redis = new IORedis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryDelayOnFailure: 1000,
      maxRetriesPerRequest: 3,
    });

    // Initialize Bull queues
    this.stepExecutionQueue = new Bull('step-execution', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
      }
    });

    this.campaignTriggerQueue = new Bull('campaign-triggers', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
      }
    });

    this.analyticsQueue = new Bull('analytics', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
      }
    });

    this.setupProcessors();
    this.setupCronJobs();
  }

  private setupProcessors(): void {
    // Step execution processor
    this.stepExecutionQueue.process('execute-step', async (job) => {
      const { stepExecutionId } = job.data;
      console.log(`Processing step execution: ${stepExecutionId}`);
      
      try {
        await campaignAutomationService.executeStep(stepExecutionId);
        console.log(`Step execution ${stepExecutionId} completed successfully`);
      } catch (error) {
        console.error(`Step execution ${stepExecutionId} failed:`, error);
        throw error;
      }
    });

    // Campaign trigger processor
    this.campaignTriggerQueue.process('evaluate-triggers', async (job) => {
      const { leadId, triggerType, data } = job.data;
      console.log(`Evaluating triggers for lead: ${leadId}, type: ${triggerType}`);

      try {
        switch (triggerType) {
          case 'behavior':
            await campaignAutomationService.evaluateBehaviorTriggers(leadId, data);
            break;
          case 'score':
            await this.evaluateScoreTriggers(leadId, data);
            break;
          case 'time':
            await this.evaluateTimeTriggers(leadId, data);
            break;
          case 'inactivity':
            await this.evaluateInactivityTriggers(leadId, data);
            break;
        }
      } catch (error) {
        console.error(`Trigger evaluation failed for lead ${leadId}:`, error);
        throw error;
      }
    });

    // Analytics processor
    this.analyticsQueue.process('update-metrics', async (job) => {
      const { type, data } = job.data;
      console.log(`Processing analytics update: ${type}`);

      try {
        switch (type) {
          case 'daily-metrics':
            await this.updateDailyMetrics(data);
            break;
          case 'cohort-analysis':
            await funnelAnalyticsService.updateCohortAnalysis();
            break;
          case 'funnel-optimization':
            await this.analyzeFunnelOptimization();
            break;
        }
      } catch (error) {
        console.error(`Analytics processing failed:`, error);
        throw error;
      }
    });
  }

  private setupCronJobs(): void {
    // Process scheduled steps every minute
    cron.schedule('* * * * *', async () => {
      await this.processScheduledSteps();
    });

    // Evaluate behavior triggers every 5 minutes
    cron.schedule('*/5 * * * *', async () => {
      await this.evaluateAllTriggers();
    });

    // Check for re-engagement opportunities every hour
    cron.schedule('0 * * * *', async () => {
      await this.checkReEngagementOpportunities();
    });

    // Check for sales handoff opportunities every 15 minutes
    cron.schedule('*/15 * * * *', async () => {
      await this.checkSalesHandoffOpportunities();
    });

    // Update daily metrics every hour
    cron.schedule('0 * * * *', async () => {
      await this.scheduleDailyMetricsUpdate();
    });

    // Update cohort analysis daily at midnight
    cron.schedule('0 0 * * *', async () => {
      await this.scheduleCohortAnalysisUpdate();
    });

    // Clean up old data weekly
    cron.schedule('0 2 * * 0', async () => {
      await this.cleanupOldData();
    });
  }

  /**
   * Process scheduled step executions
   */
  private async processScheduledSteps(): Promise<void> {
    try {
      const now = Date.now();
      
      // Get steps scheduled for execution
      const scheduledSteps = await this.redis.zrangebyscore(
        'scheduled_steps',
        0,
        now,
        'LIMIT', 0, 100
      );

      for (const stepExecutionId of scheduledSteps) {
        // Remove from scheduled set
        await this.redis.zrem('scheduled_steps', stepExecutionId);

        // Queue for execution
        await this.stepExecutionQueue.add('execute-step', {
          stepExecutionId
        }, {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000
          }
        });
      }

      if (scheduledSteps.length > 0) {
        console.log(`Queued ${scheduledSteps.length} step executions`);
      }
    } catch (error) {
      console.error('Error processing scheduled steps:', error);
    }
  }

  /**
   * Evaluate all types of campaign triggers
   */
  private async evaluateAllTriggers(): Promise<void> {
    try {
      // Get leads that have had recent activity
      const recentActivityThreshold = new Date();
      recentActivityThreshold.setMinutes(recentActivityThreshold.getMinutes() - 5);

      const activeLeads = await prisma.lead.findMany({
        where: {
          status: { in: ['NEW', 'CONTACTED', 'QUALIFIED', 'NURTURING'] },
          OR: [
            {
              updatedAt: { gte: recentActivityThreshold }
            },
            {
              engagements: {
                some: {
                  timestamp: { gte: recentActivityThreshold }
                }
              }
            }
          ]
        },
        include: {
          engagements: {
            where: {
              timestamp: { gte: recentActivityThreshold }
            }
          }
        }
      });

      for (const lead of activeLeads) {
        if (lead.engagements.length > 0) {
          await this.campaignTriggerQueue.add('evaluate-triggers', {
            leadId: lead.id,
            triggerType: 'behavior',
            data: {
              engagements: lead.engagements,
              timestamp: new Date()
            }
          });
        }
      }
    } catch (error) {
      console.error('Error evaluating triggers:', error);
    }
  }

  /**
   * Check for re-engagement opportunities
   */
  private async checkReEngagementOpportunities(): Promise<void> {
    try {
      await campaignAutomationService.checkReEngagementCriteria();
    } catch (error) {
      console.error('Error checking re-engagement opportunities:', error);
    }
  }

  /**
   * Check for sales handoff opportunities
   */
  private async checkSalesHandoffOpportunities(): Promise<void> {
    try {
      await campaignAutomationService.evaluateSalesHandoff();
    } catch (error) {
      console.error('Error checking sales handoff opportunities:', error);
    }
  }

  /**
   * Schedule daily metrics update
   */
  private async scheduleDailyMetricsUpdate(): Promise<void> {
    await this.analyticsQueue.add('update-metrics', {
      type: 'daily-metrics',
      data: { date: new Date() }
    });
  }

  /**
   * Schedule cohort analysis update
   */
  private async scheduleCohortAnalysisUpdate(): Promise<void> {
    await this.analyticsQueue.add('update-metrics', {
      type: 'cohort-analysis',
      data: { date: new Date() }
    });
  }

  /**
   * Update daily metrics for campaigns and funnel
   */
  private async updateDailyMetrics(data: any): Promise<void> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Update campaign metrics
      const campaigns = await prisma.nurturingCampaign.findMany({
        where: { isActive: true }
      });

      for (const campaign of campaigns) {
        await this.updateCampaignDailyMetrics(campaign.id, today);
      }

      // Update funnel stage metrics
      const stages = await prisma.funnelStageDefinition.findMany({
        where: { isActive: true }
      });

      for (const stage of stages) {
        await this.updateFunnelStageMetrics(stage.id, today);
      }
    } catch (error) {
      console.error('Error updating daily metrics:', error);
      throw error;
    }
  }

  /**
   * Update campaign daily metrics
   */
  private async updateCampaignDailyMetrics(campaignId: string, date: Date): Promise<void> {
    try {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      // Get step executions for the day
      const stepExecutions = await prisma.stepExecution.findMany({
        where: {
          sentAt: {
            gte: date,
            lt: nextDay
          },
          step: {
            campaignId
          }
        }
      });

      // Calculate metrics
      const sent = stepExecutions.length;
      const delivered = stepExecutions.filter(se => se.status === 'SENT' || se.status === 'OPENED' || se.status === 'CLICKED').length;
      const opened = stepExecutions.filter(se => se.openedAt).length;
      const clicked = stepExecutions.filter(se => se.clickedAt).length;
      const converted = stepExecutions.filter(se => se.convertedAt).length;

      // Calculate rates
      const openRate = delivered > 0 ? (opened / delivered) * 100 : 0;
      const clickRate = opened > 0 ? (clicked / opened) * 100 : 0;
      const conversionRate = sent > 0 ? (converted / sent) * 100 : 0;

      // Upsert metrics
      await prisma.campaignMetrics.upsert({
        where: {
          campaignId_date: {
            campaignId,
            date
          }
        },
        update: {
          sent,
          delivered,
          opened,
          clicked,
          converted,
          openRate,
          clickRate,
          conversionRate
        },
        create: {
          campaignId,
          date,
          sent,
          delivered,
          opened,
          clicked,
          converted,
          openRate,
          clickRate,
          conversionRate
        }
      });
    } catch (error) {
      console.error(`Error updating campaign metrics for ${campaignId}:`, error);
    }
  }

  /**
   * Update funnel stage metrics
   */
  private async updateFunnelStageMetrics(stageId: string, date: Date): Promise<void> {
    try {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      // Get progressions for the day
      const entries = await prisma.funnelProgression.count({
        where: {
          stageId,
          enteredAt: {
            gte: date,
            lt: nextDay
          }
        }
      });

      const exits = await prisma.funnelProgression.count({
        where: {
          stageId,
          exitedAt: {
            gte: date,
            lt: nextDay
          }
        }
      });

      // Get conversion events
      const conversions = await prisma.conversionEvent.count({
        where: {
          timestamp: {
            gte: date,
            lt: nextDay
          },
          lead: {
            funnelProgressions: {
              some: {
                stageId,
                enteredAt: { lte: date }
              }
            }
          }
        }
      });

      // Calculate average duration
      const completedProgressions = await prisma.funnelProgression.findMany({
        where: {
          stageId,
          exitedAt: {
            gte: date,
            lt: nextDay
          },
          duration: { not: null }
        }
      });

      const avgDuration = completedProgressions.length > 0 ?
        completedProgressions.reduce((sum, p) => sum + p.duration!, 0) / completedProgressions.length : 0;

      const conversionRate = entries > 0 ? (conversions / entries) * 100 : 0;
      const dropOffs = Math.max(0, entries - exits);
      const dropOffRate = entries > 0 ? (dropOffs / entries) * 100 : 0;

      // Upsert metrics
      await prisma.funnelAnalytics.upsert({
        where: {
          stageId_date_cohortId: {
            stageId,
            date,
            cohortId: null
          }
        },
        update: {
          entries,
          exits,
          conversions,
          dropOffs,
          avgDuration,
          conversionRate,
          dropOffRate
        },
        create: {
          stageId,
          date,
          entries,
          exits,
          conversions,
          dropOffs,
          avgDuration,
          conversionRate,
          dropOffRate
        }
      });
    } catch (error) {
      console.error(`Error updating funnel stage metrics for ${stageId}:`, error);
    }
  }

  /**
   * Evaluate score-based triggers
   */
  private async evaluateScoreTriggers(leadId: string, data: any): Promise<void> {
    try {
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: {
          scores: {
            orderBy: { calculatedAt: 'desc' },
            take: 1
          }
        }
      });

      if (!lead || !lead.scores[0]) return;

      const currentScore = lead.scores[0].score;

      // Find campaigns triggered by score
      const scoreCampaigns = await prisma.nurturingCampaign.findMany({
        where: {
          isActive: true,
          status: 'ACTIVE',
          triggerType: 'SCORE_BASED'
        }
      });

      for (const campaign of scoreCampaigns) {
        const audience = campaign.targetAudience as any;
        if (audience.scoreRange) {
          const { min = 0, max = 100 } = audience.scoreRange;
          if (currentScore >= min && currentScore <= max) {
            await campaignAutomationService.startCampaignExecution(campaign, lead);
          }
        }
      }
    } catch (error) {
      console.error(`Error evaluating score triggers for lead ${leadId}:`, error);
    }
  }

  /**
   * Evaluate time-based triggers
   */
  private async evaluateTimeTriggers(leadId: string, data: any): Promise<void> {
    try {
      const lead = await prisma.lead.findUnique({
        where: { id: leadId }
      });

      if (!lead) return;

      // Find time-based campaigns
      const timeCampaigns = await prisma.nurturingCampaign.findMany({
        where: {
          isActive: true,
          status: 'ACTIVE',
          triggerType: 'TIME_BASED',
          startDate: { lte: new Date() },
          OR: [
            { endDate: null },
            { endDate: { gte: new Date() } }
          ]
        }
      });

      for (const campaign of timeCampaigns) {
        // Check if lead is already in campaign
        const existingExecution = await prisma.campaignExecution.findUnique({
          where: {
            campaignId_leadId: {
              campaignId: campaign.id,
              leadId: lead.id
            }
          }
        });

        if (!existingExecution) {
          await campaignAutomationService.startCampaignExecution(campaign, lead);
        }
      }
    } catch (error) {
      console.error(`Error evaluating time triggers for lead ${leadId}:`, error);
    }
  }

  /**
   * Evaluate inactivity triggers
   */
  private async evaluateInactivityTriggers(leadId: string, data: any): Promise<void> {
    try {
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: {
          engagements: {
            orderBy: { timestamp: 'desc' },
            take: 1
          }
        }
      });

      if (!lead) return;

      const lastEngagement = lead.engagements[0];
      const daysSinceLastEngagement = lastEngagement ?
        Math.floor((Date.now() - lastEngagement.timestamp.getTime()) / (1000 * 60 * 60 * 24)) : 999;

      // Find inactivity-based campaigns
      const inactivityCampaigns = await prisma.nurturingCampaign.findMany({
        where: {
          isActive: true,
          status: 'ACTIVE',
          triggerType: 'INACTIVITY_BASED'
        }
      });

      for (const campaign of inactivityCampaigns) {
        const audience = campaign.targetAudience as any;
        const inactivityThreshold = audience.inactivityDays || 30;

        if (daysSinceLastEngagement >= inactivityThreshold) {
          await campaignAutomationService.startCampaignExecution(campaign, lead);
        }
      }
    } catch (error) {
      console.error(`Error evaluating inactivity triggers for lead ${leadId}:`, error);
    }
  }

  /**
   * Analyze funnel optimization opportunities
   */
  private async analyzeFunnelOptimization(): Promise<void> {
    try {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);

      const analysis = await funnelAnalyticsService.generateFunnelAnalysis(startDate, endDate);

      // Create optimization recommendations based on analysis
      const recommendations = [];

      for (const bottleneck of analysis.bottlenecks) {
        if (bottleneck.impact === 'high') {
          recommendations.push({
            type: 'bottleneck',
            stage: bottleneck.stage,
            avgDuration: bottleneck.avgDuration,
            recommendation: `Consider automation or additional touchpoints for ${bottleneck.stage} stage`
          });
        }
      }

      for (const dropOff of analysis.dropOffPoints) {
        if (dropOff.dropOffRate > 50) {
          recommendations.push({
            type: 'dropoff',
            fromStage: dropOff.fromStage,
            toStage: dropOff.toStage,
            rate: dropOff.dropOffRate,
            recommendation: `High drop-off rate detected. Review transition between ${dropOff.fromStage} and ${dropOff.toStage}`
          });
        }
      }

      // Store recommendations (could be in database or cache)
      await this.redis.setex(
        'funnel_optimization_recommendations',
        60 * 60 * 24, // 24 hours
        JSON.stringify({
          generated: new Date(),
          recommendations,
          analysis: {
            overallConversionRate: analysis.overallConversionRate,
            totalRevenue: analysis.totalRevenue,
            avgTimeToConversion: analysis.avgTimeToConversion
          }
        })
      );

      console.log(`Generated ${recommendations.length} optimization recommendations`);
    } catch (error) {
      console.error('Error analyzing funnel optimization:', error);
    }
  }

  /**
   * Clean up old data
   */
  private async cleanupOldData(): Promise<void> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - 90); // Keep 90 days

      // Clean up old metrics
      await prisma.campaignMetrics.deleteMany({
        where: {
          date: { lt: cutoffDate }
        }
      });

      await prisma.funnelAnalytics.deleteMany({
        where: {
          date: { lt: cutoffDate }
        }
      });

      // Clean up old step executions
      await prisma.stepExecution.deleteMany({
        where: {
          scheduledAt: { lt: cutoffDate },
          status: { in: ['SENT', 'FAILED'] }
        }
      });

      console.log('Cleaned up old data successfully');
    } catch (error) {
      console.error('Error cleaning up old data:', error);
    }
  }

  /**
   * Manual trigger for specific lead
   */
  async triggerManualEvaluation(leadId: string, triggerType: string, data?: any): Promise<void> {
    await this.campaignTriggerQueue.add('evaluate-triggers', {
      leadId,
      triggerType,
      data: data || {}
    });
  }

  /**
   * Queue step execution manually
   */
  async queueStepExecution(stepExecutionId: string, delay = 0): Promise<void> {
    await this.stepExecutionQueue.add('execute-step', {
      stepExecutionId
    }, {
      delay,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000
      }
    });
  }

  /**
   * Get queue status
   */
  async getQueueStatus(): Promise<any> {
    const [stepWaiting, stepActive, stepDelayed] = await Promise.all([
      this.stepExecutionQueue.getWaiting(),
      this.stepExecutionQueue.getActive(),
      this.stepExecutionQueue.getDelayed()
    ]);

    const [triggerWaiting, triggerActive, triggerDelayed] = await Promise.all([
      this.campaignTriggerQueue.getWaiting(),
      this.campaignTriggerQueue.getActive(),
      this.campaignTriggerQueue.getDelayed()
    ]);

    const [analyticsWaiting, analyticsActive, analyticsDelayed] = await Promise.all([
      this.analyticsQueue.getWaiting(),
      this.analyticsQueue.getActive(),
      this.analyticsQueue.getDelayed()
    ]);

    return {
      stepExecution: {
        waiting: stepWaiting.length,
        active: stepActive.length,
        delayed: stepDelayed.length
      },
      campaignTriggers: {
        waiting: triggerWaiting.length,
        active: triggerActive.length,
        delayed: triggerDelayed.length
      },
      analytics: {
        waiting: analyticsWaiting.length,
        active: analyticsActive.length,
        delayed: analyticsDelayed.length
      }
    };
  }

  /**
   * Shutdown gracefully
   */
  async shutdown(): Promise<void> {
    await Promise.all([
      this.stepExecutionQueue.close(),
      this.campaignTriggerQueue.close(),
      this.analyticsQueue.close()
    ]);
    await this.redis.disconnect();
  }
}

export const campaignSchedulerService = new CampaignSchedulerService();