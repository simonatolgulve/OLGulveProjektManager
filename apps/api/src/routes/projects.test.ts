import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app } from '../main';

const prisma = new PrismaClient();

describe('Projects API', () => {
  let testUser: any;

  beforeAll(async () => {
    // Create test user
    testUser = await prisma.user.create({
      data: {
        email: 'test@example.com',
        name: 'Test User',
        password: 'hashedpassword'
      }
    });
  });

  afterAll(async () => {
    // Clean up test data
    await prisma.project.deleteMany({
      where: { userId: testUser.id }
    });
    await prisma.user.delete({
      where: { id: testUser.id }
    });
    await prisma.$disconnect();
  });

  describe('POST /api/projects', () => {
    it('should create a new project successfully', async () => {
      const projectData = {
        name: 'Test Project',
        description: 'A test project for unit testing',
        address: '123 Test Street',
        city: 'Test City',
        postalCode: '12345',
        projectType: 'residential',
        userId: testUser.id
      };

      const response = await request(app)
        .post('/api/projects')
        .send(projectData)
        .expect(201);

      expect(response.body).toMatchObject({
        name: 'Test Project',
        description: 'A test project for unit testing',
        address: '123 Test Street',
        city: 'Test City',
        postalCode: '12345',
        projectType: 'residential',
        status: 'PLANNING',
        userId: testUser.id
      });

      expect(response.body.id).toBeDefined();
      expect(response.body.createdAt).toBeDefined();
      expect(response.body.user).toMatchObject({
        id: testUser.id,
        name: 'Test User',
        email: 'test@example.com'
      });
      expect(response.body._count).toMatchObject({
        documents: 0,
        rooms: 0
      });

      // Clean up
      await prisma.project.delete({
        where: { id: response.body.id }
      });
    });

    it('should validate required fields', async () => {
      const invalidData = {
        description: 'Missing name field',
        userId: testUser.id
      };

      await request(app)
        .post('/api/projects')
        .send(invalidData)
        .expect(400)
        .expect(res => {
          expect(res.body.message).toBe('Project name is required');
        });
    });

    it('should validate user ID format', async () => {
      const invalidData = {
        name: 'Test Project',
        userId: 'invalid-user-id'
      };

      await request(app)
        .post('/api/projects')
        .send(invalidData)
        .expect(400)
        .expect(res => {
          expect(res.body.message).toBe('Invalid user ID format');
        });
    });

    it('should return 404 for non-existent user', async () => {
      const projectData = {
        name: 'Test Project',
        userId: 'cm123456789012345678' // Valid format but non-existent
      };

      await request(app)
        .post('/api/projects')
        .send(projectData)
        .expect(404)
        .expect(res => {
          expect(res.body.message).toBe('User not found');
        });
    });
  });

  describe('GET /api/projects', () => {
    let testProjects: any[];

    beforeAll(async () => {
      testProjects = await Promise.all([
        prisma.project.create({
          data: {
            name: 'Project Alpha',
            description: 'First test project',
            status: 'PLANNING',
            userId: testUser.id
          }
        }),
        prisma.project.create({
          data: {
            name: 'Project Beta',
            description: 'Second test project',
            status: 'IN_PROGRESS',
            userId: testUser.id
          }
        })
      ]);
    });

    afterAll(async () => {
      await prisma.project.deleteMany({
        where: {
          id: {
            in: testProjects.map(p => p.id)
          }
        }
      });
    });

    it('should get all projects with pagination', async () => {
      const response = await request(app)
        .get('/api/projects')
        .expect(200);

      expect(response.body.items).toHaveLength(2);
      expect(response.body.pagination).toMatchObject({
        page: 1,
        limit: 10,
        total: 2,
        hasMore: false,
        totalPages: 1
      });

      // Check most recent first
      expect(response.body.items[0].name).toBe('Project Beta');
      expect(response.body.items[1].name).toBe('Project Alpha');
    });

    it('should filter projects by status', async () => {
      const response = await request(app)
        .get('/api/projects?status=PLANNING')
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]).toMatchObject({
        name: 'Project Alpha',
        status: 'PLANNING'
      });
    });

    it('should filter projects by user ID', async () => {
      const response = await request(app)
        .get(`/api/projects?userId=${testUser.id}`)
        .expect(200);

      expect(response.body.items).toHaveLength(2);
      response.body.items.forEach((project: any) => {
        expect(project.userId).toBe(testUser.id);
      });
    });

    it('should search projects by name', async () => {
      const response = await request(app)
        .get('/api/projects?search=Alpha')
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0].name).toBe('Project Alpha');
    });

    it('should support pagination', async () => {
      const response = await request(app)
        .get('/api/projects?page=1&limit=1')
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.pagination).toMatchObject({
        page: 1,
        limit: 1,
        total: 2,
        hasMore: true,
        totalPages: 2
      });
    });
  });

  describe('GET /api/projects/:id', () => {
    let testProject: any;
    let testDocument: any;
    let testRoom: any;

    beforeAll(async () => {
      testProject = await prisma.project.create({
        data: {
          name: 'Detailed Project',
          description: 'Project for detailed testing',
          userId: testUser.id
        }
      });

      testDocument = await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'test-doc.pdf',
          originalName: 'Test Document.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'COMPLETED',
          uploadPath: 'documents/test-doc.pdf'
        }
      });

      testRoom = await prisma.room.create({
        data: {
          projectId: testProject.id,
          name: 'Living Room',
          roomType: 'living_room',
          area: 25.5
        }
      });
    });

    afterAll(async () => {
      await prisma.document.deleteMany({
        where: { projectId: testProject.id }
      });
      await prisma.room.deleteMany({
        where: { projectId: testProject.id }
      });
      await prisma.project.delete({
        where: { id: testProject.id }
      });
    });

    it('should get project with full details', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: 'Detailed Project',
        description: 'Project for detailed testing',
        status: 'PLANNING',
        userId: testUser.id
      });

      expect(response.body.user).toMatchObject({
        id: testUser.id,
        name: 'Test User'
      });

      expect(response.body.documents).toHaveLength(1);
      expect(response.body.documents[0]).toMatchObject({
        id: testDocument.id,
        originalName: 'Test Document.pdf'
      });

      expect(response.body.rooms).toHaveLength(1);
      expect(response.body.rooms[0]).toMatchObject({
        id: testRoom.id,
        name: 'Living Room',
        roomType: 'living_room',
        area: 25.5
      });

      expect(response.body._count).toMatchObject({
        documents: 1,
        rooms: 1,
        estimates: 0
      });
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .get('/api/projects/non-existent-id')
        .expect(404);
    });
  });

  describe('PUT /api/projects/:id', () => {
    let testProject: any;

    beforeAll(async () => {
      testProject = await prisma.project.create({
        data: {
          name: 'Update Test Project',
          description: 'Project for update testing',
          status: 'PLANNING',
          userId: testUser.id
        }
      });
    });

    afterAll(async () => {
      await prisma.project.delete({
        where: { id: testProject.id }
      });
    });

    it('should update project successfully', async () => {
      const updateData = {
        name: 'Updated Project Name',
        description: 'Updated description',
        status: 'IN_PROGRESS',
        address: '456 Updated Street',
        city: 'Updated City'
      };

      const response = await request(app)
        .put(`/api/projects/${testProject.id}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: 'Updated Project Name',
        description: 'Updated description',
        status: 'IN_PROGRESS',
        address: '456 Updated Street',
        city: 'Updated City',
        userId: testUser.id
      });
    });

    it('should update only provided fields', async () => {
      const partialUpdate = {
        description: 'Partially updated description'
      };

      const response = await request(app)
        .put(`/api/projects/${testProject.id}`)
        .send(partialUpdate)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: 'Updated Project Name', // Should remain unchanged
        description: 'Partially updated description', // Should be updated
        status: 'IN_PROGRESS' // Should remain unchanged
      });
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .put('/api/projects/non-existent-id')
        .send({ name: 'Updated Name' })
        .expect(404);
    });
  });

  describe('DELETE /api/projects/:id', () => {
    it('should delete empty project successfully', async () => {
      const testProject = await prisma.project.create({
        data: {
          name: 'Delete Test Project',
          userId: testUser.id
        }
      });

      const response = await request(app)
        .delete(`/api/projects/${testProject.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        message: 'Project deleted successfully',
        id: testProject.id
      });

      // Verify project is deleted
      const deletedProject = await prisma.project.findUnique({
        where: { id: testProject.id }
      });
      expect(deletedProject).toBeNull();
    });

    it('should prevent deletion of project with dependencies', async () => {
      const testProject = await prisma.project.create({
        data: {
          name: 'Project with Dependencies',
          userId: testUser.id
        }
      });

      // Add a document to create dependency
      await prisma.document.create({
        data: {
          projectId: testProject.id,
          filename: 'dependency-test.pdf',
          originalName: 'Dependency Test.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          status: 'COMPLETED',
          uploadPath: 'documents/dependency-test.pdf'
        }
      });

      const response = await request(app)
        .delete(`/api/projects/${testProject.id}`)
        .expect(409);

      expect(response.body).toMatchObject({
        error: 'Conflict',
        message: 'Cannot delete project with existing documents, rooms, or estimates'
      });

      expect(response.body.details).toMatchObject({
        documents: 1,
        rooms: 0,
        estimates: 0
      });

      // Clean up
      await prisma.document.deleteMany({
        where: { projectId: testProject.id }
      });
      await prisma.project.delete({
        where: { id: testProject.id }
      });
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .delete('/api/projects/non-existent-id')
        .expect(404);
    });
  });

  describe('GET /api/projects/:id/stats', () => {
    let testProject: any;

    beforeAll(async () => {
      testProject = await prisma.project.create({
        data: {
          name: 'Stats Test Project',
          userId: testUser.id
        }
      });

      // Add test data
      await Promise.all([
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
        }),
        prisma.room.create({
          data: {
            projectId: testProject.id,
            name: 'Kitchen',
            roomType: 'kitchen',
            area: 15.0
          }
        }),
        prisma.room.create({
          data: {
            projectId: testProject.id,
            name: 'Bedroom',
            roomType: 'bedroom',
            area: 20.0
          }
        })
      ]);
    });

    afterAll(async () => {
      await prisma.document.deleteMany({
        where: { projectId: testProject.id }
      });
      await prisma.room.deleteMany({
        where: { projectId: testProject.id }
      });
      await prisma.project.delete({
        where: { id: testProject.id }
      });
    });

    it('should return project statistics', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/stats`)
        .expect(200);

      expect(response.body.documents).toMatchObject({
        completed: 1,
        pending: 1
      });

      expect(response.body.rooms).toMatchObject({
        totalCount: 2,
        totalArea: 35.0
      });

      expect(response.body.rooms.byType).toHaveLength(2);
      expect(response.body.rooms.byType).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'kitchen',
            count: 1,
            totalArea: 15.0
          }),
          expect.objectContaining({
            type: 'bedroom',
            count: 1,
            totalArea: 20.0
          })
        ])
      );

      expect(response.body.project).toMatchObject({
        status: 'PLANNING'
      });

      expect(response.body.project.daysSinceCreation).toBeGreaterThanOrEqual(0);
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .get('/api/projects/non-existent-id/stats')
        .expect(404);
    });
  });
});