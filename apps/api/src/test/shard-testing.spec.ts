import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { ShardManager, ShardConfig } from '../lib/shard-manager';
import { TenantPrismaClient } from '../lib/tenant-prisma';
import { CrossShardQueryEngine, AggregationType } from '../services/cross-shard-query';
import { ShardMigrationOrchestrator } from '../services/shard-migration';
import { ShardMonitoringService } from '../services/shard-monitoring';

// Test configuration
const testShardConfigs: ShardConfig[] = [
  {
    id: 'shard-test-1',
    name: 'Test Shard 1',
    host: process.env.TEST_DB_HOST || 'localhost',
    port: 5432,
    database: 'test_shard_1',
    username: 'test_user',
    password: 'test_password',
    capacity: {
      maxConnections: 10,
      maxStorageGB: 10,
      maxTenants: 100,
      maxDocuments: 10000
    }
  },
  {
    id: 'shard-test-2',
    name: 'Test Shard 2',
    host: process.env.TEST_DB_HOST || 'localhost',
    port: 5432,
    database: 'test_shard_2',
    username: 'test_user',
    password: 'test_password',
    capacity: {
      maxConnections: 10,
      maxStorageGB: 10,
      maxTenants: 100,
      maxDocuments: 10000
    }
  }
];

describe('Shard Manager', () => {
  let shardManager: ShardManager;

  beforeAll(async () => {
    shardManager = new ShardManager(testShardConfigs);
    // Note: initialize() method doesn't exist in ShardManager, it auto-initializes in constructor
  });

  afterAll(async () => {
    await shardManager.shutdown();
  });

  describe('Shard Registration', () => {
    it('should register a new shard', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      const shards = await shardManager.discoverShards();
      expect(shards).toHaveLength(1);
      expect(shards[0].id).toBe('shard-test-1');
    });

    it('should unregister a shard', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      await shardManager.unregisterShard('shard-test-1');
      const shards = await shardManager.discoverShards();
      expect(shards.find(s => s.id === 'shard-test-1')).toBeUndefined();
    });

    it('should not unregister shard with active tenants', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      // Add a tenant to the shard
      const shardInfo = (await shardManager.discoverShards())[0];
      shardInfo.tenants.push('tenant-123');
      
      await expect(
        shardManager.unregisterShard('shard-test-1')
      ).rejects.toThrow('Cannot unregister shard');
    });
  });

  describe('Shard Routing', () => {
    beforeEach(async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      await shardManager.registerShard(testShardConfigs[1]);
    });

    it('should route tenant to appropriate shard', () => {
      const route1 = shardManager.routeQuery({ tenantId: 'tenant-1' });
      const route2 = shardManager.routeQuery({ tenantId: 'tenant-1' });
      
      expect(route1.shardId).toBe(route2.shardId);
      expect(route1.isReadOnly).toBe(false);
    });

    it('should route read queries to replicas when available', () => {
      const route = shardManager.routeQuery({ tenantId: 'tenant-1' }, 'read');
      expect(route.priority).toBeGreaterThanOrEqual(1);
    });

    it('should distribute tenants across shards', () => {
      const shardIds = new Set<string>();
      
      for (let i = 0; i < 100; i++) {
        const route = shardManager.routeQuery({ tenantId: `tenant-${i}` });
        shardIds.add(route.shardId);
      }
      
      // Should distribute across available shards
      expect(shardIds.size).toBeGreaterThan(1);
    });
  });

  describe('Health Monitoring', () => {
    it('should check shard health', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      const status = await shardManager.checkShardHealth('shard-test-1');
      expect(['healthy', 'degraded', 'unhealthy']).toContain(status);
    });

    it('should monitor all shards', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      await shardManager.registerShard(testShardConfigs[1]);
      
      const healthMap = await shardManager.monitorAllShards();
      expect(healthMap.size).toBe(2);
    });
  });

  describe('Rebalancing', () => {
    it('should create rebalancing plan', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      await shardManager.registerShard(testShardConfigs[1]);
      
      const plan = await shardManager.initiateRebalancing();
      expect(plan).toHaveProperty('id');
      expect(plan).toHaveProperty('migrations');
      expect(plan.status).toBe('pending');
    });

    it('should execute rebalancing plan', async () => {
      await shardManager.registerShard(testShardConfigs[0]);
      await shardManager.registerShard(testShardConfigs[1]);
      
      const plan = await shardManager.initiateRebalancing();
      
      if (plan.migrations.length > 0) {
        await shardManager.executeRebalancing(plan);
        expect(plan.status).toBe('completed');
      }
    });
  });
});

