/**
 * Cache Monitoring API Routes
 * Provides cache performance metrics and monitoring endpoints
 */

import { Router, Request, Response } from 'express';
import { getCacheManager } from '../lib/cache';
import { getCacheMonitorService } from '../services/cache-monitor';
import { getCacheWarmerService } from '../services/cache-warmer';
import { getCacheInvalidationService } from '../services/cache-invalidation-enhanced';
import { getCacheStats, getCacheHitRate } from '../middleware/cache-middleware-enhanced';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/error-handler';

const router = Router();

// Only admins should access monitoring endpoints
router.use(requireAuth);

/**
 * GET /api/admin/cache/metrics
 * Get comprehensive cache metrics
 */
router.get('/metrics', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin (you should implement proper RBAC)
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const monitorService = getCacheMonitorService();
  const warmerService = getCacheWarmerService();
  const invalidationService = getCacheInvalidationService();
  const cacheManager = getCacheManager();

  // Collect all metrics
  const metrics = await monitorService.collectMetrics();
  const cacheManagerStats = cacheManager.getStats();
  const routeStats = getCacheStats();
  const hitRate = getCacheHitRate();

  res.json({
    summary: {
      hitRate: `${metrics.performance.hitRate.toFixed(2)}%`,
      missRate: `${metrics.performance.missRate.toFixed(2)}%`,
      totalHits: metrics.performance.totalHits,
      totalMisses: metrics.performance.totalMisses,
      totalErrors: metrics.performance.totalErrors,
      avgHitTime: `${metrics.performance.avgHitTime.toFixed(2)}ms`,
      avgMissTime: `${metrics.performance.avgMissTime.toFixed(2)}ms`,
      overallHitRate: `${hitRate.toFixed(2)}%`
    },
    redis: {
      connected: metrics.redis.connected,
      memory: {
        used: `${(metrics.redis.memory.used / 1024 / 1024).toFixed(2)}MB`,
        peak: `${(metrics.redis.memory.peak / 1024 / 1024).toFixed(2)}MB`,
        fragmentation: metrics.redis.memory.fragmentation.toFixed(2)
      },
      keys: metrics.redis.keys,
      operations: metrics.redis.operations,
      clients: metrics.redis.clients,
      eviction: metrics.redis.eviction
    },
    hotKeys: metrics.hotKeys.slice(0, 10),
    memoryAnalysis: {
      totalSize: `${(metrics.memoryAnalysis.totalSize / 1024 / 1024).toFixed(2)}MB`,
      avgKeySize: `${metrics.memoryAnalysis.avgKeySize.toFixed(0)} bytes`,
      largestKeys: metrics.memoryAnalysis.largestKeys.slice(0, 5),
      keysByPattern: metrics.memoryAnalysis.keysByPattern.slice(0, 5)
    },
    invalidation: metrics.invalidation,
    warming: metrics.warming,
    recommendations: metrics.recommendations,
    cacheManagerStats,
    timestamp: metrics.timestamp
  });
}));

/**
 * GET /api/admin/cache/report
 * Generate detailed performance report
 */
router.get('/report', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const monitorService = getCacheMonitorService();
  const report = await monitorService.generateReport();

  res.setHeader('Content-Type', 'text/plain');
  res.send(report);
}));

/**
 * POST /api/admin/cache/warm
 * Trigger cache warming manually
 */
router.post('/warm', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const warmerService = getCacheWarmerService();
  
  // Start warming if not already running
  warmerService.start();
  
  res.json({
    success: true,
    message: 'Cache warming initiated',
    status: warmerService.getStats()
  });
}));

/**
 * POST /api/admin/cache/invalidate
 * Invalidate cache keys
 */
router.post('/invalidate', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const { type, target } = req.body;
  
  if (!type || !target) {
    return res.status(400).json({
      error: 'Bad Request',
      message: 'Type and target are required',
      status: 400
    });
  }

  const invalidationService = getCacheInvalidationService();
  let result;

  switch (type) {
    case 'key':
      result = await invalidationService.invalidateKey(target);
      break;
    case 'tag':
      result = await invalidationService.invalidateTag(target);
      break;
    case 'pattern':
      result = await invalidationService.invalidatePattern(target);
      break;
    default:
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid type. Use: key, tag, or pattern',
        status: 400
      });
  }

  res.json({
    success: true,
    type,
    target,
    invalidated: result,
    message: `Successfully invalidated ${Array.isArray(result) ? result.length : 1} cache entries`
  });
}));

/**
 * GET /api/admin/cache/stats/:route
 * Get cache statistics for a specific route
 */
router.get('/stats/:route', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const { route } = req.params;
  const stats = getCacheStats(route);

  if (!stats) {
    return res.status(404).json({
      error: 'Not Found',
      message: 'No statistics found for this route',
      status: 404
    });
  }

  res.json({
    route,
    stats,
    hitRate: getCacheHitRate(route)
  });
}));

/**
 * GET /api/admin/cache/history
 * Get historical cache metrics
 */
router.get('/history', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const monitorService = getCacheMonitorService();
  const history = monitorService.getMetricsHistory();

  res.json({
    count: history.length,
    metrics: history,
    summary: {
      avgHitRate: history.reduce((sum, m) => sum + m.performance.hitRate, 0) / history.length,
      avgResponseTime: history.reduce((sum, m) => sum + m.performance.avgHitTime, 0) / history.length,
      totalHits: history.reduce((sum, m) => sum + m.performance.totalHits, 0),
      totalMisses: history.reduce((sum, m) => sum + m.performance.totalMisses, 0)
    }
  });
}));

/**
 * POST /api/admin/cache/monitor/start
 * Start cache monitoring
 */
router.post('/monitor/start', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const { interval = 60000 } = req.body;
  const monitorService = getCacheMonitorService();
  
  monitorService.startMonitoring(interval);
  
  res.json({
    success: true,
    message: `Cache monitoring started with ${interval}ms interval`,
    latestMetrics: monitorService.getLatestMetrics()
  });
}));

/**
 * POST /api/admin/cache/monitor/stop
 * Stop cache monitoring
 */
router.post('/monitor/stop', asyncHandler(async (req: Request, res: Response) => {
  // Check if user is admin
  const user = (req as any).user;
  if (user?.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Admin only.',
      status: 403
    });
  }

  const monitorService = getCacheMonitorService();
  monitorService.stopMonitoring();
  
  res.json({
    success: true,
    message: 'Cache monitoring stopped'
  });
}));

export default router;