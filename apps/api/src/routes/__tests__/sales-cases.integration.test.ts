import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import {
  createTestUser,
  createTestLead,
  createTestProject,
  createMockPrismaClient,
  expectSuccessResponse,
  expectNotFoundError,
  expectValidationError,
  expectAuthError
} from '../../test-utils';

// Mock Prisma
const mockPrisma = createMockPrismaClient();
jest.mock('../../lib/prisma', () => ({
  prisma: mockPrisma,
}));

// Mock auth middleware
jest.mock('../middleware/auth', () => ({
  authenticateUser: jest.fn((req: any, res: any, next: any) => next()),
  requireAuth: jest.fn((req: any, res: any, next: any) => next()),
  authenticateToken: jest.fn((req: any, res: any, next: any) => next()),
  AuthenticatedRequest: jest.fn(),
}));

describe('Sales Cases API Integration Tests', () => {
  let app: express.Application;
  let testUser: any;
  let adminUser: any;
  let testLead: any;

  beforeAll(async () => {
    // Setup test app
    app = express();
    app.use(express.json());
    
    // Import sales cases routes
    const { default: salesCasesRouter } = await import('../sales-cases');
    app.use('/api/sales-cases', salesCasesRouter);
    
    // Create test data
    testUser = createTestUser({ role: 'USER' });
    adminUser = createTestUser({ role: 'ADMIN' });
    testLead = createTestLead();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/sales-cases', () => {
    it('should return sales cases for authenticated user', async () => {
      const testSalesCases = [
        {
          id: '1',
          title: 'Test Case 1',
          description: 'Test Description',
          status: 'ACTIVE',
          value: 50000,
          probability: 0.8,
          expectedCloseDate: new Date(),
          assignedUserId: testUser.id,
          leadId: testLead.id,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '2',
          title: 'Test Case 2', 
          description: 'Test Description 2',
          status: 'WON',
          value: 75000,
          probability: 1.0,
          expectedCloseDate: new Date(),
          assignedUserId: testUser.id,
          leadId: testLead.id,
          createdAt: new Date(),
          updatedAt: new Date(),
        }
      ];

      mockPrisma.salesCase.findMany.mockResolvedValue(testSalesCases);
      mockPrisma.salesCase.count.mockResolvedValue(2);

      const response = await request(app)
        .get('/api/sales-cases')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.data[0]).toMatchObject({
        title: 'Test Case 1',
        status: 'ACTIVE',
        value: 50000
      });
      expect(response.body.pagination).toMatchObject({
        total: 2,
        page: 1,
        limit: 20
      });
    });

    it('should filter sales cases by status', async () => {
      const wonCases = [
        {
          id: '2',
          title: 'Won Case',
          status: 'WON',
          value: 75000,
          assignedUserId: testUser.id,
        }
      ];

      mockPrisma.salesCase.findMany.mockResolvedValue(wonCases);
      mockPrisma.salesCase.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/api/sales-cases?status=WON')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.salesCase.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'WON'
          })
        })
      );

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].status).toBe('WON');
    });

    it('should require authentication', async () => {
      const response = await request(app)
        .get('/api/sales-cases')
        .expect(401);

      expectAuthError(response);
    });
  });

  describe('GET /api/sales-cases/:id', () => {
    it('should return a specific sales case with related data', async () => {
      const testSalesCase = {
        id: '1',
        title: 'Test Case',
        description: 'Test Description',
        status: 'ACTIVE',
        value: 50000,
        probability: 0.8,
        expectedCloseDate: new Date(),
        assignedUserId: testUser.id,
        leadId: testLead.id,
        createdAt: new Date(),
        updatedAt: new Date(),
        lead: testLead,
        assignedUser: testUser,
        project: null,
        activities: [],
        notes: []
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(testSalesCase);

      const response = await request(app)
        .get('/api/sales-cases/1')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.salesCase.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: expect.objectContaining({
          lead: true,
          assignedUser: true,
          project: true,
          activities: true,
          notes: true
        })
      });

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        title: 'Test Case',
        status: 'ACTIVE',
        value: 50000
      });
      expect(response.body.data.lead).toBeDefined();
      expect(response.body.data.assignedUser).toBeDefined();
    });

    it('should return 404 for non-existent sales case', async () => {
      mockPrisma.salesCase.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/sales-cases/non-existent-id')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(404);

      expectNotFoundError(response);
    });
  });

  describe('POST /api/sales-cases', () => {
    it('should create a new sales case', async () => {
      const newSalesCaseData = {
        title: 'New Sales Case',
        description: 'New case description',
        status: 'ACTIVE',
        value: 25000,
        probability: 0.5,
        expectedCloseDate: new Date().toISOString(),
        leadId: testLead.id,
        assignedUserId: testUser.id
      };

      const createdSalesCase = {
        id: 'new-case-id',
        ...newSalesCaseData,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockPrisma.lead.findUnique.mockResolvedValue(testLead);
      mockPrisma.user.findUnique.mockResolvedValue(testUser);
      mockPrisma.salesCase.create.mockResolvedValue(createdSalesCase);

      const response = await request(app)
        .post('/api/sales-cases')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(newSalesCaseData)
        .expect(201);

      expect(mockPrisma.salesCase.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: 'New Sales Case',
          status: 'ACTIVE',
          value: 25000,
          leadId: testLead.id,
          assignedUserId: testUser.id
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        title: 'New Sales Case',
        status: 'ACTIVE',
        value: 25000
      });
    });

    it('should validate required fields', async () => {
      const invalidData = {
        description: 'Missing title and other required fields'
      };

      const response = await request(app)
        .post('/api/sales-cases')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(invalidData)
        .expect(400);

      expectValidationError(response, 'title');
    });

    it('should validate that lead exists', async () => {
      const newSalesCaseData = {
        title: 'New Sales Case',
        description: 'New case description',
        status: 'ACTIVE',
        value: 25000,
        probability: 0.5,
        expectedCloseDate: new Date().toISOString(),
        leadId: 'non-existent-lead-id',
        assignedUserId: testUser.id
      };

      mockPrisma.lead.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/sales-cases')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(newSalesCaseData)
        .expect(400);

      expectValidationError(response, 'lead');
    });
  });

  describe('PUT /api/sales-cases/:id', () => {
    it('should update a sales case', async () => {
      const updateData = {
        title: 'Updated Sales Case',
        status: 'NEGOTIATION',
        value: 60000,
        probability: 0.9
      };

      const existingSalesCase = {
        id: '1',
        title: 'Original Title',
        status: 'ACTIVE',
        assignedUserId: testUser.id
      };

      const updatedSalesCase = {
        ...existingSalesCase,
        ...updateData,
        updatedAt: new Date(),
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(existingSalesCase);
      mockPrisma.salesCase.update.mockResolvedValue(updatedSalesCase);

      const response = await request(app)
        .put('/api/sales-cases/1')
        .set('x-test-user', JSON.stringify(testUser))
        .send(updateData)
        .expect(200);

      expect(mockPrisma.salesCase.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: expect.objectContaining({
          title: 'Updated Sales Case',
          status: 'NEGOTIATION',
          value: 60000,
          probability: 0.9
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        title: 'Updated Sales Case',
        status: 'NEGOTIATION',
        value: 60000
      });
    });

    it('should return 404 for non-existent sales case', async () => {
      mockPrisma.salesCase.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .put('/api/sales-cases/non-existent-id')
        .set('x-test-user', JSON.stringify(testUser))
        .send({ title: 'Updated Title' })
        .expect(404);

      expectNotFoundError(response);
    });
  });

  describe('POST /api/sales-cases/:id/convert-to-project', () => {
    it('should convert won sales case to project', async () => {
      const wonSalesCase = {
        id: '1',
        title: 'Won Sales Case',
        description: 'Won case description',
        status: 'WON',
        value: 50000,
        leadId: testLead.id,
        assignedUserId: testUser.id,
        lead: testLead
      };

      const newProject = {
        id: 'new-project-id',
        name: 'Won Sales Case',
        description: 'Won case description',
        status: 'PLANNING',
        budget: 50000,
        clientName: testLead.firstName + ' ' + testLead.lastName,
        clientEmail: testLead.email,
        salesCaseId: '1'
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(wonSalesCase);
      mockPrisma.$transaction.mockImplementation(async (fn) => {
        return fn(mockPrisma);
      });
      mockPrisma.project.create.mockResolvedValue(newProject);
      mockPrisma.salesCase.update.mockResolvedValue({
        ...wonSalesCase,
        projectId: newProject.id
      });

      const response = await request(app)
        .post('/api/sales-cases/1/convert-to-project')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(200);

      expect(mockPrisma.project.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Won Sales Case',
          description: 'Won case description',
          status: 'PLANNING',
          budget: 50000,
          salesCaseId: '1'
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.project).toBeDefined();
      expect(response.body.data.project.name).toBe('Won Sales Case');
    });

    it('should not convert non-won sales case', async () => {
      const activeSalesCase = {
        id: '1',
        title: 'Active Sales Case',
        status: 'ACTIVE',
        value: 50000
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(activeSalesCase);

      const response = await request(app)
        .post('/api/sales-cases/1/convert-to-project')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(400);

      expectValidationError(response);
      expect(response.body.error).toContain('won');
    });
  });

  describe('DELETE /api/sales-cases/:id', () => {
    it('should delete a sales case', async () => {
      const existingSalesCase = {
        id: '1',
        title: 'Case to Delete',
        assignedUserId: testUser.id
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(existingSalesCase);
      mockPrisma.salesCase.delete.mockResolvedValue(existingSalesCase);

      const response = await request(app)
        .delete('/api/sales-cases/1')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(200);

      expect(mockPrisma.salesCase.delete).toHaveBeenCalledWith({
        where: { id: '1' }
      });

      expectSuccessResponse(response);
    });

    it('should return 404 for non-existent sales case', async () => {
      mockPrisma.salesCase.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/sales-cases/non-existent-id')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(404);

      expectNotFoundError(response);
    });

    it('should require admin role for deletion', async () => {
      const existingSalesCase = {
        id: '1',
        title: 'Case to Delete',
        assignedUserId: testUser.id
      };

      mockPrisma.salesCase.findUnique.mockResolvedValue(existingSalesCase);

      const response = await request(app)
        .delete('/api/sales-cases/1')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(403);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('admin');
    });
  });

  afterAll(async () => {
    // Cleanup if needed
  });
});