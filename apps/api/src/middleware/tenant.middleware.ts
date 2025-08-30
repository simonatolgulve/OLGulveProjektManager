import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { verify } from 'jsonwebtoken';
import { TenantPrismaClient } from '../lib/tenant-prisma';
import { TenantService } from '../services/tenant.service';
import { logger } from '../lib/logger';

export interface TenantContext {
  tenantId: string;
  tenant?: {
    id: string;
    name: string;
    subdomain: string;
    plan: string;
    status: string;
    features: string[];
    limits: any;
  };
  userId?: string;
  userRole?: string;
  permissions?: string[];
}

export interface AuthenticatedRequest extends Request {
  tenant: TenantContext;
  user?: {
    id: string;
    email: string;
    role: string;
    tenantId: string;
  };
}

export class TenantMiddleware {
  private tenantService: TenantService;
  private prisma: PrismaClient;
  private tenantPrisma: TenantPrismaClient;

  constructor(
    tenantService: TenantService,
    prisma: PrismaClient,
    tenantPrisma: TenantPrismaClient
  ) {
    this.tenantService = tenantService;
    this.prisma = prisma;
    this.tenantPrisma = tenantPrisma;
  }

  /**
   * Extract tenant context from request
   * Priority: JWT token > subdomain > header > default
   */
  public extractTenant = async (
    req: AuthenticatedRequest, 
    res: Response, 
    next: NextFunction
  ): Promise<void> => {
    try {
      let tenantId: string | null = null;
      let extractionMethod = 'unknown';

      // 1. Try to extract from JWT token (highest priority)
      const token = this.extractToken(req);
      if (token) {
        try {
          const decoded = verify(token, process.env.JWT_SECRET!) as any;
          if (decoded.tenantId) {
            tenantId = decoded.tenantId;
            extractionMethod = 'jwt';
            req.user = {
              id: decoded.userId,
              email: decoded.email,
              role: decoded.role,
              tenantId: decoded.tenantId
            };
          }
        } catch (error) {
          logger.warn('Invalid JWT token', { error: error.message });
        }
      }

      // 2. Try to extract from subdomain
      if (!tenantId) {
        const subdomain = this.extractSubdomain(req);
        if (subdomain && subdomain !== 'www' && subdomain !== 'api') {
          const tenant = await this.tenantService.getTenantBySubdomain(subdomain);
          if (tenant) {
            tenantId = tenant.id;
            extractionMethod = 'subdomain';
          }
        }
      }

      // 3. Try to extract from X-Tenant-ID header
      if (!tenantId) {
        const headerTenantId = req.headers['x-tenant-id'] as string;
        if (headerTenantId) {
          tenantId = headerTenantId;
          extractionMethod = 'header';
        }
      }

      // 4. Development mode: use default tenant
      if (!tenantId && process.env.NODE_ENV === 'development') {
        tenantId = process.env.DEFAULT_TENANT_ID || '00000000-0000-0000-0000-000000000000';
        extractionMethod = 'development_default';
      }

      // If no tenant found and not in development mode, reject
      if (!tenantId) {
        return res.status(400).json({
          error: 'TENANT_NOT_FOUND',
          message: 'Tenant context is required. Provide tenant via JWT token, subdomain, or X-Tenant-ID header.'
        });
      }

      // Validate and load tenant
      const tenant = await this.tenantService.getTenant(tenantId);
      if (!tenant) {
        return res.status(404).json({
          error: 'TENANT_NOT_FOUND',
          message: 'Specified tenant does not exist.'
        });
      }

      // Check tenant status
      if (tenant.status !== 'active' && tenant.status !== 'trial') {
        return res.status(403).json({
          error: 'TENANT_SUSPENDED',
          message: `Tenant is ${tenant.status}. Please contact support.`
        });
      }

      // Set tenant context
      req.tenant = {
        tenantId: tenant.id,
        tenant: {
          id: tenant.id,
          name: tenant.name,
          subdomain: tenant.subdomain,
          plan: tenant.plan,
          status: tenant.status,
          features: tenant.features || [],
          limits: {
            max_users: tenant.max_users,
            max_projects: tenant.max_projects,
            max_storage_gb: tenant.max_storage_gb,
            max_api_calls_per_month: tenant.max_api_calls_per_month
          }
        },
        userId: req.user?.id,
        userRole: req.user?.role
      };

      // Set database tenant context
      await this.setDatabaseTenantContext(tenantId);

      // Log tenant access
      logger.info('Tenant context established', {
        tenantId,
        tenantName: tenant.name,
        extractionMethod,
        userId: req.user?.id,
        userAgent: req.get('User-Agent'),
        ip: this.getClientIP(req)
      });

      // Track API usage
      this.trackApiUsage(req, tenant.id).catch(error => {
        logger.error('Failed to track API usage', { error });
      });

      next();
    } catch (error) {
      logger.error('Tenant middleware error', { error: error.message, stack: error.stack });
      res.status(500).json({
        error: 'TENANT_MIDDLEWARE_ERROR',
        message: 'Failed to establish tenant context.'
      });
    }
  };

