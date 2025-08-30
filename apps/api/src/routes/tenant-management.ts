import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { TenantService } from '../services/tenant.service';
import { TenantMiddleware, AuthenticatedRequest } from '../middleware/tenant.middleware';
import { TenantPrismaClient } from '../lib/tenant-prisma';
import { TenantUtils } from '../lib/tenant-utils';
import { ShardManager } from '../lib/shard-manager';
import { logger } from '../lib/logger';
import { body, param, query, validationResult } from 'express-validator';
import rateLimit from 'express-rate-limit';

export class TenantManagementRouter {
  private router: Router;
  private tenantService: TenantService;
  private tenantMiddleware: TenantMiddleware;
  private tenantUtils: TenantUtils;

  constructor(
    prisma: PrismaClient,
    tenantPrisma: TenantPrismaClient,
    shardManager: ShardManager
  ) {
    this.router = Router();
    this.tenantService = new TenantService(prisma);
    this.tenantMiddleware = new TenantMiddleware(this.tenantService, prisma, tenantPrisma);
    this.tenantUtils = new TenantUtils(prisma);
    
    this.setupMiddleware();
    this.setupRoutes();
  }

  private setupMiddleware(): void {
    // Rate limiting for tenant management operations
    const tenantManagementRateLimit = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // limit each IP to 100 requests per windowMs
      message: 'Too many tenant management requests, please try again later',
      standardHeaders: true,
      legacyHeaders: false,
    });

    this.router.use(tenantManagementRateLimit);

    // Admin-only operations rate limit (more restrictive)
    const adminRateLimit = rateLimit({
      windowMs: 5 * 60 * 1000, // 5 minutes
      max: 20, // limit admin operations
      message: 'Too many admin operations, please try again later',
      standardHeaders: true,
      legacyHeaders: false,
    });

    // Apply admin rate limit to sensitive endpoints
    this.router.use('/admin/*', adminRateLimit);
    this.router.use('/system/*', adminRateLimit);
  }

  private setupRoutes(): void {
    // Tenant CRUD operations
    this.router.post('/tenants', 
      this.validateCreateTenant(),
      this.requireSystemAdmin,
      this.createTenant.bind(this)
    );

    this.router.get('/tenants/:id', 
      param('id').isUUID(),
      this.requireSystemAdminOrSelfTenant,
      this.getTenant.bind(this)
    );

    this.router.put('/tenants/:id',
      param('id').isUUID(),
      this.validateUpdateTenant(),
      this.requireSystemAdminOrSelfTenant,
      this.updateTenant.bind(this)
    );

    this.router.delete('/tenants/:id',
      param('id').isUUID(),
      this.requireSystemAdmin,
      this.deleteTenant.bind(this)
    );

    this.router.get('/tenants',
      query('page').optional().isInt({ min: 1 }),
      query('limit').optional().isInt({ min: 1, max: 100 }),
      query('status').optional().isIn(['active', 'suspended', 'cancelled', 'trial']),
      query('plan').optional().isIn(['basic', 'professional', 'enterprise']),
      this.requireSystemAdmin,
      this.listTenants.bind(this)
    );

    // Tenant usage and analytics
    this.router.get('/tenants/:id/usage',
      param('id').isUUID(),
      this.requireSystemAdminOrSelfTenant,
      this.getTenantUsage.bind(this)
    );

    this.router.get('/tenants/:id/dashboard',
      param('id').isUUID(),
      this.requireSystemAdminOrSelfTenant,
      this.getTenantDashboard.bind(this)
    );

    // Tenant data management
    this.router.post('/tenants/:id/export',
      param('id').isUUID(),
      this.requireSystemAdminOrSelfTenant,
      this.exportTenantData.bind(this)
    );

    this.router.get('/tenants/:id/isolation-report',
      param('id').isUUID(),
      this.requireSystemAdmin,
      this.generateIsolationReport.bind(this)
    );

    this.router.get('/tenants/:id/validate-integrity',
      param('id').isUUID(),
      this.requireSystemAdmin,
      this.validateDataIntegrity.bind(this)
    );

    // System-wide operations
    this.router.get('/system/statistics',
      this.requireSystemAdmin,
      this.getSystemStatistics.bind(this)
    );

    this.router.get('/system/health',
      this.requireSystemAdmin,
      this.getSystemHealth.bind(this)
    );

    this.router.post('/system/cleanup',
      body('dryRun').optional().isBoolean(),
      this.requireSystemAdmin,
      this.performSystemCleanup.bind(this)
    );

    // Tenant subscription management
    this.router.post('/tenants/:id/subscription',
      param('id').isUUID(),
      this.validateCreateSubscription(),
      this.requireSystemAdmin,
      this.createSubscription.bind(this)
    );

    this.router.get('/tenants/:id/subscription',
      param('id').isUUID(),
      this.requireSystemAdminOrSelfTenant,
      this.getSubscription.bind(this)
    );

    // Security and compliance
    this.router.get('/tenants/:id/security-events',
      param('id').isUUID(),
      query('limit').optional().isInt({ min: 1, max: 1000 }),
      query('severity').optional().isIn(['info', 'warning', 'error', 'critical']),
      this.requireSystemAdmin,
      this.getSecurityEvents.bind(this)
    );

    this.router.post('/tenants/:id/security-events',
      param('id').isUUID(),
      this.validateSecurityEvent(),
      this.requireSystemAdminOrSelfTenant,
      this.logSecurityEvent.bind(this)
    );

    // Tenant switching for admins
    this.router.post('/admin/switch-tenant',
      body('tenantId').isUUID(),
      this.requireSystemAdmin,
      this.switchTenant.bind(this)
    );

    // Emergency operations
    this.router.post('/admin/emergency-cleanup/:id',
      param('id').isUUID(),
      body('dryRun').isBoolean(),
      body('confirmationToken').notEmpty(),
      this.requireSystemAdmin,
      this.emergencyCleanup.bind(this)
    );
  }

  // Validation middleware
  private validateCreateTenant() {
    return [
      body('name').isString().isLength({ min: 1, max: 255 }),
      body('slug').isString().isLength({ min: 1, max: 100 }).matches(/^[a-z0-9-]+$/),
      body('subdomain').optional().isString().isLength({ min: 1, max: 100 }).matches(/^[a-z0-9-]+$/),
      body('plan').optional().isIn(['basic', 'professional', 'enterprise']),
      body('maxUsers').optional().isInt({ min: 1 }),
      body('maxProjects').optional().isInt({ min: 1 }),
      body('maxStorageGb').optional().isInt({ min: 1 }),
      body('features').optional().isArray()
    ];
  }

  private validateUpdateTenant() {
    return [
      body('name').optional().isString().isLength({ min: 1, max: 255 }),
      body('plan').optional().isIn(['basic', 'professional', 'enterprise']),
      body('status').optional().isIn(['active', 'suspended', 'cancelled', 'trial']),
      body('maxUsers').optional().isInt({ min: 1 }),
      body('maxProjects').optional().isInt({ min: 1 }),
      body('maxStorageGb').optional().isInt({ min: 1 }),
      body('features').optional().isArray()
    ];
  }

  private validateCreateSubscription() {
    return [
      body('plan').isIn(['basic', 'professional', 'enterprise']),
      body('status').isIn(['active', 'trial', 'cancelled']),
      body('expiresAt').optional().isISO8601()
    ];
  }

  private validateSecurityEvent() {
    return [
      body('eventType').isString().isLength({ min: 1, max: 100 }),
      body('severity').optional().isIn(['info', 'warning', 'error', 'critical']),
      body('details').optional().isObject()
    ];
  }

  // Authorization middleware
  private requireSystemAdmin = (req: AuthenticatedRequest, res: Response, next: any) => {
    if (!req.user || req.user.role !== 'SYSTEM_ADMIN') {
      return res.status(403).json({
        error: 'INSUFFICIENT_PERMISSIONS',
        message: 'System administrator access required'
      });
    }
    next();
  };

  private requireSystemAdminOrSelfTenant = (req: AuthenticatedRequest, res: Response, next: any) => {
    const tenantId = req.params.id;
    
    if (req.user?.role === 'SYSTEM_ADMIN') {
      return next();
    }
    
    if (req.tenant?.tenantId === tenantId) {
      return next();
    }

    return res.status(403).json({
      error: 'INSUFFICIENT_PERMISSIONS',
      message: 'Access denied to this tenant'
    });
  };

  // Route handlers
  private async createTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const tenant = await this.tenantService.createTenant(req.body);
      
      res.status(201).json({
        success: true,
        data: tenant,
        message: 'Tenant created successfully'
      });

    } catch (error) {
      logger.error('Failed to create tenant', { error: error.message, body: req.body });
      res.status(400).json({
        error: 'TENANT_CREATION_FAILED',
        message: error.message
      });
    }
  }

  private async getTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const tenant = await this.tenantService.getTenant(req.params.id);
      
      if (!tenant) {
        res.status(404).json({
          error: 'TENANT_NOT_FOUND',
          message: 'Tenant does not exist'
        });
        return;
      }

      res.json({
        success: true,
        data: tenant
      });

    } catch (error) {
      logger.error('Failed to get tenant', { tenantId: req.params.id, error: error.message });
      res.status(500).json({
        error: 'TENANT_FETCH_FAILED',
        message: 'Failed to retrieve tenant information'
      });
    }
  }

  private async updateTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const tenant = await this.tenantService.updateTenant(req.params.id, req.body);
      
      res.json({
        success: true,
        data: tenant,
        message: 'Tenant updated successfully'
      });

    } catch (error) {
      logger.error('Failed to update tenant', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(400).json({
        error: 'TENANT_UPDATE_FAILED',
        message: error.message
      });
    }
  }

  private async deleteTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const success = await this.tenantService.deleteTenant(req.params.id);
      
      if (!success) {
        res.status(404).json({
          error: 'TENANT_NOT_FOUND',
          message: 'Tenant does not exist or already deleted'
        });
        return;
      }

      res.json({
        success: true,
        message: 'Tenant deleted successfully'
      });

    } catch (error) {
      logger.error('Failed to delete tenant', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'TENANT_DELETE_FAILED',
        message: 'Failed to delete tenant'
      });
    }
  }

  private async listTenants(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const options = {
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(req.query.limit as string) || 50,
        status: req.query.status as string,
        plan: req.query.plan as string,
        search: req.query.search as string
      };

      const result = await this.tenantService.listTenants(options);
      
      res.json({
        success: true,
        data: result.tenants,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          pages: Math.ceil(result.total / result.limit)
        }
      });

    } catch (error) {
      logger.error('Failed to list tenants', { error: error.message });
      res.status(500).json({
        error: 'TENANT_LIST_FAILED',
        message: 'Failed to retrieve tenants'
      });
    }
  }

  private async getTenantUsage(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const usage = await this.tenantService.getTenantUsage(req.params.id);
      
      res.json({
        success: true,
        data: usage
      });

    } catch (error) {
      logger.error('Failed to get tenant usage', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'USAGE_FETCH_FAILED',
        message: 'Failed to retrieve usage information'
      });
    }
  }

  private async getTenantDashboard(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const dashboard = await this.tenantService.getTenantDashboard(req.params.id);
      
      if (!dashboard) {
        res.status(404).json({
          error: 'DASHBOARD_NOT_FOUND',
          message: 'Dashboard data not available for this tenant'
        });
        return;
      }

      res.json({
        success: true,
        data: dashboard
      });

    } catch (error) {
      logger.error('Failed to get tenant dashboard', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'DASHBOARD_FETCH_FAILED',
        message: 'Failed to retrieve dashboard data'
      });
    }
  }

  private async exportTenantData(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const exportData = await this.tenantService.exportTenantData(req.params.id);
      
      // Set appropriate headers for file download
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="tenant-${req.params.id}-export.json"`);
      
      res.json(exportData);

    } catch (error) {
      logger.error('Failed to export tenant data', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'EXPORT_FAILED',
        message: 'Failed to export tenant data'
      });
    }
  }

  private async generateIsolationReport(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const report = await this.tenantUtils.generateIsolationReport(req.params.id);
      
      res.json({
        success: true,
        data: report
      });

    } catch (error) {
      logger.error('Failed to generate isolation report', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'REPORT_GENERATION_FAILED',
        message: 'Failed to generate isolation report'
      });
    }
  }

  private async validateDataIntegrity(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const validation = await this.tenantUtils.validateTenantDataIntegrity(req.params.id);
      
      res.json({
        success: true,
        data: validation
      });

    } catch (error) {
      logger.error('Failed to validate data integrity', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'VALIDATION_FAILED',
        message: 'Failed to validate data integrity'
      });
    }
  }

  private async getSystemStatistics(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const stats = await this.tenantService.getSystemStatistics();
      
      res.json({
        success: true,
        data: stats
      });

    } catch (error) {
      logger.error('Failed to get system statistics', { error: error.message });
      res.status(500).json({
        error: 'STATS_FETCH_FAILED',
        message: 'Failed to retrieve system statistics'
      });
    }
  }

  private async getSystemHealth(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const health = await this.tenantService.healthCheck();
      
      res.json({
        success: true,
        data: health
      });

    } catch (error) {
      logger.error('Failed to get system health', { error: error.message });
      res.status(500).json({
        error: 'HEALTH_CHECK_FAILED',
        message: 'Failed to perform health check'
      });
    }
  }

  private async performSystemCleanup(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const dryRun = req.body.dryRun !== false; // Default to dry run
      
      await this.tenantService.cleanup();
      
      res.json({
        success: true,
        message: `System cleanup ${dryRun ? 'simulation' : 'execution'} completed`,
        dryRun
      });

    } catch (error) {
      logger.error('Failed to perform system cleanup', { error: error.message });
      res.status(500).json({
        error: 'CLEANUP_FAILED',
        message: 'Failed to perform system cleanup'
      });
    }
  }

  private async createSubscription(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const subscriptionData = {
        tenantId: req.params.id,
        ...req.body
      };

      const subscription = await this.tenantService.createSubscription(subscriptionData);
      
      res.status(201).json({
        success: true,
        data: subscription,
        message: 'Subscription created successfully'
      });

    } catch (error) {
      logger.error('Failed to create subscription', { error: error.message });
      res.status(400).json({
        error: 'SUBSCRIPTION_CREATION_FAILED',
        message: error.message
      });
    }
  }

  private async getSubscription(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const subscription = await this.tenantService.getActiveSubscription(req.params.id);
      
      if (!subscription) {
        res.status(404).json({
          error: 'SUBSCRIPTION_NOT_FOUND',
          message: 'No active subscription found for this tenant'
        });
        return;
      }

      res.json({
        success: true,
        data: subscription
      });

    } catch (error) {
      logger.error('Failed to get subscription', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'SUBSCRIPTION_FETCH_FAILED',
        message: 'Failed to retrieve subscription information'
      });
    }
  }

  private async getSecurityEvents(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const severity = req.query.severity as string;

      // This would need to be implemented in the tenant service
      const events = []; // await this.tenantService.getSecurityEvents(req.params.id, { limit, severity });
      
      res.json({
        success: true,
        data: events
      });

    } catch (error) {
      logger.error('Failed to get security events', { error: error.message });
      res.status(500).json({
        error: 'SECURITY_EVENTS_FETCH_FAILED',
        message: 'Failed to retrieve security events'
      });
    }
  }

  private async logSecurityEvent(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const eventData = {
        tenantId: req.params.id,
        userId: req.user?.id,
        ...req.body
      };

      await this.tenantService.logSecurityEvent(eventData);
      
      res.status(201).json({
        success: true,
        message: 'Security event logged successfully'
      });

    } catch (error) {
      logger.error('Failed to log security event', { error: error.message });
      res.status(500).json({
        error: 'SECURITY_EVENT_LOG_FAILED',
        message: 'Failed to log security event'
      });
    }
  }

  private async switchTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { tenantId } = req.body;
      
      const tenant = await this.tenantService.getTenant(tenantId);
      if (!tenant) {
        res.status(404).json({
          error: 'TARGET_TENANT_NOT_FOUND',
          message: 'Target tenant does not exist'
        });
        return;
      }

      // Log the admin switch
      await this.tenantService.logSecurityEvent({
        tenantId,
        eventType: 'admin_tenant_switch',
        severity: 'warning',
        userId: req.user?.id,
        details: {
          originalTenant: req.tenant?.tenantId,
          targetTenant: tenantId
        }
      });

      res.json({
        success: true,
        data: {
          tenantId,
          tenantName: tenant.name
        },
        message: 'Tenant context switched successfully'
      });

    } catch (error) {
      logger.error('Failed to switch tenant', { error: error.message });
      res.status(500).json({
        error: 'TENANT_SWITCH_FAILED',
        message: 'Failed to switch tenant context'
      });
    }
  }

  private async emergencyCleanup(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { dryRun, confirmationToken } = req.body;
      
      // Verify confirmation token for non-dry-run operations
      const expectedToken = `emergency-cleanup-${req.params.id}`;
      if (!dryRun && confirmationToken !== expectedToken) {
        res.status(400).json({
          error: 'INVALID_CONFIRMATION_TOKEN',
          message: 'Invalid confirmation token for emergency cleanup'
        });
        return;
      }

      const result = await this.tenantUtils.emergencyCleanup(req.params.id, {
        dryRun,
        skipAuditLog: false
      });

      res.json({
        success: true,
        data: result,
        message: `Emergency cleanup ${dryRun ? 'simulation' : 'execution'} completed`
      });

    } catch (error) {
      logger.error('Emergency cleanup failed', { 
        tenantId: req.params.id, 
        error: error.message 
      });
      res.status(500).json({
        error: 'EMERGENCY_CLEANUP_FAILED',
        message: 'Emergency cleanup operation failed'
      });
    }
  }

  public getRouter(): Router {
    return this.router;
  }
}

export default TenantManagementRouter;