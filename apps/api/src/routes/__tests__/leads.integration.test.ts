import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import {
  createTestUser,
  createTestLead,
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

describe('Leads API Integration Tests', () => {
  let app: express.Application;
  let testUser: any;
  let managerUser: any;
  let adminUser: any;
  let testLead: any;

  beforeAll(async () => {
    // Setup test app
    app = express();
    app.use(express.json());
    
    // Import leads routes
    const { default: leadsRouter } = await import('../leads');
    app.use('/api/leads', leadsRouter);
    
    // Create test data
    testUser = createTestUser({ role: 'USER' });
    managerUser = createTestUser({ role: 'MANAGER' });
    adminUser = createTestUser({ role: 'ADMIN' });
    testLead = createTestLead({ assignedUserId: testUser.id });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/leads', () => {
    it('should return leads with pagination and filters', async () => {
      const testLeads = [
        testLead,
        createTestLead({ 
          firstName: 'Jane',
          lastName: 'Smith',
          status: 'QUALIFIED',
          assignedUserId: testUser.id 
        })
      ];

      mockPrisma.lead.findMany.mockResolvedValue(testLeads);
      mockPrisma.lead.count.mockResolvedValue(2);

      const response = await request(app)
        .get('/api/leads')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.pagination).toMatchObject({
        total: 2,
        page: 1,
        limit: 20
      });

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            assignedUser: true,
            documents: true,
            activities: true
          }),
          skip: 0,
          take: 20
        })
      );
    });

    it('should filter leads by status', async () => {
      const qualifiedLeads = [
        createTestLead({ status: 'QUALIFIED' })
      ];

      mockPrisma.lead.findMany.mockResolvedValue(qualifiedLeads);
      mockPrisma.lead.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/api/leads?status=QUALIFIED')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'QUALIFIED'
          })
        })
      );

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(1);
    });

    it('should search leads by name and email', async () => {
      const searchResults = [testLead];

      mockPrisma.lead.findMany.mockResolvedValue(searchResults);
      mockPrisma.lead.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/api/leads?search=john')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { firstName: { contains: 'john', mode: 'insensitive' } },
              { lastName: { contains: 'john', mode: 'insensitive' } },
              { email: { contains: 'john', mode: 'insensitive' } },
              { company: { contains: 'john', mode: 'insensitive' } }
            ])
          })
        })
      );

      expectSuccessResponse(response);
    });

    it('should require authentication', async () => {
      const response = await request(app)
        .get('/api/leads')
        .expect(401);

      expectAuthError(response);
    });
  });

  describe('GET /api/leads/:id', () => {
    it('should return lead with full details', async () => {
      const fullLead = {
        ...testLead,
        assignedUser: testUser,
        documents: [
          {
            id: 'doc-1',
            filename: 'lead-document.pdf',
            leadId: testLead.id
          }
        ],
        activities: [
          {
            id: 'activity-1',
            type: 'CALL',
            description: 'Initial contact call',
            leadId: testLead.id,
            createdAt: new Date()
          }
        ],
        salesCases: []
      };

      mockPrisma.lead.findUnique.mockResolvedValue(fullLead);

      const response = await request(app)
        .get(`/api/leads/${testLead.id}`)
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.lead.findUnique).toHaveBeenCalledWith({
        where: { id: testLead.id },
        include: expect.objectContaining({
          assignedUser: true,
          documents: true,
          activities: true,
          salesCases: true
        })
      });

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        firstName: testLead.firstName,
        lastName: testLead.lastName,
        email: testLead.email
      });
      expect(response.body.data.documents).toHaveLength(1);
      expect(response.body.data.activities).toHaveLength(1);
    });

    it('should return 404 for non-existent lead', async () => {
      mockPrisma.lead.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/leads/non-existent-id')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(404);

      expectNotFoundError(response);
    });
  });

  describe('POST /api/leads', () => {
    it('should create a new lead', async () => {
      const newLeadData = {
        firstName: 'New',
        lastName: 'Lead',
        email: 'newlead@example.com',
        phone: '+45 12345678',
        company: 'New Company',
        status: 'NEW',
        source: 'WEBSITE',
        estimatedValue: 50000,
        notes: 'Interested in floor renovation',
        address: 'New Address 123',
        city: 'Copenhagen',
        postalCode: '2100',
        assignedUserId: testUser.id
      };

      const createdLead = {
        id: 'new-lead-id',
        ...newLeadData,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      mockPrisma.user.findUnique.mockResolvedValue(testUser);
      mockPrisma.lead.create.mockResolvedValue(createdLead);

      const response = await request(app)
        .post('/api/leads')
        .set('x-test-user', JSON.stringify(managerUser))
        .send(newLeadData)
        .expect(201);

      expect(mockPrisma.lead.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          firstName: 'New',
          lastName: 'Lead',
          email: 'newlead@example.com',
          status: 'NEW',
          assignedUserId: testUser.id
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.firstName).toBe('New');
      expect(response.body.data.email).toBe('newlead@example.com');
    });

    it('should validate required fields', async () => {
      const invalidData = {
        lastName: 'Lead',
        email: 'invalid-email'
      };

      const response = await request(app)
        .post('/api/leads')
        .set('x-test-user', JSON.stringify(managerUser))
        .send(invalidData)
        .expect(400);

      expectValidationError(response, 'firstName');
    });

    it('should validate email format', async () => {
      const invalidData = {
        firstName: 'Test',
        lastName: 'Lead',
        email: 'not-an-email',
        phone: '+45 12345678'
      };

      const response = await request(app)
        .post('/api/leads')
        .set('x-test-user', JSON.stringify(managerUser))
        .send(invalidData)
        .expect(400);

      expectValidationError(response, 'email');
    });

    it('should validate assigned user exists', async () => {
      const newLeadData = {
        firstName: 'Test',
        lastName: 'Lead',
        email: 'test@example.com',
        phone: '+45 12345678',
        assignedUserId: 'non-existent-user'
      };

      mockPrisma.user.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/leads')
        .set('x-test-user', JSON.stringify(managerUser))
        .send(newLeadData)
        .expect(400);

      expectValidationError(response, 'assigned user');
    });
  });

  describe('PUT /api/leads/:id', () => {
    it('should update a lead', async () => {
      const updateData = {
        status: 'QUALIFIED',
        estimatedValue: 75000,
        notes: 'Updated notes - very interested in premium flooring'
      };

      const updatedLead = {
        ...testLead,
        ...updateData,
        updatedAt: new Date()
      };

      mockPrisma.lead.findUnique.mockResolvedValue(testLead);
      mockPrisma.lead.update.mockResolvedValue(updatedLead);

      const response = await request(app)
        .put(`/api/leads/${testLead.id}`)
        .set('x-test-user', JSON.stringify(testUser))
        .send(updateData)
        .expect(200);

      expect(mockPrisma.lead.update).toHaveBeenCalledWith({
        where: { id: testLead.id },
        data: expect.objectContaining({
          status: 'QUALIFIED',
          estimatedValue: 75000,
          notes: 'Updated notes - very interested in premium flooring'
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.status).toBe('QUALIFIED');
      expect(response.body.data.estimatedValue).toBe(75000);
    });

    it('should return 404 for non-existent lead', async () => {
      mockPrisma.lead.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .put('/api/leads/non-existent-id')
        .set('x-test-user', JSON.stringify(testUser))
        .send({ status: 'QUALIFIED' })
        .expect(404);

      expectNotFoundError(response);
    });

    it('should validate status transitions', async () => {
      const invalidTransition = {
        status: 'CLOSED_WON' // Can't go directly from NEW to CLOSED_WON
      };

      mockPrisma.lead.findUnique.mockResolvedValue({ 
        ...testLead, 
        status: 'NEW' 
      });

      const response = await request(app)
        .put(`/api/leads/${testLead.id}`)
        .set('x-test-user', JSON.stringify(testUser))
        .send(invalidTransition)
        .expect(400);

      expectValidationError(response, 'status transition');
    });
  });

  describe('POST /api/leads/:id/activities', () => {
    it('should add activity to lead', async () => {
      const activityData = {
        type: 'CALL',
        description: 'Follow-up call about pricing',
        scheduledDate: new Date().toISOString(),
        duration: 30
      };

      const newActivity = {
        id: 'activity-id',
        ...activityData,
        leadId: testLead.id,
        userId: testUser.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      mockPrisma.lead.findUnique.mockResolvedValue(testLead);
      mockPrisma.leadActivity.create.mockResolvedValue(newActivity);

      const response = await request(app)
        .post(`/api/leads/${testLead.id}/activities`)
        .set('x-test-user', JSON.stringify(testUser))
        .send(activityData)
        .expect(201);

      expect(mockPrisma.leadActivity.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'CALL',
          description: 'Follow-up call about pricing',
          leadId: testLead.id,
          userId: testUser.id
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.type).toBe('CALL');
    });
  });

  describe('GET /api/leads/analytics', () => {
    it('should return lead analytics', async () => {
      const analyticsData = {
        totalLeads: 100,
        newLeads: 15,
        qualifiedLeads: 25,
        wonLeads: 30,
        conversionRate: 0.3,
        averageValue: 45000,
        leadsBySource: {
          WEBSITE: 40,
          REFERRAL: 25,
          COLD_CALL: 20,
          EMAIL_CAMPAIGN: 10,
          SOCIAL_MEDIA: 5
        },
        leadsThisMonth: 15,
        leadsTrend: '+12%'
      };

      // Mock the complex queries for analytics
      mockPrisma.lead.count
        .mockResolvedValueOnce(100) // totalLeads
        .mockResolvedValueOnce(15)  // newLeads
        .mockResolvedValueOnce(25)  // qualifiedLeads
        .mockResolvedValueOnce(30); // wonLeads

      mockPrisma.lead.aggregate.mockResolvedValue({
        _avg: { estimatedValue: 45000 }
      });

      mockPrisma.lead.groupBy.mockResolvedValue([
        { source: 'WEBSITE', _count: { id: 40 } },
        { source: 'REFERRAL', _count: { id: 25 } },
        { source: 'COLD_CALL', _count: { id: 20 } },
        { source: 'EMAIL_CAMPAIGN', _count: { id: 10 } },
        { source: 'SOCIAL_MEDIA', _count: { id: 5 } }
      ]);

      const response = await request(app)
        .get('/api/leads/analytics')
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        totalLeads: expect.any(Number),
        conversionRate: expect.any(Number),
        averageValue: expect.any(Number),
        leadsBySource: expect.any(Object)
      });
    });
  });

  describe('DELETE /api/leads/:id', () => {
    it('should delete a lead (admin only)', async () => {
      mockPrisma.lead.findUnique.mockResolvedValue(testLead);
      mockPrisma.lead.delete.mockResolvedValue(testLead);

      const response = await request(app)
        .delete(`/api/leads/${testLead.id}`)
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(200);

      expect(mockPrisma.lead.delete).toHaveBeenCalledWith({
        where: { id: testLead.id }
      });

      expectSuccessResponse(response);
    });

    it('should return 404 for non-existent lead', async () => {
      mockPrisma.lead.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/leads/non-existent-id')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(404);

      expectNotFoundError(response);
    });

    it('should require admin role for deletion', async () => {
      mockPrisma.lead.findUnique.mockResolvedValue(testLead);

      const response = await request(app)
        .delete(`/api/leads/${testLead.id}`)
        .set('x-test-user', JSON.stringify(testUser))
        .expect(403);

      expect(response.body).toHaveProperty('error');
    });
  });

  afterAll(async () => {
    // Cleanup if needed
  });
});