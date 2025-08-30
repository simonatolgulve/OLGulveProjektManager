import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import {
  createTestUser,
  createTestProject,
  createTestLead,
  createMockPrismaClient,
  expectSuccessResponse,
  expectNotFoundError,
  expectValidationError,
  expectAuthError,
  expectForbiddenError
} from '../../test-utils';

// Mock Prisma
const mockPrisma = createMockPrismaClient();
jest.mock('../../lib/prisma', () => ({
  prisma: mockPrisma,
}));

// Mock auth middleware
jest.mock('../../middleware/auth', () => ({
  authenticateUser: (req: any, res: any, next: any) => {
    req.user = req.headers['x-test-user'] ? JSON.parse(req.headers['x-test-user'] as string) : null;
    next();
  },
  requireAuth: (req: any, res: any, next: any) => {
    req.user = req.headers['x-test-user'] ? JSON.parse(req.headers['x-test-user'] as string) : null;
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    next();
  },
  authenticateToken: (req: any, res: any, next: any) => {
    req.user = req.headers['x-test-user'] ? JSON.parse(req.headers['x-test-user'] as string) : null;
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    next();
  },
  AuthenticatedRequest: jest.fn(),
}));

// Mock RBAC middleware
jest.mock('../../middleware/rbac', () => ({
  requireRole: (roles: string[]) => (req: any, res: any, next: any) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  },
}));

