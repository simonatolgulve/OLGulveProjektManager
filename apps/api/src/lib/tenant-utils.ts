import { PrismaClient } from '@prisma/client';
import { logger } from './logger';

export interface TenantOperationOptions {
  skipTenantCheck?: boolean;
  allowSystemAdmin?: boolean;
  requireFeature?: string[];
  requirePlan?: string[];
}

export class TenantUtils {
  private prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  /**
   * Set tenant context for database operations
   */
  public async setTenantContext(tenantId: string): Promise<void> {
    try {
      await this.prisma.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;
    } catch (error) {
      logger.error('Failed to set tenant context', { tenantId, error: error.message });
      throw new Error(`Failed to set tenant context: ${error.message}`);
    }
  }

  /**
   * Clear tenant context
   */
  public async clearTenantContext(): Promise<void> {
    try {
      await this.prisma.$executeRaw`SELECT set_current_tenant(NULL)`;
    } catch (error) {
      logger.error('Failed to clear tenant context', { error: error.message });
      throw new Error(`Failed to clear tenant context: ${error.message}`);
    }
  }

  /**
   * Get current tenant context
   */
  public async getCurrentTenantId(): Promise<string | null> {
    try {
      const result = await this.prisma.$queryRaw`SELECT current_tenant_id() as tenant_id`;
      return (result as any[])[0]?.tenant_id || null;
    } catch (error) {
      logger.error('Failed to get current tenant ID', { error: error.message });
      return null;
    }
  }

  /**
   * Execute operation with tenant context
   */
  public async withTenantContext<T>(
    tenantId: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const originalTenantId = await this.getCurrentTenantId();

    try {
      await this.setTenantContext(tenantId);
      const result = await operation();
      return result;
    } finally {
      if (originalTenantId) {
        await this.setTenantContext(originalTenantId);
      } else {
        await this.clearTenantContext();
      }
    }
  }

  /**
   * Validate tenant access to resource
   */
  public async validateTenantAccess(
    tenantId: string,
    resourceType: string,
    resourceId: string
  ): Promise<boolean> {
    try {
      // Use RLS to check if resource exists and is accessible
      let result;

      switch (resourceType.toLowerCase()) {
        case 'project':
          result = await this.prisma.$queryRaw`
            SELECT id FROM "projects" 
            WHERE id = ${resourceId}::uuid AND tenant_id = ${tenantId}::uuid
          `;
          break;

        case 'lead':
          result = await this.prisma.$queryRaw`
            SELECT id FROM "leads" 
            WHERE id = ${resourceId}::uuid AND tenant_id = ${tenantId}::uuid
          `;
          break;

        case 'document':
          result = await this.prisma.$queryRaw`
            SELECT id FROM "documents" 
            WHERE id = ${resourceId}::uuid AND tenant_id = ${tenantId}::uuid
          `;
          break;

        case 'user':
          result = await this.prisma.$queryRaw`
            SELECT id FROM "users" 
            WHERE id = ${resourceId}::uuid AND tenant_id = ${tenantId}::uuid
          `;
          break;

        default:
          return false;
      }

      return Array.isArray(result) && result.length > 0;

    } catch (error) {
      logger.error('Failed to validate tenant access', {
        tenantId,
        resourceType,
        resourceId,
        error: error.message
      });
      return false;
    }
  }

  /**
   * Get tenant resource counts for quota checking
   */
  public async getTenantResourceCounts(tenantId: string): Promise<{
    users: number;
    projects: number;
    documents: number;
    leads: number;
    storageBytes: number;
  }> {
    await this.setTenantContext(tenantId);

    try {
      const [
        usersResult,
        projectsResult,
        documentsResult,
        leadsResult,
        storageResult
      ] = await Promise.all([
        this.prisma.$queryRaw`
          SELECT COUNT(*) as count FROM "users" 
          WHERE tenant_id = ${tenantId}::uuid AND active = true
        `,
        this.prisma.$queryRaw`
          SELECT COUNT(*) as count FROM "projects" 
          WHERE tenant_id = ${tenantId}::uuid AND deleted_at IS NULL
        `,
        this.prisma.$queryRaw`
          SELECT COUNT(*) as count FROM "documents" 
          WHERE tenant_id = ${tenantId}::uuid
        `,
        this.prisma.$queryRaw`
          SELECT COUNT(*) as count FROM "leads" 
          WHERE tenant_id = ${tenantId}::uuid
        `,
        this.prisma.$queryRaw`
          SELECT COALESCE(SUM(COALESCE((metadata->>'fileSize')::bigint, 0)), 0) as total_bytes
          FROM "documents" 
          WHERE tenant_id = ${tenantId}::uuid
        `
      ]);

      return {
        users: parseInt((usersResult as any[])[0]?.count || '0'),
        projects: parseInt((projectsResult as any[])[0]?.count || '0'),
        documents: parseInt((documentsResult as any[])[0]?.count || '0'),
        leads: parseInt((leadsResult as any[])[0]?.count || '0'),
        storageBytes: parseInt((storageResult as any[])[0]?.total_bytes || '0')
      };

    } catch (error) {
      logger.error('Failed to get tenant resource counts', {
        tenantId,
        error: error.message
      });
      return { users: 0, projects: 0, documents: 0, leads: 0, storageBytes: 0 };
    }
  }

