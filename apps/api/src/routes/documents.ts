import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { uploadFile, getFileUrl, deleteFile, downloadFile, getFileMetadata, listFiles, BUCKETS, testMinIOConnection, getMinIOStatus, getBucketStats } from '../lib/minio';
import { generateDocumentPreviews, createDocumentVersion, checkDocumentAccess, grantDocumentAccess, revokeDocumentAccess, validateDocumentIntegrity, getDocumentStorageStats, DocumentMetadata } from '../lib/document-storage';
import { publishMessage, QUEUES } from '../lib/rabbitmq';
import { handleApiError, sendError } from '../lib/api-response';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// File upload validation
const uploadSchema = z.object({
  projectId: z.string().cuid()
});

// Document version schema
const versionSchema = z.object({
  documentId: z.string().cuid(),
  versionNumber: z.number().min(1),
  changelog: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

// Access control schema
const accessControlSchema = z.object({
  documentId: z.string().cuid(),
  userId: z.string().cuid().optional(),
  role: z.enum(['READ', 'write', 'admin']).optional(),
  permissions: z.array(z.enum(['view', 'download', 'edit', 'delete', 'share'])).optional(),
  expiresAt: z.string().datetime().optional()
});

// Room update schema
const roomUpdateSchema = z.object({
  documentId: z.string().cuid(),
  rooms: z.array(z.object({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    area: z.number().nonnegative(),
    points: z.array(z.object({
      x: z.number(),
      y: z.number()
    })),
    confidence: z.number().optional(),
    color: z.string().optional(),
    metadata: z.record(z.string(), z.any()).optional()
  })),
  objects: z.array(z.object({
    id: z.string(),
    type: z.enum(['door', 'window', 'fixture', 'stairs', 'elevator']),
    bbox: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number().nonnegative(),
      height: z.number().nonnegative()
    }),
    confidence: z.number().optional(),
    metadata: z.record(z.string(), z.any()).optional()
  })),
  timestamp: z.number()
});

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit
    files: 1 // Single file upload
  },
  fileFilter: (req, file, cb) => {
    // Allow PDF and image files
    const allowedTypes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/gif',
      'image/webp',
      'image/bmp',
      'image/tiff'
    ];
    
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF and image files are allowed'));
    }
  }
});

/**
 * Upload document directly
 * POST /api/documents/upload
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const { projectId } = req.body;
    const file = req.file;

    // Validate request
    const validation = uploadSchema.safeParse({ projectId });
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid project ID format',
        status: 400
      });
    }

    if (!file) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'No file provided',
        status: 400
      });
    }

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: projectId }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    // Generate unique object name
    const timestamp = Date.now();
    const objectName = `${projectId}/${timestamp}-${file.originalname}`;

    // Generate file hash for integrity
    const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');

    // Upload to MinIO
    console.log(`Uploading file to MinIO: ${objectName}`);
    await uploadFile(
      BUCKETS.DOCUMENTS,
      objectName,
      file.buffer,
      {
        'Content-Type': file.mimetype,
        'Original-Name': file.originalname,
        'Project-Id': projectId,
        'File-Hash': fileHash
      }
    );

    // Save document record to database
    const document = await prisma.document.create({
      data: {
        projectId,
        filename: objectName,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        status: 'PENDING',
        uploadPath: `${BUCKETS.DOCUMENTS}/${objectName}`,
        metadata: {
          uploadedAt: new Date().toISOString(),
          originalSize: file.size,
          bucket: BUCKETS.DOCUMENTS,
          fileHash
        }
      }
    });

    // Generate previews for image files
    if (file.mimetype.startsWith('image/')) {
      try {
        const previews = await generateDocumentPreviews(document.id, file.buffer, file.mimetype);
        
        // Update document with preview paths
        await prisma.document.update({
          where: { id: document.id },
          data: {
            metadata: {
              ...(document.metadata as any),
              ...previews
            }
          }
        });
      } catch (previewError) {
        console.error('Failed to generate previews (non-fatal):', previewError);
      }
    }

    // Publish message to processing queue
    try {
      await publishMessage(QUEUES.PDF_UPLOADED, {
        documentId: document.id,
        projectId,
        path: objectName,
        bucket: BUCKETS.DOCUMENTS,
        originalName: file.originalname,
        fileSize: file.size
      });
      console.log(`Published processing message for document ${document.id}`);
    } catch (queueError) {
      console.error('Failed to publish to queue (non-fatal):', queueError);
      // Update document status to indicate queue issue
      await prisma.document.update({
        where: { id: document.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...document.metadata as any,
            queueError: queueError.message,
            failedAt: new Date().toISOString()
          }
        }
      });
    }

    res.status(201).json({
      id: document.id,
      projectId: document.projectId,
      filename: document.filename,
      originalName: document.originalName,
      mimeType: document.mimeType,
      fileSize: document.fileSize,
      status: document.status,
      uploadPath: document.uploadPath,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt
    });

  } catch (error) {
    console.error('Document upload error:', error);
    handleApiError(error, res);
  }
});

/**
 * Upload document for a project
 * POST /api/projects/:projectId/documents
 */
