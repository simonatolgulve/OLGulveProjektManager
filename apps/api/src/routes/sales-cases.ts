import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest, validateQuery } from '../middleware/error-handler';
import { 
  createSalesCaseSchema, 
  updateSalesCaseSchema,
  paginationSchema,
  CreateSalesCaseInput,
  UpdateSalesCaseInput,
  PaginationInput
} from '../lib/validation-schemas';
import { SalesCaseStage, ProjectStatus, EstimateStatus } from '@prisma/client';

const router = Router();

// Validation schema for sales case to project conversion
const convertToProjectSchema = z.object({
  projectName: z.string().min(1, 'Project name is required').optional(),
  projectDescription: z.string().optional(),
  estimateToLock: z.string().cuid('Invalid estimate ID').optional(), // If not provided, locks the latest estimate
  preserveSalesCaseData: z.boolean().default(true)
});

// GET /api/sales-cases - Get all sales cases with pagination and filtering
router.get('/sales-cases', validateQuery(paginationSchema.extend({
  stage: z.nativeEnum(SalesCaseStage).optional(),
  ownerId: z.string().cuid().optional(),
  hasProject: z.coerce.boolean().optional()
})), asyncHandler(async (req: Request, res: Response) => {
  const { page, pageSize, search, sortBy, sortOrder, stage, ownerId, hasProject } = req.query as any;
  const skip = (page - 1) * pageSize;

  // Build where clause
  const where: any = {};

  if (stage) {
    where.stage = stage;
  }

  if (ownerId) {
    where.ownerId = ownerId;
  }

  if (hasProject !== undefined) {
    where.project = hasProject ? { isNot: null } : null;
  }

  if (search) {
    where.OR = [
      { caseNumber: { contains: search, mode: 'insensitive' } },
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      {
        lead: {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { company: { contains: search, mode: 'insensitive' } }
          ]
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

  // Get sales cases with pagination
  const [salesCases, total] = await Promise.all([
    prisma.salesCase.findMany({
      where,
      skip,
      take: pageSize,
      orderBy,
      include: {
        owner: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        lead: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true
          }
        },
        project: {
          select: {
            id: true,
            name: true,
            status: true,
            createdAt: true
          }
        },
        estimates: {
          select: {
            id: true,
            estimateNumber: true,
            status: true,
            totalAmount: true,
            createdAt: true
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 1
        },
        _count: {
          select: {
            estimates: true
          }
        }
      }
    }),
    prisma.salesCase.count({ where })
  ]);

  res.status(200).json({
    salesCases,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  });
}));

// GET /api/sales-cases/:id - Get specific sales case
router.get('/sales-cases/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const salesCase = await prisma.salesCase.findUnique({
    where: { id },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      lead: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          company: true,
          status: true
        }
      },
      project: {
        include: {
          documents: {
            select: {
              id: true,
              filename: true,
              originalName: true,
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
              area: true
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
      },
      estimates: {
        include: {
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
        },
        orderBy: {
          createdAt: 'desc'
        }
      }
    }
  });

  if (!salesCase) {
    sendError(res, 'Not Found', 'Sales case not found', 404);
    return;
  }

  res.status(200).json(salesCase);
}));

// POST /api/sales-cases - Create new sales case
router.post('/sales-cases', validateRequest(createSalesCaseSchema.extend({
  ownerId: z.string().cuid('Invalid owner ID')
})), asyncHandler(async (req: Request, res: Response) => {
  const validatedData = req.body as CreateSalesCaseInput & { ownerId: string };

  // Verify owner exists
  const owner = await prisma.user.findUnique({
    where: { id: validatedData.ownerId }
  });

  if (!owner) {
    sendError(res, 'Not Found', 'Owner not found', 404);
    return;
  }

  // If leadId is provided, verify lead exists
  if (validatedData.leadId) {
    const lead = await prisma.lead.findUnique({
      where: { id: validatedData.leadId }
    });

    if (!lead) {
      sendError(res, 'Not Found', 'Lead not found', 404);
      return;
    }
  }

  // Generate case number
  const lastSalesCase = await prisma.salesCase.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { caseNumber: true }
  });

  let caseNumber = 'SC-0001';
  if (lastSalesCase) {
    const lastNumber = parseInt(lastSalesCase.caseNumber.split('-')[1]);
    caseNumber = `SC-${String(lastNumber + 1).padStart(4, '0')}`;
  }

  const salesCase = await prisma.salesCase.create({
    data: {
      ...validatedData,
      caseNumber,
      expectedRevenue: validatedData.expectedRevenue ? Number(validatedData.expectedRevenue) : null
    },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      lead: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          company: true
        }
      }
    }
  });

  res.status(201).json(salesCase);
}));

