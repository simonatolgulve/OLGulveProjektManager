/**
 * High-Performance Cache Middleware for API Responses
 * Provides intelligent caching with invalidation strategies
 */

import { Request, Response, NextFunction } from 'express';
import { redisCluster, CacheKeys, CACHE_CONFIG } from '../lib/redis-cluster-enhanced';
import * as crypto from 'crypto';

// Cache strategy types
export enum CacheStrategy {
  NONE = 'none',
  STANDARD = 'standard',
  AGGRESSIVE = 'aggressive',
  SMART = 'smart',
  USER_SPECIFIC = 'user-specific',
  TENANT_SPECIFIC = 'tenant-specific',
}

// Cache configuration per route
interface CacheRouteConfig {
  strategy: CacheStrategy;
  ttl: number;
  tags?: string[];
  varyBy?: string[]; // Headers/params to vary cache by
  invalidateOn?: string[]; // Events that invalidate this cache
  compress?: boolean;
  condition?: (req: Request) => boolean; // Condition to cache
}

// Default cache configurations for different route patterns
const ROUTE_CACHE_CONFIGS: Record<string, CacheRouteConfig> = {
  // User endpoints
  'GET /api/users': {
    strategy: CacheStrategy.STANDARD,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['users'],
    invalidateOn: ['user:created', 'user:updated', 'user:deleted'],
  },
  'GET /api/users/:id': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.LONG,
    tags: ['users', 'user-detail'],
    invalidateOn: ['user:updated', 'user:deleted'],
  },
  
  // Project endpoints
  'GET /api/projects': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.SHORT,
    tags: ['projects'],
    varyBy: ['user-id', 'page', 'limit', 'sort'],
    invalidateOn: ['project:created', 'project:updated', 'project:deleted'],
  },
  'GET /api/projects/:id': {
    strategy: CacheStrategy.STANDARD,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['projects', 'project-detail'],
    invalidateOn: ['project:updated', 'project:deleted'],
  },
  
  // Document endpoints
  'GET /api/documents': {
    strategy: CacheStrategy.SMART,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['documents'],
    varyBy: ['project-id', 'type', 'status'],
    invalidateOn: ['document:created', 'document:updated', 'document:deleted'],
    compress: true,
  },
  'GET /api/documents/:id': {
    strategy: CacheStrategy.AGGRESSIVE,
    ttl: CACHE_CONFIG.TTL.LONG,
    tags: ['documents', 'document-detail'],
    invalidateOn: ['document:updated', 'document:deleted'],
    compress: true,
  },
  'GET /api/documents/:id/ai-results': {
    strategy: CacheStrategy.AGGRESSIVE,
    ttl: CACHE_CONFIG.TTL.VERY_LONG,
    tags: ['ai-results'],
    compress: true,
  },
  
  // Lead endpoints
  'GET /api/leads': {
    strategy: CacheStrategy.SMART,
    ttl: CACHE_CONFIG.TTL.SHORT,
    tags: ['leads'],
    varyBy: ['status', 'assignee', 'page', 'limit'],
    invalidateOn: ['lead:created', 'lead:updated', 'lead:deleted'],
  },
  'GET /api/leads/:id': {
    strategy: CacheStrategy.STANDARD,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['leads', 'lead-detail'],
    invalidateOn: ['lead:updated', 'lead:deleted'],
  },
  
  // Estimation endpoints
  'GET /api/estimates': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.SHORT,
    tags: ['estimates'],
    varyBy: ['project-id', 'version'],
    invalidateOn: ['estimate:created', 'estimate:updated'],
  },
  'GET /api/estimates/:id': {
    strategy: CacheStrategy.STANDARD,
    ttl: CACHE_CONFIG.TTL.SHORT,
    tags: ['estimates', 'estimate-detail'],
    invalidateOn: ['estimate:updated'],
  },
  
  // Pricebook endpoints (rarely changes)
  'GET /api/pricebook': {
    strategy: CacheStrategy.AGGRESSIVE,
    ttl: CACHE_CONFIG.TTL.VERY_LONG,
    tags: ['pricebook'],
    invalidateOn: ['pricebook:updated'],
    compress: true,
  },
  'GET /api/pricebook/:id': {
    strategy: CacheStrategy.AGGRESSIVE,
    ttl: CACHE_CONFIG.TTL.VERY_LONG,
    tags: ['pricebook', 'pricebook-item'],
    invalidateOn: ['pricebook:updated'],
  },
  
  // Room endpoints
  'GET /api/rooms': {
    strategy: CacheStrategy.SMART,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['rooms'],
    varyBy: ['project-id', 'floor'],
    invalidateOn: ['room:created', 'room:updated', 'room:deleted'],
  },
  
  // Quote endpoints
  'GET /api/quotes': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['quotes'],
    varyBy: ['project-id', 'status'],
    invalidateOn: ['quote:created', 'quote:updated'],
  },
  'GET /api/quotes/:id': {
    strategy: CacheStrategy.STANDARD,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['quotes', 'quote-detail'],
    invalidateOn: ['quote:updated'],
  },
  
  // Dashboard and analytics (pre-computed)
  'GET /api/dashboard/stats': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['dashboard', 'analytics'],
    compress: true,
  },
  'GET /api/dashboard/metrics': {
    strategy: CacheStrategy.AGGRESSIVE,
    ttl: CACHE_CONFIG.TTL.LONG,
    tags: ['dashboard', 'metrics'],
    varyBy: ['period', 'type'],
    compress: true,
  },
  
  // Financial overview
  'GET /api/financial-overview': {
    strategy: CacheStrategy.USER_SPECIFIC,
    ttl: CACHE_CONFIG.TTL.MEDIUM,
    tags: ['financial'],
    varyBy: ['project-id', 'period'],
    invalidateOn: ['transaction:created', 'invoice:updated'],
    compress: true,
  },
};

