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
const createFeatureSchema = z.object({
  key: z.string().min(1).max(100).regex(/^[a-z0-9-_]+$/),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  category: z.string().min(1).max(100),
  version: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const updateFeatureSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  category: z.string().min(1).max(100).optional(),
  version: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const updateFeatureStatusSchema = z.object({
  status: z.enum(['DEVELOPMENT', 'TESTING', 'STAGING', 'PRODUCTION', 'DEPRECATED', 'ROLLBACK']),
  reason: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const addDependencySchema = z.object({
  dependsOnKey: z.string().min(1),
  dependencyType: z.enum(['REQUIRED', 'OPTIONAL', 'CONFLICTING']).default('REQUIRED'),
  version: z.string().optional(),
  description: z.string().optional()
});

// GET /api/governance/features - List all features with filtering
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { status, category, search, page = 1, limit = 20 } = req.query;
    
    const where: any = {};
    
    if (status && typeof status === 'string') {
      where.status = status;
    }
    
    if (category && typeof category === 'string') {
      where.category = category;
    }
    
    if (search && typeof search === 'string') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { key: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const [features, total] = await Promise.all([
      prisma.feature.findMany({
        where,
        include: {
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          statusHistory: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              changedBy: {
                select: { id: true, name: true, email: true }
              }
            }
          },
          dependencies: {
            include: {
              dependsOn: {
                select: { id: true, key: true, name: true, status: true }
              }
            }
          },
          dependents: {
            include: {
              feature: {
                select: { id: true, key: true, name: true, status: true }
              }
            }
          },
          _count: {
            select: {
              releases: true,
              testResults: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.feature.count({ where })
    ]);

    res.json(createSuccessResponse({
      features,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    }));
  } catch (error) {
    console.error('Error fetching features:', error);
    res.status(500).json(createErrorResponse('Failed to fetch features', 500));
  }
});

// GET /api/governance/features/:id - Get feature by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const feature = await prisma.feature.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            changedBy: {
              select: { id: true, name: true, email: true }
            }
          }
        },
        dependencies: {
          include: {
            dependsOn: {
              select: { id: true, key: true, name: true, status: true, version: true }
            }
          }
        },
        dependents: {
          include: {
            feature: {
              select: { id: true, key: true, name: true, status: true, version: true }
            }
          }
        },
        releases: {
          include: {
            release: {
              select: { id: true, version: true, title: true, status: true, targetDate: true }
            }
          }
        },
        testResults: {
          orderBy: { createdAt: 'desc' },
          take: 10
        },
        rollbackHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            executedBy: {
              select: { id: true, name: true, email: true }
            }
          }
        }
      }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    res.json(createSuccessResponse(feature));
  } catch (error) {
    console.error('Error fetching feature:', error);
    res.status(500).json(createErrorResponse('Failed to fetch feature', 500));
  }
});

