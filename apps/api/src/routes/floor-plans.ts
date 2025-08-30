import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { getFileUrl, BUCKETS } from '../lib/minio';
import { handleApiError } from '../lib/api-response';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const updateFloorPlanSchema = z.object({
  rooms: z.array(z.object({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    area: z.number().nonnegative(),
    points: z.array(z.object({
      x: z.number(),
      y: z.number()
    })),
    confidence: z.number().optional(),
    color: z.string().optional(),
    metadata: z.record(z.string(), z.any()).optional()
  })).optional(),
  objects: z.array(z.object({
    id: z.string(),
    type: z.enum(['door', 'window', 'fixture', 'stairs', 'elevator']),
    bbox: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number().nonnegative(),
      height: z.number().nonnegative()
    }),
    confidence: z.number().optional(),
    metadata: z.record(z.string(), z.any()).optional()
  })).optional()
});

/**
 * Get floor plan data (maps to document processed results)
 * GET /api/floor-plans/:id
 */
router.get('/floor-plans/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Floor plan ID maps to document ID for now
    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const aiResults = metadata?.aiResults || metadata?.analysisResults;

    // Transform rooms data to match FloorPlanEditor interface
    const rooms = (aiResults?.rooms || []).map((room: any) => ({
      id: room.id || `room_${Date.now()}_${Math.random()}`,
      name: room.name || `Room ${room.room_type || 'Unknown'}`,
      type: room.room_type || room.type || 'OTHER',
      area: room.area_m2 || room.area || 0,
      points: room.polygon || room.points || [],
      confidence: room.confidence || 0,
      color: getRoomTypeColor(room.room_type || room.type),
      metadata: {
        originalDetection: room,
        aiGenerated: true,
        processingStage: 'room_detection'
      }
    }));

    // Transform objects data to match FloorPlanEditor interface
    const objects = (aiResults?.objects || []).map((obj: any) => ({
      id: obj.id || `obj_${Date.now()}_${Math.random()}`,
      type: obj.type || obj.object_type || 'fixture',
      bbox: obj.bbox || {
        x: obj.x || 0,
        y: obj.y || 0,
        width: obj.width || 10,
        height: obj.height || 10
      },
      confidence: obj.confidence || 0,
      metadata: {
        originalDetection: obj,
        aiGenerated: true,
        processingStage: 'object_detection'
      }
    }));

    let backgroundImageUrl = null;
    
    // Get background image URL (original document)
    try {
      backgroundImageUrl = await getFileUrl(
        BUCKETS.DOCUMENTS,
        document.filename,
        3600 // 1 hour
      );
    } catch (imageError) {
      console.warn('Failed to generate background image URL:', imageError);
    }

    const floorPlanData = {
      id: document.id,
      documentId: document.id,
      projectId: document.projectId,
      projectName: document.project?.name,
      backgroundImageUrl,
      rooms,
      objects,
      status: document.status,
      metadata: {
        aiGenerated: true,
        confidence: aiResults?.confidence || 0,
        processingComplete: document.status === 'COMPLETED',
        lastProcessed: aiResults?.lastUpdated || document.updatedAt
      },
      createdAt: document.createdAt,
      updatedAt: document.updatedAt
    };

    res.json(floorPlanData);

  } catch (error) {
    console.error('Get floor plan error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update floor plan rooms
 * PUT /api/floor-plans/:id/rooms
 */
router.put('/floor-plans/:id/rooms', async (req, res) => {
  try {
    const { id } = req.params;
    const { rooms } = req.body;

    if (!Array.isArray(rooms)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Rooms must be an array',
        status: 400
      });
    }

    // Floor plan ID maps to document ID for now
    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    // Update document metadata with new rooms
    const metadata = document.metadata as any || {};
    const aiResults = metadata.aiResults || {};
    
    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          aiResults: {
            ...aiResults,
            rooms: rooms,
            roomCount: rooms.length,
            totalArea: rooms.reduce((sum: number, room: any) => sum + (room.area || 0), 0),
            lastUpdated: new Date().toISOString(),
            manuallyEdited: true
          }
        },
        updatedAt: new Date()
      }
    });

    res.json({
      success: true,
      rooms: rooms,
      message: 'Rooms updated successfully'
    });

  } catch (error) {
    console.error('Update floor plan rooms error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update entire floor plan
 * PUT /api/floor-plans/:id
 */
router.put('/floor-plans/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const validation = updateFloorPlanSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid floor plan data',
        details: validation.error.issues,
        status: 400
      });
    }

    const data = validation.data;

    // Floor plan ID maps to document ID for now
    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    // Update document metadata with new floor plan data
    const metadata = document.metadata as any || {};
    const aiResults = metadata.aiResults || {};
    
    const updatedAiResults = {
      ...aiResults,
      lastUpdated: new Date().toISOString(),
      manuallyEdited: true
    };

    if (data.rooms) {
      updatedAiResults.rooms = data.rooms;
      updatedAiResults.roomCount = data.rooms.length;
      updatedAiResults.totalArea = data.rooms.reduce((sum: number, room: any) => sum + (room.area || 0), 0);
    }

    if (data.objects) {
      updatedAiResults.objects = data.objects;
    }
    
    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          aiResults: updatedAiResults
        },
        updatedAt: new Date()
      }
    });

    // Return updated floor plan data
    let backgroundImageUrl = null;
    try {
      backgroundImageUrl = await getFileUrl(
        BUCKETS.DOCUMENTS,
        document.filename,
        3600
      );
    } catch (imageError) {
      console.warn('Failed to generate background image URL:', imageError);
    }

    const floorPlanData = {
      id: document.id,
      documentId: document.id,
      backgroundImageUrl,
      rooms: data.rooms || aiResults.rooms || [],
      objects: data.objects || aiResults.objects || [],
      createdAt: document.createdAt,
      updatedAt: updatedDocument.updatedAt
    };

    res.json(floorPlanData);

  } catch (error) {
    console.error('Update floor plan error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get floor plans for a project (maps to processed documents)
 * GET /api/projects/:projectId/floor-plans
 */
router.get('/projects/:projectId/floor-plans', async (req, res) => {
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

    // Get all processed documents for the project
    const documents = await prisma.document.findMany({
      where: { 
        projectId,
        status: 'COMPLETED' // Only show completed processed documents
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    const floorPlans = [];

    for (const document of documents) {
      const metadata = document.metadata as any;
      const aiResults = metadata?.aiResults || metadata?.analysisResults;

      if (aiResults) {
        let backgroundImageUrl = null;
        try {
          backgroundImageUrl = await getFileUrl(
            BUCKETS.DOCUMENTS,
            document.filename,
            3600
          );
        } catch (imageError) {
          console.warn(`Failed to generate background image URL for ${document.id}:`, imageError);
        }

        floorPlans.push({
          id: document.id,
          documentId: document.id,
          name: document.originalName,
          backgroundImageUrl,
          roomCount: aiResults.roomCount || 0,
          totalArea: aiResults.totalArea || 0,
          confidence: aiResults.confidence || 0,
          status: document.status,
          createdAt: document.createdAt,
          updatedAt: document.updatedAt
        });
      }
    }

    res.json({
      projectId,
      projectName: project.name,
      floorPlans
    });

  } catch (error) {
    console.error('Get project floor plans error:', error);
    handleApiError(error, res);
  }
});

// Helper function for room type colors (matching FloorPlanEditor)
function getRoomTypeColor(type: string): string {
  const colors: Record<string, string> = {
    'LIVING_ROOM': '#4CAF50',
    'BEDROOM': '#2196F3', 
    'KITCHEN': '#FF9800',
    'BATHROOM': '#9C27B0',
    'HALLWAY': '#607D8B',
    'OTHER': '#795548',
    // Additional mappings for AI detection results
    'living_room': '#4CAF50',
    'bedroom': '#2196F3',
    'kitchen': '#FF9800', 
    'bathroom': '#9C27B0',
    'hallway': '#607D8B',
    'corridor': '#607D8B',
    'dining_room': '#FF5722',
    'office': '#3F51B5'
  };
  return colors[type] || colors['OTHER'];
}

/**
 * Save edited room boundaries
 * POST /api/floor-plan/:id/boundaries
 */
router.post('/floor-plan/:id/boundaries', async (req, res) => {
  try {
    const { id } = req.params;
    const { roomId, boundaries } = req.body;

    if (!roomId || !Array.isArray(boundaries)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Room ID and boundaries array are required',
        status: 400
      });
    }

    // Validate boundary points
    for (const point of boundaries) {
      if (typeof point.x !== 'number' || typeof point.y !== 'number') {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Each boundary point must have numeric x and y coordinates',
          status: 400
        });
      }
    }

    // Floor plan ID maps to document ID
    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    // Update room boundaries in document metadata
    const metadata = document.metadata as any || {};
    const aiResults = metadata.aiResults || {};
    const rooms = aiResults.rooms || [];

    // Find and update the specific room
    const updatedRooms = rooms.map((room: any) => {
      if (room.id === roomId) {
        return {
          ...room,
          boundaries: boundaries,
          polygon: boundaries, // Also update polygon field
          manuallyEdited: true,
          lastEditedAt: new Date().toISOString()
        };
      }
      return room;
    });

    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          aiResults: {
            ...aiResults,
            rooms: updatedRooms,
            lastUpdated: new Date().toISOString(),
            manuallyEdited: true
          }
        },
        updatedAt: new Date()
      }
    });

    res.json({
      success: true,
      roomId,
      boundaries,
      message: 'Room boundaries updated successfully'
    });

  } catch (error) {
    console.error('Update room boundaries error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get current AI detections for a floor plan
 * GET /api/floor-plan/:id/detections
 */
router.get('/floor-plan/:id/detections', async (req, res) => {
  try {
    const { id } = req.params;

    // Floor plan ID maps to document ID
    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const aiResults = metadata?.aiResults || metadata?.analysisResults;

    if (!aiResults) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'No AI detection results found for this floor plan',
        status: 404
      });
    }

    // Extract detections
    const roomDetections = (aiResults.rooms || []).map((room: any) => ({
      id: room.id,
      type: room.type || room.room_type,
      area_m2: room.area_m2 || room.area || 0,
      confidence: room.confidence || 0,
      boundaries: room.boundaries || room.polygon || [],
      bbox: room.bbox || {},
      floorType: room.floorType,
      objectCounts: room.objectCounts || { doors: 0, windows: 0, fixtures: 0, total: 0 },
      page: room.page || 1,
      requiresReview: room.requiresReview || false,
      confidenceLevel: room.confidenceLevel || 'medium',
      manuallyEdited: room.manuallyEdited || false,
      lastEditedAt: room.lastEditedAt
    }));

    const objectDetections = (aiResults.objects || []).map((obj: any) => ({
      id: obj.id,
      type: obj.type || obj.object_type,
      subtype: obj.subtype || '',
      confidence: obj.confidence || 0,
      bbox: obj.bbox || {},
      room_id: obj.room_id,
      page: obj.page || 1,
      requiresReview: obj.requiresReview || false
    }));

    const detectionsData = {
      documentId: document.id,
      projectId: document.projectId,
      status: document.status,
      processedAt: aiResults.lastUpdated || document.updatedAt,
      confidence: aiResults.confidence || 0,
      rooms: roomDetections,
      objects: objectDetections,
      statistics: aiResults.statistics || {},
      confidenceMetrics: aiResults.confidenceMetrics || {}
    };

    res.json(detectionsData);

  } catch (error) {
    console.error('Get floor plan detections error:', error);
    handleApiError(error, res);
  }
});

