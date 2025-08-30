import { prisma } from '../lib/prisma';
import { Lead, LeadScore, ScoringAlgorithm, LeadEngagement, EngagementType, Prisma } from '@prisma/client';

export interface LeadScoringFactors {
  demographic: {
    hasCompany: boolean;
    hasPhone: boolean;
    emailDomain: string;
    isBusinessEmail: boolean;
  };
  engagement: {
    totalEngagements: number;
    recentEngagements: number;
    engagementTypes: EngagementType[];
    lastEngagementDays: number;
  };
  behavior: {
    timeToFirstEngagement: number;
    averageSessionDuration: number;
    pagesViewed: number;
    downloadsCompleted: number;
  };
  company: {
    companySize: 'small' | 'medium' | 'large' | 'unknown';
    industry: string | null;
    annualRevenue: number | null;
  };
}

// Helper function to convert LeadScoringFactors to InputJsonValue
function factorsToJson(factors: LeadScoringFactors): Prisma.InputJsonValue {
  return {
    demographic: {
      hasCompany: factors.demographic.hasCompany,
      hasPhone: factors.demographic.hasPhone,
      emailDomain: factors.demographic.emailDomain,
      isBusinessEmail: factors.demographic.isBusinessEmail
    },
    engagement: {
      totalEngagements: factors.engagement.totalEngagements,
      recentEngagements: factors.engagement.recentEngagements,
      engagementTypes: factors.engagement.engagementTypes,
      lastEngagementDays: factors.engagement.lastEngagementDays
    },
    behavior: {
      timeToFirstEngagement: factors.behavior.timeToFirstEngagement,
      averageSessionDuration: factors.behavior.averageSessionDuration,
      pagesViewed: factors.behavior.pagesViewed,
      downloadsCompleted: factors.behavior.downloadsCompleted
    },
    company: {
      companySize: factors.company.companySize,
      industry: factors.company.industry,
      annualRevenue: factors.company.annualRevenue
    }
  } as Prisma.InputJsonValue;
}

export interface ScoringWeights {
  demographic: number;
  engagement: number;
  behavior: number;
  company: number;
  factors: {
    hasCompany: number;
    hasPhone: number;
    businessEmail: number;
    recentEngagement: number;
    engagementVariety: number;
    timeToFirstEngagement: number;
    companySize: number;
  };
}

// Helper function to convert ScoringWeights to InputJsonValue
function weightsToJson(weights: ScoringWeights): Prisma.InputJsonValue {
  return {
    demographic: weights.demographic,
    engagement: weights.engagement,
    behavior: weights.behavior,
    company: weights.company,
    factors: {
      hasCompany: weights.factors.hasCompany,
      hasPhone: weights.factors.hasPhone,
      businessEmail: weights.factors.businessEmail,
      recentEngagement: weights.factors.recentEngagement,
      engagementVariety: weights.factors.engagementVariety,
      timeToFirstEngagement: weights.factors.timeToFirstEngagement,
      companySize: weights.factors.companySize
    }
  } as Prisma.InputJsonValue;
}

// Helper function to convert JsonValue to ScoringWeights
function jsonToWeights(json: Prisma.JsonValue): ScoringWeights {
  const obj = json as any;
  return {
    demographic: obj.demographic || 0,
    engagement: obj.engagement || 0,
    behavior: obj.behavior || 0,
    company: obj.company || 0,
    factors: {
      hasCompany: obj.factors?.hasCompany || 0,
      hasPhone: obj.factors?.hasPhone || 0,
      businessEmail: obj.factors?.businessEmail || 0,
      recentEngagement: obj.factors?.recentEngagement || 0,
      engagementVariety: obj.factors?.engagementVariety || 0,
      timeToFirstEngagement: obj.factors?.timeToFirstEngagement || 0,
      companySize: obj.factors?.companySize || 0
    }
  };
}

export class LeadScoringService {
  private defaultWeights: ScoringWeights = {
    demographic: 0.25,
    engagement: 0.40,
    behavior: 0.25,
    company: 0.10,
    factors: {
      hasCompany: 10,
      hasPhone: 5,
      businessEmail: 15,
      recentEngagement: 20,
      engagementVariety: 15,
      timeToFirstEngagement: 10,
      companySize: 8
    }
  };