// POST /api/governance/features - Create new feature
router.post('/', authenticateToken, validateRequest(createFeatureSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    
    // Check if feature key already exists
    const existingFeature = await prisma.feature.findUnique({
      where: { key: req.body.key }
    });

    if (existingFeature) {
      return res.status(409).json(createErrorResponse('Feature key already exists', 409));
    }

    const feature = await prisma.feature.create({
      data: {
        ...req.body,
        createdById: userId
      },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    // Create initial status history entry
    await prisma.featureStatusHistory.create({
      data: {
        featureId: feature.id,
        toStatus: 'DEVELOPMENT',
        reason: 'Feature created',
        changedById: userId
      }
    });

    res.status(201).json(createSuccessResponse(feature));
  } catch (error) {
    console.error('Error creating feature:', error);
    res.status(500).json(createErrorResponse('Failed to create feature', 500));
  }
});

// PUT /api/governance/features/:id - Update feature
router.put('/:id', authenticateToken, validateRequest(updateFeatureSchema), async (req, res) => {
  try {
    const feature = await prisma.feature.findUnique({
      where: { id: req.params.id }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    const updatedFeature = await prisma.feature.update({
      where: { id: req.params.id },
      data: req.body,
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.json(createSuccessResponse(updatedFeature));
  } catch (error) {
    console.error('Error updating feature:', error);
    res.status(500).json(createErrorResponse('Failed to update feature', 500));
  }
});

// POST /api/governance/features/:id/status - Update feature status
router.post('/:id/status', authenticateToken, validateRequest(updateFeatureStatusSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { status, reason, metadata } = req.body;

    const feature = await prisma.feature.findUnique({
      where: { id: req.params.id }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    // Check for change freeze
    const activeFreeze = await prisma.changeFreeze.findFirst({
      where: {
        status: 'ACTIVE',
        startDate: { lte: new Date() },
        endDate: { gte: new Date() }
      }
    });

    if (activeFreeze) {
      const exemptions = activeFreeze.exemptions as string[] || [];
      if (!exemptions.includes(feature.key)) {
        // Log freeze violation
        await prisma.freezeViolation.create({
          data: {
            freezeId: activeFreeze.id,
            featureKey: feature.key,
            action: `Status change to ${status}`,
            reason: reason || 'Attempted status change during freeze',
            blocked: true
          }
        });

        return res.status(403).json(createErrorResponse(
          `Change freeze is active: ${activeFreeze.title}. Status change blocked.`,
          403
        ));
      }
    }

    const [updatedFeature] = await prisma.$transaction([
      prisma.feature.update({
        where: { id: req.params.id },
        data: { status }
      }),
      prisma.featureStatusHistory.create({
        data: {
          featureId: req.params.id,
          fromStatus: feature.status,
          toStatus: status,
          reason,
          metadata,
          changedById: userId
        }
      })
    ]);

    res.json(createSuccessResponse(updatedFeature));
  } catch (error) {
    console.error('Error updating feature status:', error);
    res.status(500).json(createErrorResponse('Failed to update feature status', 500));
  }
});

// POST /api/governance/features/:id/dependencies - Add dependency
router.post('/:id/dependencies', authenticateToken, validateRequest(addDependencySchema), async (req, res) => {
  try {
    const { dependsOnKey, dependencyType, version, description } = req.body;

    const [feature, dependsOnFeature] = await Promise.all([
      prisma.feature.findUnique({ where: { id: req.params.id } }),
      prisma.feature.findUnique({ where: { key: dependsOnKey } })
    ]);

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    if (!dependsOnFeature) {
      return res.status(404).json(createErrorResponse('Dependency feature not found', 404));
    }

    if (feature.id === dependsOnFeature.id) {
      return res.status(400).json(createErrorResponse('Feature cannot depend on itself', 400));
    }

    // Check for circular dependencies
    const hasCyclicDependency = await checkCyclicDependency(
      prisma, 
      dependsOnFeature.id, 
      feature.id
    );

    if (hasCyclicDependency) {
      return res.status(400).json(createErrorResponse('Circular dependency detected', 400));
    }

    const dependency = await prisma.featureDependency.create({
      data: {
        featureId: feature.id,
        dependsOnId: dependsOnFeature.id,
        dependencyType,
        version,
        description
      },
      include: {
        dependsOn: {
          select: { id: true, key: true, name: true, status: true, version: true }
        }
      }
    });

    res.status(201).json(createSuccessResponse(dependency));
  } catch (error) {
    console.error('Error adding dependency:', error);
    res.status(500).json(createErrorResponse('Failed to add dependency', 500));
  }
});

// DELETE /api/governance/features/:id/dependencies/:dependencyId - Remove dependency
router.delete('/:id/dependencies/:dependencyId', authenticateToken, async (req, res) => {
  try {
    const dependency = await prisma.featureDependency.findFirst({
      where: {
        id: req.params.dependencyId,
        featureId: req.params.id
      }
    });

    if (!dependency) {
      return res.status(404).json(createErrorResponse('Dependency not found', 404));
    }

    await prisma.featureDependency.delete({
      where: { id: req.params.dependencyId }
    });

    res.json(createSuccessResponse({ message: 'Dependency removed successfully' }));
  } catch (error) {
    console.error('Error removing dependency:', error);
    res.status(500).json(createErrorResponse('Failed to remove dependency', 500));
  }
});

// GET /api/governance/features/:id/dependency-map - Get feature dependency visualization data
router.get('/:id/dependency-map', authenticateToken, async (req, res) => {
  try {
    const feature = await prisma.feature.findUnique({
      where: { id: req.params.id }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    const dependencyMap = await buildDependencyMap(prisma, feature.id);
    
    res.json(createSuccessResponse(dependencyMap));
  } catch (error) {
    console.error('Error building dependency map:', error);
    res.status(500).json(createErrorResponse('Failed to build dependency map', 500));
  }
});

// Helper function to check for circular dependencies
async function checkCyclicDependency(
  prisma: PrismaClient, 
  sourceId: string, 
  targetId: string,
  visited: Set<string> = new Set()
): Promise<boolean> {
  if (sourceId === targetId) {
    return true;
  }

  if (visited.has(sourceId)) {
    return false;
  }

  visited.add(sourceId);

  const dependencies = await prisma.featureDependency.findMany({
    where: { featureId: sourceId },
    select: { dependsOnId: true }
  });

  for (const dep of dependencies) {
    if (await checkCyclicDependency(prisma, dep.dependsOnId, targetId, visited)) {
      return true;
    }
  }

  return false;
}

// Helper function to build dependency map for visualization
async function buildDependencyMap(prisma: PrismaClient, featureId: string, depth = 3) {
  const visited = new Set<string>();
  const nodes = new Map();
  const edges: any[] = [];

  async function traverse(id: string, currentDepth: number) {
    if (currentDepth > depth || visited.has(id)) {
      return;
    }

    visited.add(id);

    const feature = await prisma.feature.findUnique({
      where: { id },
      include: {
        dependencies: {
          include: {
            dependsOn: {
              select: { id: true, key: true, name: true, status: true }
            }
          }
        },
        dependents: {
          include: {
            feature: {
              select: { id: true, key: true, name: true, status: true }
            }
          }
        }
      }
    });

    if (!feature) return;

    nodes.set(feature.id, {
      id: feature.id,
      key: feature.key,
      name: feature.name,
      status: feature.status,
      category: feature.category
    });

    // Add dependency edges
    for (const dep of feature.dependencies) {
      edges.push({
        source: dep.dependsOn.id,
        target: feature.id,
        type: dep.dependencyType,
        label: dep.description || dep.dependencyType
      });

      await traverse(dep.dependsOn.id, currentDepth + 1);
    }

    // Add dependent edges
    for (const dep of feature.dependents) {
      edges.push({
        source: feature.id,
        target: dep.feature.id,
        type: dep.dependencyType,
        label: dep.description || dep.dependencyType
      });

      await traverse(dep.feature.id, currentDepth + 1);
    }
  }

  await traverse(featureId, 0);

  return {
    nodes: Array.from(nodes.values()),
    edges
  };
}

export default router;