describe('Tenant Prisma Client', () => {
  let shardManager: ShardManager;
  let tenantClient: TenantPrismaClient;

  beforeAll(async () => {
    shardManager = new ShardManager();
    await shardManager.initialize();
    await shardManager.registerShard(testShardConfigs[0]);
    
    tenantClient = new TenantPrismaClient(shardManager);
  });

  afterAll(async () => {
    await tenantClient.close();
    await shardManager.shutdown();
  });

  describe('Client Management', () => {
    it('should get client for tenant', async () => {
      const client = await tenantClient.getClient('tenant-1');
      expect(client).toBeDefined();
      expect(client.$disconnect).toBeDefined();
    });

    it('should cache clients for same tenant', async () => {
      const client1 = await tenantClient.getClient('tenant-1');
      const client2 = await tenantClient.getClient('tenant-1');
      expect(client1).toBe(client2);
    });

    it('should get different clients for read/write', async () => {
      const writeClient = await tenantClient.getClient('tenant-1', { readOnly: false });
      const readClient = await tenantClient.getClient('tenant-1', { readOnly: true });
      // Clients might be the same if no replicas are configured
      expect(writeClient).toBeDefined();
      expect(readClient).toBeDefined();
    });
  });

  describe('Query Execution', () => {
    it('should execute raw query with tenant context', async () => {
      const result = await tenantClient.executeRawQuery(
        'tenant-1',
        'SELECT 1 as test',
        []
      );
      expect(result).toBeDefined();
    });

    it('should cache read-only queries', async () => {
      const query = 'SELECT COUNT(*) FROM users';
      
      // First execution
      const result1 = await tenantClient.executeRawQuery(
        'tenant-1',
        query,
        [],
        { readOnly: true }
      );
      
      // Second execution (should hit cache)
      const result2 = await tenantClient.executeRawQuery(
        'tenant-1',
        query,
        [],
        { readOnly: true }
      );
      
      expect(result1).toEqual(result2);
    });

    it('should retry failed queries', async () => {
      let attempts = 0;
      const mockQuery = jest.fn().mockImplementation(() => {
        attempts++;
        if (attempts < 2) {
          throw new Error('Connection error');
        }
        return { rows: [{ test: 1 }] };
      });

      // Mock the query execution
      const originalExecute = tenantClient.executeRawQuery;
      tenantClient.executeRawQuery = mockQuery;

      await tenantClient.executeRawQuery('tenant-1', 'SELECT 1', [], { retries: 3 });
      
      expect(attempts).toBe(2);
      
      // Restore original
      tenantClient.executeRawQuery = originalExecute;
    });
  });

  describe('Transactions', () => {
    it('should execute transaction for tenant', async () => {
      const result = await tenantClient.executeTransaction('tenant-1', async (client) => {
        // Simulate transaction operations
        return { success: true };
      });
      
      expect(result).toEqual({ success: true });
    });
  });

  describe('Batch Operations', () => {
    it('should execute batch operations sequentially', async () => {
      const operations = [
        {
          tenantId: 'tenant-1',
          operation: async () => ({ id: 1, result: 'success' })
        },
        {
          tenantId: 'tenant-2',
          operation: async () => ({ id: 2, result: 'success' })
        }
      ];

      const results = await tenantClient.executeBatchOperation(operations, { parallel: false });
      
      expect(results).toHaveLength(2);
      expect(results[0].result).toEqual({ id: 1, result: 'success' });
    });

    it('should execute batch operations in parallel', async () => {
      const operations = [
        {
          tenantId: 'tenant-1',
          operation: async () => {
            await new Promise(resolve => setTimeout(resolve, 100));
            return { id: 1 };
          }
        },
        {
          tenantId: 'tenant-2',
          operation: async () => {
            await new Promise(resolve => setTimeout(resolve, 100));
            return { id: 2 };
          }
        }
      ];

      const startTime = Date.now();
      const results = await tenantClient.executeBatchOperation(operations, { parallel: true });
      const duration = Date.now() - startTime;
      
      expect(results).toHaveLength(2);
      expect(duration).toBeLessThan(150); // Should complete in parallel
    });
  });
});