/**
 * Generate cache key based on request
 */
function generateCacheKey(
  req: Request,
  config: CacheRouteConfig
): string {
  const parts: string[] = [req.method, req.path];
  
  // Add user context for user-specific caching
  if (config.strategy === CacheStrategy.USER_SPECIFIC && req.user) {
    parts.push(`user:${(req.user as any).id}`);
  }
  
  // Add tenant context for multi-tenant systems
  if (config.strategy === CacheStrategy.TENANT_SPECIFIC && req.headers['x-tenant-id']) {
    parts.push(`tenant:${req.headers['x-tenant-id']}`);
  }
  
  // Add vary-by parameters
  if (config.varyBy) {
    for (const param of config.varyBy) {
      const value = req.query[param] || req.params[param] || req.headers[param];
      if (value) {
        parts.push(`${param}:${value}`);
      }
    }
  }
  
  // Generate hash for complex queries
  if (Object.keys(req.query).length > 0) {
    const queryHash = crypto
      .createHash('md5')
      .update(JSON.stringify(req.query))
      .digest('hex')
      .substring(0, 8);
    parts.push(`q:${queryHash}`);
  }
  
  return parts.join(':');
}

/**
 * Get cache configuration for current route
 */
function getCacheConfig(req: Request): CacheRouteConfig | null {
  const routeKey = `${req.method} ${req.route?.path || req.path}`;
  
  // Check exact match first
  if (ROUTE_CACHE_CONFIGS[routeKey]) {
    return ROUTE_CACHE_CONFIGS[routeKey];
  }
  
  // Check pattern matches
  for (const [pattern, config] of Object.entries(ROUTE_CACHE_CONFIGS)) {
    const regex = new RegExp(
      '^' + pattern
        .replace(/:[^/]+/g, '[^/]+')
        .replace(/\*/g, '.*') + '$'
    );
    
    if (regex.test(routeKey)) {
      return config;
    }
  }
  
  return null;
}

/**
 * Cache middleware factory
 */
