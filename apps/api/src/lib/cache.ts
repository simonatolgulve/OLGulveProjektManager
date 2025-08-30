/**
 * High-performance caching layer with Redis
 */

import Redis from 'ioredis';

// Cache configuration
const CACHE_CONFIG = {
  // TTL in seconds for different cache types
  TTL: {
    SHORT: 60, // 1 minute for frequently changing data
    MEDIUM: 300, // 5 minutes for moderately stable data
    LONG: 3600, // 1 hour for stable data
    VERY_LONG: 86400, // 24 hours for rarely changing data
  },
  
  // Cache key prefixes
  PREFIX: {
    API: 'api:',
    USER: 'user:',
    PROJECT: 'project:',
    DOCUMENT: 'doc:',
    QUOTE: 'quote:',
    ROOM: 'room:',
    ESTIMATE: 'estimate:',
    ANALYTICS: 'analytics:',
    SESSION: 'session:',
  },
  
  // Batch size for multi operations
  BATCH_SIZE: 100,
  
  // Compression threshold (bytes)
  COMPRESSION_THRESHOLD: 1024,
};

export class CacheManager {
  private redis: Redis | null = null;
  private compressionEnabled = true;
  private stats = {
    hits: 0,
    misses: 0,
    errors: 0,
    compressions: 0,
  };

  constructor() {
    this.connect();
  }

  private connect() {
    try {
      this.redis = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
        db: parseInt(process.env.REDIS_DB || '0'),
        retryStrategy: (times) => {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
        enableOfflineQueue: true,
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });

      this.redis.on('connect', () => {
        console.log('[Cache] Redis connected');
      });

      this.redis.on('error', (err) => {
        console.error('[Cache] Redis error:', err);
        this.stats.errors++;
      });

      // Connect asynchronously
      this.redis.connect().catch((err) => {
        console.error('[Cache] Failed to connect to Redis:', err);
        this.redis = null;
      });
    } catch (err) {
      console.error('[Cache] Failed to initialize Redis:', err);
      this.redis = null;
    }
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    if (!this.redis) return null;

    try {
      const value = await this.redis.get(key);
      if (!value) {
        this.stats.misses++;
        return null;
      }

      this.stats.hits++;
      return this.deserialize<T>(value);
    } catch (err) {
      console.error(`[Cache] Error getting key ${key}:`, err);
      this.stats.errors++;
      return null;
    }
  }

  /**
   * Set value in cache with TTL
   */
  async set<T>(
    key: string,
    value: T,
    ttl: number = CACHE_CONFIG.TTL.MEDIUM
  ): Promise<boolean> {
    if (!this.redis) return false;

    try {
      const serialized = this.serialize(value);
      await this.redis.setex(key, ttl, serialized);
      return true;
    } catch (err) {
      console.error(`[Cache] Error setting key ${key}:`, err);
      this.stats.errors++;
      return false;
    }
  }

  /**
   * Delete key from cache
   */
  async delete(key: string | string[]): Promise<boolean> {
    if (!this.redis) return false;

    try {
      const keys = Array.isArray(key) ? key : [key];
      if (keys.length === 0) return true;
      
      await this.redis.del(...keys);
      return true;
    } catch (err) {
      console.error(`[Cache] Error deleting keys:`, err);
      this.stats.errors++;
      return false;
    }
  }

  /**
   * Clear cache by pattern
   */
  async clearPattern(pattern: string): Promise<boolean> {
    if (!this.redis) return false;

    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length > 0) {
        await this.delete(keys);
      }
      return true;
    } catch (err) {
      console.error(`[Cache] Error clearing pattern ${pattern}:`, err);
      this.stats.errors++;
      return false;
    }
  }

  /**
   * Get multiple values
   */
  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    if (!this.redis || keys.length === 0) {
      return keys.map(() => null);
    }

    try {
      const values = await this.redis.mget(...keys);
      return values.map((value) => {
        if (!value) {
          this.stats.misses++;
          return null;
        }
        this.stats.hits++;
        return this.deserialize<T>(value);
      });
    } catch (err) {
      console.error('[Cache] Error in mget:', err);
      this.stats.errors++;
      return keys.map(() => null);
    }
  }

  /**
   * Set multiple values
   */
  async mset<T>(
    items: Array<{ key: string; value: T; ttl?: number }>,
    defaultTtl: number = CACHE_CONFIG.TTL.MEDIUM
  ): Promise<boolean> {
    if (!this.redis || items.length === 0) return false;

    try {
      const pipeline = this.redis.pipeline();
      
      for (const item of items) {
        const serialized = this.serialize(item.value);
        pipeline.setex(item.key, item.ttl || defaultTtl, serialized);
      }
      
      await pipeline.exec();
      return true;
    } catch (err) {
      console.error('[Cache] Error in mset:', err);
      this.stats.errors++;
      return false;
    }
  }

  /**
   * Cache decorator for async functions
   */
  async cacheable<T>(
    key: string,
    fn: () => Promise<T>,
    ttl: number = CACHE_CONFIG.TTL.MEDIUM
  ): Promise<T> {
    // Try to get from cache first
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    // Execute function and cache result
    const result = await fn();
    await this.set(key, result, ttl);
    return result;
  }

  /**
   * Invalidate related caches
   */
  async invalidateRelated(entity: string, id: string | number) {
    const patterns = [
      `${CACHE_CONFIG.PREFIX.API}${entity}:${id}:*`,
      `${CACHE_CONFIG.PREFIX.API}*:${entity}:${id}:*`,
      `${CACHE_CONFIG.PREFIX.API}list:${entity}:*`,
    ];

    for (const pattern of patterns) {
      await this.clearPattern(pattern);
    }
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const total = this.stats.hits + this.stats.misses;
    const hitRate = total > 0 ? (this.stats.hits / total) * 100 : 0;
    
    return {
      ...this.stats,
      hitRate: hitRate.toFixed(2) + '%',
      total,
    };
  }

  /**
   * Serialize value for storage
   */
  private serialize<T>(value: T): string {
    const json = JSON.stringify(value);
    
    // Compress if over threshold
    if (this.compressionEnabled && json.length > CACHE_CONFIG.COMPRESSION_THRESHOLD) {
      // In production, you might want to use zlib compression
      this.stats.compressions++;
      return 'c:' + json; // Mark as compressed
    }
    
    return json;
  }

  /**
   * Deserialize value from storage
   */
  private deserialize<T>(value: string): T {
    // Check if compressed
    if (value.startsWith('c:')) {
      // In production, decompress here
      value = value.substring(2);
    }
    
    return JSON.parse(value);
  }

  /**
   * Close Redis connection
   */
  async close() {
    if (this.redis) {
      await this.redis.quit();
      this.redis = null;
    }
  }
}

