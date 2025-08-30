import { PrismaClient } from '@prisma/client';
import { EventEmitter } from 'events';
import { logger } from '../lib/logger';
import { createHash } from 'crypto';

export interface TenantCreateData {
  name: string;
  subdomain?: string;
  slug: string;
  plan?: string;
  maxUsers?: number;
  maxProjects?: number;
  maxStorageGb?: number;
  maxApiCallsPerMonth?: number;
  features?: string[];
  settings?: any;
}

export interface TenantUpdateData {
  name?: string;
  subdomain?: string;
  plan?: string;
  status?: 'active' | 'suspended' | 'cancelled' | 'trial';
  maxUsers?: number;
  maxProjects?: number;
  maxStorageGb?: number;
  maxApiCallsPerMonth?: number;
  features?: string[];
  settings?: any;
  suspendedAt?: Date | null;
  trialEndsAt?: Date | null;
}

export interface TenantUsageMetrics {
  users: number;
  projects: number;
  documents: number;
  leads: number;
  apiCallsThisMonth: number;
  storageUsedGb: number;
}

export interface TenantSubscription {
  id: string;
  tenantId: string;
  plan: string;
  status: string;
  startedAt: Date;
  expiresAt?: Date | null;
  cancelledAt?: Date | null;
  limits: any;
}

export class TenantService extends EventEmitter {
  private prisma: PrismaClient;
  private planLimits: Map<string, any>;

  constructor(prisma: PrismaClient) {
    super();
    this.prisma = prisma;
    this.setupPlanLimits();
  }

  /**
   * Setup default plan limits
   */
  private setupPlanLimits(): void {
    this.planLimits = new Map([
      ['basic', {
        max_users: 5,
        max_projects: 10,
        max_storage_gb: 5,
        max_api_calls_per_month: 10000,
        features: ['basic_estimation', 'basic_reporting']
      }],
      ['professional', {
        max_users: 25,
        max_projects: 100,
        max_storage_gb: 50,
        max_api_calls_per_month: 100000,
        features: ['basic_estimation', 'basic_reporting', 'advanced_analytics', 'api_access']
      }],
      ['enterprise', {
        max_users: 999999,
        max_projects: 999999,
        max_storage_gb: 999999,
        max_api_calls_per_month: 999999,
        features: ['all_features']
      }]
    ]);
  }

  /**
   * Create a new tenant
   */
  public async createTenant(data: TenantCreateData): Promise<any> {
    try {
      // Validate slug uniqueness
      const existingTenant = await this.prisma.$queryRaw`
        SELECT id FROM "Tenant" WHERE slug = ${data.slug} OR subdomain = ${data.subdomain}
      `;

      if (Array.isArray(existingTenant) && existingTenant.length > 0) {
        throw new Error('Tenant slug or subdomain already exists');
      }

      // Get plan limits
      const planLimits = this.planLimits.get(data.plan || 'basic') || this.planLimits.get('basic');

      // Create tenant with proper UUIDs
      const tenant = await this.prisma.$queryRaw`
        INSERT INTO "Tenant" (
          name, subdomain, slug, plan, status, 
          max_users, max_projects, max_storage_gb, max_api_calls_per_month,
          features, settings, created_at, updated_at
        ) VALUES (
          ${data.name},
          ${data.subdomain || null},
          ${data.slug},
          ${data.plan || 'basic'},
          'active',
          ${data.maxUsers || planLimits.max_users},
          ${data.maxProjects || planLimits.max_projects},
          ${data.maxStorageGb || planLimits.max_storage_gb},
          ${data.maxApiCallsPerMonth || planLimits.max_api_calls_per_month},
          ${JSON.stringify(data.features || planLimits.features)},
          ${JSON.stringify(data.settings || {})},
          NOW(),
          NOW()
        )
        RETURNING *
      `;

      const newTenant = Array.isArray(tenant) ? tenant[0] : tenant;

      // Create default subscription
      await this.createSubscription({
        tenantId: newTenant.id,
        plan: data.plan || 'basic',
        status: 'active'
      });

      // Log tenant creation
      logger.info('Tenant created', {
        tenantId: newTenant.id,
        name: data.name,
        slug: data.slug,
        plan: data.plan || 'basic'
      });

      this.emit('tenantCreated', { tenant: newTenant });
      return newTenant;

    } catch (error) {
      logger.error('Failed to create tenant', { error: error.message, data });
      throw new Error(`Failed to create tenant: ${error.message}`);
    }
  }

