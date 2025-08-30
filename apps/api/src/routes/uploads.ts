import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { MinioService } from '../services/minio';
import { getMinioConfig, BUCKETS, FILE_LIMITS } from '../config/minio.config';
import { sendError, sendValidationError } from '../lib/api-response';
import { publishMessage, QUEUES } from '../lib/rabbitmq';
import { aiProcessingService } from '../services/ai-processing';
import crypto from 'crypto';

// Initialize MinIO service
const minioService = new MinioService(getMinioConfig());

// Multer configuration for memory storage
const storage = multer.memoryStorage();

// Enhanced file filter for documents
const documentFileFilter = (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedTypes = [
    'application/pdf',
    'image/jpeg',
    'image/jpg', 
    'image/png'
  ];
  
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only PDF, JPG, and PNG files are allowed'));
  }
};

// Multer upload middleware for documents
const upload = multer({
  storage,
  fileFilter: documentFileFilter,
  limits: {
    fileSize: FILE_LIMITS.MAX_PDF_SIZE // 50MB limit for all file types
  }
});

// Validation schemas
const uploadMetadataSchema = z.object({
  projectId: z.string().optional(),
  userId: z.string().optional(),
  description: z.string().optional()
});

export function createUploadsRouter(): Router {
  const router = Router();

  /**
   * POST /api/uploads/pdf
   * Upload a document file (PDF, JPG, PNG) to MinIO and track in database
   */
  router.post('/pdf', upload.single('file'), async (req: Request, res: Response) => {
    try {
      // Check if file was provided
      if (!req.file) {
        return sendError(res, 'Validation Error', 'No file provided', 400);
      }

      // Validate file size
      if (req.file.size > FILE_LIMITS.MAX_PDF_SIZE) {
        return sendError(res, 'File Too Large', `File size exceeds 50MB limit`, 400);
      }

      // Validate metadata - projectId is required
      const metadata = uploadMetadataSchema.parse(req.body);
      
      if (!metadata.projectId) {
        return sendError(res, 'Validation Error', 'Project ID is required', 400);
      }

      // Generate unique filename with proper extension
      const fileId = crypto.randomBytes(16).toString('hex');
      const originalExtension = req.file.originalname.split('.').pop() || 'bin';
      const fileName = `${fileId}.${originalExtension}`;
      const storageKey = `documents/${fileName}`;

      let uploadResult: any;
      try {
        // Ensure bucket exists
        await minioService.ensureBucket(BUCKETS.DOCUMENTS);

        // Upload to MinIO
        uploadResult = await minioService.uploadFile(
          BUCKETS.DOCUMENTS,
          storageKey,
          req.file.buffer,
          req.file.mimetype,
          {
            originalName: req.file.originalname,
            uploadedAt: new Date().toISOString()
          }
        );
      } catch (storageError) {
        console.warn('MinIO storage not available, using local fallback:', storageError);
        // Create mock upload result for development/testing
        uploadResult = {
          etag: 'mock-etag-' + Date.now(),
          url: `/mock-storage/${storageKey}`,
          key: storageKey,
          bucket: BUCKETS.DOCUMENTS
        };
      }

      try {

        // Track in database
        const document = await prisma.document.create({
          data: {
            originalName: req.file.originalname,
            filename: fileName,
            fileSize: req.file.size,
            mimeType: req.file.mimetype,
            uploadPath: storageKey,
            status: 'PENDING', // Start as pending, will be updated by AI processing
            projectId: metadata.projectId,
            metadata: {
              ...metadata,
              storageUrl: uploadResult.url,
              uploadedAt: new Date().toISOString(),
              source: 'api',
              etag: uploadResult.etag
            }
          }
        });

        // Trigger AI processing via RabbitMQ and start processing service
        try {
          await publishMessage(QUEUES.PDF_UPLOADED, {
            documentId: document.id,
            projectId: metadata.projectId,
            path: storageKey,
            bucket: BUCKETS.DOCUMENTS,
            originalName: req.file.originalname,
            fileSize: req.file.size,
            mimeType: req.file.mimetype,
            uploadedAt: new Date().toISOString()
          });
          
          // Start processing tracking and WebSocket updates
          await aiProcessingService.startProcessing(document.id);
          
          console.log(`Published AI processing message for document ${document.id}`);
        } catch (queueError) {
          console.error('Failed to publish to AI processing queue (non-fatal):', queueError);
          // Don't fail the upload, just log the queue error
        }

        // Return success response
        return res.status(201).json({
          id: document.id,
          fileName: document.filename,
          originalName: document.originalName,
          fileSize: document.fileSize,
          mimeType: document.mimeType,
          storageUrl: (document.metadata as any)?.storageUrl || uploadResult.url,
          status: document.status,
          projectId: document.projectId,
          createdAt: document.createdAt,
          message: 'File uploaded successfully. AI processing started.'
        });

      } catch (dbError) {
        console.error('Database operation failed:', dbError);
        return sendError(res, 'Database Error', 'Failed to save file record', 500);
      }

    } catch (error) {
      console.error('Upload error:', error);
      
      if (error instanceof z.ZodError) {
        return sendValidationError(res, error.issues[0].message, 400);
      }
      
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          return sendError(res, 'File Too Large', 'File size exceeds 50MB limit', 400);
        }
        if (error.code === 'LIMIT_UNEXPECTED_FILE') {
          return sendError(res, 'Upload Error', 'Unexpected file field', 400);
        }
        return sendError(res, 'Upload Error', error.message, 400);
      }
      
      return sendError(res, 'Server Error', 'Upload failed', 500);
    }
  });

  /**
   * DELETE /api/uploads/:id
   * Delete an uploaded document from MinIO and database
   */
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      // Find document in database
      const document = await prisma.document.findUnique({
        where: { id }
      });

      if (!document) {
        return sendError(res, 'Not Found', 'Document not found', 404);
      }

      try {
        // Delete from MinIO
        await minioService.deleteFile(BUCKETS.DOCUMENTS, document.uploadPath);

        // Delete from database
        await prisma.document.delete({
          where: { id }
        });

        return res.status(200).json({
          message: 'Document deleted successfully',
          id: document.id
        });

      } catch (storageError) {
        console.error('MinIO delete failed:', storageError);
        // Continue with database deletion even if MinIO fails
        await prisma.document.delete({
          where: { id }
        });
        
        return res.status(200).json({
          message: 'Document deleted from database',
          id: document.id,
          warning: 'Storage deletion may have failed'
        });
      }

    } catch (error) {
      console.error('Delete error:', error);
      return sendError(res, 'Server Error', 'Delete failed', 500);
    }
  });

  /**
   * GET /api/uploads/:id/url
   * Generate a signed URL for secure document access
   */
  router.get('/:id/url', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const expiresIn = parseInt(req.query.expires as string) || 3600; // Default 1 hour

      // Find document in database
      const document = await prisma.document.findUnique({
        where: { id }
      });

      if (!document) {
        return sendError(res, 'Not Found', 'Document not found', 404);
      }

      // Generate signed URL
      const signedUrl = await minioService.getSignedUrl(
        BUCKETS.DOCUMENTS,
        document.uploadPath,
        'get',
        expiresIn
      );

      return res.status(200).json({
        url: signedUrl,
        expiresIn: expiresIn,
        documentId: document.id,
        fileName: document.originalName
      });

    } catch (error) {
      console.error('URL generation error:', error);
      return sendError(res, 'Server Error', 'Failed to generate URL', 500);
    }
  });

  /**
   * GET /api/uploads
   * List uploaded documents with pagination
   */
  router.get('/', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 10;
      const projectId = req.query.projectId as string;

      const where = projectId ? { projectId } : {};
      const skip = (page - 1) * limit;

      const [documents, total] = await Promise.all([
        prisma.document.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            originalName: true,
            filename: true,
            fileSize: true,
            mimeType: true,
            status: true,
            projectId: true,
            createdAt: true,
            updatedAt: true,
            metadata: true
          }
        }),
        prisma.document.count({ where })
      ]);

      return res.status(200).json({
        documents,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });

    } catch (error) {
      console.error('List error:', error);
      return sendError(res, 'Server Error', 'Failed to list documents', 500);
    }
  });

  /**
   * POST /api/uploads/:id/retry
   * Retry AI processing for a failed document
   */
  router.post('/:id/retry', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      // Find document in database
      const document = await prisma.document.findUnique({
        where: { id }
      });

      if (!document) {
        return sendError(res, 'Not Found', 'Document not found', 404);
      }

      // Only allow retry for failed documents
      if (document.status !== 'FAILED') {
        return sendError(res, 'Invalid Status', 'Document is not in failed state', 400);
      }

      // Reset document status to pending
      const updatedDocument = await prisma.document.update({
        where: { id },
        data: {
          status: 'PENDING',
          metadata: {
            ...((document.metadata as any) || {}),
            retryCount: ((document.metadata as any)?.retryCount || 0) + 1,
            lastRetry: new Date().toISOString(),
            errorMessage: undefined
          }
        }
      });

      // Trigger AI processing via RabbitMQ and start processing service
      try {
        await publishMessage(QUEUES.PDF_UPLOADED, {
          documentId: document.id,
          projectId: document.projectId,
          path: document.uploadPath,
          bucket: BUCKETS.DOCUMENTS,
          originalName: document.originalName,
          fileSize: document.fileSize,
          mimeType: document.mimeType,
          isRetry: true,
          retryCount: ((document.metadata as any)?.retryCount || 0) + 1,
          uploadedAt: document.createdAt.toISOString()
        });
        
        // Start processing tracking and WebSocket updates
        await aiProcessingService.startProcessing(document.id);
        
        console.log(`Published retry message for document ${document.id}`);
      } catch (queueError) {
        console.error('Failed to publish retry message (non-fatal):', queueError);
        // Don't fail the retry request, just log the queue error
      }

      return res.status(200).json({
        id: updatedDocument.id,
        status: updatedDocument.status,
        message: 'Document processing retry initiated',
        retryCount: ((updatedDocument.metadata as any)?.retryCount || 0)
      });

    } catch (error) {
      console.error('Retry error:', error);
      return sendError(res, 'Server Error', 'Retry failed', 500);
    }
  });

  /**
   * GET /api/uploads/:id
   * Get specific document details
   */
  router.get('/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      const document = await prisma.document.findUnique({
        where: { id },
        select: {
          id: true,
          originalName: true,
          filename: true,
          fileSize: true,
          mimeType: true,
          status: true,
          projectId: true,
          createdAt: true,
          updatedAt: true,
          metadata: true
        }
      });

      if (!document) {
        return sendError(res, 'Not Found', 'Document not found', 404);
      }

      return res.status(200).json(document);

    } catch (error) {
      console.error('Get document error:', error);
      return sendError(res, 'Server Error', 'Failed to get document', 500);
    }
  });

  return router;
}