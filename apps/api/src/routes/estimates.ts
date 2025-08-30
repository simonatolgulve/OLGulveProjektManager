import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest, validateQuery } from '../middleware/error-handler';
import { 
  createEstimateSchema, 
  updateEstimateSchema,
  paginationSchema,
  CreateEstimateInput,
  UpdateEstimateInput,
  PaginationInput
} from '@olgulve/shared/validation';
import { EstimateStatus } from '@prisma/client';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { applyFieldSecurity, validateFieldPermissions } from '../middleware/field-security';
import { createFieldSecurity } from '../lib/field-security-helper';
import { estimationEngine } from '../services/estimation-engine';

const router = Router();

// GET /api/estimates - Get all estimates with pagination
router.get('/estimates', 
  requireAuth,
  applyFieldSecurity('estimate'),
  validateQuery(paginationSchema), 
  asyncHandler(async (req: Request, res: Response) => {
    const { page, pageSize, search, sortBy, sortOrder } = req.query as unknown as PaginationInput;
    const user = (req as AuthenticatedRequest).user!;
    const fieldSecurity = createFieldSecurity(user.role);
  const skip = (page - 1) * pageSize;

  // Build where clause
  const where: any = {};

  if (search) {
    where.OR = [
      { estimateNumber: { contains: search, mode: 'insensitive' } },
      { notes: { contains: search, mode: 'insensitive' } },
      {
        project: {
          name: { contains: search, mode: 'insensitive' }
        }
      }
    ];
  }

  // Build order by clause
  const orderBy: any = {};
  if (sortBy) {
    orderBy[sortBy] = sortOrder;
  } else {
    orderBy.createdAt = 'desc';
  }

  // Get estimates with pagination
  const [estimates, total] = await Promise.all([
    prisma.estimate.findMany({
      where,
      skip,
      take: pageSize,
      orderBy,
      include: {
        project: {
          select: {
            id: true,
            name: true,
            address: true,
            city: true
          }
        },
        salesCase: {
          select: {
            id: true,
            caseNumber: true,
            title: true
          }
        },
        items: {
          include: {
            pricebookItem: {
              select: {
                id: true,
                name: true,
                category: true,
                unitOfMeasure: true
              }
            }
          }
        },
        _count: {
          select: {
            items: true
          }
        }
      }
    }),
    prisma.estimate.count({ where })
  ]);

  res.status(200).json({
    estimates,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  });
}));

// GET /api/estimates/project/:projectId - Get estimates for a specific project
router.get('/estimates/project/:projectId', asyncHandler(async (req: Request, res: Response) => {
  const { projectId } = req.params;

  const estimates = await prisma.estimate.findMany({
    where: { projectId },
    orderBy: { version: 'desc' },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true
        }
      },
      items: {
        include: {
          pricebookItem: {
            select: {
              id: true,
              name: true,
              category: true,
              unitOfMeasure: true
            }
          }
        }
      }
    }
  });

  res.status(200).json({ estimates });
}));

// GET /api/estimates/:id - Get specific estimate
router.get('/estimates/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const estimate = await prisma.estimate.findUnique({
    where: { id },
    include: {
      project: {
        include: {
          rooms: {
            include: {
              specifications: {
                include: {
                  pricebookItem: true
                }
              }
            }
          }
        }
      },
      salesCase: true,
      items: {
        include: {
          pricebookItem: true
        },
        orderBy: {
          createdAt: 'asc'
        }
      },
      documents: true
    }
  });

  if (!estimate) {
    sendError(res, 'Not Found', 'Estimate not found', 404);
    return;
  }

  res.status(200).json(estimate);
}));

// POST /api/estimates - Create new estimate
router.post('/estimates', validateRequest(createEstimateSchema), asyncHandler(async (req: Request, res: Response) => {
  const validatedData = req.body as CreateEstimateInput;

  // Check if project exists
  const project = await prisma.project.findUnique({
    where: { id: validatedData.projectId }
  });

  if (!project) {
    sendError(res, 'Not Found', 'Project not found', 404);
    return;
  }

  // Generate estimate number
  const lastEstimate = await prisma.estimate.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { estimateNumber: true }
  });

  let estimateNumber = 'EST-0001';
  if (lastEstimate) {
    const lastNumber = parseInt(lastEstimate.estimateNumber.split('-')[1]);
    estimateNumber = `EST-${String(lastNumber + 1).padStart(4, '0')}`;
  }

  // Calculate totals
  let subtotal = 0;
  const itemsData = validatedData.items.map(item => {
    const itemTotal = item.quantity * Number(item.unitPrice) * (1 - item.discount);
    subtotal += itemTotal;
    return {
      ...item,
      totalPrice: itemTotal
    };
  });

  const discountAmount = subtotal * validatedData.discount;
  const subtotalAfterDiscount = subtotal - discountAmount;
  const taxAmount = subtotalAfterDiscount * 0.25; // Danish VAT 25%
  const totalAmount = subtotalAfterDiscount + taxAmount;

  // Create estimate with items
  const estimate = await prisma.estimate.create({
    data: {
      estimateNumber,
      projectId: validatedData.projectId,
      salesCaseId: validatedData.salesCaseId,
      subtotal,
      taxAmount,
      totalAmount,
      discount: validatedData.discount,
      validUntil: validatedData.validUntil,
      notes: validatedData.notes,
      items: {
        create: itemsData
      }
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true
        }
      },
      items: {
        include: {
          pricebookItem: true
        }
      }
    }
  });

  res.status(201).json(estimate);
}));

