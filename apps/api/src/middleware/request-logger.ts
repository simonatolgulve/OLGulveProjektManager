import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logApiRequest, LogContext, contextualLogger } from '../services/logger';

// Extend Express Request to include correlation ID and timing
declare global {
  namespace Express {
    interface Request {
      correlationId: string;
      startTime: number;
      context: LogContext;
    }
  }
}

/**
 * Middleware to add correlation ID and request context
 */
export const correlationIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Generate or use existing correlation ID
  req.correlationId = 
    (req.headers['x-correlation-id'] as string) ||
    (req.headers['x-request-id'] as string) ||
    uuidv4();
  
  // Set correlation ID in response header
  res.setHeader('X-Correlation-ID', req.correlationId);
  
  // Create request context
  req.context = {
    correlationId: req.correlationId,
    requestId: req.correlationId,
    ipAddress: req.ip || req.connection.remoteAddress,
    userAgent: req.get('User-Agent'),
    method: req.method,
    url: req.originalUrl || req.url,
  };
  
  // Add user context if available (after authentication middleware)
  if (req.user) {
    req.context.userId = req.user.id;
    req.context.userRole = req.user.role;
  }
  
  next();
};

/**
 * Enhanced request logger middleware with structured logging
 */
export const requestLoggerMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  req.startTime = Date.now();
  
  // Log request start
  contextualLogger.withContext(req.context).http('Request started', {
    method: req.method,
    url: req.originalUrl || req.url,
    query: Object.keys(req.query).length > 0 ? req.query : undefined,
    headers: {
      'content-type': req.get('Content-Type'),
      'accept': req.get('Accept'),
      'authorization': req.get('Authorization') ? '[REDACTED]' : undefined,
    },
    body: shouldLogBody(req) ? sanitizeBody(req.body) : '[BODY_OMITTED]',
  });
  
  // Capture the original end method
  const originalEnd = res.end;
  
  // Override res.end to log response
  res.end = function(this: Response, chunk?: any, encoding?: any): void {
    const duration = Date.now() - req.startTime;
    
    // Log API request completion
    logApiRequest(
      req.method,
      req.originalUrl || req.url,
      res.statusCode,
      duration,
      req.context
    );
    
    // Log detailed response information
    const responseSize = res.get('Content-Length') || 
      (chunk ? Buffer.byteLength(chunk, encoding) : 0);
    
    const logLevel = res.statusCode >= 400 ? 'warn' : 'info';
    
    contextualLogger.withContext(req.context)[logLevel]('Request completed', {
      method: req.method,
      url: req.originalUrl || req.url,
      statusCode: res.statusCode,
      duration,
      responseSize,
      headers: {
        'content-type': res.get('Content-Type'),
        'cache-control': res.get('Cache-Control'),
      },
    });
    
    // Call the original end method
    originalEnd.call(this, chunk, encoding);
  };
  
  next();
};

/**
 * Middleware to add user context after authentication
 */
export const userContextMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user && req.context) {
    req.context.userId = req.user.id;
    req.context.userRole = req.user.role;
  }
  
  next();
};

/**
 * Error request logger - logs requests that result in errors
 */
export const errorRequestLogger = (
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const duration = req.startTime ? Date.now() - req.startTime : 0;
  
  contextualLogger.withContext(req.context).error('Request failed', {
    error: error.message,
    stack: error.stack,
    method: req.method,
    url: req.originalUrl || req.url,
    duration,
    query: req.query,
    body: shouldLogBody(req) ? sanitizeBody(req.body) : '[BODY_OMITTED]',
    headers: sanitizeHeaders(req.headers),
  });
  
  next(error);
};

/**
 * Determines if request body should be logged
 */
