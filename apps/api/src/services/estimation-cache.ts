import Redis from 'ioredis';
import { FloorCode, FloorCodeCalculation } from '@prisma/client';

/**
 * Redis caching service for estimation system
 * Optimizes performance for frequently accessed floor codes and calculations
 */

interface CacheConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
}

interface CachedFloorCode extends FloorCode {
  calculations?: FloorCodeCalculation[];
  _cached: boolean;
  _cachedAt: Date;
}

export class EstimationCacheService {
  private redis: Redis;
  private readonly keyPrefix: string;
  private readonly ttl: {
    floorCode: number;
    calculation: number;
    template: number;
    project: number;
  };

  constructor(config?: Partial<CacheConfig>) {
    const {
      host = process.env.REDIS_HOST || 'localhost',
      port = parseInt(process.env.REDIS_PORT || '6379'),
      password = process.env.REDIS_PASSWORD,
      db = parseInt(process.env.REDIS_DB || '0'),
      keyPrefix = 'estimation:'
    } = config || {};

    this.redis = new Redis({
      host,
      port,
      password,
      db,
      retryStrategy: (times) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      }
    });

    this.keyPrefix = keyPrefix;

    // TTL in seconds
    this.ttl = {
      floorCode: 300, // 5 minutes
      calculation: 600, // 10 minutes
      template: 3600, // 1 hour
      project: 1800 // 30 minutes
    };

    // Handle Redis errors
    this.redis.on('error', (err) => {
      console.error('Redis Client Error:', err);
    });

