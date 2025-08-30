import { UserRole } from '@prisma/client';
import { 
  filterFieldsByRole, 
  validateWritePermissions,
  buildSecureSelect,
  canAccessField,
  deepFilterByRole
} from '../middleware/field-security';

/**
 * Helper class for applying field security consistently across the application
 */
export class FieldSecurityHelper {
  private userRole: UserRole;

  constructor(userRole: UserRole | string) {
    this.userRole = userRole as UserRole;
  }

  /**
   * Filter a single entity based on field security rules
   */
  filterEntity<T extends Record<string, any>>(
    entity: T,
    modelName: string
  ): Partial<T> {
    return filterFieldsByRole(entity, modelName, this.userRole);
  }

  /**
   * Filter an array of entities
   */
  filterEntities<T extends Record<string, any>>(
    entities: T[],
    modelName: string
  ): Partial<T>[] {
    return entities.map(entity => this.filterEntity(entity, modelName));
  }

  /**
   * Deep filter with nested objects
   */
  deepFilter<T extends Record<string, any>>(
    data: T,
    modelName: string,
    depth: number = 3
  ): Partial<T> {
    return deepFilterByRole(data, modelName, this.userRole, depth);
  }

  /**
   * Validate if user can write specific fields
   */
  validateWrite(
    data: Record<string, any>,
    modelName: string
  ): { valid: boolean; unauthorizedFields: string[] } {
    const unauthorizedFields = validateWritePermissions(data, modelName, this.userRole);
    return {
      valid: unauthorizedFields.length === 0,
      unauthorizedFields
    };
  }

  /**
   * Build Prisma select object for secure queries
   */
  buildSelect(
    modelName: string,
    requestedFields?: string[]
  ): Record<string, boolean> | undefined {
    return buildSecureSelect(modelName, this.userRole, requestedFields);
  }

  /**
   * Check if user can access a specific field
   */
  canRead(fieldName: string, modelName: string): boolean {
    return canAccessField(fieldName, modelName, this.userRole, 'read');
  }

  /**
   * Check if user can write to a specific field
   */
  canWrite(fieldName: string, modelName: string): boolean {
    return canAccessField(fieldName, modelName, this.userRole, 'write');
  }

  /**
   * Filter Prisma include object to only include allowed relations
   */
  filterInclude(
    include: Record<string, any>,
    modelName: string
  ): Record<string, any> {
    const filtered: Record<string, any> = {};

    for (const [relation, config] of Object.entries(include)) {
      if (config === true) {
        // Simple include - check if relation is allowed
        filtered[relation] = {
          select: this.buildSelect(relation) || true
        };
      } else if (typeof config === 'object') {
        // Complex include with select or nested includes
        if (config.select) {
          // Filter the select based on permissions
          const allowedSelect = this.filterSelect(config.select, relation);
          if (Object.keys(allowedSelect).length > 0) {
            filtered[relation] = { select: allowedSelect };
          }
        } else if (config.include) {
          // Recursively filter nested includes
          filtered[relation] = {
            ...config,
            include: this.filterInclude(config.include, relation)
          };
        } else {
          filtered[relation] = config;
        }
      }
    }

    return filtered;
  }

  /**
   * Filter Prisma select object to only include allowed fields
   */
  private filterSelect(
    select: Record<string, boolean>,
    modelName: string
  ): Record<string, boolean> {
    const filtered: Record<string, boolean> = {};
    
    for (const [field, value] of Object.entries(select)) {
      if (value && this.canRead(field, modelName)) {
        filtered[field] = true;
      }
    }

    // Always include basic fields
    filtered.id = true;
    filtered.createdAt = true;
    filtered.updatedAt = true;

    return filtered;
  }

  /**
   * Apply field security to aggregation results
   */
  filterAggregation(
    aggregation: Record<string, any>,
    modelName: string
  ): Record<string, any> {
    const filtered: Record<string, any> = {};

    // Handle _count
    if (aggregation._count) {
      filtered._count = aggregation._count;
    }

    // Handle _sum, _avg, _min, _max
    for (const op of ['_sum', '_avg', '_min', '_max']) {
      if (aggregation[op]) {
        const filteredOp: Record<string, any> = {};
        for (const [field, value] of Object.entries(aggregation[op])) {
          if (this.canRead(field, modelName)) {
            filteredOp[field] = value;
          }
        }
        if (Object.keys(filteredOp).length > 0) {
          filtered[op] = filteredOp;
        }
      }
    }

    return filtered;
  }