  /**
   * Calculate lead score using the active algorithm
   */
  async calculateLeadScore(leadId: string, algorithmId?: string): Promise<LeadScore> {
    const lead = await this.getLeadWithEngagements(leadId);
    if (!lead) {
      throw new Error(`Lead not found: ${leadId}`);
    }

    const algorithm = await this.getActiveAlgorithm(algorithmId);
    const factors = await this.extractScoringFactors(lead);
    const weights = jsonToWeights(algorithm.config);
    const score = this.computeScore(factors, weights);
    
    return await this.saveLeadScore(leadId, algorithm.id, score, factors);
  }

  /**
   * Recalculate scores for all leads using active algorithm
   */
  async recalculateAllScores(): Promise<{ processed: number; errors: number }> {
    const algorithm = await this.getActiveAlgorithm();
    const leads = await prisma.lead.findMany({
      select: { id: true }
    });

    let processed = 0;
    let errors = 0;

    for (const lead of leads) {
      try {
        await this.calculateLeadScore(lead.id, algorithm.id);
        processed++;
      } catch (error) {
        console.error(`Error scoring lead ${lead.id}:`, error);
        errors++;
      }
    }

    return { processed, errors };
  }

  /**
   * Get scoring factors for a lead
   */
  private async extractScoringFactors(
    lead: Lead & { engagements: LeadEngagement[] }
  ): Promise<LeadScoringFactors> {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Demographic factors
    const emailDomain = lead.email.split('@')[1]?.toLowerCase() || '';
    const businessDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'];
    const isBusinessEmail = !businessDomains.includes(emailDomain);

    // Engagement factors
    const recentEngagements = lead.engagements.filter(e => e.timestamp >= sevenDaysAgo);
    const engagementTypes = Array.from(new Set(lead.engagements.map(e => e.type)));
    const lastEngagement = lead.engagements[0]?.timestamp;
    const lastEngagementDays = lastEngagement 
      ? Math.floor((now.getTime() - lastEngagement.getTime()) / (1000 * 60 * 60 * 24))
      : 999;

    // Behavior factors
    const firstEngagement = lead.engagements[lead.engagements.length - 1]?.timestamp;
    const timeToFirstEngagement = firstEngagement
      ? Math.floor((firstEngagement.getTime() - lead.createdAt.getTime()) / (1000 * 60 * 60))
      : 0;

    const websiteVisits = lead.engagements.filter(e => e.type === 'WEBSITE_VISIT');
    const averageSessionDuration = websiteVisits.length > 0
      ? websiteVisits.reduce((sum, e) => sum + (e.duration || 0), 0) / websiteVisits.length
      : 0;

    const pagesViewed = websiteVisits.length;
    const downloadsCompleted = lead.engagements.filter(e => e.type === 'CONTENT_DOWNLOAD').length;

    // Company factors (simplified for now)
    const companySize = this.inferCompanySize(lead.company);

    return {
      demographic: {
        hasCompany: !!lead.company,
        hasPhone: !!lead.phone,
        emailDomain,
        isBusinessEmail
      },
      engagement: {
        totalEngagements: lead.engagements.length,
        recentEngagements: recentEngagements.length,
        engagementTypes,
        lastEngagementDays
      },
      behavior: {
        timeToFirstEngagement,
        averageSessionDuration,
        pagesViewed,
        downloadsCompleted
      },
      company: {
        companySize,
        industry: null, // Could be enhanced with external data
        annualRevenue: null
      }
    };
  }

