import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { diagnosticsService } from '../services/diagnostics';
import { JobType } from '../lib/queue';
import { validateRequest } from '../middleware/validate-request';
import { authenticateToken } from '../middleware/auth';
import { requireRole } from '../middleware/require-role';
import { createApiResponse, ApiResponse } from '../lib/api-response';
import { webSocketService } from '../services/websocket';

const router = Router();

// All diagnostic endpoints require admin role
router.use(authenticateToken);
router.use(requireRole('ADMIN'));

// Validation schemas
const CreateLogStreamSchema = z.object({
  type: z.enum(['job', 'queue', 'system', 'error']),
  filter: z.object({
    jobId: z.string().optional(),
    queue: z.string().optional(),
    level: z.string().optional(),
    keyword: z.string().optional()
  }).optional()
});

const ReplayJobSchema = z.object({
  originalJobId: z.string(),
  jobType: z.nativeEnum(JobType),
  options: z.record(z.string(), z.any()).optional()
});

const CreateSnapshotSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  metadata: z.record(z.string(), z.any()).optional()
});

const CreateScenarioSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string().min(1, 'Description is required'),
  configurationChanges: z.record(z.string(), z.any())
});

// WebSocket Live Log Streaming
router.post('/streams', validateRequest(CreateLogStreamSchema), async (req: Request, res: Response) => {
  try {
    const { type, filter } = req.body;
    const userId = (req as any).user?.id;
    
    // Create log stream
    const streamId = diagnosticsService.createLogStream(type, userId, filter);
    
    res.json(createApiResponse({
      streamId,
      type,
      filter,
      websocketTopic: `diagnostic.${type}`,
      message: 'Log stream created successfully. Connect to WebSocket to receive real-time updates.'
    }));
  } catch (error) {
    console.error('Error creating log stream:', error);
    res.status(500).json(createApiResponse(null, 'Failed to create log stream'));
  }
});

router.get('/streams/:streamId', async (req: Request, res: Response) => {
  try {
    const { streamId } = req.params;
    const userId = (req as any).user?.id;
    
    // Subscribe to existing stream
    const success = diagnosticsService.subscribeToStream(streamId, userId);
    
    if (!success) {
      return res.status(404).json(createApiResponse(null, 'Stream not found'));
    }
    
    res.json(createApiResponse({
      streamId,
      subscribed: true,
      message: 'Successfully subscribed to stream'
    }));
  } catch (error) {
    console.error('Error subscribing to stream:', error);
    res.status(500).json(createApiResponse(null, 'Failed to subscribe to stream'));
  }
});

router.delete('/streams/:streamId', async (req: Request, res: Response) => {
  try {
    const { streamId } = req.params;
    const userId = (req as any).user?.id;
    
    const success = diagnosticsService.unsubscribeFromStream(streamId, userId);
    
    res.json(createApiResponse({
      streamId,
      unsubscribed: success,
      message: success ? 'Successfully unsubscribed' : 'Stream not found or not subscribed'
    }));
  } catch (error) {
    console.error('Error unsubscribing from stream:', error);
    res.status(500).json(createApiResponse(null, 'Failed to unsubscribe from stream'));
  }
});

// Job Replay Functionality
router.post('/replay', validateRequest(ReplayJobSchema), async (req: Request, res: Response) => {
  try {
    const { originalJobId, jobType, options } = req.body;
    const userId = (req as any).user?.id;
    
    const replayId = await diagnosticsService.replayJob(
      originalJobId,
      jobType,
      userId,
      options
    );
    
    res.json(createApiResponse({
      replayId,
      originalJobId,
      jobType,
      status: 'initiated',
      message: 'Job replay initiated successfully'
    }));
  } catch (error) {
    console.error('Error replaying job:', error);
    res.status(500).json(createApiResponse(null, error.message || 'Failed to replay job'));
  }
});

router.get('/replay/:replayId', async (req: Request, res: Response) => {
  try {
    const { replayId } = req.params;
    
    const replay = diagnosticsService.getReplayStatus(replayId);
    
    if (!replay) {
      return res.status(404).json(createApiResponse(null, 'Replay not found'));
    }
    
    res.json(createApiResponse(replay));
  } catch (error) {
    console.error('Error getting replay status:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get replay status'));
  }
});

router.get('/replay', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    
    const history = await diagnosticsService.getReplayHistory(limit);
    
    res.json(createApiResponse({
      replays: history,
      total: history.length
    }));
  } catch (error) {
    console.error('Error getting replay history:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get replay history'));
  }
});

