import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../../middleware/auth';
import { validateRequest } from '../../middleware/validation';
import { z } from 'zod';
import { createSuccessResponse, createErrorResponse } from '../../lib/api-response';
import fs from 'fs/promises';
import path from 'path';
import { generateChangelog } from '../../services/changelog-generator';
import { prisma } from '../../lib/prisma';

const router = Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const createReleaseSchema = z.object({
  version: z.string().min(1).max(50),
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  releaseType: z.enum(['MAJOR', 'MINOR', 'PATCH', 'HOTFIX']).default('MINOR'),
  targetDate: z.string().datetime().optional(),
  featureIds: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const updateReleaseSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  releaseType: z.enum(['MAJOR', 'MINOR', 'PATCH', 'HOTFIX']).optional(),
  targetDate: z.string().datetime().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const updateReleaseStatusSchema = z.object({
  status: z.enum(['PLANNED', 'IN_PROGRESS', 'TESTING', 'READY', 'DEPLOYED', 'ROLLED_BACK', 'CANCELLED']),
  metadata: z.record(z.string(), z.any()).optional()
});

const addFeatureToReleaseSchema = z.object({
  featureId: z.string().min(1),
  included: z.boolean().default(true),
  notes: z.string().optional()
});

const createApprovalSchema = z.object({
  type: z.enum(['TECHNICAL', 'BUSINESS', 'SECURITY', 'COMPLIANCE']),
  featureId: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

const respondToApprovalSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().optional()
});

// GET /api/governance/releases - List all releases
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { status, releaseType, search, page = 1, limit = 20 } = req.query;
    
    const where: any = {};
    
    if (status && typeof status === 'string') {
      where.status = status;
    }
    
    if (releaseType && typeof releaseType === 'string') {
      where.releaseType = releaseType;
    }
    
    if (search && typeof search === 'string') {
      where.OR = [
        { version: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const [releases, total] = await Promise.all([
      prisma.release.findMany({
        where,
        include: {
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          features: {
            include: {
              feature: {
                select: { id: true, key: true, name: true, status: true }
              }
            }
          },
          approvals: {
            include: {
              approvedBy: {
                select: { id: true, name: true, email: true }
              },
              rejectedBy: {
                select: { id: true, name: true, email: true }
              }
            }
          },
          _count: {
            select: {
              features: true,
              approvals: true,
              rollbacks: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.release.count({ where })
    ]);

    res.json(createSuccessResponse({
      releases,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    }));
  } catch (error) {
    console.error('Error fetching releases:', error);
    res.status(500).json(createErrorResponse('Failed to fetch releases', 500));
  }
});

// GET /api/governance/releases/:id - Get release by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const release = await prisma.release.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        features: {
          include: {
            feature: {
              select: { 
                id: true, 
                key: true, 
                name: true, 
                status: true, 
                version: true,
                category: true 
              }
            }
          }
        },
        approvals: {
          include: {
            approvedBy: {
              select: { id: true, name: true, email: true }
            },
            rejectedBy: {
              select: { id: true, name: true, email: true }
            },
            feature: {
              select: { id: true, key: true, name: true }
            }
          }
        },
        rollbacks: {
          include: {
            executedBy: {
              select: { id: true, name: true, email: true }
            }
          },
          orderBy: { createdAt: 'desc' }
        },
        freezes: {
          select: { id: true, title: true, status: true, startDate: true, endDate: true }
        }
      }
    });

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    res.json(createSuccessResponse(release));
  } catch (error) {
    console.error('Error fetching release:', error);
    res.status(500).json(createErrorResponse('Failed to fetch release', 500));
  }
});

