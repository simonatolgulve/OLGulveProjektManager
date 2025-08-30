import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../../middleware/auth';
import { validateRequest } from '../../middleware/validation';
import { z } from 'zod';
import { createSuccessResponse, createErrorResponse } from '../../lib/api-response';
import { prisma } from '../../lib/prisma';

const router = Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const createChangeFreezeSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  reason: z.string().min(1).max(500),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  exemptions: z.array(z.string()).optional(), // Feature keys that are exempt
  metadata: z.record(z.string(), z.any()).optional()
});

const updateChangeFreezeSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  reason: z.string().min(1).max(500).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  exemptions: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const updateFreezeStatusSchema = z.object({
  status: z.enum(['PLANNED', 'ACTIVE', 'ENDED', 'CANCELLED']),
  metadata: z.record(z.string(), z.any()).optional()
});

// GET /api/governance/change-freeze - List all change freezes
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { status, active, page = 1, limit = 20 } = req.query;
    
    const where: any = {};
    
    if (status && typeof status === 'string') {
      where.status = status;
    }
    
    if (active === 'true') {
      const now = new Date();
      where.AND = [
        { status: 'ACTIVE' },
        { startDate: { lte: now } },
        { endDate: { gte: now } }
      ];
    }

    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const [freezes, total] = await Promise.all([
      prisma.changeFreeze.findMany({
        where,
        include: {
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          approvedBy: {
            select: { id: true, name: true, email: true }
          },
          violations: {
            orderBy: { createdAt: 'desc' },
            take: 5
          },
          _count: {
            select: {
              violations: true,
              releases: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.changeFreeze.count({ where })
    ]);

    // Check which freezes are currently active
    const now = new Date();
    const enrichedFreezes = freezes.map(freeze => ({
      ...freeze,
      isCurrentlyActive: freeze.status === 'ACTIVE' && 
                        freeze.startDate <= now && 
                        freeze.endDate >= now
    }));

    res.json(createSuccessResponse({
      freezes: enrichedFreezes,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    }));
  } catch (error) {
    console.error('Error fetching change freezes:', error);
    res.status(500).json(createErrorResponse('Failed to fetch change freezes', 500));
  }
});

// GET /api/governance/change-freeze/active - Get currently active freezes
router.get('/active', authenticateToken, async (req, res) => {
  try {
    const now = new Date();
    
    const activeFreezes = await prisma.changeFreeze.findMany({
      where: {
        status: 'ACTIVE',
        startDate: { lte: now },
        endDate: { gte: now }
      },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        approvedBy: {
          select: { id: true, name: true, email: true }
        },
        violations: {
          orderBy: { createdAt: 'desc' },
          take: 10
        }
      },
      orderBy: { startDate: 'desc' }
    });

    res.json(createSuccessResponse({
      activeFreezes,
      count: activeFreezes.length
    }));
  } catch (error) {
    console.error('Error fetching active freezes:', error);
    res.status(500).json(createErrorResponse('Failed to fetch active freezes', 500));
  }
});

// GET /api/governance/change-freeze/:id - Get change freeze by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const freeze = await prisma.changeFreeze.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        approvedBy: {
          select: { id: true, name: true, email: true }
        },
        violations: {
          include: {
            overrideBy: {
              select: { id: true, name: true, email: true }
            }
          },
          orderBy: { createdAt: 'desc' }
        },
        releases: {
          select: { 
            id: true, 
            version: true, 
            title: true, 
            status: true, 
            targetDate: true 
          }
        }
      }
    });

    if (!freeze) {
      return res.status(404).json(createErrorResponse('Change freeze not found', 404));
    }

    // Check if currently active
    const now = new Date();
    const isCurrentlyActive = freeze.status === 'ACTIVE' && 
                             freeze.startDate <= now && 
                             freeze.endDate >= now;

    res.json(createSuccessResponse({
      ...freeze,
      isCurrentlyActive
    }));
  } catch (error) {
    console.error('Error fetching change freeze:', error);
    res.status(500).json(createErrorResponse('Failed to fetch change freeze', 500));
  }
});