router.post('/projects/:projectId/documents', upload.single('file'), async (req, res) => {
  try {
    const { projectId } = req.params;
    const file = req.file;

    // Validate request
    const validation = uploadSchema.safeParse({ projectId });
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid project ID format',
        status: 400
      });
    }

    if (!file) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'No file provided',
        status: 400
      });
    }

    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: projectId }
    });

    if (!project) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Project not found',
        status: 404
      });
    }

    // Generate unique object name
    const timestamp = Date.now();
    const objectName = `${projectId}/${timestamp}-${file.originalname}`;

    // Upload to MinIO
    console.log(`Uploading file to MinIO: ${objectName}`);
    await uploadFile(
      BUCKETS.DOCUMENTS,
      objectName,
      file.buffer,
      {
        'Content-Type': file.mimetype,
        'Original-Name': file.originalname,
        'Project-Id': projectId
      }
    );

    // Save document record to database
    const document = await prisma.document.create({
      data: {
        projectId,
        filename: objectName,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        status: 'PENDING',
        uploadPath: `${BUCKETS.DOCUMENTS}/${objectName}`,
        metadata: {
          uploadedAt: new Date().toISOString(),
          originalSize: file.size,
          bucket: BUCKETS.DOCUMENTS
        }
      }
    });

    // Publish message to processing queue
    try {
      await publishMessage(QUEUES.PDF_UPLOADED, {
        documentId: document.id,
        projectId,
        path: objectName,
        bucket: BUCKETS.DOCUMENTS,
        originalName: file.originalname,
        fileSize: file.size
      });
      console.log(`Published processing message for document ${document.id}`);
    } catch (queueError) {
      console.error('Failed to publish to queue (non-fatal):', queueError);
      // Update document status to indicate queue issue
      await prisma.document.update({
        where: { id: document.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...document.metadata as any,
            queueError: queueError.message,
            failedAt: new Date().toISOString()
          }
        }
      });
    }

    res.status(201).json({
      id: document.id,
      projectId: document.projectId,
      filename: document.filename,
      originalName: document.originalName,
      mimeType: document.mimeType,
      fileSize: document.fileSize,
      status: document.status,
      uploadPath: document.uploadPath,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt
    });

  } catch (error) {
    console.error('Document upload error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get document by ID
 * GET /api/documents/:id
 */
router.get('/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            status: true
          }
        }
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Document Not Found',
        message: 'The requested document does not exist or has been deleted',
        details: `Document ID: ${id}`,
        documentId: id,
        suggestions: [
          'Verify the document ID is correct',
          'Check if the document was moved to a different project',
          'Contact support if you believe this is an error'
        ],
        status: 404,
        timestamp: new Date().toISOString()
      });
    }

    // Enhance response with additional metadata
    res.json({
      ...document,
      meta: {
        retrievedAt: new Date().toISOString(),
        hasProject: !!document.project,
        fileExists: true, // We assume file exists if document record exists
        canProcess: document.status !== 'FAILED'
      }
    });

  } catch (error) {
    console.error('Get document error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get all documents for a project
 * GET /api/projects/:projectId/documents
 */
router.get('/projects/:projectId/documents', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { status } = req.query;

    // Build where clause
    const where: any = { projectId };
    if (status && typeof status === 'string') {
      where.status = status;
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: {
        createdAt: 'desc'
      },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        fileSize: true,
        status: true,
        uploadPath: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json(documents);

  } catch (error) {
    console.error('Get project documents error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get presigned URL for document download
 * GET /api/documents/:id/download
 */
router.get('/documents/:id/download', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Generate presigned URL (valid for 1 hour)
    const downloadUrl = await getFileUrl(
      BUCKETS.DOCUMENTS,
      document.filename,
      3600 // 1 hour
    );

    res.json({
      downloadUrl,
      filename: document.originalName,
      mimeType: document.mimeType,
      fileSize: document.fileSize,
      expiresIn: 3600
    });

  } catch (error) {
    console.error('Document download error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update document status (used by AI processing pipeline)
 * PUT /api/documents/:id/status
 */
router.put('/documents/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, metadata } = req.body;

    // Validate status
    const validStatuses = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid status value',
        status: 400
      });
    }

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Update document
    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        status,
        metadata: metadata ? {
          ...(document.metadata as any || {}),
          ...metadata,
          lastStatusUpdate: new Date().toISOString()
        } : document.metadata,
        updatedAt: new Date()
      }
    });

    res.json({
      id: updatedDocument.id,
      status: updatedDocument.status,
      metadata: updatedDocument.metadata,
      updatedAt: updatedDocument.updatedAt
    });

  } catch (error) {
    console.error('Update document status error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get processed document image
 * GET /api/documents/:id/image
 */
router.get('/documents/:id/image', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Check if document has been processed and has an image
    const metadata = document.metadata as any;
    if (!metadata?.processedImagePath) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Processed image not available',
        status: 404
      });
    }

    try {
      // Generate presigned URL for the processed image
      const imageUrl = await getFileUrl(
        BUCKETS.DOCUMENTS,
        metadata.processedImagePath,
        3600 // 1 hour
      );

      // Redirect to the presigned URL
      res.redirect(imageUrl);
    } catch (minioError) {
      console.error('Failed to get image from MinIO:', minioError);
      return res.status(404).json({
        error: 'Not Found',
        message: 'Image file not found in storage',
        status: 404
      });
    }

  } catch (error) {
    console.error('Get document image error:', error);
    handleApiError(error, res);
  }
});