describe('Cross-Shard Query Engine', () => {
  let shardManager: ShardManager;
  let queryEngine: CrossShardQueryEngine;

  beforeAll(async () => {
    shardManager = new ShardManager();
    await shardManager.initialize();
    await shardManager.registerShard(testShardConfigs[0]);
    await shardManager.registerShard(testShardConfigs[1]);
    
    queryEngine = new CrossShardQueryEngine(shardManager);
  });

  afterAll(async () => {
    await shardManager.shutdown();
  });

  describe('Query Execution', () => {
    it('should execute query across all shards', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT COUNT(*) as count FROM users',
        aggregation: AggregationType.COUNT
      });
      
      expect(result).toHaveProperty('rows');
      expect(result).toHaveProperty('shardsQueried');
      expect(result.shardsQueried.length).toBeGreaterThan(0);
    });

    it('should execute query on specific shards', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT * FROM projects LIMIT 10',
        shards: ['shard-test-1']
      });
      
      expect(result.shardsQueried).toContain('shard-test-1');
      expect(result.shardsQueried).not.toContain('shard-test-2');
    });
  });

  describe('Aggregations', () => {
    it('should aggregate COUNT across shards', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT COUNT(*) as total FROM documents',
        aggregation: AggregationType.COUNT
      });
      
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toHaveProperty('count');
    });

    it('should aggregate SUM across shards', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT SUM(amount) as total FROM invoices',
        aggregation: AggregationType.SUM
      });
      
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toHaveProperty('sum');
    });

    it('should handle GROUP BY aggregation', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT status, COUNT(*) as count FROM projects GROUP BY status',
        aggregation: AggregationType.GROUP_BY
      });
      
      expect(result.rows).toBeDefined();
      // Each row should have status and count
      result.rows.forEach(row => {
        expect(row).toHaveProperty('status');
        expect(row).toHaveProperty('count');
      });
    });
  });

  describe('Sorting and Limiting', () => {
    it('should sort results across shards', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT * FROM users',
        orderBy: { column: 'created_at', direction: 'DESC' },
        limit: 10
      });
      
      expect(result.rows.length).toBeLessThanOrEqual(10);
      
      // Verify sorting
      for (let i = 1; i < result.rows.length; i++) {
        const prev = result.rows[i - 1].created_at;
        const curr = result.rows[i].created_at;
        expect(prev).toBeGreaterThanOrEqual(curr);
      }
    });

    it('should apply limit and offset', async () => {
      const result = await queryEngine.executeQuery({
        sql: 'SELECT * FROM documents',
        limit: 5,
        offset: 10
      });
      
      expect(result.rows.length).toBeLessThanOrEqual(5);
    });
  });

  describe('Caching', () => {
    it('should cache query results', async () => {
      const query = {
        sql: 'SELECT COUNT(*) FROM cached_table',
        aggregation: AggregationType.COUNT
      };
      
      // First execution
      const result1 = await queryEngine.executeQuery(query);
      
      // Second execution (should hit cache)
      const result2 = await queryEngine.executeQuery(query);
      
      expect(result1.rows).toEqual(result2.rows);
    });

    it('should clear cache', () => {
      queryEngine.clearCache();
      const stats = queryEngine.getQueryStats();
      expect(stats).toBeDefined();
    });
  });
});

