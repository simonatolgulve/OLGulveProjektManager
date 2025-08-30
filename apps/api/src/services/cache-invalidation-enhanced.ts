/**
 * Enhanced Cache Invalidation Service
 * Provides sophisticated cache invalidation strategies including:
 * - Dependency tracking between cache keys
 * - Cascade invalidation for dependent keys
 * - Pub/sub for multi-instance invalidation
 * - Tag-based invalidation
 * - Cache versioning support
 */

import Redis from 'ioredis';
import { getCacheManager, CACHE_CONFIG } from '../lib/cache';

interface CacheDependency {
  key: string;
  dependents: Set<string>;
  tags: Set<string>;
  version: number;
}

interface InvalidationEvent {
  type: 'key' | 'tag' | 'pattern' | 'cascade';
  target: string;
  timestamp: number;
  source?: string;
}

export class CacheInvalidationService {
  private redis: Redis;
  private pubClient: Redis;
  private subClient: Redis;
  private dependencies: Map<string, CacheDependency> = new Map();
  private tagIndex: Map<string, Set<string>> = new Map();
  private versionMap: Map<string, number> = new Map();
  private invalidationChannel = 'cache:invalidation';
  private dependencyPrefix = 'cache:dep:';
  private tagPrefix = 'cache:tag:';
  private versionPrefix = 'cache:ver:';
  private listeners: Map<string, Set<(event: InvalidationEvent) => void>> = new Map();

  constructor() {
    this.initializeRedisClients();
    this.setupPubSub();
    this.loadPersistedMetadata();
  }

