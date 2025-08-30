import rateLimit, { Options } from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { Request, Response } from 'express';
import Redis from 'ioredis';

// Initialize Redis client for rate limiting
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Helper function to extract IP address
const getIP = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0];
    return ip.trim();
  }
  return req.socket.remoteAddress || 'unknown';
};

// Standard rate limit for general API endpoints
export const generalRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:general:',
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Strict rate limit for sensitive operations (login, password reset, etc.)
export const sensitiveOperationsRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:sensitive:',
  }),
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 5, // limit each IP to 5 attempts per 5 minutes
  message: {
    error: 'Too many sensitive operation attempts from this IP, please try again later.',
    retryAfter: '5 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Customer-specific rate limit for authenticated customer operations
export const customerOperationsRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:customer:',
  }),
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 30, // limit each customer to 30 requests per minute
  message: {
    error: 'Too many requests, please slow down.',
    retryAfter: '1 minute'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    // Use customer ID if authenticated, otherwise fall back to IP
    const customer = (req as any).customer;
    return customer ? `customer:${customer.id}` : `ip:${getIP(req)}`;
  },
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Message sending rate limit
export const messageSendingRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:messages:',
  }),
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 10, // limit to 10 messages per 10 minutes per customer
  message: {
    error: 'Too many messages sent, please wait before sending another message.',
    retryAfter: '10 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const customer = (req as any).customer;
    return customer ? `${customer.id}` : getIP(req);
  },
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// File download rate limit
export const fileDownloadRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:downloads:',
  }),
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 20, // limit to 20 downloads per 5 minutes per customer
  message: {
    error: 'Download limit exceeded, please wait before downloading more files.',
    retryAfter: '5 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const customer = (req as any).customer;
    return customer ? `${customer.id}` : getIP(req);
  },
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Password reset specific rate limit
export const passwordResetRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:pwreset:',
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3, // limit to 3 password reset attempts per 15 minutes per IP/email
  message: {
    error: 'Too many password reset attempts, please try again later.',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    // Use email from request body if available, otherwise IP
    const email = req.body?.email;
    return email ? email : getIP(req);
  },
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Email verification rate limit
export const emailVerificationRateLimit = rateLimit({
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(...args),
    prefix: 'rl:verify:',
  }),
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 5, // limit to 5 verification attempts per 5 minutes per email
  message: {
    error: 'Too many verification attempts, please try again later.',
    retryAfter: '5 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const email = req.body?.email;
    return email ? email : getIP(req);
  },
  skipFailedRequests: false,
  skipSuccessfulRequests: false
});

// Custom rate limit creator for specific use cases
export const createCustomRateLimit = (options: {
  windowMs: number;
  max: number;
  message: string;
  keyPrefix?: string;
}) => {
  return rateLimit({
    store: new RedisStore({
      sendCommand: (...args: string[]) => redis.call(...args),
      prefix: `rl:${options.keyPrefix || 'custom'}:`,
    }),
    windowMs: options.windowMs,
    max: options.max,
    message: {
      error: options.message,
      retryAfter: Math.ceil(options.windowMs / 60000) + ' minutes'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => {
      const customer = (req as any).customer;
      return customer ? customer.id : getIP(req);
    },
    skipFailedRequests: false,
    skipSuccessfulRequests: false
  });
};

// Middleware to log rate limit hits for monitoring
export const rateLimitLogger = (req: Request, res: Response, next: any) => {
  const originalJson = res.json;
  
  res.json = function(data: any) {
    // If this is a rate limit response, log it
    if (data?.error && data.error.includes('Too many')) {
      console.warn('[RATE_LIMIT] Rate limit hit:', {
        ip: req.ip,
        path: req.path,
        method: req.method,
        userAgent: req.get('User-Agent'),
        customer: (req as any).customer?.id,
        timestamp: new Date().toISOString()
      });
    }
    
    return originalJson.call(this, data);
  };
  
  next();
};

// Advanced rate limiting with sliding window
export const createSlidingWindowRateLimit = (options: {
  windowMs: number;
  max: number;
  message: string;
  keyPrefix: string;
}) => {
  return async (req: Request, res: Response, next: any) => {
    try {
      const customer = (req as any).customer;
      const key = customer ? `${options.keyPrefix}:${customer.id}` : `${options.keyPrefix}:${getIP(req)}`;
      
      const now = Date.now();
      const windowStart = now - options.windowMs;
      
      // Remove old entries and count current requests
      await redis.zremrangebyscore(key, '-inf', windowStart);
      const currentCount = await redis.zcard(key);
      
      if (currentCount >= options.max) {
        return res.status(429).json({
          error: options.message,
          retryAfter: Math.ceil(options.windowMs / 1000) + ' seconds'
        });
      }
      
      // Add current request
      await redis.zadd(key, now, `${now}:${Math.random()}`);
      await redis.expire(key, Math.ceil(options.windowMs / 1000));
      
      next();
    } catch (error) {
      console.error('Rate limit error:', error);
      // On error, allow the request to proceed
      next();
    }
  };
};

export default {
  generalRateLimit,
  sensitiveOperationsRateLimit,
  customerOperationsRateLimit,
  messageSendingRateLimit,
  fileDownloadRateLimit,
  passwordResetRateLimit,
  emailVerificationRateLimit,
  createCustomRateLimit,
  rateLimitLogger,
  createSlidingWindowRateLimit
};