  /**
   * Check if tenant has required features
   */
  public async checkTenantFeatures(
    tenantId: string,
    requiredFeatures: string[]
  ): Promise<{ hasFeatures: boolean; missingFeatures: string[] }> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT features FROM "Tenant" WHERE id = ${tenantId}::uuid
      `;

      if (!Array.isArray(result) || result.length === 0) {
        return { hasFeatures: false, missingFeatures: requiredFeatures };
      }

      const tenantFeatures = result[0]?.features || [];
      
      // Check if tenant has 'all_features' or all required features
      if (tenantFeatures.includes('all_features')) {
        return { hasFeatures: true, missingFeatures: [] };
      }

      const missingFeatures = requiredFeatures.filter(
        feature => !tenantFeatures.includes(feature)
      );

      return {
        hasFeatures: missingFeatures.length === 0,
        missingFeatures
      };

    } catch (error) {
      logger.error('Failed to check tenant features', {
        tenantId,
        requiredFeatures,
        error: error.message
      });
      return { hasFeatures: false, missingFeatures: requiredFeatures };
    }
  }

  /**
   * Record tenant activity for analytics
   */
  public async recordTenantActivity(
    tenantId: string,
    activity: {
      type: string;
      resource?: string;
      resourceId?: string;
      userId?: string;
      metadata?: any;
    }
  ): Promise<void> {
    try {
      await this.prisma.$executeRaw`
        INSERT INTO "TenantUsageMetrics" (
          tenant_id, 
          metric_name, 
          metric_value, 
          period_start, 
          period_end,
          created_at
        ) VALUES (
          ${tenantId}::uuid,
          ${activity.type},
          1,
          NOW(),
          NOW(),
          NOW()
        )
        ON CONFLICT (tenant_id, metric_name, period_start) 
        DO UPDATE SET 
          metric_value = "TenantUsageMetrics".metric_value + 1,
          created_at = NOW()
      `;

      logger.info('Tenant activity recorded', {
        tenantId,
        activity: activity.type,
        resource: activity.resource,
        userId: activity.userId
      });

    } catch (error) {
      // Don't fail the operation for analytics failures
      logger.error('Failed to record tenant activity', {
        tenantId,
        activity,
        error: error.message
      });
    }
  }

  /**
   * Bulk update tenant_id for data migration
   */
  public async bulkUpdateTenantId(
    tableName: string,
    conditions: { field: string; value: any }[],
    newTenantId: string,
    dryRun: boolean = true
  ): Promise<{ affected: number; query: string }> {
    try {
      // Build WHERE clause
      const whereConditions = conditions.map((condition, index) => 
        `"${condition.field}" = $${index + 2}`
      );
      const values = [newTenantId, ...conditions.map(c => c.value)];

      const query = `
        ${dryRun ? 'SELECT COUNT(*) as count FROM' : 'UPDATE'} "${tableName}" 
        SET ${dryRun ? '' : `tenant_id = $1::uuid`}
        WHERE ${whereConditions.join(' AND ')}
        ${dryRun ? '' : 'RETURNING id'}
      `;

      const result = await this.prisma.$queryRawUnsafe(query, ...values);
      const affected = dryRun 
        ? parseInt((result as any[])[0]?.count || '0')
        : Array.isArray(result) ? result.length : 0;

      logger.info('Bulk tenant ID update', {
        tableName,
        affected,
        dryRun,
        newTenantId
      });

      return { affected, query };

    } catch (error) {
      logger.error('Failed bulk tenant ID update', {
        tableName,
        newTenantId,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Validate data integrity for tenant
   */
  public async validateTenantDataIntegrity(tenantId: string): Promise<{
    valid: boolean;
    issues: Array<{ table: string; issue: string; count: number }>;
  }> {
    const issues: Array<{ table: string; issue: string; count: number }> = [];

    try {
      await this.setTenantContext(tenantId);

      // Check for orphaned records (records without proper tenant_id)
      const tables = [
        'users', 'projects', 'leads', 'documents', 'rooms', 
        'quotes', 'estimates', 'invoices', 'time_entries'
      ];

      for (const table of tables) {
        try {
          const result = await this.prisma.$queryRaw`
            SELECT COUNT(*) as count FROM ${table} 
            WHERE tenant_id IS NULL OR tenant_id != ${tenantId}::uuid
          `;

          const count = parseInt((result as any[])[0]?.count || '0');
          if (count > 0) {
            issues.push({
              table,
              issue: 'records_with_wrong_tenant_id',
              count
            });
          }
        } catch (error) {
          // Some tables might not exist or have different schema
          logger.warn('Could not validate table', { table, error: error.message });
        }
      }

      // Check for cross-tenant references
      const crossTenantResult = await this.prisma.$queryRaw`
        SELECT 
          'projects_users' as relation,
          COUNT(*) as count
        FROM "projects" p
        JOIN "users" u ON p.user_id = u.id
        WHERE p.tenant_id != u.tenant_id
      `;

      const crossTenantCount = parseInt((crossTenantResult as any[])[0]?.count || '0');
      if (crossTenantCount > 0) {
        issues.push({
          table: 'projects_users',
          issue: 'cross_tenant_references',
          count: crossTenantCount
        });
      }

      return {
        valid: issues.length === 0,
        issues
      };

    } catch (error) {
      logger.error('Failed to validate tenant data integrity', {
        tenantId,
        error: error.message
      });
      return {
        valid: false,
        issues: [{ table: 'validation', issue: 'validation_failed', count: 1 }]
      };
    }
  }

  /**
   * Generate tenant isolation report
   */
  public async generateIsolationReport(tenantId: string): Promise<{
    tenantId: string;
    totalRecords: number;
    tableBreakdown: Array<{ table: string; count: number }>;
    isolationStatus: 'secure' | 'warning' | 'violation';
    issues: string[];
  }> {
    try {
      await this.setTenantContext(tenantId);

      const tables = [
        'users', 'projects', 'leads', 'documents', 'rooms',
        'quotes', 'estimates', 'invoices', 'time_entries', 'audit_logs'
      ];

      const tableBreakdown = [];
      let totalRecords = 0;
      const issues = [];

      for (const table of tables) {
        try {
          const result = await this.prisma.$queryRawUnsafe(`
            SELECT COUNT(*) as count FROM "${table}" 
            WHERE tenant_id = $1::uuid
          `, tenantId);

          const count = parseInt((result as any[])[0]?.count || '0');
          tableBreakdown.push({ table, count });
          totalRecords += count;

          // Check for potential isolation issues
          const isolationCheck = await this.prisma.$queryRawUnsafe(`
            SELECT COUNT(*) as count FROM "${table}" 
            WHERE tenant_id IS NULL OR tenant_id != $1::uuid
          `, tenantId);

          const isolationIssues = parseInt((isolationCheck as any[])[0]?.count || '0');
          if (isolationIssues > 0) {
            issues.push(`${table}: ${isolationIssues} records with incorrect tenant_id`);
          }

        } catch (error) {
          logger.warn('Could not check table for isolation report', { 
            table, 
            error: error.message 
          });
        }
      }

      const isolationStatus = 
        issues.length === 0 ? 'secure' : 
        issues.length <= 2 ? 'warning' : 
        'violation';

      return {
        tenantId,
        totalRecords,
        tableBreakdown,
        isolationStatus,
        issues
      };

    } catch (error) {
      logger.error('Failed to generate isolation report', {
        tenantId,
        error: error.message
      });
      
      return {
        tenantId,
        totalRecords: 0,
        tableBreakdown: [],
        isolationStatus: 'violation',
        issues: ['Failed to generate report']
      };
    }
  }

  /**
   * Emergency tenant data cleanup (use with extreme caution)
   */
  public async emergencyCleanup(
    tenantId: string,
    options: {
      dryRun: boolean;
      tables?: string[];
      skipAuditLog?: boolean;
    }
  ): Promise<{
    deletedRecords: Record<string, number>;
    errors: string[];
  }> {
    const { dryRun = true, tables, skipAuditLog = false } = options;
    const deletedRecords: Record<string, number> = {};
    const errors: string[] = [];

    if (!dryRun && !skipAuditLog) {
      // Log this dangerous operation
      await this.prisma.$executeRaw`
        INSERT INTO "SecurityAuditLog" (
          event_type, tenant_id, details, timestamp
        ) VALUES (
          'emergency_cleanup_initiated',
          ${tenantId}::uuid,
          ${JSON.stringify(options)},
          NOW()
        )
      `;
    }

    const defaultTables = [
      'time_entries', 'change_orders', 'estimates', 'quotes',
      'rooms', 'documents', 'leads', 'projects'
    ]; // Order matters for foreign key constraints

    const tablesToClean = tables || defaultTables;

    for (const table of tablesToClean) {
      try {
        const operation = dryRun ? 'SELECT COUNT(*)' : 'DELETE';
        const query = `
          ${operation} FROM "${table}" 
          WHERE tenant_id = $1::uuid
          ${dryRun ? '' : 'RETURNING id'}
        `;

        const result = await this.prisma.$queryRawUnsafe(query, tenantId);
        
        deletedRecords[table] = dryRun 
          ? parseInt((result as any[])[0]?.count || '0')
          : Array.isArray(result) ? result.length : 0;

        logger.info(`Emergency cleanup ${table}`, {
          tenantId,
          count: deletedRecords[table],
          dryRun
        });

      } catch (error) {
        const errorMsg = `Failed to clean ${table}: ${error.message}`;
        errors.push(errorMsg);
        logger.error('Emergency cleanup error', {
          table,
          tenantId,
          error: error.message
        });
      }
    }

    return { deletedRecords, errors };
  }
}

export default TenantUtils;