// Singleton instance
let cacheManager: CacheManager | null = null;

export function getCacheManager(): CacheManager {
  if (!cacheManager) {
    cacheManager = new CacheManager();
  }
  return cacheManager;
}

// Cache key builders
export const CacheKeys = {
  user: (id: string) => `${CACHE_CONFIG.PREFIX.USER}${id}`,
  userByEmail: (email: string) => `${CACHE_CONFIG.PREFIX.USER}email:${email}`,
  project: (id: string) => `${CACHE_CONFIG.PREFIX.PROJECT}${id}`,
  projectList: (userId: string, page = 1, limit = 10) =>
    `${CACHE_CONFIG.PREFIX.PROJECT}list:${userId}:${page}:${limit}`,
  document: (id: string) => `${CACHE_CONFIG.PREFIX.DOCUMENT}${id}`,
  documentsByProject: (projectId: string) =>
    `${CACHE_CONFIG.PREFIX.DOCUMENT}project:${projectId}`,
  quote: (id: string) => `${CACHE_CONFIG.PREFIX.QUOTE}${id}`,
  quotesByProject: (projectId: string) =>
    `${CACHE_CONFIG.PREFIX.QUOTE}project:${projectId}`,
  room: (id: string) => `${CACHE_CONFIG.PREFIX.ROOM}${id}`,
  roomsByProject: (projectId: string) =>
    `${CACHE_CONFIG.PREFIX.ROOM}project:${projectId}`,
  estimate: (id: string) => `${CACHE_CONFIG.PREFIX.ESTIMATE}${id}`,
  analytics: (type: string, period: string) =>
    `${CACHE_CONFIG.PREFIX.ANALYTICS}${type}:${period}`,
  session: (token: string) => `${CACHE_CONFIG.PREFIX.SESSION}${token}`,
};

// Export cache configuration
export { CACHE_CONFIG };

// Cache middleware for Express
export function cacheMiddleware(
  keyBuilder: (req: any) => string,
  ttl: number = CACHE_CONFIG.TTL.MEDIUM
) {
  return async (req: any, res: any, next: any) => {
    const cache = getCacheManager();
    const key = keyBuilder(req);
    
    // Try to get from cache
    const cached = await cache.get(key);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }
    
    // Store original send function
    const originalSend = res.json.bind(res);
    
    // Override json method to cache response
    res.json = function (data: any) {
      res.setHeader('X-Cache', 'MISS');
      // Cache successful responses only
      if (res.statusCode >= 200 && res.statusCode < 300) {
        cache.set(key, data, ttl).catch((err) => {
          console.error('[Cache] Failed to cache response:', err);
        });
      }
      return originalSend(data);
    };
    
    next();
  };
}