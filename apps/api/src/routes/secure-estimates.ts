/**
 * Secure Estimates Route - Demonstrates comprehensive field security implementation
 * This route shows how to properly apply role-based field security across all operations
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { requireAuth, AuthenticatedRequest, requireRole, requireManagerOrAdmin } from '../middleware/auth';
import { applyFieldSecurity, validateFieldPermissions } from '../middleware/field-security';
import { createFieldSecurity, FieldSecurityHelper } from '../lib/field-security-helper';
import { UserRole } from '@prisma/client';

const router = Router();

/**
 * Helper to get field security instance from request
 */
function getFieldSecurity(req: Request): FieldSecurityHelper {
  const user = (req as AuthenticatedRequest).user!;
  return createFieldSecurity(user.role);
}

/**
 * GET /api/secure/estimates
 * List all estimates with field-level security applied
 */
router.get('/secure/estimates',
  requireAuth,
  applyFieldSecurity('estimate'),
  asyncHandler(async (req: Request, res: Response) => {
    const fieldSecurity = getFieldSecurity(req);
    const { page = 1, pageSize = 10 } = req.query;
    const skip = (Number(page) - 1) * Number(pageSize);

    // Build secure select based on user role
    const estimateSelect = fieldSecurity.buildSelect('estimate');
    const itemSelect = fieldSecurity.buildSelect('estimateItem');

    const [estimates, total] = await Promise.all([
      prisma.estimate.findMany({
        skip,
        take: Number(pageSize),
        include: {
          project: {
            select: {
              id: true,
              name: true,
              address: true
            }
          },
          items: itemSelect ? {
            select: itemSelect
          } : true,
          salesCase: fieldSecurity.hasFinancialAccess() ? {
            select: {
              id: true,
              caseNumber: true,
              expectedRevenue: fieldSecurity.hasFinancialAccess(),
              actualRevenue: fieldSecurity.hasFinancialAccess()
            }
          } : false
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.estimate.count()
    ]);

    // The applyFieldSecurity middleware will automatically filter the response
    sendSuccess(res, {
      data: estimates,
      pagination: {
        page: Number(page),
        pageSize: Number(pageSize),
        total,
        totalPages: Math.ceil(total / Number(pageSize))
      }
    });
  })
);

/**
 * GET /api/secure/estimates/:id
 * Get single estimate with deep field security
 */
router.get('/secure/estimates/:id',
  requireAuth,
  applyFieldSecurity('estimate'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const fieldSecurity = getFieldSecurity(req);

    const estimate = await prisma.estimate.findUnique({
      where: { id },
      include: {
        project: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: !fieldSecurity.isAdmin() ? false : true // Only admin sees emails
              }
            }
          }
        },
        items: {
          include: {
            pricebookItem: fieldSecurity.hasFinancialAccess() ? true : false
          }
        },
        salesCase: fieldSecurity.hasFinancialAccess() ? true : false
      }
    });

    if (!estimate) {
      return sendError(res, 'Not Found', 'Estimate not found', 404);
    }

    // Apply deep filtering for nested objects
    const filteredEstimate = fieldSecurity.deepFilter(estimate, 'estimate', 3);

    sendSuccess(res, filteredEstimate);
  })
);

/**
 * POST /api/secure/estimates
 * Create estimate with field validation
 */
router.post('/secure/estimates',
  requireAuth,
  validateFieldPermissions('estimate'),
  asyncHandler(async (req: Request, res: Response) => {
    const fieldSecurity = getFieldSecurity(req);
    const data = req.body;

    // Validate write permissions
    const validation = fieldSecurity.validateWrite(data, 'estimate');
    if (!validation.valid) {
      return sendError(
        res, 
        'Forbidden', 
        `You cannot modify these fields: ${validation.unauthorizedFields.join(', ')}`,
        403
      );
    }

    // Only managers and admins can set financial fields
    if (!fieldSecurity.hasFinancialWriteAccess()) {
      delete data.subtotal;
      delete data.taxAmount;
      delete data.totalAmount;
      delete data.discount;
    }

    const estimate = await prisma.estimate.create({
      data: {
        ...data,
        // Ensure required fields
        estimateNumber: `EST-${Date.now()}`,
        version: 1,
        status: 'DRAFT',
        subtotal: data.subtotal || 0,
        taxAmount: data.taxAmount || 0,
        totalAmount: data.totalAmount || 0
      }
    });

    // Filter response based on role
    const filteredEstimate = fieldSecurity.filterEntity(estimate, 'estimate');
    
    sendSuccess(res, filteredEstimate, 201);
  })
);

/**
 * PUT /api/secure/estimates/:id
 * Update estimate with field-level validation
 */
