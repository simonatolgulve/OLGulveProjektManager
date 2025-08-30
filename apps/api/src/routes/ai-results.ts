import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { handleApiError } from '../lib/api-response';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const aiResultSchema = z.object({
  documentId: z.string().cuid(),
  projectId: z.string().cuid().optional(),
  status: z.string(),
  worker: z.string(),
  timestamp: z.number(),
  rooms: z.array(z.any()).optional(),
  objects: z.array(z.any()).optional(),
  imageCount: z.number().optional(),
  roomCount: z.number().optional(),
  objectCount: z.number().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  summary: z.any().optional(),
  statistics: z.any().optional(),
  lowConfidenceItems: z.array(z.any()).optional(),
  resultPath: z.string().optional()
});

/**
 * Receive AI processing results from workers
 * POST /api/ai-results
 */
router.post('/ai-results', async (req, res) => {
  try {
    // Validate request body
    const validation = aiResultSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid AI result format',
        details: validation.error.issues,
        status: 400
      });
    }
    
    const result = validation.data;
    
    // Find the document
    const document = await prisma.document.findUnique({
      where: { id: result.documentId }
    });
    
    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }
    
    // Determine processing stage from worker name
    let processingStage = 'unknown';
    if (result.worker === 'PreprocessorWorker') {
      processingStage = 'preprocessed';
    } else if (result.worker === 'RoomDetectorWorker') {
      processingStage = 'rooms_detected';
    } else if (result.worker === 'ObjectDetectorWorker') {
      processingStage = 'objects_detected';
    } else if (result.worker === 'ResultProcessorWorker') {
      processingStage = 'complete';
    }
    
    // Update document metadata with AI results
    const updatedMetadata = {
      ...(document.metadata as any || {}),
      aiProcessing: {
        ...(document.metadata as any)?.aiProcessing || {},
        [processingStage]: {
          timestamp: new Date(result.timestamp * 1000).toISOString(),
          worker: result.worker,
          status: result.status,
          ...(result.imageCount && { imageCount: result.imageCount }),
          ...(result.roomCount && { roomCount: result.roomCount }),
          ...(result.objectCount && { objectCount: result.objectCount }),
          ...(result.resultPath && { resultPath: result.resultPath })
        }
      },
      ...(result.rooms && { rooms: result.rooms }),
      ...(result.objects && { objects: result.objects }),
      ...(result.summary && { summary: result.summary }),
      ...(result.statistics && { statistics: result.statistics }),
      ...(result.lowConfidenceItems && { lowConfidenceItems: result.lowConfidenceItems })
    };
    
    // Update document
    const updatedDocument = await prisma.document.update({
      where: { id: result.documentId },
      data: {
        metadata: updatedMetadata,
        ...(processingStage === 'complete' && { status: 'COMPLETED' }),
        updatedAt: new Date()
      }
    });
    
    // If processing is complete and there are rooms, create room records
    if (processingStage === 'complete' && result.rooms && result.rooms.length > 0) {
      // Create rooms in database
      for (const roomData of result.rooms) {
        try {
          await prisma.room.create({
            data: {
              projectId: document.projectId,
              documentId: document.id,
              name: roomData.type || 'Unknown Room',
              roomType: roomData.type || 'unknown',
              area: roomData.area_m2 || 0,
              metadata: {
                polygon: roomData.polygon,
                bbox: roomData.bbox,
                confidence: roomData.confidence,
                page: roomData.page,
                objects: roomData.objects || [],
                objectCounts: roomData.objectCounts || {}
              }
            }
          });
        } catch (roomError) {
          console.error('Error creating room:', roomError);
          // Continue with other rooms even if one fails
        }
      }
    }
    
    // If there are low confidence items, create review tasks
    if (result.lowConfidenceItems && result.lowConfidenceItems.length > 0) {
      for (const item of result.lowConfidenceItems) {
        try {
          // Determine review item type based on item type
          let reviewType = 'ROOM_DETECTION';
          if (item.type === 'measurement') reviewType = 'MEASUREMENT';
          else if (item.type === 'material') reviewType = 'MATERIAL_CLASSIFICATION';
          else if (item.type === 'object') reviewType = 'OBJECT_DETECTION';
          
          // Determine priority based on confidence
          let priority = 'MEDIUM';
          if (item.confidence < 30) priority = 'HIGH';
          else if (item.confidence < 50) priority = 'MEDIUM';
          else priority = 'LOW';
          
          await prisma.reviewItem.create({
            data: {
              type: reviewType as any,
              title: item.title || `Lav tillid ${reviewType.toLowerCase().replace('_', ' ')}`,
              description: item.description || `AI detekterede element med lav tillid (${item.confidence}%)`,
              confidence: item.confidence || 0,
              aiSuggestion: item.suggestion || 'Ingen forslag tilgængelig',
              source: `AI Analyse - ${document.originalName}`,
              priority: priority as any,
              documentId: document.id,
              projectId: document.projectId,
              roomId: item.roomId || null,
              metadata: {
                originalDetection: item,
                processingStage,
                worker: result.worker,
                timestamp: new Date(result.timestamp * 1000).toISOString()
              }
            }
          });
          
          console.log(`Created review item for low confidence ${reviewType}: ${item.confidence}%`);
        } catch (reviewError) {
          console.error('Error creating review task:', reviewError);
        }
      }
    }
    
    console.log(`AI result received for document ${result.documentId} from ${result.worker}`);
    
    res.status(202).json({
      message: 'AI result received and processed',
      documentId: updatedDocument.id,
      status: updatedDocument.status,
      stage: processingStage
    });
    
  } catch (error) {
    console.error('AI result processing error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get AI processing results for a document
 * GET /api/documents/:id/ai-results
 */
router.get('/documents/:id/ai-results', async (req, res) => {
  try {
    const { id } = req.params;
    
    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        rooms: true
      }
    });
    
    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }
    
    // Extract AI processing results from metadata
    const metadata = document.metadata as any || {};
    const aiProcessing = metadata.aiProcessing || {};
    
    const result = {
      documentId: document.id,
      projectId: document.projectId,
      status: document.status,
      processingStages: aiProcessing,
      rooms: document.rooms || metadata.rooms || [],
      objects: metadata.objects || [],
      summary: metadata.summary || null,
      statistics: metadata.statistics || null,
      lowConfidenceItems: metadata.lowConfidenceItems || [],
      resultPath: aiProcessing.complete?.resultPath || null
    };
    
    res.json(result);
    
  } catch (error) {
    console.error('Get AI results error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get rooms detected for a document
 * GET /api/documents/:id/rooms
 */
router.get('/documents/:id/rooms', async (req, res) => {
  try {
    const { id } = req.params;
    
    // First try to get rooms from database
    const rooms = await prisma.room.findMany({
      where: { documentId: id },
      orderBy: { area: 'desc' }
    });
    
    if (rooms.length > 0) {
      return res.json(rooms);
    }
    
    // Fallback to document metadata
    const document = await prisma.document.findUnique({
      where: { id }
    });
    
    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }
    
    const metadata = document.metadata as any || {};
    const metadataRooms = metadata.rooms || [];
    
    res.json(metadataRooms);
    
  } catch (error) {
    console.error('Get document rooms error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get objects detected for a document
 * GET /api/documents/:id/objects
 */
router.get('/documents/:id/objects', async (req, res) => {
  try {
    const { id } = req.params;
    
    const document = await prisma.document.findUnique({
      where: { id }
    });
    
    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }
    
    const metadata = document.metadata as any || {};
    const objects = metadata.objects || [];
    
    res.json(objects);
    
  } catch (error) {
    console.error('Get document objects error:', error);
    handleApiError(error, res);
  }
});

export default router;