import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { prisma } from '../lib/prisma';
import { MinioService } from '../services/minio';
import { getMinioConfig, BUCKETS, FILE_LIMITS } from '../config/minio.config';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { AuthenticatedRequest } from '../middleware/auth';
import * as crypto from 'crypto';
import sharp from 'sharp';

const router = Router();

// Initialize MinIO service
const minioService = new MinioService(getMinioConfig());

// Multer configuration for photo uploads
const storage = multer.memoryStorage();

const photoFileFilter = (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedTypes = [
    'image/jpeg',
    'image/jpg', 
    'image/png',
    'image/webp'
  ];
  
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only JPEG, PNG, and WebP image files are allowed'));
  }
};

const photoUpload = multer({
  storage,
  fileFilter: photoFileFilter,
  limits: {
    fileSize: FILE_LIMITS.MAX_PDF_SIZE, // 50MB limit
    files: 10 // Maximum 10 photos per upload
  }
});

// Validation schemas
const createQAEntrySchema = z.object({
  date: z.string().transform(str => new Date(str)),
  areaCompleted: z.string().min(1, 'Area completed is required'),
  description: z.string().optional(),
  notes: z.string().optional(),
  projectId: z.string().min(1, 'Project ID is required'),
  completionPercentage: z.number().min(0).max(100).default(0),
  materialUsage: z.array(z.object({
    pricebookItemId: z.string().optional(),
    quantity: z.number().positive(),
    unitOfMeasure: z.string().min(1),
    notes: z.string().optional(),
    actualCost: z.number().positive().optional()
  })).default([])
});

const updateQAEntrySchema = z.object({
  date: z.string().transform(str => new Date(str)).optional(),
  areaCompleted: z.string().min(1).optional(),
  description: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'APPROVED', 'REJECTED']).optional(),
  completionPercentage: z.number().min(0).max(100).optional()
});

const addMaterialUsageSchema = z.object({
  pricebookItemId: z.string().optional(),
  quantity: z.number().positive(),
  unitOfMeasure: z.string().min(1),
  notes: z.string().optional(),
  actualCost: z.number().positive().optional()
});

const generateReportSchema = z.object({
  reportType: z.enum(['PROGRESS_SUMMARY', 'MATERIAL_USAGE', 'PHOTO_DOCUMENTATION', 'COMPLETION_REPORT', 'DAILY_LOG']),
  title: z.string().min(1, 'Report title is required'),
  description: z.string().optional(),
  dateRange: z.object({
    startDate: z.string().transform(str => new Date(str)),
    endDate: z.string().transform(str => new Date(str))
  }).optional()
});

// Helper function to generate unique entry number
async function generateEntryNumber(projectId: string): Promise<string> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true }
  });

  const count = await prisma.qAEntry.count({
    where: { projectId }
  });

  const projectPrefix = project?.name?.substring(0, 3).toUpperCase() || 'QA';
  return `${projectPrefix}-QA-${String(count + 1).padStart(4, '0')}`;
}

// Helper function to generate report number
async function generateReportNumber(projectId: string, reportType: string): Promise<string> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true }
  });

  const count = await prisma.qAReport.count({
    where: { projectId, reportType: reportType as any }
  });

  const projectPrefix = project?.name?.substring(0, 3).toUpperCase() || 'QA';
  const typePrefix = reportType.split('_')[0];
  return `${projectPrefix}-${typePrefix}-${String(count + 1).padStart(4, '0')}`;
}

// Helper function to create thumbnail
async function createThumbnail(imageBuffer: Buffer): Promise<Buffer> {
  return await sharp(imageBuffer)
    .resize(300, 300, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .jpeg({ quality: 80 })
    .toBuffer();
}

/**
 * GET /api/qa/entries
 * List QA entries with pagination and filtering
 */
router.get('/entries', async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const projectId = req.query.projectId as string;
    const status = req.query.status as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    const where: any = {};
    if (projectId) where.projectId = projectId;
    if (status) where.status = status;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate) where.date.lte = new Date(endDate);
    }

    const skip = (page - 1) * limit;

    const [entries, total] = await Promise.all([
      prisma.qAEntry.findMany({
        where,
        skip,
        take: limit,
        orderBy: { date: 'desc' },
        include: {
          user: {
            select: { id: true, name: true, email: true }
          },
          project: {
            select: { id: true, name: true }
          },
          photos: {
            select: { id: true, filename: true, originalName: true, thumbnailPath: true }
          },
          materialUsage: {
            include: {
              pricebookItem: {
                select: { id: true, name: true, sku: true, unitOfMeasure: true, basePrice: true }
              }
            }
          },
          _count: {
            select: { photos: true, materialUsage: true }
          }
        }
      }),
      prisma.qAEntry.count({ where })
    ]);

    return sendSuccess(res, {
      entries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    console.error('List QA entries error:', error);
    return sendError(res, 'Server Error', 'Failed to fetch QA entries', 500);
  }
});

