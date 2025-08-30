import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedCRMData() {
  console.log('🌱 Seeding CRM data...');

  try {
    // Create default scoring algorithm
    const defaultAlgorithm = await prisma.scoringAlgorithm.upsert({
      where: { name: 'Default Lead Scoring v1.0' },
      update: {},
      create: {
        name: 'Default Lead Scoring v1.0',
        version: '1.0',
        description: 'Default lead scoring algorithm focusing on demographic data, engagement patterns, and behavior signals',
        isActive: true,
        isDefault: true,
        config: {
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
        },
        trafficPercent: 100
      }
    });

    console.log('✅ Created default scoring algorithm');

    // Create advanced scoring algorithm for A/B testing
    const advancedAlgorithm = await prisma.scoringAlgorithm.upsert({
      where: { name: 'Advanced Lead Scoring v2.0' },
      update: {},
      create: {
        name: 'Advanced Lead Scoring v2.0',
        version: '2.0',
        description: 'Advanced algorithm with higher weight on engagement and behavior',
        isActive: false,
        isDefault: false,
        config: {
          demographic: 0.20,
          engagement: 0.50,
          behavior: 0.25,
          company: 0.05,
          factors: {
            hasCompany: 8,
            hasPhone: 4,
            businessEmail: 12,
            recentEngagement: 25,
            engagementVariety: 20,
            timeToFirstEngagement: 15,
            companySize: 5
          }
        },
        testGroup: 'A',
        trafficPercent: 0
      }
    });

    console.log('✅ Created advanced scoring algorithm');

    // Create sample campaign performance data
    const campaigns = [
      {
        campaignId: 'google-ads-flooring-2024',
        campaignName: 'Google Ads - Commercial Flooring 2024',
        impressions: 15420,
        clicks: 892,
        leads: 47,
        conversions: 12,
        revenue: 45000,
        cost: 8940,
        periodStart: new Date('2024-01-01'),
        periodEnd: new Date('2024-01-31')
      },
      {
        campaignId: 'linkedin-awareness-q1',
        campaignName: 'LinkedIn Awareness Campaign Q1',
        impressions: 8760,
        clicks: 324,
        leads: 18,
        conversions: 4,
        revenue: 18000,
        cost: 2880,
        periodStart: new Date('2024-01-01'),
        periodEnd: new Date('2024-03-31')
      },
      {
        campaignId: 'email-newsletter-monthly',
        campaignName: 'Monthly Newsletter Campaign',
        impressions: 0,
        clicks: 156,
        leads: 8,
        conversions: 2,
        revenue: 7500,
        cost: 120,
        periodStart: new Date('2024-01-01'),
        periodEnd: new Date('2024-01-31')
      }
    ];

    for (const campaign of campaigns) {
      // Calculate metrics
      const ctr = campaign.impressions > 0 ? (campaign.clicks / campaign.impressions) * 100 : 0;
      const cpl = campaign.leads > 0 ? campaign.cost / campaign.leads : 0;
      const cpc = campaign.clicks > 0 ? campaign.cost / campaign.clicks : 0;
      const roas = campaign.cost > 0 ? campaign.revenue / campaign.cost : 0;
      const conversionRate = campaign.leads > 0 ? (campaign.conversions / campaign.leads) * 100 : 0;

      await prisma.campaignPerformance.upsert({
        where: { campaignId: campaign.campaignId },
        update: {
          ...campaign,
          ctr,
          cpl,
          cpc,
          roas,
          conversionRate
        },
        create: {
          ...campaign,
          ctr,
          cpl,
          cpc,
          roas,
          conversionRate
        }
      });
    }

    console.log('✅ Created sample campaign performance data');

    // Create sample lead analytics data for the past 30 days
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);

      const baseLeads = Math.floor(Math.random() * 10) + 2; // 2-12 leads per day
      const qualified = Math.floor(baseLeads * 0.6); // 60% qualification rate
      const converted = Math.floor(qualified * 0.15); // 15% conversion rate
      const lost = Math.floor(baseLeads * 0.1); // 10% lost rate

      const sourceBreakdown = [
        { source: 'google', leads: Math.floor(baseLeads * 0.4), conversions: Math.floor(converted * 0.5), conversionRate: 12.5, revenue: converted * 1250 },
        { source: 'linkedin', leads: Math.floor(baseLeads * 0.3), conversions: Math.floor(converted * 0.3), conversionRate: 10, revenue: converted * 750 },
        { source: 'direct', leads: Math.floor(baseLeads * 0.2), conversions: Math.floor(converted * 0.2), conversionRate: 15, revenue: converted * 500 },
        { source: 'referral', leads: Math.floor(baseLeads * 0.1), conversions: 0, conversionRate: 0, revenue: 0 }
      ];

      await prisma.leadAnalytics.upsert({
        where: {
          date_period: {
            date,
            period: 'daily'
          }
        },
        update: {},
        create: {
          date,
          period: 'daily',
          newLeads: baseLeads,
          qualifiedLeads: qualified,
          convertedLeads: converted,
          lostLeads: lost,
          averageScore: 45 + Math.random() * 20, // 45-65 average score
          highScoreLeads: Math.floor(baseLeads * 0.2),
          mediumScoreLeads: Math.floor(baseLeads * 0.6),
          lowScoreLeads: Math.floor(baseLeads * 0.2),
          totalRevenue: converted * 3750, // Average deal size $3,750
          averageDealSize: 3750,
          conversionRate: qualified > 0 ? (converted / qualified) * 100 : 0,
          averageConversionTime: 14 + Math.floor(Math.random() * 14), // 14-28 days
          sourceBreakdown
        }
      });
    }

    console.log('✅ Created sample analytics data for past 30 days');

    // Summary
    const totalAlgorithms = await prisma.scoringAlgorithm.count();
    const totalCampaigns = await prisma.campaignPerformance.count();
    const totalAnalytics = await prisma.leadAnalytics.count();

    console.log('\n📊 CRM Seed Data Summary:');
    console.log(`   Scoring Algorithms: ${totalAlgorithms}`);
    console.log(`   Campaign Performance Records: ${totalCampaigns}`);
    console.log(`   Analytics Records: ${totalAnalytics}`);

    console.log('\n🎉 CRM data seeding completed successfully!\n');

  } catch (error) {
    console.error('❌ Error seeding CRM data:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the seed function
if (require.main === module) {
  seedCRMData()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

export default seedCRMData;