/**
 * Delete document
 * DELETE /api/documents/:id
 */
router.delete('/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Delete from MinIO
    try {
      await deleteFile(BUCKETS.DOCUMENTS, document.filename);
      console.log(`Deleted file from MinIO: ${document.filename}`);
    } catch (minioError) {
      console.error('Failed to delete from MinIO (continuing with DB delete):', minioError);
    }

    // Delete from database
    await prisma.document.delete({
      where: { id }
    });

    res.json({
      message: 'Document deleted successfully',
      id
    });

  } catch (error) {
    console.error('Delete document error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update document room data
 * PUT /api/documents/:id/rooms
 */
router.put('/documents/:id/rooms', async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;

    // Validate request body
    const validation = roomUpdateSchema.safeParse(body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', '),
        status: 400
      });
    }

    const { rooms, objects, timestamp } = validation.data;

    // Check if document exists
    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Update document with room data
    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          aiResults: {
            roomCount: rooms.length,
            totalArea: rooms.reduce((sum, room) => sum + room.area, 0),
            confidence: rooms.length > 0 ? rooms.reduce((sum, room) => sum + (room.confidence || 0), 0) / rooms.length : 0,
            rooms: rooms,
            objects: objects,
            lastUpdated: new Date(timestamp).toISOString()
          }
        },
        updatedAt: new Date()
      }
    });

    res.json({
      message: 'Room data updated successfully',
      document: updatedDocument
    });

  } catch (error) {
    console.error('Update document rooms error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get AI processed results for document
 * GET /api/documents/:id/processed
 */
router.get('/documents/:id/processed', async (req, res) => {
  try {
    const { id } = req.params;
    const { includeImage = false } = req.query;

    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Check if document has been processed
    if (document.status !== 'COMPLETED' && document.status !== 'PROCESSING') {
      return res.status(202).json({
        documentId: document.id,
        documentName: document.originalName,
        status: document.status,
        message: 'Document has not been processed yet',
        processingStatus: document.status
      });
    }

    const metadata = document.metadata as any;
    const aiResults = metadata?.aiResults || metadata?.analysisResults;

    if (!aiResults && document.status === 'COMPLETED') {
      return res.status(404).json({
        error: 'Not Found',
        message: 'AI processing results not available',
        status: 404
      });
    }

    // Transform rooms data to match FloorPlanEditor interface
    const transformedRooms = (aiResults?.rooms || []).map((room: any) => ({
      id: room.id || `room_${Date.now()}_${Math.random()}`,
      name: room.name || `Room ${room.room_type || 'Unknown'}`,
      type: room.room_type || room.type || 'OTHER',
      area: room.area_m2 || room.area || 0,
      points: room.polygon || room.points || [],
      confidence: room.confidence || 0,
      color: getRoomTypeColor(room.room_type || room.type),
      metadata: {
        originalDetection: room,
        aiGenerated: true,
        processingStage: 'room_detection'
      }
    }));

    // Transform objects data to match FloorPlanEditor interface
    const transformedObjects = (aiResults?.objects || []).map((obj: any) => ({
      id: obj.id || `obj_${Date.now()}_${Math.random()}`,
      type: obj.type || obj.object_type || 'fixture',
      bbox: obj.bbox || {
        x: obj.x || 0,
        y: obj.y || 0,
        width: obj.width || 10,
        height: obj.height || 10
      },
      confidence: obj.confidence || 0,
      metadata: {
        originalDetection: obj,
        aiGenerated: true,
        processingStage: 'object_detection'
      }
    }));

    // Prepare response data
    const responseData: any = {
      documentId: document.id,
      documentName: document.originalName,
      projectId: document.projectId,
      projectName: document.project?.name,
      status: document.status,
      processedAt: aiResults?.lastUpdated || document.updatedAt,
      results: {
        rooms: transformedRooms,
        objects: transformedObjects,
        materials: aiResults?.detectedMaterials || [],
        roomCount: transformedRooms.length,
        totalArea: transformedRooms.reduce((sum: number, room: any) => sum + room.area, 0),
        confidence: aiResults?.confidence || 0,
        dimensions: aiResults?.dimensions,
        scale: aiResults?.scale,
        annotations: aiResults?.annotations || []
      },
      metadata: {
        processingTime: aiResults?.processingTime,
        aiModel: aiResults?.aiModel,
        version: aiResults?.version || '1.0',
        pipeline: aiResults?.pipeline || ['preprocessor', 'room_detector', 'object_detector', 'result_processor']
      }
    };

    // Add processed image URL if available and requested
    if (metadata?.processedImagePath) {
      try {
        const processedImageUrl = await getFileUrl(
          BUCKETS.DOCUMENTS,
          metadata.processedImagePath,
          3600 // 1 hour
        );
        responseData.processedImageUrl = processedImageUrl;
        responseData.results.processedImagePath = metadata.processedImagePath;
      } catch (imageError) {
        console.warn('Failed to generate processed image URL:', imageError);
        responseData.processedImageUrl = null;
      }
    }

    // Add original image URL for comparison if requested
    if (includeImage === 'true') {
      try {
        const originalImageUrl = await getFileUrl(
          BUCKETS.DOCUMENTS,
          document.filename,
          3600
        );
        responseData.originalImageUrl = originalImageUrl;
        responseData.backgroundImageUrl = originalImageUrl; // For FloorPlanEditor compatibility
      } catch (originalError) {
        console.warn('Failed to generate original image URL:', originalError);
      }
    }

    res.json(responseData);

  } catch (error) {
    console.error('Get processed results error:', error);
    handleApiError(error, res);
  }
});

// Helper function for room type colors (matching FloorPlanEditor)
function getRoomTypeColor(type: string): string {
  const colors: Record<string, string> = {
    'LIVING_ROOM': '#4CAF50',
    'BEDROOM': '#2196F3', 
    'KITCHEN': '#FF9800',
    'BATHROOM': '#9C27B0',
    'HALLWAY': '#607D8B',
    'OTHER': '#795548',
    // Additional mappings for AI detection results
    'living_room': '#4CAF50',
    'bedroom': '#2196F3',
    'kitchen': '#FF9800', 
    'bathroom': '#9C27B0',
    'hallway': '#607D8B',
    'corridor': '#607D8B',
    'dining_room': '#FF5722',
    'office': '#3F51B5'
  };
  return colors[type] || colors['OTHER'];
}

/**
 * Get document room data
 * GET /api/documents/:id/rooms
 */
router.get('/documents/:id/rooms', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if document exists
    const document = await prisma.document.findUnique({
      where: { id },
      select: {
        id: true,
        filename: true,
        originalName: true,
        metadata: true,
        status: true,
        updatedAt: true
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const aiResults = metadata?.aiResults;

    res.json({
      documentId: document.id,
      documentName: document.originalName,
      status: document.status,
      rooms: aiResults?.rooms || [],
      objects: aiResults?.objects || [],
      roomCount: aiResults?.roomCount || 0,
      totalArea: aiResults?.totalArea || 0,
      confidence: aiResults?.confidence || 0,
      lastUpdated: aiResults?.lastUpdated || document.updatedAt
    });

  } catch (error) {
    console.error('Get document rooms error:', error);
    handleApiError(error, res);
  }
});

/**
 * Generate document preview/thumbnail
 * GET /api/documents/:id/preview
 */
router.get('/documents/:id/preview', async (req, res) => {
  try {
    const { id } = req.params;
    const { size = 'medium' } = req.query;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Check if preview already exists
    const metadata = document.metadata as any;
    const previewKey = `preview_${size}`;
    
    if (metadata?.[previewKey]) {
      // Return existing preview
      const previewUrl = await getFileUrl(
        BUCKETS.PROCESSED_IMAGES,
        metadata[previewKey],
        3600
      );
      return res.redirect(previewUrl);
    }

    // Generate preview if document is an image or PDF
    if (document.mimeType.startsWith('image/')) {
      // Download original image
      const originalBuffer = await downloadFile(BUCKETS.DOCUMENTS, document.filename);
      
      // Generate preview with Sharp
      const sizes = {
        small: { width: 150, height: 200 },
        medium: { width: 300, height: 400 },
        large: { width: 600, height: 800 }
      };
      
      const targetSize = sizes[size as keyof typeof sizes] || sizes.medium;
      
      const previewBuffer = await sharp(originalBuffer)
        .resize(targetSize.width, targetSize.height, { 
          fit: 'inside',
          withoutEnlargement: true 
        })
        .jpeg({ quality: 85 })
        .toBuffer();

      // Save preview to storage
      const previewFilename = `${document.id}_preview_${size}.jpg`;
      await uploadFile(
        BUCKETS.PROCESSED_IMAGES,
        previewFilename,
        previewBuffer,
        {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=86400'
        }
      );

      // Update document metadata
      await prisma.document.update({
        where: { id },
        data: {
          metadata: {
            ...(document.metadata as any || {}),
            [previewKey]: previewFilename
          }
        }
      });

      // Return preview
      const previewUrl = await getFileUrl(
        BUCKETS.PROCESSED_IMAGES,
        previewFilename,
        3600
      );
      res.redirect(previewUrl);
    } else {
      // For PDFs, check if AI processing generated a preview
      if (metadata?.processedImagePath) {
        const imageUrl = await getFileUrl(
          BUCKETS.DOCUMENTS,
          metadata.processedImagePath,
          3600
        );
        return res.redirect(imageUrl);
      } else {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Preview not available - document not processed yet',
          status: 404
        });
      }
    }

  } catch (error) {
    console.error('Generate preview error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get document versions
 * GET /api/documents/:id/versions
 */
router.get('/documents/:id/versions', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Get version history from metadata
    const metadata = document.metadata as any;
    const versions = metadata?.versions || [];

    // Add current version if not in history
    const currentVersion = {
      version: metadata?.currentVersion || 1,
      filename: document.filename,
      uploadedAt: document.createdAt,
      fileSize: document.fileSize,
      isCurrent: true,
      changelog: 'Initial version'
    };

    const allVersions = [...versions, currentVersion]
      .sort((a, b) => b.version - a.version);

    res.json({
      documentId: document.id,
      currentVersion: metadata?.currentVersion || 1,
      totalVersions: allVersions.length,
      versions: allVersions
    });

  } catch (error) {
    console.error('Get document versions error:', error);
    handleApiError(error, res);
  }
});

/**
 * Upload new document version
 * POST /api/documents/:id/versions
 */
router.post('/documents/:id/versions', upload.single('file'), async (req, res) => {
  try {
    const { id } = req.params;
    const { changelog } = req.body;
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'No file provided',
        status: 400
      });
    }

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Get current version info
    const metadata = document.metadata as any;
    const currentVersion = metadata?.currentVersion || 1;
    const newVersion = currentVersion + 1;

    // Generate new filename for version
    const timestamp = Date.now();
    const objectName = `${document.projectId}/${timestamp}-v${newVersion}-${file.originalname}`;

    // Upload new version
    await uploadFile(
      BUCKETS.DOCUMENTS,
      objectName,
      file.buffer,
      {
        'Content-Type': file.mimetype,
        'Original-Name': file.originalname,
        'Version': newVersion.toString(),
        'Document-Id': document.id
      }
    );

    // Archive current version
    const versions = metadata?.versions || [];
    versions.push({
      version: currentVersion,
      filename: document.filename,
      uploadedAt: document.createdAt,
      fileSize: document.fileSize,
      changelog: metadata?.changelog || 'Previous version',
      archivedAt: new Date().toISOString()
    });

    // Update document with new version
    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        filename: objectName,
        originalName: file.originalname,
        fileSize: file.size,
        mimeType: file.mimetype,
        status: 'PENDING', // Reset status for reprocessing
        metadata: {
          ...metadata,
          currentVersion: newVersion,
          changelog: changelog || `Version ${newVersion}`,
          versions,
          lastVersionUpload: new Date().toISOString()
        },
        updatedAt: new Date()
      }
    });

    // Trigger reprocessing
    try {
      await publishMessage(QUEUES.PDF_UPLOADED, {
        documentId: document.id,
        projectId: document.projectId,
        path: objectName,
        bucket: BUCKETS.DOCUMENTS,
        originalName: file.originalname,
        fileSize: file.size,
        version: newVersion
      });
    } catch (queueError) {
      console.error('Failed to publish reprocessing message:', queueError);
    }

    res.status(201).json({
      message: 'New version uploaded successfully',
      document: updatedDocument,
      version: newVersion
    });

  } catch (error) {
    console.error('Upload document version error:', error);
    handleApiError(error, res);
  }
});

