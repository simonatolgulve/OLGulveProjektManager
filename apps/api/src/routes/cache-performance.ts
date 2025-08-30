/**
 * Cache Performance Monitoring and Testing Endpoint
 * Provides comprehensive cache performance metrics and benchmarking
 */

import { Router } from 'express';
import { getCacheManager, CACHE_CONFIG } from '../lib/cache';
import { requireAuth } from '../middleware/auth';
import { getCacheMonitorService } from '../services/cache-monitor';
import { getCacheWarmerService } from '../services/cache-warmer';
import { getCacheStats, getCacheHitRate, resetCacheStats } from '../middleware/cache-middleware-enhanced';
import { performance } from 'perf_hooks';
import Redis from 'ioredis';

const router = Router();

/**
 * GET /api/cache-performance/status
 * Get comprehensive cache performance status (PUBLIC)
 */
router.get('/status', async (req, res) => {
  try {
    const cache = getCacheManager();
    const monitor = getCacheMonitorService();
    const warmer = getCacheWarmerService();

    // Get basic cache stats
    const basicStats = cache.getStats();
    
    // Get middleware stats
    const middlewareStats = getCacheStats() as Map<string, any>;
    const overallHitRate = getCacheHitRate();

    // Get monitoring metrics
    const metrics = await monitor.collectMetrics();

    // Get warmer stats
    const warmerStats = warmer.getStats();

    // Aggregate route performance
    const routePerformance = Array.from(middlewareStats.entries()).map(([route, stats]) => ({
      route,
      hits: stats.hits || 0,
      misses: stats.misses || 0,
      hitRate: stats.hits + stats.misses > 0 
        ? ((stats.hits || 0) / (stats.hits + stats.misses) * 100).toFixed(2) + '%' 
        : '0%',
      avgHitTime: (stats.avgHitTime || 0).toFixed(2) + 'ms',
      avgMissTime: (stats.avgMissTime || 0).toFixed(2) + 'ms',
      errors: stats.errors || 0,
    }));

    const response = {
      timestamp: new Date().toISOString(),
      redis: {
        connected: metrics.redis.connected,
        version: metrics.redis.memory ? 'Connected' : 'Disconnected',
        keyCount: metrics.redis.keys.total,
        memoryUsed: metrics.redis.memory.used,
        memoryPeak: metrics.redis.memory.peak,
        fragmentation: metrics.redis.memory.fragmentation,
        evictions: metrics.redis.eviction.evicted,
      },
      performance: {
        overallHitRate: overallHitRate.toFixed(2) + '%',
        totalHits: basicStats.hits + (metrics.performance?.totalHits || 0),
        totalMisses: basicStats.misses + (metrics.performance?.totalMisses || 0),
        totalErrors: basicStats.errors + (metrics.performance?.totalErrors || 0),
        averageHitTime: (metrics.performance?.avgHitTime || 0).toFixed(2) + 'ms',
        averageMissTime: (metrics.performance?.avgMissTime || 0).toFixed(2) + 'ms',
      },
      routes: routePerformance,
      hotKeys: metrics.hotKeys?.slice(0, 10) || [],
      cacheWarmer: {
        isRunning: warmerStats.isRunning,
        tasksEnabled: warmerStats.tasks.filter(t => t.enabled).length,
        lastExecution: warmerStats.tasks
          .filter(t => t.lastRun)
          .sort((a, b) => (b.lastRun?.getTime() || 0) - (a.lastRun?.getTime() || 0))[0]?.lastRun || null,
        taskPerformance: warmerStats.tasks.map(task => ({
          name: task.name,
          enabled: task.enabled,
          runCount: task.runCount,
          avgExecutionTime: (task.avgExecutionTime || 0).toFixed(2) + 'ms',
          lastRun: task.lastRun,
        })),
      },
      recommendations: metrics.recommendations || [],
    };

    res.json(response);
  } catch (error) {
    console.error('[CachePerformance] Error getting status:', error);
    res.status(500).json({
      error: 'Failed to get cache performance status',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/cache-performance/metrics
 * Get detailed performance metrics
 */
router.get('/metrics', async (req, res) => {
  try {
    const monitor = getCacheMonitorService();
    const metrics = await monitor.collectMetrics();
    res.json(metrics);
  } catch (error) {
    console.error('[CachePerformance] Error getting metrics:', error);
    res.status(500).json({ error: 'Failed to get metrics' });
  }
});

/**
 * GET /api/cache-performance/report
 * Generate performance report
 */
router.get('/report', async (req, res) => {
  try {
    const monitor = getCacheMonitorService();
    const report = await monitor.generateReport();
    
    // Return as both text and JSON
    const format = req.query.format as string;
    if (format === 'text') {
      res.setHeader('Content-Type', 'text/plain');
      res.send(report);
    } else {
      const lines = report.split('\n');
      const sections: Record<string, string[]> = {};
      let currentSection = 'header';
      
      for (const line of lines) {
        if (line.startsWith('# ') || line.startsWith('## ')) {
          currentSection = line.replace(/^#+\s*/, '').toLowerCase().replace(/\s+/g, '_');
          sections[currentSection] = [];
        } else {
          if (!sections[currentSection]) sections[currentSection] = [];
          sections[currentSection].push(line);
        }
      }
      
      res.json({
        timestamp: new Date().toISOString(),
        report,
        sections,
      });
    }
  } catch (error) {
    console.error('[CachePerformance] Error generating report:', error);
    res.status(500).json({ error: 'Failed to generate report' });
  }
});

/**
 * POST /api/cache-performance/benchmark
 * Run cache performance benchmark (REQUIRES AUTH)
 */
router.post('/benchmark', requireAuth, async (req, res) => {
  try {
    const { 
      operations = 1000, 
      concurrency = 10, 
      dataSize = 'medium',
      testType = 'mixed' 
    } = req.body;

    const cache = getCacheManager();
    const startTime = performance.now();
    
    // Generate test data
    const testData = generateTestData(dataSize, operations);
    
    // Run benchmark based on test type
    let results;
    switch (testType) {
      case 'read':
        results = await runReadBenchmark(cache, testData, concurrency);
        break;
      case 'write':
        results = await runWriteBenchmark(cache, testData, concurrency);
        break;
      case 'mixed':
      default:
        results = await runMixedBenchmark(cache, testData, concurrency);
        break;
    }
    
    const totalTime = performance.now() - startTime;
    const opsPerSecond = (operations / totalTime) * 1000;
    
    const response = {
      timestamp: new Date().toISOString(),
      config: {
        operations,
        concurrency,
        dataSize,
        testType,
      },
      results: {
        ...results,
        totalTime: totalTime.toFixed(2) + 'ms',
        operationsPerSecond: opsPerSecond.toFixed(2),
        success: results.errors === 0,
      },
    };

    res.json(response);
  } catch (error) {
    console.error('[CachePerformance] Benchmark error:', error);
    res.status(500).json({ 
      error: 'Benchmark failed',
      message: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * POST /api/cache-performance/stress-test
 * Run comprehensive stress test (REQUIRES AUTH)
 */
router.post('/stress-test', requireAuth, async (req, res) => {
  try {
    const { 
      duration = 30000, // 30 seconds
      maxConcurrency = 50,
      rampUpTime = 5000 // 5 seconds
    } = req.body;

    const cache = getCacheManager();
    const redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0'),
    });

    const testResults = {
      startTime: new Date(),
      config: { duration, maxConcurrency, rampUpTime },
      phases: [] as any[],
      summary: {
        totalOperations: 0,
        successfulOperations: 0,
        failedOperations: 0,
        averageLatency: 0,
        maxLatency: 0,
        minLatency: Infinity,
        operationsPerSecond: 0,
      },
    };

    // Phase 1: Ramp up
    console.log('[StressTest] Starting ramp-up phase...');
    const rampUpResults = await runRampUpPhase(cache, rampUpTime, maxConcurrency);
    testResults.phases.push({
      name: 'ramp-up',
      duration: rampUpTime,
      ...rampUpResults,
    });

    // Phase 2: Sustained load
    console.log('[StressTest] Starting sustained load phase...');
    const sustainedResults = await runSustainedLoadPhase(cache, duration - rampUpTime, maxConcurrency);
    testResults.phases.push({
      name: 'sustained',
      duration: duration - rampUpTime,
      ...sustainedResults,
    });

    // Calculate summary
    const allLatencies = [
      ...(rampUpResults.latencies || []),
      ...(sustainedResults.latencies || []),
    ];

    testResults.summary = {
      totalOperations: rampUpResults.operations + sustainedResults.operations,
      successfulOperations: rampUpResults.successful + sustainedResults.successful,
      failedOperations: rampUpResults.failed + sustainedResults.failed,
      averageLatency: allLatencies.length > 0 
        ? allLatencies.reduce((sum, l) => sum + l, 0) / allLatencies.length 
        : 0,
      maxLatency: Math.max(...allLatencies),
      minLatency: Math.min(...allLatencies),
      operationsPerSecond: ((rampUpResults.operations + sustainedResults.operations) / (duration / 1000)),
    };

    // Get final Redis stats
    const redisInfo = await redis.info();
    const redisStats = parseRedisInfo(redisInfo);
    
    await redis.quit();

    const response = {
      ...testResults,
      endTime: new Date(),
      redisStats: {
        memoryUsed: redisStats.used_memory_human || 'Unknown',
        keyCount: await redis.dbsize().catch(() => 0),
        evictions: redisStats.evicted_keys || 0,
        connections: redisStats.connected_clients || 0,
      },
    };

    res.json(response);
  } catch (error) {
    console.error('[CachePerformance] Stress test error:', error);
    res.status(500).json({ 
      error: 'Stress test failed',
      message: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * DELETE /api/cache-performance/clear
 * Clear cache and reset statistics (REQUIRES AUTH)
 */
router.delete('/clear', requireAuth, async (req, res) => {
  try {
    const cache = getCacheManager();
    
    // Clear all cache keys with our prefix
    const patterns = Object.values(CACHE_CONFIG.PREFIX);
    for (const pattern of patterns) {
      await cache.clearPattern(`${pattern}*`);
    }
    
    // Reset statistics
    resetCacheStats();
    
    res.json({
      message: 'Cache cleared and statistics reset',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[CachePerformance] Clear error:', error);
    res.status(500).json({ error: 'Failed to clear cache' });
  }
});

// Helper functions
function generateTestData(size: string, count: number): any[] {
  const data = [];
  
  for (let i = 0; i < count; i++) {
    let item;
    switch (size) {
      case 'small':
        item = { id: i, name: `Item ${i}`, data: 'x'.repeat(100) };
        break;
      case 'large':
        item = { id: i, name: `Item ${i}`, data: 'x'.repeat(10000) };
        break;
      case 'medium':
      default:
        item = { id: i, name: `Item ${i}`, data: 'x'.repeat(1000) };
        break;
    }
    data.push(item);
  }
  
  return data;
}

async function runReadBenchmark(cache: any, testData: any[], concurrency: number) {
  const results = { hits: 0, misses: 0, errors: 0, latencies: [] as number[] };
  
  // Pre-populate cache
  for (const [index, item] of testData.entries()) {
    await cache.set(`bench:read:${index}`, item, 300);
  }
  
  const batchSize = Math.ceil(testData.length / concurrency);
  const promises = [];
  
  for (let i = 0; i < concurrency; i++) {
    const start = i * batchSize;
    const end = Math.min(start + batchSize, testData.length);
    
    promises.push(
      (async () => {
        for (let j = start; j < end; j++) {
          const startTime = performance.now();
          try {
            const result = await cache.get(`bench:read:${j}`);
            const latency = performance.now() - startTime;
            results.latencies.push(latency);
            
            if (result) {
              results.hits++;
            } else {
              results.misses++;
            }
          } catch (error) {
            results.errors++;
          }
        }
      })()
    );
  }
  
  await Promise.all(promises);
  return results;
}

async function runWriteBenchmark(cache: any, testData: any[], concurrency: number) {
  const results = { successful: 0, failed: 0, errors: 0, latencies: [] as number[] };
  
  const batchSize = Math.ceil(testData.length / concurrency);
  const promises = [];
  
  for (let i = 0; i < concurrency; i++) {
    const start = i * batchSize;
    const end = Math.min(start + batchSize, testData.length);
    
    promises.push(
      (async () => {
        for (let j = start; j < end; j++) {
          const startTime = performance.now();
          try {
            const success = await cache.set(`bench:write:${j}`, testData[j], 300);
            const latency = performance.now() - startTime;
            results.latencies.push(latency);
            
            if (success) {
              results.successful++;
            } else {
              results.failed++;
            }
          } catch (error) {
            results.errors++;
          }
        }
      })()
    );
  }
  
  await Promise.all(promises);
  return results;
}

async function runMixedBenchmark(cache: any, testData: any[], concurrency: number) {
  const results = { 
    reads: { hits: 0, misses: 0 }, 
    writes: { successful: 0, failed: 0 }, 
    errors: 0, 
    latencies: [] as number[] 
  };
  
  // Pre-populate 50% of data
  const halfSize = Math.floor(testData.length / 2);
  for (let i = 0; i < halfSize; i++) {
    await cache.set(`bench:mixed:${i}`, testData[i], 300);
  }
  
  const batchSize = Math.ceil(testData.length / concurrency);
  const promises = [];
  
  for (let i = 0; i < concurrency; i++) {
    const start = i * batchSize;
    const end = Math.min(start + batchSize, testData.length);
    
    promises.push(
      (async () => {
        for (let j = start; j < end; j++) {
          const startTime = performance.now();
          const isRead = Math.random() > 0.5;
          
          try {
            if (isRead) {
              const result = await cache.get(`bench:mixed:${j}`);
              if (result) {
                results.reads.hits++;
              } else {
                results.reads.misses++;
              }
            } else {
              const success = await cache.set(`bench:mixed:${j}`, testData[j], 300);
              if (success) {
                results.writes.successful++;
              } else {
                results.writes.failed++;
              }
            }
            
            const latency = performance.now() - startTime;
            results.latencies.push(latency);
          } catch (error) {
            results.errors++;
          }
        }
      })()
    );
  }
  
  await Promise.all(promises);
  return results;
}

async function runRampUpPhase(cache: any, duration: number, maxConcurrency: number) {
  const results = { operations: 0, successful: 0, failed: 0, latencies: [] as number[] };
  const startTime = Date.now();
  const promises = [];
  
  while (Date.now() - startTime < duration) {
    const currentTime = Date.now() - startTime;
    const currentConcurrency = Math.floor((currentTime / duration) * maxConcurrency);
    
    for (let i = 0; i < Math.min(currentConcurrency, 5); i++) {
      promises.push(
        (async () => {
          const opStart = performance.now();
          try {
            const key = `stress:${Math.random()}`;
            const value = { data: 'x'.repeat(500), timestamp: Date.now() };
            
            if (Math.random() > 0.5) {
              await cache.set(key, value, 60);
              results.successful++;
            } else {
              await cache.get(key);
              results.successful++;
            }
            
            const latency = performance.now() - opStart;
            results.latencies.push(latency);
            results.operations++;
          } catch (error) {
            results.failed++;
          }
        })()
      );
    }
    
    // Small delay to prevent overwhelming
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  
  await Promise.all(promises);
  return results;
}

async function runSustainedLoadPhase(cache: any, duration: number, concurrency: number) {
  const results = { operations: 0, successful: 0, failed: 0, latencies: [] as number[] };
  const startTime = Date.now();
  const promises = [];
  
  while (Date.now() - startTime < duration) {
    for (let i = 0; i < Math.min(concurrency, 10); i++) {
      promises.push(
        (async () => {
          const opStart = performance.now();
          try {
            const key = `stress:sustained:${Math.floor(Math.random() * 1000)}`;
            const value = { data: 'x'.repeat(1000), timestamp: Date.now() };
            
            // 70% reads, 30% writes for realistic load
            if (Math.random() > 0.3) {
              await cache.get(key);
            } else {
              await cache.set(key, value, 120);
            }
            
            results.successful++;
            const latency = performance.now() - opStart;
            results.latencies.push(latency);
            results.operations++;
          } catch (error) {
            results.failed++;
          }
        })()
      );
    }
    
    // Process in batches
    if (promises.length >= concurrency) {
      await Promise.allSettled(promises.splice(0, concurrency));
    }
    
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  
  await Promise.allSettled(promises);
  return results;
}

function parseRedisInfo(info: string): Record<string, any> {
  const metrics: Record<string, any> = {};
  const lines = info.split('\r\n');

  for (const line of lines) {
    if (line.includes(':')) {
      const [key, value] = line.split(':');
      const numValue = parseFloat(value);
      metrics[key] = isNaN(numValue) ? value : numValue;
    }
  }

  return metrics;
}

export default router;