// PUT /api/estimates/:id - Update estimate
router.put('/estimates/:id', validateRequest(updateEstimateSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const validatedData = req.body as UpdateEstimateInput;

  // Check if estimate exists
  const existingEstimate = await prisma.estimate.findUnique({
    where: { id }
  });

  if (!existingEstimate) {
    sendError(res, 'Not Found', 'Estimate not found', 404);
    return;
  }

  const estimate = await prisma.estimate.update({
    where: { id },
    data: {
      ...validatedData,
      updatedAt: new Date()
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true
        }
      },
      items: {
        include: {
          pricebookItem: true
        }
      }
    }
  });

  res.status(200).json(estimate);
}));

// POST /api/estimates/:id/duplicate - Create new version of estimate
router.post('/estimates/:id/duplicate', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Get original estimate with items
  const originalEstimate = await prisma.estimate.findUnique({
    where: { id },
    include: {
      items: true
    }
  });

  if (!originalEstimate) {
    sendError(res, 'Not Found', 'Estimate not found', 404);
    return;
  }

  // Get next version number for this project
  const maxVersion = await prisma.estimate.aggregate({
    where: { projectId: originalEstimate.projectId },
    _max: { version: true }
  });

  const nextVersion = (maxVersion._max.version || 0) + 1;

  // Create new estimate
  const newEstimate = await prisma.estimate.create({
    data: {
      estimateNumber: `${originalEstimate.estimateNumber}-v${nextVersion}`,
      version: nextVersion,
      projectId: originalEstimate.projectId,
      salesCaseId: originalEstimate.salesCaseId,
      subtotal: originalEstimate.subtotal,
      taxAmount: originalEstimate.taxAmount,
      totalAmount: originalEstimate.totalAmount,
      discount: originalEstimate.discount,
      validUntil: originalEstimate.validUntil,
      notes: originalEstimate.notes,
      items: {
        create: originalEstimate.items.map(item => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          discount: item.discount,
          pricebookItemId: item.pricebookItemId
        }))
      }
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true
        }
      },
      items: {
        include: {
          pricebookItem: true
        }
      }
    }
  });

  res.status(201).json(newEstimate);
}));

// DELETE /api/estimates/:id - Delete estimate
router.delete('/estimates/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Check if estimate exists
  const existingEstimate = await prisma.estimate.findUnique({
    where: { id },
    select: { status: true }
  });

  if (!existingEstimate) {
    sendError(res, 'Not Found', 'Estimate not found', 404);
    return;
  }

  // Only allow deletion of DRAFT estimates
  if (existingEstimate.status !== EstimateStatus.DRAFT) {
    sendError(res, 'Validation Error', 'Only draft estimates can be deleted', 400);
    return;
  }

  // Delete estimate (this will cascade delete items)
  await prisma.estimate.delete({
    where: { id }
  });

  res.status(204).send();
}));

// POST /api/estimates/calculate/room/:roomId - Calculate estimate for specific room
router.post('/estimates/calculate/room/:roomId', asyncHandler(async (req: Request, res: Response) => {
  const { roomId } = req.params;

  try {
    // Calculate room-specific estimation
    const estimation = await estimationEngine.calculateRoomEstimation(roomId);
    
    res.status(200).json({
      success: true,
      estimation,
      message: 'Room estimation calculated successfully'
    });
  } catch (error) {
    console.error('Room estimation calculation error:', error);
    sendError(res, 'Calculation Error', `Failed to calculate estimation: ${error.message}`, 500);
  }
}));

// POST /api/estimates/calculate/project/:projectId - Calculate estimate for entire project
router.post('/estimates/calculate/project/:projectId', asyncHandler(async (req: Request, res: Response) => {
  const { projectId } = req.params;
  const { sessionId } = req.body;

  try {
    // Calculate project estimation with room breakdown
    const estimation = await estimationEngine.calculateEstimation({
      projectId,
      sessionId: sessionId || `project-${projectId}-${Date.now()}`
    });
    
    res.status(200).json({
      success: true,
      estimation,
      message: 'Project estimation calculated successfully'
    });
  } catch (error) {
    console.error('Project estimation calculation error:', error);
    sendError(res, 'Calculation Error', `Failed to calculate estimation: ${error.message}`, 500);
  }
}));

// GET /api/estimates/breakdown/project/:projectId - Get detailed room breakdown for project
router.get('/estimates/breakdown/project/:projectId', asyncHandler(async (req: Request, res: Response) => {
  const { projectId } = req.params;

  try {
    // Get project estimation with room breakdown
    const estimation = await estimationEngine.calculateEstimation({
      projectId,
      sessionId: `breakdown-${projectId}-${Date.now()}`
    });
    
    res.status(200).json({
      success: true,
      projectId,
      totalEstimation: {
        subtotal: estimation.subtotal,
        laborCost: estimation.laborCost,
        finalTotal: estimation.finalTotal
      },
      roomBreakdown: estimation.roomBreakdown || [],
      calculatedAt: estimation.timestamp
    });
  } catch (error) {
    console.error('Project breakdown calculation error:', error);
    sendError(res, 'Calculation Error', `Failed to calculate breakdown: ${error.message}`, 500);
  }
}));

// POST /api/estimates/recalculate/room/:roomId - Force recalculation when room specs change
router.post('/estimates/recalculate/room/:roomId', asyncHandler(async (req: Request, res: Response) => {
  const { roomId } = req.params;

  try {
    // Handle room specification change
    await estimationEngine.handleRoomSpecificationChange(roomId);
    
    // Recalculate estimation
    const estimation = await estimationEngine.calculateRoomEstimation(roomId);
    
    res.status(200).json({
      success: true,
      roomId,
      estimation,
      message: 'Room estimation recalculated successfully'
    });
  } catch (error) {
    console.error('Room recalculation error:', error);
    sendError(res, 'Calculation Error', `Failed to recalculate estimation: ${error.message}`, 500);
  }
}));

export default router;