/**
 * Download specific document version
 * GET /api/documents/:id/versions/:version/download
 */
router.get('/documents/:id/versions/:version/download', async (req, res) => {
  try {
    const { id, version } = req.params;
    const versionNumber = parseInt(version);

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const currentVersion = metadata?.currentVersion || 1;
    
    let filename: string;
    let originalName: string;
    
    if (versionNumber === currentVersion) {
      // Current version
      filename = document.filename;
      originalName = document.originalName;
    } else {
      // Historical version
      const versions = metadata?.versions || [];
      const requestedVersion = versions.find((v: any) => v.version === versionNumber);
      
      if (!requestedVersion) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Version not found',
          status: 404
        });
      }
      
      filename = requestedVersion.filename;
      originalName = requestedVersion.originalName || `${document.originalName} (v${versionNumber})`;
    }

    // Generate download URL
    const downloadUrl = await getFileUrl(
      BUCKETS.DOCUMENTS,
      filename,
      3600
    );

    res.json({
      downloadUrl,
      filename: originalName,
      version: versionNumber,
      expiresIn: 3600
    });

  } catch (error) {
    console.error('Download document version error:', error);
    handleApiError(error, res);
  }
});

/**
 * Set document access permissions
 * POST /api/documents/:id/access
 */
router.post('/documents/:id/access', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, permissions, expiresAt, role } = req.body;

    // Validate access control data
    const validation = accessControlSchema.safeParse({
      documentId: id,
      userId,
      permissions,
      expiresAt,
      role
    });

    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', '),
        status: 400
      });
    }

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Update access control in metadata
    const metadata = document.metadata as any;
    const accessControl = metadata?.accessControl || {};
    
    if (userId) {
      accessControl[userId] = {
        permissions: permissions || ['view'],
        role: role || 'read',
        grantedAt: new Date().toISOString(),
        expiresAt
      };
    }

    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          accessControl,
          lastAccessUpdate: new Date().toISOString()
        },
        updatedAt: new Date()
      }
    });

    res.json({
      message: 'Access permissions updated',
      documentId: id,
      accessControl: updatedDocument.metadata
    });

  } catch (error) {
    console.error('Set document access error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get document access permissions
 * GET /api/documents/:id/access
 */
router.get('/documents/:id/access', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const accessControl = metadata?.accessControl || {};

    // Clean up expired permissions
    const now = new Date();
    const activePermissions: any = {};
    
    for (const [userId, access] of Object.entries(accessControl)) {
      const accessData = access as any;
      if (!accessData.expiresAt || new Date(accessData.expiresAt) > now) {
        activePermissions[userId] = accessData;
      }
    }

    res.json({
      documentId: id,
      accessControl: activePermissions,
      hasExpiredPermissions: Object.keys(accessControl).length > Object.keys(activePermissions).length
    });

  } catch (error) {
    console.error('Get document access error:', error);
    handleApiError(error, res);
  }
});

