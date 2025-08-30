import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { handleApiError } from '../lib/api-response';
import { getCacheManager, CacheKeys, CACHE_CONFIG, cacheMiddleware } from '../lib/cache';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma
const cache = getCacheManager();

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
  userId: z.string().cuid('Invalid user ID format')
});

const updateProjectSchema = createProjectSchema.partial().omit({ userId: true });

// Query optimization: Select only needed fields
const projectSelect = {
  id: true,
  name: true,
  description: true,
  address: true,
  city: true,
  postalCode: true,
  projectType: true,
  status: true,
  startDate: true,
  endDate: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
  // Include counts instead of full relations
  _count: {
    select: {
      documents: true,
      rooms: true,
      quotes: true,
      estimates: true,
    }
  }
};

/**
 * Get all projects with pagination and caching
 * GET /api/projects
 */
router.get('/projects',
  cacheMiddleware(
    (req) => CacheKeys.projectList(req.query.userId as string, 
      parseInt(req.query.page as string) || 1,
      parseInt(req.query.limit as string) || 10
    ),
    CACHE_CONFIG.TTL.MEDIUM
  ),
  async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 10;
      const userId = req.query.userId as string;
      const status = req.query.status as string;
      const search = req.query.search as string;

      const skip = (page - 1) * limit;

      // Build where clause
      const where: any = {};
      if (userId) where.userId = userId;
      if (status) where.status = status;
      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { city: { contains: search, mode: 'insensitive' } },
        ];
      }

      // Parallel execution for better performance
      const [projects, total] = await Promise.all([
        prisma.project.findMany({
          where,
          select: projectSelect,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.project.count({ where }),
      ]);

      return res.json({
        data: projects,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  }
);

/**
 * Get project by ID with caching
 * GET /api/projects/:id
 */
router.get('/projects/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const cacheKey = CacheKeys.project(id);

    // Try cache first
    const cached = await cache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        ...projectSelect,
        // Include related data for detail view
        documents: {
          select: {
            id: true,
            filename: true,
            mimeType: true,
            fileSize: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10, // Limit to recent documents
        },
        rooms: {
          select: {
            id: true,
            name: true,
            roomType: true,
            area: true,
            createdAt: true,
          },
          orderBy: { name: 'asc' },
        },
        quotes: {
          select: {
            id: true,
            quoteNumber: true,
            status: true,
            totalAmount: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 5, // Limit to recent quotes
        },
      },
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404,
      });
    }

    // Cache the result
    await cache.set(cacheKey, project, CACHE_CONFIG.TTL.LONG);
    res.setHeader('X-Cache', 'MISS');

    return res.json(project);
  } catch (error) {
    return handleApiError(res, error);
  }
});

/**
 * Create a new project
 * POST /api/projects
 */
router.post('/projects', async (req, res) => {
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

    // Use transaction for consistency
    const project = await prisma.$transaction(async (tx) => {
      // Verify user exists
      const user = await tx.user.findUnique({
        where: { id: projectData.userId },
        select: { id: true }, // Only select what we need
      });

      if (!user) {
        throw new Error('User not found');
      }

      // Create project
      return await tx.project.create({
        data: projectData,
        select: projectSelect,
      });
    });

    // Invalidate relevant caches
    await cache.invalidateRelated('project', project.userId);

    return res.status(201).json(project);
  } catch (error: any) {
    if (error.message === 'User not found') {
      return res.status(404).json({
        error: 'Not Found',
        message: error.message,
        status: 404,
      });
    }
    return handleApiError(res, error);
  }
});

/**
 * Update project
 * PUT /api/projects/:id
 */
router.put('/projects/:id', async (req, res) => {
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

    const project = await prisma.project.update({
      where: { id },
      data: validation.data,
      select: projectSelect,
    });

    // Invalidate caches
    await Promise.all([
      cache.delete(CacheKeys.project(id)),
      cache.invalidateRelated('project', project.userId),
    ]);

    return res.json(project);
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404,
      });
    }
    return handleApiError(res, error);
  }
});

/**
 * Delete project
 * DELETE /api/projects/:id
 */
router.delete('/projects/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Get project first to know the userId for cache invalidation
    const project = await prisma.project.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404,
      });
    }

    // Delete project and related data in transaction
    await prisma.$transaction(async (tx) => {
      // Delete related data first
      await tx.estimate.deleteMany({ where: { projectId: id } });
      await tx.roomSpecification.deleteMany({
        where: { room: { projectId: id } },
      });
      await tx.room.deleteMany({ where: { projectId: id } });
      await tx.quote.deleteMany({ where: { projectId: id } });
      await tx.document.deleteMany({ where: { projectId: id } });
      
      // Finally delete the project
      await tx.project.delete({ where: { id } });
    });

    // Invalidate all related caches
    await Promise.all([
      cache.delete(CacheKeys.project(id)),
      cache.invalidateRelated('project', project.userId),
      cache.clearPattern(`*:project:${id}:*`),
    ]);

    return res.status(204).send();
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404,
      });
    }
    return handleApiError(res, error);
  }
});

/**
 * Get project statistics
 * GET /api/projects/:id/stats
 */
router.get('/projects/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;
    const cacheKey = `${CacheKeys.project(id)}:stats`;

    // Try cache first
    const cached = await cache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    // Parallel aggregation queries
    const [
      documentStats,
      roomStats,
      quoteStats,
      estimateStats,
    ] = await Promise.all([
      prisma.document.groupBy({
        by: ['mimeType'],
        where: { projectId: id },
        _count: true,
      }),
      prisma.room.aggregate({
        where: { projectId: id },
        _count: true,
        _sum: { area: true },
      }),
      prisma.quote.aggregate({
        where: { projectId: id },
        _count: true,
        _sum: { totalAmount: true },
        _avg: { totalAmount: true },
      }),
      prisma.estimate.aggregate({
        where: { projectId: id },
        _count: true,
        _sum: { subtotal: true, taxAmount: true, totalAmount: true },
      }),
    ]);

    const stats = {
      documents: {
        total: documentStats.reduce((acc, stat) => acc + stat._count, 0),
        byType: documentStats.reduce((acc, stat) => {
          acc[stat.mimeType || 'other'] = stat._count;
          return acc;
        }, {} as Record<string, number>),
      },
      rooms: {
        total: roomStats._count,
        totalArea: roomStats._sum.area || 0,
      },
      quotes: {
        total: quoteStats._count,
        totalAmount: quoteStats._sum.totalAmount || 0,
        averageAmount: quoteStats._avg.totalAmount || 0,
      },
      estimates: {
        total: estimateStats._count,
        totalSubtotal: estimateStats._sum.subtotal || 0,
        totalTaxAmount: estimateStats._sum.taxAmount || 0,
        totalAmount: estimateStats._sum.totalAmount || 0,
      },
    };

    // Cache the stats
    await cache.set(cacheKey, stats, CACHE_CONFIG.TTL.MEDIUM);
    res.setHeader('X-Cache', 'MISS');

    return res.json(stats);
  } catch (error) {
    return handleApiError(res, error);
  }
});

export default router;