// PUT /api/sales-cases/:id - Update sales case
router.put('/sales-cases/:id', validateRequest(updateSalesCaseSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const validatedData = req.body as UpdateSalesCaseInput;

  // Check if sales case exists
  const existingSalesCase = await prisma.salesCase.findUnique({
    where: { id }
  });

  if (!existingSalesCase) {
    sendError(res, 'Not Found', 'Sales case not found', 404);
    return;
  }

  // Update sales case
  const salesCase = await prisma.salesCase.update({
    where: { id },
    data: {
      ...validatedData,
      expectedRevenue: validatedData.expectedRevenue ? Number(validatedData.expectedRevenue) : undefined,
      actualRevenue: validatedData.actualRevenue ? Number(validatedData.actualRevenue) : undefined,
      updatedAt: new Date()
    },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      lead: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          company: true
        }
      },
      project: {
        select: {
          id: true,
          name: true,
          status: true
        }
      }
    }
  });

  res.status(200).json(salesCase);
}));

// POST /api/sales-cases/:id/convert-to-project - Convert won sales case to project
router.post('/sales-cases/:id/convert-to-project', validateRequest(convertToProjectSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { projectName, projectDescription, estimateToLock, preserveSalesCaseData } = req.body;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch sales case with all related data
      const salesCase = await tx.salesCase.findUnique({
        where: { id },
        include: {
          lead: true,
          project: true,
          estimates: {
            orderBy: { createdAt: 'desc' }
          }
        }
      });

      if (!salesCase) {
        throw new Error('Sales case not found');
      }

      // 2. Validate business rules
      if (salesCase.stage !== SalesCaseStage.CLOSED_WON) {
        throw new Error('Only won sales cases can be converted to projects');
      }

      if (salesCase.project) {
        throw new Error('Sales case already has an associated project');
      }

      if (salesCase.estimates.length === 0) {
        throw new Error('Sales case must have at least one estimate before conversion');
      }

      // 3. Determine which estimate to lock
      let estimateToLockData;
      if (estimateToLock) {
        estimateToLockData = salesCase.estimates.find(est => est.id === estimateToLock);
        if (!estimateToLockData) {
          throw new Error('Specified estimate not found in this sales case');
        }
      } else {
        // Use the latest estimate
        estimateToLockData = salesCase.estimates[0];
      }

      // 4. Determine project details
      const finalProjectName = projectName || salesCase.title;
      const finalProjectDescription = projectDescription || salesCase.description;

      // Extract client information from lead
      const clientInfo = salesCase.lead ? {
        clientFirstName: salesCase.lead.firstName,
        clientLastName: salesCase.lead.lastName,
        clientEmail: salesCase.lead.email,
        clientPhone: salesCase.lead.phone,
        clientCompany: salesCase.lead.company
      } : {};

      // 5. Create the project
      const project = await tx.project.create({
        data: {
          name: finalProjectName,
          description: finalProjectDescription,
          status: ProjectStatus.PLANNING,
          userId: salesCase.ownerId,
          salesCaseId: salesCase.id,
          // Store client information in project metadata
          address: salesCase.lead?.company || undefined,
          projectType: 'Flooring Project'
        }
      });

      // 6. Lock the estimate by setting its status and linking to project
      await tx.estimate.update({
        where: { id: estimateToLockData.id },
        data: {
          status: EstimateStatus.APPROVED,
          projectId: project.id
        }
      });

      // 7. Update other estimates in the sales case to link to project
      const otherEstimateIds = salesCase.estimates
        .filter(est => est.id !== estimateToLockData.id)
        .map(est => est.id);

      if (otherEstimateIds.length > 0) {
        await tx.estimate.updateMany({
          where: { 
            id: { in: otherEstimateIds },
            salesCaseId: salesCase.id
          },
          data: {
            projectId: project.id
          }
        });
      }

      // 8. Update sales case status to archived if requested
      let updatedSalesCase;
      if (!preserveSalesCaseData) {
        updatedSalesCase = await tx.salesCase.update({
          where: { id },
          data: {
            stage: SalesCaseStage.CLOSED_WON, // Keep as won but mark conversion
            actualRevenue: estimateToLockData.totalAmount,
            wonDate: new Date(),
            updatedAt: new Date()
          }
        });
      } else {
        updatedSalesCase = salesCase;
      }

      // 9. Return comprehensive result
      return {
        project: await tx.project.findUnique({
          where: { id: project.id },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            },
            salesCase: {
              select: {
                id: true,
                caseNumber: true,
                title: true,
                stage: true,
                expectedRevenue: true,
                actualRevenue: true
              }
            },
            estimates: {
              include: {
                items: {
                  include: {
                    pricebookItem: {
                      select: {
                        id: true,
                        name: true,
                        category: true
                      }
                    }
                  }
                }
              },
              orderBy: { createdAt: 'desc' }
            },
            _count: {
              select: {
                documents: true,
                rooms: true,
                estimates: true
              }
            }
          }
        }),
        lockedEstimate: await tx.estimate.findUnique({
          where: { id: estimateToLockData.id },
          include: {
            items: {
              include: {
                pricebookItem: true
              }
            }
          }
        }),
        salesCase: updatedSalesCase,
        conversionMetadata: {
          convertedAt: new Date(),
          originalSalesCaseId: salesCase.id,
          lockedEstimateId: estimateToLockData.id,
          preservedSalesCaseData: preserveSalesCaseData,
          clientInfo
        }
      };
    });

    res.status(201).json({
      message: 'Sales case successfully converted to project',
      result
    });

  } catch (error) {
    console.error('Sales case conversion error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('not found') || 
          error.message.includes('Only won sales cases') || 
          error.message.includes('already has an associated') ||
          error.message.includes('must have at least one estimate') ||
          error.message.includes('Specified estimate not found')) {
        sendError(res, 'Validation Error', error.message, 400);
        return;
      }
    }
    
    sendError(res, 'Internal Server Error', 'Failed to convert sales case to project', 500);
  }
}));

