import express from 'express';
import { PrismaClient } from '@prisma/client';
import { handleApiError } from '../lib/api-response';
import { createRoomSchema, updateRoomSchema, CreateRoomInput, UpdateRoomInput } from '@olgulve/shared/validation';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma


/**
 * Get all rooms for a project
 * GET /api/projects/:projectId/rooms
 */
router.get('/projects/:projectId/rooms', async (req, res) => {
  try {
    const { projectId } = req.params;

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

    const rooms = await prisma.room.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' }
    });

    res.json(rooms);

  } catch (error) {
    console.error('Get project rooms error:', error);
    handleApiError(error, res);
  }
});

/**
 * Create a new room
 * POST /api/projects/:projectId/rooms
 */
router.post('/projects/:projectId/rooms', async (req, res) => {
  try {
    const { projectId } = req.params;
    
    // Add projectId to request body for validation
    const requestData = {
      ...req.body,
      projectId
    };
    
    const validation = createRoomSchema.safeParse(requestData);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues[0].message,
        status: 400
      });
    }

    const roomData = validation.data;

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

    const room = await prisma.room.create({
      data: roomData as any
    });

    res.status(201).json(room);

  } catch (error) {
    console.error('Create room error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get room by ID
 * GET /api/rooms/:id
 */
router.get('/rooms/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        },
        specifications: {
          include: {
            pricebookItem: true
          }
        }
      }
    });

    if (!room) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Room not found',
        status: 404
      });
    }

    res.json(room);

  } catch (error) {
    console.error('Get room error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update room
 * PUT /api/rooms/:id
 */
router.put('/rooms/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const validation = updateRoomSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: validation.error.issues[0].message,
        status: 400
      });
    }

    const updateData = validation.data;

    // Check if room exists
    const existingRoom = await prisma.room.findUnique({
      where: { id }
    });

    if (!existingRoom) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Room not found',
        status: 404
      });
    }

    const room = await prisma.room.update({
      where: { id },
      data: updateData,
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        },
        specifications: {
          include: {
            pricebookItem: true
          }
        }
      }
    });

    res.json(room);

  } catch (error) {
    console.error('Update room error:', error);
    handleApiError(error, res);
  }
});

/**
 * Delete room
 * DELETE /api/rooms/:id
 */
router.delete('/rooms/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if room exists
    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            specifications: true
          }
        }
      }
    });

    if (!room) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Room not found',
        status: 404
      });
    }

    // Check if room has specifications
    if (room._count.specifications > 0) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'Cannot delete room with existing specifications',
        status: 409,
        details: {
          specifications: room._count.specifications
        }
      });
    }

    await prisma.room.delete({
      where: { id }
    });

    res.json({
      message: 'Room deleted successfully',
      id
    });

  } catch (error) {
    console.error('Delete room error:', error);
    handleApiError(error, res);
  }
});

/**
 * Bulk update rooms for a project
 * PUT /api/projects/:projectId/rooms/bulk
 */
router.put('/projects/:projectId/rooms/bulk', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { rooms } = req.body;

    if (!Array.isArray(rooms)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Rooms must be an array',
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

    // Process rooms in transaction
    const result = await prisma.$transaction(async (tx) => {
      const updatedRooms = [];

      for (const roomData of rooms) {
        if (roomData.id && roomData.id.startsWith('room_')) {
          // This is a new room with temporary ID, create it
          const { id, ...createData } = roomData;
          const createDataWithProject = { ...createData, projectId };
          const validation = createRoomSchema.safeParse(createDataWithProject);
          
          if (validation.success) {
            const newRoom = await tx.room.create({
              data: validation.data as any
            });
            updatedRooms.push(newRoom);
          }
        } else if (roomData.id) {
          // This is an existing room, update it
          const { id, ...updateData } = roomData;
          const validation = updateRoomSchema.safeParse(updateData);
          
          if (validation.success) {
            try {
              const updatedRoom = await tx.room.update({
                where: { id },
                data: validation.data as any
              });
              updatedRooms.push(updatedRoom);
            } catch (error) {
              // Room might have been deleted, skip it
              console.warn(`Room ${id} not found for update, skipping`);
            }
          }
        }
      }

      return updatedRooms;
    });

    res.json(result);

  } catch (error) {
    console.error('Bulk update rooms error:', error);
    handleApiError(error, res);
  }
});

export default router;