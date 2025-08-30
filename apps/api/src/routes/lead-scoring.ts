import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { leadScoringService } from '../services/lead-scoring';
import { z } from 'zod';

const router = Router();

// Validation schemas
const calculateScoreSchema = z.object({
  leadId: z.string().cuid(),
  algorithmId: z.string().cuid().optional()
});

const bulkScoreSchema = z.object({
  leadIds: z.array(z.string().cuid()).max(100),
  algorithmId: z.string().cuid().optional()
});

const createAlgorithmSchema = z.object({
  name: z.string().min(1).max(255),
  version: z.string().min(1).max(50),
  description: z.string().optional(),
  config: z.object({
    demographic: z.number().min(0).max(1),
    engagement: z.number().min(0).max(1),
    behavior: z.number().min(0).max(1),
    company: z.number().min(0).max(1),
    factors: z.object({
      hasCompany: z.number().min(0),
      hasPhone: z.number().min(0),
      businessEmail: z.number().min(0),
      recentEngagement: z.number().min(0),
      engagementVariety: z.number().min(0),
      timeToFirstEngagement: z.number().min(0),
      companySize: z.number().min(0)
    })
  }),
  testGroup: z.string().optional(),
  trafficPercent: z.number().min(0).max(100).default(0)
});

const updateAlgorithmSchema = createAlgorithmSchema.partial();

// GET /api/lead-scoring/scores - Get lead scores with ranking
router.get('/scores', asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = parseInt(req.query.offset as string) || 0;
  const minScore = req.query.minScore ? parseFloat(req.query.minScore as string) : undefined;
  const maxScore = req.query.maxScore ? parseFloat(req.query.maxScore as string) : undefined;

  try {
    const whereClause: any = {};
    if (minScore !== undefined || maxScore !== undefined) {
      whereClause.score = {};
      if (minScore !== undefined) whereClause.score.gte = minScore;
      if (maxScore !== undefined) whereClause.score.lte = maxScore;
    }

    const [scores, total] = await Promise.all([
      prisma.leadScore.findMany({
        where: whereClause,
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
              createdAt: true,
              assignedTo: {
                select: {
                  id: true,
                  name: true,
                  email: true
                }
              }
            }
          },
          algorithm: {
            select: {
              id: true,
              name: true,
              version: true
            }
          }
        },
        orderBy: { score: 'desc' },
        skip: offset,
        take: limit
      }),
      prisma.leadScore.count({ where: whereClause })
    ]);

    const rankedScores = scores.map((score, index) => ({
      ...score,
      rank: offset + index + 1,
      lead: {
        ...score.lead,
        name: `${score.lead.firstName} ${score.lead.lastName}`
      }
    }));

    sendSuccess(res, 'Lead scores retrieved successfully', {
      scores: rankedScores,
      pagination: {
        total,
        offset,
        limit,
        hasMore: offset + limit < total
      }
    });
  } catch (error) {
    console.error('Error retrieving lead scores:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve lead scores', 500);
  }
}));

// POST /api/lead-scoring/calculate - Calculate score for a specific lead
router.post('/calculate', asyncHandler(async (req: Request, res: Response) => {
  const validation = calculateScoreSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { leadId, algorithmId } = validation.data;

  try {
    const score = await leadScoringService.calculateLeadScore(leadId, algorithmId);
    
    sendSuccess(res, 'Lead score calculated successfully', {
      score: {
        ...score,
        metadata: typeof score.metadata === 'string' ? JSON.parse(score.metadata) : score.metadata
      }
    });
  } catch (error) {
    console.error('Error calculating lead score:', error);
    
    if (error instanceof Error && error.message.includes('not found')) {
      sendError(res, 'Not Found', error.message, 404);
    } else {
      sendError(res, 'Internal Server Error', 'Failed to calculate lead score', 500);
    }
  }
}));

