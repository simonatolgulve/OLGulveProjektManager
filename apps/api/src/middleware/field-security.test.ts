import { Response } from 'express';
import { UserRole } from '@prisma/client';
import {
  filterFieldsByRole,
  filterArrayByRole,
  validateWritePermissions,
  applyFieldSecurity,
  validateFieldPermissions,
  buildSecureSelect,
  maskSensitiveData,
  canAccessField,
  deepFilterByRole
} from './field-security';
import { AuthenticatedRequest } from './auth';

describe('Field Security Middleware', () => {
  describe('filterFieldsByRole', () => {
    it('should filter estimate fields for USER role', () => {
      const estimate = {
        id: 'est-1',
        estimateNumber: 'EST-001',
        subtotal: 1000,
        taxAmount: 250,
        totalAmount: 1250,
        discount: 10,
        notes: 'Test notes'
      };

      const filtered = filterFieldsByRole(estimate, 'estimate', 'USER');

      expect(filtered).toEqual({
        id: 'est-1',
        estimateNumber: 'EST-001',
        notes: 'Test notes'
      });
      expect(filtered.subtotal).toBeUndefined();
      expect(filtered.totalAmount).toBeUndefined();
    });

    it('should show all estimate fields for ADMIN role', () => {
      const estimate = {
        id: 'est-1',
        subtotal: 1000,
        totalAmount: 1250,
        discount: 10
      };

      const filtered = filterFieldsByRole(estimate, 'estimate', 'ADMIN');

      expect(filtered).toEqual(estimate);
    });

    it('should show limited estimate fields for MANAGER role', () => {
      const estimate = {
        id: 'est-1',
        subtotal: 1000,
        totalAmount: 1250,
        discount: 10
      };

      const filtered = filterFieldsByRole(estimate, 'estimate', 'MANAGER');

      expect(filtered).toEqual(estimate);
    });

    it('should filter time entry fields for USER role', () => {
      const timeEntry = {
        id: 'time-1',
        date: new Date(),
        hoursWorked: 8,
        hourlyRate: 750,
        totalCost: 6000,
        description: 'Work done'
      };

      const filtered = filterFieldsByRole(timeEntry, 'timeEntry', 'USER');

      expect(filtered.hourlyRate).toBeUndefined();
      expect(filtered.totalCost).toBeUndefined();
      expect(filtered.hoursWorked).toBeDefined();
      expect(filtered.description).toBeDefined();
    });
  });

  describe('filterArrayByRole', () => {
    it('should filter array of estimates for USER role', () => {
      const estimates = [
        {
          id: 'est-1',
          subtotal: 1000,
          totalAmount: 1250
        },
        {
          id: 'est-2',
          subtotal: 2000,
          totalAmount: 2500
        }
      ];

      const filtered = filterArrayByRole(estimates, 'estimate', 'USER');

      expect(filtered).toHaveLength(2);
      expect(filtered[0]).toEqual({ id: 'est-1' });
      expect(filtered[1]).toEqual({ id: 'est-2' });
    });
  });

  describe('validateWritePermissions', () => {
    it('should reject USER writing to protected estimate fields', () => {
      const data = {
        notes: 'Updated notes',
        subtotal: 2000,
        totalAmount: 2500
      };

      const unauthorizedFields = validateWritePermissions(data, 'estimate', 'USER');

      expect(unauthorizedFields).toContain('subtotal');
      expect(unauthorizedFields).toContain('totalAmount');
      expect(unauthorizedFields).not.toContain('notes');
    });

    it('should allow MANAGER writing to most estimate fields', () => {
      const data = {
        subtotal: 2000,
        totalAmount: 2500,
        notes: 'Updated'
      };

      const unauthorizedFields = validateWritePermissions(data, 'estimate', 'MANAGER');

      expect(unauthorizedFields).toHaveLength(0);
    });

    it('should reject MANAGER writing to discount field', () => {
      const data = {
        subtotal: 2000,
        discount: 20
      };

      const unauthorizedFields = validateWritePermissions(data, 'estimate', 'MANAGER');

      expect(unauthorizedFields).toContain('discount');
      expect(unauthorizedFields).not.toContain('subtotal');
    });

    it('should allow ADMIN writing to all fields', () => {
      const data = {
        subtotal: 2000,
        totalAmount: 2500,
        discount: 20,
        notes: 'Admin update'
      };

      const unauthorizedFields = validateWritePermissions(data, 'estimate', 'ADMIN');

      expect(unauthorizedFields).toHaveLength(0);
    });
  });

  describe('applyFieldSecurity middleware', () => {
    let req: AuthenticatedRequest;
    let res: Response;
    let next: jest.Mock;

    beforeEach(() => {
      req = {
        user: {
          id: 'user-1',
          email: 'test@example.com',
          role: 'USER'
        }
      } as AuthenticatedRequest;

      res = {
        json: jest.fn()
      } as unknown as Response;

      next = jest.fn();
    });

    it('should filter response data for USER role', () => {
      const middleware = applyFieldSecurity('estimate');
      middleware(req, res, next);

      const responseData = {
        success: true,
        data: {
          id: 'est-1',
          subtotal: 1000,
          totalAmount: 1250,
          notes: 'Test'
        }
      };

      res.json(responseData);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: {
          id: 'est-1',
          notes: 'Test'
        }
      });
    });

    it('should filter array responses for USER role', () => {
      const middleware = applyFieldSecurity('estimate');
      middleware(req, res, next);

      const responseData = {
        data: [
          { id: 'est-1', subtotal: 1000 },
          { id: 'est-2', subtotal: 2000 }
        ]
      };

      res.json(responseData);

      expect(res.json).toHaveBeenCalledWith({
        data: [
          { id: 'est-1' },
          { id: 'est-2' }
        ]
      });
    });

    it('should not filter for ADMIN role', () => {
      req.user!.role = 'ADMIN';
      
      const middleware = applyFieldSecurity('estimate');
      middleware(req, res, next);

      const responseData = {
        data: {
          id: 'est-1',
          subtotal: 1000,
          totalAmount: 1250
        }
      };

      res.json(responseData);

      expect(res.json).toHaveBeenCalledWith(responseData);
    });
  });

  describe('validateFieldPermissions middleware', () => {
    let req: AuthenticatedRequest;
    let res: Response;
    let next: jest.Mock;

    beforeEach(() => {
      req = {
        user: {
          id: 'user-1',
          email: 'test@example.com',
          role: 'USER'
        },
        method: 'POST',
        body: {}
      } as AuthenticatedRequest;

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      next = jest.fn();
    });

    it('should reject USER writing protected fields', () => {
      req.body = {
        notes: 'Updated',
        subtotal: 2000
      };

      const middleware = validateFieldPermissions('estimate');
      middleware(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: 'Forbidden',
        message: expect.stringContaining('subtotal'),
        unauthorizedFields: ['subtotal']
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should allow USER writing permitted fields', () => {
      req.body = {
        notes: 'Updated notes only'
      };

      const middleware = validateFieldPermissions('estimate');
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should allow ADMIN writing all fields', () => {
      req.user!.role = 'ADMIN';
      req.body = {
        subtotal: 2000,
        discount: 20,
        notes: 'Admin update'
      };

      const middleware = validateFieldPermissions('estimate');
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('buildSecureSelect', () => {
    it('should return undefined for ADMIN role', () => {
      const select = buildSecureSelect('estimate', 'ADMIN');
      expect(select).toBeUndefined();
    });

    it('should build limited select for USER role', () => {
      const select = buildSecureSelect('estimate', 'USER');
      
      expect(select).toEqual({
        id: true,
        createdAt: true,
        updatedAt: true
      });
    });

    it('should build select with allowed fields for MANAGER role', () => {
      const select = buildSecureSelect('estimate', 'MANAGER');
      
      expect(select).toEqual({
        id: true,
        createdAt: true,
        updatedAt: true,
        subtotal: true,
        taxAmount: true,
        totalAmount: true,
        discount: true
      });
    });

    it('should filter requested fields based on permissions', () => {
      const select = buildSecureSelect('estimate', 'USER', ['id', 'subtotal', 'notes']);
      
      expect(select).toEqual({
        id: true
      });
    });
  });

  describe('maskSensitiveData', () => {
    it('should mask sensitive fields for USER role', () => {
      const data = {
        id: 'est-1',
        subtotal: 1000,
        totalAmount: 1250,
        notes: 'Test notes'
      };

      const masked = maskSensitiveData(data, 'estimate', 'USER');

      expect(masked.subtotal).toBe('***');
      expect(masked.totalAmount).toBe('***');
      expect(masked.notes).toBe('Test notes');
    });

    it('should not mask fields for ADMIN role', () => {
      const data = {
        id: 'est-1',
        subtotal: 1000,
        totalAmount: 1250
      };

      const masked = maskSensitiveData(data, 'estimate', 'ADMIN');

      expect(masked).toEqual(data);
    });

    it('should partially mask string fields', () => {
      const data = {
        id: 'user-1',
        email: 'test@example.com',
        password: 'secretpassword'
      };

      const masked = maskSensitiveData(data, 'user', 'USER');

      expect(masked.email).toBe('test@example.com'); // USER can read email
      expect(masked.password).toBe('sec***'); // Nobody can read password
    });
  });

  describe('canAccessField', () => {
    it('should allow ADMIN to access any field', () => {
      expect(canAccessField('subtotal', 'estimate', 'ADMIN', 'read')).toBe(true);
      expect(canAccessField('discount', 'estimate', 'ADMIN', 'write')).toBe(true);
    });

    it('should restrict USER access to sensitive fields', () => {
      expect(canAccessField('subtotal', 'estimate', 'USER', 'read')).toBe(false);
      expect(canAccessField('subtotal', 'estimate', 'USER', 'write')).toBe(false);
      expect(canAccessField('notes', 'estimate', 'USER', 'read')).toBe(true);
    });

    it('should allow MANAGER read but restrict some writes', () => {
      expect(canAccessField('subtotal', 'estimate', 'MANAGER', 'read')).toBe(true);
      expect(canAccessField('subtotal', 'estimate', 'MANAGER', 'write')).toBe(true);
      expect(canAccessField('discount', 'estimate', 'MANAGER', 'write')).toBe(false);
    });

    it('should return true for unknown models', () => {
      expect(canAccessField('anyField', 'unknownModel', 'USER', 'read')).toBe(true);
    });

    it('should return true for unknown fields', () => {
      expect(canAccessField('unknownField', 'estimate', 'USER', 'read')).toBe(true);
    });
  });

  describe('deepFilterByRole', () => {
    it('should filter nested objects based on role', () => {
      const data = {
        id: 'project-1',
        name: 'Test Project',
        estimate: {
          id: 'est-1',
          subtotal: 1000,
          totalAmount: 1250,
          items: [
            { id: 'item-1', unitPrice: 100, totalPrice: 200 },
            { id: 'item-2', unitPrice: 150, totalPrice: 300 }
          ]
        }
      };

      const filtered = deepFilterByRole(data, 'project', 'USER', 3);

      expect(filtered.estimate).toBeDefined();
      expect(filtered.estimate.subtotal).toBeUndefined();
      expect(filtered.estimate.items[0].unitPrice).toBeUndefined();
      expect(filtered.estimate.items[0].id).toBeDefined();
    });

    it('should respect depth limit', () => {
      const data = {
        id: 'level1',
        nested: {
          id: 'level2',
          nested: {
            id: 'level3',
            nested: {
              id: 'level4',
              sensitive: 'data'
            }
          }
        }
      };

      const filtered = deepFilterByRole(data, 'test', 'USER', 2);

      expect(filtered.nested.nested.nested).toEqual({
        id: 'level4',
        sensitive: 'data'
      });
    });
  });

  describe('Integration with different roles', () => {
    it('should properly handle role hierarchy for financial data', () => {
      const quote = {
        id: 'quote-1',
        quoteNumber: 'Q-001',
        subtotal: 10000,
        vatAmount: 2500,
        totalAmount: 12500,
        status: 'DRAFT'
      };

      // Test USER role
      const userFiltered = filterFieldsByRole(quote, 'quote', 'USER');
      expect(userFiltered.subtotal).toBeUndefined();
      expect(userFiltered.totalAmount).toBeUndefined();
      expect(userFiltered.status).toBeDefined();

      // Test MANAGER role
      const managerFiltered = filterFieldsByRole(quote, 'quote', 'MANAGER');
      expect(managerFiltered.subtotal).toBeDefined();
      expect(managerFiltered.totalAmount).toBeDefined();

      // Test ADMIN role
      const adminFiltered = filterFieldsByRole(quote, 'quote', 'ADMIN');
      expect(adminFiltered).toEqual(quote);
    });

    it('should handle password field security correctly', () => {
      const user = {
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashedpassword',
        role: 'USER'
      };

      // Nobody should see password
      const userFiltered = filterFieldsByRole(user, 'user', 'USER');
      expect(userFiltered.password).toBeUndefined();
      expect(userFiltered.email).toBeDefined();

      const adminFiltered = filterFieldsByRole(user, 'user', 'ADMIN');
      expect(adminFiltered.password).toBeDefined(); // Admin sees all but shouldn't use it

      // Only admin can write password
      const userWrite = validateWritePermissions({ password: 'new' }, 'user', 'USER');
      expect(userWrite).toContain('password');

      const adminWrite = validateWritePermissions({ password: 'new' }, 'user', 'ADMIN');
      expect(adminWrite).toHaveLength(0);
    });
  });
});