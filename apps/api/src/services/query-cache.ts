import { redisPool } from '../lib/redis-cluster';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';

interface QueryCacheOptions {
  ttl?: number; // Time to live in seconds
  tags?: string[]; // Cache tags for invalidation
  skipCache?: boolean; // Skip cache for this query
  refreshCache?: boolean; // Force refresh cache
  key?: string; // Custom cache key
}

interface CachedQuery {
  data: any;
  timestamp: Date;
  ttl: number;
  tags: string[];
  queryHash: string;
}

interface QueryExecutionPlan {
  query: string;
  executionTime: number;
  cacheHit: boolean;
  cacheKey: string;
}

export class QueryCacheService {
  private readonly QUERY_CACHE_PREFIX = 'query:';
  private readonly TAG_INDEX_PREFIX = 'tag:';
  private readonly QUERY_STATS_PREFIX = 'stats:query:';
  private readonly SLOW_QUERY_THRESHOLD = 1000; // 1 second
  
  // Default TTL values (in seconds)
  private readonly DEFAULT_TTL = 5 * 60; // 5 minutes
  private readonly LONG_TTL = 60 * 60; // 1 hour
  private readonly SHORT_TTL = 60; // 1 minute
  
  private readonly CACHE_TTL_MAP: Record<string, number> = {
    // User data - medium TTL
    'User.findMany': 10 * 60,
    'User.findUnique': 15 * 60,
    'User.count': 5 * 60,
    
    // Project data - short TTL (frequently updated)
    'Project.findMany': 2 * 60,
    'Project.findUnique': 5 * 60,
    
    // Estimation data - very short TTL
    'Estimate.findMany': 1 * 60,
    'Estimate.findUnique': 2 * 60,
    
    // Document data - medium TTL
    'Document.findMany': 5 * 60,
    'Document.findUnique': 10 * 60,
    
    // Pricebook data - long TTL (rarely changes)
    'PricebookItem.findMany': 60 * 60,
    'PricebookItem.findUnique': 60 * 60,
    
    // Lead data - short TTL
    'Lead.findMany': 2 * 60,
    'Lead.findUnique': 5 * 60,
    
    // Sales case data - medium TTL
    'SalesCase.findMany': 5 * 60,
    'SalesCase.findUnique': 10 * 60,
    
    // Room data - medium TTL
    'Room.findMany': 5 * 60,
    'Room.findUnique': 10 * 60,
    
    // QA data - short TTL
    'QAEntry.findMany': 2 * 60,
    'QAReport.findMany': 5 * 60,
    
    // Time tracking - short TTL
    'TimeEntry.findMany': 1 * 60,
    'TimeImport.findMany': 5 * 60,
    
    // Financial data - medium TTL
    'changeOrder.findMany': 5 * 60,
    'Quote.findMany': 5 * 60,
  };

  /**
   * Generate cache key for a query
   */
  private generateCacheKey(model: string, operation: string, args?: any, customKey?: string): string {
    if (customKey) {
      return `${this.QUERY_CACHE_PREFIX}${customKey}`;
    }
    
    const queryString = `${model}.${operation}`;
    const argsHash = args ? crypto.createHash('sha256').update(JSON.stringify(args)).digest('hex').substring(0, 16) : 'noargs';
    
    return `${this.QUERY_CACHE_PREFIX}${queryString}:${argsHash}`;
  }

  /**
   * Generate deterministic hash for query identification
   */
  private generateQueryHash(model: string, operation: string, args?: any): string {
    const queryData = { model, operation, args: args || {} };
    return crypto.createHash('sha256').update(JSON.stringify(queryData)).digest('hex');
  }

  /**
   * Get TTL for specific query based on operation
   */
  private getTTL(model: string, operation: string, customTtl?: number): number {
    if (customTtl) {
      return customTtl;
    }
    
    const queryKey = `${model}.${operation}`;
    return this.CACHE_TTL_MAP[queryKey] || this.DEFAULT_TTL;
  }

