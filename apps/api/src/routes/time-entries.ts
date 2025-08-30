import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { sendError, sendSuccess, sendValidationError, handleApiError } from '../lib/api-response';
import { timeEntrySchema, paginationSchema } from '@olgulve/shared/validation';
import { authenticateToken } from '../middleware/auth';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();

// Query schema for time entries
const timeEntryQuerySchema = paginationSchema.extend({
  userId: z.string().cuid().optional(),
  projectId: z.string().cuid().optional(),
  startDate: z.string().datetime({ offset: true }).optional(),
  endDate: z.string().datetime({ offset: true }).optional(),
  isApproved: z.string().transform(val => val === 'true').optional(),
  importId: z.string().cuid().optional()
});

// Update time entry schema
const updateTimeEntrySchema = z.object({
  date: z.string().datetime({ offset: true }).optional(),
  startTime: z.string().datetime({ offset: true }).optional(),
  endTime: z.string().datetime({ offset: true }).optional(),
  description: z.string().optional(),
  hourlyRate: z.number().positive().optional(),
  isApproved: z.boolean().optional()
}).refine(data => {
  if (data.startTime && data.endTime) {
    return new Date(data.endTime) > new Date(data.startTime);
  }
  return true;
}, {
  message: 'End time must be after start time',
  path: ['endTime']
});

/**
 * GET /api/time-entries
 * Get time entries with pagination and filtering
 */
router.get('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const query = timeEntryQuerySchema.parse(req.query);
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Build where clause
    const where: any = {};
    
    // Non-admin users can only see their own time entries
    if (userRole !== 'ADMIN') {
      where.userId = userId;
    } else if (query.userId) {
      where.userId = query.userId;
    }

    if (query.projectId) {
      where.projectId = query.projectId;
    }

    if (query.startDate) {
      where.date = { ...where.date, gte: new Date(query.startDate as string) };
    }

    if (query.endDate) {
      where.date = { ...where.date, lte: new Date(query.endDate as string) };
    }

    if (query.isApproved !== undefined) {
      where.isApproved = query.isApproved;
    }

    if (query.importId) {
      where.importId = query.importId;
    }

    const skip = (query.page - 1) * query.pageSize;

    const [timeEntries, total] = await Promise.all([
      prisma.timeEntry.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: [
          { date: query.sortOrder === 'asc' ? 'asc' : 'desc' },
          { startTime: 'asc' }
        ],
        include: {
          user: {
            select: { id: true, name: true, email: true }
          },
          project: {
            select: { id: true, name: true, status: true }
          },
          import: {
            select: { id: true, originalName: true, status: true, createdAt: true }
          }
        }
      }),
      prisma.timeEntry.count({ where })
    ]);

    // Calculate summary statistics
    const summaryStats = await prisma.timeEntry.aggregate({
      where,
      _sum: {
        hoursWorked: true,
        totalCost: true
      },
      _count: {
        id: true
      }
    });

    return sendSuccess(res, {
      timeEntries,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize)
      },
      summary: {
        totalEntries: summaryStats._count.id,
        totalHours: summaryStats._sum.hoursWorked || 0,
        totalCost: summaryStats._sum.totalCost ? parseFloat(summaryStats._sum.totalCost.toString()) : 0
      }
    });

  } catch (error) {
    console.error('Get time entries error:', error);
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-entries/:id
 * Get a specific time entry by ID
 */
router.get('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    const timeEntry = await prisma.timeEntry.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true, status: true }
        },
        import: {
          select: { id: true, originalName: true, status: true, createdAt: true }
        }
      }
    });

    if (!timeEntry) {
      return sendError(res, 'Not Found', 'Time entry not found', 404);
    }

    // Check permissions - non-admin users can only see their own entries
    if (userRole !== 'ADMIN' && timeEntry.userId !== userId) {
      return sendError(res, 'Forbidden', 'Access denied to this time entry', 403);
    }

    return sendSuccess(res, timeEntry);

  } catch (error) {
    console.error('Get time entry error:', error);
    return handleApiError(error, res);
  }
});

/**
 * POST /api/time-entries
 * Create a new time entry manually
 */