/**
 * Bulk document operations
 * POST /api/documents/bulk
 */
router.post('/documents/bulk', async (req, res) => {
  try {
    const { action, documentIds, data } = req.body;

    if (!action || !Array.isArray(documentIds) || documentIds.length === 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Action and documentIds are required',
        status: 400
      });
    }

    const results: any[] = [];
    const errors: any[] = [];

    for (const documentId of documentIds) {
      try {
        switch (action) {
          case 'delete':
            const document = await prisma.document.findUnique({
              where: { id: documentId }
            });
            
            if (document) {
              // Delete from MinIO
              try {
                await deleteFile(BUCKETS.DOCUMENTS, document.filename);
              } catch (minioError) {
                console.error(`MinIO delete failed for ${documentId}:`, minioError);
              }
              
              // Delete from database
              await prisma.document.delete({
                where: { id: documentId }
              });
              
              results.push({ id: documentId, status: 'deleted' });
            } else {
              errors.push({ id: documentId, error: 'Document not found' });
            }
            break;
            
          case 'reprocess':
            const docToReprocess = await prisma.document.findUnique({
              where: { id: documentId }
            });
            
            if (docToReprocess) {
              // Reset status and trigger reprocessing
              await prisma.document.update({
                where: { id: documentId },
                data: {
                  status: 'PENDING',
                  metadata: {
                    ...(docToReprocess.metadata as any || {}),
                    reprocessedAt: new Date().toISOString()
                  }
                }
              });
              
              // Publish to queue
              try {
                await publishMessage(QUEUES.PDF_UPLOADED, {
                  documentId,
                  projectId: docToReprocess.projectId,
                  path: docToReprocess.filename,
                  bucket: BUCKETS.DOCUMENTS,
                  originalName: docToReprocess.originalName,
                  fileSize: docToReprocess.fileSize,
                  isReprocess: true
                });
              } catch (queueError) {
                console.error(`Queue publish failed for ${documentId}:`, queueError);
              }
              
              results.push({ id: documentId, status: 'reprocessing' });
            } else {
              errors.push({ id: documentId, error: 'Document not found' });
            }
            break;
            
          case 'updateMetadata':
            if (data && typeof data === 'object') {
              const docToUpdate = await prisma.document.findUnique({
                where: { id: documentId }
              });
              
              if (docToUpdate) {
                await prisma.document.update({
                  where: { id: documentId },
                  data: {
                    metadata: {
                      ...(docToUpdate.metadata as any || {}),
                      ...data,
                      bulkUpdatedAt: new Date().toISOString()
                    },
                    updatedAt: new Date()
                  }
                });
                
                results.push({ id: documentId, status: 'updated' });
              } else {
                errors.push({ id: documentId, error: 'Document not found' });
              }
            } else {
              errors.push({ id: documentId, error: 'Invalid metadata provided' });
            }
            break;
            
          default:
            errors.push({ id: documentId, error: 'Unknown action' });
        }
      } catch (error) {
        errors.push({ 
          id: documentId, 
          error: error instanceof Error ? error.message : 'Unknown error' 
        });
      }
    }

    res.json({
      message: `Bulk operation '${action}' completed`,
      results,
      errors,
      summary: {
        total: documentIds.length,
        successful: results.length,
        failed: errors.length
      }
    });

  } catch (error) {
    console.error('Bulk document operation error:', error);
    handleApiError(error, res);
  }
});

