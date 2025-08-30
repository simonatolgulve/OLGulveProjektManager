import request from 'supertest';
import { app } from '../main';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

describe('Rooms API', () => {
  let testProject: any;
  let testRoom: any;

  beforeAll(async () => {
    // Create test user
    const testUser = await prisma.user.upsert({
      where: { email: 'test-rooms@example.com' },
      update: {},
      create: {
        email: 'test-rooms@example.com',
        name: 'Test User Rooms',
        password: 'hashed_password',
        role: 'USER'
      }
    });

    // Create test project
    testProject = await prisma.project.create({
      data: {
        name: 'Test Project for Rooms',
        description: 'Test project for room API testing',
        userId: testUser.id
      }
    });
  });

  afterAll(async () => {
    // Clean up
    await prisma.room.deleteMany({
      where: { projectId: testProject.id }
    });
    await prisma.project.delete({
      where: { id: testProject.id }
    });
    await prisma.user.delete({
      where: { email: 'test-rooms@example.com' }
    });
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    // Clean up rooms before each test
    await prisma.room.deleteMany({
      where: { projectId: testProject.id }
    });
  });

  describe('POST /api/projects/:projectId/rooms', () => {
    it('should create a new room', async () => {
      const roomData = {
        name: 'Living Room',
        roomType: 'LIVING_ROOM',
        area: 25.5,
        metadata: {
          polygon: [
            { x: 100, y: 100 },
            { x: 200, y: 100 },
            { x: 200, y: 200 },
            { x: 100, y: 200 }
          ],
          confidence: 0.85
        }
      };

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/rooms`)
        .send(roomData)
        .expect(201);

      expect(response.body).toMatchObject({
        name: 'Living Room',
        roomType: 'LIVING_ROOM',
        area: 25.5,
        projectId: testProject.id
      });
      expect(response.body.id).toBeDefined();
      expect(response.body.metadata).toMatchObject(roomData.metadata);

      testRoom = response.body;
    });

    it('should return 400 for invalid room data', async () => {
      const invalidData = {
        name: '', // Empty name should fail
        roomType: 'LIVING_ROOM'
      };

      const response = await request(app)
        .post(`/api/projects/${testProject.id}/rooms`)
        .send(invalidData)
        .expect(400);

      expect(response.body.error).toBe('Validation Error');
    });

    it('should return 404 for non-existent project', async () => {
      const roomData = {
        name: 'Test Room',
        roomType: 'BEDROOM'
      };

      await request(app)
        .post('/api/projects/non-existent-id/rooms')
        .send(roomData)
        .expect(404);
    });
  });

  describe('GET /api/projects/:projectId/rooms', () => {
    beforeEach(async () => {
      // Create test rooms
      testRoom = await prisma.room.create({
        data: {
          name: 'Living Room',
          roomType: 'LIVING_ROOM',
          area: 25.5,
          projectId: testProject.id,
          metadata: {
            polygon: [
              { x: 100, y: 100 },
              { x: 200, y: 100 },
              { x: 200, y: 200 },
              { x: 100, y: 200 }
            ]
          }
        }
      });
    });

    it('should get all rooms for a project', async () => {
      const response = await request(app)
        .get(`/api/projects/${testProject.id}/rooms`)
        .expect(200);

      expect(response.body).toHaveLength(1);
      expect(response.body[0]).toMatchObject({
        id: testRoom.id,
        name: 'Living Room',
        roomType: 'LIVING_ROOM',
        area: 25.5,
        projectId: testProject.id
      });
    });

    it('should return empty array for project with no rooms', async () => {
      await prisma.room.deleteMany({
        where: { projectId: testProject.id }
      });

      const response = await request(app)
        .get(`/api/projects/${testProject.id}/rooms`)
        .expect(200);

      expect(response.body).toHaveLength(0);
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .get('/api/projects/non-existent-id/rooms')
        .expect(404);
    });
  });

  describe('GET /api/rooms/:id', () => {
    beforeEach(async () => {
      testRoom = await prisma.room.create({
        data: {
          name: 'Living Room',
          roomType: 'LIVING_ROOM',
          area: 25.5,
          projectId: testProject.id
        }
      });
    });

    it('should get room by ID', async () => {
      const response = await request(app)
        .get(`/api/rooms/${testRoom.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testRoom.id,
        name: 'Living Room',
        roomType: 'LIVING_ROOM',
        area: 25.5,
        projectId: testProject.id
      });
      expect(response.body.project).toMatchObject({
        id: testProject.id,
        name: testProject.name
      });
    });

    it('should return 404 for non-existent room', async () => {
      await request(app)
        .get('/api/rooms/non-existent-id')
        .expect(404);
    });
  });

  describe('PUT /api/rooms/:id', () => {
    beforeEach(async () => {
      testRoom = await prisma.room.create({
        data: {
          name: 'Living Room',
          roomType: 'LIVING_ROOM',
          area: 25.5,
          projectId: testProject.id
        }
      });
    });

    it('should update room', async () => {
      const updateData = {
        name: 'Updated Living Room',
        area: 30.0,
        metadata: {
          polygon: [
            { x: 50, y: 50 },
            { x: 150, y: 50 },
            { x: 150, y:150 },
            { x: 50, y: 150 }
          ],
          confidence: 0.95
        }
      };

      const response = await request(app)
        .put(`/api/rooms/${testRoom.id}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testRoom.id,
        name: 'Updated Living Room',
        area: 30.0,
        projectId: testProject.id
      });
      expect(response.body.metadata).toMatchObject(updateData.metadata);
    });

    it('should return 404 for non-existent room', async () => {
      await request(app)
        .put('/api/rooms/non-existent-id')
        .send({ name: 'Updated Room' })
        .expect(404);
    });
  });

  describe('DELETE /api/rooms/:id', () => {
    beforeEach(async () => {
      testRoom = await prisma.room.create({
        data: {
          name: 'Living Room',
          roomType: 'LIVING_ROOM',
          area: 25.5,
          projectId: testProject.id
        }
      });
    });

    it('should delete room', async () => {
      const response = await request(app)
        .delete(`/api/rooms/${testRoom.id}`)
        .expect(200);

      expect(response.body).toMatchObject({
        message: 'Room deleted successfully',
        id: testRoom.id
      });

      // Verify room is deleted
      const deletedRoom = await prisma.room.findUnique({
        where: { id: testRoom.id }
      });
      expect(deletedRoom).toBeNull();
    });

    it('should return 404 for non-existent room', async () => {
      await request(app)
        .delete('/api/rooms/non-existent-id')
        .expect(404);
    });
  });

  describe('PUT /api/projects/:projectId/rooms/bulk', () => {
    it('should create and update rooms in bulk', async () => {
      // First create a room to update
      const existingRoom = await prisma.room.create({
        data: {
          name: 'Existing Room',
          roomType: 'BEDROOM',
          area: 15.0,
          projectId: testProject.id
        }
      });

      const bulkData = {
        rooms: [
          {
            id: existingRoom.id,
            name: 'Updated Bedroom',
            roomType: 'BEDROOM',
            area: 18.0
          },
          {
            id: 'room_new_1',
            name: 'New Kitchen',
            roomType: 'KITCHEN',
            area: 20.0,
            metadata: {
              polygon: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 100 },
                { x: 0, y: 100 }
              ]
            }
          }
        ]
      };

      const response = await request(app)
        .put(`/api/projects/${testProject.id}/rooms/bulk`)
        .send(bulkData)
        .expect(200);

      expect(response.body).toHaveLength(2);
      
      // Check updated room
      const updatedRoom = response.body.find((r: any) => r.id === existingRoom.id);
      expect(updatedRoom).toMatchObject({
        name: 'Updated Bedroom',
        area: 18.0
      });
      
      // Check new room
      const newRoom = response.body.find((r: any) => r.name === 'New Kitchen');
      expect(newRoom).toMatchObject({
        name: 'New Kitchen',
        roomType: 'KITCHEN',
        area: 20.0
      });
    });

    it('should return 404 for non-existent project', async () => {
      await request(app)
        .put('/api/projects/non-existent-id/rooms/bulk')
        .send({ rooms: [] })
        .expect(404);
    });

    it('should return 400 for invalid bulk data', async () => {
      await request(app)
        .put(`/api/projects/${testProject.id}/rooms/bulk`)
        .send({ rooms: 'not-an-array' })
        .expect(400);
    });
  });
});