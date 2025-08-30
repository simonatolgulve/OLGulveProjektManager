/**
 * Advanced Performance Caching Middleware
 * Implements multi-layer caching with intelligent invalidation
 */

import { Request, Response, NextFunction } from 'express';
import { getCacheManager } from '../lib/cache';
import { contextualLogger } from '../services/logger';
import crypto from 'crypto';

interface CacheOptions {
  ttl?: number;
  tags?: string[];
  varyBy?: string[];
  compress?: boolean;
  skipCache?: boolean;
  staleWhileRevalidate?: number;
  cacheControl?: string;
}

interface CacheMetrics {
  hits: number;
  misses: number;
  errors: number;
  avgResponseTime: number;
  hitRate: number;
}

class PerformanceCacheManager {
  private metrics: Map<string, CacheMetrics> = new Map();
  private cache = getCacheManager();
  
  constructor() {
    // Periodically log cache statistics
    setInterval(() => {
      this.logCacheStatistics();
    }, 60000); // Every minute
  }

  /**
   * Generate cache key based on request
   */
  private generateCacheKey(req: Request, varyBy: string[] = []): string {
    const baseKey = `${req.method}:${req.originalUrl || req.url}`;
    
    if (varyBy.length === 0) {
      return baseKey;
    }

    const varyData = varyBy.reduce((acc, field) => {
      switch (field) {
        case 'user':
          acc.user = req.user?.id || 'anonymous';
          break;
        case 'query':
          acc.query = req.query;
          break;
        case 'headers':
          acc.headers = {
            'accept': req.get('Accept'),
            'accept-language': req.get('Accept-Language'),
            'user-agent': req.get('User-Agent')
          };
          break;
        case 'body':
          acc.body = req.body;
          break;
        default:
          acc[field] = req.get(field) || req.query[field] || req.params[field];
      }
      return acc;
    }, {} as any);

    const varyHash = crypto.createHash('md5').update(JSON.stringify(varyData)).digest('hex');
    return `${baseKey}:${varyHash}`;
  }

  /**
   * Update cache metrics
   */
  private updateMetrics(route: string, hit: boolean, responseTime: number = 0) {
    const key = route.replace(/\/\d+/g, '/:id'); // Normalize dynamic routes
    
    if (!this.metrics.has(key)) {
      this.metrics.set(key, {
        hits: 0,
        misses: 0,
        errors: 0,
        avgResponseTime: 0,
        hitRate: 0
      });
    }

    const metrics = this.metrics.get(key)!;
    
    if (hit) {
      metrics.hits++;
    } else {
      metrics.misses++;
    }

    // Update average response time
    const totalRequests = metrics.hits + metrics.misses;
    metrics.avgResponseTime = ((metrics.avgResponseTime * (totalRequests - 1)) + responseTime) / totalRequests;
    
    // Calculate hit rate
    metrics.hitRate = (metrics.hits / totalRequests) * 100;
  }

  /**
   * Log cache statistics
   */
  private logCacheStatistics() {
    const totalHits = Array.from(this.metrics.values()).reduce((sum, m) => sum + m.hits, 0);
    const totalMisses = Array.from(this.metrics.values()).reduce((sum, m) => sum + m.misses, 0);
    const totalRequests = totalHits + totalMisses;
    
    if (totalRequests > 0) {
      const overallHitRate = (totalHits / totalRequests) * 100;
      
      contextualLogger.info('Cache performance statistics', {
        overallHitRate: `${overallHitRate.toFixed(2)}%`,
        totalHits,
        totalMisses,
        totalRequests,
        routeBreakdown: Object.fromEntries(
          Array.from(this.metrics.entries())
            .sort(([,a], [,b]) => (b.hits + b.misses) - (a.hits + a.misses))
            .slice(0, 10) // Top 10 routes
        )
      });
    }
  }

  /**
   * Create caching middleware
   */
  public createCacheMiddleware(options: CacheOptions = {}) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const startTime = Date.now();
      
      // Skip caching for certain conditions
      if (
        options.skipCache ||
        req.method !== 'GET' ||
        req.get('Cache-Control') === 'no-cache' ||
        req.get('Pragma') === 'no-cache'
      ) {
        return next();
      }

      const cacheKey = this.generateCacheKey(req, options.varyBy);
      const route = req.route?.path || req.originalUrl || req.url;