/**
 * Verify document integrity
 * GET /api/documents/:id/verify
 */
router.get('/documents/:id/verify', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    const verificationResult = await validateDocumentIntegrity(id);

    res.json({
      documentId: id,
      filename: document.originalName,
      integrity: verificationResult,
      verifiedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error('Document verification error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get document storage statistics
 * GET /api/documents/storage/stats
 */
router.get('/storage/stats', async (req, res) => {
  try {
    const stats = await getDocumentStorageStats();

    // Get additional MinIO statistics
    let minioStats = {
      totalSize: 0,
      fileCount: 0,
      avgStoragePerFile: 0,
      bucketExists: false,
      lastChecked: new Date().toISOString()
    };
    
    try {
      const files = await listFiles(BUCKETS.DOCUMENTS);
      minioStats.totalSize = files.reduce((sum, file) => sum + file.size, 0);
      minioStats.fileCount = files.length;
      minioStats.avgStoragePerFile = files.length > 0 ? Math.round(minioStats.totalSize / files.length) : 0;
      minioStats.bucketExists = true;
    } catch (minioError) {
      console.error('Failed to get MinIO statistics:', minioError);
      minioStats.bucketExists = false;
    }

    res.json({
      database: {
        totalDocuments: stats.totalDocuments,
        totalSize: stats.totalSize,
        avgSize: Math.round(stats.avgSize),
        statusBreakdown: stats.byStatus,
        projectCount: Object.keys(stats.byProject).length,
        versionsCount: stats.versionsCount
      },
      storage: {
        bucket: BUCKETS.DOCUMENTS,
        ...minioStats
      },
      performance: {
        processingSuccessRate: stats.totalDocuments > 0 
          ? ((stats.byStatus['COMPLETED'] || 0) / stats.totalDocuments * 100).toFixed(2)
          : '0',
        storageIntegrity: minioStats.bucketExists ? 'OK' : 'WARNING'
      }
    });

  } catch (error) {
    console.error('Get storage stats error:', error);
    handleApiError(error, res);
  }
});

/**
 * Verify document storage integrity
 * GET /api/documents/storage/verify
 */
router.get('/storage/verify', async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    const limitNum = Math.min(parseInt(limit as string) || 10, 100);

    // Get recent documents for verification
    const documents = await prisma.document.findMany({
      take: limitNum,
      orderBy: {
        createdAt: 'desc'
      },
      select: {
        id: true,
        filename: true,
        originalName: true,
        fileSize: true,
        status: true,
        metadata: true,
        createdAt: true
      }
    });

    const verificationResults = [];
    let totalChecked = 0;
    let storageIssues = 0;
    let hashMismatches = 0;
    let missingFiles = 0;

    for (const document of documents) {
      totalChecked++;
      const result: any = {
        documentId: document.id,
        filename: document.originalName,
        status: document.status,
        issues: []
      };

      try {
        // Check if file exists in MinIO
        const fileMetadata = await getFileMetadata(BUCKETS.DOCUMENTS, document.filename);
        result.storageSize = fileMetadata.size;
        result.storageExists = true;

        // Check size consistency
        if (fileMetadata.size !== document.fileSize) {
          result.issues.push(`Size mismatch: DB=${document.fileSize}, Storage=${fileMetadata.size}`);
          storageIssues++;
        }

        // Check hash if available
        const metadata = document.metadata as any;
        if (metadata?.fileHash) {
          try {
            const integrity = await validateDocumentIntegrity(document.id);
            if (!integrity.valid) {
              result.issues.push('Hash validation failed');
              hashMismatches++;
            }
            result.hashValid = integrity.valid;
          } catch (hashError) {
            result.issues.push('Hash validation error');
            result.hashValid = false;
          }
        }

      } catch (storageError) {
        result.storageExists = false;
        result.issues.push('File not found in storage');
        missingFiles++;
      }

      result.healthy = result.issues.length === 0;
      verificationResults.push(result);
    }

    const healthyCount = verificationResults.filter(r => r.healthy).length;
    const healthPercentage = totalChecked > 0 ? ((healthyCount / totalChecked) * 100).toFixed(2) : '0';

    res.json({
      summary: {
        totalChecked,
        healthy: healthyCount,
        issues: totalChecked - healthyCount,
        healthPercentage: `${healthPercentage}%`,
        breakdown: {
          missingFiles,
          storageIssues,
          hashMismatches
        }
      },
      verificationResults,
      checkedAt: new Date().toISOString(),
      recommendations: generateStorageRecommendations({
        missingFiles,
        storageIssues,
        hashMismatches,
        totalChecked
      })
    });

  } catch (error) {
    console.error('Storage verification error:', error);
    handleApiError(error, res);
  }
});

/**
 * Repair document storage issues
 * POST /api/documents/storage/repair
 */
router.post('/storage/repair', async (req, res) => {
  try {
    const { documentIds, repairType } = req.body;

    if (!Array.isArray(documentIds) || documentIds.length === 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'documentIds array is required',
        status: 400
      });
    }

    const validRepairTypes = ['reupload', 'metadata-sync', 'status-reset'];
    if (!repairType || !validRepairTypes.includes(repairType)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: `repairType must be one of: ${validRepairTypes.join(', ')}`,
        status: 400
      });
    }

    const repairResults = [];
    let successful = 0;
    let failed = 0;

    for (const documentId of documentIds) {
      try {
        const document = await prisma.document.findUnique({
          where: { id: documentId }
        });

        if (!document) {
          repairResults.push({
            documentId,
            status: 'failed',
            message: 'Document not found'
          });
          failed++;
          continue;
        }

        switch (repairType) {
          case 'metadata-sync':
            // Sync metadata with actual file in storage
            try {
              const fileMetadata = await getFileMetadata(BUCKETS.DOCUMENTS, document.filename);
              await prisma.document.update({
                where: { id: documentId },
                data: {
                  fileSize: fileMetadata.size,
                  metadata: {
                    ...(document.metadata as any || {}),
                    syncedAt: new Date().toISOString(),
                    actualStorageSize: fileMetadata.size
                  } as any,
                  updatedAt: new Date()
                }
              });
              repairResults.push({
                documentId,
                status: 'repaired',
                message: 'Metadata synchronized'
              });
              successful++;
            } catch (syncError) {
              repairResults.push({
                documentId,
                status: 'failed',
                message: 'Failed to sync metadata'
              });
              failed++;
            }
            break;

          case 'status-reset':
            // Reset status to trigger reprocessing
            await prisma.document.update({
              where: { id: documentId },
              data: {
                status: 'PENDING',
                metadata: {
                  ...(document.metadata as any || {}),
                  statusResetAt: new Date().toISOString(),
                  previousStatus: document.status
                } as any,
                updatedAt: new Date()
              }
            });
            repairResults.push({
              documentId,
              status: 'repaired',
              message: 'Status reset for reprocessing'
            });
            successful++;
            break;

          default:
            repairResults.push({
              documentId,
              status: 'failed',
              message: 'Unsupported repair type'
            });
            failed++;
        }
      } catch (error) {
        repairResults.push({
          documentId,
          status: 'failed',
          message: error instanceof Error ? error.message : 'Unknown error'
        });
        failed++;
      }
    }

    res.json({
      message: `Storage repair completed: ${successful} successful, ${failed} failed`,
      summary: {
        total: documentIds.length,
        successful,
        failed,
        repairType
      },
      results: repairResults,
      repairedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error('Storage repair error:', error);
    handleApiError(error, res);
  }
});