  /**
   * Execute a cached database query
   */
  async cachedQuery<T>(
    model: string,
    operation: string,
    queryFn: () => Promise<T>,
    args?: any,
    options: QueryCacheOptions = {}
  ): Promise<T> {
    const startTime = Date.now();
    const {
      ttl: customTtl,
      tags = [],
      skipCache = false,
      refreshCache = false,
      key: customKey,
    } = options;

    // Skip cache if requested or in development mode with skip flag
    if (skipCache) {
      const result = await queryFn();
      await this.recordQueryStats(model, operation, Date.now() - startTime, false);
      return result;
    }

    const cacheKey = this.generateCacheKey(model, operation, args, customKey);
    const queryHash = this.generateQueryHash(model, operation, args);
    const ttl = this.getTTL(model, operation, customTtl);

    try {
      // Try to get from cache first (unless refresh is requested)
      if (!refreshCache) {
        const cached = await redisPool.getJSON<CachedQuery>(cacheKey);
        
        if (cached && cached.data !== null) {
          await this.recordQueryStats(model, operation, Date.now() - startTime, true);
          console.log(`🎯 Cache hit: ${model}.${operation} (${Date.now() - startTime}ms)`);
          return cached.data;
        }
      }

      // Cache miss or refresh requested - execute query
      console.log(`💾 Cache miss: ${model}.${operation} - executing query`);
      const result = await queryFn();
      const executionTime = Date.now() - startTime;

      // Store result in cache
      const cachedQuery: CachedQuery = {
        data: result,
        timestamp: new Date(),
        ttl,
        tags: [...tags, model.toLowerCase(), `${model.toLowerCase()}.${operation}`],
        queryHash,
      };

      const cacheStored = await redisPool.setJSON(cacheKey, cachedQuery, ttl);
      
      if (cacheStored) {
        // Index by tags for invalidation
        await this.indexByTags(cacheKey, cachedQuery.tags, ttl);
        console.log(`✅ Cached: ${model}.${operation} (TTL: ${ttl}s, Size: ${JSON.stringify(result).length} bytes)`);
      }

      await this.recordQueryStats(model, operation, executionTime, false);
      
      // Log slow queries
      if (executionTime > this.SLOW_QUERY_THRESHOLD) {
        console.warn(`🐌 Slow query detected: ${model}.${operation} (${executionTime}ms)`);
        await this.recordSlowQuery(model, operation, executionTime, args);
      }

      return result;
    } catch (error) {
      console.error(`❌ Query cache error for ${model}.${operation}:`, error);
      await this.recordQueryStats(model, operation, Date.now() - startTime, false);
      throw error;
    }
  }

  /**
   * Index cache keys by tags for invalidation
   */
  private async indexByTags(cacheKey: string, tags: string[], ttl: number): Promise<void> {
    try {
      const pipeline = await redisPool.multi();
      
      for (const tag of tags) {
        const tagKey = `${this.TAG_INDEX_PREFIX}${tag}`;
        pipeline.sadd(tagKey, cacheKey);
        pipeline.expire(tagKey, ttl + 60); // Tag index lives slightly longer
      }
      
      await pipeline.exec();
    } catch (error) {
      console.error('❌ Error indexing cache by tags:', error);
    }
  }

  /**
   * Invalidate cache entries by tags
   */
  async invalidateByTags(tags: string[]): Promise<number> {
    try {
      let totalInvalidated = 0;
      
      for (const tag of tags) {
        const tagKey = `${this.TAG_INDEX_PREFIX}${tag}`;
        const cacheKeys = await redisPool.smembers(tagKey);
        
        if (cacheKeys.length > 0) {
          const deleted = await redisPool.del(cacheKeys);
          totalInvalidated += deleted;
          
          // Clean up tag index
          await redisPool.del(tagKey);
          
          console.log(`🗑️ Invalidated ${deleted} cache entries for tag: ${tag}`);
        }
      }
      
      return totalInvalidated;
    } catch (error) {
      console.error('❌ Error invalidating cache by tags:', error);
      return 0;
    }
  }

  /**
   * Invalidate specific cache key
   */
  async invalidateKey(key: string): Promise<boolean> {
    try {
      const fullKey = key.startsWith(this.QUERY_CACHE_PREFIX) ? key : `${this.QUERY_CACHE_PREFIX}${key}`;
      const deleted = await redisPool.del(fullKey);
      return deleted > 0;
    } catch (error) {
      console.error(`❌ Error invalidating cache key ${key}:`, error);
      return false;
    }
  }