  private initializeRedisClients() {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6380'),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0'),
    };

    this.redis = new Redis(redisConfig);
    this.pubClient = new Redis(redisConfig);
    this.subClient = new Redis(redisConfig);
  }

  private setupPubSub() {
    // Subscribe to invalidation events
    this.subClient.subscribe(this.invalidationChannel);

    this.subClient.on('message', async (channel, message) => {
      if (channel === this.invalidationChannel) {
        try {
          const event = JSON.parse(message) as InvalidationEvent;
          await this.handleInvalidationEvent(event);
        } catch (err) {
          console.error('[CacheInvalidation] Error handling pub/sub message:', err);
        }
      }
    });
  }

  private async loadPersistedMetadata() {
    try {
      // Load dependencies
      const depKeys = await this.redis.keys(`${this.dependencyPrefix}*`);
      for (const depKey of depKeys) {
        const data = await this.redis.get(depKey);
        if (data) {
          const key = depKey.replace(this.dependencyPrefix, '');
          const parsed = JSON.parse(data);
          this.dependencies.set(key, {
            key,
            dependents: new Set(parsed.dependents),
            tags: new Set(parsed.tags),
            version: parsed.version,
          });
        }
      }

      // Load tag index
      const tagKeys = await this.redis.keys(`${this.tagPrefix}*`);
      for (const tagKey of tagKeys) {
        const members = await this.redis.smembers(tagKey);
        const tag = tagKey.replace(this.tagPrefix, '');
        this.tagIndex.set(tag, new Set(members));
      }

      // Load versions
      const versionKeys = await this.redis.keys(`${this.versionPrefix}*`);
      for (const versionKey of versionKeys) {
        const version = await this.redis.get(versionKey);
        if (version) {
          const key = versionKey.replace(this.versionPrefix, '');
          this.versionMap.set(key, parseInt(version));
        }
      }

      console.log('[CacheInvalidation] Loaded metadata - Dependencies:', 
        this.dependencies.size, 'Tags:', this.tagIndex.size, 'Versions:', this.versionMap.size);
    } catch (err) {
      console.error('[CacheInvalidation] Error loading persisted metadata:', err);
    }
  }

  /**
   * Register a cache key with dependencies and tags
   */
  async registerKey(key: string, options: {
    dependsOn?: string[];
    tags?: string[];
    version?: number;
  } = {}) {
    const dependency: CacheDependency = {
      key,
      dependents: new Set(),
      tags: new Set(options.tags || []),
      version: options.version || 1,
    };

    // Register dependencies
    if (options.dependsOn) {
      for (const parentKey of options.dependsOn) {
        let parentDep = this.dependencies.get(parentKey);
        if (!parentDep) {
          parentDep = {
            key: parentKey,
            dependents: new Set(),
            tags: new Set(),
            version: 1,
          };
          this.dependencies.set(parentKey, parentDep);
        }
        parentDep.dependents.add(key);
      }
    }

    // Update tag index
    for (const tag of dependency.tags) {
      if (!this.tagIndex.has(tag)) {
        this.tagIndex.set(tag, new Set());
      }
      this.tagIndex.get(tag)!.add(key);
    }

    // Store dependency
    this.dependencies.set(key, dependency);
    this.versionMap.set(key, dependency.version);

    // Persist to Redis
    await this.persistDependency(key, dependency);
    await this.persistTags(dependency.tags, key);
    await this.persistVersion(key, dependency.version);
  }

  /**
   * Invalidate a specific cache key with cascade
   */
  async invalidateKey(key: string, options: {
    cascade?: boolean;
    broadcast?: boolean;
  } = { cascade: true, broadcast: true }) {
    const cache = getCacheManager();
    const invalidatedKeys = new Set<string>();

    // Invalidate the key itself
    await cache.delete(key);
    invalidatedKeys.add(key);

    // Cascade invalidation to dependents
    if (options.cascade) {
      const dependency = this.dependencies.get(key);
      if (dependency && dependency.dependents.size > 0) {
        for (const dependentKey of dependency.dependents) {
          await this.invalidateKey(dependentKey, { 
            cascade: true, 
            broadcast: false 
          });
          invalidatedKeys.add(dependentKey);
        }
      }
    }

    // Broadcast invalidation event
    if (options.broadcast) {
      const event: InvalidationEvent = {
        type: 'cascade',
        target: key,
        timestamp: Date.now(),
      };
      await this.broadcastInvalidation(event);
    }

    // Update version
    await this.incrementVersion(key);

    console.log(`[CacheInvalidation] Invalidated ${invalidatedKeys.size} keys for: ${key}`);
    return Array.from(invalidatedKeys);
  }

  /**
   * Invalidate all keys with a specific tag
   */
  async invalidateTag(tag: string, options: {
    broadcast?: boolean;
  } = { broadcast: true }) {
    const keys = this.tagIndex.get(tag);
    if (!keys || keys.size === 0) {
      return [];
    }

    const cache = getCacheManager();
    const keyArray = Array.from(keys);
    await cache.delete(keyArray);

    // Broadcast invalidation event
    if (options.broadcast) {
      const event: InvalidationEvent = {
        type: 'tag',
        target: tag,
        timestamp: Date.now(),
      };
      await this.broadcastInvalidation(event);
    }

    // Update versions for all affected keys
    for (const key of keyArray) {
      await this.incrementVersion(key);
    }

    console.log(`[CacheInvalidation] Invalidated ${keyArray.length} keys for tag: ${tag}`);
    return keyArray;
  }

  /**
   * Invalidate keys matching a pattern
   */
  async invalidatePattern(pattern: string, options: {
    broadcast?: boolean;
  } = { broadcast: true }) {
    const cache = getCacheManager();
    const result = await cache.clearPattern(pattern);

    // Broadcast invalidation event
    if (options.broadcast && result) {
      const event: InvalidationEvent = {
        type: 'pattern',
        target: pattern,
        timestamp: Date.now(),
      };
      await this.broadcastInvalidation(event);
    }

    console.log(`[CacheInvalidation] Invalidated pattern: ${pattern}`);
    return result;
  }

  /**
   * Get version for a cache key
   */
  async getVersion(key: string): Promise<number> {
    let version = this.versionMap.get(key);
    if (!version) {
      const storedVersion = await this.redis.get(`${this.versionPrefix}${key}`);
      version = storedVersion ? parseInt(storedVersion) : 1;
      this.versionMap.set(key, version);
    }
    return version;
  }

  /**
   * Increment version for a cache key
   */
  private async incrementVersion(key: string) {
    const currentVersion = await this.getVersion(key);
    const newVersion = currentVersion + 1;
    this.versionMap.set(key, newVersion);
    await this.persistVersion(key, newVersion);
  }

  /**
   * Build a versioned cache key
   */
  async getVersionedKey(key: string): Promise<string> {
    const version = await this.getVersion(key);
    return `${key}:v${version}`;
  }

  /**
   * Broadcast invalidation event to all instances
   */
  private async broadcastInvalidation(event: InvalidationEvent) {
    try {
      await this.pubClient.publish(this.invalidationChannel, JSON.stringify(event));
    } catch (err) {
      console.error('[CacheInvalidation] Error broadcasting invalidation:', err);
    }
  }

  /**
   * Handle incoming invalidation events from other instances
   */
  private async handleInvalidationEvent(event: InvalidationEvent) {
    const cache = getCacheManager();

    switch (event.type) {
      case 'key':
        await cache.delete(event.target);
        break;
      case 'tag':
        const keys = this.tagIndex.get(event.target);
        if (keys) {
          await cache.delete(Array.from(keys));
        }
        break;
      case 'pattern':
        await cache.clearPattern(event.target);
        break;
      case 'cascade':
        await this.invalidateKey(event.target, { 
          cascade: true, 
          broadcast: false 
        });
        break;
    }

    // Notify local listeners
    const listeners = this.listeners.get(event.type);
    if (listeners) {
      for (const listener of listeners) {
        listener(event);
      }
    }
  }

  /**
   * Subscribe to invalidation events
   */
  onInvalidation(type: InvalidationEvent['type'], callback: (event: InvalidationEvent) => void) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(callback);

    // Return unsubscribe function
    return () => {
      const listeners = this.listeners.get(type);
      if (listeners) {
        listeners.delete(callback);
      }
    };
  }

  /**
   * Persist dependency to Redis
   */
  private async persistDependency(key: string, dependency: CacheDependency) {
    const data = {
      dependents: Array.from(dependency.dependents),
      tags: Array.from(dependency.tags),
      version: dependency.version,
    };
    await this.redis.set(
      `${this.dependencyPrefix}${key}`,
      JSON.stringify(data),
      'EX',
      86400 // 24 hours
    );
  }

  /**
   * Persist tags to Redis
   */
  private async persistTags(tags: Set<string>, key: string) {
    for (const tag of tags) {
      await this.redis.sadd(`${this.tagPrefix}${tag}`, key);
      await this.redis.expire(`${this.tagPrefix}${tag}`, 86400);
    }
  }

  /**
   * Persist version to Redis
   */
  private async persistVersion(key: string, version: number) {
    await this.redis.set(
      `${this.versionPrefix}${key}`,
      version.toString(),
      'EX',
      86400
    );
  }

  /**
   * Clear all metadata for a key
   */
  async clearMetadata(key: string) {
    // Remove from dependencies
    const dependency = this.dependencies.get(key);
    if (dependency) {
      // Remove from parent dependents
      for (const [parentKey, parentDep] of this.dependencies) {
        parentDep.dependents.delete(key);
      }

      // Remove from tag index
      for (const tag of dependency.tags) {
        const tagKeys = this.tagIndex.get(tag);
        if (tagKeys) {
          tagKeys.delete(key);
          if (tagKeys.size === 0) {
            this.tagIndex.delete(tag);
          }
        }
      }

      this.dependencies.delete(key);
    }

    // Remove version
    this.versionMap.delete(key);

    // Remove from Redis
    await this.redis.del(
      `${this.dependencyPrefix}${key}`,
      `${this.versionPrefix}${key}`
    );
  }

  /**
   * Get cache invalidation statistics
   */
  getStats() {
    return {
      dependencies: this.dependencies.size,
      tags: this.tagIndex.size,
      versions: this.versionMap.size,
      totalDependents: Array.from(this.dependencies.values())
        .reduce((sum, dep) => sum + dep.dependents.size, 0),
      totalTaggedKeys: Array.from(this.tagIndex.values())
        .reduce((sum, keys) => sum + keys.size, 0),
    };
  }

  /**
   * Close connections
   */
  async close() {
    await this.redis.quit();
    await this.pubClient.quit();
    await this.subClient.quit();
  }
}