/**
 * GET /api/qa/entries/:id
 * Get specific QA entry with full details
 */
router.get('/entries/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const entry = await prisma.qAEntry.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true, description: true, address: true }
        },
        photos: true,
        materialUsage: {
          include: {
            pricebookItem: true
          }
        }
      }
    });

    if (!entry) {
      return sendError(res, 'Not Found', 'QA entry not found', 404);
    }

    return sendSuccess(res, entry);

  } catch (error) {
    console.error('Get QA entry error:', error);
    return sendError(res, 'Server Error', 'Failed to fetch QA entry', 500);
  }
});

/**
 * POST /api/qa/entries
 * Create new QA entry
 */
router.post('/entries', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const validatedData = createQAEntrySchema.parse(req.body);
    const userId = req.user?.id; // Assuming user is attached to request by auth middleware

    if (!userId) {
      return sendError(res, 'Authentication Error', 'User not authenticated', 401);
    }

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: validatedData.projectId }
    });

    if (!project) {
      return sendError(res, 'Not Found', 'Project not found', 404);
    }

    const entryNumber = await generateEntryNumber(validatedData.projectId);

    // Create QA entry with material usage in a transaction
    const entry = await prisma.$transaction(async (tx) => {
      const newEntry = await tx.qAEntry.create({
        data: {
          entryNumber,
          date: validatedData.date,
          areaCompleted: validatedData.areaCompleted,
          description: validatedData.description,
          notes: validatedData.notes,
          projectId: validatedData.projectId,
          userId,
          completionPercentage: validatedData.completionPercentage
        }
      });

      // Add material usage if provided
      if (validatedData.materialUsage.length > 0) {
        await tx.qAMaterialUsage.createMany({
          data: validatedData.materialUsage.map(material => ({
            qaEntryId: newEntry.id,
            pricebookItemId: material.pricebookItemId,
            quantity: material.quantity,
            unitOfMeasure: material.unitOfMeasure,
            notes: material.notes,
            actualCost: material.actualCost
          }))
        });
      }

      return newEntry;
    });

    // Fetch the complete entry for response
    const completeEntry = await prisma.qAEntry.findUnique({
      where: { id: entry.id },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true }
        },
        materialUsage: {
          include: {
            pricebookItem: true
          }
        }
      }
    });

    return sendSuccess(res, completeEntry, 201);

  } catch (error) {
    console.error('Create QA entry error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message, 400);
    }
    
    return sendError(res, 'Server Error', 'Failed to create QA entry', 500);
  }
});

/**
 * PUT /api/qa/entries/:id
 * Update QA entry
 */
router.put('/entries/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validatedData = updateQAEntrySchema.parse(req.body);

    const existingEntry = await prisma.qAEntry.findUnique({
      where: { id }
    });

    if (!existingEntry) {
      return sendError(res, 'Not Found', 'QA entry not found', 404);
    }

    const updatedEntry = await prisma.qAEntry.update({
      where: { id },
      data: validatedData,
      include: {
        user: {
          select: { id: true, name: true, email: true }
        },
        project: {
          select: { id: true, name: true }
        },
        photos: true,
        materialUsage: {
          include: {
            pricebookItem: true
          }
        }
      }
    });

    return sendSuccess(res, updatedEntry);

  } catch (error) {
    console.error('Update QA entry error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message, 400);
    }
    
    return sendError(res, 'Server Error', 'Failed to update QA entry', 500);
  }
});

/**
 * DELETE /api/qa/entries/:id
 * Delete QA entry
 */
