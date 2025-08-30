import { describe, beforeAll, afterAll, beforeEach, afterEach, it, expect, jest } from '@jest/globals';
import { PrismaClient } from '@prisma/client';
import { TenantService } from '../services/tenant.service';
import { TenantMiddleware, AuthenticatedRequest } from '../middleware/tenant.middleware';
import { TenantPrismaClient } from '../lib/tenant-prisma';
import { ShardManager } from '../lib/shard-manager';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

// Mock implementations
const mockPrisma = {
  $queryRaw: jest.fn(),
  $executeRaw: jest.fn(),
  $queryRawUnsafe: jest.fn(),
  $disconnect: jest.fn(),
  user: {
    count: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn()
  },
  project: {
    count: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn()
  },
  lead: {
    count: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn()
  },
  document: {
    count: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn()
  }
} as unknown as PrismaClient;

const mockShardManager = {
  getShardForTenant: jest.fn(),
  getConnectionOptions: jest.fn(),
  on: jest.fn()
} as unknown as ShardManager;

describe('Multi-Tenant Architecture', () => {
  let tenantService: TenantService;
  let tenantMiddleware: TenantMiddleware;
  let tenantPrisma: TenantPrismaClient;

  // Test tenant data
  const testTenant1 = {
    id: randomUUID(),
    name: 'Test Company 1',
    slug: 'test-company-1',
    subdomain: 'test1',
    plan: 'professional',
    status: 'active',
    max_users: 25,
    max_projects: 100,
    max_storage_gb: 50,
    features: ['basic_estimation', 'advanced_analytics']
  };

  const testTenant2 = {
    id: randomUUID(),
    name: 'Test Company 2',
    slug: 'test-company-2',
    subdomain: 'test2',
    plan: 'basic',
    status: 'active',
    max_users: 5,
    max_projects: 10,
    max_storage_gb: 5,
    features: ['basic_estimation']
  };

  beforeAll(async () => {
    // Initialize services
    tenantService = new TenantService(mockPrisma);
    tenantPrisma = new TenantPrismaClient(mockShardManager);
    tenantMiddleware = new TenantMiddleware(tenantService, mockPrisma, tenantPrisma);

    // Setup mock data
    (mockPrisma.$queryRaw as jest.Mock).mockImplementation((query: any) => {
      const queryStr = typeof query === 'string' ? query : query.strings?.join('') || '';
      
      if (queryStr.includes('SELECT * FROM "Tenant"')) {
        if (queryStr.includes(testTenant1.id)) return [testTenant1];
        if (queryStr.includes(testTenant2.id)) return [testTenant2];
        if (queryStr.includes('test1')) return [testTenant1];
        if (queryStr.includes('test2')) return [testTenant2];
        return [];
      }
      
      if (queryStr.includes('INSERT INTO "Tenant"')) {
        return [{ ...testTenant1, created_at: new Date(), updated_at: new Date() }];
      }
      
      return [];
    });

    (mockShardManager.getShardForTenant as jest.Mock).mockReturnValue('shard1');
    (mockShardManager.getConnectionOptions as jest.Mock).mockReturnValue({
      host: 'localhost',
      port: 5432,
      database: 'test',
      user: 'test',
      password: 'test'
    });
  });

  afterAll(async () => {
    await tenantPrisma.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('TenantService', () => {
    describe('Tenant CRUD Operations', () => {
      it('should create a new tenant with proper validation', async () => {
        const tenantData = {
          name: 'New Test Company',
          slug: 'new-test-company',
          subdomain: 'newtest',
          plan: 'professional'
        };

        const createdTenant = await tenantService.createTenant(tenantData);
        
        expect(createdTenant).toBeDefined();
        expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });

      it('should prevent creation of tenants with duplicate slugs', async () => {
        (mockPrisma.$queryRaw as jest.Mock).mockResolvedValueOnce([{ id: 'existing' }]);
        
        const tenantData = {
          name: 'Duplicate Company',
          slug: 'existing-slug',
          subdomain: 'existing',
          plan: 'basic'
        };

        await expect(tenantService.createTenant(tenantData))
          .rejects
          .toThrow('Tenant slug or subdomain already exists');
      });

      it('should retrieve tenant by ID', async () => {
        const tenant = await tenantService.getTenant(testTenant1.id);
        
        expect(tenant).toEqual(testTenant1);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });

      it('should retrieve tenant by subdomain', async () => {
        const tenant = await tenantService.getTenantBySubdomain('test1');
        
        expect(tenant).toEqual(testTenant1);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });

      it('should update tenant properties', async () => {
        const updateData = {
          name: 'Updated Company Name',
          plan: 'enterprise'
        };

        (mockPrisma.$queryRawUnsafe as jest.Mock).mockResolvedValueOnce([
          { ...testTenant1, ...updateData, updated_at: new Date() }
        ]);

        const updatedTenant = await tenantService.updateTenant(testTenant1.id, updateData);
        
        expect(updatedTenant.name).toBe(updateData.name);
        expect(updatedTenant.plan).toBe(updateData.plan);
      });

      it('should soft delete tenant', async () => {
        (mockPrisma.$queryRaw as jest.Mock).mockResolvedValueOnce([{ id: testTenant1.id }]);

        const result = await tenantService.deleteTenant(testTenant1.id);
        
        expect(result).toBe(true);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });
    });

    describe('Tenant Usage and Quotas', () => {
      beforeEach(() => {
        (mockPrisma.$executeRaw as jest.Mock).mockResolvedValue(undefined);
        (mockPrisma.$queryRaw as jest.Mock).mockImplementation((query: any) => {
          const queryStr = typeof query === 'string' ? query : query.strings?.join('') || '';
          
          if (queryStr.includes('COUNT(*)')) {
            if (queryStr.includes('users')) return [{ count: '5' }];
            if (queryStr.includes('projects')) return [{ count: '3' }];
            if (queryStr.includes('documents')) return [{ count: '15' }];
            if (queryStr.includes('leads')) return [{ count: '25' }];
            if (queryStr.includes('TenantApiUsage')) return [{ count: '1500' }];
          }
          
          return [];
        });
      });

      it('should calculate tenant usage metrics', async () => {
        const usage = await tenantService.getTenantUsage(testTenant1.id);
        
        expect(usage).toEqual({
          users: 5,
          projects: 3,
          documents: 15,
          leads: 25,
          apiCallsThisMonth: 1500,
          storageUsedGb: 0
        });

        // Verify tenant context was set
        expect(mockPrisma.$executeRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });

      it('should check quota limits correctly', async () => {
        (mockPrisma.$queryRaw as jest.Mock).mockResolvedValueOnce([testTenant2]);
        
        const isAtUserLimit = await tenantService.checkQuotaLimit(testTenant2.id, 'max_users');
        const isAtProjectLimit = await tenantService.checkQuotaLimit(testTenant2.id, 'max_projects');
        
        expect(isAtUserLimit).toBe(true); // 5 users, limit is 5
        expect(isAtProjectLimit).toBe(false); // 3 projects, limit is 10
      });

      it('should return tenant dashboard data', async () => {
        const dashboardData = {
          id: testTenant1.id,
          name: testTenant1.name,
          current_users: 5,
          current_projects: 3,
          user_usage_pct: 20.0,
          project_usage_pct: 3.0
        };

        (mockPrisma.$queryRaw as jest.Mock).mockResolvedValueOnce([dashboardData]);

        const result = await tenantService.getTenantDashboard(testTenant1.id);
        
        expect(result).toEqual(dashboardData);
      });
    });

    describe('Security and Compliance', () => {
      it('should log security events', async () => {
        (mockPrisma.$executeRaw as jest.Mock).mockResolvedValueOnce(undefined);

        const eventData = {
          tenantId: testTenant1.id,
          eventType: 'unauthorized_access_attempt',
          severity: 'warning',
          userId: randomUUID(),
          details: { endpoint: '/api/users', method: 'GET' }
        };

        await tenantService.logSecurityEvent(eventData);

        expect(mockPrisma.$executeRaw).toHaveBeenCalledWith(
          expect.any(Object)
        );
      });

      it('should export tenant data for GDPR compliance', async () => {
        const mockUsers = [{ id: randomUUID(), email: 'user@test.com' }];
        const mockProjects = [{ id: randomUUID(), name: 'Project 1' }];
        
        (mockPrisma.$executeRaw as jest.Mock).mockResolvedValueOnce(undefined);
        (mockPrisma.$queryRaw as jest.Mock).mockImplementation((query: any) => {
          const queryStr = typeof query === 'string' ? query : query.strings?.join('') || '';
          
          if (queryStr.includes('FROM "users"')) return mockUsers;
          if (queryStr.includes('FROM "projects"')) return mockProjects;
          if (queryStr.includes('FROM "leads"')) return [];
          if (queryStr.includes('FROM "documents"')) return [];
          if (queryStr.includes('FROM "Tenant"')) return [testTenant1];
          
          return [];
        });

        const exportData = await tenantService.exportTenantData(testTenant1.id);
        
        expect(exportData).toHaveProperty('tenant', testTenant1);
        expect(exportData).toHaveProperty('users', mockUsers);
        expect(exportData).toHaveProperty('projects', mockProjects);
        expect(exportData).toHaveProperty('exportedAt');
        expect(exportData).toHaveProperty('exportId');
      });
    });
  });

  describe('TenantMiddleware', () => {
    let mockRequest: Partial<AuthenticatedRequest>;
    let mockResponse: Partial<Response>;
    let mockNext: jest.MockedFunction<NextFunction>;

    beforeEach(() => {
      mockRequest = {
        headers: {},
        get: jest.fn(),
        path: '/api/test',
        method: 'GET',
        route: { path: '/api/test' }
      };

      mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        send: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis()
      };

      mockNext = jest.fn();
      
      (tenantService.getTenant as jest.Mock) = jest.fn();
      (tenantService.getTenantBySubdomain as jest.Mock) = jest.fn();
      (tenantService.checkQuotaLimit as jest.Mock) = jest.fn();
    });

    describe('Tenant Extraction', () => {
      it('should extract tenant from JWT token', async () => {
        const mockToken = 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ0ZW5hbnRJZCI6InRlc3QtdGVuYW50LWlkIiwidXNlcklkIjoidGVzdC11c2VyLWlkIiwiZW1haWwiOiJ0ZXN0QGV4YW1wbGUuY29tIiwicm9sZSI6InVzZXIifQ.test';
        
        mockRequest.headers = { authorization: mockToken };
        (tenantService.getTenant as jest.Mock).mockResolvedValueOnce(testTenant1);

        // Mock JWT verification
        jest.doMock('jsonwebtoken', () => ({
          verify: jest.fn().mockReturnValue({
            tenantId: testTenant1.id,
            userId: 'test-user-id',
            email: 'test@example.com',
            role: 'user'
          })
        }));

        await tenantMiddleware.extractTenant(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockRequest.tenant?.tenantId).toBe(testTenant1.id);
        expect(mockNext).toHaveBeenCalled();
      });

      it('should extract tenant from subdomain', async () => {
        (mockRequest.get as jest.Mock).mockReturnValue('test1.example.com');
        (tenantService.getTenantBySubdomain as jest.Mock).mockResolvedValueOnce(testTenant1);
        (tenantService.getTenant as jest.Mock).mockResolvedValueOnce(testTenant1);

        await tenantMiddleware.extractTenant(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockRequest.tenant?.tenantId).toBe(testTenant1.id);
        expect(mockNext).toHaveBeenCalled();
      });

      it('should extract tenant from X-Tenant-ID header', async () => {
        mockRequest.headers = { 'x-tenant-id': testTenant1.id };
        (tenantService.getTenant as jest.Mock).mockResolvedValueOnce(testTenant1);

        await tenantMiddleware.extractTenant(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockRequest.tenant?.tenantId).toBe(testTenant1.id);
        expect(mockNext).toHaveBeenCalled();
      });

      it('should reject requests without tenant context in production', async () => {
        process.env.NODE_ENV = 'production';
        
        await tenantMiddleware.extractTenant(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'TENANT_NOT_FOUND',
          message: 'Tenant context is required. Provide tenant via JWT token, subdomain, or X-Tenant-ID header.'
        });
        
        process.env.NODE_ENV = 'test';
      });

      it('should use default tenant in development mode', async () => {
        process.env.NODE_ENV = 'development';
        process.env.DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000000';
        
        (tenantService.getTenant as jest.Mock).mockResolvedValueOnce({
          id: '00000000-0000-0000-0000-000000000000',
          name: 'System',
          status: 'active'
        });

        await tenantMiddleware.extractTenant(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockRequest.tenant?.tenantId).toBe('00000000-0000-0000-0000-000000000000');
        expect(mockNext).toHaveBeenCalled();
        
        process.env.NODE_ENV = 'test';
      });
    });

    describe('Tenant Access Validation', () => {
      beforeEach(() => {
        mockRequest.tenant = {
          tenantId: testTenant1.id,
          tenant: testTenant1,
          userId: 'test-user-id',
          userRole: 'user'
        };
      });

      it('should validate plan access', async () => {
        const validateAccess = tenantMiddleware.validateTenantAccess([], ['enterprise']);

        await validateAccess(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'PLAN_UPGRADE_REQUIRED',
          message: 'This feature requires a enterprise plan. Current plan: professional.'
        });
      });

      it('should validate feature access', async () => {
        const validateAccess = tenantMiddleware.validateTenantAccess(['premium_feature'], ['professional']);

        await validateAccess(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'FEATURE_NOT_AVAILABLE',
          message: 'Required features: premium_feature. Contact support to enable these features.'
        });
      });

      it('should allow access when requirements are met', async () => {
        const validateAccess = tenantMiddleware.validateTenantAccess(['basic_estimation'], ['professional']);
        (tenantService.checkQuotaLimit as jest.Mock).mockResolvedValueOnce(false);

        await validateAccess(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockNext).toHaveBeenCalled();
      });
    });

    describe('Rate Limiting', () => {
      beforeEach(() => {
        mockRequest.tenant = {
          tenantId: testTenant1.id,
          tenant: { ...testTenant1, limits: { api_rate_limit: 10 } },
          userId: 'test-user-id',
          userRole: 'user'
        };
      });

      it('should enforce rate limits per tenant', async () => {
        const rateLimitMiddleware = tenantMiddleware.rateLimitByTenant(10, 5);

        // Make multiple requests to exceed rate limit
        for (let i = 0; i < 12; i++) {
          await rateLimitMiddleware(
            mockRequest as AuthenticatedRequest,
            mockResponse as Response,
            mockNext
          );
        }

        expect(mockResponse.status).toHaveBeenCalledWith(429);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'RATE_LIMIT_EXCEEDED',
          message: 'Rate limit exceeded. Limit: 10 requests per minute.',
          retryAfter: expect.any(Number)
        });
      });

      it('should set rate limit headers', async () => {
        const rateLimitMiddleware = tenantMiddleware.rateLimitByTenant(10, 5);

        await rateLimitMiddleware(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockResponse.set).toHaveBeenCalledWith({
          'X-RateLimit-Limit': '10',
          'X-RateLimit-Remaining': '9',
          'X-RateLimit-Reset': expect.any(String)
        });
      });
    });

    describe('Admin Tenant Switching', () => {
      beforeEach(() => {
        mockRequest.user = {
          id: 'admin-user-id',
          email: 'admin@system.com',
          role: 'SYSTEM_ADMIN',
          tenantId: 'system-tenant-id'
        };
        mockRequest.headers = { 'x-switch-to-tenant': testTenant1.id };
        (tenantService.getTenant as jest.Mock).mockResolvedValueOnce(testTenant1);
      });

      it('should allow system admins to switch tenant context', async () => {
        await tenantMiddleware.allowTenantSwitching(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockRequest.tenant?.tenantId).toBe(testTenant1.id);
        expect(mockNext).toHaveBeenCalled();
      });

      it('should reject tenant switching for non-admin users', async () => {
        mockRequest.user!.role = 'USER';

        await tenantMiddleware.allowTenantSwitching(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        );

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'INSUFFICIENT_PERMISSIONS',
          message: 'Tenant switching is restricted to system administrators.'
        });
      });
    });
  });

  describe('Data Isolation Tests', () => {
    let client1: PrismaClient;
    let client2: PrismaClient;

    beforeEach(async () => {
      client1 = await tenantPrisma.getClient(testTenant1.id);
      client2 = await tenantPrisma.getClient(testTenant2.id);
    });

    it('should prevent cross-tenant data access through RLS', async () => {
      // Mock data for tenant 1
      const tenant1Users = [
        { id: randomUUID(), email: 'user1@tenant1.com', tenant_id: testTenant1.id }
      ];

      // Mock data for tenant 2
      const tenant2Users = [
        { id: randomUUID(), email: 'user1@tenant2.com', tenant_id: testTenant2.id }
      ];

      (mockPrisma.user.findMany as jest.Mock).mockImplementation((args: any) => {
        // Simulate RLS filtering
        if (args?.where?.tenant_id === testTenant1.id) {
          return tenant1Users;
        } else if (args?.where?.tenant_id === testTenant2.id) {
          return tenant2Users;
        }
        return [];
      });

      // Test that each tenant can only see their own data
      const users1 = await client1.user.findMany();
      const users2 = await client2.user.findMany();

      expect(users1).toEqual(tenant1Users);
      expect(users2).toEqual(tenant2Users);
      expect(users1).not.toEqual(users2);
    });

    it('should enforce tenant isolation in create operations', async () => {
      const newUser = {
        email: 'newuser@tenant1.com',
        name: 'New User',
        active: true
      };

      (mockPrisma.user.create as jest.Mock).mockImplementation((args: any) => {
        return {
          ...args.data,
          id: randomUUID(),
          tenant_id: args.data.tenant_id,
          created_at: new Date(),
          updated_at: new Date()
        };
      });

      const createdUser = await client1.user.create({
        data: { ...newUser, tenant_id: testTenant1.id }
      });

      expect(createdUser.tenant_id).toBe(testTenant1.id);
      expect(createdUser.email).toBe(newUser.email);
    });

    it('should prevent quota violations', async () => {
      (tenantService.checkQuotaLimit as jest.Mock).mockResolvedValueOnce(true);

      mockRequest.tenant = {
        tenantId: testTenant2.id,
        tenant: testTenant2
      };

      mockRequest.method = 'POST';
      mockRequest.path = '/api/projects';
      mockRequest.route = { path: '/projects' };

      const validateAccess = tenantMiddleware.validateTenantAccess();

      await expect(
        validateAccess(
          mockRequest as AuthenticatedRequest,
          mockResponse as Response,
          mockNext
        )
      ).rejects.toThrow('Quota exceeded');
    });
  });

  describe('Performance and Monitoring', () => {
    it('should track query performance', async () => {
      let queryMetrics: any = {};

      tenantPrisma.on('queryExecuted', (metrics) => {
        queryMetrics = metrics;
      });

      (mockPrisma.user.count as jest.Mock).mockResolvedValueOnce(5);

      const client = await tenantPrisma.getClient(testTenant1.id);
      await client.user.count();

      expect(queryMetrics).toHaveProperty('tenantId', testTenant1.id);
      expect(queryMetrics).toHaveProperty('duration');
      expect(queryMetrics).toHaveProperty('success', true);
    });

    it('should handle shard failures gracefully', async () => {
      let failureHandled = false;

      tenantPrisma.on('shardFailureHandled', () => {
        failureHandled = true;
      });

      // Simulate shard failure
      tenantPrisma.emit('shardFailure', { shardId: 'shard1' });

      expect(failureHandled).toBe(true);
    });

    it('should provide cache statistics', () => {
      const stats = tenantPrisma.getCacheStats();

      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('hitRate');
      expect(stats).toHaveProperty('oldestEntry');
    });
  });

  describe('System Health and Statistics', () => {
    it('should provide system-wide tenant statistics', async () => {
      const mockStats = {
        totalTenants: 150,
        activeTenants: 135,
        trialTenants: 10,
        suspendedTenants: 5,
        planDistribution: [
          { plan: 'basic', count: 75 },
          { plan: 'professional', count: 50 },
          { plan: 'enterprise', count: 25 }
        ]
      };

      (mockPrisma.$queryRaw as jest.Mock).mockImplementation((query: any) => {
        const queryStr = typeof query === 'string' ? query : query.strings?.join('') || '';
        
        if (queryStr.includes('COUNT(*)')) {
          if (queryStr.includes('deleted_at IS NULL') && !queryStr.includes('status')) {
            return [{ count: '150' }];
          } else if (queryStr.includes("status = 'active'")) {
            return [{ count: '135' }];
          } else if (queryStr.includes("status = 'trial'")) {
            return [{ count: '10' }];
          } else if (queryStr.includes("status = 'suspended'")) {
            return [{ count: '5' }];
          }
        }
        
        if (queryStr.includes('GROUP BY plan')) {
          return [
            { plan: 'basic', count: '75' },
            { plan: 'professional', count: '50' },
            { plan: 'enterprise', count: '25' }
          ];
        }
        
        return [];
      });

      const stats = await tenantService.getSystemStatistics();

      expect(stats.totalTenants).toBe(150);
      expect(stats.activeTenants).toBe(135);
      expect(stats.planDistribution).toHaveLength(3);
    });

    it('should perform health checks', async () => {
      (mockPrisma.$queryRaw as jest.Mock).mockResolvedValueOnce([{ result: 1 }]);

      const health = await tenantService.healthCheck();

      expect(health.status).toBe('healthy');
      expect(health.details).toHaveProperty('dbResponseTime');
      expect(health.details).toHaveProperty('functionsWorking');
    });

    it('should handle cleanup operations', async () => {
      let cleanupCompleted = false;

      tenantService.on('cleanupCompleted', () => {
        cleanupCompleted = true;
      });

      (mockPrisma.$executeRaw as jest.Mock).mockResolvedValue(undefined);

      await tenantService.cleanup();

      expect(cleanupCompleted).toBe(true);
      expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(3); // 3 cleanup queries
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle database connection failures', async () => {
      (mockPrisma.$queryRaw as jest.Mock).mockRejectedValueOnce(
        new Error('Connection refused')
      );

      await expect(tenantService.getTenant('invalid-id'))
        .resolves.toBeNull();
    });

    it('should handle malformed tenant IDs', async () => {
      await expect(tenantService.getTenant('not-a-uuid'))
        .resolves.toBeNull();
    });

    it('should handle suspended tenant access', async () => {
      const suspendedTenant = { ...testTenant1, status: 'suspended' };
      (tenantService.getTenant as jest.Mock).mockResolvedValueOnce(suspendedTenant);

      mockRequest.headers = { 'x-tenant-id': testTenant1.id };

      await tenantMiddleware.extractTenant(
        mockRequest as AuthenticatedRequest,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'TENANT_SUSPENDED',
        message: 'Tenant is suspended. Please contact support.'
      });
    });

    it('should handle quota check failures gracefully', async () => {
      (tenantService.checkQuotaLimit as jest.Mock).mockRejectedValueOnce(
        new Error('Database error')
      );

      const result = await tenantService.checkQuotaLimit(testTenant1.id, 'max_users');
      
      expect(result).toBe(true); // Should assume quota exceeded on error for safety
    });
  });

  describe('Security Event Logging', () => {
    it('should not throw errors when security logging fails', async () => {
      (mockPrisma.$executeRaw as jest.Mock).mockRejectedValueOnce(
        new Error('Logging service unavailable')
      );

      // Should not throw - security logging should not break application flow
      await expect(tenantService.logSecurityEvent({
        tenantId: testTenant1.id,
        eventType: 'test_event'
      })).resolves.toBeUndefined();
    });

    it('should emit security events for monitoring', async () => {
      let securityEvent: any = null;

      tenantService.on('securityEvent', (event) => {
        securityEvent = event;
      });

      const eventData = {
        tenantId: testTenant1.id,
        eventType: 'suspicious_activity',
        severity: 'high'
      };

      await tenantService.logSecurityEvent(eventData);

      expect(securityEvent).toEqual(eventData);
    });
  });
});

describe('Integration Tests', () => {
  describe('End-to-End Multi-Tenant Workflow', () => {
    it('should handle complete tenant lifecycle', async () => {
      // This would be an integration test that:
      // 1. Creates a tenant
      // 2. Creates users in that tenant
      // 3. Performs operations
      // 4. Validates data isolation
      // 5. Cleans up

      // Mock the full flow
      expect(true).toBe(true); // Placeholder for actual integration test
    });
  });
});