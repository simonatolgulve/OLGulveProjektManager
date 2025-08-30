import * as express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { handleApiError } from '../lib/api-response';
import { requireAuth } from '../middleware/auth';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Apply authentication to all routes
router.use(requireAuth);

// Validation schemas
const createReviewItemSchema = z.object({
  type: z.enum(['DOCUMENT', 'ROOM_DETECTION', 'MEASUREMENT', 'MATERIAL_CLASSIFICATION', 'OBJECT_DETECTION']),
  title: z.string().min(1),
  description: z.string().min(1),
  confidence: z.number().min(0).max(100),
  aiSuggestion: z.string().min(1),
  source: z.string().min(1),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  metadata: z.record(z.string(), z.any()).optional(),
  documentId: z.string().cuid().optional(),
  projectId: z.string().cuid().optional(),
  roomId: z.string().cuid().optional(),
  assignedToId: z.string().cuid().optional()
});

const updateReviewItemSchema = z.object({
  status: z.enum(['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_CLARIFICATION']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  assignedToId: z.string().cuid().optional(),
  reviewedById: z.string().cuid().optional()
});

/**
 * Get review items with filtering
 * GET /api/review-items
 */
router.get('/review-items', async (req, res) => {
  try {
    const {
      status,
      priority,
      type,
      assignedToId,
      projectId,
      documentId,
      page = '1',
      limit = '20'
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build where clause
    const where: any = {};
    
    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (type) where.type = type;
    if (assignedToId) where.assignedToId = assignedToId;
    if (projectId) where.projectId = projectId;
    if (documentId) where.documentId = documentId;

    // Get items with relations
    const [items, total] = await Promise.all([
      prisma.reviewItem.findMany({
        where,
        include: {
          document: {
            select: {
              id: true,
              filename: true,
              originalName: true,
              status: true
            }
          },
          project: {
            select: {
              id: true,
              name: true,
              status: true
            }
          },
          room: {
            select: {
              id: true,
              name: true,
              roomType: true,
              area: true
            }
          },
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          reviewedBy: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: [
          { priority: 'desc' },
          { createdAt: 'desc' }
        ],
        skip,
        take: limitNum
      }),
      prisma.reviewItem.count({ where })
    ]);

    res.json({
      items,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    console.error('Get review items error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get single review item
 * GET /api/review-items/:id
 */
router.get('/review-items/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const item = await prisma.reviewItem.findUnique({
      where: { id },
      include: {
        document: {
          include: {
            rooms: true
          }
        },
        project: {
          select: {
            id: true,
            name: true,
            status: true
          }
        },
        room: {
          select: {
            id: true,
            name: true,
            roomType: true,
            area: true,
            metadata: true
          }
        },
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        reviewedBy: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    if (!item) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Review item not found',
        status: 404
      });
    }

    res.json(item);

  } catch (error) {
    console.error('Get review item error:', error);
    handleApiError(error, res);
  }
});

/**
 * Create review item
 * POST /api/review-items
 */
router.post('/review-items', async (req, res) => {
  try {
    const validation = createReviewItemSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid review item data',
        details: validation.error.issues,
        status: 400
      });
    }

    const data = validation.data;

    // Validate references exist
    if (data.documentId) {
      const document = await prisma.document.findUnique({
        where: { id: data.documentId }
      });
      if (!document) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Document not found',
          status: 400
        });
      }
    }

    if (data.projectId) {
      const project = await prisma.project.findUnique({
        where: { id: data.projectId }
      });
      if (!project) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Project not found',
          status: 400
        });
      }
    }

    if (data.roomId) {
      const room = await prisma.room.findUnique({
        where: { id: data.roomId }
      });
      if (!room) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Room not found',
          status: 400
        });
      }
    }

    const item = await prisma.reviewItem.create({
      data: {
        type: data.type,
        title: data.title,
        description: data.description,
        confidence: data.confidence,
        aiSuggestion: data.aiSuggestion,
        source: data.source,
        priority: data.priority,
        metadata: data.metadata,
        documentId: data.documentId,
        projectId: data.projectId,
        roomId: data.roomId,
        assignedToId: data.assignedToId
      },
      include: {
        document: {
          select: {
            id: true,
            filename: true,
            originalName: true,
            status: true
          }
        },
        project: {
          select: {
            id: true,
            name: true,
            status: true
          }
        },
        room: {
          select: {
            id: true,
            name: true,
            roomType: true,
            area: true
          }
        },
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    res.status(201).json(item);

  } catch (error) {
    console.error('Create review item error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update review item
 * PUT /api/review-items/:id
 */
router.put('/review-items/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const validation = updateReviewItemSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid update data',
        details: validation.error.issues,
        status: 400
      });
    }

    const data = validation.data;

    // Prepare update data with reviewedAt timestamp if needed
    const updateData: any = {
      ...(data.status && { status: data.status }),
      ...(data.priority && { priority: data.priority }),
      ...(data.metadata && { metadata: data.metadata }),
      ...(data.assignedToId && { assignedToId: data.assignedToId }),
      ...(data.reviewedById && { reviewedById: data.reviewedById })
    };

    // Add reviewedAt timestamp if status is being changed to reviewed/approved/rejected
    if (data.status && ['APPROVED', 'REJECTED'].includes(data.status)) {
      updateData.reviewedAt = new Date();
    }

    const item = await prisma.reviewItem.update({
      where: { id },
      data: updateData,
      include: {
        document: {
          select: {
            id: true,
            filename: true,
            originalName: true,
            status: true
          }
        },
        project: {
          select: {
            id: true,
            name: true,
            status: true
          }
        },
        room: {
          select: {
            id: true,
            name: true,
            roomType: true,
            area: true
          }
        },
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        reviewedBy: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    res.json(item);

  } catch (error) {
    console.error('Update review item error:', error);
    handleApiError(error, res);
  }
});

/**
 * Delete review item
 * DELETE /api/review-items/:id
 */
router.delete('/review-items/:id', async (req, res) => {
  try {
    const { id } = req.params;

    await prisma.reviewItem.delete({
      where: { id }
    });

    res.status(204).send();

  } catch (error) {
    console.error('Delete review item error:', error);
    handleApiError(error, res);
  }
});

/**
 * Bulk update review items
 * PUT /api/review-items/bulk
 */
router.put('/review-items/bulk', async (req, res) => {
  try {
    const { itemIds, updates } = req.body;

    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'itemIds must be a non-empty array',
        status: 400
      });
    }

    const validation = updateReviewItemSchema.safeParse(updates);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid update data',
        details: validation.error.issues,
        status: 400
      });
    }

    const data = validation.data;

    // Prepare update data with reviewedAt timestamp if needed
    const updateData: any = {
      ...(data.status && { status: data.status }),
      ...(data.priority && { priority: data.priority }),
      ...(data.metadata && { metadata: data.metadata }),
      ...(data.assignedToId && { assignedToId: data.assignedToId }),
      ...(data.reviewedById && { reviewedById: data.reviewedById })
    };

    // Add reviewedAt timestamp if status is being changed
    if (data.status && ['APPROVED', 'REJECTED'].includes(data.status)) {
      updateData.reviewedAt = new Date();
    }

    const result = await prisma.reviewItem.updateMany({
      where: {
        id: {
          in: itemIds
        }
      },
      data: updateData
    });

    res.json({
      updated: result.count,
      message: `${result.count} items updated successfully`
    });

  } catch (error) {
    console.error('Bulk update review items error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get review items statistics
 * GET /api/review-items/stats
 */
router.get('/review-items/stats', async (req, res) => {
  try {
    const { assignedToId, projectId } = req.query;

    const where: any = {};
    if (assignedToId) where.assignedToId = assignedToId;
    if (projectId) where.projectId = projectId;

    const [
      totalCount,
      pendingCount,
      inReviewCount,
      approvedCount,
      rejectedCount,
      byPriority,
      byType
    ] = await Promise.all([
      prisma.reviewItem.count({ where }),
      prisma.reviewItem.count({ where: { ...where, status: 'PENDING' } }),
      prisma.reviewItem.count({ where: { ...where, status: 'IN_REVIEW' } }),
      prisma.reviewItem.count({ where: { ...where, status: 'APPROVED' } }),
      prisma.reviewItem.count({ where: { ...where, status: 'REJECTED' } }),
      
      // Group by priority
      prisma.reviewItem.groupBy({
        by: ['priority'],
        where: { ...where, status: { in: ['PENDING', 'IN_REVIEW'] } },
        _count: {
          id: true
        }
      }),
      
      // Group by type
      prisma.reviewItem.groupBy({
        by: ['type'],
        where: { ...where, status: { in: ['PENDING', 'IN_REVIEW'] } },
        _count: {
          id: true
        }
      })
    ]);

    const stats = {
      total: totalCount,
      pending: pendingCount,
      inReview: inReviewCount,
      approved: approvedCount,
      rejected: rejectedCount,
      byPriority: byPriority.reduce((acc, item) => {
        acc[item.priority.toLowerCase()] = item._count.id;
        return acc;
      }, {} as Record<string, number>),
      byType: byType.reduce((acc, item) => {
        acc[item.type.toLowerCase()] = item._count.id;
        return acc;
      }, {} as Record<string, number>)
    };

    res.json(stats);

  } catch (error) {
    console.error('Get review items stats error:', error);
    handleApiError(error, res);
  }
});

/**
 * Create sample review items for testing
 * POST /api/review-items/sample
 */
router.post('/review-items/sample', async (req, res) => {
  try {
    // Create some sample review items to test the inbox functionality
    const sampleItems = [
      {
        type: 'ROOM_DETECTION',
        title: 'Usikker rumidentifikation i gulvplan',
        description: 'AI detekterede rum med lav tillid - kræver manuel verifikation af rumtype og grænser',
        confidence: 65,
        aiSuggestion: 'Foreslået: Ændre "Andet rum" til "Soveværelse" baseret på størrelse (12m²) og placering ved vindue',
        source: 'AI Vision Analysis - Gulvplan_Villa_2024.pdf',
        priority: 'HIGH',
        metadata: {
          suggestedRoomName: 'Soveværelse 1',
          suggestedRoomType: 'BEDROOM',
          suggestedArea: 12.3,
          originalDetection: 'OTHER',
          confidence_factors: {
            size_match: 0.8,
            position_match: 0.7,
            shape_match: 0.5
          }
        }
      },
      {
        type: 'MEASUREMENT',
        title: 'Unøjagtige målinger detekteret',
        description: 'AI detekterede potentielle målingsfejl der kræver verifikation - mulig skalafejl i dokument',
        confidence: 45,
        aiSuggestion: 'Foreslået: Korriger areal fra 120m² til 96m² baseret på gennemsnitlige rumstørrelser',
        source: 'AI Measurement Analysis - Erhvervslokal_plan.pdf',
        priority: 'HIGH',
        metadata: {
          originalArea: 120,
          suggestedArea: 96,
          scaleFactor: 0.8,
          measurement_confidence: 0.45,
          discrepancy_type: 'scale_error'
        }
      },
      {
        type: 'MATERIAL_CLASSIFICATION',
        title: 'Usikker materialeidentifikation',
        description: 'Gulvmateriale kunne ikke klassificeres med tilstrækkelig sikkerhed baseret på tekstur og farve',
        confidence: 58,
        aiSuggestion: 'Foreslået: Klassificer som "Laminat parket" baseret på tekstur mønstre og neutral farvetone',
        source: 'AI Material Recognition - Lejlighed_plan.pdf',
        priority: 'MEDIUM',
        metadata: {
          suggestedMaterial: 'Laminat parket',
          alternativeMaterials: ['Engineered wood', 'Vinyl planks', 'Luxury vinyl tile'],
          confidence_breakdown: {
            texture_match: 0.6,
            color_match: 0.55,
            pattern_match: 0.58
          }
        }
      },
      {
        type: 'OBJECT_DETECTION',
        title: 'Uidentificerede objekter i rum',
        description: 'Flere objekter i rummet kunne ikke klassificeres - kan påvirke gulvlægning',
        confidence: 42,
        aiSuggestion: 'Foreslået: Identificer som "Bygningsinstallationer" - kræver speciel hensyntagen ved gulvlægning',
        source: 'AI Object Detection - Renovering_kælder.pdf',
        priority: 'MEDIUM',
        metadata: {
          detected_objects: [
            { type: 'unknown', confidence: 0.3, location: 'corner_nw' },
            { type: 'possible_pipe', confidence: 0.5, location: 'wall_east' },
            { type: 'electrical_box', confidence: 0.8, location: 'wall_south' }
          ],
          room_impact: 'flooring_constraints'
        }
      },
      {
        type: 'DOCUMENT',
        title: 'Dårlig dokumentkvalitet',
        description: 'Lav opløsning eller dårlig scanning kvalitet påvirker AI analyse præcision',
        confidence: 38,
        aiSuggestion: 'Foreslået: Anmod om højere opløsning scan eller bedre belysning for genanalyse',
        source: 'Document Quality Assessment - blurry_floorplan.pdf',
        priority: 'LOW',
        metadata: {
          quality_issues: {
            resolution: 'low',
            contrast: 'poor',
            noise_level: 'high',
            text_clarity: 'illegible'
          },
          recommended_dpi: 300,
          current_estimated_dpi: 150
        }
      }
    ];

    const createdItems = [];
    for (const itemData of sampleItems) {
      const item = await prisma.reviewItem.create({
        data: {
          type: itemData.type as any,
          title: itemData.title,
          description: itemData.description,
          confidence: itemData.confidence,
          aiSuggestion: itemData.aiSuggestion,
          source: itemData.source,
          priority: itemData.priority as any,
          metadata: itemData.metadata
        },
        include: {
          document: {
            select: {
              id: true,
              filename: true,
              originalName: true,
              status: true
            }
          },
          project: {
            select: {
              id: true,
              name: true,
              status: true
            }
          },
          room: {
            select: {
              id: true,
              name: true,
              roomType: true,
              area: true
            }
          }
        }
      });
      createdItems.push(item);
    }

    res.status(201).json({
      message: `Created ${createdItems.length} sample review items`,
      items: createdItems
    });

  } catch (error) {
    console.error('Create sample review items error:', error);
    handleApiError(error, res);
  }
});

export default router;