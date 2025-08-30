import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth';
import { UserRole } from '@prisma/client';

/**
 * Field Security Configuration
 * Defines which fields are accessible/writable for each role
 */
export interface FieldSecurityConfig {
  model: string;
  fields: {
    [fieldName: string]: {
      read?: UserRole[];  // Roles that can read this field
      write?: UserRole[]; // Roles that can write this field
      sensitive?: boolean; // Mark as sensitive data
    };
  };
}

/**
 * Security Rules for all models
 * Controls field-level access based on user roles
 */
export const FIELD_SECURITY_RULES: Record<string, FieldSecurityConfig> = {
  // Financial fields security
  estimate: {
    model: 'Estimate',
    fields: {
      subtotal: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      taxAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      totalAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      discount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },
  
  estimateItem: {
    model: 'EstimateItem',
    fields: {
      unitPrice: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      totalPrice: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      discount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },

  quote: {
    model: 'Quote',
    fields: {
      subtotal: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      vatAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      totalAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      }
    }
  },

  changeOrder: {
    model: 'ChangeOrder',
    fields: {
      subtotal: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      taxAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      totalAmount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      discount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },

  changeOrderItem: {
    model: 'ChangeOrderItem',
    fields: {
      unitPrice: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      totalPrice: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      discount: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },

  pricebookItem: {
    model: 'PricebookItem',
    fields: {
      basePrice: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },

  salesCase: {
    model: 'SalesCase',
    fields: {
      expectedRevenue: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      actualRevenue: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      },
      probability: {
        read: ['ADMIN', 'MANAGER', 'USER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: false
      }
    }
  },

  timeEntry: {
    model: 'TimeEntry',
    fields: {
      hourlyRate: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      },
      totalCost: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN'],
        sensitive: true
      }
    }
  },

  qaMaterialUsage: {
    model: 'QAMaterialUsage',
    fields: {
      actualCost: {
        read: ['ADMIN', 'MANAGER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: true
      }
    }
  },

  // User data security
  user: {
    model: 'User',
    fields: {
      password: {
        read: [], // Nobody can read passwords
        write: ['ADMIN'], // Only admin can reset passwords
        sensitive: true
      },
      email: {
        read: ['ADMIN', 'MANAGER', 'USER'],
        write: ['ADMIN'],
        sensitive: true
      },
      role: {
        read: ['ADMIN', 'MANAGER', 'USER'],
        write: ['ADMIN'],
        sensitive: false
      }
    }
  },

  // Project financial data
  project: {
    model: 'Project',
    fields: {
      // Most project fields are readable by all, but some are restricted
      status: {
        read: ['ADMIN', 'MANAGER', 'USER'],
        write: ['ADMIN', 'MANAGER'],
        sensitive: false
      }
    }
  }
};

/**
 * Filter object based on field security rules
 * Removes fields that the user doesn't have permission to read
 */
export function filterFieldsByRole<T extends Record<string, any>>(
  data: T,
  modelName: string,
  userRole: UserRole
): Partial<T> {
  const securityConfig = FIELD_SECURITY_RULES[modelName.toLowerCase()];
  
  // If no security config, return data as-is (default allow)
  if (!securityConfig) {
    return data;
  }

  // Admin has full read access
  if (userRole === 'ADMIN') {
    return data;
  }

  const filtered: Partial<T> = { ...data };

  // Check each field in security config
  for (const [fieldName, fieldConfig] of Object.entries(securityConfig.fields)) {
    // If field exists in data and user doesn't have read permission, remove it
    if (fieldName in filtered) {
      if (!fieldConfig.read || !fieldConfig.read.includes(userRole)) {
        delete filtered[fieldName];
      }
    }
  }

  return filtered;
}

/**
 * Filter array of objects based on field security rules
 */
export function filterArrayByRole<T extends Record<string, any>>(
  dataArray: T[],
  modelName: string,
  userRole: UserRole
): Partial<T>[] {
  return dataArray.map(item => filterFieldsByRole(item, modelName, userRole));
}

/**
 * Check if user can write to specific fields
 * Returns list of fields that are not writable
 */
export function validateWritePermissions(
  data: Record<string, any>,
  modelName: string,
  userRole: UserRole
): string[] {
  const securityConfig = FIELD_SECURITY_RULES[modelName.toLowerCase()];
  
  // If no security config, allow all writes (default allow)
  if (!securityConfig) {
    return [];
  }

  // Admin has full write access
  if (userRole === 'ADMIN') {
    return [];
  }

  const unauthorizedFields: string[] = [];

  // Check each field being written
  for (const fieldName of Object.keys(data)) {
    const fieldConfig = securityConfig.fields[fieldName];
    
    // If field has security config and user doesn't have write permission
    if (fieldConfig && (!fieldConfig.write || !fieldConfig.write.includes(userRole))) {
      unauthorizedFields.push(fieldName);
    }
  }

  return unauthorizedFields;
}

/**
 * Middleware to apply field security to response data
 */
export function applyFieldSecurity(modelName: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    
    // If no user, don't filter (auth middleware should have caught this)
    if (!user) {
      return next();
    }

    // Store original json method
    const originalJson = res.json.bind(res);

    // Override json method to filter data
    res.json = function(data: any) {
      // Handle API response wrapper
      if (data && typeof data === 'object') {
        // Check for common response patterns
        if (data.data) {
          // Handle array of data
          if (Array.isArray(data.data)) {
            data.data = filterArrayByRole(data.data, modelName, user.role as UserRole);
          } 
          // Handle single object
          else if (typeof data.data === 'object') {
            data.data = filterFieldsByRole(data.data, modelName, user.role as UserRole);
          }
        }
        // Handle direct array response
        else if (Array.isArray(data)) {
          data = filterArrayByRole(data, modelName, user.role as UserRole);
        }
        // Handle direct object response (check if it looks like a model)
        else if (data.id || data.createdAt) {
          data = filterFieldsByRole(data, modelName, user.role as UserRole);
        }
      }

      return originalJson(data);
    };

    next();
  };
}

/**
 * Middleware to validate write permissions on request data
 */
export function validateFieldPermissions(modelName: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    
    // If no user, let auth middleware handle it
    if (!user) {
      return next();
    }

    // Check write permissions for POST/PUT/PATCH requests
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
      const unauthorizedFields = validateWritePermissions(
        req.body,
        modelName,
        user.role as UserRole
      );

      if (unauthorizedFields.length > 0) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          message: `You don't have permission to modify these fields: ${unauthorizedFields.join(', ')}`,
          unauthorizedFields
        });
      }
    }

    next();
  };
}