  /**
   * Compute the actual score based on factors and weights
   */
  private computeScore(factors: LeadScoringFactors, weights: ScoringWeights): {
    score: number;
    confidence: number;
    demographicScore: number;
    engagementScore: number;
    behaviorScore: number;
    companyScore: number;
  } {
    // Demographic scoring (0-25 points)
    let demographicScore = 0;
    if (factors.demographic.hasCompany) demographicScore += weights.factors.hasCompany;
    if (factors.demographic.hasPhone) demographicScore += weights.factors.hasPhone;
    if (factors.demographic.isBusinessEmail) demographicScore += weights.factors.businessEmail;
    demographicScore = Math.min(demographicScore, 25);

    // Engagement scoring (0-40 points)
    let engagementScore = 0;
    
    // Recent engagement bonus
    if (factors.engagement.recentEngagements > 0) {
      engagementScore += Math.min(factors.engagement.recentEngagements * 2, weights.factors.recentEngagement);
    }
    
    // Engagement variety bonus
    engagementScore += Math.min(factors.engagement.engagementTypes.length * 3, weights.factors.engagementVariety);
    
    // Recency penalty
    if (factors.engagement.lastEngagementDays > 30) {
      engagementScore *= 0.5; // 50% penalty for stale leads
    } else if (factors.engagement.lastEngagementDays > 7) {
      engagementScore *= 0.8; // 20% penalty
    }
    
    engagementScore = Math.min(engagementScore, 40);

    // Behavior scoring (0-25 points)
    let behaviorScore = 0;
    
    // Quick engagement is good
    if (factors.behavior.timeToFirstEngagement < 24) {
      behaviorScore += weights.factors.timeToFirstEngagement;
    } else if (factors.behavior.timeToFirstEngagement < 72) {
      behaviorScore += weights.factors.timeToFirstEngagement * 0.5;
    }
    
    // Page views and downloads
    behaviorScore += Math.min(factors.behavior.pagesViewed * 2, 10);
    behaviorScore += Math.min(factors.behavior.downloadsCompleted * 5, 10);
    
    behaviorScore = Math.min(behaviorScore, 25);

    // Company scoring (0-10 points)
    let companyScore = 0;
    switch (factors.company.companySize) {
      case 'large':
        companyScore = weights.factors.companySize;
        break;
      case 'medium':
        companyScore = weights.factors.companySize * 0.7;
        break;
      case 'small':
        companyScore = weights.factors.companySize * 0.4;
        break;
      default:
        companyScore = 0;
    }
    companyScore = Math.min(companyScore, 10);

    const totalScore = demographicScore + engagementScore + behaviorScore + companyScore;
    
    // Calculate confidence based on data completeness
    let confidence = 0.5; // Base confidence
    if (factors.demographic.hasCompany) confidence += 0.1;
    if (factors.demographic.hasPhone) confidence += 0.1;
    if (factors.engagement.totalEngagements > 0) confidence += 0.2;
    if (factors.engagement.totalEngagements > 5) confidence += 0.1;
    confidence = Math.min(confidence, 1.0);

    return {
      score: Math.round(totalScore),
      confidence: Math.round(confidence * 100) / 100,
      demographicScore: Math.round(demographicScore * 10) / 10,
      engagementScore: Math.round(engagementScore * 10) / 10,
      behaviorScore: Math.round(behaviorScore * 10) / 10,
      companyScore: Math.round(companyScore * 10) / 10
    };
  }

  /**
   * Save calculated score to database
   */
  private async saveLeadScore(
    leadId: string,
    algorithmId: string,
    scoreData: ReturnType<typeof this.computeScore>,
    factors: LeadScoringFactors
  ): Promise<LeadScore> {
    // Delete existing score for this lead and algorithm
    await prisma.leadScore.deleteMany({
      where: { leadId, algorithmId }
    });

    return await prisma.leadScore.create({
      data: {
        leadId,
        algorithmId,
        score: scoreData.score,
        confidence: scoreData.confidence,
        demographicScore: scoreData.demographicScore,
        engagementScore: scoreData.engagementScore,
        behaviorScore: scoreData.behaviorScore,
        companyScore: scoreData.companyScore,
        calculatedAt: new Date(),
        metadata: {
          factors: factorsToJson(factors),
          calculation: scoreData
        }
      }
    });
  }