function shouldLogBody(req: Request): boolean {
  const contentType = req.get('Content-Type') || '';
  
  // Don't log file uploads or binary data
  if (contentType.includes('multipart/form-data') ||
      contentType.includes('application/octet-stream') ||
      contentType.includes('image/') ||
      contentType.includes('video/') ||
      contentType.includes('audio/')) {
    return false;
  }
  
  // Don't log sensitive endpoints
  const sensitiveEndpoints = ['/auth/login', '/auth/register', '/users/change-password'];
  if (sensitiveEndpoints.some(endpoint => req.originalUrl?.includes(endpoint))) {
    return false;
  }
  
  return true;
}

/**
 * Sanitizes request body for logging (removes sensitive fields)
 */
function sanitizeBody(body: any): any {
  if (!body || typeof body !== 'object') {
    return body;
  }
  
  const sensitiveFields = [
    'password', 'token', 'secret', 'key', 'authorization',
    'currentPassword', 'newPassword', 'confirmPassword',
    'accessToken', 'refreshToken', 'apiKey', 'privateKey'
  ];
  
  const sanitized = { ...body };
  
  for (const field of sensitiveFields) {
    if (field in sanitized) {
      sanitized[field] = '[REDACTED]';
    }
  }
  
  // Handle nested objects
  for (const [key, value] of Object.entries(sanitized)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeBody(value);
    }
  }
  
  return sanitized;
}

/**
 * Sanitizes request headers for logging
 */
function sanitizeHeaders(headers: any): any {
  const sanitized = { ...headers };
  
  const sensitiveHeaders = [
    'authorization', 'x-api-key', 'x-access-token',
    'cookie', 'set-cookie', 'x-auth-token'
  ];
  
  for (const header of sensitiveHeaders) {
    if (header in sanitized) {
      sanitized[header] = '[REDACTED]';
    }
  }
  
  return sanitized;
}

/**
 * Performance monitoring middleware
 */
export const performanceMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const startTime = process.hrtime.bigint();
  
  res.on('finish', () => {
    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds
    
    // Log slow requests (>1000ms)
    if (duration > 1000) {
      contextualLogger.withContext(req.context).warn('Slow request detected', {
        method: req.method,
        url: req.originalUrl || req.url,
        duration,
        statusCode: res.statusCode,
        performanceIssue: true,
      });
    }
    
    // Log performance metrics
    const responseSize = parseInt(res.get('Content-Length') || '0');
    
    contextualLogger.withContext(req.context).debug('Performance metrics', {
      method: req.method,
      url: req.originalUrl || req.url,
      duration,
      responseSize,
      statusCode: res.statusCode,
      performanceMetric: true,
    });
  });
  
  next();
};

/**
 * Rate limiting logger middleware
 */
export const rateLimitLogger = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Check for rate limit headers
  const limit = res.get('X-RateLimit-Limit');
  const remaining = res.get('X-RateLimit-Remaining');
  const reset = res.get('X-RateLimit-Reset');
  
  if (limit && remaining) {
    const remainingNum = parseInt(remaining);
    const limitNum = parseInt(limit);
    
    // Log when approaching rate limit (90% used)
    if (remainingNum <= limitNum * 0.1) {
      contextualLogger.withContext(req.context).warn('Rate limit approaching', {
        limit: limitNum,
        remaining: remainingNum,
        reset,
        ipAddress: req.ip,
        rateLimitWarning: true,
      });
    }
  }
  
  next();
};

/**
 * Security event logger middleware
 */
export const securityEventLogger = (
  eventType: 'suspicious_activity' | 'failed_auth' | 'access_denied' | 'data_breach_attempt',
  severity: 'low' | 'medium' | 'high' | 'critical' = 'medium'
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    contextualLogger.withContext(req.context).error(`Security Event: ${eventType}`, {
      eventType,
      severity,
      method: req.method,
      url: req.originalUrl || req.url,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      timestamp: new Date().toISOString(),
      securityEvent: true,
    });
    
    next();
  };
};

/**
 * Business event logger middleware
 */
export const businessEventLogger = (
  eventType: string,
  details: any = {}
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    contextualLogger.withContext(req.context).info(`Business Event: ${eventType}`, {
      eventType,
      ...details,
      timestamp: new Date().toISOString(),
      businessEvent: true,
    });
    
    next();
  };
};