// POST /api/governance/releases - Create new release
router.post('/', authenticateToken, validateRequest(createReleaseSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { featureIds, ...releaseData } = req.body;
    
    // Check if version already exists
    const existingRelease = await prisma.release.findUnique({
      where: { version: releaseData.version }
    });

    if (existingRelease) {
      return res.status(409).json(createErrorResponse('Release version already exists', 409));
    }

    // Create release with features in transaction
    const release = await prisma.$transaction(async (tx) => {
      const newRelease = await tx.release.create({
        data: {
          ...releaseData,
          targetDate: releaseData.targetDate ? new Date(releaseData.targetDate) : null,
          createdById: userId
        }
      });

      // Add features to release if provided
      if (featureIds && featureIds.length > 0) {
        await tx.releaseFeature.createMany({
          data: featureIds.map((featureId: string) => ({
            releaseId: newRelease.id,
            featureId
          }))
        });
      }

      return newRelease;
    });

    // Fetch complete release data
    const completeRelease = await prisma.release.findUnique({
      where: { id: release.id },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        features: {
          include: {
            feature: {
              select: { id: true, key: true, name: true, status: true }
            }
          }
        }
      }
    });

    res.status(201).json(createSuccessResponse(completeRelease));
  } catch (error) {
    console.error('Error creating release:', error);
    res.status(500).json(createErrorResponse('Failed to create release', 500));
  }
});

// PUT /api/governance/releases/:id - Update release
router.put('/:id', authenticateToken, validateRequest(updateReleaseSchema), async (req, res) => {
  try {
    const release = await prisma.release.findUnique({
      where: { id: req.params.id }
    });

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    const updateData = { ...req.body };
    if (updateData.targetDate) {
      updateData.targetDate = new Date(updateData.targetDate);
    }

    const updatedRelease = await prisma.release.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        createdBy: {
          select: { id: true, name: true, email: true }
        },
        features: {
          include: {
            feature: {
              select: { id: true, key: true, name: true, status: true }
            }
          }
        }
      }
    });

    res.json(createSuccessResponse(updatedRelease));
  } catch (error) {
    console.error('Error updating release:', error);
    res.status(500).json(createErrorResponse('Failed to update release', 500));
  }
});

// POST /api/governance/releases/:id/status - Update release status
router.post('/:id/status', authenticateToken, validateRequest(updateReleaseStatusSchema), async (req, res) => {
  try {
    const { status, metadata } = req.body;

    const release = await prisma.release.findUnique({
      where: { id: req.params.id }
    });

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    // Additional validation based on status
    if (status === 'DEPLOYED') {
      // Check if all required approvals are in place
      const pendingApprovals = await prisma.releaseApproval.count({
        where: {
          releaseId: req.params.id,
          status: 'PENDING'
        }
      });

      if (pendingApprovals > 0) {
        return res.status(400).json(createErrorResponse(
          'Cannot deploy release with pending approvals',
          400
        ));
      }
    }

    const updateData: any = { status };
    if (status === 'DEPLOYED') {
      updateData.actualDate = new Date();
    }
    if (metadata) {
      updateData.metadata = metadata;
    }

    const updatedRelease = await prisma.release.update({
      where: { id: req.params.id },
      data: updateData
    });

    res.json(createSuccessResponse(updatedRelease));
  } catch (error) {
    console.error('Error updating release status:', error);
    res.status(500).json(createErrorResponse('Failed to update release status', 500));
  }
});

// POST /api/governance/releases/:id/features - Add feature to release
router.post('/:id/features', authenticateToken, validateRequest(addFeatureToReleaseSchema), async (req, res) => {
  try {
    const { featureId, included, notes } = req.body;

    const [release, feature] = await Promise.all([
      prisma.release.findUnique({ where: { id: req.params.id } }),
      prisma.feature.findUnique({ where: { id: featureId } })
    ]);

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    // Check if feature is already in release
    const existingReleaseFeature = await prisma.releaseFeature.findFirst({
      where: {
        releaseId: req.params.id,
        featureId
      }
    });

    if (existingReleaseFeature) {
      return res.status(409).json(createErrorResponse('Feature already in release', 409));
    }

    const releaseFeature = await prisma.releaseFeature.create({
      data: {
        releaseId: req.params.id,
        featureId,
        included,
        notes
      },
      include: {
        feature: {
          select: { id: true, key: true, name: true, status: true }
        }
      }
    });

    res.status(201).json(createSuccessResponse(releaseFeature));
  } catch (error) {
    console.error('Error adding feature to release:', error);
    res.status(500).json(createErrorResponse('Failed to add feature to release', 500));
  }
});