  /**
   * Invalidate cache for a specific model
   */
  async invalidateModel(model: string): Promise<number> {
    return this.invalidateByTags([model.toLowerCase()]);
  }

  /**
   * Invalidate cache for a specific operation
   */
  async invalidateOperation(model: string, operation: string): Promise<number> {
    return this.invalidateByTags([`${model.toLowerCase()}.${operation}`]);
  }

  /**
   * Record query statistics
   */
  private async recordQueryStats(model: string, operation: string, executionTime: number, cacheHit: boolean): Promise<void> {
    try {
      const statsKey = `${this.QUERY_STATS_PREFIX}${model}.${operation}`;
      const pipeline = await redisPool.multi();
      
      // Increment counters
      pipeline.hincrby(statsKey, 'total_queries', 1);
      pipeline.hincrby(statsKey, cacheHit ? 'cache_hits' : 'cache_misses', 1);
      
      // Update average execution time
      const currentStats = await redisPool.hmget(statsKey, 'total_time', 'total_queries');
      const totalTime = parseInt(currentStats[0] || '0') + executionTime;
      const totalQueries = parseInt(currentStats[1] || '0') + 1;
      
      pipeline.hset(statsKey, 'total_time', totalTime.toString());
      pipeline.hset(statsKey, 'avg_time', Math.round(totalTime / totalQueries).toString());
      pipeline.hset(statsKey, 'last_execution', new Date().toISOString());
      
      // Set expiration for stats (1 day)
      pipeline.expire(statsKey, 24 * 60 * 60);
      
      await pipeline.exec();
    } catch (error) {
      console.error('❌ Error recording query stats:', error);
    }
  }

  /**
   * Record slow query for monitoring
   */
  private async recordSlowQuery(model: string, operation: string, executionTime: number, args?: any): Promise<void> {
    try {
      const slowQueryKey = `slow_queries:${Date.now()}`;
      const slowQueryData = {
        model,
        operation,
        executionTime,
        args: args ? JSON.stringify(args) : null,
        timestamp: new Date().toISOString(),
      };
      
      await redisPool.setJSON(slowQueryKey, slowQueryData, 24 * 60 * 60); // Keep for 1 day
      
      // Add to slow queries list (keep latest 100)
      await redisPool.lpush('slow_queries_list', slowQueryKey);
      await redisPool.ltrim('slow_queries_list', 0, 99);
    } catch (error) {
      console.error('❌ Error recording slow query:', error);
    }
  }

  /**
   * Get query statistics
   */
  async getQueryStats(model?: string, operation?: string): Promise<any> {
    try {
      let pattern: string;
      
      if (model && operation) {
        pattern = `${this.QUERY_STATS_PREFIX}${model}.${operation}`;
        const stats = await redisPool.hgetall(pattern);
        return Object.keys(stats).length > 0 ? stats : null;
      } else if (model) {
        pattern = `${this.QUERY_STATS_PREFIX}${model}.*`;
      } else {
        pattern = `${this.QUERY_STATS_PREFIX}*`;
      }
      
      const keys = await redisPool.keys(pattern);
      const allStats: Record<string, any> = {};
      
      for (const key of keys) {
        const stats = await redisPool.hgetall(key);
        const queryName = key.replace(this.QUERY_STATS_PREFIX, '');
        allStats[queryName] = stats;
      }
      
      return allStats;
    } catch (error) {
      console.error('❌ Error getting query stats:', error);
      return {};
    }
  }

  /**
   * Get slow queries
   */
  async getSlowQueries(limit: number = 50): Promise<any[]> {
    try {
      const slowQueryKeys = await redisPool.lrange('slow_queries_list', 0, limit - 1);
      const slowQueries = [];
      
      for (const key of slowQueryKeys) {
        const queryData = await redisPool.getJSON(key);
        if (queryData) {
          slowQueries.push(queryData);
        }
      }
      
      return slowQueries.sort((a, b) => b.executionTime - a.executionTime);
    } catch (error) {
      console.error('❌ Error getting slow queries:', error);
      return [];
    }
  }

