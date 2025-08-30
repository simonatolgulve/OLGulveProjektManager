import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/test-globals';
import { prisma } from '../lib/prisma';
import { leadScoringService } from '../services/lead-scoring';
import { leadAttributionService } from '../services/lead-attribution';
import { leadEngagementService } from '../services/lead-engagement';
import { leadAnalyticsService } from '../services/lead-analytics';
import { LeadStatus, EngagementType } from '@prisma/client';

describe('CRM Integration Tests', () => {
  let testLeadId: string;
  let testAlgorithmId: string;

  beforeAll(async () => {
    // Clean up any existing test data
    await prisma.leadScore.deleteMany({
      where: { lead: { email: { contains: 'test-crm' } } }
    });
    await prisma.leadEngagement.deleteMany({
      where: { lead: { email: { contains: 'test-crm' } } }
    });
    await prisma.leadAttribution.deleteMany({
      where: { lead: { email: { contains: 'test-crm' } } }
    });
    await prisma.lead.deleteMany({
      where: { email: { contains: 'test-crm' } }
    });
    await prisma.scoringAlgorithm.deleteMany({
      where: { name: { contains: 'Test Algorithm' } }
    });
  });

  afterAll(async () => {
    // Clean up test data
    if (testLeadId) {
      await prisma.leadScore.deleteMany({ where: { leadId: testLeadId } });
      await prisma.leadEngagement.deleteMany({ where: { leadId: testLeadId } });
      await prisma.leadAttribution.deleteMany({ where: { leadId: testLeadId } });
      await prisma.lead.delete({ where: { id: testLeadId } });
    }
    if (testAlgorithmId) {
      await prisma.scoringAlgorithm.delete({ where: { id: testAlgorithmId } });
    }
  });

  describe('Lead Scoring Service', () => {
    it('should create a default scoring algorithm if none exists', async () => {
      const algorithms = await prisma.scoringAlgorithm.findMany();
      if (algorithms.length === 0) {
        // This will create the default algorithm
        const score = await leadScoringService.calculateLeadScore('non-existent-lead').catch(() => null);
        expect(score).toBeNull(); // Lead doesn't exist, but algorithm should be created
        
        const defaultAlgorithm = await prisma.scoringAlgorithm.findFirst({
          where: { isDefault: true }
        });
        expect(defaultAlgorithm).toBeTruthy();
        testAlgorithmId = defaultAlgorithm!.id;
      }
    });

    it('should calculate lead score correctly', async () => {
      // Create test lead
      const lead = await prisma.lead.create({
        data: {
          firstName: 'John',
          lastName: 'Doe',
          email: 'john.doe.test-crm@example.com',
          phone: '+1234567890',
          company: 'Test Company Inc',
          source: 'google',
          status: LeadStatus.NEW,
          utmSource: 'google',
          utmMedium: 'cpc',
          utmCampaign: 'test-campaign'
        }
      });
      testLeadId = lead.id;

      // Add some engagements
      await leadEngagementService.trackEngagement({
        leadId: lead.id,
        type: EngagementType.EMAIL_OPEN,
        channel: 'email',
        action: 'opened',
        source: 'email',
        medium: 'email'
      });

      await leadEngagementService.trackEngagement({
        leadId: lead.id,
        type: EngagementType.WEBSITE_VISIT,
        channel: 'website',
        action: 'visited',
        duration: 120,
        source: 'google',
        medium: 'organic'
      });

      // Calculate score
      const score = await leadScoringService.calculateLeadScore(lead.id);
      
      expect(score).toBeTruthy();
      expect(score.score).toBeGreaterThan(0);
      expect(score.confidence).toBeGreaterThan(0);
      expect(score.demographicScore).toBeGreaterThan(0); // Has company and phone
      expect(score.engagementScore).toBeGreaterThan(0); // Has engagements
    });

    it('should get scoring analytics', async () => {
      const analytics = await leadScoringService.getScoringAnalytics();
      
      expect(analytics).toBeTruthy();
      expect(analytics.totalLeads).toBeGreaterThanOrEqual(1);
      expect(analytics.scoredLeads).toBeGreaterThanOrEqual(1);
      expect(analytics.scoreDistribution).toBeTruthy();
      expect(analytics.averageScore).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Lead Attribution Service', () => {
    it('should track attribution touchpoints', async () => {
      const touchpoint = await leadAttributionService.trackTouchpoint(testLeadId, {
        channel: 'paid_search',
        source: 'google',
        medium: 'cpc',
        campaign: 'test-campaign',
        content: 'ad-group-1',
        term: 'flooring services',
        touchedAt: new Date(),
        metadata: {
          adId: 'test-ad-123',
          keyword: 'flooring services'
        }
      });

      expect(touchpoint).toBeTruthy();
      expect(touchpoint.leadId).toBe(testLeadId);
      expect(touchpoint.channel).toBe('paid_search');
      expect(touchpoint.touchpointOrder).toBe(1);
      expect(touchpoint.isFirstTouch).toBe(true);
    });

    it('should mark lead as converted and calculate attribution weights', async () => {
      // Add a second touchpoint
      await leadAttributionService.trackTouchpoint(testLeadId, {
        channel: 'email',
        source: 'newsletter',
        medium: 'email',
        campaign: 'monthly-newsletter',
        touchedAt: new Date(Date.now() + 86400000) // Next day
      });

      // Mark as converted
      await leadAttributionService.markLeadConverted(testLeadId, 5000, 'linear');

      // Check attribution weights
      const attributions = await prisma.leadAttribution.findMany({
        where: { leadId: testLeadId },
        orderBy: { touchedAt: 'asc' }
      });

      expect(attributions).toHaveLength(2);
      expect(attributions[0].attributionWeight).toBe(0.5); // Linear attribution
      expect(attributions[1].attributionWeight).toBe(0.5);
      expect(attributions[1].isLastTouch).toBe(true);
      expect(attributions[0].revenueAttribution?.toString()).toBe('2500.00');
      expect(attributions[1].revenueAttribution?.toString()).toBe('2500.00');
    });

    it('should generate attribution report', async () => {
      const report = await leadAttributionService.getLeadAttributionReport(testLeadId);

      expect(report).toBeTruthy();
      expect(report.leadId).toBe(testLeadId);
      expect(report.touchpoints.total).toBe(2);
      expect(report.conversionPath).toHaveLength(2);
      expect(report.breakdown.channels).toBeTruthy();
    });

    it('should get attribution analytics', async () => {
      const analytics = await leadAttributionService.getAttributionAnalytics();

      expect(analytics).toBeTruthy();
      expect(analytics.summary.totalTouchpoints).toBeGreaterThanOrEqual(2);
      expect(analytics.channelPerformance).toBeInstanceOf(Array);
      expect(analytics.sourcePerformance).toBeInstanceOf(Array);
    });
  });

  describe('Lead Engagement Service', () => {
    it('should track engagement events', async () => {
      const engagement = await leadEngagementService.trackEngagement({
        leadId: testLeadId,
        type: EngagementType.CONTENT_DOWNLOAD,
        channel: 'website',
        action: 'downloaded',
        value: 10,
        source: 'organic',
        medium: 'search',
        metadata: {
          contentType: 'whitepaper',
          contentId: 'wp-123'
        }
      });

      expect(engagement).toBeTruthy();
      expect(engagement.leadId).toBe(testLeadId);
      expect(engagement.type).toBe(EngagementType.CONTENT_DOWNLOAD);
      expect(engagement.value).toBe(10);
    });

    it('should get engagement summary for lead', async () => {
      const summary = await leadEngagementService.getLeadEngagementSummary(testLeadId);

      expect(summary).toBeTruthy();
      expect(summary.totalEngagements).toBeGreaterThanOrEqual(3); // From previous tests
      expect(summary.uniqueChannels).toBeGreaterThanOrEqual(2);
      expect(summary.uniqueTypes).toBeGreaterThanOrEqual(3);
      expect(summary.firstEngagement).toBeTruthy();
      expect(summary.lastEngagement).toBeTruthy();
    });

    it('should track email engagement', async () => {
      const engagement = await leadEngagementService.trackEmailEngagement({
        leadId: testLeadId,
        emailId: 'email-123',
        type: 'EMAIL_CLICK',
        campaign: 'monthly-newsletter',
        content: 'cta-button',
        linkUrl: 'https://example.com/services'
      });

      expect(engagement).toBeTruthy();
      expect(engagement.type).toBe(EngagementType.EMAIL_CLICK);
      expect(engagement.metadata).toMatchObject({
        emailId: 'email-123',
        linkUrl: 'https://example.com/services'
      });
    });

    it('should get engagement analytics', async () => {
      const analytics = await leadEngagementService.getEngagementAnalytics();

      expect(analytics).toBeTruthy();
      expect(analytics.summary.totalEngagements).toBeGreaterThanOrEqual(4);
      expect(analytics.breakdown.byType).toBeInstanceOf(Array);
      expect(analytics.breakdown.byChannel).toBeInstanceOf(Array);
      expect(analytics.trends).toBeInstanceOf(Array);
    });
  });

  describe('Lead Analytics Service', () => {
    it('should generate daily analytics', async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      await leadAnalyticsService.generateDailyAnalytics(today);

      const analytics = await prisma.leadAnalytics.findUnique({
        where: {
          date_period: {
            date: today,
            period: 'daily'
          }
        }
      });

      expect(analytics).toBeTruthy();
      expect(analytics!.newLeads).toBeGreaterThanOrEqual(1);
    });

    it('should get dashboard metrics', async () => {
      const metrics = await leadAnalyticsService.getDashboardMetrics();

      expect(metrics).toBeTruthy();
      expect(metrics.summary).toBeTruthy();
      expect(metrics.summary.totalLeads).toBeGreaterThanOrEqual(1);
      expect(metrics.funnel).toBeInstanceOf(Array);
      expect(metrics.sources).toBeInstanceOf(Array);
      expect(metrics.scoreDistribution).toBeTruthy();
    });

    it('should get funnel analysis', async () => {
      const funnel = await leadAnalyticsService.getFunnelAnalysis();

      expect(funnel).toBeInstanceOf(Array);
      expect(funnel.length).toBeGreaterThanOrEqual(6); // All status stages
      
      const newStage = funnel.find(stage => stage.stage === 'New');
      expect(newStage).toBeTruthy();
      expect(newStage!.count).toBeGreaterThanOrEqual(1);
    });

    it('should get lead lifecycle analytics', async () => {
      const lifecycle = await leadAnalyticsService.getLeadLifecycleAnalytics(testLeadId);

      expect(lifecycle).toBeTruthy();
      expect(lifecycle.lead.id).toBe(testLeadId);
      expect(lifecycle.totalEngagements).toBeGreaterThanOrEqual(4);
      expect(lifecycle.totalTouchpoints).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Integration Scenarios', () => {
    it('should handle complete lead lifecycle', async () => {
      // Create a new lead with UTM tracking
      const newLead = await prisma.lead.create({
        data: {
          firstName: 'Jane',
          lastName: 'Smith',
          email: 'jane.smith.test-crm@example.com',
          phone: '+1987654321',
          company: 'Smith Construction LLC',
          source: 'linkedin',
          status: LeadStatus.NEW,
          utmSource: 'linkedin',
          utmMedium: 'social',
          utmCampaign: 'awareness-campaign',
          utmContent: 'carousel-ad',
          utmTerm: 'commercial-flooring'
        }
      });

      // Track initial touchpoint
      await leadAttributionService.trackTouchpoint(newLead.id, {
        channel: 'social',
        source: 'linkedin',
        medium: 'social',
        campaign: 'awareness-campaign',
        content: 'carousel-ad',
        term: 'commercial-flooring',
        touchedAt: new Date()
      });

      // Add engagement activities
      await leadEngagementService.trackWebsiteEngagement({
        leadId: newLead.id,
        type: 'WEBSITE_VISIT',
        page: 'https://example.com/services',
        duration: 180,
        source: 'linkedin',
        medium: 'social'
      });

      await leadEngagementService.trackEngagement({
        leadId: newLead.id,
        type: EngagementType.FORM_SUBMIT,
        channel: 'website',
        action: 'submitted',
        source: 'linkedin',
        medium: 'social',
        metadata: { formType: 'contact' }
      });

      // Calculate lead score
      const score = await leadScoringService.calculateLeadScore(newLead.id);

      // Update lead status to qualified
      await prisma.lead.update({
        where: { id: newLead.id },
        data: { status: LeadStatus.QUALIFIED }
      });

      // Add status history
      await prisma.leadStatusHistory.create({
        data: {
          leadId: newLead.id,
          fromStatus: LeadStatus.NEW,
          toStatus: LeadStatus.QUALIFIED,
          reason: 'Form submission and high engagement'
        }
      });

      // Verify the complete lead data
      const completeLead = await prisma.lead.findUnique({
        where: { id: newLead.id },
        include: {
          scores: true,
          engagements: true,
          attributions: true,
          statusHistory: true
        }
      });

      expect(completeLead).toBeTruthy();
      expect(completeLead!.status).toBe(LeadStatus.QUALIFIED);
      expect(completeLead!.scores).toHaveLength(1);
      expect(completeLead!.engagements.length).toBeGreaterThanOrEqual(2);
      expect(completeLead!.attributions).toHaveLength(1);
      expect(completeLead!.statusHistory).toHaveLength(1);
      expect(score.score).toBeGreaterThan(0);

      // Clean up
      await prisma.leadScore.deleteMany({ where: { leadId: newLead.id } });
      await prisma.leadEngagement.deleteMany({ where: { leadId: newLead.id } });
      await prisma.leadAttribution.deleteMany({ where: { leadId: newLead.id } });
      await prisma.leadStatusHistory.deleteMany({ where: { leadId: newLead.id } });
      await prisma.lead.delete({ where: { id: newLead.id } });
    });
  });
});