import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest, validateQuery } from '../middleware/error-handler';
import { 
  createRoomSpecificationSchema, 
  updateRoomSpecificationSchema,
  CreateRoomSpecificationInput,
  UpdateRoomSpecificationInput
} from '@olgulve/shared/validation';
import { estimationWebSocketService } from '../services/estimation-websocket';
import { estimationEngine } from '../services/estimation-engine';
import { z } from 'zod';

const router = Router();

// Bulk save schema for multiple specifications
const bulkSaveSchema = z.object({
  projectId: z.string().cuid(),
  specifications: z.array(z.object({
    roomId: z.string().cuid(),
    specType: z.string(),
    material: z.string(),
    quantity: z.number().positive(),
    unitPrice: z.number().positive(),
    pricebookItemId: z.string().cuid().optional(),
    totalPrice: z.number()
  }))
});


// GET /api/room-specifications/project/:projectId - Get specifications for a project
router.get('/room-specifications/project/:projectId', asyncHandler(async (req: Request, res: Response) => {
  const { projectId } = req.params;

  // Verify project exists
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      rooms: {
        include: {
          specifications: {
            include: {
              pricebookItem: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  unitOfMeasure: true,
                  basePrice: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!project) {
    sendError(res, 'Not Found', 'Project not found', 404);
    return;
  }

  // Flatten specifications with room information
  const specifications = project.rooms.flatMap(room =>
    room.specifications.map(spec => ({
      id: spec.id,
      roomId: room.id,
      roomName: room.name,
      specType: spec.specType,
      material: spec.material,
      quantity: spec.quantity,
      unitOfMeasure: spec.unitOfMeasure,
      unitPrice: spec.pricebookItem?.basePrice || 0,
      totalPrice: spec.quantity * Number(spec.pricebookItem?.basePrice || 0),
      pricebookItemId: spec.pricebookItemId,
      pricebookItem: spec.pricebookItem,
      notes: spec.notes,
      createdAt: spec.createdAt,
      updatedAt: spec.updatedAt
    }))
  );

  res.status(200).json({ specifications });
}));

// GET /api/room-specifications/room/:roomId - Get specifications for a room
router.get('/room-specifications/room/:roomId', asyncHandler(async (req: Request, res: Response) => {
  const { roomId } = req.params;

  // Verify room exists
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: {
      specifications: {
        include: {
          pricebookItem: {
            select: {
              id: true,
              name: true,
              category: true,
              unitOfMeasure: true,
              basePrice: true
            }
          }
        }
      }
    }
  });

  if (!room) {
    sendError(res, 'Not Found', 'Room not found', 404);
    return;
  }

  res.status(200).json({ 
    room: {
      id: room.id,
      name: room.name,
      roomType: room.roomType,
      area: room.area,
      perimeter: room.perimeter,
      height: room.height
    },
    specifications: room.specifications
  });
}));

// POST /api/room-specifications - Create room specification
router.post('/room-specifications', validateRequest(createRoomSpecificationSchema), asyncHandler(async (req: Request, res: Response) => {
  const validatedData = req.body as CreateRoomSpecificationInput;

  // Verify room exists
  const room = await prisma.room.findUnique({
    where: { id: validatedData.roomId }
  });

  if (!room) {
    sendError(res, 'Not Found', 'Room not found', 404);
    return;
  }

  // Verify pricebook item if provided
  if (validatedData.pricebookItemId) {
    const pricebookItem = await prisma.pricebookItem.findUnique({
      where: { id: validatedData.pricebookItemId }
    });

    if (!pricebookItem) {
      sendError(res, 'Not Found', 'Pricebook item not found', 404);
      return;
    }
  }

  const specification = await prisma.roomSpecification.create({
    data: {
      roomId: validatedData.roomId,
      specType: validatedData.specType,
      material: validatedData.material,
      quantity: validatedData.quantity,
      unitOfMeasure: validatedData.unitOfMeasure,
      notes: validatedData.notes,
      pricebookItemId: validatedData.pricebookItemId
    },
    include: {
      pricebookItem: {
        select: {
          id: true,
          name: true,
          category: true,
          unitOfMeasure: true,
          basePrice: true
        }
      }
    }
  });

  // Trigger estimation recalculation
  try {
    await estimationEngine.handleRoomSpecificationChange(validatedData.roomId);
  } catch (error) {
    console.warn('Failed to trigger estimation recalculation:', error);
  }

  res.status(201).json(specification);
}));

// POST /api/room-specifications/bulk-save - Bulk save specifications for a project
router.post('/room-specifications/bulk-save', validateRequest(bulkSaveSchema), asyncHandler(async (req: Request, res: Response) => {
  const { projectId, specifications } = req.body;

  // Verify project exists
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      rooms: true
    }
  });

  if (!project) {
    sendError(res, 'Not Found', 'Project not found', 404);
    return;
  }

  // Verify all rooms belong to the project
  const roomIds = specifications.map((spec: any) => spec.roomId);
  const projectRoomIds = project.rooms.map(room => room.id);
  const invalidRoomIds = roomIds.filter((roomId: string) => !projectRoomIds.includes(roomId));

  if (invalidRoomIds.length > 0) {
    sendError(res, 'Validation Error', `Invalid room IDs: ${invalidRoomIds.join(', ')}`, 400);
    return;
  }

  // Use transaction for bulk operations
  const result = await prisma.$transaction(async (tx) => {
    // Delete existing specifications for these rooms
    await tx.roomSpecification.deleteMany({
      where: {
        roomId: {
          in: roomIds
        }
      }
    });

    // Create new specifications
    const savedSpecifications = await Promise.all(
      specifications.map(async (spec: any) => {
        return tx.roomSpecification.create({
          data: {
            roomId: spec.roomId,
            specType: spec.specType,
            material: spec.material,
            quantity: spec.quantity,
            unitOfMeasure: 'unit', // Default unit of measure
            notes: spec.notes || null,
            pricebookItemId: spec.pricebookItemId || null
          },
          include: {
            pricebookItem: {
              select: {
                id: true,
                name: true,
                category: true,
                unitOfMeasure: true,
                basePrice: true
              }
            }
          }
        });
      })
    );

    return savedSpecifications;
  });

  // Trigger estimation recalculation for affected rooms
  try {
    await Promise.all(
      roomIds.map(async (roomId: string) => {
        try {
          await estimationEngine.handleRoomSpecificationChange(roomId);
        } catch (error) {
          console.warn(`Failed to trigger estimation recalculation for room ${roomId}:`, error);
        }
      })
    );
  } catch (error) {
    console.warn('Error triggering estimation recalculations:', error);
  }

  res.status(200).json({ 
    message: 'Specifications saved successfully',
    specifications: result,
    count: result.length
  });
}));

