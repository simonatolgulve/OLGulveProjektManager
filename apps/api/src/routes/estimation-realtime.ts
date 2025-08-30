import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { estimationEngine, EstimationContext } from '../services/estimation-engine';
import { estimationRealtimeService } from '../services/estimation-realtime';
import { webSocketService } from '../services/websocket';
import { asyncHandler, validateRequest } from '../middleware/error-handler';
import { sendSuccess, sendError } from '../lib/api-response';

const router = Router();

// Request schemas
const estimationRequestSchema = z.object({
  projectId: z.string().cuid(),
  roomId: z.string().cuid().optional(),
  sessionId: z.string().min(1),
  saveToHistory: z.boolean().default(false)
});

const configUpdateSchema = z.object({
  markupPercentage: z.number().min(0).max(100).optional(),
  marginPercentage: z.number().min(0).max(50).optional(),
  defaultWasteFactor: z.number().min(0).max(1).optional(),
  laborRates: z.object({
    installation: z.number().optional(),
    preparation: z.number().optional(),
    finishing: z.number().optional(),
    cleanup: z.number().optional()
  }).optional(),
  quantityDiscountTiers: z.array(z.object({
    minQuantity: z.number(),
    discountPercentage: z.number()
  })).optional()
});

const broadcastUpdateSchema = z.object({
  projectId: z.string().cuid(),
  roomId: z.string().cuid().optional(),
  triggerType: z.string().default('api_update')
});

// GET /api/estimation/calculate - Calculate estimation
router.get('/estimation/calculate', 
  asyncHandler(async (req: Request, res: Response) => {
    // Manually validate query parameters
    const parsedQuery = estimationRequestSchema.parse(req.query);
    const { projectId, roomId, sessionId } = parsedQuery;
    
    const context: EstimationContext = {
      projectId,
      roomId,
      sessionId,
      userId: req.headers['x-user-id'] as string
    };

    try {
      const startTime = Date.now();
      const result = await estimationEngine.calculateEstimation(context);
      
      sendSuccess(res, 'Estimation calculated successfully', {
        estimation: result,
        calculationTime: Date.now() - startTime
      });
    } catch (error) {
      sendError(res, 'Calculation Error', error.message, 500);
    }
  })
);

// POST /api/estimation/calculate - Calculate estimation with configuration
router.post('/estimation/calculate', validateRequest(estimationRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { projectId, roomId, sessionId, saveToHistory } = req.body;
    
    const context: EstimationContext = {
      projectId,
      roomId,
      sessionId,
      userId: req.headers['x-user-id'] as string
    };

    try {
      const startTime = Date.now();
      const result = await estimationEngine.calculateEstimation(context);
      
      // Save to history if requested
      if (saveToHistory) {
        await estimationEngine.saveToHistory(result);
      }
      
      sendSuccess(res, 'Estimation calculated successfully', {
        estimation: result,
        calculationTime: Date.now() - startTime,
        savedToHistory: saveToHistory
      });
    } catch (error) {
      sendError(res, 'Calculation Error', error.message, 500);
    }
  })
);

// GET /api/estimation/history/:projectId - Get estimation history
router.get('/estimation/history/:projectId', 
  asyncHandler(async (req: Request, res: Response) => {
    const { projectId } = req.params;
    const limit = parseInt(req.query.limit as string) || 10;
    
    if (limit > 50) {
      sendError(res, 'Validation Error', 'Limit cannot exceed 50', 400);
      return;
    }

    try {
      const history = await estimationEngine.getHistory(projectId, limit);
      
      sendSuccess(res, 'History retrieved successfully', {
        history,
        count: history.length
      });
    } catch (error) {
      sendError(res, 'Retrieval Error', error.message, 500);
    }
  })
);

// DELETE /api/estimation/cache/:projectId - Clear estimation cache
router.delete('/estimation/cache/:projectId',
  asyncHandler(async (req: Request, res: Response) => {
    const { projectId } = req.params;
    const { roomId } = req.query;

    try {
      await estimationEngine.clearCache(projectId, roomId as string);
      
      sendSuccess(res, 'Cache cleared successfully', {
        projectId,
        roomId: roomId || null,
        clearedAt: new Date().toISOString()
      });
    } catch (error) {
      sendError(res, 'Cache Clear Error', error.message, 500);
    }
  })
);