  /**
   * Clear all query cache
   */
  async clearAllCache(): Promise<number> {
    try {
      const keys = await redisPool.keys(`${this.QUERY_CACHE_PREFIX}*`);
      if (keys.length === 0) return 0;
      
      const deleted = await redisPool.del(keys);
      console.log(`🗑️ Cleared ${deleted} cache entries`);
      return deleted;
    } catch (error) {
      console.error('❌ Error clearing cache:', error);
      return 0;
    }
  }

  /**
   * Get cache hit ratio
   */
  async getCacheHitRatio(): Promise<{ overall: number; byQuery: Record<string, number> }> {
    try {
      const statsKeys = await redisPool.keys(`${this.QUERY_STATS_PREFIX}*`);
      let totalHits = 0;
      let totalMisses = 0;
      const byQuery: Record<string, number> = {};
      
      for (const key of statsKeys) {
        const stats = await redisPool.hmget(key, 'cache_hits', 'cache_misses');
        const hits = parseInt(stats[0] || '0');
        const misses = parseInt(stats[1] || '0');
        
        totalHits += hits;
        totalMisses += misses;
        
        const queryName = key.replace(this.QUERY_STATS_PREFIX, '');
        const total = hits + misses;
        byQuery[queryName] = total > 0 ? Math.round((hits / total) * 100) / 100 : 0;
      }
      
      const totalRequests = totalHits + totalMisses;
      const overall = totalRequests > 0 ? Math.round((totalHits / totalRequests) * 100) / 100 : 0;
      
      return { overall, byQuery };
    } catch (error) {
      console.error('❌ Error getting cache hit ratio:', error);
      return { overall: 0, byQuery: {} };
    }
  }

  /**
   * Warm up cache for critical queries
   */
  async warmupCache(warmupQueries: Array<{
    model: string;
    operation: string;
    queryFn: () => Promise<any>;
    args?: any;
    tags?: string[];
  }>): Promise<void> {
    console.log(`🔥 Starting cache warmup for ${warmupQueries.length} queries...`);
    
    const promises = warmupQueries.map(async ({ model, operation, queryFn, args, tags }) => {
      try {
        await this.cachedQuery(model, operation, queryFn, args, { 
          refreshCache: true,
          tags,
        });
        console.log(`✅ Warmed up: ${model}.${operation}`);
      } catch (error) {
        console.error(`❌ Failed to warm up ${model}.${operation}:`, error);
      }
    });
    
    await Promise.allSettled(promises);
    console.log('🔥 Cache warmup completed');
  }

  /**
   * Get cache size information
   */
  async getCacheInfo(): Promise<{
    totalKeys: number;
    totalMemory: string;
    hitRatio: number;
    topQueries: Array<{ query: string; hits: number; avgTime: number }>;
  }> {
    try {
      const keys = await redisPool.keys(`${this.QUERY_CACHE_PREFIX}*`);
      const info = await redisPool.info('memory');
      const memoryMatch = info.match(/used_memory_human:(.+)/);
      const totalMemory = memoryMatch ? memoryMatch[1].trim() : 'Unknown';
      
      const { overall: hitRatio } = await this.getCacheHitRatio();
      
      // Get top queries by hits
      const statsKeys = await redisPool.keys(`${this.QUERY_STATS_PREFIX}*`);
      const topQueries = [];
      
      for (const key of statsKeys.slice(0, 10)) { // Top 10
        const stats = await redisPool.hmget(key, 'cache_hits', 'avg_time');
        const hits = parseInt(stats[0] || '0');
        const avgTime = parseInt(stats[1] || '0');
        
        topQueries.push({
          query: key.replace(this.QUERY_STATS_PREFIX, ''),
          hits,
          avgTime,
        });
      }
      
      topQueries.sort((a, b) => b.hits - a.hits);
      
      return {
        totalKeys: keys.length,
        totalMemory,
        hitRatio,
        topQueries,
      };
    } catch (error) {
      console.error('❌ Error getting cache info:', error);
      return {
        totalKeys: 0,
        totalMemory: 'Unknown',
        hitRatio: 0,
        topQueries: [],
      };
    }
  }
}

// Export singleton instance
export const queryCache = new QueryCacheService();