export function cacheMiddleware(
  customConfig?: Partial<CacheRouteConfig>
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Skip caching for non-GET requests
    if (req.method !== 'GET') {
      return next();
    }
    
    // Skip if cache is disabled
    if (req.headers['cache-control'] === 'no-cache' || req.query.nocache) {
      return next();
    }
    
    // Get cache configuration
    const baseConfig = getCacheConfig(req);
    const config = customConfig ? { ...baseConfig, ...customConfig } : baseConfig;
    
    if (!config || config.strategy === CacheStrategy.NONE) {
      return next();
    }
    
    // Check condition if specified
    if (config.condition && !config.condition(req)) {
      return next();
    }
    
    // Generate cache key
    const cacheKey = generateCacheKey(req, config);
    
    try {
      // Try to get from cache
      const startTime = Date.now();
      const cached = await redisCluster.get<any>(cacheKey, {
        useLocalCache: config.strategy === CacheStrategy.AGGRESSIVE,
      });
      
      if (cached) {
        // Cache hit
        const responseTime = Date.now() - startTime;
        
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Cache-Key', cacheKey);
        res.setHeader('X-Cache-TTL', config.ttl.toString());
        res.setHeader('X-Response-Time', responseTime.toString());
        
        // Log cache hit for monitoring
        if (process.env.NODE_ENV === 'development') {
          console.log(`🎯 Cache HIT: ${req.path} (${responseTime}ms)`);
        }
        
        return res.json(cached);
      }
      
      // Cache miss - continue to handler
      const originalJson = res.json.bind(res);
      const originalSend = res.send.bind(res);
      
      // Override response methods to cache the response
      res.json = function(data: any) {
        // Only cache successful responses
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // Cache in background, don't wait
          redisCluster.set(cacheKey, data, {
            ttl: config.ttl,
            tags: config.tags,
            compress: config.compress,
          }).catch(err => {
            console.error('Error caching response:', err);
          });
          
          res.setHeader('X-Cache', 'MISS');
          res.setHeader('X-Cache-Key', cacheKey);
          res.setHeader('X-Cache-TTL', config.ttl.toString());
        }
        
        return originalJson(data);
      };
      
      res.send = function(data: any) {
        // Handle non-JSON responses
        if (res.statusCode >= 200 && res.statusCode < 300 && typeof data === 'string') {
          try {
            const parsed = JSON.parse(data);
            redisCluster.set(cacheKey, parsed, {
              ttl: config.ttl,
              tags: config.tags,
              compress: config.compress,
            }).catch(() => {});
          } catch {
            // Not JSON, skip caching
          }
        }
        
        return originalSend(data);
      };
      
      next();
    } catch (error) {
      console.error('Cache middleware error:', error);
      // Continue without caching on error
      next();
    }
  };
}

/**
 * Cache invalidation middleware
 * Use this after mutations to invalidate related caches
 */
export function invalidateCacheMiddleware(
  event: string,
  tags?: string[]
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json.bind(res);
    
    res.json = function(data: any) {
      // Invalidate cache after successful mutation
      if (res.statusCode >= 200 && res.statusCode < 300) {
        // Emit event for cache invalidation
        process.nextTick(() => {
          invalidateCache(event, tags);
        });
      }
      
      return originalJson(data);
    };
    
    next();
  };
}

/**
 * Invalidate cache by event
 */
export async function invalidateCache(
  event: string,
  tags?: string[]
): Promise<void> {
  try {
    console.log(`🗑️ Invalidating cache for event: ${event}`);
    
    // Find all configs that should be invalidated by this event
    const configsToInvalidate = Object.entries(ROUTE_CACHE_CONFIGS)
      .filter(([, config]) => config.invalidateOn?.includes(event))
      .map(([, config]) => config.tags || []);
    
    // Collect all tags to invalidate
    const allTags = new Set<string>();
    
    // Add tags from configs
    for (const configTags of configsToInvalidate) {
      configTags.forEach(tag => allTags.add(tag));
    }
    
    // Add custom tags
    if (tags) {
      tags.forEach(tag => allTags.add(tag));
    }
    
    // Invalidate by tags
    if (allTags.size > 0) {
      const invalidated = await redisCluster.invalidateByTags(Array.from(allTags));
      console.log(`🗑️ Invalidated ${invalidated} cache entries`);
    }
  } catch (error) {
    console.error('Error invalidating cache:', error);
  }
}