// GET /api/estimation/config - Get current configuration
router.get('/estimation/config',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const config = estimationEngine.getConfig();
      
      sendSuccess(res, 'Configuration retrieved successfully', {
        config
      });
    } catch (error) {
      sendError(res, 'Config Retrieval Error', error.message, 500);
    }
  })
);

// PUT /api/estimation/config - Update configuration
router.put('/estimation/config', validateRequest(configUpdateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    try {
      estimationEngine.updateConfig(req.body);
      const updatedConfig = estimationEngine.getConfig();
      
      sendSuccess(res, 'Configuration updated successfully', {
        config: updatedConfig,
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      sendError(res, 'Config Update Error', error.message, 500);
    }
  })
);

// POST /api/estimation/broadcast-update - Broadcast update to WebSocket clients
router.post('/estimation/broadcast-update', validateRequest(broadcastUpdateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { projectId, roomId, triggerType } = req.body;

    try {
      // Trigger manual estimation update broadcast
      await estimationRealtimeService.broadcastEstimationUpdate(projectId);
      
      sendSuccess(res, 'Broadcast sent successfully', {
        projectId,
        roomId: roomId || null,
        triggerType,
        broadcastedAt: new Date().toISOString()
      });
    } catch (error) {
      sendError(res, 'Broadcast Error', error.message, 500);
    }
  })
);

// GET /api/estimation/websocket/stats - Get WebSocket service stats
router.get('/estimation/websocket/stats',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const estimationStats = webSocketService.getEstimationStats();
      const realtimeStatus = estimationRealtimeService.getStatus();
      
      const stats = {
        websocket: estimationStats,
        realtime: realtimeStatus,
        timestamp: new Date().toISOString()
      };
      
      sendSuccess(res, 'Estimation stats retrieved successfully', {
        stats,
        retrievedAt: new Date().toISOString()
      });
    } catch (error) {
      sendError(res, 'Stats Retrieval Error', error.message, 500);
    }
  })
);

// POST /api/estimation/trigger-update - Trigger real-time update for testing
router.post('/estimation/trigger-update',
  asyncHandler(async (req: Request, res: Response) => {
    const { projectId, roomId, changeType = 'api_test' } = req.body;

    if (!projectId) {
      sendError(res, 'Validation Error', 'projectId is required', 400);
      return;
    }

    try {
      // Clear cache first
      await estimationEngine.clearCache(projectId, roomId);
      
      // Broadcast to WebSocket clients via realtime service
      await estimationRealtimeService.broadcastEstimationUpdate(projectId);
      
      sendSuccess(res, 'Update triggered successfully', {
        projectId,
        roomId: roomId || null,
        changeType,
        triggeredAt: new Date().toISOString()
      });
    } catch (error) {
      sendError(res, 'Update Trigger Error', error.message, 500);
    }
  })
);

// GET /api/estimation/health - Health check endpoint
router.get('/estimation/health',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const config = estimationEngine.getConfig();
      const estimationStats = webSocketService.getEstimationStats();
      const realtimeStatus = estimationRealtimeService.getStatus();
      
      const health = {
        status: 'healthy',
        engine: {
          configured: !!config,
          cacheSize: 'unknown' // engine.cache is private
        },
        websocket: {
          totalClients: estimationStats.totalClients,
          projectSubscriptions: Object.keys(estimationStats.projectSubscriptions).length,
          roomSubscriptions: Object.keys(estimationStats.roomSubscriptions).length
        },
        realtime: {
          isListening: realtimeStatus.isListening,
          hasClient: realtimeStatus.hasClient,
          reconnectAttempts: realtimeStatus.reconnectAttempts
        },
        timestamp: new Date().toISOString()
      };
      
      sendSuccess(res, 'Service is healthy', health);
    } catch (error) {
      sendError(res, 'Health Check Error', error.message, 500);
    }
  })
);

export default router;