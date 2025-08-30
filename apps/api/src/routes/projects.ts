import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { handleApiError } from '../lib/api-response';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { cachingStrategies, cacheKeyBuilders } from '../middleware/cache-middleware-enhanced';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required'),
  description: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  projectType: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  userId: z.string().cuid('Invalid user ID format').optional()
});

const updateProjectSchema = createProjectSchema.partial().omit({ userId: true });

/**
 * Create a new project
 * POST /api/projects
 */
router.post('/projects', requireAuth, async (req, res) => {
  try {
    const validation = createProjectSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues[0].message,
        status: 400
      });
    }

    const projectData = validation.data;
    const authReq = req as AuthenticatedRequest;
    const userId = projectData.userId || authReq.user?.id;

    if (!userId) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'User ID is required',
        status: 400
      });
    }

    const project = await prisma.project.create({
      data: {
        name: projectData.name,
        description: projectData.description,
        address: projectData.address,
        city: projectData.city,
        postalCode: projectData.postalCode,
        projectType: projectData.projectType,
        startDate: projectData.startDate ? new Date(projectData.startDate) : null,
        endDate: projectData.endDate ? new Date(projectData.endDate) : null,
        userId: userId
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        _count: {
          select: {
            documents: true,
            rooms: true
          }
        }
      }
    });

    res.status(201).json(project);

  } catch (error) {
    console.error('Create project error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get all projects with optional filtering
 * GET /api/projects
 * Cached for 1 minute as list changes frequently
 */
router.get('/projects', 
  requireAuth, 
  cachingStrategies.shortCache(['projects', 'list']),
  async (req, res) => {
  try {
    const { 
      status, 
      userId, 
      page = '1', 
      limit = '10',
      search 
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build where clause
    const where: any = {};
    
    if (status && typeof status === 'string') {
      where.status = status;
    }
    
    if (userId && typeof userId === 'string') {
      where.userId = userId;
    }
    
    if (search && typeof search === 'string') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { address: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [projects, total] = await Promise.all([
      prisma.project.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: {
          createdAt: 'desc'
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          _count: {
            select: {
              documents: true,
              rooms: true
            }
          }
        }
      }),
      prisma.project.count({ where })
    ]);

    const hasMore = skip + limitNum < total;

    res.json({
      items: projects,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        hasMore,
        totalPages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    console.error('Get projects error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get project by ID
 * GET /api/projects/:id
 * Cached for 5 minutes per project
 */
router.get('/projects/:id', 
  requireAuth,
  cachingStrategies.mediumCache(['projects']),
  async (req, res) => {
  try {
    const { id } = req.params;

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        documents: {
          select: {
            id: true,
            filename: true,
            originalName: true,
            mimeType: true,
            fileSize: true,
            status: true,
            createdAt: true
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        rooms: {
          select: {
            id: true,
            name: true,
            roomType: true,
            area: true,
            createdAt: true
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        salesCase: {
          select: {
            id: true,
            caseNumber: true,
            title: true,
            stage: true,
            probability: true
          }
        },
        _count: {
          select: {
            documents: true,
            rooms: true,
            estimates: true
          }
        }
      }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    res.json(project);

  } catch (error) {
    console.error('Get project error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update project
 * PUT /api/projects/:id
 */
router.put('/projects/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const validation = updateProjectSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues[0].message,
        status: 400
      });
    }

    const updateData = validation.data;

    // Check if project exists
    const existingProject = await prisma.project.findUnique({
      where: { id }
    });

    if (!existingProject) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    const project = await prisma.project.update({
      where: { id },
      data: {
        ...updateData,
        startDate: updateData.startDate ? new Date(updateData.startDate) : undefined,
        endDate: updateData.endDate ? new Date(updateData.endDate) : undefined
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        _count: {
          select: {
            documents: true,
            rooms: true
          }
        }
      }
    });

    res.json(project);

  } catch (error) {
    console.error('Update project error:', error);
    handleApiError(error, res);
  }
});

/**
 * Delete project
 * DELETE /api/projects/:id
 */
router.delete('/projects/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Check if project exists
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            documents: true,
            rooms: true,
            estimates: true
          }
        }
      }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    // Check if project has dependent data
    const hasData = project._count.documents > 0 || 
                   project._count.rooms > 0 || 
                   project._count.estimates > 0;

    if (hasData) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'Cannot delete project with existing documents, rooms, or estimates',
        status: 409,
        details: {
          documents: project._count.documents,
          rooms: project._count.rooms,
          estimates: project._count.estimates
        }
      });
    }

    await prisma.project.delete({
      where: { id }
    });

    res.json({
      message: 'Project deleted successfully',
      id
    });

  } catch (error) {
    console.error('Delete project error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get project summary for workspace
 * GET /api/projects/:id/summary
 */
router.get('/projects/:id/summary', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Verify project exists and get basic info
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        salesCase: {
          select: {
            id: true,
            stage: true,
            probability: true
          }
        }
      }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    // Get comprehensive statistics
    const [documentStats, roomStats, totalArea, estimateStats] = await Promise.all([
      // Document statistics with processing status
      prisma.document.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: {
          status: true
        }
      }),
      // Room statistics by type
      prisma.room.groupBy({
        by: ['roomType'],
        where: { projectId: id },
        _count: {
          roomType: true
        },
        _sum: {
          area: true
        }
      }),
      // Total area calculation
      prisma.room.aggregate({
        where: { projectId: id },
        _sum: {
          area: true
        },
        _count: true
      }),
      // Estimate statistics
      prisma.estimate.findFirst({
        where: { projectId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          status: true,
          totalAmount: true,
          createdAt: true
        }
      })
    ]);

    // Process document statistics
    const docStats = documentStats.reduce((acc, stat) => {
      acc[stat.status.toLowerCase()] = stat._count.status;
      return acc;
    }, {} as Record<string, number>);

    // Calculate processing status and confidence
    const totalDocs = Object.values(docStats).reduce((sum, count) => sum + count, 0);
    const completedDocs = docStats.completed || 0;
    const processingDocs = (docStats.processing || 0) + (docStats.pending || 0);
    const failedDocs = docStats.failed || 0;
    
    // Calculate AI processing confidence (basic heuristic)
    let aiConfidence = 0;
    let processingStatus = 'pending';
    
    if (totalDocs === 0) {
      processingStatus = 'no_documents';
      aiConfidence = 0;
    } else if (failedDocs > 0) {
      processingStatus = 'failed';
      aiConfidence = 0;
    } else if (processingDocs > 0) {
      processingStatus = 'processing';
      aiConfidence = Math.round((completedDocs / totalDocs) * 50); // Processing phase confidence
    } else if (completedDocs === totalDocs) {
      processingStatus = 'completed';
      // Base confidence on room detection quality
      const roomCount = totalArea._count || 0;
      if (roomCount > 0) {
        aiConfidence = Math.min(85 + Math.round(roomCount * 2), 95);
      } else {
        aiConfidence = 60; // Completed but no rooms detected
      }
    }

    const summary = {
      project: {
        id: project.id,
        name: project.name,
        status: project.status,
        createdAt: project.createdAt,
        lastUpdated: project.updatedAt
      },
      stats: {
        floorPlanCount: totalDocs,
        totalArea: totalArea._sum.area || 0,
        roomCount: totalArea._count || 0,
        roomsByType: roomStats.map(stat => ({
          type: stat.roomType,
          count: stat._count.roomType,
          totalArea: stat._sum.area || 0
        }))
      },
      processing: {
        status: processingStatus,
        confidence: aiConfidence,
        documentsCompleted: completedDocs,
        documentsProcessing: processingDocs,
        documentsFailed: failedDocs,
        totalDocuments: totalDocs
      },
      salesCase: project.salesCase ? {
        stage: project.salesCase.stage,
        probability: project.salesCase.probability
      } : null,
      latestEstimate: estimateStats ? {
        status: estimateStats.status,
        amount: estimateStats.totalAmount,
        createdAt: estimateStats.createdAt
      } : null
    };

    res.json(summary);

  } catch (error) {
    console.error('Get project summary error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get project statistics
 * GET /api/projects/:id/stats
 */
router.get('/projects/:id/stats', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    // Get statistics
    const [documentStats, roomStats, totalArea] = await Promise.all([
      // Document statistics
      prisma.document.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: {
          status: true
        }
      }),
      // Room statistics
      prisma.room.groupBy({
        by: ['roomType'],
        where: { projectId: id },
        _count: {
          roomType: true
        },
        _sum: {
          area: true
        }
      }),
      // Total area
      prisma.room.aggregate({
        where: { projectId: id },
        _sum: {
          area: true
        }
      })
    ]);

    const stats = {
      documents: documentStats.reduce((acc, stat) => {
        acc[stat.status.toLowerCase()] = stat._count.status;
        return acc;
      }, {} as Record<string, number>),
      rooms: {
        byType: roomStats.map(stat => ({
          type: stat.roomType,
          count: stat._count.roomType,
          totalArea: stat._sum.area || 0
        })),
        totalCount: roomStats.reduce((sum, stat) => sum + stat._count.roomType, 0),
        totalArea: totalArea._sum.area || 0
      },
      project: {
        status: project.status,
        createdAt: project.createdAt,
        daysSinceCreation: Math.floor(
          (new Date().getTime() - project.createdAt.getTime()) / (1000 * 60 * 60 * 24)
        )
      }
    };

    res.json(stats);

  } catch (error) {
    console.error('Get project stats error:', error);
    handleApiError(error, res);
  }
});

/**
 * Convert a lead to a project
 * POST /api/projects/from-lead/:leadId
 */
router.post('/projects/from-lead/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user?.id;

    if (!userId) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'User authentication required',
        status: 401
      });
    }

    // Get the lead
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
    });

    if (!lead) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Lead not found',
        status: 404
      });
    }

    // Check if project already exists with this lead reference in description
    const existingProject = await prisma.project.findFirst({
      where: { 
        description: {
          contains: `lead #${leadId}`
        }
      },
    });

    if (existingProject) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'Project already exists for this lead',
        status: 409,
        projectId: existingProject.id
      });
    }

    // Create project from lead data
    const project = await prisma.project.create({
      data: {
        name: `Projekt for ${lead.firstName} ${lead.lastName}`,
        description: lead.notes || `Projekt oprettet fra lead #${lead.id}`,
        userId: userId,
        status: 'PLANNING',
        // We don't have address fields on lead, so we'll leave them empty
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        _count: {
          select: {
            documents: true,
            rooms: true
          }
        }
      }
    });

    // Update lead status to indicate it's been converted
    await prisma.lead.update({
      where: { id: leadId },
      data: { 
        status: 'QUALIFIED',
        updatedAt: new Date(),
      },
    });

    res.status(201).json({
      message: 'Lead converted to project successfully',
      project
    });

  } catch (error) {
    console.error('Convert lead to project error:', error);
    handleApiError(error, res);
  }
});

export default router;