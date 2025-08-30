/**
 * Cache Monitoring Service
 * Tracks cache performance metrics and provides insights
 */

import Redis from 'ioredis';
import { getCacheManager } from '../lib/cache';
import { getCacheInvalidationService } from './cache-invalidation-enhanced';
import { getCacheWarmerService } from './cache-warmer';
import { getCacheStats, getCacheHitRate } from '../middleware/cache-middleware-enhanced';

interface CacheMetrics {
  // Redis metrics
  redis: {
    connected: boolean;
    memory: {
      used: number;
      peak: number;
      rss: number;
      fragmentation: number;
    };
    keys: {
      total: number;
      expires: number;
    };
    operations: {
      instantaneous: number;
      total: number;
    };
    clients: {
      connected: number;
      blocked: number;
    };
    eviction: {
      policy: string;
      evicted: number;
    };
  };
  
  // Cache performance metrics
  performance: {
    hitRate: number;
    missRate: number;
    avgHitTime: number;
    avgMissTime: number;
    totalHits: number;
    totalMisses: number;
    totalErrors: number;
  };
  
  // Hot keys analysis
  hotKeys: Array<{
    key: string;
    accessCount: number;
    size: number;
    ttl: number;
    lastAccess: Date;
  }>;
  
  // Memory analysis
  memoryAnalysis: {
    totalSize: number;
    avgKeySize: number;
    largestKeys: Array<{
      key: string;
      size: number;
      type: string;
    }>;
    keysByPattern: Array<{
      pattern: string;
      count: number;
      totalSize: number;
    }>;
  };
  
  // Invalidation metrics
  invalidation: {
    totalInvalidations: number;
    byType: Record<string, number>;
    cascadeInvalidations: number;
    dependencies: number;
    tags: number;
  };
  
  // Warming metrics
  warming: {
    isRunning: boolean;
    tasksCount: number;
    queueLength: number;
    lastWarmingTime: Date | null;
    taskStats: Array<{
      name: string;
      runCount: number;
      avgExecutionTime: number;
      lastRun: Date | null;
    }>;
  };
  
  // Recommendations
  recommendations: string[];
  
  // Timestamp
  timestamp: Date;
}

interface KeyAccessPattern {
  key: string;
  accessCount: number;
  lastAccess: Date;
  size: number;
}