// GET /api/sales-cases/:id/conversion-eligibility - Check if sales case can be converted
router.get('/sales-cases/:id/conversion-eligibility', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const salesCase = await prisma.salesCase.findUnique({
    where: { id },
    include: {
      project: true,
      estimates: {
        select: {
          id: true,
          estimateNumber: true,
          status: true,
          totalAmount: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  if (!salesCase) {
    sendError(res, 'Not Found', 'Sales case not found', 404);
    return;
  }

  const eligibility = {
    canConvert: true,
    reasons: [] as string[],
    warnings: [] as string[],
    eligibilityChecks: {
      isWonStage: salesCase.stage === SalesCaseStage.CLOSED_WON,
      hasNoExistingProject: !salesCase.project,
      hasEstimates: salesCase.estimates.length > 0,
      hasApprovedEstimates: salesCase.estimates.some(est => est.status === EstimateStatus.APPROVED)
    },
    availableEstimates: salesCase.estimates,
    recommendedEstimate: salesCase.estimates[0] || null
  };

  // Check eligibility criteria
  if (salesCase.stage !== SalesCaseStage.CLOSED_WON) {
    eligibility.canConvert = false;
    eligibility.reasons.push('Sales case must be in CLOSED_WON stage');
  }

  if (salesCase.project) {
    eligibility.canConvert = false;
    eligibility.reasons.push('Sales case already has an associated project');
  }

  if (salesCase.estimates.length === 0) {
    eligibility.canConvert = false;
    eligibility.reasons.push('Sales case must have at least one estimate');
  }

  // Add warnings for better user experience
  if (salesCase.estimates.length === 0) {
    eligibility.warnings.push('No estimates found. Create an estimate before conversion.');
  } else if (!salesCase.estimates.some(est => est.status === EstimateStatus.APPROVED)) {
    eligibility.warnings.push('No approved estimates found. Consider approving an estimate before conversion.');
  }

  if (salesCase.estimates.length > 1) {
    eligibility.warnings.push(`Multiple estimates found (${salesCase.estimates.length}). The latest estimate will be locked by default.`);
  }

  res.status(200).json(eligibility);
}));

// DELETE /api/sales-cases/:id - Delete sales case
router.delete('/sales-cases/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Check if sales case exists and get related data
  const existingSalesCase = await prisma.salesCase.findUnique({
    where: { id },
    include: {
      project: {
        include: {
          documents: true,
          estimates: true,
          rooms: true
        }
      },
      estimates: true
    }
  });

  if (!existingSalesCase) {
    sendError(res, 'Not Found', 'Sales case not found', 404);
    return;
  }

  // Business rule: Cannot delete sales cases with associated projects that have significant data
  if (existingSalesCase.project) {
    const hasSignificantData = 
      existingSalesCase.project.documents.length > 0 ||
      existingSalesCase.project.estimates.length > 0 ||
      existingSalesCase.project.rooms.length > 0;
    
    if (hasSignificantData) {
      sendError(res, 'Conflict', 
        'Cannot delete sales case with associated project containing documents, estimates, or rooms. ' +
        'Consider updating the sales case status instead.',
        409);
      return;
    }
  }

  // Safe to delete - using transaction to ensure data consistency
  await prisma.$transaction(async (tx) => {
    // Delete project if it exists and has no significant data
    if (existingSalesCase.project) {
      await tx.project.delete({
        where: { id: existingSalesCase.project.id }
      });
    }

    // Delete standalone estimates (not linked to projects)
    if (existingSalesCase.estimates.length > 0) {
      const standaloneEstimateIds = existingSalesCase.estimates
        .filter(est => !est.projectId)
        .map(est => est.id);
      
      if (standaloneEstimateIds.length > 0) {
        await tx.estimate.deleteMany({
          where: {
            id: { in: standaloneEstimateIds }
          }
        });
      }
    }

    // Delete the sales case
    await tx.salesCase.delete({
      where: { id }
    });
  });

  res.status(200).json({
    message: 'Sales case deleted successfully',
    deletedSalesCase: {
      id: existingSalesCase.id,
      caseNumber: existingSalesCase.caseNumber,
      title: existingSalesCase.title
    }
  });
}));

export default router;