    this.redis.on('connect', () => {
      console.log('Redis Client Connected');
    });
  }

  /**
   * Generate cache key
   */
  private key(type: string, id: string): string {
    return `${this.keyPrefix}${type}:${id}`;
  }

  /**
   * Cache floor code
   */
  async cacheFloorCode(floorCode: FloorCode & { calculations?: FloorCodeCalculation[] }): Promise<void> {
    try {
      const key = this.key('floor-code', floorCode.id);
      const cached: CachedFloorCode = {
        ...floorCode,
        _cached: true,
        _cachedAt: new Date()
      };
      
      await this.redis.setex(
        key,
        this.ttl.floorCode,
        JSON.stringify(cached)
      );
    } catch (error) {
      console.error('Error caching floor code:', error);
    }
  }

  /**
   * Get cached floor code
   */
  async getCachedFloorCode(id: string): Promise<CachedFloorCode | null> {
    try {
      const key = this.key('floor-code', id);
      const cached = await this.redis.get(key);
      
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (error) {
      console.error('Error retrieving cached floor code:', error);
    }
    
    return null;
  }

  /**
   * Cache calculation result
   */
  async cacheCalculation(floorCodeId: string, calculation: any): Promise<void> {
    try {
      const key = this.key('calculation', floorCodeId);
      const cached = {
        ...calculation,
        _cached: true,
        _cachedAt: new Date()
      };
      
      await this.redis.setex(
        key,
        this.ttl.calculation,
        JSON.stringify(cached)
      );
    } catch (error) {
      console.error('Error caching calculation:', error);
    }
  }

  /**
   * Get cached calculation
   */
  async getCachedCalculation(floorCodeId: string): Promise<any | null> {
    try {
      const key = this.key('calculation', floorCodeId);
      const cached = await this.redis.get(key);
      
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (error) {
      console.error('Error retrieving cached calculation:', error);
    }
    
    return null;
  }

  /**
   * Cache multiple floor codes (batch operation)
   */
  async batchCacheFloorCodes(floorCodes: FloorCode[]): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();
      
      for (const floorCode of floorCodes) {
        const key = this.key('floor-code', floorCode.id);
        const cached: CachedFloorCode = {
          ...floorCode,
          _cached: true,
          _cachedAt: new Date()
        };
        
        pipeline.setex(
          key,
          this.ttl.floorCode,
          JSON.stringify(cached)
        );
      }
      
      await pipeline.exec();
    } catch (error) {
      console.error('Error batch caching floor codes:', error);
    }
  }

  /**
   * Get multiple cached floor codes
   */
  async batchGetFloorCodes(ids: string[]): Promise<Map<string, CachedFloorCode>> {
    const result = new Map<string, CachedFloorCode>();
    
    try {
      const pipeline = this.redis.pipeline();
      
      for (const id of ids) {
        const key = this.key('floor-code', id);
        pipeline.get(key);
      }
      
      const results = await pipeline.exec();
      
      if (results) {
        results.forEach((res, index) => {
          if (res && res[1]) {
            const floorCode = JSON.parse(res[1] as string);
            result.set(ids[index], floorCode);
          }
        });
      }
    } catch (error) {
      console.error('Error batch retrieving floor codes:', error);
    }
    
    return result;
  }

  /**
   * Invalidate floor code cache
   */
  async invalidateFloorCode(id: string): Promise<void> {
    try {
      const key = this.key('floor-code', id);
      await this.redis.del(key);
      
      // Also invalidate related calculation
      const calcKey = this.key('calculation', id);
      await this.redis.del(calcKey);
    } catch (error) {
      console.error('Error invalidating floor code cache:', error);
    }
  }

  /**
   * Invalidate all caches for a project
   */
  async invalidateProject(projectId: string): Promise<void> {
    try {
      // Use pattern matching to delete all related keys
      const pattern = `${this.keyPrefix}*:${projectId}:*`;
      const keys = await this.redis.keys(pattern);
      
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } catch (error) {
      console.error('Error invalidating project cache:', error);
    }
  }

  /**
   * Cache template data
   */
  async cacheTemplate(templateId: string, template: any): Promise<void> {
    try {
      const key = this.key('template', templateId);
      await this.redis.setex(
        key,
        this.ttl.template,
        JSON.stringify(template)
      );
    } catch (error) {
      console.error('Error caching template:', error);
    }
  }

  /**
   * Get cached template
   */
  async getCachedTemplate(templateId: string): Promise<any | null> {
    try {
      const key = this.key('template', templateId);
      const cached = await this.redis.get(key);
      
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (error) {
      console.error('Error retrieving cached template:', error);
    }
    
    return null;
  }

  /**
   * Store real-time calculation session
   */
  async storeCalculationSession(sessionId: string, data: any, ttl: number = 3600): Promise<void> {
    try {
      const key = this.key('session', sessionId);
      await this.redis.setex(
        key,
        ttl,
        JSON.stringify(data)
      );
    } catch (error) {
      console.error('Error storing calculation session:', error);
    }
  }

  /**
   * Get calculation session
   */
  async getCalculationSession(sessionId: string): Promise<any | null> {
    try {
      const key = this.key('session', sessionId);
      const session = await this.redis.get(key);
      
      if (session) {
        return JSON.parse(session);
      }
    } catch (error) {
      console.error('Error retrieving calculation session:', error);
    }
    
    return null;
  }

  /**
   * Update calculation session (for real-time updates)
   */
  async updateCalculationSession(sessionId: string, updates: any): Promise<void> {
    try {
      const session = await this.getCalculationSession(sessionId);
      
      if (session) {
        const updated = { ...session, ...updates, updatedAt: new Date() };
        await this.storeCalculationSession(sessionId, updated);
      }
    } catch (error) {
      console.error('Error updating calculation session:', error);
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<{
    connected: boolean;
    memoryUsage: string;
    totalKeys: number;
    hitRate?: number;
  }> {
    try {
      const info = await this.redis.info('memory');
      const dbSize = await this.redis.dbsize();
      
      const memoryMatch = info.match(/used_memory_human:(.+)/);
      const memoryUsage = memoryMatch ? memoryMatch[1].trim() : 'unknown';
      
      return {
        connected: this.redis.status === 'ready',
        memoryUsage,
        totalKeys: dbSize
      };
    } catch (error) {
      console.error('Error getting cache stats:', error);
      return {
        connected: false,
        memoryUsage: 'unknown',
        totalKeys: 0
      };
    }
  }

  /**
   * Clear all estimation caches
   */
  async clearAll(): Promise<void> {
    try {
      const pattern = `${this.keyPrefix}*`;
      const keys = await this.redis.keys(pattern);
      
      if (keys.length > 0) {
        await this.redis.del(...keys);
        console.log(`Cleared ${keys.length} estimation cache entries`);
      }
    } catch (error) {
      console.error('Error clearing estimation caches:', error);
    }
  }

  /**
   * Close Redis connection
   */
  async disconnect(): Promise<void> {
    await this.redis.quit();
  }
}

// Singleton instance
let cacheInstance: EstimationCacheService | null = null;

export function getEstimationCache(): EstimationCacheService {
  if (!cacheInstance) {
    cacheInstance = new EstimationCacheService();
  }
  return cacheInstance;
}

export default EstimationCacheService;