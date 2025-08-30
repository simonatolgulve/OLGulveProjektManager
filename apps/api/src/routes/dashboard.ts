import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { LeadStatus, ProjectStatus, DocumentStatus, SalesCaseStage } from '@prisma/client';
import { cachingStrategies } from '../middleware/cache-middleware-enhanced';

const router = Router();

// GET /api/dashboard/stats - Get dashboard statistics
// Cached for 5 minutes as this is frequently accessed but doesn't need real-time updates
router.get('/dashboard/stats', 
  cachingStrategies.mediumCache(['dashboard', 'stats']),
  asyncHandler(async (req: Request, res: Response) => {
  // Get current date for calculations
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  // Execute all queries in parallel for better performance
  const [
    activeProjectsCount,
    newLeadsCount,
    pendingQuotesCount,
    lowConfidenceItemsCount,
    completedThisMonthCount,
    totalRevenue
  ] = await Promise.all([
    // Active projects (PLANNING or IN_PROGRESS)
    prisma.project.count({
      where: {
        status: {
          in: [ProjectStatus.PLANNING, ProjectStatus.IN_PROGRESS]
        }
      }
    }),

    // New leads (NEW status)
    prisma.lead.count({
      where: {
        status: LeadStatus.NEW
      }
    }),

    // Pending quotes (leads with PROPOSAL status)
    prisma.lead.count({
      where: {
        status: LeadStatus.PROPOSAL
      }
    }),

    // Low confidence items (documents with FAILED status or rooms with low confidence)
    prisma.document.count({
      where: {
        OR: [
          { status: DocumentStatus.FAILED },
          {
            rooms: {
              some: {
                metadata: {
                  path: ['confidence'],
                  lt: 0.7
                }
              }
            }
          }
        ]
      }
    }),

    // Projects completed this month
    prisma.project.count({
      where: {
        status: ProjectStatus.COMPLETED,
        updatedAt: {
          gte: startOfMonth,
          lte: endOfMonth
        }
      }
    }),

    // Total revenue from closed won sales cases this month
    prisma.salesCase.aggregate({
      _sum: {
        actualRevenue: true
      },
      where: {
        stage: SalesCaseStage.CLOSED_WON,
        wonDate: {
          gte: startOfMonth,
          lte: endOfMonth
        }
      }
    })
  ]);

  const statistics = {
    activeProjects: activeProjectsCount,
    newLeads: newLeadsCount,
    pendingQuotes: pendingQuotesCount,
    lowConfidenceItems: lowConfidenceItemsCount,
    completedThisMonth: completedThisMonthCount,
    totalRevenue: Number(totalRevenue._sum.actualRevenue || 0)
  };

  res.status(200).json(statistics);
}));

// GET /api/dashboard/activities - Get recent activities
// Cached for 1 minute as activities change frequently
router.get('/dashboard/activities', 
  cachingStrategies.shortCache(['dashboard', 'activities']),
  asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);

  // Get recent activities from different sources
  const [recentLeads, recentProjects, recentDocuments, recentQuotes] = await Promise.all([
    // Recent leads
    prisma.lead.findMany({
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdBy: {
          select: { name: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: limit
    }),

    // Recent project updates
    prisma.project.findMany({
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: { name: true }
        }
      },
      orderBy: { updatedAt: 'desc' },
      take: limit
    }),

    // Recent document uploads
    prisma.document.findMany({
      select: {
        id: true,
        originalName: true,
        status: true,
        createdAt: true,
        project: {
          select: { name: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: limit
    }),

    // Recent quotes (estimates)
    prisma.estimate.findMany({
      select: {
        id: true,
        estimateNumber: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        updatedAt: true,
        project: {
          select: { 
            name: true,
            user: {
              select: { name: true }
            }
          }
        }
      },
      orderBy: { updatedAt: 'desc' },
      take: limit
    })
  ]);

  // Transform and combine activities
  const activities = [
    ...recentLeads.map(lead => ({
      id: `lead-${lead.id}`,
      type: 'lead' as const,
      action: `Ny lead oprettet: ${lead.firstName} ${lead.lastName}${lead.company ? ` (${lead.company})` : ''}`,
      user: lead.createdBy?.name || 'System',
      time: lead.createdAt,
      icon: '👤',
      status: lead.status
    })),

    ...recentDocuments.map(doc => ({
      id: `document-${doc.id}`,
      type: 'document' as const,
      action: `Plantegning uploadet: ${doc.originalName}${doc.project ? ` til ${doc.project.name}` : ''}`,
      user: 'AI System',
      time: doc.createdAt,
      icon: '📄',
      status: doc.status
    })),

    ...recentQuotes.map(quote => ({
      id: `quote-${quote.id}`,
      type: 'quote' as const,
      action: `Tilbud ${quote.estimateNumber} ${quote.status === 'SENT' ? 'sendt' : 'oprettet'}`,
      user: quote.project.user?.name || 'System',
      time: quote.updatedAt,
      icon: '📧',
      status: quote.status
    })),

    ...recentProjects.map(project => ({
      id: `project-${project.id}`,
      type: 'project' as const,
      action: `Projekt "${project.name}" ${project.status === 'COMPLETED' ? 'afsluttet' : 'opdateret'}`,
      user: project.user?.name || 'System',
      time: project.updatedAt,
      icon: project.status === 'COMPLETED' ? '✅' : '🏗️',
      status: project.status
    }))
  ]
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, limit)
    .map(activity => ({
      ...activity,
      time: formatRelativeTime(activity.time)
    }));

  res.status(200).json({ activities });
}));