export class CacheMonitorService {
  private redis: Redis;
  private keyAccessPatterns: Map<string, KeyAccessPattern> = new Map();
  private invalidationCounts: Record<string, number> = {};
  private monitoringInterval: NodeJS.Timeout | null = null;
  private metricsHistory: CacheMetrics[] = [];
  private maxHistorySize = 100;

  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6380'),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0'),
    });

    this.setupMonitoring();
  }

  /**
   * Setup monitoring listeners
   */
  private setupMonitoring() {
    // Monitor Redis commands
    this.redis.monitor((err, monitor) => {
      if (err) {
        console.error('[CacheMonitor] Failed to start Redis monitor:', err);
        return;
      }

      monitor.on('monitor', (time, args) => {
        this.processRedisCommand(args);
      });
    });

    // Listen to invalidation events
    const invalidationService = getCacheInvalidationService();
    ['key', 'tag', 'pattern', 'cascade'].forEach(type => {
      invalidationService.onInvalidation(type as any, (event) => {
        this.recordInvalidation(event.type);
      });
    });
  }

  /**
   * Process Redis command for monitoring
   */
  private processRedisCommand(args: string[]) {
    const command = args[0]?.toUpperCase();
    const key = args[1];

    if (!key) return;

    // Track key access patterns
    if (['GET', 'SET', 'SETEX', 'MGET', 'MSET'].includes(command)) {
      this.trackKeyAccess(key);
    }
  }

  /**
   * Track key access pattern
   */
  private trackKeyAccess(key: string) {
    let pattern = this.keyAccessPatterns.get(key);
    if (!pattern) {
      pattern = {
        key,
        accessCount: 0,
        lastAccess: new Date(),
        size: 0,
      };
      this.keyAccessPatterns.set(key, pattern);
    }

    pattern.accessCount++;
    pattern.lastAccess = new Date();
  }

  /**
   * Record invalidation event
   */
  private recordInvalidation(type: string) {
    this.invalidationCounts[type] = (this.invalidationCounts[type] || 0) + 1;
  }

  /**
   * Collect Redis metrics
   */
  private async collectRedisMetrics() {
    try {
      const info = await this.redis.info();
      const dbSize = await this.redis.dbsize();

      // Parse Redis INFO output
      const metrics = this.parseRedisInfo(info);

      return {
        connected: this.redis.status === 'ready',
        memory: {
          used: metrics.used_memory || 0,
          peak: metrics.used_memory_peak || 0,
          rss: metrics.used_memory_rss || 0,
          fragmentation: metrics.mem_fragmentation_ratio || 1,
        },
        keys: {
          total: dbSize,
          expires: metrics.expires || 0,
        },
        operations: {
          instantaneous: metrics.instantaneous_ops_per_sec || 0,
          total: metrics.total_commands_processed || 0,
        },
        clients: {
          connected: metrics.connected_clients || 0,
          blocked: metrics.blocked_clients || 0,
        },
        eviction: {
          policy: metrics.maxmemory_policy || 'noeviction',
          evicted: metrics.evicted_keys || 0,
        },
      };
    } catch (err) {
      console.error('[CacheMonitor] Error collecting Redis metrics:', err);
      return this.getDefaultRedisMetrics();
    }
  }

  /**
   * Parse Redis INFO output
   */
  private parseRedisInfo(info: string): Record<string, any> {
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

  /**
   * Get default Redis metrics
   */
  private getDefaultRedisMetrics() {
    return {
      connected: false,
      memory: {
        used: 0,
        peak: 0,
        rss: 0,
        fragmentation: 1,
      },
      keys: {
        total: 0,
        expires: 0,
      },
      operations: {
        instantaneous: 0,
        total: 0,
      },
      clients: {
        connected: 0,
        blocked: 0,
      },
      eviction: {
        policy: 'unknown',
        evicted: 0,
      },
    };
  }

  /**
   * Collect performance metrics
   */
  private collectPerformanceMetrics() {
    const cacheManager = getCacheManager();
    const stats = cacheManager.getStats();
    const allRouteStats = getCacheStats() as Map<string, any>;
    
    let totalHits = stats.hits;
    let totalMisses = stats.misses;
    let totalErrors = stats.errors;
    let totalHitTime = 0;
    let totalMissTime = 0;
    let hitCount = 0;
    let missCount = 0;

    // Aggregate route-specific stats
    for (const routeStats of allRouteStats.values()) {
      totalHits += routeStats.hits || 0;
      totalMisses += routeStats.misses || 0;
      totalErrors += routeStats.errors || 0;
      
      if (routeStats.hits > 0) {
        totalHitTime += routeStats.avgHitTime * routeStats.hits;
        hitCount += routeStats.hits;
      }
      
      if (routeStats.misses > 0) {
        totalMissTime += routeStats.avgMissTime * routeStats.misses;
        missCount += routeStats.misses;
      }
    }

    const total = totalHits + totalMisses;
    const hitRate = total > 0 ? (totalHits / total) * 100 : 0;
    const missRate = total > 0 ? (totalMisses / total) * 100 : 0;

    return {
      hitRate,
      missRate,
      avgHitTime: hitCount > 0 ? totalHitTime / hitCount : 0,
      avgMissTime: missCount > 0 ? totalMissTime / missCount : 0,
      totalHits,
      totalMisses,
      totalErrors,
    };
  }

  /**
   * Analyze hot keys
   */
  private async analyzeHotKeys(): Promise<any[]> {
    const hotKeys: any[] = [];
    const sortedPatterns = Array.from(this.keyAccessPatterns.values())
      .sort((a, b) => b.accessCount - a.accessCount)
      .slice(0, 20);

    for (const pattern of sortedPatterns) {
      try {
        const ttl = await this.redis.ttl(pattern.key);
        const memory = await this.redis.memory('USAGE', pattern.key);
        
        hotKeys.push({
          key: pattern.key,
          accessCount: pattern.accessCount,
          size: memory || 0,
          ttl,
          lastAccess: pattern.lastAccess,
        });
      } catch (err) {
        // Key might have been deleted
        continue;
      }
    }

    return hotKeys;
  }

  /**
   * Analyze memory usage
   */
  private async analyzeMemory() {
    try {
      const keys = await this.redis.keys('*');
      let totalSize = 0;
      const largestKeys: any[] = [];
      const patternStats: Map<string, { count: number; size: number }> = new Map();

      // Sample keys for analysis (limit to prevent blocking)
      const sampleSize = Math.min(keys.length, 100);
      const sampledKeys = keys.sort(() => 0.5 - Math.random()).slice(0, sampleSize);

      for (const key of sampledKeys) {
        try {
          const memory = await this.redis.memory('USAGE', key);
          const type = await this.redis.type(key);
          
          if (memory) {
            totalSize += memory;
            
            // Track largest keys
            largestKeys.push({ key, size: memory, type });
            
            // Track patterns
            const pattern = this.extractPattern(key);
            const stats = patternStats.get(pattern) || { count: 0, size: 0 };
            stats.count++;
            stats.size += memory;
            patternStats.set(pattern, stats);
          }
        } catch (err) {
          // Key might have been deleted
          continue;
        }
      }

      // Sort and limit largest keys
      largestKeys.sort((a, b) => b.size - a.size);
      const topLargestKeys = largestKeys.slice(0, 10);

      // Convert pattern stats to array
      const keysByPattern = Array.from(patternStats.entries()).map(([pattern, stats]) => ({
        pattern,
        count: stats.count,
        totalSize: stats.size,
      })).sort((a, b) => b.totalSize - a.totalSize);

      return {
        totalSize,
        avgKeySize: sampledKeys.length > 0 ? totalSize / sampledKeys.length : 0,
        largestKeys: topLargestKeys,
        keysByPattern,
      };
    } catch (err) {
      console.error('[CacheMonitor] Error analyzing memory:', err);
      return {
        totalSize: 0,
        avgKeySize: 0,
        largestKeys: [],
        keysByPattern: [],
      };
    }
  }

  /**
   * Extract pattern from key
   */
  private extractPattern(key: string): string {
    // Extract common patterns
    if (key.startsWith('api:')) return 'api:*';
    if (key.startsWith('user:')) return 'user:*';
    if (key.startsWith('project:')) return 'project:*';
    if (key.startsWith('doc:')) return 'doc:*';
    if (key.startsWith('quote:')) return 'quote:*';
    if (key.startsWith('room:')) return 'room:*';
    if (key.startsWith('estimate:')) return 'estimate:*';
    if (key.startsWith('analytics:')) return 'analytics:*';
    if (key.startsWith('session:')) return 'session:*';
    
    // Generic pattern
    const parts = key.split(':');
    if (parts.length > 1) {
      return `${parts[0]}:*`;
    }
    
    return 'other';
  }

  /**
   * Collect invalidation metrics
   */
  private collectInvalidationMetrics() {
    const invalidationService = getCacheInvalidationService();
    const stats = invalidationService.getStats();

    const totalInvalidations = Object.values(this.invalidationCounts)
      .reduce((sum, count) => sum + count, 0);

    return {
      totalInvalidations,
      byType: { ...this.invalidationCounts },
      cascadeInvalidations: this.invalidationCounts['cascade'] || 0,
      dependencies: stats.dependencies,
      tags: stats.tags,
    };
  }

  /**
   * Collect warming metrics
   */
  private collectWarmingMetrics() {
    const warmerService = getCacheWarmerService();
    const stats = warmerService.getStats();

    return {
      isRunning: stats.isRunning,
      tasksCount: stats.tasks.length,
      queueLength: stats.queueLength,
      lastWarmingTime: stats.tasks[0]?.lastRun || null,
      taskStats: stats.tasks.map(task => ({
        name: task.name,
        runCount: task.runCount,
        avgExecutionTime: task.avgExecutionTime || 0,
        lastRun: task.lastRun || null,
      })),
    };
  }

  /**
   * Generate recommendations
   */
  private generateRecommendations(metrics: CacheMetrics): string[] {
    const recommendations: string[] = [];

    // Hit rate recommendations
    if (metrics.performance.hitRate < 50) {
      recommendations.push('Cache hit rate is below 50%. Consider increasing TTL or implementing cache warming.');
    }

    // Memory recommendations
    if (metrics.redis.memory.fragmentation > 1.5) {
      recommendations.push('Memory fragmentation is high. Consider restarting Redis or enabling active defragmentation.');
    }

    // Eviction recommendations
    if (metrics.redis.eviction.evicted > 0) {
      recommendations.push(`${metrics.redis.eviction.evicted} keys have been evicted. Consider increasing memory limit or optimizing key sizes.`);
    }

    // Hot key recommendations
    if (metrics.hotKeys.length > 0 && metrics.hotKeys[0].accessCount > 1000) {
      recommendations.push('Hot keys detected. Consider implementing local caching or sharding for frequently accessed keys.');
    }

    // Large key recommendations
    if (metrics.memoryAnalysis.largestKeys.length > 0 && metrics.memoryAnalysis.largestKeys[0].size > 1000000) {
      recommendations.push('Large keys detected (>1MB). Consider breaking them into smaller chunks or using compression.');
    }

    // Performance recommendations
    if (metrics.performance.avgMissTime > 100) {
      recommendations.push('Average cache miss time is high (>100ms). Consider optimizing database queries or implementing cache warming.');
    }

    // Warming recommendations
    if (!metrics.warming.isRunning) {
      recommendations.push('Cache warming is not running. Enable it to improve hit rates for critical paths.');
    }

    return recommendations;
  }

  /**
   * Collect all metrics
   */
  async collectMetrics(): Promise<CacheMetrics> {
    const [
      redisMetrics,
      performanceMetrics,
      hotKeys,
      memoryAnalysis,
      invalidationMetrics,
      warmingMetrics,
    ] = await Promise.all([
      this.collectRedisMetrics(),
      Promise.resolve(this.collectPerformanceMetrics()),
      this.analyzeHotKeys(),
      this.analyzeMemory(),
      Promise.resolve(this.collectInvalidationMetrics()),
      Promise.resolve(this.collectWarmingMetrics()),
    ]);

    const metrics: CacheMetrics = {
      redis: redisMetrics,
      performance: performanceMetrics,
      hotKeys,
      memoryAnalysis,
      invalidation: invalidationMetrics,
      warming: warmingMetrics,
      recommendations: [],
      timestamp: new Date(),
    };

    // Generate recommendations based on metrics
    metrics.recommendations = this.generateRecommendations(metrics);

    // Store in history
    this.metricsHistory.push(metrics);
    if (this.metricsHistory.length > this.maxHistorySize) {
      this.metricsHistory.shift();
    }

    return metrics;
  }

  /**
   * Get metrics history
   */
  getMetricsHistory(): CacheMetrics[] {
    return this.metricsHistory;
  }

  /**
   * Get latest metrics
   */
  getLatestMetrics(): CacheMetrics | null {
    return this.metricsHistory[this.metricsHistory.length - 1] || null;
  }

  /**
   * Start continuous monitoring
   */
  startMonitoring(intervalMs: number = 60000) {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
    }

    // Collect initial metrics
    this.collectMetrics();

    // Setup interval
    this.monitoringInterval = setInterval(() => {
      this.collectMetrics();
    }, intervalMs);

    console.log(`[CacheMonitor] Started monitoring with ${intervalMs}ms interval`);
  }

  /**
   * Stop monitoring
   */
  stopMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
      console.log('[CacheMonitor] Stopped monitoring');
    }
  }

  /**
   * Generate performance report
   */
  async generateReport(): Promise<string> {
    const metrics = await this.collectMetrics();
    
    const report = `
# Cache Performance Report
Generated: ${metrics.timestamp.toISOString()}

## Performance Summary
- Hit Rate: ${metrics.performance.hitRate.toFixed(2)}%
- Miss Rate: ${metrics.performance.missRate.toFixed(2)}%
- Total Hits: ${metrics.performance.totalHits}
- Total Misses: ${metrics.performance.totalMisses}
- Total Errors: ${metrics.performance.totalErrors}
- Avg Hit Time: ${metrics.performance.avgHitTime.toFixed(2)}ms
- Avg Miss Time: ${metrics.performance.avgMissTime.toFixed(2)}ms

## Redis Status
- Connected: ${metrics.redis.connected}
- Memory Used: ${(metrics.redis.memory.used / 1024 / 1024).toFixed(2)}MB
- Memory Peak: ${(metrics.redis.memory.peak / 1024 / 1024).toFixed(2)}MB
- Fragmentation: ${metrics.redis.memory.fragmentation.toFixed(2)}
- Total Keys: ${metrics.redis.keys.total}
- Keys with Expiry: ${metrics.redis.keys.expires}
- Connected Clients: ${metrics.redis.clients.connected}
- Evicted Keys: ${metrics.redis.eviction.evicted}

## Hot Keys (Top 5)
${metrics.hotKeys.slice(0, 5).map(key => 
  `- ${key.key}: ${key.accessCount} accesses, ${key.size} bytes, TTL: ${key.ttl}s`
).join('\n')}

## Memory Analysis
- Total Size: ${(metrics.memoryAnalysis.totalSize / 1024 / 1024).toFixed(2)}MB
- Avg Key Size: ${metrics.memoryAnalysis.avgKeySize.toFixed(0)} bytes

### Largest Keys
${metrics.memoryAnalysis.largestKeys.slice(0, 5).map(key =>
  `- ${key.key}: ${(key.size / 1024).toFixed(2)}KB (${key.type})`
).join('\n')}

### Keys by Pattern
${metrics.memoryAnalysis.keysByPattern.slice(0, 5).map(pattern =>
  `- ${pattern.pattern}: ${pattern.count} keys, ${(pattern.totalSize / 1024).toFixed(2)}KB`
).join('\n')}

## Cache Invalidation
- Total Invalidations: ${metrics.invalidation.totalInvalidations}
- Cascade Invalidations: ${metrics.invalidation.cascadeInvalidations}
- Dependencies Tracked: ${metrics.invalidation.dependencies}
- Tags Tracked: ${metrics.invalidation.tags}

## Cache Warming
- Running: ${metrics.warming.isRunning}
- Tasks: ${metrics.warming.tasksCount}
- Queue Length: ${metrics.warming.queueLength}

### Task Performance
${metrics.warming.taskStats.slice(0, 5).map(task =>
  `- ${task.name}: ${task.runCount} runs, avg ${task.avgExecutionTime.toFixed(0)}ms`
).join('\n')}

## Recommendations
${metrics.recommendations.map(rec => `- ${rec}`).join('\n')}
`;

    return report;
  }

  /**
   * Close connections
   */
  async close() {
    this.stopMonitoring();
    await this.redis.quit();
  }
}

// Singleton instance
let monitorService: CacheMonitorService | null = null;

export function getCacheMonitorService(): CacheMonitorService {
  if (!monitorService) {
    monitorService = new CacheMonitorService();
  }
  return monitorService;
}