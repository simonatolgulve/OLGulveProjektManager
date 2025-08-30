import { PrismaClient, FunnelStage } from '@prisma/client';

const prisma = new PrismaClient();

async function seedNurturingFunnel() {
  console.log('🌱 Seeding nurturing campaign and funnel analytics data...');

  try {
    // Create default funnel stage definitions
    const stageDefinitions = [
      {
        name: 'Awareness Stage',
        stage: FunnelStage.AWARENESS,
        description: 'Initial lead capture and brand awareness',
        conditions: {
          leadScore: { min: 0, max: 20 },
          engagementThreshold: 1,
          requiredActions: ['form_submission', 'page_visit']
        },
        order: 1
      },
      {
        name: 'Interest Stage',
        stage: FunnelStage.INTEREST,
        description: 'Lead shows interest in products/services',
        conditions: {
          leadScore: { min: 21, max: 40 },
          engagementThreshold: 3,
          requiredActions: ['email_open', 'download', 'page_visit']
        },
        order: 2
      },
      {
        name: 'Consideration Stage',
        stage: FunnelStage.CONSIDERATION,
        description: 'Lead evaluating options and solutions',
        conditions: {
          leadScore: { min: 41, max: 60 },
          engagementThreshold: 5,
          requiredActions: ['meeting_booked', 'demo_request']
        },
        order: 3
      },
      {
        name: 'Intent Stage',
        stage: FunnelStage.INTENT,
        description: 'Lead shows purchase intent',
        conditions: {
          leadScore: { min: 61, max: 80 },
          engagementThreshold: 7,
          requiredActions: ['quote_request', 'proposal_request']
        },
        order: 4
      },
      {
        name: 'Evaluation Stage',
        stage: FunnelStage.EVALUATION,
        description: 'Lead actively evaluating proposal',
        conditions: {
          leadScore: { min: 81, max: 100 },
          engagementThreshold: 10,
          requiredActions: ['proposal_viewed', 'stakeholder_meeting']
        },
        order: 5
      },
      {
        name: 'Purchase Stage',
        stage: FunnelStage.PURCHASE,
        description: 'Lead becomes a customer',
        conditions: {
          leadScore: { min: 90 },
          requiredActions: ['contract_signed', 'payment_received']
        },
        order: 6
      },
      {
        name: 'Retention Stage',
        stage: FunnelStage.RETENTION,
        description: 'Customer retention and satisfaction',
        conditions: {
          customerStatus: 'active',
          timeSincePurchase: { min: 30 } // days
        },
        order: 7
      },
      {
        name: 'Advocacy Stage',
        stage: FunnelStage.ADVOCACY,
        description: 'Customer becomes an advocate',
        conditions: {
          customerSatisfaction: { min: 8 },
          referralsGiven: { min: 1 }
        },
        order: 8
      }
    ];

    for (const stageData of stageDefinitions) {
      await prisma.funnelStageDefinition.upsert({
        where: { 
          stage_order: { 
            stage: stageData.stage, 
            order: stageData.order 
          } 
        },
        update: stageData,
        create: stageData
      });
    }

    console.log('✅ Created funnel stage definitions');

    // Create sample nurturing campaigns
    const sampleCampaigns = [
      {
        name: 'New Lead Welcome Series',
        description: 'Automated welcome series for new leads',
        triggerType: 'BEHAVIOR_BASED' as const,
        targetAudience: {
          leadStatus: ['NEW'],
          scoreRange: { min: 0, max: 30 },
          sources: ['website', 'social_media']
        },
        personalization: {
          useFirstName: true,
          useCompany: true,
          useBehaviorData: true
        },
        timingRules: {
          respectTimeZone: true,
          avoidWeekends: true,
          preferredHours: [9, 10, 14, 16]
        },
        steps: [
          {
            stepNumber: 1,
            name: 'Welcome Email',
            contentType: 'EMAIL' as const,
            delay: 0,
            content: {
              subject: 'Welcome to OLGulve, {{firstName}}!',
              body: 'Thank you for your interest in our flooring services. We are excited to help you with your project.',
              ctaText: 'Learn More',
              ctaUrl: 'https://olgulve.com/services'
            },
            conditions: {
              requiresPreviousStep: false
            }
          },
          {
            stepNumber: 2,
            name: 'Educational Content',
            contentType: 'EMAIL' as const,
            delay: 24, // 1 day
            content: {
              subject: 'Top 5 Flooring Trends for 2024',
              body: 'Here are the latest trends in flooring that might interest you...',
              ctaText: 'View Gallery',
              ctaUrl: 'https://olgulve.com/gallery'
            },
            conditions: {
              requiresPreviousStep: true,
              engagementRequired: false
            }
          },
          {
            stepNumber: 3,
            name: 'Free Consultation Offer',
            contentType: 'EMAIL' as const,
            delay: 72, // 3 days
            content: {
              subject: 'Schedule Your Free Flooring Consultation',
              body: 'Ready to discuss your flooring project? Book a free consultation with our experts.',
              ctaText: 'Book Consultation',
              ctaUrl: 'https://olgulve.com/book-consultation'
            },
            conditions: {
              requiresPreviousStep: true,
              waitForEngagement: 24
            }
          }
        ]
      },
      {
        name: 'Re-engagement Campaign',
        description: 'Re-engage inactive leads',
        triggerType: 'INACTIVITY_BASED' as const,
        targetAudience: {
          leadStatus: ['NURTURING'],
          inactivityDays: 30,
          scoreRange: { min: 20 }
        },
        personalization: {
          useFirstName: true,
          useBehaviorData: true
        },
        steps: [
          {
            stepNumber: 1,
            name: 'We Miss You',
            contentType: 'EMAIL' as const,
            delay: 0,
            content: {
              subject: 'We miss you, {{firstName}}!',
              body: 'It has been a while since we last heard from you. Here is what is new at OLGulve...',
              ctaText: 'Explore New Projects',
              ctaUrl: 'https://olgulve.com/recent-projects'
            }
          },
          {
            stepNumber: 2,
            name: 'Special Offer',
            contentType: 'EMAIL' as const,
            delay: 168, // 7 days
            content: {
              subject: 'Exclusive 15% Discount Just for You',
              body: 'As a valued prospect, we would like to offer you an exclusive discount on your flooring project.',
              ctaText: 'Claim Discount',
              ctaUrl: 'https://olgulve.com/special-offer'
            }
          }
        ]
      },
      {
        name: 'High-Score Lead Fast Track',
        description: 'Fast-track campaign for high-scoring leads',
        triggerType: 'SCORE_BASED' as const,
        targetAudience: {
          scoreRange: { min: 80 },
          leadStatus: ['QUALIFIED', 'NURTURING']
        },
        steps: [
          {
            stepNumber: 1,
            name: 'Personal Outreach',
            contentType: 'EMAIL' as const,
            delay: 0,
            content: {
              subject: 'Let us discuss your flooring project, {{firstName}}',
              body: 'Based on your interest, I would love to personally discuss how we can help with your flooring needs.',
              ctaText: 'Schedule Call',
              ctaUrl: 'https://olgulve.com/schedule-call'
            }
          }
        ]
      }
    ];

    // Find an admin user to associate with campaigns
    const adminUser = await prisma.user.findFirst({
      where: { role: 'ADMIN' }
    });

    if (!adminUser) {
      console.log('⚠️  No admin user found, skipping campaign creation');
      return;
    }

    for (const campaignData of sampleCampaigns) {
      const { steps, ...campaignInfo } = campaignData;
      
      const campaign = await prisma.nurturingCampaign.create({
        data: {
          ...campaignInfo,
          createdById: adminUser.id,
          targetAudience: campaignInfo.targetAudience,
          personalization: campaignInfo.personalization || {},
          timingRules: campaignInfo.timingRules || {}
        }
      });

      // Create campaign steps
      for (const stepData of steps) {
        await prisma.campaignStep.create({
          data: {
            ...stepData,
            campaignId: campaign.id,
            content: stepData.content,
            conditions: stepData.conditions || {}
          }
        });
      }

      console.log(`✅ Created campaign: ${campaign.name}`);
    }

    // Create sample lead lifecycle rules
    const lifecycleRules = [
      {
        name: 'Auto-advance to Interest',
        description: 'Automatically advance leads to Interest stage when they engage',
        fromStage: FunnelStage.AWARENESS,
        toStage: FunnelStage.INTEREST,
        conditions: {
          engagementThreshold: 3,
          scoreIncrease: 10,
          timeInStage: { max: 2880 } // max 2 days in minutes
        },
        actions: {
          updateStage: true,
          sendNotification: true,
          triggerCampaign: 'interest_nurturing'
        },
        priority: 1
      },
      {
        name: 'Auto-advance to Consideration',
        description: 'Move to Consideration when lead books meeting or requests demo',
        fromStage: FunnelStage.INTEREST,
        toStage: FunnelStage.CONSIDERATION,
        conditions: {
          requiredEvents: ['MEETING_BOOKED', 'QUOTE_REQUEST'],
          scoreThreshold: 40
        },
        actions: {
          updateStage: true,
          assignToSales: true,
          sendAlert: true
        },
        priority: 2
      },
      {
        name: 'Sales Handoff',
        description: 'Hand off high-scoring leads to sales team',
        fromStage: FunnelStage.CONSIDERATION,
        toStage: FunnelStage.INTENT,
        conditions: {
          scoreThreshold: 80,
          engagementLevel: 'high',
          timeInStage: { min: 1440 } // minimum 1 day
        },
        actions: {
          updateLeadStatus: 'QUALIFIED',
          assignToSalesRep: true,
          pauseNurturingCampaigns: true,
          createTask: {
            type: 'follow_up_call',
            priority: 'high',
            dueDate: 'next_business_day'
          }
        },
        priority: 10
      }
    ];

    for (const ruleData of lifecycleRules) {
      await prisma.leadLifecycleRule.create({
        data: {
          ...ruleData,
          conditions: ruleData.conditions,
          actions: ruleData.actions
        }
      });
    }

    console.log('✅ Created lead lifecycle rules');

    // Create sample cohort definitions
    const cohortDefinitions = [
      {
        name: 'Q1 2024 Leads',
        description: 'Leads acquired in Q1 2024',
        criteria: {
          dateRange: {
            start: '2024-01-01T00:00:00.000Z',
            end: '2024-03-31T23:59:59.999Z'
          },
          leadSources: ['website', 'google_ads', 'facebook_ads'],
          customFilters: {
            excludeTestLeads: true,
            minEngagements: 1
          }
        },
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-03-31')
      },
      {
        name: 'High-Value Prospects',
        description: 'Leads with high potential project values',
        criteria: {
          leadScore: { min: 60 },
          engagementLevel: 'high',
          estimatedProjectValue: { min: 50000 },
          customFilters: {
            hasCompany: true,
            businessEmail: true
          }
        },
        startDate: new Date('2024-01-01')
      },
      {
        name: 'Referral Leads',
        description: 'Leads generated from referrals',
        criteria: {
          leadSources: ['referral'],
          customFilters: {
            referralSource: { isNotNull: true },
            followUpCompleted: true
          }
        },
        startDate: new Date('2024-01-01')
      }
    ];

    for (const cohortData of cohortDefinitions) {
      await prisma.cohortDefinition.create({
        data: {
          ...cohortData,
          criteria: cohortData.criteria
        }
      });
    }

    console.log('✅ Created cohort definitions');

    console.log('🎉 Nurturing campaign and funnel analytics seeding completed!');

  } catch (error) {
    console.error('❌ Error seeding nurturing funnel data:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the seed if called directly
if (require.main === module) {
  seedNurturingFunnel()
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

export { seedNurturingFunnel };