// GET /api/dashboard/revenue - Get revenue metrics
// Cached for 5 minutes for performance
router.get('/dashboard/revenue', 
  cachingStrategies.mediumCache(['dashboard', 'revenue']),
  asyncHandler(async (req: Request, res: Response) => {
  const now = new Date();
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);

  // Get revenue data
  const [currentMonthRevenue, lastMonthRevenue, projectedRevenue] = await Promise.all([
    // Current month actual revenue
    prisma.salesCase.aggregate({
      _sum: { actualRevenue: true },
      where: {
        stage: SalesCaseStage.CLOSED_WON,
        wonDate: { gte: currentMonth }
      }
    }),

    // Last month revenue for comparison
    prisma.salesCase.aggregate({
      _sum: { actualRevenue: true },
      where: {
        stage: SalesCaseStage.CLOSED_WON,
        wonDate: {
          gte: lastMonth,
          lte: lastMonthEnd
        }
      }
    }),

    // Projected revenue from active sales cases
    prisma.salesCase.aggregate({
      _sum: { expectedRevenue: true },
      where: {
        stage: {
          in: [SalesCaseStage.PROPOSAL, SalesCaseStage.NEGOTIATION]
        }
      }
    })
  ]);

  const currentRevenue = Number(currentMonthRevenue._sum.actualRevenue || 0);
  const previousRevenue = Number(lastMonthRevenue._sum.actualRevenue || 0);
  const projected = Number(projectedRevenue._sum.expectedRevenue || 0);

  // Calculate growth percentage
  const growthPercentage = previousRevenue > 0 
    ? ((currentRevenue - previousRevenue) / previousRevenue) * 100 
    : 0;

  const revenueMetrics = {
    currentMonth: currentRevenue,
    lastMonth: previousRevenue,
    growthPercentage: Math.round(growthPercentage * 100) / 100,
    projectedRevenue: projected,
    currency: 'DKK'
  };

  res.status(200).json(revenueMetrics);
}));

// Helper function to format relative time in Danish
function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - new Date(date).getTime()) / 1000);

  if (diffInSeconds < 60) {
    return 'Lige nu';
  } else if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60);
    return `${minutes} minut${minutes === 1 ? '' : 'ter'} siden`;
  } else if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600);
    return `${hours} time${hours === 1 ? '' : 'r'} siden`;
  } else if (diffInSeconds < 604800) {
    const days = Math.floor(diffInSeconds / 86400);
    return `${days} dag${days === 1 ? '' : 'e'} siden`;
  } else {
    return new Date(date).toLocaleDateString('da-DK');
  }
}