// Helper function for storage recommendations
function generateStorageRecommendations(issues: {
  missingFiles: number;
  storageIssues: number;
  hashMismatches: number;
  totalChecked: number;
}): string[] {
  const recommendations = [];
  
  if (issues.missingFiles > 0) {
    recommendations.push(`${issues.missingFiles} files are missing from storage. Consider checking backup systems.`);
  }
  
  if (issues.storageIssues > 0) {
    recommendations.push(`${issues.storageIssues} files have storage inconsistencies. Run metadata sync repair.`);
  }
  
  if (issues.hashMismatches > 0) {
    recommendations.push(`${issues.hashMismatches} files failed hash validation. Files may be corrupted.`);
  }
  
  const issueRate = (issues.missingFiles + issues.storageIssues + issues.hashMismatches) / issues.totalChecked;
  if (issueRate > 0.1) {
    recommendations.push('High issue rate detected. Consider running a full storage audit.');
  }
  
  if (recommendations.length === 0) {
    recommendations.push('Storage integrity looks good. No immediate action required.');
  }
  
  return recommendations;
}

/**
 * Test MinIO storage connection and health
 * GET /api/documents/storage/health
 */
router.get('/storage/health', async (req, res) => {
  try {
    // Test basic connection
    const connectionTest = await testMinIOConnection();
    
    // Get detailed status
    const status = await getMinIOStatus();
    
    // Get stats for our main buckets
    const bucketStats: any = {};
    for (const [name, bucketName] of Object.entries(BUCKETS)) {
      try {
        const stats = await getBucketStats(bucketName);
        bucketStats[name.toLowerCase()] = {
          bucket: bucketName,
          ...stats
        };
      } catch (bucketError) {
        bucketStats[name.toLowerCase()] = {
          bucket: bucketName,
          error: 'Could not get stats',
          fileCount: 0,
          totalSize: 0
        };
      }
    }

    const healthStatus = {
      connection: connectionTest,
      server: status,
      buckets: bucketStats,
      overall: {
        healthy: connectionTest.connected && status.connected,
        timestamp: new Date().toISOString()
      },
      recommendations: []
    };

    // Add recommendations based on health check
    if (!connectionTest.connected) {
      healthStatus.recommendations.push('MinIO connection failed - check server status and credentials');
    }
    
    if (!status.connected) {
      healthStatus.recommendations.push('Cannot retrieve server status - verify MinIO is running');
    }
    
    const totalFiles = Object.values(bucketStats).reduce((sum: number, bucket: any) => 
      sum + (bucket.fileCount || 0), 0);
    
    if (totalFiles === 0) {
      healthStatus.recommendations.push('No files found in storage - system may be newly installed');
    }

    if (healthStatus.recommendations.length === 0) {
      healthStatus.recommendations.push('Storage system is healthy and operational');
    }

    res.json(healthStatus);

  } catch (error) {
    console.error('Storage health check error:', error);
    res.status(503).json({
      connection: { connected: false, error: 'Health check failed' },
      server: { connected: false, buckets: [], error: 'Health check failed' },
      overall: {
        healthy: false,
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      recommendations: ['Storage system is experiencing issues - check MinIO server status']
    });
  }
});

export default router;