router.put('/secure/estimates/:id',
  requireAuth,
  validateFieldPermissions('estimate'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const fieldSecurity = getFieldSecurity(req);
    const updates = req.body;

    // Check if estimate exists
    const existing = await prisma.estimate.findUnique({
      where: { id },
      select: { id: true, status: true }
    });

    if (!existing) {
      return sendError(res, 'Not Found', 'Estimate not found', 404);
    }

    // Validate field permissions
    const validation = fieldSecurity.validateWrite(updates, 'estimate');
    if (!validation.valid) {
      return sendError(
        res,
        'Forbidden',
        `You cannot modify these fields: ${validation.unauthorizedFields.join(', ')}`,
        403
      );
    }

    // Additional business logic: Only admins can modify locked estimates
    if (existing.status === 'APPROVED' && !fieldSecurity.isAdmin()) {
      return sendError(res, 'Forbidden', 'Only admins can modify approved estimates', 403);
    }

    const updated = await prisma.estimate.update({
      where: { id },
      data: updates,
      include: {
        project: true,
        items: true
      }
    });

    // Apply field security to response
    const filteredEstimate = fieldSecurity.deepFilter(updated, 'estimate', 2);
    
    sendSuccess(res, filteredEstimate);
  })
);

/**
 * DELETE /api/secure/estimates/:id
 * Delete estimate with role-based authorization
 */
router.delete('/secure/estimates/:id',
  requireAuth,
  requireManagerOrAdmin, // Only managers and admins can delete
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const existing = await prisma.estimate.findUnique({
      where: { id },
      select: { id: true, status: true }
    });

    if (!existing) {
      return sendError(res, 'Not Found', 'Estimate not found', 404);
    }

    // Only admins can delete approved estimates
    if (existing.status === 'APPROVED') {
      const user = (req as AuthenticatedRequest).user!;
      if (user.role !== 'ADMIN') {
        return sendError(res, 'Forbidden', 'Only admins can delete approved estimates', 403);
      }
    }

    await prisma.estimate.delete({ where: { id } });

    sendSuccess(res, null);
  })
);

/**
 * GET /api/secure/estimates/summary
 * Get estimate summary with role-based data visibility
 */
router.get('/secure/estimates/summary',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const fieldSecurity = getFieldSecurity(req);

    // Different aggregations based on role
    if (fieldSecurity.hasFinancialAccess()) {
      // Full financial summary for managers and admins
      const [totalValue, averageValue, statusBreakdown] = await Promise.all([
        prisma.estimate.aggregate({
          _sum: { totalAmount: true },
          _count: true
        }),
        prisma.estimate.aggregate({
          _avg: { totalAmount: true }
        }),
        prisma.estimate.groupBy({
          by: ['status'],
          _count: true,
          _sum: { totalAmount: true }
        })
      ]);

      sendSuccess(res, {
        totalEstimates: totalValue._count,
        totalValue: totalValue._sum.totalAmount,
        averageValue: averageValue._avg.totalAmount,
        statusBreakdown: statusBreakdown.map(item => ({
          status: item.status,
          count: item._count,
          totalValue: item._sum.totalAmount
        }))
      });
    } else {
      // Limited summary for regular users
      const [totalCount, statusCount] = await Promise.all([
        prisma.estimate.count(),
        prisma.estimate.groupBy({
          by: ['status'],
          _count: true
        })
      ]);

      sendSuccess(res, {
        totalEstimates: totalCount,
        statusBreakdown: statusCount.map(item => ({
          status: item.status,
          count: item._count
        }))
      });
    }
  })
);

/**
 * POST /api/secure/estimates/:id/approve
 * Approve estimate - managers and admins only
 */
router.post('/secure/estimates/:id/approve',
  requireAuth,
  requireRole('MANAGER', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const fieldSecurity = getFieldSecurity(req);

    const estimate = await prisma.estimate.update({
      where: { id },
      data: { 
        status: 'APPROVED',
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
      }
    });

    // Filter response based on role
    const filteredEstimate = fieldSecurity.filterEntity(estimate, 'estimate');

    sendSuccess(res, filteredEstimate);
  })
);

/**
 * GET /api/secure/estimates/export
 * Export estimates with field filtering based on role
 */
router.get('/secure/estimates/export',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const fieldSecurity = getFieldSecurity(req);
    const { format = 'json' } = req.query;

    const estimates = await prisma.estimate.findMany({
      include: {
        project: {
          select: {
            name: true,
            address: true
          }
        },
        items: fieldSecurity.hasFinancialAccess() ? true : {
          select: {
            description: true,
            quantity: true
          }
        }
      }
    });

    // Apply field security to all estimates
    const filteredEstimates = estimates.map(estimate => 
      fieldSecurity.deepFilter(estimate, 'estimate', 2)
    );

    if (format === 'csv') {
      // Convert to CSV with only allowed fields
      const csv = convertToCSV(filteredEstimates, fieldSecurity);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="estimates.csv"');
      res.send(csv);
    } else {
      sendSuccess(res, filteredEstimates);
    }
  })
);

/**
 * Helper function to convert data to CSV with field security
 */
function convertToCSV(data: any[], fieldSecurity: FieldSecurityHelper): string {
  if (data.length === 0) return '';

  // Determine which fields to include based on role
  const headers = Object.keys(data[0]).filter(key => {
    // Check if user can read this field
    return fieldSecurity.canRead(key, 'estimate');
  });

  const csvRows = [
    headers.join(','),
    ...data.map(row => 
      headers.map(header => {
        const value = row[header];
        return typeof value === 'string' ? `"${value}"` : value;
      }).join(',')
    )
  ];

  return csvRows.join('\n');
}

export default router;