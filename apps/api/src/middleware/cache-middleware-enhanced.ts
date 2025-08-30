/**
 * Enhanced Cache Middleware
 * Provides intelligent caching for Express routes with:
 * - Smart cache key generation based on request
 * - Cache headers (X-Cache: HIT/MISS)
 * - Cache-aside pattern implementation
 * - Conditional caching based on response
 * - Cache tags for group invalidation
 * - Cache statistics tracking
 */

import { Request, Response, NextFunction } from 'express';
import { getCacheManager, CACHE_CONFIG } from '../lib/cache';
import { getCacheInvalidationService } from '../services/cache-invalidation-enhanced';
import crypto from 'crypto';

interface CacheOptions {
  ttl?: number;
  tags?: string[];
  keyBuilder?: (req: Request) => string;
  condition?: (req: Request, res: Response) => boolean;
  varyBy?: string[]; // Headers to vary cache by
  staleWhileRevalidate?: number; // Serve stale content while revalidating
  private?: boolean; // User-specific cache
  noStore?: boolean; // Never cache
  mustRevalidate?: boolean;
  transform?: (data: any) => any; // Transform before caching
}

interface CacheEntry {
  data: any;
  headers: Record<string, string>;
  statusCode: number;
  timestamp: number;
  etag?: string;
  staleUntil?: number;
}

interface CacheStatistics {
  hits: number;
  misses: number;
  stale: number;
  errors: number;
  bypassedCondition: number;
  bypassedNoStore: number;
  avgHitTime: number;
  avgMissTime: number;
  lastReset: Date;
}

class EnhancedCacheMiddleware {
  private stats: Map<string, CacheStatistics> = new Map();
  private defaultTTL = CACHE_CONFIG.TTL.MEDIUM;

  /**
   * Generate smart cache key based on request
   */
  generateCacheKey(req: Request, options: CacheOptions): string {
    // Use custom key builder if provided
    if (options.keyBuilder) {
      return options.keyBuilder(req);
    }

    const parts: string[] = [
      req.method,
      req.originalUrl || req.url,
    ];

    // Add user ID for private caches
    if (options.private && (req as any).user?.id) {
      parts.push(`user:${(req as any).user.id}`);
    }

    // Add vary headers
    if (options.varyBy) {
      for (const header of options.varyBy) {
        const value = req.get(header);
        if (value) {
          parts.push(`${header}:${value}`);
        }
      }
    }

    // Add query parameters
    const queryKeys = Object.keys(req.query).sort();
    if (queryKeys.length > 0) {
      const queryString = queryKeys
        .map(key => `${key}=${req.query[key]}`)
        .join('&');
      parts.push(`query:${queryString}`);
    }

    // Add body hash for POST/PUT requests
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
      const bodyHash = crypto
        .createHash('md5')
        .update(JSON.stringify(req.body))
        .digest('hex');
      parts.push(`body:${bodyHash}`);
    }