// POST /api/lead-scoring/bulk-calculate - Calculate scores for multiple leads
router.post('/bulk-calculate', asyncHandler(async (req: Request, res: Response) => {
  const validation = bulkScoreSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { leadIds, algorithmId } = validation.data;

  try {
    const results = {
      processed: 0,
      errors: 0,
      scores: [] as any[],
      errorDetails: [] as any[]
    };

    for (const leadId of leadIds) {
      try {
        const score = await leadScoringService.calculateLeadScore(leadId, algorithmId);
        results.scores.push(score);
        results.processed++;
      } catch (error) {
        console.error(`Error scoring lead ${leadId}:`, error);
        results.errors++;
        results.errorDetails.push({
          leadId,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    sendSuccess(res, 'Bulk scoring completed', results);
  } catch (error) {
    console.error('Error in bulk scoring:', error);
    sendError(res, 'Internal Server Error', 'Failed to perform bulk scoring', 500);
  }
}));

// POST /api/lead-scoring/recalculate-all - Recalculate all lead scores
router.post('/recalculate-all', asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = await leadScoringService.recalculateAllScores();
    
    sendSuccess(res, 'All lead scores recalculated', {
      processed: result.processed,
      errors: result.errors,
      successRate: result.processed > 0 ? 
        Math.round((result.processed / (result.processed + result.errors)) * 100) : 0
    });
  } catch (error) {
    console.error('Error recalculating all scores:', error);
    sendError(res, 'Internal Server Error', 'Failed to recalculate all scores', 500);
  }
}));

// GET /api/lead-scoring/analytics - Get scoring analytics
router.get('/analytics', asyncHandler(async (req: Request, res: Response) => {
  try {
    const analytics = await leadScoringService.getScoringAnalytics();
    
    sendSuccess(res, 'Scoring analytics retrieved successfully', analytics);
  } catch (error) {
    console.error('Error retrieving scoring analytics:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve scoring analytics', 500);
  }
}));

// GET /api/lead-scoring/algorithms - Get all scoring algorithms
router.get('/algorithms', asyncHandler(async (req: Request, res: Response) => {
  try {
    const algorithms = await prisma.scoringAlgorithm.findMany({
      orderBy: [
        { isDefault: 'desc' },
        { isActive: 'desc' },
        { createdAt: 'desc' }
      ]
    });

    sendSuccess(res, 'Scoring algorithms retrieved successfully', {
      algorithms: algorithms.map(algo => ({
        ...algo,
        config: typeof algo.config === 'string' ? JSON.parse(algo.config) : algo.config
      }))
    });
  } catch (error) {
    console.error('Error retrieving scoring algorithms:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve scoring algorithms', 500);
  }
}));

// POST /api/lead-scoring/algorithms - Create new scoring algorithm
router.post('/algorithms', asyncHandler(async (req: Request, res: Response) => {
  const validation = createAlgorithmSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    // If this is marked as default, unset other defaults
    if (req.body.isDefault) {
      await prisma.scoringAlgorithm.updateMany({
        where: { isDefault: true },
        data: { isDefault: false }
      });
    }

    const algorithm = await prisma.scoringAlgorithm.create({
      data: {
        ...data,
        isDefault: req.body.isDefault || false,
        isActive: req.body.isActive || false
      }
    });

    sendSuccess(res, 'Scoring algorithm created successfully', {
      algorithm: {
        ...algorithm,
        config: typeof algorithm.config === 'string' ? JSON.parse(algorithm.config) : algorithm.config
      }
    });
  } catch (error) {
    console.error('Error creating scoring algorithm:', error);
    sendError(res, 'Internal Server Error', 'Failed to create scoring algorithm', 500);
  }
}));

// PUT /api/lead-scoring/algorithms/:id - Update scoring algorithm
router.put('/algorithms/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const validation = updateAlgorithmSchema.safeParse(req.body);
  
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    // Check if algorithm exists
    const existingAlgorithm = await prisma.scoringAlgorithm.findUnique({
      where: { id }
    });

    if (!existingAlgorithm) {
      return sendError(res, 'Not Found', 'Scoring algorithm not found', 404);
    }

    // If setting as default, unset other defaults
    if (req.body.isDefault) {
      await prisma.scoringAlgorithm.updateMany({
        where: { 
          isDefault: true,
          id: { not: id }
        },
        data: { isDefault: false }
      });
    }

    const algorithm = await prisma.scoringAlgorithm.update({
      where: { id },
      data: {
        ...data,
        ...(req.body.isDefault !== undefined && { isDefault: req.body.isDefault }),
        ...(req.body.isActive !== undefined && { isActive: req.body.isActive })
      }
    });

    sendSuccess(res, 'Scoring algorithm updated successfully', {
      algorithm: {
        ...algorithm,
        config: typeof algorithm.config === 'string' ? JSON.parse(algorithm.config) : algorithm.config
      }
    });
  } catch (error) {
    console.error('Error updating scoring algorithm:', error);
    sendError(res, 'Internal Server Error', 'Failed to update scoring algorithm', 500);
  }
}));