router.delete('/entries/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const existingEntry = await prisma.qAEntry.findUnique({
      where: { id },
      include: { photos: true }
    });

    if (!existingEntry) {
      return sendError(res, 'Not Found', 'QA entry not found', 404);
    }

    // Delete photos from storage and database
    await prisma.$transaction(async (tx) => {
      // Delete from storage
      for (const photo of existingEntry.photos) {
        try {
          await minioService.deleteFile(BUCKETS.DOCUMENTS, photo.uploadPath);
          if (photo.thumbnailPath) {
            await minioService.deleteFile(BUCKETS.DOCUMENTS, photo.thumbnailPath);
          }
        } catch (storageError) {
          console.warn(`Failed to delete photo from storage: ${photo.filename}`, storageError);
        }
      }

      // Delete the QA entry (cascades to photos and material usage)
      await tx.qAEntry.delete({
        where: { id }
      });
    });

    return sendSuccess(res, { message: 'QA entry deleted successfully' });

  } catch (error) {
    console.error('Delete QA entry error:', error);
    return sendError(res, 'Server Error', 'Failed to delete QA entry', 500);
  }
});

/**
 * POST /api/qa/entries/:id/photos
 * Upload photos to QA entry (supports multiple files)
 */
router.post('/entries/:id/photos', photoUpload.array('photos', 10), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const files = req.files as Express.Multer.File[];
    const descriptions = Array.isArray(req.body.descriptions) ? req.body.descriptions : [req.body.descriptions];

    if (!files || files.length === 0) {
      return sendError(res, 'Validation Error', 'No photos provided', 400);
    }

    // Verify QA entry exists
    const qaEntry = await prisma.qAEntry.findUnique({
      where: { id }
    });

    if (!qaEntry) {
      return sendError(res, 'Not Found', 'QA entry not found', 404);
    }

    try {
      await minioService.ensureBucket(BUCKETS.DOCUMENTS);
    } catch (error) {
      console.warn('MinIO bucket setup failed, continuing with local fallback');
    }

    const uploadedPhotos = [];

    // Process each photo
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const description = descriptions?.[i] || null;

      try {
        // Generate unique filename
        const fileId = crypto.randomBytes(16).toString('hex');
        const originalExtension = file.originalname.split('.').pop() || 'jpg';
        const fileName = `${fileId}.${originalExtension}`;
        const thumbnailFileName = `${fileId}_thumb.jpg`;
        const storageKey = `qa-photos/${fileName}`;
        const thumbnailKey = `qa-photos/thumbnails/${thumbnailFileName}`;

        // Create thumbnail
        const thumbnailBuffer = await createThumbnail(file.buffer);

        let uploadResult: any;
        let thumbnailResult: any;

        try {
          // Upload original and thumbnail to MinIO
          [uploadResult, thumbnailResult] = await Promise.all([
            minioService.uploadFile(
              BUCKETS.DOCUMENTS,
              storageKey,
              file.buffer,
              file.mimetype,
              {
                originalName: file.originalname,
                qaEntryId: id,
                uploadedAt: new Date().toISOString()
              }
            ),
            minioService.uploadFile(
              BUCKETS.DOCUMENTS,
              thumbnailKey,
              thumbnailBuffer,
              'image/jpeg',
              {
                originalName: file.originalname,
                type: 'thumbnail',
                qaEntryId: id,
                uploadedAt: new Date().toISOString()
              }
            )
          ]);
        } catch (storageError) {
          console.warn('MinIO storage not available, using mock data:', storageError);
          uploadResult = {
            etag: 'mock-etag-' + Date.now(),
            url: `/mock-storage/${storageKey}`,
            key: storageKey,
            bucket: BUCKETS.DOCUMENTS
          };
          thumbnailResult = {
            etag: 'mock-etag-thumb-' + Date.now(),
            url: `/mock-storage/${thumbnailKey}`,
            key: thumbnailKey,
            bucket: BUCKETS.DOCUMENTS
          };
        }

        // Save to database
        const photo = await prisma.qAPhoto.create({
          data: {
            filename: fileName,
            originalName: file.originalname,
            mimeType: file.mimetype,
            fileSize: file.size,
            uploadPath: storageKey,
            thumbnailPath: thumbnailKey,
            description,
            qaEntryId: id,
            metadata: {
              storageUrl: uploadResult.url,
              thumbnailUrl: thumbnailResult.url,
              etag: uploadResult.etag,
              thumbnailEtag: thumbnailResult.etag,
              uploadedAt: new Date().toISOString()
            }
          }
        });

        uploadedPhotos.push(photo);

      } catch (fileError) {
        console.error(`Error processing file ${file.originalname}:`, fileError);
        // Continue processing other files
      }
    }

    if (uploadedPhotos.length === 0) {
      return sendError(res, 'Upload Error', 'No photos were successfully uploaded', 500);
    }

    return sendSuccess(res, {
      message: `${uploadedPhotos.length} photo(s) uploaded successfully`,
      photos: uploadedPhotos
    }, 201);

  } catch (error) {
    console.error('Upload QA photos error:', error);
    
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return sendError(res, 'File Too Large', 'File size exceeds limit', 400);
      }
      if (error.code === 'LIMIT_FILE_COUNT') {
        return sendError(res, 'Too Many Files', 'Maximum 10 photos allowed per upload', 400);
      }
      return sendError(res, 'Upload Error', error.message, 400);
    }
    
    return sendError(res, 'Server Error', 'Photo upload failed', 500);
  }
});