    // Generate final key
    const key = parts.join(':');
    return `${CACHE_CONFIG.PREFIX.API}${key}`;
  }

  /**
   * Generate ETag for response data
   */
  generateETag(data: any): string {
    const hash = crypto
      .createHash('md5')
      .update(JSON.stringify(data))
      .digest('hex');
    return `W/"${hash}"`;
  }

  /**
   * Check if request has valid cache validators
   */
  checkCacheValidators(req: Request, entry: CacheEntry): boolean {
    // Check If-None-Match (ETag)
    const ifNoneMatch = req.get('If-None-Match');
    if (ifNoneMatch && entry.etag) {
      return ifNoneMatch === entry.etag;
    }

    // Check If-Modified-Since
    const ifModifiedSince = req.get('If-Modified-Since');
    if (ifModifiedSince) {
      const modifiedSince = new Date(ifModifiedSince).getTime();
      return entry.timestamp <= modifiedSince;
    }

    return false;
  }

  /**
   * Set cache headers on response
   */
  setCacheHeaders(res: Response, options: CacheOptions, hit: boolean, entry?: CacheEntry) {
    // Set X-Cache header
    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    
    // Set cache hit timestamp
    if (hit && entry) {
      res.setHeader('X-Cache-Age', Math.floor((Date.now() - entry.timestamp) / 1000));
    }

    // Set Cache-Control header
    const cacheControl: string[] = [];
    
    if (options.noStore) {
      cacheControl.push('no-store');
    } else {
      if (options.private) {
        cacheControl.push('private');
      } else {
        cacheControl.push('public');
      }
      
      if (options.ttl) {
        cacheControl.push(`max-age=${options.ttl}`);
      }
      
      if (options.staleWhileRevalidate) {
        cacheControl.push(`stale-while-revalidate=${options.staleWhileRevalidate}`);
      }
      
      if (options.mustRevalidate) {
        cacheControl.push('must-revalidate');
      }
    }
    
    if (cacheControl.length > 0) {
      res.setHeader('Cache-Control', cacheControl.join(', '));
    }

    // Set ETag if available
    if (entry?.etag) {
      res.setHeader('ETag', entry.etag);
    }

    // Set Last-Modified
    if (entry?.timestamp) {
      res.setHeader('Last-Modified', new Date(entry.timestamp).toUTCString());
    }

    // Set Vary header
    if (options.varyBy && options.varyBy.length > 0) {
      res.setHeader('Vary', options.varyBy.join(', '));
    }
  }

  /**
   * Update statistics for a route
   */
  updateStats(route: string, type: 'hit' | 'miss' | 'stale' | 'error' | 'bypass-condition' | 'bypass-nostore', duration: number) {
    let stats = this.stats.get(route);
    if (!stats) {
      stats = {
        hits: 0,
        misses: 0,
        stale: 0,
        errors: 0,
        bypassedCondition: 0,
        bypassedNoStore: 0,
        avgHitTime: 0,
        avgMissTime: 0,
        lastReset: new Date(),
      };
      this.stats.set(route, stats);
    }

    switch (type) {
      case 'hit':
        stats.hits++;
        stats.avgHitTime = (stats.avgHitTime * (stats.hits - 1) + duration) / stats.hits;
        break;
      case 'miss':
        stats.misses++;
        stats.avgMissTime = (stats.avgMissTime * (stats.misses - 1) + duration) / stats.misses;
        break;
      case 'stale':
        stats.stale++;
        break;
      case 'error':
        stats.errors++;
        break;
      case 'bypass-condition':
        stats.bypassedCondition++;
        break;
      case 'bypass-nostore':
        stats.bypassedNoStore++;
        break;
    }
  }

  /**
   * Create cache middleware
   */
  middleware(options: CacheOptions = {}) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const startTime = Date.now();
      const route = `${req.method} ${req.route?.path || req.path}`;

      // Check if caching should be bypassed
      if (options.noStore) {
        this.updateStats(route, 'bypass-nostore', 0);
        return next();
      }

      // Check condition if provided
      if (options.condition && !options.condition(req, res)) {
        this.updateStats(route, 'bypass-condition', 0);
        return next();
      }

      const cache = getCacheManager();
      const invalidation = getCacheInvalidationService();
      const cacheKey = this.generateCacheKey(req, options);

      try {
        // Try to get from cache
        const cached = await cache.get<CacheEntry>(cacheKey);

        if (cached) {
          // Check if stale
          const isStale = options.staleWhileRevalidate && 
            cached.staleUntil && 
            Date.now() > cached.staleUntil;

          // Check cache validators
          if (this.checkCacheValidators(req, cached)) {
            res.status(304).end();
            this.updateStats(route, 'hit', Date.now() - startTime);
            return;
          }

          // Serve cached response
          this.setCacheHeaders(res, options, true, cached);
          
          // Restore cached headers
          Object.entries(cached.headers).forEach(([key, value]) => {
            if (!['x-cache', 'cache-control', 'etag', 'last-modified', 'vary'].includes(key.toLowerCase())) {
              res.setHeader(key, value);
            }
          });

          res.status(cached.statusCode).json(cached.data);
          
          if (isStale) {
            this.updateStats(route, 'stale', Date.now() - startTime);
            // Trigger background revalidation
            this.revalidateInBackground(req, res, next, cacheKey, options);
          } else {
            this.updateStats(route, 'hit', Date.now() - startTime);
          }
          
          return;
        }

        // Cache miss - proceed with request
        this.setCacheHeaders(res, options, false);

        // Store original methods
        const originalJson = res.json.bind(res);
        const originalSend = res.send.bind(res);
        const originalEnd = res.end.bind(res);

        // Flag to ensure we only cache once
        let hasCached = false;

        // Override response methods to cache the response
        const cacheResponse = async (data: any) => {
          if (!hasCached && res.statusCode >= 200 && res.statusCode < 300) {
            hasCached = true;

            // Transform data if needed
            const dataToCache = options.transform ? options.transform(data) : data;

            // Create cache entry
            const entry: CacheEntry = {
              data: dataToCache,
              headers: {},
              statusCode: res.statusCode,
              timestamp: Date.now(),
              etag: this.generateETag(dataToCache),
            };

            // Store response headers
            res.getHeaderNames().forEach(name => {
              const value = res.getHeader(name);
              if (value) {
                entry.headers[name] = String(value);
              }
            });

            // Set stale time if stale-while-revalidate is enabled
            if (options.staleWhileRevalidate) {
              entry.staleUntil = Date.now() + (options.ttl || this.defaultTTL) * 1000;
            }

            // Cache the response
            const ttl = options.ttl || this.defaultTTL;
            await cache.set(cacheKey, entry, ttl);

            // Register with invalidation service
            if (options.tags && options.tags.length > 0) {
              await invalidation.registerKey(cacheKey, {
                tags: options.tags,
              });
            }
          }
        };

        res.json = function(data: any) {
          cacheResponse(data).catch(err => {
            console.error('[CacheMiddleware] Failed to cache response:', err);
          });
          return originalJson(data);
        };

        res.send = function(data: any) {
          if (typeof data === 'object') {
            cacheResponse(data).catch(err => {
              console.error('[CacheMiddleware] Failed to cache response:', err);
            });
          }
          return originalSend(data);
        };

        this.updateStats(route, 'miss', Date.now() - startTime);
        next();
      } catch (err) {
        console.error('[CacheMiddleware] Error:', err);
        this.updateStats(route, 'error', Date.now() - startTime);
        
        // Continue without cache on error
        next();
      }
    };
  }

  /**
   * Revalidate cache in background
   */
  private async revalidateInBackground(
    req: Request,
    res: Response,
    next: NextFunction,
    cacheKey: string,
    options: CacheOptions
  ) {
    // Clone request for background revalidation
    const clonedReq = Object.create(req);
    const clonedRes = {
      ...res,
      json: async (data: any) => {
        // Cache the fresh response
        const cache = getCacheManager();
        const invalidation = getCacheInvalidationService();

        const entry: CacheEntry = {
          data: options.transform ? options.transform(data) : data,
          headers: {},
          statusCode: 200,
          timestamp: Date.now(),
          etag: this.generateETag(data),
        };

        if (options.staleWhileRevalidate) {
          entry.staleUntil = Date.now() + (options.ttl || this.defaultTTL) * 1000;
        }

        await cache.set(cacheKey, entry, options.ttl || this.defaultTTL);

        if (options.tags && options.tags.length > 0) {
          await invalidation.registerKey(cacheKey, {
            tags: options.tags,
          });
        }
      },
      send: () => {},
      end: () => {},
      setHeader: () => {},
      status: () => clonedRes,
    };

    // Execute the request handler in background
    process.nextTick(() => {
      next.call(null, clonedReq, clonedRes as any, () => {});
    });
  }

  /**
   * Get cache statistics
   */
  getStats(route?: string): CacheStatistics | Map<string, CacheStatistics> {
    if (route) {
      return this.stats.get(route) || {
        hits: 0,
        misses: 0,
        stale: 0,
        errors: 0,
        bypassedCondition: 0,
        bypassedNoStore: 0,
        avgHitTime: 0,
        avgMissTime: 0,
        lastReset: new Date(),
      };
    }
    return this.stats;
  }

  /**
   * Reset statistics
   */
  resetStats(route?: string) {
    if (route) {
      this.stats.delete(route);
    } else {
      this.stats.clear();
    }
  }

  /**
   * Get cache hit rate
   */
  getHitRate(route?: string): number {
    const stats = route ? this.getStats(route) as CacheStatistics : this.aggregateStats();
    const total = stats.hits + stats.misses;
    return total > 0 ? (stats.hits / total) * 100 : 0;
  }

  /**
   * Aggregate all statistics
   */
  private aggregateStats(): CacheStatistics {
    const aggregate: CacheStatistics = {
      hits: 0,
      misses: 0,
      stale: 0,
      errors: 0,
      bypassedCondition: 0,
      bypassedNoStore: 0,
      avgHitTime: 0,
      avgMissTime: 0,
      lastReset: new Date(),
    };

    let hitCount = 0;
    let missCount = 0;

    for (const stats of this.stats.values()) {
      aggregate.hits += stats.hits;
      aggregate.misses += stats.misses;
      aggregate.stale += stats.stale;
      aggregate.errors += stats.errors;
      aggregate.bypassedCondition += stats.bypassedCondition;
      aggregate.bypassedNoStore += stats.bypassedNoStore;
      
      if (stats.hits > 0) {
        aggregate.avgHitTime += stats.avgHitTime * stats.hits;
        hitCount += stats.hits;
      }
      
      if (stats.misses > 0) {
        aggregate.avgMissTime += stats.avgMissTime * stats.misses;
        missCount += stats.misses;
      }
    }

    if (hitCount > 0) {
      aggregate.avgHitTime /= hitCount;
    }
    
    if (missCount > 0) {
      aggregate.avgMissTime /= missCount;
    }

    return aggregate;
  }
}