describe('Shard Migration', () => {
  let shardManager: ShardManager;
  let migrationOrchestrator: ShardMigrationOrchestrator;

  beforeAll(async () => {
    shardManager = new ShardManager();
    await shardManager.initialize();
    await shardManager.registerShard(testShardConfigs[0]);
    await shardManager.registerShard(testShardConfigs[1]);
    
    migrationOrchestrator = new ShardMigrationOrchestrator(shardManager);
  });

  afterAll(async () => {
    await shardManager.shutdown();
  });

  describe('Migration Planning', () => {
    it('should create migration plan', async () => {
      const plan = await migrationOrchestrator.createMigrationPlan(
        'tenant-migrate-1',
        'shard-test-2'
      );
      
      expect(plan).toHaveProperty('id');
      expect(plan.tenantId).toBe('tenant-migrate-1');
      expect(plan.targetShardId).toBe('shard-test-2');
      expect(plan.status).toBe('planned');
    });

    it('should reject migration to same shard', async () => {
      // First determine current shard
      const currentShard = shardManager.getShardForTenant('tenant-same');
      
      await expect(
        migrationOrchestrator.createMigrationPlan('tenant-same', currentShard)
      ).rejects.toThrow('Source and target shards are the same');
    });
  });

  describe('Migration Execution', () => {
    it('should execute migration plan', async () => {
      const plan = await migrationOrchestrator.createMigrationPlan(
        'tenant-exec-1',
        'shard-test-2'
      );
      
      // Mock the migration phases
      jest.spyOn(migrationOrchestrator as any, 'migrateHistoricalData')
        .mockResolvedValue(undefined);
      jest.spyOn(migrationOrchestrator as any, 'verifyDataConsistency')
        .mockResolvedValue(undefined);
      jest.spyOn(migrationOrchestrator as any, 'switchTraffic')
        .mockResolvedValue(undefined);
      jest.spyOn(migrationOrchestrator as any, 'cleanupOldData')
        .mockResolvedValue(undefined);
      
      await migrationOrchestrator.executeMigration(plan.id);
      
      expect(plan.status).toBe('completed');
    });

    it('should handle migration failure with rollback', async () => {
      const plan = await migrationOrchestrator.createMigrationPlan(
        'tenant-fail-1',
        'shard-test-2'
      );
      
      // Mock failure in migration
      jest.spyOn(migrationOrchestrator as any, 'migrateHistoricalData')
        .mockRejectedValue(new Error('Migration failed'));
      
      await expect(
        migrationOrchestrator.executeMigration(plan.id)
      ).rejects.toThrow('Migration failed');
      
      expect(plan.status).toBe('rolled_back');
    });
  });

  describe('Migration Progress', () => {
    it('should track migration progress', async () => {
      const plan = await migrationOrchestrator.createMigrationPlan(
        'tenant-progress-1',
        'shard-test-2'
      );
      
      const progress = migrationOrchestrator.getMigrationProgress(plan.id);
      
      expect(progress).toHaveProperty('planId');
      expect(progress).toHaveProperty('totalRecords');
      expect(progress).toHaveProperty('percentage');
    });

    it('should get active migrations', () => {
      const activeMigrations = migrationOrchestrator.getActiveMigrations();
      expect(Array.isArray(activeMigrations)).toBe(true);
    });
  });
});

describe('Shard Monitoring', () => {
  let shardManager: ShardManager;
  let monitoringService: ShardMonitoringService;

  beforeAll(async () => {
    shardManager = new ShardManager();
    await shardManager.initialize();
    await shardManager.registerShard(testShardConfigs[0]);
    
    monitoringService = new ShardMonitoringService(shardManager, {
      checkInterval: 1000, // 1 second for testing
      enableAutoRecovery: false,
      enableAlerts: false
    });
  });

  afterAll(async () => {
    monitoringService.stop();
    await shardManager.shutdown();
  });

  describe('Health Monitoring', () => {
    it('should start monitoring service', () => {
      monitoringService.start();
      const status = monitoringService.getHealthStatus();
      expect(status).toBeDefined();
    });

    it('should get health status for all shards', async () => {
      monitoringService.start();
      
      // Wait for first health check
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      const status = monitoringService.getHealthStatus();
      expect(status.size).toBeGreaterThan(0);
    });
  });

  describe('Alerts', () => {
    it('should generate alerts for threshold violations', async () => {
      // Mock high CPU usage
      const mockMetrics = {
        cpuUsage: 90,
        memoryUsage: 50,
        connectionCount: 10,
        queryLatencyMs: 100,
        connections: { maxConnections: 100 }
      };
      
      jest.spyOn(shardManager, 'getShardMetrics')
        .mockReturnValue(mockMetrics as any);
      
      monitoringService.start();
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      const alerts = monitoringService.getAlerts();
      const cpuAlert = alerts.find(a => a.type === 'high_cpu');
      
      expect(cpuAlert).toBeDefined();
      expect(cpuAlert?.severity).toBe('warning');
    });

    it('should acknowledge alerts', () => {
      const alerts = monitoringService.getAlerts();
      if (alerts.length > 0) {
        const alertId = alerts[0].id;
        const acknowledged = monitoringService.acknowledgeAlert(alertId);
        expect(acknowledged).toBe(true);
        
        const alert = monitoringService.getAlerts()
          .find(a => a.id === alertId);
        expect(alert?.acknowledged).toBe(true);
      }
    });
  });

  describe('Capacity Metrics', () => {
    it('should get capacity metrics for shard', async () => {
      const capacity = await monitoringService.getCapacityMetrics('shard-test-1');
      
      if (capacity) {
        expect(capacity).toHaveProperty('totalStorage');
        expect(capacity).toHaveProperty('usedStorage');
        expect(capacity).toHaveProperty('activeConnections');
        expect(capacity).toHaveProperty('estimatedCapacityDays');
      }
    });
  });

  describe('Performance Trends', () => {
    it('should track performance trends', () => {
      const trends = monitoringService.getPerformanceTrends('shard-test-1');
      expect(Array.isArray(trends)).toBe(true);
    });
  });

  describe('Reporting', () => {
    it('should generate monitoring report', () => {
      const report = monitoringService.generateReport();
      
      expect(report).toHaveProperty('summary');
      expect(report).toHaveProperty('shards');
      expect(report).toHaveProperty('alerts');
      expect(report).toHaveProperty('recommendations');
    });
  });
});

