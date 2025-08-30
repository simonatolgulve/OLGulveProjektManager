import request from 'supertest';
import express, { Express } from 'express';
import multer from 'multer';

// Mock dependencies first
jest.mock('../lib/prisma');
jest.mock('../services/minio');
jest.mock('../config/minio.config', () => ({
  getMinioConfig: () => ({
    endpoint: 'http://localhost:9000',
    accessKeyId: 'minioadmin',
    secretAccessKey: 'changeme',
    region: 'us-east-1'
  }),
  BUCKETS: {
    DOCUMENTS: 'documents',
    FLOOR_PLANS: 'floor-plans',
    UPLOADS: 'uploads',
    PROCESSED: 'processed'
  },
  FILE_LIMITS: {
    MAX_PDF_SIZE: 50 * 1024 * 1024,
    MAX_FILE_SIZE: 50 * 1024 * 1024,
    MAX_IMAGE_SIZE: 10 * 1024 * 1024
  }
}));

// Import after mocking
import { createUploadsRouter } from './uploads';
import { MinioService } from '../services/minio';
import { prisma } from '../lib/prisma';

const prismaMock = prisma as any;

describe('File Upload API', () => {
  let app: Express;
  let mockMinioService: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup mock MinIO service
    mockMinioService = {
      ensureBucket: jest.fn().mockResolvedValue(undefined),
      uploadFile: jest.fn().mockResolvedValue({
        etag: 'mock-etag-123',
        url: 'http://localhost:9000/documents/test.pdf',
        key: 'documents/test.pdf',
        bucket: 'documents'
      }),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      getSignedUrl: jest.fn().mockResolvedValue('http://localhost:9000/signed-url')
    };
    
    // Mock the MinioService constructor
    (MinioService as jest.Mock).mockImplementation(() => mockMinioService);
    
    // Setup Express app
    app = express();
    app.use(express.json());
    app.use('/api/uploads', createUploadsRouter());
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/uploads/pdf', () => {
    it('should upload a valid PDF file', async () => {
      const mockFile = Buffer.from('PDF content');
      const mockDocument = {
        id: 'doc-123',
        originalName: 'test.pdf',
        filename: 'test-123.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        uploadPath: 'documents/test-123.pdf',
        status: 'COMPLETED',
        projectId: 'proj-default',
        metadata: {
          storageUrl: 'http://localhost:9000/documents/test-123.pdf'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      prismaMock.document.create.mockResolvedValue(mockDocument);

      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data')
        .attach('file', mockFile, {
          filename: 'test.pdf',
          contentType: 'application/pdf'
        });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        id: mockDocument.id,
        fileName: mockDocument.filename,
        fileSize: mockDocument.fileSize,
        storageUrl: (mockDocument.metadata as any).storageUrl,
        status: 'COMPLETED'
      });

      expect(mockMinioService.ensureBucket).toHaveBeenCalledWith('documents');
      expect(mockMinioService.uploadFile).toHaveBeenCalled();
      expect(prismaMock.document.create).toHaveBeenCalled();
    });

    it('should reject non-PDF files', async () => {
      const mockFile = Buffer.from('Image content');

      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data')
        .attach('file', mockFile, {
          filename: 'test.jpg',
          contentType: 'image/jpeg'
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        error: 'Validation Error',
        message: expect.stringContaining('PDF')
      });

      expect(mockMinioService.uploadFile).not.toHaveBeenCalled();
      expect(prismaMock.document.create).not.toHaveBeenCalled();
    });

    it('should reject files exceeding size limit', async () => {
      const largeFile = Buffer.alloc(51 * 1024 * 1024); // 51MB

      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data')
        .attach('file', largeFile, {
          filename: 'large.pdf',
          contentType: 'application/pdf'
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        error: 'File Too Large',
        message: expect.stringContaining('50MB')
      });

      expect(mockMinioService.uploadFile).not.toHaveBeenCalled();
      expect(prismaMock.document.create).not.toHaveBeenCalled();
    });

    it('should handle missing file', async () => {
      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data');

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        error: 'Validation Error',
        message: 'No file provided'
      });

      expect(mockMinioService.uploadFile).not.toHaveBeenCalled();
      expect(prismaMock.document.create).not.toHaveBeenCalled();
    });

    it('should handle MinIO upload failures', async () => {
      const mockFile = Buffer.from('PDF content');

      mockMinioService.uploadFile.mockRejectedValue(new Error('MinIO connection failed'));

      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data')
        .attach('file', mockFile, {
          filename: 'test.pdf',
          contentType: 'application/pdf'
        });

      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({
        error: 'Storage Error',
        message: expect.stringContaining('failed')
      });

      expect(prismaMock.document.create).not.toHaveBeenCalled();
    });

    it('should track metadata with document', async () => {
      const mockFile = Buffer.from('PDF content');
      const mockDocument = {
        id: 'doc-456',
        originalName: 'floor-plan.pdf',
        filename: 'floor-plan-456.pdf',
        fileSize: 2048,
        mimeType: 'application/pdf',
        uploadPath: 'documents/floor-plan-456.pdf',
        status: 'COMPLETED',
        projectId: 'proj-123',
        metadata: {
          storageUrl: 'http://localhost:9000/documents/floor-plan-456.pdf',
          uploadedAt: new Date().toISOString(),
          source: 'api'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      prismaMock.document.create.mockResolvedValue(mockDocument);

      const response = await request(app)
        .post('/api/uploads/pdf')
        .set('Content-Type', 'multipart/form-data')
        .attach('file', mockFile, {
          filename: 'floor-plan.pdf',
          contentType: 'application/pdf'
        })
        .field('projectId', 'proj-123');

      expect(response.status).toBe(201);
      expect(response.body.projectId).toBe('proj-123');
      expect(prismaMock.document.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          projectId: 'proj-123',
          metadata: expect.any(Object)
        })
      });
    });
  });

  describe('DELETE /api/uploads/:id', () => {
    it('should delete an uploaded document', async () => {
      const mockDocument = {
        id: 'doc-789',
        originalName: 'test.pdf',
        fileName: 'test-789.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        storageKey: 'documents/test-789.pdf',
        storageUrl: 'http://localhost:9000/documents/test-789.pdf',
        status: 'COMPLETED',
        projectId: null,
        uploadedById: 'user-123',
        metadata: {},
        createdAt: new Date(),
        updatedAt: new Date()
      };

      prismaMock.document.findUnique.mockResolvedValue(mockDocument);
      prismaMock.document.delete.mockResolvedValue(mockDocument);

      const response = await request(app)
        .delete('/api/uploads/doc-789');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        message: 'Document deleted successfully',
        id: 'doc-789'
      });

      expect(mockMinioService.deleteFile).toHaveBeenCalledWith('documents', 'documents/test-789.pdf');
      expect(prismaMock.document.delete).toHaveBeenCalledWith({
        where: { id: 'doc-789' }
      });
    });

    it('should handle non-existent document', async () => {
      prismaMock.document.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/uploads/non-existent');

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        error: 'Not Found',
        message: 'Document not found'
      });

      expect(mockMinioService.deleteFile).not.toHaveBeenCalled();
      expect(prismaMock.document.delete).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/uploads/:id/url', () => {
    it('should generate a signed URL for a document', async () => {
      const mockDocument = {
        id: 'doc-url-123',
        originalName: 'test.pdf',
        fileName: 'test-url-123.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        storageKey: 'documents/test-url-123.pdf',
        storageUrl: 'http://localhost:9000/documents/test-url-123.pdf',
        status: 'COMPLETED',
        projectId: null,
        uploadedById: 'user-123',
        metadata: {},
        createdAt: new Date(),
        updatedAt: new Date()
      };

      prismaMock.document.findUnique.mockResolvedValue(mockDocument);

      const response = await request(app)
        .get('/api/uploads/doc-url-123/url');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        url: 'http://localhost:9000/signed-url',
        expiresIn: 3600
      });

      expect(mockMinioService.getSignedUrl).toHaveBeenCalledWith(
        'documents',
        'documents/test-url-123.pdf',
        'get',
        3600
      );
    });

    it('should handle non-existent document for URL generation', async () => {
      prismaMock.document.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/uploads/non-existent/url');

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        error: 'Not Found',
        message: 'Document not found'
      });

      expect(mockMinioService.getSignedUrl).not.toHaveBeenCalled();
    });
  });
});