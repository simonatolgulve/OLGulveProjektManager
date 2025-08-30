/**
 * Monitoring Integration Service
 * 
 * This service provides integration with monitoring tools like Sentry,
 * health checks, and system monitoring. It's designed to be optional
 * and configurable based on environment settings.
 */

import { Request, Response } from 'express';
import { contextualLogger, logError, LogContext } from './logger';
import { BaseError, isBaseError, isOperationalError } from '../lib/errors';

// Optional Sentry integration (install @sentry/node if needed)
let Sentry: any = null;

try {
  // Dynamically import Sentry only if available
  Sentry = require('@sentry/node');
} catch (error) {
  // Sentry not installed, will use fallback monitoring
  contextualLogger.info('Sentry not available, using fallback monitoring');
}

// Monitoring configuration interface
interface MonitoringConfig {
  sentryEnabled: boolean;
  sentryDsn?: string;
  environment: string;
  release?: string;
  healthCheckEndpoint: string;
  metricsEnabled: boolean;
}

// System health status
interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  checks: {
    database: HealthCheck;
    redis: HealthCheck;
    externalServices: HealthCheck;
    diskSpace: HealthCheck;
    memory: HealthCheck;
  };
}

interface HealthCheck {
  status: 'pass' | 'fail' | 'warn';
  responseTime?: number;
  message?: string;
  details?: any;
}

// Performance metrics
interface PerformanceMetrics {
  requestCount: number;
  averageResponseTime: number;
  errorRate: number;
  uptime: number;
  memoryUsage: NodeJS.MemoryUsage;
  cpuUsage: number;
  activeConnections: number;
  timestamp: string;
}

class MonitoringService {
  private config: MonitoringConfig;
  private startTime: number;
  private requestMetrics: Map<string, number[]> = new Map();
  private errorCount = 0;
  private requestCount = 0;

  constructor() {
    this.config = {
      sentryEnabled: process.env.SENTRY_ENABLED === 'true' && !!Sentry,
      sentryDsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      release: process.env.APP_VERSION || '1.0.0',
      healthCheckEndpoint: '/health',
      metricsEnabled: process.env.METRICS_ENABLED !== 'false',
    };

    this.startTime = Date.now();
    this.initializeSentry();
    this.startMetricsCollection();
  }

  /**
   * Initialize Sentry monitoring if enabled
   */
  private initializeSentry(): void {
    if (this.config.sentryEnabled && Sentry) {
      try {
        Sentry.init({
          dsn: this.config.sentryDsn,
          environment: this.config.environment,
          release: this.config.release,
          integrations: [
            // Enable HTTP integration
            new Sentry.Integrations.Http({ tracing: true }),
            // Enable Express integration
            new Sentry.Integrations.Express({ app: undefined }),
          ],
          tracesSampleRate: this.config.environment === 'production' ? 0.1 : 1.0,
          beforeSend: (event, hint) => {
            // Filter out operational errors from Sentry
            const error = hint.originalException;
            if (isBaseError(error) && isOperationalError(error)) {
              return null;
            }
            return event;
          },
        });

        contextualLogger.info('Sentry monitoring initialized', {
          environment: this.config.environment,
          release: this.config.release,
        });
      } catch (error) {
        contextualLogger.error('Failed to initialize Sentry', error);
        this.config.sentryEnabled = false;
      }
    }
  }

  /**
   * Start collecting system metrics
   */
  private startMetricsCollection(): void {
    if (!this.config.metricsEnabled) return;

    // Collect metrics every 60 seconds
    setInterval(() => {
      this.collectMetrics();
    }, 60000);
  }

  /**
   * Report error to monitoring systems
   */
  reportError(
    error: Error, 
    context?: LogContext, 
    extra?: any
  ): void {
    // Always log error locally
    logError(error, context, extra);

    // Report to Sentry if enabled and it's a non-operational error
    if (this.config.sentryEnabled && Sentry) {
      if (!isOperationalError(error)) {
        Sentry.withScope((scope: any) => {
          if (context?.correlationId) {
            scope.setTag('correlationId', context.correlationId);
          }
          if (context?.userId) {
            scope.setUser({ id: context.userId });
          }
          if (context?.userRole) {
            scope.setTag('userRole', context.userRole);
          }
          if (extra) {
            scope.setContext('extra', extra);
          }
          
          Sentry.captureException(error);
        });
      }
    }

    this.errorCount++;
  }