// POST /api/governance/change-freeze - Create new change freeze
router.post('/', authenticateToken, validateRequest(createChangeFreezeSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const freezeData = { ...req.body };
    
    // Parse dates
    freezeData.startDate = new Date(freezeData.startDate);
    freezeData.endDate = new Date(freezeData.endDate);
    
    // Validate date range
    if (freezeData.startDate >= freezeData.endDate) {
      return res.status(400).json(createErrorResponse('End date must be after start date', 400));
    }

    // Check for overlapping freezes
    const overlappingFreezes = await prisma.changeFreeze.findMany({
      where: {
        status: { in: ['PLANNED', 'ACTIVE'] },
        OR: [
          {
            AND: [
              { startDate: { lte: freezeData.startDate } },
              { endDate: { gte: freezeData.startDate } }
            ]
          },
          {
            AND: [
              { startDate: { lte: freezeData.endDate } },
              { endDate: { gte: freezeData.endDate } }
            ]
          },
          {
            AND: [
              { startDate: { gte: freezeData.startDate } },
              { endDate: { lte: freezeData.endDate } }
            ]
          }
        ]
      }
    });

    if (overlappingFreezes.length > 0) {
      return res.status(409).json(createErrorResponse(
        'Change freeze overlaps with existing freeze periods',
        409,
        { overlappingFreezes: overlappingFreezes.map(f => ({
          id: f.id,
          title: f.title,
          startDate: f.startDate,
          endDate: f.endDate
        }))}
      ));
    }

    const freeze = await prisma.changeFreeze.create({
      data: {
        ...freezeData,
        createdById: userId
      },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.status(201).json(createSuccessResponse(freeze));
  } catch (error) {
    console.error('Error creating change freeze:', error);
    res.status(500).json(createErrorResponse('Failed to create change freeze', 500));
  }
});

// PUT /api/governance/change-freeze/:id - Update change freeze
router.put('/:id', authenticateToken, validateRequest(updateChangeFreezeSchema), async (req, res) => {
  try {
    const freeze = await prisma.changeFreeze.findUnique({
      where: { id: req.params.id }
    });

    if (!freeze) {
      return res.status(404).json(createErrorResponse('Change freeze not found', 404));
    }

    // Cannot modify active freezes except for exemptions
    if (freeze.status === 'ACTIVE') {
      const allowedFields = ['exemptions', 'metadata'];
      const updateFields = Object.keys(req.body);
      const invalidFields = updateFields.filter(field => !allowedFields.includes(field));
      
      if (invalidFields.length > 0) {
        return res.status(400).json(createErrorResponse(
          `Cannot modify ${invalidFields.join(', ')} on active freeze. Only exemptions and metadata can be updated.`,
          400
        ));
      }
    }

    const updateData = { ...req.body };
    
    // Parse dates if provided
    if (updateData.startDate) {
      updateData.startDate = new Date(updateData.startDate);
    }
    if (updateData.endDate) {
      updateData.endDate = new Date(updateData.endDate);
    }

    // Validate date range if both dates are provided
    const startDate = updateData.startDate || freeze.startDate;
    const endDate = updateData.endDate || freeze.endDate;
    
    if (startDate >= endDate) {
      return res.status(400).json(createErrorResponse('End date must be after start date', 400));
    }

    const updatedFreeze = await prisma.changeFreeze.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        approvedBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.json(createSuccessResponse(updatedFreeze));
  } catch (error) {
    console.error('Error updating change freeze:', error);
    res.status(500).json(createErrorResponse('Failed to update change freeze', 500));
  }
});

// POST /api/governance/change-freeze/:id/status - Update freeze status
router.post('/:id/status', authenticateToken, validateRequest(updateFreezeStatusSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { status, metadata } = req.body;

    const freeze = await prisma.changeFreeze.findUnique({
      where: { id: req.params.id }
    });

    if (!freeze) {
      return res.status(404).json(createErrorResponse('Change freeze not found', 404));
    }

    // Validate status transitions
    const validTransitions: Record<string, string[]> = {
      'PLANNED': ['ACTIVE', 'CANCELLED'],
      'ACTIVE': ['ENDED', 'CANCELLED'],
      'ENDED': [], // Cannot transition from ended
      'CANCELLED': [] // Cannot transition from cancelled
    };

    if (!validTransitions[freeze.status].includes(status)) {
      return res.status(400).json(createErrorResponse(
        `Invalid status transition from ${freeze.status} to ${status}`,
        400
      ));
    }

    const updateData: any = { status };
    
    if (status === 'ACTIVE' && freeze.status === 'PLANNED') {
      updateData.approvedById = userId;
    }
    
    if (metadata) {
      updateData.metadata = { ...(freeze.metadata as any || {}), ...metadata };
    }

    const updatedFreeze = await prisma.changeFreeze.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        approvedBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.json(createSuccessResponse(updatedFreeze));
  } catch (error) {
    console.error('Error updating freeze status:', error);
    res.status(500).json(createErrorResponse('Failed to update freeze status', 500));
  }
});