  /**
   * Validate tenant access for specific operations
   */
  public validateTenantAccess = (
    requiredFeatures: string[] = [],
    requiredPlan: string[] = ['basic', 'professional', 'enterprise']
  ) => {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.tenant) {
          return res.status(401).json({
            error: 'TENANT_CONTEXT_MISSING',
            message: 'Tenant context is required for this operation.'
          });
        }

        const { tenant } = req.tenant;

        // Check plan access
        if (!requiredPlan.includes(tenant.plan)) {
          return res.status(403).json({
            error: 'PLAN_UPGRADE_REQUIRED',
            message: `This feature requires a ${requiredPlan.join(' or ')} plan. Current plan: ${tenant.plan}.`
          });
        }

        // Check feature access
        if (requiredFeatures.length > 0) {
          const hasAllFeatures = requiredFeatures.every(feature => 
            tenant.features.includes(feature) || tenant.features.includes('all_features')
          );

          if (!hasAllFeatures) {
            return res.status(403).json({
              error: 'FEATURE_NOT_AVAILABLE',
              message: `Required features: ${requiredFeatures.join(', ')}. Contact support to enable these features.`
            });
          }
        }

        // Check quota limits for resource-intensive operations
        if (req.method === 'POST') {
          await this.checkResourceQuotas(req);
        }