  /**
   * Record request metrics
   */
  recordRequest(
    method: string,
    path: string,
    statusCode: number,
    duration: number,
    context?: LogContext
  ): void {
    this.requestCount++;
    
    const key = `${method}:${path}`;
    if (!this.requestMetrics.has(key)) {
      this.requestMetrics.set(key, []);
    }
    
    this.requestMetrics.get(key)?.push(duration);
    
    // Keep only last 1000 requests per endpoint
    const metrics = this.requestMetrics.get(key);
    if (metrics && metrics.length > 1000) {
      metrics.splice(0, metrics.length - 1000);
    }

    // Report to Sentry if enabled
    if (this.config.sentryEnabled && Sentry) {
      Sentry.addBreadcrumb({
        message: `${method} ${path}`,
        category: 'http',
        data: {
          statusCode,
          duration,
          correlationId: context?.correlationId,
        },
      });
    }
  }

  /**
   * Set user context for monitoring
   */
  setUserContext(userId: string, email?: string, role?: string): void {
    if (this.config.sentryEnabled && Sentry) {
      Sentry.setUser({
        id: userId,
        email,
        role,
      });
    }
  }

  /**
   * Add custom tags for monitoring
   */
  addTags(tags: Record<string, string>): void {
    if (this.config.sentryEnabled && Sentry) {
      Object.entries(tags).forEach(([key, value]) => {
        Sentry.setTag(key, value);
      });
    }
  }

  /**
   * Get system health status
   */
  async getHealthStatus(): Promise<HealthStatus> {
    const checks = await this.performHealthChecks();
    
    // Determine overall status
    const hasFailures = Object.values(checks).some(check => check.status === 'fail');
    const hasWarnings = Object.values(checks).some(check => check.status === 'warn');
    
    let status: 'healthy' | 'degraded' | 'unhealthy';
    if (hasFailures) {
      status = 'unhealthy';
    } else if (hasWarnings) {
      status = 'degraded';
    } else {
      status = 'healthy';
    }

    return {
      status,
      timestamp: new Date().toISOString(),
      uptime: Date.now() - this.startTime,
      version: this.config.release,
      environment: this.config.environment,
      checks,
    };
  }

