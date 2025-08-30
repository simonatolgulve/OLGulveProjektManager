import request from 'supertest';
import { app } from '../main';
import { prisma } from '../lib/prisma';

// Mock the PDF generator
jest.mock('../services/pdf-generator', () => ({
  getPDFGenerator: jest.fn().mockResolvedValue({
    generateQuote: jest.fn().mockResolvedValue(Buffer.from('mock-pdf-content'))
  })
}));

// Mock MinIO
jest.mock('../lib/minio', () => ({
  minioClient: {
    putObject: jest.fn().mockResolvedValue({}),
    getObject: jest.fn().mockRejectedValue(new Error('Not found'))
  }
}));

describe('Quotes API', () => {
  let testProject: any;
  let testRoom: any;
  let testPricebookItem: any;
  let testQuote: any;

  beforeEach(async () => {
    // Clean up existing data
    await prisma.quote.deleteMany();
    await prisma.roomSpecification.deleteMany();
    await prisma.room.deleteMany();
    await prisma.pricebookItem.deleteMany();
    await prisma.project.deleteMany();
    await prisma.user.deleteMany();

    // Create test user
    const testUser = await prisma.user.create({
      data: {
        email: 'test@olgulve.dk',
        name: 'Test User',
        password: 'hashedpassword',
        role: 'USER'
      }
    });

    // Create test project
    testProject = await prisma.project.create({
      data: {
        name: 'Test Project',
        description: 'Test project for quote generation',
        userId: testUser.id,
        address: 'Test Street 123',
        city: 'Copenhagen',
        postalCode: '2100',
        status: 'PLANNING'
      }
    });

    // Create test pricebook item
    testPricebookItem = await prisma.pricebookItem.create({
      data: {
        sku: 'FLOOR-001',
        name: 'Oak Parquet Flooring',
        description: 'Premium oak parquet flooring',
        category: 'Flooring',
        unitOfMeasure: 'm2',
        basePrice: 500.00,
        isActive: true
      }
    });

    // Create test room
    testRoom = await prisma.room.create({
      data: {
        name: 'Living Room',
        roomType: 'living',
        area: 25.5,
        perimeter: 20.0,
        height: 2.5,
        projectId: testProject.id
      }
    });

    // Create room specification
    await prisma.roomSpecification.create({
      data: {
        specType: 'flooring',
        material: 'oak parquet',
        quantity: 25.5,
        unitOfMeasure: 'm2',
        roomId: testRoom.id,
        pricebookItemId: testPricebookItem.id
      }
    });
  });

  afterEach(async () => {
    // Clean up
    await prisma.quote.deleteMany();
    await prisma.roomSpecification.deleteMany();
    await prisma.room.deleteMany();
    await prisma.pricebookItem.deleteMany();
    await prisma.project.deleteMany();
    await prisma.user.deleteMany();
  });

  describe('POST /api/projects/:projectId/generate-quote', () => {
    it('should generate a quote successfully', async () => {
      const quoteData = {
        clientName: 'John Doe',
        clientAddress: 'Client Street 456',
        clientCity: 'Copenhagen',
        clientPostalCode: '2200',
        notes: 'Standard flooring installation',
        validityDays: 30
      };

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/generate-quote`)
        .send(quoteData)
        .expect(201);

      expect(response.body.data).toHaveProperty('quote');
      expect(response.body.data.quote).toHaveProperty('quoteNumber');
      expect(response.body.data.quote).toHaveProperty('status', 'DRAFT');
      expect(response.body.data.quote).toHaveProperty('totalAmount');
      expect(response.body.data).toHaveProperty('downloadUrl');

      // Verify quote was saved to database
      const savedQuote = await prisma.quote.findFirst({
        where: { projectId: testProject.id }
      });
      expect(savedQuote).toBeTruthy();
      expect(savedQuote?.status).toBe('DRAFT');
      expect(Number(savedQuote?.totalAmount)).toBeGreaterThan(0);
    });

    it('should calculate VAT correctly', async () => {
      const quoteData = {
        clientName: 'Jane Doe',
        clientAddress: 'Test Address',
        validityDays: 30
      };

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/generate-quote`)
        .send(quoteData)
        .expect(201);

      const quote = await prisma.quote.findFirst({
        where: { projectId: testProject.id }
      });

      // Expected calculation: 25.5 m² × 500 DKK = 12,750 DKK
      // VAT: 12,750 × 0.25 = 3,187.50 DKK
      // Total: 12,750 + 3,187.50 = 15,937.50 DKK
      const expectedSubtotal = 25.5 * 500; // 12,750
      const expectedVat = expectedSubtotal * 0.25; // 3,187.50
      const expectedTotal = expectedSubtotal + expectedVat; // 15,937.50

      expect(Number(quote?.subtotal)).toBe(expectedSubtotal);
      expect(Number(quote?.vatAmount)).toBe(expectedVat);
      expect(Number(quote?.totalAmount)).toBe(expectedTotal);
    });

    it('should reject request for project without rooms', async () => {
      // Create project without rooms
      const emptyProject = await prisma.project.create({
        data: {
          name: 'Empty Project',
          userId: testProject.userId,
          status: 'PLANNING'
        }
      });

      const quoteData = {
        clientName: 'Test Client',
        clientAddress: 'Test Address',
        validityDays: 30
      };

      await request(app)
        .post(`/api/projects/${emptyProject.id}/generate-quote`)
        .send(quoteData)
        .expect(400);
    });

    it('should validate required fields', async () => {
      const invalidData = {
        clientAddress: 'Missing client name'
      };

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/generate-quote`)
        .send(invalidData)
        .expect(400);

      expect(response.body.error).toBe('Validation error');
    });

    it('should handle non-existent project', async () => {
      const quoteData = {
        clientName: 'Test Client',
        clientAddress: 'Test Address',
        validityDays: 30
      };

      await request(app)
        .post('/api/projects/non-existent-id/generate-quote')
        .send(quoteData)
        .expect(404);
    });
  });

  describe('GET /api/quotes/:quoteId/download', () => {
    beforeEach(async () => {
      testQuote = await prisma.quote.create({
        data: {
          projectId: testProject.id,
          quoteNumber: 'Q-TEST-001',
          status: 'DRAFT',
          documentPath: 'quotes/test/Q-TEST-001.pdf',
          subtotal: 12750.00,
          vatAmount: 3187.50,
          totalAmount: 15937.50,
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      });
    });

    it('should download quote PDF', async () => {
      const response = await request(app)
        .get(`/api/quotes/${testQuote.id}/download`)
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('Q-TEST-001.pdf');
      expect(response.body).toBeInstanceOf(Buffer);
    });

    it('should handle non-existent quote', async () => {
      await request(app)
        .get('/api/quotes/non-existent-id/download')
        .expect(404);
    });
  });

  describe('GET /api/projects/:projectId/quotes', () => {
    beforeEach(async () => {
      // Create multiple quotes for testing pagination
      for (let i = 1; i <= 5; i++) {
        await prisma.quote.create({
          data: {
            projectId: testProject.id,
            quoteNumber: `Q-TEST-${String(i).padStart(3, '0')}`,
            status: 'DRAFT',
            documentPath: `quotes/test/Q-TEST-${String(i).padStart(3, '0')}.pdf`,
            subtotal: 1000 * i,
            vatAmount: 250 * i,
            totalAmount: 1250 * i,
            validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          }
        });
      }
    });

    it('should list quotes for project', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/quotes`)
        .expect(200);

      expect(response.body.data.quotes).toHaveLength(5);
      expect(response.body.data.pagination).toHaveProperty('total', 5);
      expect(response.body.data.pagination).toHaveProperty('page', 1);
      expect(response.body.data.pagination).toHaveProperty('limit', 10);
    });

    it('should support pagination', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/quotes?page=1&limit=3`)
        .expect(200);

      expect(response.body.data.quotes).toHaveLength(3);
      expect(response.body.data.pagination.hasMore).toBe(true);
      expect(response.body.data.pagination.totalPages).toBe(2);
    });

    it('should return empty array for project without quotes', async () => {
      const newProject = await prisma.project.create({
        data: {
          name: 'New Project',
          userId: testProject.userId,
          status: 'PLANNING'
        }
      });

      const response = await request(app)
        .get(`/api/projects/${newProject.id}/quotes`)
        .expect(200);

      expect(response.body.data.quotes).toHaveLength(0);
      expect(response.body.data.pagination.total).toBe(0);
    });
  });

  describe('PUT /api/quotes/:quoteId/status', () => {
    beforeEach(async () => {
      testQuote = await prisma.quote.create({
        data: {
          projectId: testProject.id,
          quoteNumber: 'Q-TEST-001',
          status: 'DRAFT',
          documentPath: 'quotes/test/Q-TEST-001.pdf',
          subtotal: 12750.00,
          vatAmount: 3187.50,
          totalAmount: 15937.50,
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      });
    });

    it('should update quote status to SENT', async () => {
      const updateData = {
        status: 'SENT',
        notes: 'Quote sent to client'
      };

      const response = await request(app)
        .put(`/api/quotes/${testQuote.id}/status`)
        .send(updateData)
        .expect(200);

      expect(response.body.data.status).toBe('SENT');
      expect(response.body.data.sentAt).toBeTruthy();
      expect(response.body.data.notes).toBe('Quote sent to client');
    });

    it('should update quote status to ACCEPTED', async () => {
      // First update to SENT
      await prisma.quote.update({
        where: { id: testQuote.id },
        data: { status: 'SENT', sentAt: new Date() }
      });

      const updateData = {
        status: 'ACCEPTED'
      };

      const response = await request(app)
        .put(`/api/quotes/${testQuote.id}/status`)
        .send(updateData)
        .expect(200);

      expect(response.body.data.status).toBe('ACCEPTED');
      expect(response.body.data.acceptedAt).toBeTruthy();
    });

    it('should reject invalid status transitions', async () => {
      const updateData = {
        status: 'ACCEPTED' // Can't go directly from DRAFT to ACCEPTED
      };

      const response = await request(app)
        .put(`/api/quotes/${testQuote.id}/status`)
        .send(updateData)
        .expect(400);

      expect(response.body.message).toContain('Invalid status transition');
    });

    it('should validate status values', async () => {
      const updateData = {
        status: 'INVALID_STATUS'
      };

      await request(app)
        .put(`/api/quotes/${testQuote.id}/status`)
        .send(updateData)
        .expect(400);
    });

    it('should handle non-existent quote', async () => {
      const updateData = {
        status: 'SENT'
      };

      await request(app)
        .put('/api/quotes/non-existent-id/status')
        .send(updateData)
        .expect(404);
    });
  });

  describe('GET /api/quotes/:quoteId', () => {
    beforeEach(async () => {
      testQuote = await prisma.quote.create({
        data: {
          projectId: testProject.id,
          quoteNumber: 'Q-TEST-001',
          status: 'DRAFT',
          documentPath: 'quotes/test/Q-TEST-001.pdf',
          subtotal: 12750.00,
          vatAmount: 3187.50,
          totalAmount: 15937.50,
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      });
    });

    it('should get quote details', async () => {
      const response = await request(app)
        .get(`/api/quotes/${testQuote.id}`)
        .expect(200);

      expect(response.body.data).toHaveProperty('id', testQuote.id);
      expect(response.body.data).toHaveProperty('quoteNumber', 'Q-TEST-001');
      expect(response.body.data).toHaveProperty('status', 'DRAFT');
      expect(response.body.data).toHaveProperty('project');
      expect(response.body.data.project).toHaveProperty('name', testProject.name);
    });

    it('should handle non-existent quote', async () => {
      await request(app)
        .get('/api/quotes/non-existent-id')
        .expect(404);
    });
  });

  describe('Quote numbering system', () => {
    it('should generate unique quote numbers', async () => {
      const quoteData = {
        clientName: 'Test Client',
        clientAddress: 'Test Address',
        validityDays: 30
      };

      // Generate first quote
      const response1 = await request(app)
        .post(`/api/projects/${testProject.id}/generate-quote`)
        .send(quoteData)
        .expect(201);

      // Generate second quote
      const response2 = await request(app)
        .post(`/api/projects/${testProject.id}/generate-quote`)
        .send(quoteData)
        .expect(201);

      const quoteNumber1 = response1.body.data.quote.quoteNumber;
      const quoteNumber2 = response2.body.data.quote.quoteNumber;

      expect(quoteNumber1).not.toBe(quoteNumber2);
      expect(quoteNumber1).toMatch(/^Q-.*-001$/);
      expect(quoteNumber2).toMatch(/^Q-.*-002$/);
    });
  });
});