// Create singleton instance
const enhancedCacheMiddleware = new EnhancedCacheMiddleware();

// Export middleware factory functions
export const cacheMiddleware = (options: CacheOptions = {}) => 
  enhancedCacheMiddleware.middleware(options);

// Preset middleware configurations
export const cachingStrategies = {
  /**
   * Short-lived cache for frequently changing data
   */
  shortCache: (tags?: string[]) => cacheMiddleware({
    ttl: CACHE_CONFIG.TTL.SHORT,
    tags,
  }),

  /**
   * Medium cache for moderately stable data
   */
  mediumCache: (tags?: string[]) => cacheMiddleware({
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags,
  }),

  /**
   * Long cache for stable data
   */
  longCache: (tags?: string[]) => cacheMiddleware({
    ttl: CACHE_CONFIG.TTL.LONG,
    tags,
  }),

  /**
   * Very long cache for rarely changing data
   */
  veryLongCache: (tags?: string[]) => cacheMiddleware({
    ttl: CACHE_CONFIG.TTL.VERY_LONG,
    tags,
  }),

  /**
   * User-specific cache
   */
  privateCache: (ttl?: number, tags?: string[]) => cacheMiddleware({
    ttl: ttl || CACHE_CONFIG.TTL.MEDIUM,
    private: true,
    tags,
  }),

  /**
   * Cache with stale-while-revalidate
   */
  staleWhileRevalidate: (ttl: number, staleTime: number, tags?: string[]) => cacheMiddleware({
    ttl,
    staleWhileRevalidate: staleTime,
    tags,
  }),

  /**
   * Conditional cache based on request
   */
  conditionalCache: (condition: (req: Request) => boolean, ttl?: number, tags?: string[]) => cacheMiddleware({
    ttl: ttl || CACHE_CONFIG.TTL.MEDIUM,
    condition: (req) => condition(req),
    tags,
  }),

  /**
   * No cache
   */
  noCache: () => cacheMiddleware({
    noStore: true,
  }),
};