        next();
      } catch (error) {
        logger.error('Tenant access validation error', { error: error.message });
        res.status(500).json({
          error: 'ACCESS_VALIDATION_ERROR',
          message: 'Failed to validate tenant access.'
        });
      }
    };
  };

  /**
   * Middleware for tenant switching (admin functionality)
   */
  public allowTenantSwitching = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // Only allow system admins to switch tenants
      if (!req.user || req.user.role !== 'SYSTEM_ADMIN') {
        return res.status(403).json({
          error: 'INSUFFICIENT_PERMISSIONS',
          message: 'Tenant switching is restricted to system administrators.'
        });
      }

      const targetTenantId = req.headers['x-switch-to-tenant'] as string;
      if (!targetTenantId) {
        return next();
      }

      // Validate target tenant
      const targetTenant = await this.tenantService.getTenant(targetTenantId);
      if (!targetTenant) {
        return res.status(404).json({
          error: 'TARGET_TENANT_NOT_FOUND',
          message: 'Target tenant for switching does not exist.'
        });
      }

      // Override tenant context
      req.tenant = {
        tenantId: targetTenant.id,
        tenant: {
          id: targetTenant.id,
          name: targetTenant.name,
          subdomain: targetTenant.subdomain,
          plan: targetTenant.plan,
          status: targetTenant.status,
          features: targetTenant.features || [],
          limits: {
            max_users: targetTenant.max_users,
            max_projects: targetTenant.max_projects,
            max_storage_gb: targetTenant.max_storage_gb,
            max_api_calls_per_month: targetTenant.max_api_calls_per_month
          }
        },
        userId: req.user.id,
        userRole: req.user.role
      };

      // Update database context
      await this.setDatabaseTenantContext(targetTenantId);

      // Log tenant switch
      logger.warn('Admin tenant switch', {
        adminId: req.user.id,
        originalTenantId: req.user.tenantId,
        targetTenantId: targetTenantId,
        ip: this.getClientIP(req)
      });

      next();
    } catch (error) {
      logger.error('Tenant switching error', { error: error.message });
      res.status(500).json({
        error: 'TENANT_SWITCH_ERROR',
        message: 'Failed to switch tenant context.'
      });
    }
  };

  /**
   * Extract JWT token from Authorization header
   */
  private extractToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    return authHeader.substring(7);
  }

  /**
   * Extract subdomain from request
   */
  private extractSubdomain(req: Request): string | null {
    const host = req.get('Host') || req.get('X-Forwarded-Host');
    if (!host) return null;

    const parts = host.split('.');
    if (parts.length < 2) return null;

    return parts[0].toLowerCase();
  }

  /**
   * Get client IP address
   */
  private getClientIP(req: Request): string {
    return (req.headers['x-forwarded-for'] as string)?.split(',')[0] ||
           req.headers['x-real-ip'] as string ||
           req.connection.remoteAddress ||
           req.socket.remoteAddress ||
           'unknown';
  }

  /**
   * Set tenant context in database connection
   */
  private async setDatabaseTenantContext(tenantId: string): Promise<void> {
    try {
      // Set tenant context for RLS
      await this.prisma.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;
    } catch (error) {
      logger.error('Failed to set database tenant context', { 
        tenantId, 
        error: error.message 
      });
      throw new Error('Database tenant context setup failed');
    }
  }

  /**
   * Check resource quotas for the tenant
   */
  private async checkResourceQuotas(req: AuthenticatedRequest): Promise<void> {
    const { tenant } = req.tenant;
    const endpoint = req.route?.path || req.path;

    // Define quota-sensitive endpoints
    const quotaEndpoints = {
      '/projects': 'max_projects',
      '/users': 'max_users',
      '/documents': 'max_storage_gb'
    };

    for (const [path, limitKey] of Object.entries(quotaEndpoints)) {
      if (endpoint.includes(path)) {
        const isAtLimit = await this.tenantService.checkQuotaLimit(
          tenant.id, 
          limitKey as keyof typeof tenant.limits
        );
        
        if (isAtLimit) {
          throw new Error(`Quota exceeded for ${limitKey}. Please upgrade your plan.`);
        }
      }
    }
  }

  /**
   * Track API usage for billing and monitoring
   */
  private async trackApiUsage(req: Request, tenantId: string): Promise<void> {
    try {
      const startTime = Date.now();
      
      // Track response time
      const originalSend = req.res!.send;
      req.res!.send = function(body: any) {
        const responseTime = Date.now() - startTime;
        
        // Fire and forget - don't block request
        setImmediate(async () => {
          try {
            await TenantMiddleware.recordApiUsage({
              tenantId,
              endpoint: req.route?.path || req.path,
              method: req.method,
              statusCode: req.res!.statusCode,
              responseTimeMs: responseTime,
              userId: (req as AuthenticatedRequest).user?.id,
              ipAddress: TenantMiddleware.getClientIP(req),
              userAgent: req.get('User-Agent')
            });
          } catch (error) {
            logger.error('Failed to record API usage', { error });
          }
        });

        return originalSend.call(this, body);
      };
    } catch (error) {
      // Don't block request for tracking failures
      logger.error('API usage tracking setup failed', { error });
    }
  }

  /**
   * Static method to record API usage (can be called from anywhere)
   */
  private static async recordApiUsage(usage: {
    tenantId: string;
    endpoint: string;
    method: string;
    statusCode: number;
    responseTimeMs: number;
    userId?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    try {
      const prisma = new PrismaClient();
      await prisma.$executeRaw`
        INSERT INTO "TenantApiUsage" (
          tenant_id, endpoint, method, status_code, 
          response_time_ms, user_id, ip_address, user_agent, timestamp
        ) VALUES (
          ${usage.tenantId}::uuid, 
          ${usage.endpoint}, 
          ${usage.method}, 
          ${usage.statusCode}, 
          ${usage.responseTimeMs},
          ${usage.userId ? usage.userId : null}::uuid,
          ${usage.ipAddress}::inet,
          ${usage.userAgent},
          NOW()
        )
      `;
      await prisma.$disconnect();
    } catch (error) {
      // Silent failure - don't break application
    }
  }

  /**
   * Static getter for client IP (utility function)
   */
  private static getClientIP(req: Request): string {
    return (req.headers['x-forwarded-for'] as string)?.split(',')[0] ||
           req.headers['x-real-ip'] as string ||
           req.connection.remoteAddress ||
           req.socket.remoteAddress ||
           'unknown';
  }

  /**
   * Middleware to enforce rate limiting per tenant
   */
  public rateLimitByTenant = (
    defaultLimit: number = 100, // requests per minute
    burstLimit: number = 20     // additional burst capacity
  ) => {
    const tenantLimits = new Map<string, {
      count: number;
      resetTime: number;
      burstCount: number;
    }>();

    return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.tenant) {
          return next(); // Skip if no tenant context
        }

        const tenantId = req.tenant.tenantId;
        const now = Date.now();
        const windowMs = 60 * 1000; // 1 minute
        
        // Get tenant-specific rate limit
        const tenantLimit = req.tenant.tenant.limits?.api_rate_limit || defaultLimit;
        
        // Get or initialize tenant limit tracking
        let limitData = tenantLimits.get(tenantId);
        if (!limitData || now > limitData.resetTime) {
          limitData = {
            count: 0,
            resetTime: now + windowMs,
            burstCount: 0
          };
          tenantLimits.set(tenantId, limitData);
        }

        // Check rate limit
        if (limitData.count >= tenantLimit) {
          // Check burst capacity
          if (limitData.burstCount >= burstLimit) {
            res.set({
              'X-RateLimit-Limit': tenantLimit.toString(),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': Math.ceil(limitData.resetTime / 1000).toString()
            });

            return res.status(429).json({
              error: 'RATE_LIMIT_EXCEEDED',
              message: `Rate limit exceeded. Limit: ${tenantLimit} requests per minute.`,
              retryAfter: Math.ceil((limitData.resetTime - now) / 1000)
            });
          } else {
            limitData.burstCount++;
          }
        }

        limitData.count++;

        // Set rate limit headers
        res.set({
          'X-RateLimit-Limit': tenantLimit.toString(),
          'X-RateLimit-Remaining': Math.max(0, tenantLimit - limitData.count).toString(),
          'X-RateLimit-Reset': Math.ceil(limitData.resetTime / 1000).toString()
        });

        next();
      } catch (error) {
        logger.error('Rate limiting error', { error: error.message });
        next(); // Don't block requests due to rate limiting errors
      }
    };
  };
}

export default TenantMiddleware;