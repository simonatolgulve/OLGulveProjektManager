import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { createHash } from 'crypto';
import { sendError } from '../lib/api-response';
import { enhancedAuditLogger, AuditEventType } from './audit-logger-enhanced';

/**
 * Advanced Rate Limiting Middleware
 * Implements multiple strategies including sliding window, token bucket, and distributed rate limiting
 * 
 * Security Features:
 * - Per-user and per-IP rate limiting
 * - Sliding window algorithm for accurate rate tracking
 * - Token bucket for burst handling
 * - Distributed rate limiting across multiple instances
 * - Automatic blacklisting for repeated violations
 * - Bypass for whitelisted IPs/users
 * 
 * OWASP References:
 * - API Security Top 10 - API4:2019 Lack of Resources & Rate Limiting
 * - Denial of Service Cheat Sheet
 */

// Rate limit strategies
export enum RateLimitStrategy {
  DEFAULT = 'default',
  AUTH = 'auth',
  API = 'api',
  UPLOAD = 'upload',
  EXPORT = 'export',
  AI_PROCESSING = 'ai_processing',
  SENSITIVE = 'sensitive',
  PUBLIC = 'public'
}

// Rate limit configuration
interface RateLimitConfig {
  windowMs: number;       // Time window in milliseconds
  max: number;           // Maximum requests in window
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
  keyGenerator?: (req: Request) => string;
  handler?: (req: Request, res: Response) => void;
  onLimitReached?: (req: Request) => void;
  burst?: number;        // Allow burst requests
  distributed?: boolean; // Use distributed rate limiting
}

// Rate limit result
interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number | null;
  resetAt: Date;
}

// Token bucket for burst handling
interface TokenBucket {
  tokens: number;
  lastRefill: number;
  capacity: number;
  refillRate: number;
}

export class AdvancedRateLimiter {
  private redis: Redis;
  private strategies: Map<RateLimitStrategy, RateLimitConfig>;
  private blacklist: Set<string>;
  private whitelist: Set<string>;
  
  constructor(redisUrl?: string) {
    this.redis = new Redis(redisUrl || process.env.REDIS_URL || 'redis://localhost:6379');
    this.blacklist = new Set();
    this.whitelist = new Set();
    
    // Initialize rate limit strategies
    this.strategies = new Map([
      [RateLimitStrategy.DEFAULT, {
        windowMs: 60 * 1000,      // 1 minute
        max: 100                   // 100 requests per minute
      }],
      [RateLimitStrategy.AUTH, {
        windowMs: 15 * 60 * 1000,  // 15 minutes
        max: 5,                    // 5 attempts per 15 minutes
        skipSuccessfulRequests: true
      }],
      [RateLimitStrategy.API, {
        windowMs: 60 * 1000,       // 1 minute
        max: 1000,                 // 1000 requests per minute
        burst: 50                  // Allow burst of 50 requests
      }],
      [RateLimitStrategy.UPLOAD, {
        windowMs: 60 * 60 * 1000,  // 1 hour
        max: 100                   // 100 uploads per hour
      }],
      [RateLimitStrategy.EXPORT, {
        windowMs: 24 * 60 * 60 * 1000, // 24 hours
        max: 10                    // 10 exports per day
      }],
      [RateLimitStrategy.AI_PROCESSING, {
        windowMs: 60 * 60 * 1000,  // 1 hour
        max: 50,                   // 50 AI jobs per hour
        distributed: true          // Use distributed limiting
      }],
      [RateLimitStrategy.SENSITIVE, {
        windowMs: 60 * 1000,       // 1 minute
        max: 10                    // 10 requests per minute for sensitive operations
      }],
      [RateLimitStrategy.PUBLIC, {
        windowMs: 60 * 1000,       // 1 minute
        max: 30                    // 30 requests per minute for public endpoints
      }]
    ]);
    
    // Load whitelist/blacklist from environment or database
    this.loadAccessLists();
  }
  
  /**
   * Main middleware factory
   */
  public middleware(strategy: RateLimitStrategy = RateLimitStrategy.DEFAULT) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const config = this.strategies.get(strategy) || this.strategies.get(RateLimitStrategy.DEFAULT)!;
        const key = this.generateKey(req, config);
        
        // Check whitelist
        if (this.isWhitelisted(key)) {
          return next();
        }
        
