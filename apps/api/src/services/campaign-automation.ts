import { prisma } from '../lib/prisma';
import { Lead, NurturingCampaign, CampaignExecution, CampaignStep, StepExecution, LeadScore } from '@prisma/client';
import { leadScoringService } from './lead-scoring';
import { leadEngagementService } from './lead-engagement';
import { notificationService, NotificationTemplate } from './notification';
import IORedis from 'ioredis';
import amqplib from 'amqplib';

export interface CampaignTriggerContext {
  lead: Lead;
  campaign: NurturingCampaign;
  triggerData: any;
  timestamp: Date;
}

export interface CampaignPersonalization {
  leadId: string;
  firstName: string;
  lastName: string;
  company?: string;
  industry?: string;
  interests: string[];
  behaviorData: any;
  lastEngagement?: Date;
  leadScore?: number;
}

export interface OptimalTimingResult {
  recommendedTime: Date;
  confidence: number;
  reasoning: string;
  factors: {
    timeZone: string;
    preferredDays: string[];
    preferredHours: number[];
    engagementHistory: any[];
  };
}

class CampaignAutomationService {
  private redis: IORedis;
  private amqpConnection: amqplib.Connection | null = null;
  private amqpChannel: amqplib.Channel | null = null;

  constructor() {
    this.redis = new IORedis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryDelayOnFailure: 1000,
      maxRetriesPerRequest: 3,
    });

    this.initializeRabbitMQ();
  }

  private async initializeRabbitMQ() {
    try {
      this.amqpConnection = await amqplib.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
      this.amqpChannel = await this.amqpConnection.createChannel();
      
      // Declare queues for campaign automation
      await this.amqpChannel.assertQueue('campaign-triggers', { durable: true });
      await this.amqpChannel.assertQueue('step-execution', { durable: true });
      await this.amqpChannel.assertQueue('re-engagement', { durable: true });
      await this.amqpChannel.assertQueue('sales-handoff', { durable: true });

      console.log('RabbitMQ initialized for campaign automation');
    } catch (error) {
      console.error('Failed to initialize RabbitMQ:', error);
    }
  }

  /**
   * Evaluate behavior-based triggers for all active campaigns
   */
  async evaluateBehaviorTriggers(leadId: string, behaviorData: any): Promise<void> {
    try {
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: {
          scores: {
            orderBy: { calculatedAt: 'desc' },
            take: 1
          },
          engagements: {
            orderBy: { timestamp: 'desc' },
            take: 10
          }
        }
      });

      if (!lead) return;

      const activeCampaigns = await prisma.nurturingCampaign.findMany({
        where: {
          isActive: true,
          status: 'ACTIVE',
          triggerType: 'BEHAVIOR_BASED'
        },
        include: { steps: true }
      });

      for (const campaign of activeCampaigns) {
        const shouldTrigger = await this.evaluateTriggerConditions(
          campaign,
          { lead, behaviorData, timestamp: new Date() }
        );

        if (shouldTrigger) {
          await this.startCampaignExecution(campaign, lead);
        }
      }
    } catch (error) {
      console.error('Error evaluating behavior triggers:', error);
      throw error;
    }
  }

  /**
   * Start a new campaign execution for a lead
   */
  async startCampaignExecution(campaign: NurturingCampaign, lead: Lead): Promise<CampaignExecution> {
    try {
      // Check if lead is already in this campaign
      const existingExecution = await prisma.campaignExecution.findUnique({
        where: {
          campaignId_leadId: {
            campaignId: campaign.id,
            leadId: lead.id
          }
        }
      });

      if (existingExecution && existingExecution.status === 'ACTIVE') {
        return existingExecution;
      }

      const steps = await prisma.campaignStep.findMany({
        where: { campaignId: campaign.id },
        orderBy: { stepNumber: 'asc' }
      });

      const execution = await prisma.campaignExecution.create({
        data: {
          campaignId: campaign.id,
          leadId: lead.id,
          status: 'ACTIVE',
          totalSteps: steps.length,
          metadata: {
            startReason: 'behavior_trigger',
            leadScore: lead.scores?.[0]?.score || 0,
            triggerTimestamp: new Date().toISOString()
          }
        }
      });

      // Schedule first step
      if (steps.length > 0) {
        await this.scheduleStepExecution(execution, steps[0], lead);
      }

      // Queue trigger evaluation
      if (this.amqpChannel) {
        await this.amqpChannel.sendToQueue(
          'campaign-triggers',
          Buffer.from(JSON.stringify({
            type: 'campaign_started',
            executionId: execution.id,
            leadId: lead.id,
            campaignId: campaign.id
          }))
        );
      }

      return execution;
    } catch (error) {
      console.error('Error starting campaign execution:', error);
      throw error;
    }
  }

  /**
   * Schedule execution of a campaign step
   */
  async scheduleStepExecution(
    execution: CampaignExecution,
    step: CampaignStep,
    lead: Lead
  ): Promise<StepExecution> {
    try {
      const personalization = await this.getPersonalizationData(lead.id);
      const optimalTiming = await this.calculateOptimalTiming(lead.id, step);

      const stepExecution = await prisma.stepExecution.create({
        data: {
          executionId: execution.id,
          stepId: step.id,
          status: 'PENDING',
          scheduledAt: optimalTiming.recommendedTime,
          metadata: {
            personalization,
            timingFactors: optimalTiming.factors,
            confidence: optimalTiming.confidence
          }
        }
      });

      // Cache for Redis-based scheduling
      const scheduleKey = `step_schedule:${stepExecution.id}`;
      await this.redis.zadd(
        'scheduled_steps',
        optimalTiming.recommendedTime.getTime(),
        stepExecution.id
      );

      await this.redis.setex(
        scheduleKey,
        60 * 60 * 24, // 24 hours TTL
        JSON.stringify({
          executionId: execution.id,
          stepId: step.id,
          leadId: lead.id,
          scheduledAt: optimalTiming.recommendedTime,
          personalization
        })
      );

      return stepExecution;
    } catch (error) {
      console.error('Error scheduling step execution:', error);
      throw error;
    }
  }

  /**
   * Execute a campaign step (send email, SMS, etc.)
   */
  async executeStep(stepExecutionId: string): Promise<void> {
    try {
      const stepExecution = await prisma.stepExecution.findUnique({
        where: { id: stepExecutionId },
        include: {
          step: {
            include: { campaign: true }
          },
          execution: {
            include: { lead: true }
          }
        }
      });

      if (!stepExecution) {
        throw new Error(`Step execution ${stepExecutionId} not found`);
      }

      const { step, execution } = stepExecution;
      const lead = execution.lead;

      // Get personalized content
      const personalizedContent = await this.personalizeContent(
        step.content,
        stepExecution.metadata as any
      );

      // Execute based on content type
      let result: any = {};
      switch (step.contentType) {
        case 'EMAIL':
          result = await this.sendNotification(lead, personalizedContent, 'EMAIL', step);
          break;
        case 'SMS':
          result = await this.sendNotification(lead, personalizedContent, 'SMS', step);
          break;
        case 'PUSH_NOTIFICATION':
          result = await this.sendPushNotification(lead, personalizedContent);
          break;
        case 'IN_APP_MESSAGE':
          result = await this.createInAppMessage(lead, personalizedContent);
          break;
        default:
          throw new Error(`Unsupported content type: ${step.contentType}`);
      }

      // Update step execution
      await prisma.stepExecution.update({
        where: { id: stepExecutionId },
        data: {
          status: result.success ? 'SENT' : 'FAILED',
          sentAt: result.success ? new Date() : undefined,
          failedAt: !result.success ? new Date() : undefined,
          errorMessage: result.error || undefined,
          metadata: {
            ...stepExecution.metadata,
            executionResult: result
          }
        }
      });

      // Update campaign metrics
      if (result.success) {
        await this.updateCampaignMetrics(step.campaign.id, 'sent', 1);
      }

      // Schedule next step
      const nextStep = await prisma.campaignStep.findFirst({
        where: {
          campaignId: step.campaignId,
          stepNumber: step.stepNumber + 1
        }
      });

      if (nextStep) {
        const nextScheduledTime = new Date();
        nextScheduledTime.setHours(nextScheduledTime.getHours() + nextStep.delay);
        
        await this.scheduleStepExecution(execution, nextStep, lead);
      } else {
        // Campaign completed
        await prisma.campaignExecution.update({
          where: { id: execution.id },
          data: {
            status: 'COMPLETED',
            completedAt: new Date()
          }
        });
      }

    } catch (error) {
      console.error('Error executing step:', error);
      
      // Update step execution with error
      await prisma.stepExecution.update({
        where: { id: stepExecutionId },
        data: {
          status: 'FAILED',
          failedAt: new Date(),
          errorMessage: error.message
        }
      });
      
      throw error;
    }
  }

  /**
   * Get personalization data for a lead
   */
  async getPersonalizationData(leadId: string): Promise<CampaignPersonalization> {
    try {
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: {
          scores: {
            orderBy: { calculatedAt: 'desc' },
            take: 1
          },
          engagements: {
            orderBy: { timestamp: 'desc' },
            take: 1
          }
        }
      });

      if (!lead) {
        throw new Error(`Lead ${leadId} not found`);
      }

      // Get behavioral data from Redis
      const behaviorKey = `lead_behavior:${leadId}`;
      const behaviorData = await this.redis.get(behaviorKey);
      const behavior = behaviorData ? JSON.parse(behaviorData) : {};

      return {
        leadId: lead.id,
        firstName: lead.firstName,
        lastName: lead.lastName,
        company: lead.company || undefined,
        industry: behavior.industry,
        interests: behavior.interests || [],
        behaviorData: behavior,
        lastEngagement: lead.engagements?.[0]?.timestamp,
        leadScore: lead.scores?.[0]?.score
      };
    } catch (error) {
      console.error('Error getting personalization data:', error);
      throw error;
    }
  }

  /**
   * Calculate optimal timing for a step
   */
  async calculateOptimalTiming(leadId: string, step: CampaignStep): Promise<OptimalTimingResult> {
    try {
      // Get lead's engagement history
      const engagements = await prisma.leadEngagement.findMany({
        where: { leadId },
        orderBy: { timestamp: 'desc' },
        take: 50
      });

      // Analyze engagement patterns
      const engagementAnalysis = this.analyzeEngagementPatterns(engagements);
      
      // Get time zone from lead data or default to business timezone
      const timeZone = await this.getLeadTimeZone(leadId) || 'Europe/Copenhagen';
      
      // Calculate base timing
      let recommendedTime = new Date();
      recommendedTime.setHours(recommendedTime.getHours() + step.delay);

      // Adjust for optimal engagement times
      if (engagementAnalysis.preferredHours.length > 0) {
        const currentHour = recommendedTime.getHours();
        const closestOptimalHour = engagementAnalysis.preferredHours.reduce((closest, hour) => {
          return Math.abs(hour - currentHour) < Math.abs(closest - currentHour) ? hour : closest;
        });
        
        recommendedTime.setHours(closestOptimalHour, 0, 0, 0);
      }

      // Adjust for preferred days
      if (engagementAnalysis.preferredDays.length > 0) {
        const currentDay = recommendedTime.getDay();
        if (!engagementAnalysis.preferredDays.includes(currentDay)) {
          const nextPreferredDay = engagementAnalysis.preferredDays[0];
          const daysToAdd = (nextPreferredDay - currentDay + 7) % 7;
          recommendedTime.setDate(recommendedTime.getDate() + daysToAdd);
        }
      }

      return {
        recommendedTime,
        confidence: this.calculateTimingConfidence(engagements.length, engagementAnalysis),
        reasoning: this.generateTimingReasoning(engagementAnalysis),
        factors: {
          timeZone,
          preferredDays: engagementAnalysis.preferredDays.map(day => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]),
          preferredHours: engagementAnalysis.preferredHours,
          engagementHistory: engagements.slice(0, 10)
        }
      };
    } catch (error) {
      console.error('Error calculating optimal timing:', error);
      
      // Fallback to basic timing
      const fallbackTime = new Date();
      fallbackTime.setHours(fallbackTime.getHours() + step.delay);
      
      return {
        recommendedTime: fallbackTime,
        confidence: 0.1,
        reasoning: 'Using fallback timing due to insufficient data',
        factors: {
          timeZone: 'Europe/Copenhagen',
          preferredDays: ['Tue', 'Wed', 'Thu'],
          preferredHours: [10, 14, 16],
          engagementHistory: []
        }
      };
    }
  }

  /**
   * Check if a lead should be re-engaged
   */
  async checkReEngagementCriteria(): Promise<void> {
    try {
      const inactiveThreshold = new Date();
      inactiveThreshold.setDate(inactiveThreshold.getDate() - 30); // 30 days inactive

      const inactiveLeads = await prisma.lead.findMany({
        where: {
          status: 'NURTURING',
          engagements: {
            every: {
              timestamp: { lt: inactiveThreshold }
            }
          }
        },
        include: {
          engagements: {
            orderBy: { timestamp: 'desc' },
            take: 1
          },
          scores: {
            orderBy: { calculatedAt: 'desc' },
            take: 1
          }
        }
      });

      for (const lead of inactiveLeads) {
        await this.triggerReEngagementCampaign(lead);
      }
    } catch (error) {
      console.error('Error checking re-engagement criteria:', error);
      throw error;
    }
  }

  /**
   * Trigger re-engagement campaign for inactive leads
   */
  async triggerReEngagementCampaign(lead: Lead): Promise<void> {
    try {
      const reEngagementCampaigns = await prisma.nurturingCampaign.findMany({
        where: {
          isActive: true,
          status: 'ACTIVE',
          triggerType: 'INACTIVITY_BASED'
        },
        include: { steps: true }
      });

      for (const campaign of reEngagementCampaigns) {
        // Check if lead meets campaign criteria
        const meetsAudience = await this.evaluateAudienceCriteria(lead, campaign.targetAudience as any);
        
        if (meetsAudience) {
          await this.startCampaignExecution(campaign, lead);
          
          // Queue for tracking
          if (this.amqpChannel) {
            await this.amqpChannel.sendToQueue(
              're-engagement',
              Buffer.from(JSON.stringify({
                leadId: lead.id,
                campaignId: campaign.id,
                reason: 'inactivity',
                timestamp: new Date().toISOString()
              }))
            );
          }
        }
      }
    } catch (error) {
      console.error('Error triggering re-engagement campaign:', error);
      throw error;
    }
  }

  /**
   * Check if leads are ready for sales handoff
   */
  async evaluateSalesHandoff(): Promise<void> {
    try {
      const handoffThreshold = parseInt(process.env.SALES_HANDOFF_SCORE_THRESHOLD || '80');
      
      const qualifiedLeads = await prisma.lead.findMany({
        where: {
          status: 'NURTURING',
          scores: {
            some: {
              score: { gte: handoffThreshold },
              calculatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } // Within 24 hours
            }
          }
        },
        include: {
          scores: {
            orderBy: { calculatedAt: 'desc' },
            take: 1
          },
          engagements: {
            orderBy: { timestamp: 'desc' },
            take: 5
          }
        }
      });

      for (const lead of qualifiedLeads) {
        await this.initiatesSalesHandoff(lead);
      }
    } catch (error) {
      console.error('Error evaluating sales handoff:', error);
      throw error;
    }
  }

  /**
   * Initiate sales handoff for qualified leads
   */
  private async initiatesSalesHandoff(lead: Lead): Promise<void> {
    try {
      // Update lead status
      await prisma.lead.update({
        where: { id: lead.id },
        data: { status: 'QUALIFIED' }
      });

      // Create sales handoff notification
      if (this.amqpChannel) {
        await this.amqpChannel.sendToQueue(
          'sales-handoff',
          Buffer.from(JSON.stringify({
            leadId: lead.id,
            reason: 'score_threshold',
            score: lead.scores?.[0]?.score,
            timestamp: new Date().toISOString(),
            assignedTo: lead.assignedToId
          }))
        );
      }

      // Pause active campaigns for this lead
      await prisma.campaignExecution.updateMany({
        where: {
          leadId: lead.id,
          status: 'ACTIVE'
        },
        data: { status: 'PAUSED' }
      });

    } catch (error) {
      console.error('Error initiating sales handoff:', error);
      throw error;
    }
  }

  // Helper methods
  private async evaluateTriggerConditions(
    campaign: NurturingCampaign,
    context: CampaignTriggerContext
  ): Promise<boolean> {
    const audience = campaign.targetAudience as any;
    return await this.evaluateAudienceCriteria(context.lead, audience);
  }

  private async evaluateAudienceCriteria(lead: Lead, criteria: any): Promise<boolean> {
    // Implement audience criteria evaluation
    // This would check lead properties, scores, engagement history, etc.
    return true; // Simplified for now
  }

  private analyzeEngagementPatterns(engagements: any[]) {
    const hourCounts: { [hour: number]: number } = {};
    const dayCounts: { [day: number]: number } = {};

    for (const engagement of engagements) {
      const date = new Date(engagement.timestamp);
      const hour = date.getHours();
      const day = date.getDay();

      hourCounts[hour] = (hourCounts[hour] || 0) + 1;
      dayCounts[day] = (dayCounts[day] || 0) + 1;
    }

    const preferredHours = Object.entries(hourCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([hour]) => parseInt(hour));

    const preferredDays = Object.entries(dayCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([day]) => parseInt(day));

    return { preferredHours, preferredDays };
  }

  private calculateTimingConfidence(engagementCount: number, analysis: any): number {
    if (engagementCount === 0) return 0.1;
    if (engagementCount < 5) return 0.3;
    if (engagementCount < 20) return 0.6;
    return 0.9;
  }

  private generateTimingReasoning(analysis: any): string {
    return `Based on engagement patterns: preferred hours ${analysis.preferredHours.join(', ')}, preferred days ${analysis.preferredDays.join(', ')}`;
  }

  private async getLeadTimeZone(leadId: string): Promise<string | null> {
    // Implementation would determine timezone from IP, location, etc.
    return null;
  }

  private async personalizeContent(template: any, personalization: any): Promise<any> {
    // Implement content personalization logic
    const content = { ...template };
    
    // Replace placeholders with personalized data
    if (content.subject) {
      content.subject = content.subject
        .replace('{{firstName}}', personalization.personalization?.firstName || 'Friend')
        .replace('{{company}}', personalization.personalization?.company || 'your company');
    }

    if (content.body) {
      content.body = content.body
        .replace('{{firstName}}', personalization.personalization?.firstName || 'Friend')
        .replace('{{company}}', personalization.personalization?.company || 'your company');
    }

    return content;
  }

  private async sendNotification(
    lead: Lead,
    content: any,
    type: 'EMAIL' | 'SMS',
    step: CampaignStep
  ): Promise<any> {
    try {
      const recipient = notificationService.leadToRecipient(lead);
      
      const template: NotificationTemplate = {
        type,
        priority: 'NORMAL',
        campaign: step.campaign?.name || 'nurturing',
        tags: ['automation', 'campaign', step.contentType.toLowerCase()]
      };

      if (type === 'EMAIL') {
        template.email = {
          subject: content.subject || 'Message from OLGulve',
          body: content.body || content.text || '',
          attachments: content.attachments
        };
      } else if (type === 'SMS') {
        template.sms = {
          body: content.body || content.text || '',
          mediaUrls: content.mediaUrls
        };
      }

      const result = await notificationService.sendNotification(recipient, template, {
        respectUnsubscribe: true
      });

      return {
        success: result.success,
        messageId: result.results.email?.messageId || result.results.sms?.messageId,
        error: result.errors.join('; ') || undefined,
        timestamp: result.timestamp
      };

    } catch (error) {
      console.error(`Error sending ${type} notification:`, error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : `${type} sending failed` 
      };
    }
  }

  private async sendPushNotification(lead: Lead, content: any): Promise<any> {
    // Implement push notification logic
    console.log(`Sending push notification to ${lead.id}:`, content);
    return { success: true, messageId: 'push-' + Date.now() };
  }

  private async createInAppMessage(lead: Lead, content: any): Promise<any> {
    // Implement in-app message creation
    console.log(`Creating in-app message for ${lead.id}:`, content);
    return { success: true, messageId: 'inapp-' + Date.now() };
  }

  private async updateCampaignMetrics(campaignId: string, metric: string, value: number): Promise<void> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    await prisma.campaignMetrics.upsert({
      where: {
        campaignId_date: {
          campaignId,
          date: today
        }
      },
      update: {
        [metric]: { increment: value }
      },
      create: {
        campaignId,
        date: today,
        [metric]: value
      }
    });
  }
}

export const campaignAutomationService = new CampaignAutomationService();