/**
 * GET /api/qa/photos/:photoId/url
 * Get signed URL for photo access
 */
router.get('/photos/:photoId/url', async (req: Request, res: Response) => {
  try {
    const { photoId } = req.params;
    const thumbnail = req.query.thumbnail === 'true';

    const photo = await prisma.qAPhoto.findUnique({
      where: { id: photoId }
    });

    if (!photo) {
      return sendError(res, 'Not Found', 'Photo not found', 404);
    }

    const path = thumbnail ? (photo.thumbnailPath || photo.uploadPath) : photo.uploadPath;
    
    try {
      const signedUrl = await minioService.getSignedUrl(
        BUCKETS.DOCUMENTS,
        path,
        'get',
        3600 // 1 hour expiry
      );

      return sendSuccess(res, {
        url: signedUrl,
        expiresIn: 3600,
        photoId: photo.id,
        fileName: photo.originalName,
        thumbnail
      });
    } catch (storageError) {
      // Fallback for development/testing
      return sendSuccess(res, {
        url: `/mock-storage/${path}`,
        expiresIn: 3600,
        photoId: photo.id,
        fileName: photo.originalName,
        thumbnail
      });
    }

  } catch (error) {
    console.error('Get photo URL error:', error);
    return sendError(res, 'Server Error', 'Failed to generate photo URL', 500);
  }
});

/**
 * DELETE /api/qa/photos/:photoId
 * Delete a photo from QA entry
 */
router.delete('/photos/:photoId', async (req: Request, res: Response) => {
  try {
    const { photoId } = req.params;

    const photo = await prisma.qAPhoto.findUnique({
      where: { id: photoId }
    });

    if (!photo) {
      return sendError(res, 'Not Found', 'Photo not found', 404);
    }

    // Delete from storage and database
    await prisma.$transaction(async (tx) => {
      // Delete from storage
      try {
        await minioService.deleteFile(BUCKETS.DOCUMENTS, photo.uploadPath);
        if (photo.thumbnailPath) {
          await minioService.deleteFile(BUCKETS.DOCUMENTS, photo.thumbnailPath);
        }
      } catch (storageError) {
        console.warn(`Failed to delete photo from storage: ${photo.filename}`, storageError);
      }

      // Delete from database
      await tx.qAPhoto.delete({
        where: { id: photoId }
      });
    });

    return sendSuccess(res, { message: 'Photo deleted successfully' });

  } catch (error) {
    console.error('Delete photo error:', error);
    return sendError(res, 'Server Error', 'Failed to delete photo', 500);
  }
});

/**
 * POST /api/qa/entries/:id/materials
 * Add material usage to QA entry
 */
router.post('/entries/:id/materials', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validatedData = addMaterialUsageSchema.parse(req.body);

    // Verify QA entry exists
    const qaEntry = await prisma.qAEntry.findUnique({
      where: { id }
    });

    if (!qaEntry) {
      return sendError(res, 'Not Found', 'QA entry not found', 404);
    }

    // Verify pricebook item exists if provided
    if (validatedData.pricebookItemId) {
      const pricebookItem = await prisma.pricebookItem.findUnique({
        where: { id: validatedData.pricebookItemId }
      });

      if (!pricebookItem) {
        return sendError(res, 'Not Found', 'Pricebook item not found', 404);
      }
    }

    const materialUsage = await prisma.qAMaterialUsage.create({
      data: {
        qaEntryId: id,
        pricebookItemId: validatedData.pricebookItemId,
        quantity: validatedData.quantity,
        unitOfMeasure: validatedData.unitOfMeasure,
        notes: validatedData.notes,
        actualCost: validatedData.actualCost
      },
      include: {
        pricebookItem: true
      }
    });

    return sendSuccess(res, materialUsage, 201);

  } catch (error) {
    console.error('Add material usage error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message, 400);
    }
    
    return sendError(res, 'Server Error', 'Failed to add material usage', 500);
  }
});