// DELETE /api/lead-scoring/algorithms/:id - Delete scoring algorithm
router.delete('/algorithms/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    // Check if algorithm exists and if it has associated scores
    const algorithm = await prisma.scoringAlgorithm.findUnique({
      where: { id },
      include: {
        _count: {
          select: { scores: true }
        }
      }
    });

    if (!algorithm) {
      return sendError(res, 'Not Found', 'Scoring algorithm not found', 404);
    }

    // Prevent deletion of algorithm with scores
    if (algorithm._count.scores > 0) {
      return sendError(res, 'Conflict', 
        'Cannot delete scoring algorithm that has associated lead scores. ' +
        'Please recalculate scores with a different algorithm first.', 409);
    }

    // Prevent deletion of default or active algorithm
    if (algorithm.isDefault || algorithm.isActive) {
      return sendError(res, 'Conflict',
        'Cannot delete default or active scoring algorithm. ' +
        'Please set another algorithm as default/active first.', 409);
    }

    await prisma.scoringAlgorithm.delete({
      where: { id }
    });

    sendSuccess(res, 'Scoring algorithm deleted successfully', {
      deletedAlgorithm: {
        id: algorithm.id,
        name: algorithm.name,
        version: algorithm.version
      }
    });
  } catch (error) {
    console.error('Error deleting scoring algorithm:', error);
    sendError(res, 'Internal Server Error', 'Failed to delete scoring algorithm', 500);
  }
}));

// POST /api/lead-scoring/algorithms/:id/activate - Activate scoring algorithm
router.post('/algorithms/:id/activate', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const algorithm = await prisma.scoringAlgorithm.findUnique({
      where: { id }
    });

    if (!algorithm) {
      return sendError(res, 'Not Found', 'Scoring algorithm not found', 404);
    }

    // Deactivate all other algorithms
    await prisma.scoringAlgorithm.updateMany({
      where: { isActive: true },
      data: { isActive: false }
    });

    // Activate this algorithm
    const activatedAlgorithm = await prisma.scoringAlgorithm.update({
      where: { id },
      data: { isActive: true }
    });

    sendSuccess(res, 'Scoring algorithm activated successfully', {
      algorithm: {
        ...activatedAlgorithm,
        config: typeof activatedAlgorithm.config === 'string' 
          ? JSON.parse(activatedAlgorithm.config) 
          : activatedAlgorithm.config
      }
    });
  } catch (error) {
    console.error('Error activating scoring algorithm:', error);
    sendError(res, 'Internal Server Error', 'Failed to activate scoring algorithm', 500);
  }
}));

// GET /api/lead-scoring/leads/:id/score - Get specific lead's current score
router.get('/leads/:id/score', asyncHandler(async (req: Request, res: Response) => {
  const { id: leadId } = req.params;

  try {
    // Get the most recent score for the lead
    const score = await prisma.leadScore.findFirst({
      where: { leadId },
      include: {
        lead: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            status: true,
            source: true
          }
        },
        algorithm: {
          select: {
            id: true,
            name: true,
            version: true
          }
        }
      },
      orderBy: { calculatedAt: 'desc' }
    });

    if (!score) {
      return sendError(res, 'Not Found', 'No score found for this lead', 404);
    }

    sendSuccess(res, 'Lead score retrieved successfully', {
      score: {
        ...score,
        metadata: typeof score.metadata === 'string' ? JSON.parse(score.metadata) : score.metadata,
        lead: {
          ...score.lead,
          name: `${score.lead.firstName} ${score.lead.lastName}`
        }
      }
    });
  } catch (error) {
    console.error('Error retrieving lead score:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve lead score', 500);
  }
}));

export default router;