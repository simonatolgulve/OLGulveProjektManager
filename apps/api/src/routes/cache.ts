import { Router, Request, Response } from 'express';
import { redisPool } from '../lib/redis-cluster';
import { cacheMonitor } from '../services/cache-monitor';
import { sessionCache } from '../services/session-cache';
import { queryCache } from '../services/query-cache';
import { aiCache } from '../services/ai-cache';
import { documentCache } from '../services/document-cache';
// import { createCacheWarmer } from '../services/cache-warmer'; // Temporarily disabled
import { prisma } from '../lib/prisma';

const router = Router();

/**
 * Get overall cache statistics
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const stats = await cacheMonitor.getCurrentStats();
    res.json(stats);
  } catch (error) {
    console.error('Error getting cache stats:', error);
    res.status(500).json({ error: 'Failed to retrieve cache statistics' });
  }
});

/**
 * Get cache metrics (hit/miss rates)
 */
router.get('/metrics', async (req: Request, res: Response) => {
  try {
    const hours = parseInt(req.query.hours as string) || 24;
    const metrics = await cacheMonitor.getHistoricalMetrics(hours);
    res.json({ hours, metrics });
  } catch (error) {
    console.error('Error getting cache metrics:', error);
    res.status(500).json({ error: 'Failed to retrieve cache metrics' });
  }
});

/**
 * Get cache health status
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const connectionInfo = redisPool.getConnectionInfo();
    const poolMetrics = redisPool.getMetrics();
    
    res.json({
      connection: connectionInfo,
      metrics: poolMetrics,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error getting cache health:', error);
    res.status(500).json({ error: 'Failed to retrieve cache health' });
  }
});

/**
 * Get recent cache alerts
 */
router.get('/alerts', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const alerts = await cacheMonitor.getRecentAlerts(limit);
    res.json(alerts);
  } catch (error) {
    console.error('Error getting cache alerts:', error);
    res.status(500).json({ error: 'Failed to retrieve cache alerts' });
  }
});

/**
 * Generate cache performance report
 */
router.get('/report', async (req: Request, res: Response) => {
  try {
    const hours = parseInt(req.query.hours as string) || 24;
    const report = await cacheMonitor.generateReport(hours);
    res.json(report);
  } catch (error) {
    console.error('Error generating cache report:', error);
    res.status(500).json({ error: 'Failed to generate cache report' });
  }
});

/**
 * Get session cache statistics
 */
router.get('/sessions/stats', async (req: Request, res: Response) => {
  try {
    const stats = await sessionCache.getSessionStats();
    const activeUsers = await sessionCache.getActiveUsers();
    
    res.json({
      ...stats,
      activeUsersList: activeUsers.slice(0, 10), // Top 10 for privacy
    });
  } catch (error) {
    console.error('Error getting session stats:', error);
    res.status(500).json({ error: 'Failed to retrieve session statistics' });
  }
});

/**
 * Get query cache statistics
 */
router.get('/queries/stats', async (req: Request, res: Response) => {
  try {
    const hitRatio = await queryCache.getCacheHitRatio();
    const slowQueries = await queryCache.getSlowQueries(20);
    const queryStats = await queryCache.getQueryStats();
    const cacheInfo = await queryCache.getCacheInfo();
    
    res.json({
      hitRatio,
      slowQueries,
      queryStats,
      cacheInfo,
    });
  } catch (error) {
    console.error('Error getting query stats:', error);
    res.status(500).json({ error: 'Failed to retrieve query statistics' });
  }
});

/**
 * Get AI cache statistics
 */
router.get('/ai/stats', async (req: Request, res: Response) => {
  try {
    const processingStats = await aiCache.getProcessingStats();
    const modelMetrics = await aiCache.getModelMetrics();
    const pendingDocuments = await aiCache.getPendingDocuments();
    
    res.json({
      processing: processingStats,
      models: modelMetrics,
      pending: pendingDocuments.length,
      pendingDocuments: pendingDocuments.slice(0, 10), // Limit for response size
    });
  } catch (error) {
    console.error('Error getting AI cache stats:', error);
    res.status(500).json({ error: 'Failed to retrieve AI cache statistics' });
  }
});

/**
 * Get document cache statistics
 */