// POST /api/dashboard/generate-samples - Generate sample data for demo purposes
router.post('/dashboard/generate-samples', 
  asyncHandler(async (req: Request, res: Response) => {
  try {
    // Clear existing sample data first (optional - could be configurable)
    // For now, we'll just add new data without clearing
    
    // Create sample leads
    const sampleLeads = await Promise.all([
      prisma.lead.create({
        data: {
          firstName: 'Lars',
          lastName: 'Nielsen',
          email: 'lars.nielsen@email.dk',
          phone: '+45 20 12 34 56',
          company: 'Nielsen Entreprenør',
          status: LeadStatus.NEW,
          source: 'Website',
          notes: 'Interesseret i gulvlægning til nyt kontor på 200 m²',
          createdAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000), // Random within last week
        }
      }),
      prisma.lead.create({
        data: {
          firstName: 'Maria',
          lastName: 'Hansen',
          email: 'maria@hansen-design.dk',
          phone: '+45 30 98 76 54',
          company: 'Hansen Design Studio',
          status: LeadStatus.QUALIFIED,
          source: 'Referral',
          notes: 'Har brug for gulvlægning til showroom, budget ca. 150.000 DKK',
          createdAt: new Date(Date.now() - Math.random() * 5 * 24 * 60 * 60 * 1000),
        }
      }),
      prisma.lead.create({
        data: {
          firstName: 'Jens',
          lastName: 'Andersen',
          email: 'j.andersen@hotmail.com',
          phone: '+45 40 11 22 33',
          status: LeadStatus.PROPOSAL,
          source: 'Google Ads',
          notes: 'Privat kunde - skal have lagt gulv i stue og køkken',
          createdAt: new Date(Date.now() - Math.random() * 3 * 24 * 60 * 60 * 1000),
        }
      })
    ]);

    // Create sample projects
    const sampleProjects = await Promise.all([
      prisma.project.create({
        data: {
          name: 'Kontor Gulvlægning - Nielsen Entreprenør',
          description: 'Komplet gulvlægning af kontorområde på 200 m² med laminat',
          status: ProjectStatus.PLANNING,
          startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // Start next week
          estimatedEndDate: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000), // End in 3 weeks
          budget: 85000,
          leadId: sampleLeads[0].id,
        }
      }),
      prisma.project.create({
        data: {
          name: 'Showroom Renovation - Hansen Design',
          description: 'Luksus vinyl gulv til design studio showroom',
          status: ProjectStatus.IN_PROGRESS,
          startDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), // Started 3 days ago
          estimatedEndDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
          budget: 145000,
          leadId: sampleLeads[1].id,
        }
      }),
      prisma.project.create({
        data: {
          name: 'Privat Bolig - Andersen Familie',
          description: 'Gulvlægning i stue og køkken med parket',
          status: ProjectStatus.COMPLETED,
          startDate: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
          estimatedEndDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          endDate: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), // Completed yesterday
          budget: 65000,
          actualCost: 62000,
          leadId: sampleLeads[2].id,
        }
      })
    ]);

    // Create sample sales cases with revenue
    const sampleSalesCases = await Promise.all([
      prisma.salesCase.create({
        data: {
          title: 'Q1 Kontor Projekt',
          stage: SalesCaseStage.PROPOSAL,
          expectedRevenue: 85000,
          probability: 75,
          expectedCloseDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          projectId: sampleProjects[0].id,
          leadId: sampleLeads[0].id,
        }
      }),
      prisma.salesCase.create({
        data: {
          title: 'Design Studio Renovation',
          stage: SalesCaseStage.NEGOTIATION,
          expectedRevenue: 145000,
          probability: 85,
          expectedCloseDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          projectId: sampleProjects[1].id,
          leadId: sampleLeads[1].id,
        }
      }),
      prisma.salesCase.create({
        data: {
          title: 'Andersen Familie Bolig',
          stage: SalesCaseStage.CLOSED_WON,
          expectedRevenue: 65000,
          actualRevenue: 62000,
          probability: 100,
          wonDate: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
          projectId: sampleProjects[2].id,
          leadId: sampleLeads[2].id,
        }
      })
    ]);

    // Create sample documents
    const sampleDocuments = await Promise.all([
      prisma.document.create({
        data: {
          originalName: 'kontor_plantegning_nielsen.pdf',
          fileName: 'sample-floor-plan-1.pdf',
          mimeType: 'application/pdf',
          fileSize: 2048000,
          status: DocumentStatus.PROCESSED,
          confidence: 0.92,
          projectId: sampleProjects[0].id,
        }
      }),
      prisma.document.create({
        data: {
          originalName: 'showroom_layout_hansen.jpg',
          fileName: 'sample-floor-plan-2.jpg',
          mimeType: 'image/jpeg',
          fileSize: 1536000,
          status: DocumentStatus.PROCESSED,
          confidence: 0.88,
          projectId: sampleProjects[1].id,
        }
      }),
      prisma.document.create({
        data: {
          originalName: 'stue_koekken_plantegning.png',
          fileName: 'sample-floor-plan-3.png',
          mimeType: 'image/png',
          fileSize: 892000,
          status: DocumentStatus.PROCESSED,
          confidence: 0.95,
          projectId: sampleProjects[2].id,
        }
      }),
      // Add one low-confidence document for inbox testing
      prisma.document.create({
        data: {
          originalName: 'uklart_skitse_draft.pdf',
          fileName: 'sample-low-confidence.pdf',
          mimeType: 'application/pdf',
          fileSize: 512000,
          status: DocumentStatus.PROCESSED,
          confidence: 0.45, // Low confidence for inbox
        }
      })
    ]);

    // Create some sample estimates/quotes
    const sampleEstimates = await Promise.all([
      prisma.estimate.create({
        data: {
          estimateNumber: 'EST-2024-001',
          status: 'DRAFT',
          totalAmount: 85000,
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          projectId: sampleProjects[0].id,
        }
      }),
      prisma.estimate.create({
        data: {
          estimateNumber: 'EST-2024-002',
          status: 'SENT',
          totalAmount: 145000,
          validUntil: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
          projectId: sampleProjects[1].id,
        }
      })
    ]);

    const createdData = {
      leads: sampleLeads.length,
      projects: sampleProjects.length,
      salesCases: sampleSalesCases.length,
      documents: sampleDocuments.length,
      estimates: sampleEstimates.length,
      message: 'Sample data generated successfully'
    };

    res.status(201).json(createdData);
  } catch (error) {
    console.error('Error generating sample data:', error);
    res.status(500).json({ 
      message: 'Failed to generate sample data', 
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}));

export default router;