// Configuration Snapshots
router.post('/snapshots', validateRequest(CreateSnapshotSchema), async (req: Request, res: Response) => {
  try {
    const { name, metadata } = req.body;
    const userId = (req as any).user?.id;
    
    const snapshotId = await diagnosticsService.createSnapshot(name, userId, metadata);
    
    res.json(createApiResponse({
      snapshotId,
      name,
      timestamp: new Date().toISOString(),
      message: 'Configuration snapshot created successfully'
    }));
  } catch (error) {
    console.error('Error creating snapshot:', error);
    res.status(500).json(createApiResponse(null, 'Failed to create snapshot'));
  }
});

router.get('/snapshots', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    
    const snapshots = await diagnosticsService.listSnapshots(limit);
    
    res.json(createApiResponse({
      snapshots: snapshots.map(s => ({
        id: s.id,
        name: s.name,
        timestamp: s.timestamp,
        createdBy: s.createdBy,
        metadata: s.metadata
      })),
      total: snapshots.length
    }));
  } catch (error) {
    console.error('Error listing snapshots:', error);
    res.status(500).json(createApiResponse(null, 'Failed to list snapshots'));
  }
});

router.get('/snapshots/:snapshotId', async (req: Request, res: Response) => {
  try {
    const { snapshotId } = req.params;
    
    const snapshot = await diagnosticsService.getSnapshot(snapshotId);
    
    if (!snapshot) {
      return res.status(404).json(createApiResponse(null, 'Snapshot not found'));
    }
    
    res.json(createApiResponse(snapshot));
  } catch (error) {
    console.error('Error getting snapshot:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get snapshot'));
  }
});

router.post('/snapshots/:snapshot1Id/compare/:snapshot2Id', async (req: Request, res: Response) => {
  try {
    const { snapshot1Id, snapshot2Id } = req.params;
    
    const comparison = await diagnosticsService.compareSnapshots(snapshot1Id, snapshot2Id);
    
    res.json(createApiResponse(comparison));
  } catch (error) {
    console.error('Error comparing snapshots:', error);
    res.status(500).json(createApiResponse(null, error.message || 'Failed to compare snapshots'));
  }
});

// What-If Scenario Runner
router.post('/scenarios', validateRequest(CreateScenarioSchema), async (req: Request, res: Response) => {
  try {
    const { name, description, configurationChanges } = req.body;
    const userId = (req as any).user?.id;
    
    const scenarioId = await diagnosticsService.createWhatIfScenario(
      name,
      description,
      configurationChanges,
      userId
    );
    
    res.json(createApiResponse({
      scenarioId,
      name,
      description,
      status: 'pending',
      message: 'What-if scenario created and execution started'
    }));
  } catch (error) {
    console.error('Error creating scenario:', error);
    res.status(500).json(createApiResponse(null, 'Failed to create what-if scenario'));
  }
});

router.get('/scenarios/:scenarioId', async (req: Request, res: Response) => {
  try {
    const { scenarioId } = req.params;
    
    const scenario = diagnosticsService.getScenarioStatus(scenarioId);
    
    if (!scenario) {
      return res.status(404).json(createApiResponse(null, 'Scenario not found'));
    }
    
    res.json(createApiResponse(scenario));
  } catch (error) {
    console.error('Error getting scenario status:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get scenario status'));
  }
});

// Bottleneck Detection
router.post('/analyze/bottlenecks', async (req: Request, res: Response) => {
  try {
    const analysis = await diagnosticsService.analyzeBottlenecks();
    
    res.json(createApiResponse({
      ...analysis,
      message: `Analysis completed. Found ${analysis.bottlenecks.length} bottlenecks with ${analysis.severity} severity.`
    }));
  } catch (error) {
    console.error('Error analyzing bottlenecks:', error);
    res.status(500).json(createApiResponse(null, 'Failed to analyze bottlenecks'));
  }
});

// System Overview and Health
router.get('/overview', async (req: Request, res: Response) => {
  try {
    // Get comprehensive system overview
    const wsStats = await webSocketService.getStats();
    const diagnosticsStatus = diagnosticsService.getSystemStatus();
    
    const overview = {
      timestamp: new Date().toISOString(),
      system: {
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        cpuUsage: process.cpuUsage(),
        platform: process.platform,
        nodeVersion: process.version
      },
      websocket: wsStats,
      diagnostics: diagnosticsStatus
    };
    
    res.json(createApiResponse(overview));
  } catch (error) {
    console.error('Error getting system overview:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get system overview'));
  }
});