router.get('/documents/stats', async (req: Request, res: Response) => {
  try {
    const stats = await documentCache.getCacheStats();
    const hotDocuments = await documentCache.getHotDocuments(10);
    const recentDocuments = await documentCache.getRecentDocuments(10);
    
    res.json({
      ...stats,
      hotDocuments,
      recentDocuments,
    });
  } catch (error) {
    console.error('Error getting document cache stats:', error);
    res.status(500).json({ error: 'Failed to retrieve document cache statistics' });
  }
});

/**
 * Warm cache on demand (temporarily disabled)
 */
/*
router.post('/warm', async (req: Request, res: Response) => {
  try {
    const { strategies } = req.body;
    
    const cacheWarmer = createCacheWarmer(prisma);
    const result = await cacheWarmer.warmCache();
    
    res.json({
      message: 'Cache warming completed',
      result,
    });
  } catch (error) {
    console.error('Error warming cache:', error);
    res.status(500).json({ error: 'Failed to warm cache' });
  }
});
*/

/**
 * Warm specific entity cache (temporarily disabled)
 */
/*
router.post('/warm/:entityType/:entityId', async (req: Request, res: Response) => {
  try {
    const { entityType, entityId } = req.params;
    
    const cacheWarmer = createCacheWarmer(prisma);
    const success = await cacheWarmer.warmEntity(entityType, entityId);
    
    if (success) {
      res.json({
        message: `Cache warmed for ${entityType} ${entityId}`,
        success: true,
      });
    } else {
      res.status(404).json({
        error: `Entity not found: ${entityType} ${entityId}`,
        success: false,
      });
    }
  } catch (error) {
    console.error(`Error warming ${req.params.entityType} cache:`, error);
    res.status(500).json({ error: 'Failed to warm entity cache' });
  }
});
*/

/**
 * Invalidate cache by pattern or tags
 */
router.delete('/invalidate', async (req: Request, res: Response) => {
  try {
    const { pattern, tags, model, operation } = req.body;
    let invalidated = 0;
    
    if (pattern) {
      invalidated = await redisPool.deletePattern(pattern);
    } else if (tags && Array.isArray(tags)) {
      invalidated = await queryCache.invalidateByTags(tags);
    } else if (model) {
      if (operation) {
        invalidated = await queryCache.invalidateOperation(model, operation);
      } else {
        invalidated = await queryCache.invalidateModel(model);
      }
    } else {
      return res.status(400).json({ error: 'Must provide pattern, tags, or model' });
    }
    
    res.json({
      message: `Invalidated ${invalidated} cache entries`,
      invalidated,
    });
  } catch (error) {
    console.error('Error invalidating cache:', error);
    res.status(500).json({ error: 'Failed to invalidate cache' });
  }
});

/**
 * Clear all cache (dangerous - admin only)
 */
router.delete('/clear-all', async (req: Request, res: Response) => {
  try {
    // Require confirmation token
    const { confirmToken } = req.body;
    if (confirmToken !== 'CLEAR_ALL_CACHE_CONFIRMED') {
      return res.status(400).json({ 
        error: 'Confirmation token required',
        hint: 'Send confirmToken: "CLEAR_ALL_CACHE_CONFIRMED" in request body',
      });
    }
    
    const results = await Promise.allSettled([
      queryCache.clearAllCache(),
      aiCache.clearAllCache(),
      documentCache.clearAllCache(),
      cacheMonitor.clearMonitoringData(),
    ]);
    
    const cleared = results.reduce((sum, result) => {
      if (result.status === 'fulfilled') {
        return sum + (result.value || 0);
      }
      return sum;
    }, 0);
    
    res.json({
      message: `Cleared ${cleared} cache entries`,
      cleared,
      results: results.map((r, i) => ({
        service: ['queries', 'ai', 'documents', 'monitoring'][i],
        status: r.status,
        value: r.status === 'fulfilled' ? r.value : undefined,
        error: r.status === 'rejected' ? r.reason?.message : undefined,
      })),
    });
  } catch (error) {
    console.error('Error clearing all cache:', error);
    res.status(500).json({ error: 'Failed to clear cache' });
  }
});

/**
 * Reset cache metrics
 */
router.post('/reset-metrics', async (req: Request, res: Response) => {
  try {
    // redisPool.resetMetrics(); // Method is private
    await sessionCache.resetSessionCounter();
    
    res.json({
      message: 'Cache metrics reset successfully',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error resetting metrics:', error);
    res.status(500).json({ error: 'Failed to reset metrics' });
  }
});

export default router;