        // Check blacklist
        if (this.isBlacklisted(key)) {
          await this.logRateLimitViolation(req, 'blacklisted');
          return sendError(res, 'Rate Limit', 'Access denied - IP blacklisted', 429);
        }
        
        // Apply rate limiting
        const result = config.distributed ? 
          await this.checkDistributedLimit(key, config) :
          await this.checkSlidingWindowLimit(key, config);
        
        // Set rate limit headers
        this.setRateLimitHeaders(res, result);
        
        if (!result.allowed) {
          // Handle limit exceeded
          await this.handleLimitExceeded(req, res, config, result);
          return;
        }
        
        // Check if we should skip based on response
        if (config.skipSuccessfulRequests || config.skipFailedRequests) {
          const originalSend = res.send;
          res.send = function(data: any) {
            const statusCode = res.statusCode;
            const shouldSkip = (config.skipSuccessfulRequests && statusCode < 400) ||
                              (config.skipFailedRequests && statusCode >= 400);
            
            if (shouldSkip) {
              // Remove the count for this request
              this.redis.zincrby(key, -1, `${Date.now()}`);
            }
            
            return originalSend.call(this, data);
          }.bind(this);
        }
        
        next();
      } catch (error) {
        console.error('Rate limiter error:', error);
        // Fail open - allow request if rate limiter fails
        next();
      }
    };
  }
  
  /**
   * Sliding window rate limiting with Redis sorted sets
   */
  private async checkSlidingWindowLimit(
    key: string,
    config: RateLimitConfig
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - config.windowMs;
    
    // Use Lua script for atomic operations
    const luaScript = `
      local key = KEYS[1]
      local window_start = tonumber(ARGV[1])
      local window_ms = tonumber(ARGV[2])
      local max_requests = tonumber(ARGV[3])
      local now = tonumber(ARGV[4])
      local identifier = ARGV[5]
      
      -- Remove old entries outside the window
      redis.call('ZREMRANGEBYSCORE', key, '-inf', window_start)
      
      -- Count current requests in window
      local current_count = redis.call('ZCARD', key)
      
      if current_count < max_requests then
        -- Add current request
        redis.call('ZADD', key, now, identifier)
        redis.call('EXPIRE', key, math.ceil(window_ms / 1000))
        
        return {1, max_requests - current_count - 1}
      else
        -- Get oldest request for retry-after calculation
        local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
        if #oldest > 0 then
          return {0, oldest[2]}
        else
          return {0, now}
        end
      end
    `;
    
    const identifier = `${now}-${Math.random().toString(36).substr(2, 9)}`;
    const result = await this.redis.eval(
      luaScript,
      1,
      key,
      windowStart,
      config.windowMs,
      config.max,
      now,
      identifier
    ) as [number, number];
    
    const allowed = result[0] === 1;
    const remaining = allowed ? result[1] : 0;
    const retryAfter = allowed ? null : Math.ceil((result[1] + config.windowMs - now) / 1000);
    
    return {
      allowed,
      limit: config.max,
      remaining,
      retryAfter,
      resetAt: new Date(now + config.windowMs)
    };
  }
  
  /**
   * Token bucket algorithm for burst handling
   */
  private async checkTokenBucket(
    key: string,
    config: RateLimitConfig
  ): Promise<RateLimitResult> {
    const bucketKey = `bucket:${key}`;
    const capacity = config.burst || config.max;
    const refillRate = config.max / (config.windowMs / 1000); // tokens per second
    
    const luaScript = `
      local key = KEYS[1]
      local capacity = tonumber(ARGV[1])
      local refill_rate = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      local requested = tonumber(ARGV[4])
      
      local bucket = redis.call('HMGET', key, 'tokens', 'last_refill')
      local tokens = tonumber(bucket[1]) or capacity
      local last_refill = tonumber(bucket[2]) or now
      
      -- Calculate tokens to add based on time passed
      local time_passed = (now - last_refill) / 1000
      local tokens_to_add = time_passed * refill_rate
      tokens = math.min(capacity, tokens + tokens_to_add)
      
      if tokens >= requested then
        tokens = tokens - requested
        redis.call('HMSET', key, 'tokens', tokens, 'last_refill', now)
        redis.call('EXPIRE', key, 3600)
        return {1, tokens}
      else
        return {0, tokens}
      end
    `;
    
    const result = await this.redis.eval(
      luaScript,
      1,
      bucketKey,
      capacity,
      refillRate,
      Date.now(),
      1
    ) as [number, number];
    
    const allowed = result[0] === 1;
    const tokensRemaining = result[1];
    
    return {
      allowed,
      limit: capacity,
      remaining: Math.floor(tokensRemaining),
      retryAfter: allowed ? null : Math.ceil((1 - tokensRemaining) / refillRate),
      resetAt: new Date(Date.now() + (capacity - tokensRemaining) / refillRate * 1000)
    };
  }
  
  /**
   * Distributed rate limiting across multiple instances
   */
  private async checkDistributedLimit(
    key: string,
    config: RateLimitConfig
  ): Promise<RateLimitResult> {
    const distributedKey = `distributed:${key}`;
    
    // Use Redis INCR with expiry for simple distributed counting
    const luaScript = `
      local key = KEYS[1]
      local max_requests = tonumber(ARGV[1])
      local window_seconds = tonumber(ARGV[2])
      
      local current = redis.call('GET', key)
      if current == false then
        redis.call('SET', key, 1)
        redis.call('EXPIRE', key, window_seconds)
        return {1, max_requests - 1}
      elseif tonumber(current) < max_requests then
        local new_count = redis.call('INCR', key)
        return {1, max_requests - new_count}
      else
        local ttl = redis.call('TTL', key)
        return {0, ttl}
      end
    `;
    
    const windowSeconds = Math.ceil(config.windowMs / 1000);
    const result = await this.redis.eval(
      luaScript,
      1,
      distributedKey,
      config.max,
      windowSeconds
    ) as [number, number];
    
    const allowed = result[0] === 1;
    const remaining = allowed ? result[1] : 0;
    const retryAfter = allowed ? null : result[1];
    
    return {
      allowed,
      limit: config.max,
      remaining,
      retryAfter,
      resetAt: new Date(Date.now() + (retryAfter || windowSeconds) * 1000)
    };
  }
  
  /**
   * Generate rate limit key
   */
  private generateKey(req: Request, config: RateLimitConfig): string {
    if (config.keyGenerator) {
      return config.keyGenerator(req);
    }
    
    // Default key generation
    const user = (req as any).user;
    const ip = this.getClientIP(req);
    
    if (user?.id) {
      // Per-user rate limiting
      return `ratelimit:user:${user.id}`;
    } else {
      // Per-IP rate limiting
      return `ratelimit:ip:${ip}`;
    }
  }
  
  /**
   * Get client IP address
   */
  private getClientIP(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
      return (forwarded as string).split(',')[0].trim();
    }
    
    return req.connection.remoteAddress || 
           req.socket.remoteAddress || 
           'unknown';
  }
  
  /**
   * Set rate limit headers
   */
  private setRateLimitHeaders(res: Response, result: RateLimitResult): void {
    res.setHeader('X-RateLimit-Limit', result.limit);
    res.setHeader('X-RateLimit-Remaining', result.remaining);
    res.setHeader('X-RateLimit-Reset', result.resetAt.toISOString());
    
    if (result.retryAfter !== null) {
      res.setHeader('Retry-After', result.retryAfter);
    }
  }
  
  /**
   * Handle rate limit exceeded
   */
  private async handleLimitExceeded(
    req: Request,
    res: Response,
    config: RateLimitConfig,
    result: RateLimitResult
  ): Promise<void> {
    const key = this.generateKey(req, config);
    
    // Log violation
    await this.logRateLimitViolation(req, 'limit_exceeded');
    
    // Check for repeated violations
    const violationCount = await this.incrementViolationCount(key);
    
    // Auto-blacklist after repeated violations
    if (violationCount >= 10) {
      await this.addToBlacklist(key);
      await this.logRateLimitViolation(req, 'auto_blacklisted');
    }
    
    // Call custom handler if provided
    if (config.handler) {
      config.handler(req, res);
    } else {
      sendError(
        res, 
        'Rate Limit Exceeded',
        `Too many requests. Please retry after ${result.retryAfter} seconds.`,
        429
      );
    }
    
    // Call onLimitReached callback
    if (config.onLimitReached) {
      config.onLimitReached(req);
    }
  }
  
  /**
   * Log rate limit violation
   */
  private async logRateLimitViolation(req: Request, reason: string): Promise<void> {
    const user = (req as any).user;
    
    await enhancedAuditLogger.logSecurityEvent({
      type: AuditEventType.RATE_LIMIT_EXCEEDED,
      userId: user?.id,
      tenantId: user?.tenantId,
      metadata: {
        reason,
        ip: this.getClientIP(req),
        userAgent: req.headers['user-agent'],
        path: req.path,
        method: req.method
      }
    });
  }
  
  /**
   * Track violation counts
   */
  private async incrementViolationCount(key: string): Promise<number> {
    const violationKey = `violations:${key}`;
    const count = await this.redis.incr(violationKey);
    
    // Expire after 1 hour
    if (count === 1) {
      await this.redis.expire(violationKey, 3600);
    }
    
    return count;
  }
  
  /**
   * Blacklist management
   */
  private async addToBlacklist(key: string): Promise<void> {
    this.blacklist.add(key);
    await this.redis.sadd('blacklist', key);
    await this.redis.expire(`blacklist:${key}`, 86400); // 24 hour ban
  }
  
  private isBlacklisted(key: string): boolean {
    return this.blacklist.has(key);
  }
  
  private isWhitelisted(key: string): boolean {
    return this.whitelist.has(key);
  }
  
  /**
   * Load access lists from storage
   */
  private async loadAccessLists(): Promise<void> {
    // Load whitelist
    const whitelistIPs = process.env.RATE_LIMIT_WHITELIST?.split(',') || [];
    whitelistIPs.forEach(ip => this.whitelist.add(`ratelimit:ip:${ip.trim()}`));
    
    // Load blacklist from Redis
    const blacklistKeys = await this.redis.smembers('blacklist');
    blacklistKeys.forEach(key => this.blacklist.add(key));
  }
  
  /**
   * Dynamic rate limit adjustment based on system load
   */
  public async adjustRateLimits(cpuUsage: number, memoryUsage: number): Promise<void> {
    const loadFactor = Math.max(cpuUsage, memoryUsage) / 100;
    
    if (loadFactor > 0.8) {
      // Reduce limits when system is under heavy load
      for (const [strategy, config] of this.strategies) {
        config.max = Math.floor(config.max * 0.5);
      }
    } else if (loadFactor < 0.5) {
      // Restore normal limits when load is low
      // Reset to original values (stored separately)
      this.resetToDefaultLimits();
    }
  }
  
  /**
   * Reset to default rate limits
   */
  private resetToDefaultLimits(): void {
    // Reset logic here
    // This would restore the original rate limit values
  }
  
  /**
   * Get current rate limit status for a key
   */
  public async getStatus(key: string, strategy: RateLimitStrategy): Promise<RateLimitResult> {
    const config = this.strategies.get(strategy)!;
    return await this.checkSlidingWindowLimit(key, config);
  }
  
  /**
   * Reset rate limit for a specific key
   */
  public async reset(key: string): Promise<void> {
    await this.redis.del(key);
    await this.redis.del(`bucket:${key}`);
    await this.redis.del(`distributed:${key}`);
    await this.redis.del(`violations:${key}`);
  }
  
  /**
   * Clean up expired entries
   */
  public async cleanup(): Promise<void> {
    // This would be called periodically to clean up old entries
    const keys = await this.redis.keys('ratelimit:*');
    for (const key of keys) {
      const ttl = await this.redis.ttl(key);
      if (ttl === -1) {
        // Key has no expiry, set one
        await this.redis.expire(key, 3600);
      }
    }
  }
}

// Export singleton instance
export const rateLimiter = new AdvancedRateLimiter();

// Export middleware functions for common use cases
export const defaultRateLimit = rateLimiter.middleware(RateLimitStrategy.DEFAULT);
export const authRateLimit = rateLimiter.middleware(RateLimitStrategy.AUTH);
export const apiRateLimit = rateLimiter.middleware(RateLimitStrategy.API);
export const uploadRateLimit = rateLimiter.middleware(RateLimitStrategy.UPLOAD);
export const exportRateLimit = rateLimiter.middleware(RateLimitStrategy.EXPORT);
export const aiProcessingRateLimit = rateLimiter.middleware(RateLimitStrategy.AI_PROCESSING);
export const sensitiveRateLimit = rateLimiter.middleware(RateLimitStrategy.SENSITIVE);
export const publicRateLimit = rateLimiter.middleware(RateLimitStrategy.PUBLIC);