/**
 * Warm up cache for critical routes
 */
export async function warmupCache(routes: Array<{
  path: string;
  params?: any;
  factory: () => Promise<any>;
}>): Promise<void> {
  console.log(`🔥 Warming up cache for ${routes.length} routes...`);
  
  const warmupQueries = routes.map(({ path, params, factory }) => {
    const config = ROUTE_CACHE_CONFIGS[`GET ${path}`];
    if (!config) {
      return null;
    }
    
    const cacheKey = CacheKeys.api(path, params);
    
    return {
      key: cacheKey,
      factory,
      options: {
        ttl: config.ttl,
        tags: config.tags,
        compress: config.compress,
      },
    };
  }).filter(Boolean) as any[];
  
  await redisCluster.warmup(warmupQueries);
}

/**
 * Express middleware to set cache headers
 */
export function setCacheHeaders(
  maxAge: number = 0,
  sMaxAge: number = 0,
  mustRevalidate: boolean = false
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction) => {
    const directives: string[] = [];
    
    if (maxAge > 0) {
      directives.push(`max-age=${maxAge}`);
    } else {
      directives.push('no-cache');
    }
    
    if (sMaxAge > 0) {
      directives.push(`s-maxage=${sMaxAge}`);
    }
    
    if (mustRevalidate) {
      directives.push('must-revalidate');
    }
    
    res.setHeader('Cache-Control', directives.join(', '));
    next();
  };
}

/**
 * Rate limiting with Redis
 */
export function rateLimitMiddleware(
  windowMs: number = 60000,
  max: number = 100
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identifier = req.ip || req.connection.remoteAddress || 'unknown';
      const key = `ratelimit:${identifier}`;
      
      // Increment counter
      const client = await redisCluster['getClient']();
      if (!client) {
        return next();
      }
      
      const pipeline = client.pipeline();
      pipeline.incr(key);
      pipeline.expire(key, Math.ceil(windowMs / 1000));
      
      const results = await pipeline.exec();
      const count = results?.[0]?.[1] as number;
      
      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', max.toString());
      res.setHeader('X-RateLimit-Remaining', Math.max(0, max - count).toString());
      res.setHeader('X-RateLimit-Reset', new Date(Date.now() + windowMs).toISOString());
      
      if (count > max) {
        res.status(429).json({
          error: 'Too many requests',
          retryAfter: Math.ceil(windowMs / 1000),
        });
        return;
      }
      
      next();
    } catch (error) {
      console.error('Rate limit error:', error);
      // Continue without rate limiting on error
      next();
    }
  };
}

/**
 * Cache statistics endpoint
 */
export async function getCacheStats(): Promise<any> {
  try {
    const metrics = redisCluster.getMetrics();
    const connectionInfo = await redisCluster.getConnectionInfo();
    
    return {
      metrics,
      connectionInfo,
      hitRate: metrics.hitRate.toFixed(2) + '%',
      avgResponseTime: metrics.avgResponseTime.toFixed(2) + 'ms',
      p95ResponseTime: metrics.p95ResponseTime.toFixed(2) + 'ms',
      p99ResponseTime: metrics.p99ResponseTime.toFixed(2) + 'ms',
      totalRequests: metrics.totalRequests,
      cacheSize: metrics.cacheSize,
      errors: metrics.errors,
    };
  } catch (error) {
    console.error('Error getting cache stats:', error);
    return null;
  }
}

// Export cache strategies and configs for external use
export { ROUTE_CACHE_CONFIGS, CACHE_CONFIG };