router.post('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const data = timeEntrySchema.parse(req.body);
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Validate user exists and has permission
    const targetUserId = await prisma.user.findUnique({
      where: { email: data.userEmail },
      select: { id: true, email: true }
    });

    if (!targetUserId) {
      return sendError(res, 'Validation Error', `User with email '${data.userEmail}' not found`, 400);
    }

    // Non-admin users can only create entries for themselves
    if (userRole !== 'ADMIN' && targetUserId.id !== userId) {
      return sendError(res, 'Forbidden', 'You can only create time entries for yourself', 403);
    }

    // Validate project exists
    const project = await prisma.project.findUnique({
      where: { id: data.projectId },
      select: { id: true, name: true, status: true }
    });

    if (!project) {
      return sendError(res, 'Validation Error', `Project with ID '${data.projectId}' not found`, 400);
    }

    // Calculate hours worked and total cost
    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);
    const hoursWorked = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
    const totalCost = data.hourlyRate ? hoursWorked * data.hourlyRate : null;

    // Check for duplicate entries
    const existingEntry = await prisma.timeEntry.findFirst({
      where: {
        userId: targetUserId.id,
        projectId: data.projectId,
        date: new Date(data.date),
        startTime,
        endTime
      }
    });

    if (existingEntry) {
      return sendError(res, 'Conflict', 'A time entry with the same details already exists', 409);
    }

    // Create time entry
    const timeEntry = await prisma.timeEntry.create({
      data: {
        date: new Date(data.date),
        startTime,
        endTime,
        hoursWorked: Math.round(hoursWorked * 100) / 100,
        description: data.description,
        hourlyRate: data.hourlyRate ? new Decimal(data.hourlyRate) : null,
        totalCost: totalCost ? new Decimal(Math.round(totalCost * 100) / 100) : null,
        userId: targetUserId.id,
        projectId: data.projectId,
        isApproved: userRole === 'ADMIN' // Admin entries are auto-approved
      },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true, status: true }
        }
      }
    });

    return sendSuccess(res, timeEntry, 201);

  } catch (error) {
    console.error('Create time entry error:', error);
    return handleApiError(error, res);
  }
});

/**
 * PUT /api/time-entries/:id
 * Update a time entry
 */
router.put('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = updateTimeEntrySchema.parse(req.body);
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Get existing time entry
    const timeEntry = await prisma.timeEntry.findUnique({
      where: { id }
    });

    if (!timeEntry) {
      return sendError(res, 'Not Found', 'Time entry not found', 404);
    }

    // Check permissions
    if (userRole !== 'ADMIN' && timeEntry.userId !== userId) {
      return sendError(res, 'Forbidden', 'You can only update your own time entries', 403);
    }

    // Prevent editing imported entries unless admin
    if (timeEntry.importId && userRole !== 'ADMIN') {
      return sendError(res, 'Forbidden', 'Imported time entries can only be edited by administrators', 403);
    }

    // Calculate new hours and cost if times are updated
    let hoursWorked = timeEntry.hoursWorked;
    let totalCostNumber: number | null = timeEntry.totalCost ? parseFloat(timeEntry.totalCost.toString()) : null;

    if (updates.startTime || updates.endTime) {
      const startTime = updates.startTime ? new Date(updates.startTime) : timeEntry.startTime;
      const endTime = updates.endTime ? new Date(updates.endTime) : timeEntry.endTime;
      hoursWorked = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
      
      const hourlyRate = updates.hourlyRate !== undefined ? updates.hourlyRate : 
                        timeEntry.hourlyRate ? parseFloat(timeEntry.hourlyRate.toString()) : null;
      totalCostNumber = hourlyRate ? hoursWorked * hourlyRate : null;
    } else if (updates.hourlyRate !== undefined) {
      const hourlyRate = updates.hourlyRate;
      totalCostNumber = hourlyRate ? hoursWorked * hourlyRate : null;
    }

    // Update time entry
    const updatedEntry = await prisma.timeEntry.update({
      where: { id },
      data: {
        ...(updates.date && { date: new Date(updates.date) }),
        ...(updates.startTime && { startTime: new Date(updates.startTime) }),
        ...(updates.endTime && { endTime: new Date(updates.endTime) }),
        ...(updates.description !== undefined && { description: updates.description }),
        ...(updates.hourlyRate !== undefined && { 
          hourlyRate: updates.hourlyRate ? new Decimal(updates.hourlyRate) : null 
        }),
        ...(updates.isApproved !== undefined && userRole === 'ADMIN' && { isApproved: updates.isApproved }),
        hoursWorked: Math.round(hoursWorked * 100) / 100,
        totalCost: totalCostNumber ? new Decimal(Math.round(totalCostNumber * 100) / 100) : null
      },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true, status: true }
        },
        import: {
          select: { id: true, originalName: true, status: true, createdAt: true }
        }
      }
    });

    return sendSuccess(res, updatedEntry);

  } catch (error) {
    console.error('Update time entry error:', error);
    return handleApiError(error, res);
  }
});