// Singleton instance
let invalidationService: CacheInvalidationService | null = null;

export function getCacheInvalidationService(): CacheInvalidationService {
  if (!invalidationService) {
    invalidationService = new CacheInvalidationService();
  }
  return invalidationService;
}

// Helper functions for common invalidation patterns
export const InvalidationHelpers = {
  /**
   * Invalidate all caches related to a project
   */
  async invalidateProject(projectId: string) {
    const service = getCacheInvalidationService();
    await service.invalidateTag(`project:${projectId}`);
    await service.invalidatePattern(`*:project:${projectId}:*`);
  },

  /**
   * Invalidate all caches related to a user
   */
  async invalidateUser(userId: string) {
    const service = getCacheInvalidationService();
    await service.invalidateTag(`user:${userId}`);
    await service.invalidatePattern(`*:user:${userId}:*`);
  },

  /**
   * Invalidate all caches related to an estimate
   */
  async invalidateEstimate(estimateId: string) {
    const service = getCacheInvalidationService();
    await service.invalidateTag(`estimate:${estimateId}`);
    await service.invalidatePattern(`*:estimate:${estimateId}:*`);
  },

  /**
   * Invalidate dashboard caches
   */
  async invalidateDashboard() {
    const service = getCacheInvalidationService();
    await service.invalidateTag('dashboard');
    await service.invalidatePattern('api:dashboard:*');
  },

  /**
   * Invalidate financial overview caches
   */
  async invalidateFinancialOverview() {
    const service = getCacheInvalidationService();
    await service.invalidateTag('financial');
    await service.invalidatePattern('api:financial:*');
  },
};