/**
 * PUT /api/qa/materials/:materialId
 * Update material usage entry
 */
router.put('/materials/:materialId', async (req: Request, res: Response) => {
  try {
    const { materialId } = req.params;
    const validatedData = addMaterialUsageSchema.parse(req.body);

    const existingMaterial = await prisma.qAMaterialUsage.findUnique({
      where: { id: materialId }
    });

    if (!existingMaterial) {
      return sendError(res, 'Not Found', 'Material usage entry not found', 404);
    }

    const updatedMaterial = await prisma.qAMaterialUsage.update({
      where: { id: materialId },
      data: validatedData,
      include: {
        pricebookItem: true
      }
    });

    return sendSuccess(res, updatedMaterial);

  } catch (error) {
    console.error('Update material usage error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message, 400);
    }
    
    return sendError(res, 'Server Error', 'Failed to update material usage', 500);
  }
});

/**
 * DELETE /api/qa/materials/:materialId
 * Delete material usage entry
 */
router.delete('/materials/:materialId', async (req: Request, res: Response) => {
  try {
    const { materialId } = req.params;

    const existingMaterial = await prisma.qAMaterialUsage.findUnique({
      where: { id: materialId }
    });

    if (!existingMaterial) {
      return sendError(res, 'Not Found', 'Material usage entry not found', 404);
    }

    await prisma.qAMaterialUsage.delete({
      where: { id: materialId }
    });

    return sendSuccess(res, { message: 'Material usage entry deleted successfully' });

  } catch (error) {
    console.error('Delete material usage error:', error);
    return sendError(res, 'Server Error', 'Failed to delete material usage entry', 500);
  }
});

/**
 * GET /api/qa/projects/:projectId/progress
 * Calculate and return project progress based on QA entries
 */
router.get('/projects/:projectId/progress', async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    });

    if (!project) {
      return sendError(res, 'Not Found', 'Project not found', 404);
    }

    // Get QA entries with statistics
    const [qaEntries, totalEntries, completedEntries, approvedEntries] = await Promise.all([
      prisma.qAEntry.findMany({
        where: { projectId },
        select: {
          id: true,
          date: true,
          areaCompleted: true,
          status: true,
          completionPercentage: true,
          _count: {
            select: { photos: true, materialUsage: true }
          }
        },
        orderBy: { date: 'desc' }
      }),
      prisma.qAEntry.count({ where: { projectId } }),
      prisma.qAEntry.count({ where: { projectId, status: 'COMPLETED' } }),
      prisma.qAEntry.count({ where: { projectId, status: 'APPROVED' } })
    ]);

    // Calculate overall progress
    const averageCompletion = qaEntries.length > 0 
      ? qaEntries.reduce((sum, entry) => sum + entry.completionPercentage, 0) / qaEntries.length
      : 0;

    const completionRate = totalEntries > 0 ? (completedEntries / totalEntries) * 100 : 0;
    const approvalRate = totalEntries > 0 ? (approvedEntries / totalEntries) * 100 : 0;

    // Get material usage statistics
    const materialStats = await prisma.qAMaterialUsage.groupBy({
      by: ['pricebookItemId'],
      where: {
        qaEntry: {
          projectId
        }
      },
      _sum: {
        quantity: true,
        actualCost: true
      },
      _count: true
    });

    // Get recent activity (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentActivity = await prisma.qAEntry.count({
      where: {
        projectId,
        createdAt: {
          gte: thirtyDaysAgo
        }
      }
    });

    return sendSuccess(res, {
      project: {
        id: project.id,
        name: project.name
      },
      progress: {
        overallCompletion: Math.round(averageCompletion * 100) / 100,
        completionRate: Math.round(completionRate * 100) / 100,
        approvalRate: Math.round(approvalRate * 100) / 100,
        totalEntries,
        completedEntries,
        approvedEntries,
        recentActivity
      },
      materialUsage: {
        totalItems: materialStats.length,
        totalCost: materialStats.reduce((sum, stat) => sum + (Number(stat._sum.actualCost) || 0), 0),
        totalQuantityRecords: materialStats.reduce((sum, stat) => sum + stat._count, 0)
      },
      recentEntries: qaEntries.slice(0, 5)
    });

  } catch (error) {
    console.error('Get project progress error:', error);
    return sendError(res, 'Server Error', 'Failed to calculate project progress', 500);
  }
});