  /**
   * Create a summary object with limited information for restricted users
   */
  createSummary<T extends Record<string, any>>(
    entity: T,
    modelName: string,
    summaryFields: string[]
  ): Partial<T> {
    const summary: Record<string, any> = {};

    // Always include ID
    if (entity.id) {
      summary.id = entity.id;
    }

    // Include only allowed summary fields
    for (const field of summaryFields) {
      if (this.canRead(field, modelName) && entity[field] !== undefined) {
        summary[field] = entity[field];
      }
    }

    return summary as Partial<T>;
  }

  /**
   * Check if user has any access to financial data
   */
  hasFinancialAccess(): boolean {
    return this.userRole === 'ADMIN' || this.userRole === 'MANAGER';
  }

  /**
   * Check if user has write access to financial data
   */
  hasFinancialWriteAccess(): boolean {
    return this.userRole === 'ADMIN' || this.userRole === 'MANAGER';
  }

  /**
   * Check if user is admin
   */
  isAdmin(): boolean {
    return this.userRole === 'ADMIN';
  }

  /**
   * Check if user is manager or above
   */
  isManagerOrAbove(): boolean {
    return this.userRole === 'ADMIN' || this.userRole === 'MANAGER';
  }

  /**
   * Get user role
   */
  getRole(): UserRole {
    return this.userRole;
  }

  /**
   * Apply field security to a Prisma query result
   */
  securePrismaResult<T extends Record<string, any>>(
    result: T | T[] | null,
    modelName: string
  ): Partial<T> | Partial<T>[] | null {
    if (result === null) {
      return null;
    }

    if (Array.isArray(result)) {
      return this.filterEntities(result, modelName);
    }

    return this.filterEntity(result, modelName);
  }

  /**
   * Build a secure where clause that filters based on user permissions
   */
  buildSecureWhere(
    baseWhere: Record<string, any>,
    modelName: string
  ): Record<string, any> {
    // For non-admin users, we might want to add additional filters
    // This is a placeholder for future enhancements
    const where = { ...baseWhere };

    // Example: Filter by user ownership for certain models
    if (!this.isAdmin() && modelName === 'timeEntry') {
      // Users can only see their own time entries
      // This would need the userId to be passed in
    }

    return where;
  }

  /**
   * Create field security middleware for Express routes
   */
  createMiddleware(modelName: string) {
    return {
      filter: (req: any, res: any, next: any) => {
        const originalJson = res.json.bind(res);
        res.json = (data: any) => {
          if (data && typeof data === 'object') {
            if (data.data) {
              data.data = this.securePrismaResult(data.data, modelName);
            } else if (Array.isArray(data)) {
              data = this.filterEntities(data, modelName);
            } else if (data.id) {
              data = this.filterEntity(data, modelName);
            }
          }
          return originalJson(data);
        };
        next();
      },
      validate: (req: any, res: any, next: any) => {
        if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
          const validation = this.validateWrite(req.body, modelName);
          if (!validation.valid) {
            return res.status(403).json({
              success: false,
              error: 'Forbidden',
              message: `You don't have permission to modify these fields: ${validation.unauthorizedFields.join(', ')}`,
              unauthorizedFields: validation.unauthorizedFields
            });
          }
        }
        next();
      }
    };
  }
}

/**
 * Factory function to create a FieldSecurityHelper instance
 */
export function createFieldSecurity(userRole: UserRole | string): FieldSecurityHelper {
  return new FieldSecurityHelper(userRole);
}

/**
 * Express middleware factory for field security
 */
export function fieldSecurityMiddleware(modelName: string) {
  return {
    filter: (req: any, res: any, next: any) => {
      if (!req.user) {
        return next();
      }
      
      const security = createFieldSecurity(req.user.role);
      const middleware = security.createMiddleware(modelName);
      middleware.filter(req, res, next);
    },
    validate: (req: any, res: any, next: any) => {
      if (!req.user) {
        return next();
      }
      
      const security = createFieldSecurity(req.user.role);
      const middleware = security.createMiddleware(modelName);
      middleware.validate(req, res, next);
    }
  };
}