/**
 * Build Prisma select object based on field security
 * This helps optimize queries by only selecting allowed fields
 */
export function buildSecureSelect(
  modelName: string,
  userRole: UserRole,
  requestedFields?: string[]
): Record<string, boolean> | undefined {
  const securityConfig = FIELD_SECURITY_RULES[modelName.toLowerCase()];
  
  // If no security config or user is admin, return undefined (select all)
  if (!securityConfig || userRole === 'ADMIN') {
    return undefined;
  }

  const select: Record<string, boolean> = {
    // Always include basic fields
    id: true,
    createdAt: true,
    updatedAt: true
  };

  // Add allowed fields based on role
  for (const [fieldName, fieldConfig] of Object.entries(securityConfig.fields)) {
    if (fieldConfig.read && fieldConfig.read.includes(userRole)) {
      select[fieldName] = true;
    }
  }

  // If specific fields requested, filter to only those
  if (requestedFields) {
    const filteredSelect: Record<string, boolean> = {};
    for (const field of requestedFields) {
      if (select[field]) {
        filteredSelect[field] = true;
      }
    }
    return filteredSelect;
  }

  return select;
}

/**
 * Apply field masking for sensitive data
 * Shows partial data for users without full access
 */
export function maskSensitiveData<T extends Record<string, any>>(
  data: T,
  modelName: string,
  userRole: UserRole
): T {
  const securityConfig = FIELD_SECURITY_RULES[modelName.toLowerCase()];
  
  if (!securityConfig || userRole === 'ADMIN') {
    return data;
  }

  const masked: Record<string, any> = { ...data };

  for (const [fieldName, fieldConfig] of Object.entries(securityConfig.fields)) {
    // If field is sensitive and user doesn't have read access, mask it
    if (fieldConfig.sensitive && 
        fieldName in masked && 
        (!fieldConfig.read || !fieldConfig.read.includes(userRole))) {
      
      // Mask based on data type
      const value = masked[fieldName];
      if (typeof value === 'number') {
        masked[fieldName] = '***'; // Hide numbers
      } else if (typeof value === 'string') {
        // Show partial strings (first 3 chars)
        masked[fieldName] = value.substring(0, 3) + '***';
      } else {
        masked[fieldName] = null;
      }
    }
  }

  return masked as T;
}

/**
 * Helper to check if a user has access to a specific field
 */
export function canAccessField(
  fieldName: string,
  modelName: string,
  userRole: UserRole,
  operation: 'read' | 'write'
): boolean {
  const securityConfig = FIELD_SECURITY_RULES[modelName.toLowerCase()];
  
  // No config means allow all
  if (!securityConfig) {
    return true;
  }

  // Admin can do everything
  if (userRole === 'ADMIN') {
    return true;
  }

  const fieldConfig = securityConfig.fields[fieldName];
  
  // No field config means allow
  if (!fieldConfig) {
    return true;
  }

  const allowedRoles = operation === 'read' ? fieldConfig.read : fieldConfig.write;
  
  return allowedRoles ? allowedRoles.includes(userRole) : false;
}

/**
 * Deep filter nested objects based on field security
 */
export function deepFilterByRole<T extends Record<string, any>>(
  data: T,
  modelName: string,
  userRole: UserRole,
  depth: number = 3
): Partial<T> {
  if (depth <= 0) return data;
  
  const filtered: Record<string, any> = { ...filterFieldsByRole(data, modelName, userRole) };
  
  // Recursively filter nested objects
  for (const [key, value] of Object.entries(filtered)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      // Try to determine nested model name (this could be enhanced)
      const nestedModelName = key.charAt(0).toUpperCase() + key.slice(1);
      filtered[key] = deepFilterByRole(value, nestedModelName, userRole, depth - 1);
    } else if (Array.isArray(value)) {
      // Filter arrays of nested objects
      filtered[key] = value.map(item => {
        if (item && typeof item === 'object') {
          const nestedModelName = key.charAt(0).toUpperCase() + key.slice(1);
          return deepFilterByRole(item, nestedModelName, userRole, depth - 1);
        }
        return item;
      });
    }
  }
  
  return filtered as Partial<T>;
}