  /**
   * Get tenant by ID
   */
  public async getTenant(tenantId: string): Promise<any | null> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT * FROM "Tenant" WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
      `;

      return Array.isArray(result) && result.length > 0 ? result[0] : null;
    } catch (error) {
      logger.error('Failed to get tenant', { tenantId, error: error.message });
      return null;
    }
  }

  /**
   * Get tenant by subdomain
   */
  public async getTenantBySubdomain(subdomain: string): Promise<any | null> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT * FROM "Tenant" 
        WHERE subdomain = ${subdomain} AND status = 'active' AND deleted_at IS NULL
      `;

      return Array.isArray(result) && result.length > 0 ? result[0] : null;
    } catch (error) {
      logger.error('Failed to get tenant by subdomain', { subdomain, error: error.message });
      return null;
    }
  }

  /**
   * Get tenant by slug
   */
  public async getTenantBySlug(slug: string): Promise<any | null> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT * FROM "Tenant" 
        WHERE slug = ${slug} AND deleted_at IS NULL
      `;

      return Array.isArray(result) && result.length > 0 ? result[0] : null;
    } catch (error) {
      logger.error('Failed to get tenant by slug', { slug, error: error.message });
      return null;
    }
  }

  /**
   * Update tenant
   */
  public async updateTenant(tenantId: string, data: TenantUpdateData): Promise<any> {
    try {
      const updateFields = [];
      const values = [tenantId];
      let paramIndex = 2;

      // Build dynamic update query
      if (data.name !== undefined) {
        updateFields.push(`name = $${paramIndex++}`);
        values.push(data.name);
      }
      if (data.subdomain !== undefined) {
        updateFields.push(`subdomain = $${paramIndex++}`);
        values.push(data.subdomain);
      }
      if (data.plan !== undefined) {
        updateFields.push(`plan = $${paramIndex++}`);
        values.push(data.plan);
      }
      if (data.status !== undefined) {
        updateFields.push(`status = $${paramIndex++}`);
        values.push(data.status);
      }
      if (data.maxUsers !== undefined) {
        updateFields.push(`max_users = $${paramIndex++}`);
        values.push(data.maxUsers);
      }
      if (data.maxProjects !== undefined) {
        updateFields.push(`max_projects = $${paramIndex++}`);
        values.push(data.maxProjects);
      }
      if (data.maxStorageGb !== undefined) {
        updateFields.push(`max_storage_gb = $${paramIndex++}`);
        values.push(data.maxStorageGb);
      }
      if (data.maxApiCallsPerMonth !== undefined) {
        updateFields.push(`max_api_calls_per_month = $${paramIndex++}`);
        values.push(data.maxApiCallsPerMonth);
      }
      if (data.features !== undefined) {
        updateFields.push(`features = $${paramIndex++}`);
        values.push(JSON.stringify(data.features));
      }
      if (data.settings !== undefined) {
        updateFields.push(`settings = $${paramIndex++}`);
        values.push(JSON.stringify(data.settings));
      }
      if (data.suspendedAt !== undefined) {
        updateFields.push(`suspended_at = $${paramIndex++}`);
        values.push(data.suspendedAt);
      }
      if (data.trialEndsAt !== undefined) {
        updateFields.push(`trial_ends_at = $${paramIndex++}`);
        values.push(data.trialEndsAt);
      }

      // Always update the updated_at timestamp
      updateFields.push(`updated_at = NOW()`);

      if (updateFields.length === 1) { // Only updated_at
        throw new Error('No fields to update');
      }

      const query = `
        UPDATE "Tenant" 
        SET ${updateFields.join(', ')} 
        WHERE id = $1::uuid AND deleted_at IS NULL
        RETURNING *
      `;

      const result = await this.prisma.$queryRawUnsafe(query, ...values);
      const updatedTenant = Array.isArray(result) && result.length > 0 ? result[0] : null;

      if (!updatedTenant) {
        throw new Error('Tenant not found or already deleted');
      }

      logger.info('Tenant updated', {
        tenantId,
        updatedFields: Object.keys(data)
      });

      this.emit('tenantUpdated', { tenant: updatedTenant, changes: data });
      return updatedTenant;

    } catch (error) {
      logger.error('Failed to update tenant', { tenantId, error: error.message });
      throw new Error(`Failed to update tenant: ${error.message}`);
    }
  }

  /**
   * Soft delete tenant
   */
  public async deleteTenant(tenantId: string): Promise<boolean> {
    try {
      const result = await this.prisma.$queryRaw`
        UPDATE "Tenant" 
        SET deleted_at = NOW(), status = 'cancelled', updated_at = NOW()
        WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
        RETURNING id
      `;

      const deleted = Array.isArray(result) && result.length > 0;

      if (deleted) {
        logger.info('Tenant deleted', { tenantId });
        this.emit('tenantDeleted', { tenantId });
      }

      return deleted;
    } catch (error) {
      logger.error('Failed to delete tenant', { tenantId, error: error.message });
      throw new Error(`Failed to delete tenant: ${error.message}`);
    }
  }

  /**
   * List all tenants with pagination
   */
  public async listTenants(options: {
    page?: number;
    limit?: number;
    status?: string;
    plan?: string;
    search?: string;
  } = {}): Promise<{ tenants: any[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 50, status, plan, search } = options;
    const offset = (page - 1) * limit;

    try {
      let whereConditions = ['deleted_at IS NULL'];
      const values = [];
      let paramIndex = 1;

      if (status) {
        whereConditions.push(`status = $${paramIndex++}`);
        values.push(status);
      }

      if (plan) {
        whereConditions.push(`plan = $${paramIndex++}`);
        values.push(plan);
      }

      if (search) {
        whereConditions.push(`(name ILIKE $${paramIndex++} OR slug ILIKE $${paramIndex++})`);
        values.push(`%${search}%`, `%${search}%`);
        paramIndex += 2;
      }

      const whereClause = whereConditions.join(' AND ');

      // Get total count
      const countQuery = `SELECT COUNT(*) as count FROM "Tenant" WHERE ${whereClause}`;
      const countResult = await this.prisma.$queryRawUnsafe(countQuery, ...values);
      const total = parseInt((countResult as any[])[0]?.count || '0');

      // Get tenants
      const tenantsQuery = `
        SELECT * FROM "Tenant" 
        WHERE ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${paramIndex++} OFFSET $${paramIndex++}
      `;
      values.push(limit, offset);

      const tenants = await this.prisma.$queryRawUnsafe(tenantsQuery, ...values);

      return {
        tenants: Array.isArray(tenants) ? tenants : [],
        total,
        page,
        limit
      };

    } catch (error) {
      logger.error('Failed to list tenants', { error: error.message });
      throw new Error(`Failed to list tenants: ${error.message}`);
    }
  }

  /**
   * Get tenant usage metrics
   */
  public async getTenantUsage(tenantId: string): Promise<TenantUsageMetrics> {
    try {
      // Set tenant context for queries
      await this.prisma.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;

      const [
        usersResult,
        projectsResult,
        documentsResult,
        leadsResult,
        apiUsageResult
      ] = await Promise.all([
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "users" WHERE tenant_id = ${tenantId}::uuid AND active = true`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "projects" WHERE tenant_id = ${tenantId}::uuid AND deleted_at IS NULL`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "documents" WHERE tenant_id = ${tenantId}::uuid`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "leads" WHERE tenant_id = ${tenantId}::uuid`,
        this.prisma.$queryRaw`
          SELECT COUNT(*) as count 
          FROM "TenantApiUsage" 
          WHERE tenant_id = ${tenantId}::uuid 
          AND timestamp >= DATE_TRUNC('month', NOW())
        `
      ]);

      return {
        users: parseInt((usersResult as any[])[0]?.count || '0'),
        projects: parseInt((projectsResult as any[])[0]?.count || '0'),
        documents: parseInt((documentsResult as any[])[0]?.count || '0'),
        leads: parseInt((leadsResult as any[])[0]?.count || '0'),
        apiCallsThisMonth: parseInt((apiUsageResult as any[])[0]?.count || '0'),
        storageUsedGb: 0 // TODO: Calculate actual storage usage
      };

    } catch (error) {
      logger.error('Failed to get tenant usage', { tenantId, error: error.message });
      throw new Error(`Failed to get tenant usage: ${error.message}`);
    }
  }

  /**
   * Check if tenant has reached quota limit
   */
  public async checkQuotaLimit(tenantId: string, quotaType: string): Promise<boolean> {
    try {
      const tenant = await this.getTenant(tenantId);
      if (!tenant) return true; // Assume quota exceeded if tenant not found

      const usage = await this.getTenantUsage(tenantId);

      switch (quotaType) {
        case 'max_users':
          return usage.users >= (tenant.max_users || 0);
        case 'max_projects':
          return usage.projects >= (tenant.max_projects || 0);
        case 'max_storage_gb':
          return usage.storageUsedGb >= (tenant.max_storage_gb || 0);
        case 'max_api_calls_per_month':
          return usage.apiCallsThisMonth >= (tenant.max_api_calls_per_month || 0);
        default:
          return false;
      }
    } catch (error) {
      logger.error('Failed to check quota limit', { tenantId, quotaType, error: error.message });
      return true; // Assume quota exceeded on error for safety
    }
  }

  /**
   * Create tenant subscription
   */
  public async createSubscription(data: {
    tenantId: string;
    plan: string;
    status: string;
    expiresAt?: Date;
    limits?: any;
  }): Promise<TenantSubscription> {
    try {
      const planLimits = this.planLimits.get(data.plan) || this.planLimits.get('basic');

      const result = await this.prisma.$queryRaw`
        INSERT INTO "TenantSubscription" (
          tenant_id, plan, status, started_at, expires_at, limits, created_at, updated_at
        ) VALUES (
          ${data.tenantId}::uuid,
          ${data.plan},
          ${data.status},
          NOW(),
          ${data.expiresAt || null},
          ${JSON.stringify(data.limits || planLimits)},
          NOW(),
          NOW()
        )
        RETURNING *
      `;

      const subscription = Array.isArray(result) ? result[0] : result;

      logger.info('Tenant subscription created', {
        tenantId: data.tenantId,
        plan: data.plan,
        subscriptionId: subscription.id
      });

      this.emit('subscriptionCreated', { subscription });
      return subscription;

    } catch (error) {
      logger.error('Failed to create subscription', { error: error.message });
      throw new Error(`Failed to create subscription: ${error.message}`);
    }
  }

  /**
   * Get tenant subscription
   */
  public async getActiveSubscription(tenantId: string): Promise<TenantSubscription | null> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT * FROM "TenantSubscription" 
        WHERE tenant_id = ${tenantId}::uuid 
        AND status = 'active' 
        AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY started_at DESC
        LIMIT 1
      `;

      return Array.isArray(result) && result.length > 0 ? result[0] : null;
    } catch (error) {
      logger.error('Failed to get active subscription', { tenantId, error: error.message });
      return null;
    }
  }

  /**
   * Get tenant dashboard data
   */
  public async getTenantDashboard(tenantId: string): Promise<any> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT * FROM "TenantDashboard" WHERE id = ${tenantId}::uuid
      `;

      return Array.isArray(result) && result.length > 0 ? result[0] : null;
    } catch (error) {
      logger.error('Failed to get tenant dashboard', { tenantId, error: error.message });
      return null;
    }
  }

  /**
   * Log security event
   */
  public async logSecurityEvent(data: {
    tenantId: string;
    eventType: string;
    severity?: string;
    userId?: string;
    details?: any;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    try {
      await this.prisma.$executeRaw`
        SELECT log_security_event(
          ${data.tenantId}::uuid,
          ${data.eventType},
          ${data.severity || 'info'},
          ${data.userId || null}::uuid,
          ${JSON.stringify(data.details || {})}
        )
      `;

      this.emit('securityEvent', data);
    } catch (error) {
      logger.error('Failed to log security event', { error: error.message });
      // Don't throw - security logging should not break application flow
    }
  }

  /**
   * Export tenant data (for GDPR compliance)
   */
  public async exportTenantData(tenantId: string): Promise<any> {
    try {
      // Set tenant context
      await this.prisma.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;

      const [
        tenant,
        users,
        projects,
        leads,
        documents
      ] = await Promise.all([
        this.getTenant(tenantId),
        this.prisma.$queryRaw`SELECT * FROM "users" WHERE tenant_id = ${tenantId}::uuid`,
        this.prisma.$queryRaw`SELECT * FROM "projects" WHERE tenant_id = ${tenantId}::uuid`,
        this.prisma.$queryRaw`SELECT * FROM "leads" WHERE tenant_id = ${tenantId}::uuid`,
        this.prisma.$queryRaw`SELECT * FROM "documents" WHERE tenant_id = ${tenantId}::uuid`
      ]);

      const exportData = {
        tenant,
        users,
        projects,
        leads,
        documents,
        exportedAt: new Date().toISOString(),
        exportId: createHash('sha256').update(`${tenantId}${Date.now()}`).digest('hex')
      };

      logger.info('Tenant data exported', {
        tenantId,
        exportId: exportData.exportId
      });

      this.emit('dataExported', { tenantId, exportId: exportData.exportId });
      return exportData;

    } catch (error) {
      logger.error('Failed to export tenant data', { tenantId, error: error.message });
      throw new Error(`Failed to export tenant data: ${error.message}`);
    }
  }

  /**
   * Get tenant statistics
   */
  public async getSystemStatistics(): Promise<{
    totalTenants: number;
    activeTenants: number;
    trialTenants: number;
    suspendedTenants: number;
    planDistribution: { plan: string; count: number }[];
  }> {
    try {
      const [
        totalResult,
        activeResult,
        trialResult,
        suspendedResult,
        planDistResult
      ] = await Promise.all([
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "Tenant" WHERE deleted_at IS NULL`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "Tenant" WHERE status = 'active' AND deleted_at IS NULL`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "Tenant" WHERE status = 'trial' AND deleted_at IS NULL`,
        this.prisma.$queryRaw`SELECT COUNT(*) as count FROM "Tenant" WHERE status = 'suspended' AND deleted_at IS NULL`,
        this.prisma.$queryRaw`
          SELECT plan, COUNT(*) as count 
          FROM "Tenant" 
          WHERE deleted_at IS NULL 
          GROUP BY plan 
          ORDER BY count DESC
        `
      ]);

      return {
        totalTenants: parseInt((totalResult as any[])[0]?.count || '0'),
        activeTenants: parseInt((activeResult as any[])[0]?.count || '0'),
        trialTenants: parseInt((trialResult as any[])[0]?.count || '0'),
        suspendedTenants: parseInt((suspendedResult as any[])[0]?.count || '0'),
        planDistribution: Array.isArray(planDistResult) ? planDistResult.map((item: any) => ({
          plan: item.plan,
          count: parseInt(item.count)
        })) : []
      };

    } catch (error) {
      logger.error('Failed to get system statistics', { error: error.message });
      throw new Error(`Failed to get system statistics: ${error.message}`);
    }
  }

  /**
   * Health check for tenant service
   */
  public async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    details: any;
  }> {
    try {
      const start = Date.now();
      
      // Test basic database connectivity
      await this.prisma.$queryRaw`SELECT 1`;
      const dbResponseTime = Date.now() - start;

      // Test tenant functions
      const functionsTest = await this.prisma.$queryRaw`
        SELECT current_tenant_id(), set_current_tenant('00000000-0000-0000-0000-000000000000')
      `;

      return {
        status: 'healthy',
        details: {
          dbResponseTime,
          functionsWorking: Array.isArray(functionsTest),
          timestamp: new Date().toISOString()
        }
      };

    } catch (error) {
      logger.error('Tenant service health check failed', { error: error.message });
      return {
        status: 'unhealthy',
        details: {
          error: error.message,
          timestamp: new Date().toISOString()
        }
      };
    }
  }

  /**
   * Clean up expired data and optimize performance
   */
  public async cleanup(): Promise<void> {
    try {
      // Clean up old API usage logs (older than 90 days)
      await this.prisma.$executeRaw`
        DELETE FROM "TenantApiUsage" 
        WHERE timestamp < NOW() - INTERVAL '90 days'
      `;

      // Clean up old security events (older than 1 year)
      await this.prisma.$executeRaw`
        DELETE FROM "TenantSecurityEvents" 
        WHERE timestamp < NOW() - INTERVAL '1 year'
      `;

      // Clean up old usage metrics (older than 2 years)
      await this.prisma.$executeRaw`
        DELETE FROM "TenantUsageMetrics" 
        WHERE period_end < NOW() - INTERVAL '2 years'
      `;

      logger.info('Tenant service cleanup completed');
      this.emit('cleanupCompleted');

    } catch (error) {
      logger.error('Tenant service cleanup failed', { error: error.message });
      this.emit('cleanupFailed', { error: error.message });
    }
  }
}

export default TenantService;