// Export statistics functions
export const getCacheStats = (route?: string) => enhancedCacheMiddleware.getStats(route);
export const resetCacheStats = (route?: string) => enhancedCacheMiddleware.resetStats(route);
export const getCacheHitRate = (route?: string) => enhancedCacheMiddleware.getHitRate(route);

// Export cache key builders for common patterns
export const cacheKeyBuilders = {
  /**
   * Build key for paginated lists
   */
  paginatedList: (prefix: string) => (req: Request) => {
    const page = req.query.page || 1;
    const limit = req.query.limit || 10;
    const sort = req.query.sort || 'createdAt';
    const order = req.query.order || 'desc';
    return `${prefix}:page:${page}:limit:${limit}:sort:${sort}:order:${order}`;
  },

  /**
   * Build key for entity by ID
   */
  byId: (prefix: string) => (req: Request) => {
    const id = req.params.id;
    return `${prefix}:${id}`;
  },

  /**
   * Build key for user-specific data
   */
  userSpecific: (prefix: string) => (req: Request) => {
    const userId = (req as any).user?.id || 'anonymous';
    return `${prefix}:user:${userId}`;
  },

  /**
   * Build key for search queries
   */
  search: (prefix: string) => (req: Request) => {
    const query = req.query.q || '';
    const filters = JSON.stringify(req.query.filters || {});
    const hash = crypto.createHash('md5').update(`${query}:${filters}`).digest('hex');
    return `${prefix}:search:${hash}`;
  },
};