/**
 * Update room measurements
 * PUT /api/floor-plan/:id/measurements
 */
router.put('/floor-plan/:id/measurements', async (req, res) => {
  try {
    const { id } = req.params;
    const { roomId, measurements } = req.body;

    if (!roomId || !measurements || typeof measurements !== 'object') {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Room ID and measurements object are required',
        status: 400
      });
    }

    // Validate measurements
    for (const [key, value] of Object.entries(measurements)) {
      if (typeof value !== 'number' || value < 0) {
        return res.status(400).json({
          error: 'Validation Error',
          message: `Measurement '${key}' must be a positive number`,
          status: 400
        });
      }
    }

    // Floor plan ID maps to document ID
    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Floor plan not found',
        status: 404
      });
    }

    // Update room measurements in document metadata
    const metadata = document.metadata as any || {};
    const aiResults = metadata.aiResults || {};
    const rooms = aiResults.rooms || [];

    // Find and update the specific room
    const updatedRooms = rooms.map((room: any) => {
      if (room.id === roomId) {
        return {
          ...room,
          measurements: {
            ...(room.measurements || {}),
            ...measurements
          },
          manuallyMeasured: true,
          lastMeasuredAt: new Date().toISOString()
        };
      }
      return room;
    });

    const updatedDocument = await prisma.document.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          aiResults: {
            ...aiResults,
            rooms: updatedRooms,
            lastUpdated: new Date().toISOString(),
            manuallyEdited: true
          }
        },
        updatedAt: new Date()
      }
    });

    res.json({
      success: true,
      roomId,
      measurements,
      message: 'Room measurements updated successfully'
    });

  } catch (error) {
    console.error('Update room measurements error:', error);
    handleApiError(error, res);
  }
});

export default router;