describe('Projects API Integration Tests', () => {
  let app: express.Application;
  let testUser: any;
  let managerUser: any;
  let adminUser: any;
  let testProject: any;
  let testLead: any;

  beforeAll(async () => {
    // Setup test app
    app = express();
    app.use(express.json());
    
    // Import projects routes
    const { default: projectsRouter } = await import('../projects');
    app.use('/api/projects', projectsRouter);
    
    // Create test data
    testUser = createTestUser({ role: 'USER' });
    managerUser = createTestUser({ role: 'MANAGER' });
    adminUser = createTestUser({ role: 'ADMIN' });
    testLead = createTestLead();
    testProject = createTestProject({ 
      projectManagerId: managerUser.id,
      leadId: testLead.id 
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/projects', () => {
    it('should return projects with pagination', async () => {
      const testProjects = [
        testProject,
        createTestProject({ name: 'Project 2', projectManagerId: managerUser.id })
      ];

      mockPrisma.project.findMany.mockResolvedValue(testProjects);
      mockPrisma.project.count.mockResolvedValue(2);

      const response = await request(app)
        .get('/api/projects')
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.pagination).toMatchObject({
        total: 2,
        page: 1,
        limit: 20
      });

      expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            projectManager: expect.any(Object),
            lead: expect.any(Object),
            rooms: expect.any(Object),
            documents: expect.any(Object)
          }),
          skip: 0,
          take: 20
        })
      );
    });

    it('should filter projects by status', async () => {
      const activeProjects = [
        createTestProject({ status: 'IN_PROGRESS' })
      ];

      mockPrisma.project.findMany.mockResolvedValue(activeProjects);
      mockPrisma.project.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/api/projects?status=IN_PROGRESS')
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(200);

      expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'IN_PROGRESS'
          })
        })
      );

      expectSuccessResponse(response);
      expect(response.body.data).toHaveLength(1);
    });

    it('should filter projects by project manager for non-admin users', async () => {
      const userProjects = [testProject];

      mockPrisma.project.findMany.mockResolvedValue(userProjects);
      mockPrisma.project.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/api/projects')
        .set('x-test-user', JSON.stringify(testUser))
        .expect(200);

      expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { projectManagerId: testUser.id },
              { assignedUsers: { some: { id: testUser.id } } }
            ])
          })
        })
      );
    });

    it('should allow admin users to see all projects', async () => {
      const allProjects = [
        testProject,
        createTestProject({ name: 'Another Project' })
      ];

      mockPrisma.project.findMany.mockResolvedValue(allProjects);
      mockPrisma.project.count.mockResolvedValue(2);

      const response = await request(app)
        .get('/api/projects')
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(200);

      // Admin should not have filtering by user
      expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({
            projectManagerId: adminUser.id
          })
        })
      );
    });
  });

  describe('GET /api/projects/:id', () => {
    it('should return project with full details', async () => {
      const fullProject = {
        ...testProject,
        projectManager: managerUser,
        lead: testLead,
        rooms: [
          {
            id: 'room-1',
            name: 'Living Room',
            area: 25.5,
            projectId: testProject.id
          }
        ],
        documents: [
          {
            id: 'doc-1',
            filename: 'floor-plan.pdf',
            projectId: testProject.id
          }
        ],
        timeEntries: [],
        estimates: [],
        changeOrders: []
      };

      mockPrisma.project.findUnique.mockResolvedValue(fullProject);

      const response = await request(app)
        .get(`/api/projects/${testProject.id}`)
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(200);

      expect(mockPrisma.project.findUnique).toHaveBeenCalledWith({
        where: { id: testProject.id },
        include: expect.objectContaining({
          projectManager: true,
          lead: true,
          rooms: true,
          documents: true,
          timeEntries: true,
          estimates: true,
          changeOrders: true
        })
      });

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        name: testProject.name,
        status: testProject.status
      });
      expect(response.body.data.projectManager).toBeDefined();
      expect(response.body.data.rooms).toHaveLength(1);
      expect(response.body.data.documents).toHaveLength(1);
    });

    it('should return 404 for non-existent project', async () => {
      mockPrisma.project.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/projects/non-existent-id')
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(404);

      expectNotFoundError(response);
    });

    it('should restrict access to unauthorized users', async () => {
      const restrictedProject = {
        ...testProject,
        projectManagerId: 'other-manager-id'
      };

      mockPrisma.project.findUnique.mockResolvedValue(restrictedProject);

      const response = await request(app)
        .get(`/api/projects/${testProject.id}`)
        .set('x-test-user', JSON.stringify(testUser))
        .expect(403);

      expectForbiddenError(response);
    });
  });

  describe('POST /api/projects', () => {
    it('should create a new project', async () => {
      const newProjectData = {
        name: 'New Project',
        description: 'New project description',
        status: 'PLANNING',
        priority: 'MEDIUM',
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        budget: 100000,
        clientName: 'Test Client',
        clientEmail: 'client@test.com',
        clientPhone: '+45 12345678',
        address: 'Test Address 123',
        city: 'Copenhagen',
        postalCode: '2100',
        projectManagerId: managerUser.id,
        leadId: testLead.id
      };

      const createdProject = {
        id: 'new-project-id',
        ...newProjectData,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      mockPrisma.user.findUnique.mockResolvedValue(managerUser);
      mockPrisma.lead.findUnique.mockResolvedValue(testLead);
      mockPrisma.project.create.mockResolvedValue(createdProject);

      const response = await request(app)
        .post('/api/projects')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(newProjectData)
        .expect(201);

      expect(mockPrisma.project.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'New Project',
          status: 'PLANNING',
          budget: 100000,
          projectManagerId: managerUser.id,
          leadId: testLead.id
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.name).toBe('New Project');
    });

    it('should validate required fields', async () => {
      const invalidData = {
        description: 'Missing name and other required fields'
      };

      const response = await request(app)
        .post('/api/projects')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(invalidData)
        .expect(400);

      expectValidationError(response, 'name');
    });

    it('should validate project manager exists', async () => {
      const newProjectData = {
        name: 'New Project',
        description: 'Test project',
        status: 'PLANNING',
        budget: 100000,
        clientName: 'Test Client',
        projectManagerId: 'non-existent-user-id'
      };

      mockPrisma.user.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/projects')
        .set('x-test-user', JSON.stringify(adminUser))
        .send(newProjectData)
        .expect(400);

      expectValidationError(response, 'project manager');
    });

    it('should require manager or admin role', async () => {
      const newProjectData = {
        name: 'New Project',
        description: 'Test project',
        status: 'PLANNING',
        budget: 100000,
        clientName: 'Test Client',
        projectManagerId: managerUser.id
      };

      const response = await request(app)
        .post('/api/projects')
        .set('x-test-user', JSON.stringify(testUser))
        .send(newProjectData)
        .expect(403);

      expectForbiddenError(response);
    });
  });

  describe('PUT /api/projects/:id', () => {
    it('should update a project', async () => {
      const updateData = {
        name: 'Updated Project Name',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        budget: 120000
      };

      const updatedProject = {
        ...testProject,
        ...updateData,
        updatedAt: new Date()
      };

      mockPrisma.project.findUnique.mockResolvedValue(testProject);
      mockPrisma.project.update.mockResolvedValue(updatedProject);

      const response = await request(app)
        .put(`/api/projects/${testProject.id}`)
        .set('x-test-user', JSON.stringify(managerUser))
        .send(updateData)
        .expect(200);

      expect(mockPrisma.project.update).toHaveBeenCalledWith({
        where: { id: testProject.id },
        data: expect.objectContaining({
          name: 'Updated Project Name',
          status: 'IN_PROGRESS',
          priority: 'HIGH',
          budget: 120000
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.name).toBe('Updated Project Name');
    });

    it('should return 404 for non-existent project', async () => {
      mockPrisma.project.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .put('/api/projects/non-existent-id')
        .set('x-test-user', JSON.stringify(managerUser))
        .send({ name: 'Updated Name' })
        .expect(404);

      expectNotFoundError(response);
    });
  });

  describe('POST /api/projects/:id/time-entries', () => {
    it('should add time entry to project', async () => {
      const timeEntryData = {
        description: 'Floor installation',
        hours: 8,
        date: new Date().toISOString(),
        userId: testUser.id,
        hourlyRate: 500
      };

      const newTimeEntry = {
        id: 'time-entry-id',
        ...timeEntryData,
        projectId: testProject.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      mockPrisma.project.findUnique.mockResolvedValue(testProject);
      mockPrisma.user.findUnique.mockResolvedValue(testUser);
      mockPrisma.timeEntry.create.mockResolvedValue(newTimeEntry);

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/time-entries`)
        .set('x-test-user', JSON.stringify(managerUser))
        .send(timeEntryData)
        .expect(201);

      expect(mockPrisma.timeEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          description: 'Floor installation',
          hours: 8,
          projectId: testProject.id,
          userId: testUser.id,
          hourlyRate: 500
        }),
        include: expect.any(Object)
      });

      expectSuccessResponse(response);
      expect(response.body.data.hours).toBe(8);
    });
  });

  describe('GET /api/projects/:id/financial-overview', () => {
    it('should return project financial summary', async () => {
      const projectWithFinancials = {
        ...testProject,
        budget: 100000,
        timeEntries: [
          { hours: 8, hourlyRate: 500 },
          { hours: 6, hourlyRate: 600 }
        ],
        estimates: [
          { totalAmount: 25000 }
        ],
        changeOrders: [
          { amount: 5000, status: 'APPROVED' }
        ]
      };

      mockPrisma.project.findUnique.mockResolvedValue(projectWithFinancials);

      const response = await request(app)
        .get(`/api/projects/${testProject.id}/financial-overview`)
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data).toMatchObject({
        budget: 100000,
        totalLaborCost: expect.any(Number),
        totalMaterialCost: expect.any(Number),
        totalChangeOrders: expect.any(Number),
        profitMargin: expect.any(Number)
      });
    });
  });

  describe('DELETE /api/projects/:id', () => {
    it('should delete a project (admin only)', async () => {
      mockPrisma.project.findUnique.mockResolvedValue(testProject);
      mockPrisma.project.delete.mockResolvedValue(testProject);

      const response = await request(app)
        .delete(`/api/projects/${testProject.id}`)
        .set('x-test-user', JSON.stringify(adminUser))
        .expect(200);

      expect(mockPrisma.project.delete).toHaveBeenCalledWith({
        where: { id: testProject.id }
      });

      expectSuccessResponse(response);
    });

    it('should deny deletion for non-admin users', async () => {
      mockPrisma.project.findUnique.mockResolvedValue(testProject);

      const response = await request(app)
        .delete(`/api/projects/${testProject.id}`)
        .set('x-test-user', JSON.stringify(managerUser))
        .expect(403);

      expectForbiddenError(response);
    });
  });

  afterAll(async () => {
    // Cleanup if needed
  });
});