// Interactive Processing Logs
router.get('/logs/processing', async (req: Request, res: Response) => {
  try {
    const {
      jobId,
      queue,
      limit = 100,
      offset = 0,
      level,
      startTime,
      endTime
    } = req.query;
    
    // Get filtered processing logs
    const logs = await getProcessingLogs({
      jobId: jobId as string,
      queue: queue as string,
      limit: parseInt(limit as string),
      offset: parseInt(offset as string),
      level: level as string,
      startTime: startTime ? new Date(startTime as string) : undefined,
      endTime: endTime ? new Date(endTime as string) : undefined
    });
    
    res.json(createApiResponse({
      logs,
      pagination: {
        offset: parseInt(offset as string),
        limit: parseInt(limit as string),
        total: logs.length
      },
      filters: {
        jobId,
        queue,
        level,
        timeRange: { startTime, endTime }
      }
    }));
  } catch (error) {
    console.error('Error getting processing logs:', error);
    res.status(500).json(createApiResponse(null, 'Failed to get processing logs'));
  }
});

router.get('/logs/search', async (req: Request, res: Response) => {
  try {
    const {
      query: searchQuery,
      timeRange,
      level,
      limit = 50
    } = req.query;
    
    if (!searchQuery) {
      return res.status(400).json(createApiResponse(null, 'Search query is required'));
    }
    
    // Search through logs
    const results = await searchProcessingLogs({
      query: searchQuery as string,
      timeRange: timeRange as string,
      level: level as string,
      limit: parseInt(limit as string)
    });
    
    res.json(createApiResponse({
      results,
      searchQuery,
      filters: { timeRange, level },
      total: results.length
    }));
  } catch (error) {
    console.error('Error searching logs:', error);
    res.status(500).json(createApiResponse(null, 'Failed to search logs'));
  }
});

// Health check for diagnostics system
router.get('/health', async (req: Request, res: Response) => {
  try {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        metricsCollection: true, // Would check diagnostics service
        webSocket: webSocketService.getStats().totalClients >= 0,
        queueManager: true, // Would check actual health
        redis: true, // Would check Redis connection
        database: true // Would check DB connection
      },
      activeFeatures: diagnosticsService.getActiveFeatures()
    };
    
    const allHealthy = Object.values(health.services).every(Boolean);
    health.status = allHealthy ? 'healthy' : 'degraded';
    
    res.json(createApiResponse(health));
  } catch (error) {
    console.error('Error checking diagnostics health:', error);
    res.status(500).json(createApiResponse({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    }, 'Diagnostics system health check failed'));
  }
});

// Helper functions for log processing
async function getProcessingLogs(options: {
  jobId?: string;
  queue?: string;
  limit: number;
  offset: number;
  level?: string;
  startTime?: Date;
  endTime?: Date;
}): Promise<any[]> {
  // This would interface with your actual logging system
  // For now, return mock data
  const mockLogs = [
    {
      id: '1',
      timestamp: new Date(),
      level: 'info',
      message: 'Job started processing',
      jobId: options.jobId || 'job_123',
      queue: options.queue || 'document-processing',
      context: { progress: 0 }
    },
    {
      id: '2',
      timestamp: new Date(),
      level: 'info',
      message: 'Processing document image 1/3',
      jobId: options.jobId || 'job_123',
      queue: options.queue || 'document-processing',
      context: { progress: 33, image: 'page_1.jpg' }
    },
    {
      id: '3',
      timestamp: new Date(),
      level: 'warn',
      message: 'Low confidence detection on page 2',
      jobId: options.jobId || 'job_123',
      queue: options.queue || 'document-processing',
      context: { progress: 66, confidence: 0.65 }
    },
    {
      id: '4',
      timestamp: new Date(),
      level: 'info',
      message: 'Job completed successfully',
      jobId: options.jobId || 'job_123',
      queue: options.queue || 'document-processing',
      context: { progress: 100, result: 'success' }
    }
  ];
  
  return mockLogs.slice(options.offset, options.offset + options.limit);
}

async function searchProcessingLogs(options: {
  query: string;
  timeRange?: string;
  level?: string;
  limit: number;
}): Promise<any[]> {
  // This would perform actual log search
  // For now, return mock search results
  const mockResults = [
    {
      id: '1',
      timestamp: new Date(),
      level: 'error',
      message: `Error related to: ${options.query}`,
      jobId: 'job_456',
      queue: 'ai-analysis',
      context: { error: 'Connection timeout', query: options.query }
    }
  ];
  
  return mockResults.slice(0, options.limit);
}

export default router;