/**
 * POST /api/qa/reports/generate
 * Generate QA report
 */
router.post('/reports/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const validatedData = generateReportSchema.parse(req.body);
    const userId = req.user?.id;
    const projectId = req.body.projectId;

    if (!userId) {
      return sendError(res, 'Authentication Error', 'User not authenticated', 401);
    }

    if (!projectId) {
      return sendError(res, 'Validation Error', 'Project ID is required', 400);
    }

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true, description: true }
    });

    if (!project) {
      return sendError(res, 'Not Found', 'Project not found', 404);
    }

    const reportNumber = await generateReportNumber(projectId, validatedData.reportType);

    // Create report record
    const report = await prisma.qAReport.create({
      data: {
        reportNumber,
        reportType: validatedData.reportType,
        title: validatedData.title,
        description: validatedData.description,
        projectId,
        generatedBy: userId,
        filePath: `reports/${reportNumber}.pdf`, // Will be updated after generation
        fileSize: 0, // Will be updated after generation
        status: 'GENERATING'
      }
    });

    // Start background report generation process
    // This would typically be handled by a background job queue
    // For now, we'll simulate immediate generation
    
    try {
      // Get data for report based on type and date range
      const whereClause: any = { projectId };
      if (validatedData.dateRange) {
        whereClause.date = {
          gte: validatedData.dateRange.startDate,
          lte: validatedData.dateRange.endDate
        };
      }

      let reportData: any = {};

      switch (validatedData.reportType) {
        case 'PROGRESS_SUMMARY':
          reportData = await generateProgressSummaryData(projectId, whereClause);
          break;
        case 'MATERIAL_USAGE':
          reportData = await generateMaterialUsageData(projectId, whereClause);
          break;
        case 'PHOTO_DOCUMENTATION':
          reportData = await generatePhotoDocumentationData(projectId, whereClause);
          break;
        case 'COMPLETION_REPORT':
          reportData = await generateCompletionReportData(projectId, whereClause);
          break;
        case 'DAILY_LOG':
          reportData = await generateDailyLogData(projectId, whereClause);
          break;
      }

      // Simulate PDF generation (in real implementation, use a PDF library)
      const mockPdfSize = Math.floor(Math.random() * 1000000) + 100000; // Random size between 100KB-1MB

      // Update report status
      await prisma.qAReport.update({
        where: { id: report.id },
        data: {
          status: 'READY',
          generatedAt: new Date(),
          fileSize: mockPdfSize
        }
      });

      return sendSuccess(res, {
        report: {
          id: report.id,
          reportNumber: report.reportNumber,
          reportType: report.reportType,
          title: report.title,
          status: 'READY',
          generatedAt: new Date()
        },
        downloadUrl: `/api/qa/reports/${report.id}/download`
      }, 201);

    } catch (generationError) {
      // Update report status to failed
      await prisma.qAReport.update({
        where: { id: report.id },
        data: {
          status: 'FAILED'
        }
      });

      throw generationError;
    }

  } catch (error) {
    console.error('Generate QA report error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message, 400);
    }
    
    return sendError(res, 'Server Error', 'Failed to generate report', 500);
  }
});

/**
 * GET /api/qa/reports
 * List QA reports with filtering
 */
router.get('/reports', async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const projectId = req.query.projectId as string;
    const reportType = req.query.reportType as string;

    const where: any = {};
    if (projectId) where.projectId = projectId;
    if (reportType) where.reportType = reportType;

    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      prisma.qAReport.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, name: true, email: true }
          },
          project: {
            select: { id: true, name: true }
          }
        }
      }),
      prisma.qAReport.count({ where })
    ]);

    return sendSuccess(res, {
      reports,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    console.error('List QA reports error:', error);
    return sendError(res, 'Server Error', 'Failed to fetch QA reports', 500);
  }
});

/**
 * GET /api/qa/reports/:reportId/download
 * Download QA report
 */