// PUT /api/room-specifications/:id - Update room specification
router.put('/room-specifications/:id', validateRequest(updateRoomSpecificationSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const validatedData = req.body as UpdateRoomSpecificationInput;

  // Check if specification exists
  const existingSpec = await prisma.roomSpecification.findUnique({
    where: { id }
  });

  if (!existingSpec) {
    sendError(res, 'Not Found', 'Room specification not found', 404);
    return;
  }

  // Verify pricebook item if provided
  if (validatedData.pricebookItemId) {
    const pricebookItem = await prisma.pricebookItem.findUnique({
      where: { id: validatedData.pricebookItemId }
    });

    if (!pricebookItem) {
      sendError(res, 'Not Found', 'Pricebook item not found', 404);
      return;
    }
  }

  const specification = await prisma.roomSpecification.update({
    where: { id },
    data: {
      ...validatedData,
      updatedAt: new Date()
    },
    include: {
      pricebookItem: {
        select: {
          id: true,
          name: true,
          category: true,
          unitOfMeasure: true,
          basePrice: true
        }
      }
    }
  });

  // Trigger estimation recalculation
  try {
    await estimationEngine.handleRoomSpecificationChange(existingSpec.roomId);
  } catch (error) {
    console.warn('Failed to trigger estimation recalculation:', error);
  }

  res.status(200).json(specification);
}));

// DELETE /api/room-specifications/:id - Delete room specification
router.delete('/room-specifications/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Check if specification exists
  const existingSpec = await prisma.roomSpecification.findUnique({
    where: { id }
  });

  if (!existingSpec) {
    sendError(res, 'Not Found', 'Room specification not found', 404);
    return;
  }

  await prisma.roomSpecification.delete({
    where: { id }
  });

  // Trigger estimation recalculation
  try {
    await estimationEngine.handleRoomSpecificationChange(existingSpec.roomId);
  } catch (error) {
    console.warn('Failed to trigger estimation recalculation:', error);
  }

  res.status(204).send();
}));

// DELETE /api/room-specifications/room/:roomId - Delete all specifications for a room
router.delete('/room-specifications/room/:roomId', asyncHandler(async (req: Request, res: Response) => {
  const { roomId } = req.params;

  // Verify room exists
  const room = await prisma.room.findUnique({
    where: { id: roomId }
  });

  if (!room) {
    sendError(res, 'Not Found', 'Room not found', 404);
    return;
  }

  const deleteResult = await prisma.roomSpecification.deleteMany({
    where: { roomId }
  });

  // Trigger estimation recalculation
  try {
    await estimationEngine.handleRoomSpecificationChange(roomId);
  } catch (error) {
    console.warn('Failed to trigger estimation recalculation:', error);
  }

  res.status(200).json({ 
    message: 'Room specifications deleted successfully',
    deletedCount: deleteResult.count
  });
}));

export default router;