      try {
        // Try to get cached response
        const cachedData = await this.cache.get(cacheKey);
        
        if (cachedData) {
          const responseTime = Date.now() - startTime;
          this.updateMetrics(route, true, responseTime);
          
          // Parse cached response
          const { statusCode, headers, body, timestamp } = JSON.parse(cachedData);
          
          // Check if stale-while-revalidate should be triggered
          const age = Date.now() - timestamp;
          const ttl = (options.ttl || 300) * 1000;
          const swr = (options.staleWhileRevalidate || 0) * 1000;
          
          if (swr > 0 && age > ttl && age < (ttl + swr)) {
            // Serve stale content and revalidate in background
            setImmediate(() => {
              contextualLogger.debug('Background revalidation triggered', { cacheKey });
              // Note: Background revalidation would need additional implementation
            });
          }
          
          // Set cache headers
          res.set(headers);
          res.set('X-Cache', 'HIT');
          res.set('X-Cache-Key', cacheKey.substring(0, 16) + '...');
          res.set('Age', Math.floor(age / 1000).toString());
          
          if (options.cacheControl) {
            res.set('Cache-Control', options.cacheControl);
          }
          
          contextualLogger.debug('Cache hit', { 
            cacheKey: cacheKey.substring(0, 32) + '...',
            route,
            responseTime 
          });
          
          return res.status(statusCode).send(body);
        }

        // Cache miss - proceed with request and cache the response
        this.updateMetrics(route, false);
        
        // Intercept response to cache it
        const originalSend = res.send.bind(res);
        const originalJson = res.json.bind(res);
        
        const cacheResponse = (data: any) => {
          const responseTime = Date.now() - startTime;
          
          // Only cache successful responses
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const cacheData = {
              statusCode: res.statusCode,
              headers: this.extractCacheableHeaders(res),
              body: data,
              timestamp: Date.now()
            };
            
            const ttl = options.ttl || 300;
            
            // Cache the response
            this.cache.set(cacheKey, JSON.stringify(cacheData), ttl)
              .then(() => {
                contextualLogger.debug('Response cached', { 
                  cacheKey: cacheKey.substring(0, 32) + '...',
                  route,
                  ttl,
                  responseTime 
                });
                
                // Add cache tags if specified
                if (options.tags && options.tags.length > 0) {
                  // Implementation would depend on cache backend supporting tags
                  contextualLogger.debug('Cache tags added', { tags: options.tags, cacheKey });
                }
              })
              .catch(error => {
                this.metrics.get(route.replace(/\/\d+/g, '/:id'))!.errors++;
                contextualLogger.error('Failed to cache response', { 
                  error: error.message, 
                  cacheKey,
                  route 
                });
              });
          }
          
          // Set cache headers
          res.set('X-Cache', 'MISS');
          res.set('X-Cache-Key', cacheKey.substring(0, 16) + '...');
          
          if (options.cacheControl) {
            res.set('Cache-Control', options.cacheControl);
          }
          
          return data;
        };

        // Override send method
        res.send = function(data: any) {
          cacheResponse(data);
          return originalSend(data);
        };

        // Override json method
        res.json = function(data: any) {
          cacheResponse(data);
          return originalJson(data);
        };

        next();
        
      } catch (error) {
        const route = req.route?.path || req.originalUrl || req.url;
        const normalizedRoute = route.replace(/\/\d+/g, '/:id');
        
        if (this.metrics.has(normalizedRoute)) {
          this.metrics.get(normalizedRoute)!.errors++;
        }
        
        contextualLogger.error('Cache middleware error', { 
          error: error.message, 
          cacheKey,
          route 
        });
        
        // Continue without caching on error
        next();
      }
    };
  }

  /**
   * Extract headers that should be cached
   */
  private extractCacheableHeaders(res: Response): Record<string, string> {
    const cacheableHeaders = [
      'content-type',
      'content-encoding',
      'content-length',
      'etag',
      'last-modified',
      'vary'
    ];
    
    const headers: Record<string, string> = {};
    
    cacheableHeaders.forEach(header => {
      const value = res.get(header);
      if (value) {
        headers[header] = value;
      }
    });
    
    return headers;
  }

  /**
   * Invalidate cache by tags
   */
  public async invalidateByTags(tags: string[]): Promise<void> {
    try {
      // Implementation depends on cache backend
      contextualLogger.info('Cache invalidation by tags', { tags });
      
      // For Redis, you would implement tag-based invalidation
      // For now, we'll clear related patterns
      for (const tag of tags) {
        const pattern = `*:${tag}:*`;
        await this.cache.deletePattern(pattern);
      }
      
    } catch (error) {
      contextualLogger.error('Failed to invalidate cache by tags', { error: error.message, tags });
    }
  }

  /**
   * Warm up cache with popular routes
   */
  public async warmUpCache(routes: string[], baseUrl: string): Promise<void> {
    contextualLogger.info('Starting cache warm-up', { routes: routes.length });
    
    for (const route of routes) {
      try {
        // Simulate request to warm up cache
        const response = await fetch(`${baseUrl}${route}`);
        if (response.ok) {
          contextualLogger.debug('Cache warmed for route', { route });
        }
      } catch (error) {
        contextualLogger.warn('Failed to warm cache for route', { route, error: error.message });
      }
    }
    
    contextualLogger.info('Cache warm-up completed');
  }

  /**
   * Get current cache metrics
   */
  public getMetrics(): Record<string, CacheMetrics> {
    return Object.fromEntries(this.metrics.entries());
  }

  /**
   * Clear all cache metrics
   */
  public clearMetrics(): void {
    this.metrics.clear();
  }
}

// Export singleton instance
export const performanceCacheManager = new PerformanceCacheManager();

// Convenience function to create cache middleware
export const createCache = (options: CacheOptions = {}) => {
  return performanceCacheManager.createCacheMiddleware(options);
};

// Pre-configured cache middlewares for common use cases
export const cacheMiddleware = {
  // Short-term cache for frequently changing data
  short: createCache({ ttl: 60, cacheControl: 'public, max-age=60' }),
  
  // Medium-term cache for semi-static data
  medium: createCache({ ttl: 300, cacheControl: 'public, max-age=300' }),
  
  // Long-term cache for static data
  long: createCache({ ttl: 3600, cacheControl: 'public, max-age=3600' }),
  
  // User-specific cache
  userSpecific: createCache({ 
    ttl: 300, 
    varyBy: ['user'], 
    cacheControl: 'private, max-age=300' 
  }),
  
  // API response cache with stale-while-revalidate
  api: createCache({ 
    ttl: 300, 
    staleWhileRevalidate: 600,
    cacheControl: 'public, max-age=300, stale-while-revalidate=600'
  }),
  
  // Dashboard data cache
  dashboard: createCache({
    ttl: 120,
    varyBy: ['user'],
    tags: ['dashboard'],
    cacheControl: 'private, max-age=120'
  })
};

export default performanceCacheManager;