// GET /api/governance/change-freeze/:id/violations - Get freeze violations
router.get('/:id/violations', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const [violations, total] = await Promise.all([
      prisma.freezeViolation.findMany({
        where: { freezeId: req.params.id },
        include: {
          overrideBy: {
            select: { id: true, name: true, email: true }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.freezeViolation.count({
        where: { freezeId: req.params.id }
      })
    ]);

    res.json(createSuccessResponse({
      violations,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    }));
  } catch (error) {
    console.error('Error fetching freeze violations:', error);
    res.status(500).json(createErrorResponse('Failed to fetch freeze violations', 500));
  }
});

// POST /api/governance/change-freeze/:id/violations/:violationId/override - Override a violation
router.post('/:id/violations/:violationId/override', authenticateToken, async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { reason } = req.body;

    const violation = await prisma.freezeViolation.findFirst({
      where: {
        id: req.params.violationId,
        freezeId: req.params.id
      }
    });

    if (!violation) {
      return res.status(404).json(createErrorResponse('Violation not found', 404));
    }

    if (!violation.blocked) {
      return res.status(400).json(createErrorResponse('Violation is already overridden', 400));
    }

    const updatedViolation = await prisma.freezeViolation.update({
      where: { id: req.params.violationId },
      data: {
        blocked: false,
        overrideById: userId,
        metadata: {
          ...(violation.metadata as any || {}),
          overrideReason: reason,
          overrideTimestamp: new Date().toISOString()
        }
      },
      include: {
        overrideBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.json(createSuccessResponse(updatedViolation));
  } catch (error) {
    console.error('Error overriding violation:', error);
    res.status(500).json(createErrorResponse('Failed to override violation', 500));
  }
});

// POST /api/governance/change-freeze/check - Check if action is allowed during freeze
router.post('/check', authenticateToken, async (req, res) => {
  try {
    const { featureKey, action } = req.body;

    if (!featureKey || !action) {
      return res.status(400).json(createErrorResponse('featureKey and action are required', 400));
    }

    const now = new Date();
    const activeFreeze = await prisma.changeFreeze.findFirst({
      where: {
        status: 'ACTIVE',
        startDate: { lte: now },
        endDate: { gte: now }
      }
    });

    if (!activeFreeze) {
      return res.json(createSuccessResponse({
        allowed: true,
        message: 'No active change freeze'
      }));
    }

    const exemptions = activeFreeze.exemptions as string[] || [];
    const isExempt = exemptions.includes(featureKey);

    if (isExempt) {
      return res.json(createSuccessResponse({
        allowed: true,
        message: 'Feature is exempt from change freeze',
        freeze: {
          id: activeFreeze.id,
          title: activeFreeze.title,
          reason: activeFreeze.reason
        }
      }));
    }

    // Log the violation attempt
    await prisma.freezeViolation.create({
      data: {
        freezeId: activeFreeze.id,
        featureKey,
        action,
        blocked: true,
        metadata: {
          timestamp: new Date().toISOString(),
          userAgent: req.headers['user-agent']
        }
      }
    });

    res.json(createSuccessResponse({
      allowed: false,
      message: `Change freeze is active: ${activeFreeze.title}`,
      freeze: {
        id: activeFreeze.id,
        title: activeFreeze.title,
        reason: activeFreeze.reason,
        startDate: activeFreeze.startDate,
        endDate: activeFreeze.endDate
      }
    }));
  } catch (error) {
    console.error('Error checking freeze status:', error);
    res.status(500).json(createErrorResponse('Failed to check freeze status', 500));
  }
});

export default router;