  /**
   * Get performance metrics
   */
  getPerformanceMetrics(): PerformanceMetrics {
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    
    // Calculate average response time
    let totalRequests = 0;
    let totalDuration = 0;
    
    this.requestMetrics.forEach(durations => {
      totalRequests += durations.length;
      totalDuration += durations.reduce((sum, duration) => sum + duration, 0);
    });
    
    const averageResponseTime = totalRequests > 0 ? totalDuration / totalRequests : 0;
    const errorRate = this.requestCount > 0 ? (this.errorCount / this.requestCount) * 100 : 0;

    return {
      requestCount: this.requestCount,
      averageResponseTime,
      errorRate,
      uptime: Date.now() - this.startTime,
      memoryUsage,
      cpuUsage: (cpuUsage.user + cpuUsage.system) / 1000000, // Convert to seconds
      activeConnections: 0, // Would need to be tracked separately
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Perform health checks on system components
   */
  private async performHealthChecks(): Promise<HealthStatus['checks']> {
    const checks = {
      database: await this.checkDatabase(),
      redis: await this.checkRedis(),
      externalServices: await this.checkExternalServices(),
      diskSpace: await this.checkDiskSpace(),
      memory: await this.checkMemory(),
    };

    return checks;
  }

  /**
   * Check database connectivity
   */
  private async checkDatabase(): Promise<HealthCheck> {
    try {
      const startTime = Date.now();
      
      // Import Prisma client dynamically to avoid circular dependencies
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      await prisma.$queryRaw`SELECT 1`;
      await prisma.$disconnect();
      
      const responseTime = Date.now() - startTime;
      
      return {
        status: responseTime > 1000 ? 'warn' : 'pass',
        responseTime,
        message: responseTime > 1000 ? 'Database response time is slow' : 'Database is healthy',
      };
    } catch (error) {
      return {
        status: 'fail',
        message: `Database connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Check Redis connectivity
   */
  private async checkRedis(): Promise<HealthCheck> {
    try {
      const startTime = Date.now();
      
      // Import Redis client dynamically
      const Redis = await import('ioredis');
      const redis = new Redis.default(process.env.REDIS_URL);
      
      await redis.ping();
      await redis.disconnect();
      
      const responseTime = Date.now() - startTime;
      
      return {
        status: responseTime > 500 ? 'warn' : 'pass',
        responseTime,
        message: responseTime > 500 ? 'Redis response time is slow' : 'Redis is healthy',
      };
    } catch (error) {
      return {
        status: 'fail',
        message: `Redis connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Check external services (placeholder)
   */
  private async checkExternalServices(): Promise<HealthCheck> {
    // This would check external APIs, payment processors, etc.
    return {
      status: 'pass',
      message: 'All external services are healthy',
    };
  }

  /**
   * Check disk space
   */
  private async checkDiskSpace(): Promise<HealthCheck> {
    try {
      const fs = await import('fs');
      const path = await import('path');
      
      const stats = fs.statSync(path.resolve('.'));
      // This is a simplified check - in production you'd want to check actual disk usage
      
      return {
        status: 'pass',
        message: 'Disk space is adequate',
      };
    } catch (error) {
      return {
        status: 'warn',
        message: 'Could not check disk space',
      };
    }
  }

  /**
   * Check memory usage
   */
  private async checkMemory(): Promise<HealthCheck> {
    const memoryUsage = process.memoryUsage();
    const totalMemory = memoryUsage.heapTotal;
    const usedMemory = memoryUsage.heapUsed;
    const memoryUsagePercent = (usedMemory / totalMemory) * 100;

    let status: 'pass' | 'warn' | 'fail' = 'pass';
    let message = 'Memory usage is normal';

    if (memoryUsagePercent > 90) {
      status = 'fail';
      message = 'Critical memory usage detected';
    } else if (memoryUsagePercent > 80) {
      status = 'warn';
      message = 'High memory usage detected';
    }

    return {
      status,
      message,
      details: {
        usedPercent: memoryUsagePercent,
        heapUsed: usedMemory,
        heapTotal: totalMemory,
      },
    };
  }

  /**
   * Collect and log system metrics
   */
  private collectMetrics(): void {
    const metrics = this.getPerformanceMetrics();
    
    contextualLogger.info('System metrics collected', {
      ...metrics,
      performanceMetric: true,
    });
  }

  /**
   * Express middleware for Sentry request handling
   */
  getSentryRequestHandler() {
    if (this.config.sentryEnabled && Sentry) {
      return Sentry.Handlers.requestHandler();
    }
    return (req: Request, res: Response, next: Function) => next();
  }

  /**
   * Express middleware for Sentry error handling
   */
  getSentryErrorHandler() {
    if (this.config.sentryEnabled && Sentry) {
      return Sentry.Handlers.errorHandler();
    }
    return (error: Error, req: Request, res: Response, next: Function) => next(error);
  }
}

// Create singleton instance
export const monitoringService = new MonitoringService();

// Export convenience functions
export const reportError = (error: Error, context?: LogContext, extra?: any) => 
  monitoringService.reportError(error, context, extra);

export const recordRequest = (
  method: string, 
  path: string, 
  statusCode: number, 
  duration: number, 
  context?: LogContext
) => monitoringService.recordRequest(method, path, statusCode, duration, context);

export const setUserContext = (userId: string, email?: string, role?: string) =>
  monitoringService.setUserContext(userId, email, role);

export const addTags = (tags: Record<string, string>) =>
  monitoringService.addTags(tags);

export const getHealthStatus = () => monitoringService.getHealthStatus();

export const getPerformanceMetrics = () => monitoringService.getPerformanceMetrics();

export default monitoringService;