  /**
   * Get lead with engagements
   */
  private async getLeadWithEngagements(leadId: string) {
    return await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        engagements: {
          orderBy: { timestamp: 'desc' }
        }
      }
    });
  }

  /**
   * Get active scoring algorithm
   */
  private async getActiveAlgorithm(algorithmId?: string): Promise<ScoringAlgorithm> {
    if (algorithmId) {
      const algorithm = await prisma.scoringAlgorithm.findUnique({
        where: { id: algorithmId }
      });
      if (!algorithm) {
        throw new Error(`Algorithm not found: ${algorithmId}`);
      }
      return algorithm;
    }

    const algorithm = await prisma.scoringAlgorithm.findFirst({
      where: { isActive: true }
    });

    if (!algorithm) {
      // Create default algorithm if none exists
      return await this.createDefaultAlgorithm();
    }

    return algorithm;
  }

  /**
   * Create default scoring algorithm
   */
  private async createDefaultAlgorithm(): Promise<ScoringAlgorithm> {
    return await prisma.scoringAlgorithm.create({
      data: {
        name: 'Default Lead Scoring v1.0',
        version: '1.0',
        description: 'Default lead scoring algorithm focusing on demographic data, engagement patterns, and behavior signals',
        isActive: true,
        isDefault: true,
        config: weightsToJson(this.defaultWeights),
        trafficPercent: 100
      }
    });
  }

  /**
   * Infer company size from company name (simplified logic)
   */
  private inferCompanySize(company?: string | null): 'small' | 'medium' | 'large' | 'unknown' {
    if (!company) return 'unknown';
    
    const companyLower = company.toLowerCase();
    
    // Large company indicators
    const largeIndicators = ['corp', 'corporation', 'inc', 'ltd', 'group', 'holdings', 'international'];
    if (largeIndicators.some(indicator => companyLower.includes(indicator))) {
      return 'large';
    }
    
    // Medium company indicators
    const mediumIndicators = ['company', 'co', 'llc', 'aps', 'a/s'];
    if (mediumIndicators.some(indicator => companyLower.includes(indicator))) {
      return 'medium';
    }
    
    // If it's just a name, likely small
    if (companyLower.split(' ').length <= 2) {
      return 'small';
    }
    
    return 'unknown';
  }

  /**
   * Get lead scores with ranking
   */
  async getLeadScoresWithRanking(limit = 100, offset = 0) {
    const scores = await prisma.leadScore.findMany({
      include: {
        lead: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            status: true,
            source: true,
            createdAt: true
          }
        },
        algorithm: {
          select: {
            name: true,
            version: true
          }
        }
      },
      orderBy: { score: 'desc' },
      take: limit,
      skip: offset
    });

    return scores.map((score, index) => ({
      ...score,
      rank: offset + index + 1
    }));
  }

  /**
   * Get scoring analytics
   */
  async getScoringAnalytics() {
    const totalLeads = await prisma.lead.count();
    const scoredLeads = await prisma.leadScore.count();
    
    const scoreDistribution = await prisma.leadScore.groupBy({
      by: ['score'],
      _count: true,
      orderBy: { score: 'desc' }
    });

    const highScoreLeads = await prisma.leadScore.count({
      where: { score: { gte: 70 } }
    });

    const mediumScoreLeads = await prisma.leadScore.count({
      where: { score: { gte: 40, lt: 70 } }
    });

    const lowScoreLeads = await prisma.leadScore.count({
      where: { score: { lt: 40 } }
    });

    const averageScore = await prisma.leadScore.aggregate({
      _avg: { score: true },
      _max: { score: true },
      _min: { score: true }
    });

    return {
      totalLeads,
      scoredLeads,
      unscoredLeads: totalLeads - scoredLeads,
      coverage: totalLeads > 0 ? Math.round((scoredLeads / totalLeads) * 100) : 0,
      scoreDistribution: {
        high: { count: highScoreLeads, percentage: Math.round((highScoreLeads / scoredLeads) * 100) },
        medium: { count: mediumScoreLeads, percentage: Math.round((mediumScoreLeads / scoredLeads) * 100) },
        low: { count: lowScoreLeads, percentage: Math.round((lowScoreLeads / scoredLeads) * 100) }
      },
      averageScore: Math.round((averageScore._avg.score || 0) * 10) / 10,
      maxScore: averageScore._max.score || 0,
      minScore: averageScore._min.score || 0,
      detailedDistribution: scoreDistribution.map(item => ({
        score: item.score,
        count: item._count
      }))
    };
  }
}

export const leadScoringService = new LeadScoringService();