// DELETE /api/governance/releases/:id/features/:featureId - Remove feature from release
router.delete('/:id/features/:featureId', authenticateToken, async (req, res) => {
  try {
    const releaseFeature = await prisma.releaseFeature.findFirst({
      where: {
        releaseId: req.params.id,
        featureId: req.params.featureId
      }
    });

    if (!releaseFeature) {
      return res.status(404).json(createErrorResponse('Feature not found in release', 404));
    }

    await prisma.releaseFeature.delete({
      where: { id: releaseFeature.id }
    });

    res.json(createSuccessResponse({ message: 'Feature removed from release successfully' }));
  } catch (error) {
    console.error('Error removing feature from release:', error);
    res.status(500).json(createErrorResponse('Failed to remove feature from release', 500));
  }
});

// POST /api/governance/releases/:id/approvals - Create approval request
router.post('/:id/approvals', authenticateToken, validateRequest(createApprovalSchema), async (req, res) => {
  try {
    const { type, featureId, metadata } = req.body;

    const release = await prisma.release.findUnique({
      where: { id: req.params.id }
    });

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    if (featureId) {
      const feature = await prisma.feature.findUnique({
        where: { id: featureId }
      });

      if (!feature) {
        return res.status(404).json(createErrorResponse('Feature not found', 404));
      }
    }

    const approval = await prisma.releaseApproval.create({
      data: {
        releaseId: req.params.id,
        featureId,
        type,
        metadata
      }
    });

    res.status(201).json(createSuccessResponse(approval));
  } catch (error) {
    console.error('Error creating approval request:', error);
    res.status(500).json(createErrorResponse('Failed to create approval request', 500));
  }
});

// POST /api/governance/releases/:id/approvals/:approvalId/respond - Respond to approval
router.post('/:id/approvals/:approvalId/respond', authenticateToken, validateRequest(respondToApprovalSchema), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { status, reason } = req.body;

    const approval = await prisma.releaseApproval.findFirst({
      where: {
        id: req.params.approvalId,
        releaseId: req.params.id
      }
    });

    if (!approval) {
      return res.status(404).json(createErrorResponse('Approval not found', 404));
    }

    if (approval.status !== 'PENDING') {
      return res.status(400).json(createErrorResponse('Approval already processed', 400));
    }

    const updateData: any = {
      status,
      reason,
      [`${status.toLowerCase()}At`]: new Date(),
      [`${status.toLowerCase()}ById`]: userId
    };

    const updatedApproval = await prisma.releaseApproval.update({
      where: { id: req.params.approvalId },
      data: updateData,
      include: {
        approvedBy: {
          select: { id: true, name: true, email: true }
        },
        rejectedBy: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    res.json(createSuccessResponse(updatedApproval));
  } catch (error) {
    console.error('Error responding to approval:', error);
    res.status(500).json(createErrorResponse('Failed to respond to approval', 500));
  }
});

// GET /api/governance/releases/:id/changelog - Generate release notes
router.get('/:id/changelog', authenticateToken, async (req, res) => {
  try {
    const release = await prisma.release.findUnique({
      where: { id: req.params.id },
      include: {
        features: {
          include: {
            feature: {
              include: {
                statusHistory: {
                  orderBy: { createdAt: 'desc' }
                }
              }
            }
          }
        }
      }
    });

    if (!release) {
      return res.status(404).json(createErrorResponse('Release not found', 404));
    }

    const changelog = await generateChangelog(release);
    
    // Save changelog if not exists
    if (!release.changelogPath) {
      const changelogDir = path.join(process.cwd(), 'changelogs');
      await fs.mkdir(changelogDir, { recursive: true });
      
      const changelogPath = path.join(changelogDir, `${release.version}.md`);
      await fs.writeFile(changelogPath, changelog);
      
      await prisma.release.update({
        where: { id: req.params.id },
        data: { changelogPath }
      });
    }

    res.json(createSuccessResponse({ 
      changelog,
      releaseVersion: release.version,
      releaseTitle: release.title
    }));
  } catch (error) {
    console.error('Error generating changelog:', error);
    res.status(500).json(createErrorResponse('Failed to generate changelog', 500));
  }
});

export default router;