/**
 * DELETE /api/time-entries/:id
 * Delete a time entry
 */
router.delete('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Get time entry
    const timeEntry = await prisma.timeEntry.findUnique({
      where: { id }
    });

    if (!timeEntry) {
      return sendError(res, 'Not Found', 'Time entry not found', 404);
    }

    // Check permissions
    if (userRole !== 'ADMIN' && timeEntry.userId !== userId) {
      return sendError(res, 'Forbidden', 'You can only delete your own time entries', 403);
    }

    // Prevent deleting imported entries unless admin
    if (timeEntry.importId && userRole !== 'ADMIN') {
      return sendError(res, 'Forbidden', 'Imported time entries can only be deleted by administrators', 403);
    }

    // Delete time entry
    await prisma.timeEntry.delete({
      where: { id }
    });

    return sendSuccess(res, { message: 'Time entry deleted successfully' });

  } catch (error) {
    console.error('Delete time entry error:', error);
    return handleApiError(error, res);
  }
});

/**
 * POST /api/time-entries/bulk-approve
 * Bulk approve time entries (admin only)
 */
router.post('/bulk-approve', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userRole = (req as any).user?.role;

    if (userRole !== 'ADMIN') {
      return sendError(res, 'Forbidden', 'Only administrators can bulk approve time entries', 403);
    }

    const { timeEntryIds } = req.body;

    if (!Array.isArray(timeEntryIds) || timeEntryIds.length === 0) {
      return sendValidationError(res, 'timeEntryIds must be a non-empty array');
    }

    // Validate all IDs are valid CUIDs
    const idSchema = z.array(z.string().cuid());
    const validIds = idSchema.parse(timeEntryIds);

    // Update time entries
    const result = await prisma.timeEntry.updateMany({
      where: {
        id: { in: validIds }
      },
      data: {
        isApproved: true
      }
    });

    return sendSuccess(res, {
      message: `${result.count} time entries approved successfully`,
      approvedCount: result.count
    });

  } catch (error) {
    console.error('Bulk approve error:', error);
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-entries/stats/summary
 * Get time entries statistics summary
 */
router.get('/stats/summary', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Build where clause based on user role
    const where = userRole === 'ADMIN' ? {} : { userId };

    // Get time entry statistics
    const [totalEntries, approvedEntries, pendingEntries, totalStats] = await Promise.all([
      prisma.timeEntry.count({ where }),
      prisma.timeEntry.count({ where: { ...where, isApproved: true } }),
      prisma.timeEntry.count({ where: { ...where, isApproved: false } }),
      prisma.timeEntry.aggregate({
        where,
        _sum: {
          hoursWorked: true,
          totalCost: true
        }
      })
    ]);

    // Get monthly breakdown for current year
    const currentYear = new Date().getFullYear();
    const monthlyStats = await prisma.timeEntry.groupBy({
      by: ['date'],
      where: {
        ...where,
        date: {
          gte: new Date(`${currentYear}-01-01`),
          lte: new Date(`${currentYear}-12-31`)
        }
      },
      _sum: {
        hoursWorked: true,
        totalCost: true
      },
      _count: {
        id: true
      }
    });

    // Process monthly data
    const monthlyBreakdown = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const monthData = monthlyStats.filter(stat => 
        new Date(stat.date).getMonth() === i
      );
      
      return {
        month,
        entries: monthData.reduce((sum, stat) => sum + stat._count.id, 0),
        hours: monthData.reduce((sum, stat) => sum + (stat._sum.hoursWorked || 0), 0),
        cost: monthData.reduce((sum, stat) => sum + parseFloat((stat._sum.totalCost || 0).toString()), 0)
      };
    });

    const summary = {
      totalEntries,
      approvedEntries,
      pendingEntries,
      totalHours: totalStats._sum.hoursWorked || 0,
      totalCost: totalStats._sum.totalCost ? parseFloat(totalStats._sum.totalCost.toString()) : 0,
      monthlyBreakdown
    };

    return sendSuccess(res, summary);

  } catch (error) {
    console.error('Get time entry stats error:', error);
    return handleApiError(error, res);
  }
});

export default router;