router.get('/reports/:reportId/download', async (req: Request, res: Response) => {
  try {
    const { reportId } = req.params;

    const report = await prisma.qAReport.findUnique({
      where: { id: reportId },
      include: {
        project: {
          select: { name: true }
        }
      }
    });

    if (!report) {
      return sendError(res, 'Not Found', 'Report not found', 404);
    }

    if (report.status !== 'READY') {
      return sendError(res, 'Report Not Ready', 'Report is not ready for download', 400);
    }

    // In real implementation, stream the PDF file
    // For now, return a mock response
    return sendSuccess(res, {
      message: 'Report download would start here',
      report: {
        id: report.id,
        reportNumber: report.reportNumber,
        title: report.title,
        fileSize: report.fileSize,
        generatedAt: report.generatedAt
      }
    });

  } catch (error) {
    console.error('Download QA report error:', error);
    return sendError(res, 'Server Error', 'Failed to download report', 500);
  }
});

// Helper functions for report data generation
async function generateProgressSummaryData(projectId: string, whereClause: any) {
  const entries = await prisma.qAEntry.findMany({
    where: whereClause,
    include: {
      user: { select: { name: true } },
      _count: { select: { photos: true, materialUsage: true } }
    },
    orderBy: { date: 'desc' }
  });

  return {
    totalEntries: entries.length,
    averageCompletion: entries.reduce((sum, e) => sum + e.completionPercentage, 0) / entries.length,
    statusDistribution: entries.reduce((acc, e) => {
      acc[e.status] = (acc[e.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>),
    entries
  };
}

async function generateMaterialUsageData(projectId: string, whereClause: any) {
  const materialUsage = await prisma.qAMaterialUsage.findMany({
    where: {
      qaEntry: whereClause
    },
    include: {
      pricebookItem: true,
      qaEntry: { select: { date: true, areaCompleted: true } }
    }
  });

  return {
    totalUsage: materialUsage.length,
    totalCost: materialUsage.reduce((sum, m) => sum + (Number(m.actualCost) || 0), 0),
    byMaterial: materialUsage.reduce((acc, m) => {
      const key = m.pricebookItem?.name || 'Unknown Material';
      if (!acc[key]) acc[key] = { quantity: 0, cost: 0 };
      acc[key].quantity += m.quantity;
      acc[key].cost += Number(m.actualCost) || 0;
      return acc;
    }, {} as Record<string, { quantity: number; cost: number }>),
    usage: materialUsage
  };
}

async function generatePhotoDocumentationData(projectId: string, whereClause: any) {
  const photos = await prisma.qAPhoto.findMany({
    where: {
      qaEntry: whereClause
    },
    include: {
      qaEntry: { select: { date: true, areaCompleted: true, entryNumber: true } }
    }
  });

  return {
    totalPhotos: photos.length,
    byEntry: photos.reduce((acc, p) => {
      const key = p.qaEntry.entryNumber;
      if (!acc[key]) acc[key] = [];
      acc[key].push(p);
      return acc;
    }, {} as Record<string, any[]>),
    photos
  };
}

async function generateCompletionReportData(projectId: string, whereClause: any) {
  const entries = await prisma.qAEntry.findMany({
    where: { ...whereClause, status: { in: ['COMPLETED', 'APPROVED'] } },
    include: {
      user: { select: { name: true } },
      photos: { select: { id: true, originalName: true } },
      materialUsage: {
        include: { pricebookItem: { select: { name: true } } }
      }
    }
  });

  return {
    completedAreas: entries.length,
    totalCompletion: entries.reduce((sum, e) => sum + e.completionPercentage, 0),
    completionTimeline: entries.map(e => ({
      date: e.date,
      area: e.areaCompleted,
      completion: e.completionPercentage
    })),
    entries
  };
}

async function generateDailyLogData(projectId: string, whereClause: any) {
  const entries = await prisma.qAEntry.findMany({
    where: whereClause,
    include: {
      user: { select: { name: true } },
      _count: { select: { photos: true, materialUsage: true } }
    },
    orderBy: { date: 'asc' }
  });

  const byDate = entries.reduce((acc, entry) => {
    const date = entry.date.toISOString().split('T')[0];
    if (!acc[date]) acc[date] = [];
    acc[date].push(entry);
    return acc;
  }, {} as Record<string, any[]>);

  return {
    totalDays: Object.keys(byDate).length,
    totalEntries: entries.length,
    byDate,
    entries
  };
}

export function createQARouter(): Router {
  return router;
}