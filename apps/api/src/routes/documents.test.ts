import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app } from '../main';

const prisma = new PrismaClient();

// Mock MinIO and RabbitMQ modules
jest.mock('../lib/minio', () => ({
  uploadFile: jest.fn().mockResolvedValue({ etag: 'mock-etag' }),
  getFileUrl: jest.fn().mockResolvedValue('https://example.com/mock-download-url'),
  deleteFile: jest.fn().mockResolvedValue(true),
  BUCKETS: {
    DOCUMENTS: 'documents',
    FLOORPLANS: 'floorplans',
    TEMP: 'temp-uploads'
  }
}));

jest.mock('../lib/rabbitmq', () => ({
  publishMessage: jest.fn().mockResolvedValue(true),
  QUEUES: {
    PDF_UPLOADED: 'pdf.uploaded',
    IMAGES_READY: 'images.ready',
    AI_RESULTS: 'ai.results'
  }
}));

describe('Documents API', () => {
  let testUser: any;
  let testProject: any;

  beforeAll(async () => {
    // Create test user
    testUser = await prisma.user.create({
      data: {
        email: 'test@example.com',
        name: 'Test User',
        password: 'hashedpassword'
      }
    });

    // Create test project
    testProject = await prisma.project.create({
      data: {
        name: 'Test Project',
        description: 'Test project for document uploads',
        userId: testUser.id
      }
    });
  });

  afterAll(async () => {
    // Clean up test data
    await prisma.document.deleteMany({
      where: { projectId: testProject.id }
    });
    await prisma.project.delete({
      where: { id: testProject.id }
    });
    await prisma.user.delete({
      where: { id: testUser.id }
    });
    await prisma.$disconnect();
  });

  describe('POST /api/projects/:projectId/documents', () => {
    it('should upload a PDF document successfully', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 mock pdf content');
      
      const response = await request(app)
        .post(`/api/projects/${testProject.id}/documents`)
        .attach('file', pdfBuffer, {
          filename: 'test-floorplan.pdf',
          contentType: 'application/pdf'
        })
        .expect(201);

      expect(response.body).toMatchObject({
        projectId: testProject.id,
        originalName: 'test-floorplan.pdf',
        mimeType: 'application/pdf',
        status: 'PENDING'
      });

      expect(response.body.id).toBeDefined();
      expect(response.body.filename).toContain(testProject.id);
      expect(response.body.fileSize).toBeGreaterThan(0);
    });

    it('should reject non-PDF files', async () => {
      const txtBuffer = Buffer.from('This is not a PDF file');
      
      await request(app)
        .post(`/api/projects/${testProject.id}/documents`)
        .attach('file', txtBuffer, {
          filename: 'test.txt',
          contentType: 'text/plain'
        })
        .expect(400);
    });

    it('should return 404 for non-existent project', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 mock pdf content');
      
      await request(app)
        .post('/api/projects/non-existent-id/documents')
        .attach('file', pdfBuffer, {
          filename: 'test.pdf',
          contentType: 'application/pdf'
        })
        .expect(404);
    });

    it('should return 400 when no file is provided', async () => {
      await request(app)
        .post(`/api/projects/${testProject.id}/documents`)
        .expect(400)
        .expect(res => {
          expect(res.body.message).toBe('No file provided');
        });
    });
  });

  describe('GET /api/documents/:id', () => {
    let testDocument: any;

    beforeAll(async () => {
      testDocument = await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'test-doc.pdf',
          originalName: 'Original Test Doc.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'COMPLETED',
          uploadPath: 'documents/test-doc.pdf'
        }
      });
    });

    afterAll(async () => {
      await prisma.document.delete({
        where: { id: testDocument.id }
      });
    });

    it('should get document by ID', async () => {
      const response = await request(app)
        .get(`/api/documents/${testDocument.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testDocument.id,
        projectId: testProject.id,
        originalName: 'Original Test Doc.pdf',
        mimeType: 'application/pdf',
        status: 'COMPLETED'
      });

      expect(response.body.project).toMatchObject({
        id: testProject.id,
        name: testProject.name
      });
    });

    it('should return 404 for non-existent document', async () => {
      await request(app)
        .get('/api/documents/non-existent-id')
        .expect(404);
    });
  });

  describe('GET /api/projects/:projectId/documents', () => {
    let testDocuments: any[];

    beforeAll(async () => {
      testDocuments = await Promise.all([
        prisma.document.create({
          data: {
            projectId: testProject.id,
            filename: 'doc1.pdf',
            originalName: 'Document 1.pdf',
            mimeType: 'application/pdf',
            fileSize: 1024,
            status: 'COMPLETED',
            uploadPath: 'documents/doc1.pdf'
          }
        }),
        prisma.document.create({
          data: {
            projectId: testProject.id,
            filename: 'doc2.pdf',
            originalName: 'Document 2.pdf',
            mimeType: 'application/pdf',
            fileSize: 2048,
            status: 'PENDING',
            uploadPath: 'documents/doc2.pdf'
          }
        })
      ]);
    });

    afterAll(async () => {
      await prisma.document.deleteMany({
        where: {
          id: {
            in: testDocuments.map(doc => doc.id)
          }
        }
      });
    });

    it('should get all documents for a project', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/documents`)
        .expect(200);

      expect(response.body).toHaveLength(2);
      expect(response.body[0]).toMatchObject({
        projectId: testProject.id,
        originalName: 'Document 2.pdf', // Most recent first
        status: 'PENDING'
      });
    });

    it('should filter documents by status', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/documents?status=COMPLETED`)
        .expect(200);

      expect(response.body).toHaveLength(1);
      expect(response.body[0]).toMatchObject({
        originalName: 'Document 1.pdf',
        status: 'COMPLETED'
      });
    });
  });

  describe('GET /api/documents/:id/download', () => {
    let testDocument: any;

    beforeAll(async () => {
      testDocument = await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'download-test.pdf',
          originalName: 'Download Test.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'COMPLETED',
          uploadPath: 'documents/download-test.pdf'
        }
      });
    });

    afterAll(async () => {
      await prisma.document.delete({
        where: { id: testDocument.id }
      });
    });

    it('should generate download URL for document', async () => {
      const response = await request(app)
        .get(`/api/documents/${testDocument.id}/download`)
        .expect(200);

      expect(response.body).toMatchObject({
        downloadUrl: 'https://example.com/mock-download-url',
        filename: 'Download Test.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        expiresIn: 3600
      });
    });

    it('should return 404 for non-existent document', async () => {
      await request(app)
        .get('/api/documents/non-existent-id/download')
        .expect(404);
    });
  });

  describe('PUT /api/documents/:id/status', () => {
    let testDocument: any;

    beforeAll(async () => {
      testDocument = await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'status-test.pdf',
          originalName: 'Status Test.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'PENDING',
          uploadPath: 'documents/status-test.pdf'
        }
      });
    });

    afterAll(async () => {
      await prisma.document.delete({
        where: { id: testDocument.id }
      });
    });

    it('should update document status', async () => {
      const response = await request(app)
        .put(`/api/documents/${testDocument.id}/status`)
        .send({
          status: 'PROCESSING',
          metadata: {
            aiProcessingStarted: new Date().toISOString()
          }
        })
        .expect(200);

      expect(response.body).toMatchObject({
        id: testDocument.id,
        status: 'PROCESSING'
      });

      expect(response.body.metadata).toHaveProperty('aiProcessingStarted');
      expect(response.body.metadata).toHaveProperty('lastStatusUpdate');
    });

    it('should reject invalid status values', async () => {
      await request(app)
        .put(`/api/documents/${testDocument.id}/status`)
        .send({ status: 'INVALID_STATUS' })
        .expect(400)
        .expect(res => {
          expect(res.body.message).toBe('Invalid status value');
        });
    });
  });

  describe('DELETE /api/documents/:id', () => {
    let testDocument: any;

    beforeEach(async () => {
      testDocument = await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'delete-test.pdf',
          originalName: 'Delete Test.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'COMPLETED',
          uploadPath: 'documents/delete-test.pdf'
        }
      });
    });

    it('should delete document successfully', async () => {
      const response = await request(app)
        .delete(`/api/documents/${testDocument.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        message: 'Document deleted successfully',
        id: testDocument.id
      });

      // Verify document is deleted from database
      const deletedDoc = await prisma.document.findUnique({
        where: { id: testDocument.id }
      });
      expect(deletedDoc).toBeNull();
    });

    it('should return 404 for non-existent document', async () => {
      await request(app)
        .delete('/api/documents/non-existent-id')
        .expect(404);
    });
  });
});