describe('End-to-End Sharding Scenarios', () => {
  let shardManager: ShardManager;
  let tenantClient: TenantPrismaClient;
  let queryEngine: CrossShardQueryEngine;
  let migrationOrchestrator: ShardMigrationOrchestrator;
  let monitoringService: ShardMonitoringService;

  beforeAll(async () => {
    // Initialize all components
    shardManager = new ShardManager();
    await shardManager.initialize();
    await shardManager.registerShard(testShardConfigs[0]);
    await shardManager.registerShard(testShardConfigs[1]);
    
    tenantClient = new TenantPrismaClient(shardManager);
    queryEngine = new CrossShardQueryEngine(shardManager);
    migrationOrchestrator = new ShardMigrationOrchestrator(shardManager);
    monitoringService = new ShardMonitoringService(shardManager);
    
    monitoringService.start();
  });

  afterAll(async () => {
    monitoringService.stop();
    await tenantClient.close();
    await shardManager.shutdown();
  });

  it('should handle complete tenant lifecycle', async () => {
    const tenantId = 'e2e-tenant-1';
    
    // 1. Create tenant data
    const client = await tenantClient.getClient(tenantId);
    expect(client).toBeDefined();
    
    // 2. Query tenant data
    const stats = await tenantClient.getTenantStats(tenantId);
    expect(stats).toHaveProperty('users');
    expect(stats).toHaveProperty('projects');
    
    // 3. Execute cross-shard query
    const crossShardResult = await queryEngine.executeQuery({
      sql: 'SELECT COUNT(*) FROM users',
      aggregation: AggregationType.COUNT
    });
    expect(crossShardResult.shardsQueried.length).toBeGreaterThan(0);
    
    // 4. Check shard health
    const healthStatus = monitoringService.getHealthStatus();
    expect(healthStatus.size).toBeGreaterThan(0);
    
    // 5. Plan migration (but don't execute in test)
    const migrationPlan = await migrationOrchestrator.createMigrationPlan(
      tenantId,
      'shard-test-2'
    );
    expect(migrationPlan.status).toBe('planned');
  });

  it('should handle high load scenario', async () => {
    const operations = [];
    
    // Simulate 100 concurrent tenant operations
    for (let i = 0; i < 100; i++) {
      operations.push({
        tenantId: `load-tenant-${i}`,
        operation: async (client: any) => {
          // Simulate some database operations
          return { success: true, tenantId: `load-tenant-${i}` };
        }
      });
    }
    
    const startTime = Date.now();
    const results = await tenantClient.executeBatchOperation(operations, { parallel: true });
    const duration = Date.now() - startTime;
    
    expect(results).toHaveLength(100);
    expect(results.filter(r => r.result?.success).length).toBe(100);
    
    // Should complete reasonably quickly with parallel execution
    expect(duration).toBeLessThan(5000);
  });

  it('should handle shard failure gracefully', async () => {
    // Simulate shard failure
    jest.spyOn(shardManager, 'checkShardHealth')
      .mockResolvedValueOnce('unhealthy' as any);
    
    // Monitoring should detect the failure
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const alerts = monitoringService.getAlerts();
    const failureAlert = alerts.find(a => a.type === 'connection_failure');
    
    // System should still function with remaining shards
    const healthyShards = shardManager.getHealthyShardCount();
    expect(healthyShards).toBeGreaterThanOrEqual(1);
  });
});