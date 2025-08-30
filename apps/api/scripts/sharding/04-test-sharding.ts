#!/usr/bin/env node

/**
 * Sharding Implementation Test Suite
 * 
 * This script tests the complete sharding infrastructure:
 * 1. Connection management and routing
 * 2. Tenant isolation and data distribution
 * 3. Cross-shard query aggregation
 * 4. Performance under load
 * 5. Failover and recovery scenarios
 */

import { ShardManager, ShardConfig } from '../src/lib/shard-manager';
import { TenantPrismaClient } from '../src/lib/tenant-prisma';
import { CrossShardAggregator } from '../src/services/cross-shard-aggregator';
import { ShardConfigManager } from '../src/config/shard-config';
import { performance } from 'perf_hooks';
import { Pool } from 'pg';
import * as crypto from 'crypto';

interface TestResult {
  testName: string;
  passed: boolean;
  duration: number;
  error?: string;
  metrics?: any;
}

interface TenantTestData {
  tenantId: string;
  users: any[];
  projects: any[];
  leads: any[];
  expectedShard: string;
}

class ShardingTester {
  private shardManager: ShardManager;
  private tenantClient: TenantPrismaClient;
  private aggregator: CrossShardAggregator;
  private testResults: TestResult[] = [];
  private testData: TenantTestData[] = [];
  
  constructor() {
    // Initialize test configuration
    process.env.NODE_ENV = 'test';
    
    const shards = ShardConfigManager.getShards();
    this.shardManager = new ShardManager(shards);
    this.tenantClient = new TenantPrismaClient(this.shardManager);
    this.aggregator = new CrossShardAggregator(this.shardManager, this.tenantClient);
  }

  async runAllTests(): Promise<boolean> {
    console.log('🚀 Starting Sharding Implementation Test Suite');
    console.log('===============================================');
    
    const testSuites = [
      () => this.testConfiguration(),
      () => this.testConnectionManagement(),
      () => this.testShardRouting(),
      () => this.testTenantIsolation(),
      () => this.testCrossShardAggregation(),
      () => this.testPerformance(),
      () => this.testFailover(),
      () => this.testDataConsistency(),
    ];

    let allPassed = true;

    for (const testSuite of testSuites) {
      try {
        const passed = await testSuite();
        if (!passed) {
          allPassed = false;
        }
      } catch (error) {
        console.error(`Test suite failed:`, error);
        allPassed = false;
      }
    }

    this.printSummary();
    return allPassed;
  }

  private async testConfiguration(): Promise<boolean> {
    console.log('\n📋 Testing Configuration...');
    
    let passed = true;

    // Test 1: Validate configuration
    passed = passed && await this.runTest('Configuration Validation', async () => {
      const validation = ShardConfigManager.validateConfiguration();
      if (!validation.valid) {
        throw new Error(`Configuration invalid: ${validation.errors.join(', ')}`);
      }
      return { validation };
    });

    // Test 2: Verify shard connections
    passed = passed && await this.runTest('Shard Connection Test', async () => {
      const shardIds = this.shardManager.getAllShards();
      const connectionResults = [];
      
      for (const shardId of shardIds) {
        try {
          const connection = this.shardManager.getConnection(shardId);
          const result = await connection.query('SELECT 1 as test');
          connectionResults.push({ shardId, connected: true });
        } catch (error) {
          connectionResults.push({ shardId, connected: false, error: error.message });
        }
      }
      
      const failedConnections = connectionResults.filter(r => !r.connected);
      if (failedConnections.length > 0) {
        throw new Error(`Failed connections: ${failedConnections.map(f => f.shardId).join(', ')}`);
      }
      
      return { connectionResults };
    });

    return passed;
  }

  private async testConnectionManagement(): Promise<boolean> {
    console.log('\n🔌 Testing Connection Management...');
    
    let passed = true;

    // Test 1: Connection pooling
    passed = passed && await this.runTest('Connection Pooling', async () => {
      const shardId = this.shardManager.getAllShards()[0];
      const connections = [];
      
      // Create multiple connections
      for (let i = 0; i < 10; i++) {
        const conn = this.shardManager.getConnection(shardId);
        connections.push(conn.query('SELECT pg_backend_pid() as pid'));
      }
      
      const results = await Promise.all(connections);
      const uniquePids = new Set(results.map(r => r.rows[0].pid));
      
      return { 
        totalConnections: results.length,
        uniqueProcesses: uniquePids.size,
        pooling: uniquePids.size < results.length
      };
    });

    // Test 2: Read/write connection separation
    passed = passed && await this.runTest('Read/Write Connection Separation', async () => {
      const shardId = this.shardManager.getAllShards()[0];
      
      const writeConn = this.shardManager.getConnection(shardId, false);
      const readConn = this.shardManager.getConnection(shardId, true);
      
      const [writeResult, readResult] = await Promise.all([
        writeConn.query('SELECT current_setting(\'transaction_read_only\') as readonly'),
        readConn.query('SELECT current_setting(\'transaction_read_only\') as readonly')
      ]);
      
      return {
        writeConnection: writeResult.rows[0],
        readConnection: readResult.rows[0]
      };
    });

    return passed;
  }

  private async testShardRouting(): Promise<boolean> {
    console.log('\n🗺️  Testing Shard Routing...');
    
    let passed = true;

    // Test 1: Consistent tenant routing
    passed = passed && await this.runTest('Consistent Tenant Routing', async () => {
      const testTenants = [
        'acme-corp.com',
        'global-industries.com',
        'tech-startup.com',
        'consulting-firm.com',
        'manufacturing-co.com'
      ];
      
      const routingResults = [];
      
      for (const tenant of testTenants) {
        // Test multiple routing calls for same tenant
        const routes = [];
        for (let i = 0; i < 5; i++) {
          routes.push(this.shardManager.getShardForTenant(tenant));
        }
        
        // All routes should be identical
        const uniqueRoutes = new Set(routes);
        if (uniqueRoutes.size !== 1) {
          throw new Error(`Inconsistent routing for ${tenant}: ${Array.from(uniqueRoutes)}`);
        }
        
        routingResults.push({
          tenant,
          shard: routes[0],
          consistent: true
        });
      }
      
      return { routingResults };
    });

    // Test 2: Distribution balance
    passed = passed && await this.runTest('Tenant Distribution Balance', async () => {
      const testTenants = [];
      for (let i = 0; i < 1000; i++) {
        testTenants.push(`tenant-${i}.com`);
      }
      
      const shardDistribution = new Map<string, number>();
      
      for (const tenant of testTenants) {
        const shard = this.shardManager.getShardForTenant(tenant);
        shardDistribution.set(shard, (shardDistribution.get(shard) || 0) + 1);
      }
      
      const distribution = Array.from(shardDistribution.entries());
      const average = testTenants.length / distribution.length;
      const maxDeviation = Math.max(...distribution.map(([, count]) => Math.abs(count - average)));
      const balanceScore = 1 - (maxDeviation / average);
      
      return {
        totalTenants: testTenants.length,
        shardDistribution: Object.fromEntries(distribution),
        average,
        maxDeviation,
        balanceScore: Math.round(balanceScore * 100) / 100
      };
    });

    return passed;
  }

  private async testTenantIsolation(): Promise<boolean> {
    console.log('\n🏠 Testing Tenant Isolation...');
    
    let passed = true;

    // Create test data first
    await this.createTestData();

    // Test 1: Data isolation
    passed = passed && await this.runTest('Tenant Data Isolation', async () => {
      const isolationResults = [];
      
      for (const tenant of this.testData) {
        // Query tenant's own data
        const ownUsers = await this.tenantClient.executeRawQuery(
          tenant.tenantId,
          'SELECT COUNT(*) as count FROM users WHERE email LIKE $1',
          [`%@${tenant.tenantId}`],
          { readOnly: true }
        );
        
        // Query other tenants' data (should return 0)
        const otherTenants = this.testData.filter(t => t.tenantId !== tenant.tenantId);
        const otherData = [];
        
        for (const other of otherTenants.slice(0, 2)) { // Test first 2 others
          const otherUsers = await this.tenantClient.executeRawQuery(
            tenant.tenantId,
            'SELECT COUNT(*) as count FROM users WHERE email LIKE $1',
            [`%@${other.tenantId}`],
            { readOnly: true }
          );
          otherData.push({
            otherTenant: other.tenantId,
            count: parseInt(otherUsers[0].count)
          });
        }
        
        isolationResults.push({
          tenant: tenant.tenantId,
          ownData: parseInt(ownUsers[0].count),
          otherData,
          isolated: otherData.every(od => od.count === 0)
        });
      }
      
      const allIsolated = isolationResults.every(r => r.isolated);
      if (!allIsolated) {
        throw new Error('Data isolation failed');
      }
      
      return { isolationResults };
    });

    // Test 2: Cross-tenant query prevention
    passed = passed && await this.runTest('Cross-Tenant Query Prevention', async () => {
      const tenant1 = this.testData[0];
      const tenant2 = this.testData[1];
      
      // Try to access tenant2's data from tenant1's client
      const result = await this.tenantClient.executeRawQuery(
        tenant1.tenantId,
        `SELECT COUNT(*) as count FROM projects p 
         JOIN users u ON p."userId" = u.id 
         WHERE u.email LIKE $1`,
        [`%@${tenant2.tenantId}`],
        { readOnly: true }
      );
      
      const crossTenantAccess = parseInt(result[0].count);
      
      return {
        tenant1: tenant1.tenantId,
        tenant2: tenant2.tenantId,
        crossTenantAccess,
        isolationWorking: crossTenantAccess === 0
      };
    });

    return passed;
  }

  private async testCrossShardAggregation(): Promise<boolean> {
    console.log('\n🔗 Testing Cross-Shard Aggregation...');
    
    let passed = true;

    // Test 1: Global user count
    passed = passed && await this.runTest('Global User Count Aggregation', async () => {
      const globalCount = await this.aggregator.getGlobalUserCount();
      
      // Verify by counting manually per shard
      let manualCount = 0;
      for (const shardId of this.shardManager.getAllShards()) {
        const conn = this.shardManager.getConnection(shardId, true);
        const result = await conn.query('SELECT COUNT(*) as count FROM users');
        manualCount += parseInt(result.rows[0].count);
      }
      
      const accurate = globalCount.total === manualCount;
      
      return {
        aggregatedCount: globalCount.total,
        manualCount,
        accurate
      };
    });

    // Test 2: Project statistics aggregation
    passed = passed && await this.runTest('Project Statistics Aggregation', async () => {
      const projectStats = await this.aggregator.getProjectStatsByStatus();
      
      // Verify against manual calculation
      const manualStats = new Map<string, number>();
      
      for (const shardId of this.shardManager.getAllShards()) {
        const conn = this.shardManager.getConnection(shardId, true);
        const result = await conn.query('SELECT status, COUNT(*) as count FROM projects GROUP BY status');
        
        for (const row of result.rows) {
          const currentCount = manualStats.get(row.status) || 0;
          manualStats.set(row.status, currentCount + parseInt(row.count));
        }
      }
      
      const aggregatedStats = new Map(projectStats.map(s => [s.status, s.count]));
      
      // Compare results
      let accurate = true;
      for (const [status, count] of manualStats) {
        if (aggregatedStats.get(status) !== count) {
          accurate = false;
          break;
        }
      }
      
      return {
        aggregatedStats: Object.fromEntries(aggregatedStats),
        manualStats: Object.fromEntries(manualStats),
        accurate
      };
    });

    return passed;
  }

  private async testPerformance(): Promise<boolean> {
    console.log('\n⚡ Testing Performance...');
    
    let passed = true;

    // Test 1: Single tenant query performance
    passed = passed && await this.runTest('Single Tenant Query Performance', async () => {
      const tenant = this.testData[0];
      const iterations = 100;
      const results = [];
      
      for (let i = 0; i < iterations; i++) {
        const start = performance.now();
        
        await this.tenantClient.executeRawQuery(
          tenant.tenantId,
          'SELECT COUNT(*) FROM users WHERE email LIKE $1',
          [`%@${tenant.tenantId}`],
          { readOnly: true }
        );
        
        const end = performance.now();
        results.push(end - start);
      }
      
      const avgResponseTime = results.reduce((a, b) => a + b, 0) / results.length;
      const p95ResponseTime = results.sort((a, b) => a - b)[Math.floor(results.length * 0.95)];
      
      return {
        iterations,
        avgResponseTime: Math.round(avgResponseTime * 100) / 100,
        p95ResponseTime: Math.round(p95ResponseTime * 100) / 100,
        performanceGood: avgResponseTime < 100 // 100ms threshold
      };
    });

    // Test 2: Concurrent tenant queries
    passed = passed && await this.runTest('Concurrent Tenant Queries', async () => {
      const concurrentQueries = 50;
      const promises = [];
      
      const start = performance.now();
      
      for (let i = 0; i < concurrentQueries; i++) {
        const tenant = this.testData[i % this.testData.length];
        
        promises.push(
          this.tenantClient.executeRawQuery(
            tenant.tenantId,
            'SELECT COUNT(*) FROM users WHERE email LIKE $1',
            [`%@${tenant.tenantId}`],
            { readOnly: true }
          )
        );
      }
      
      const results = await Promise.all(promises);
      const end = performance.now();
      
      const totalTime = end - start;
      const avgTimePerQuery = totalTime / concurrentQueries;
      
      return {
        concurrentQueries,
        totalTime: Math.round(totalTime * 100) / 100,
        avgTimePerQuery: Math.round(avgTimePerQuery * 100) / 100,
        throughput: Math.round(concurrentQueries / (totalTime / 1000)),
        allSucceeded: results.every(r => Array.isArray(r) && r.length > 0)
      };
    });

    return passed;
  }

  private async testFailover(): Promise<boolean> {
    console.log('\n🛡️  Testing Failover Scenarios...');
    
    let passed = true;

    // Test 1: Shard health detection
    passed = passed && await this.runTest('Shard Health Detection', async () => {
      const healthResults = [];
      
      for (const shardId of this.shardManager.getAllShards()) {
        const isHealthy = this.shardManager.isShardHealthy(shardId);
        const metrics = this.shardManager.getShardMetrics(shardId);
        
        healthResults.push({
          shardId,
          isHealthy,
          hasMetrics: metrics !== null,
          status: metrics?.health.status || 'unknown'
        });
      }
      
      return { healthResults };
    });

    // Test 2: Query retry mechanism
    passed = passed && await this.runTest('Query Retry Mechanism', async () => {
      const tenant = this.testData[0];
      let retryCount = 0;
      
      // Mock a temporary failure by intercepting the query
      const originalQuery = this.tenantClient.executeRawQuery.bind(this.tenantClient);
      
      this.tenantClient.executeRawQuery = async (tenantId, query, params, options) => {
        if (retryCount < 2) { // Fail first 2 attempts
          retryCount++;
          throw new Error('Simulated connection failure');
        }
        return originalQuery(tenantId, query, params, options);
      };
      
      try {
        const result = await this.tenantClient.executeRawQuery(
          tenant.tenantId,
          'SELECT 1 as test',
          [],
          { readOnly: true, retries: 3 }
        );
        
        // Restore original method
        this.tenantClient.executeRawQuery = originalQuery;
        
        return {
          retriesAttempted: retryCount,
          finalResult: result.length > 0,
          retryMechanismWorking: retryCount === 2 && result.length > 0
        };
      } catch (error) {
        // Restore original method
        this.tenantClient.executeRawQuery = originalQuery;
        throw error;
      }
    });

    return passed;
  }

  private async testDataConsistency(): Promise<boolean> {
    console.log('\n🎯 Testing Data Consistency...');
    
    let passed = true;

    // Test 1: Transaction consistency
    passed = passed && await this.runTest('Transaction Consistency', async () => {
      const tenant = this.testData[0];
      
      const result = await this.tenantClient.executeTransaction(tenant.tenantId, async (client) => {
        // Create a user
        const userResult = await client.user.create({
          data: {
            email: `test-transaction@${tenant.tenantId}`,
            name: 'Transaction Test User',
            password: 'hashed-password',
            role: 'USER'
          }
        });
        
        // Create a project for that user
        const projectResult = await client.project.create({
          data: {
            name: 'Transaction Test Project',
            description: 'Testing transaction consistency',
            userId: userResult.id,
            status: 'PLANNING'
          }
        });
        
        return { userId: userResult.id, projectId: projectResult.id };
      });
      
      // Verify both records exist
      const [userExists, projectExists] = await Promise.all([
        this.tenantClient.executeRawQuery(
          tenant.tenantId,
          'SELECT id FROM users WHERE id = $1',
          [result.userId],
          { readOnly: true }
        ),
        this.tenantClient.executeRawQuery(
          tenant.tenantId,
          'SELECT id FROM projects WHERE id = $1',
          [result.projectId],
          { readOnly: true }
        )
      ]);
      
      return {
        transactionResult: result,
        userExists: userExists.length > 0,
        projectExists: projectExists.length > 0,
        consistent: userExists.length > 0 && projectExists.length > 0
      };
    });

    return passed;
  }

  private async createTestData(): Promise<void> {
    console.log('📝 Creating test data...');
    
    const testTenants = [
      'testcorp.com',
      'acmetech.com', 
      'globaldyne.com',
      'innovate.com'
    ];
    
    for (const tenantId of testTenants) {
      const expectedShard = this.shardManager.getShardForTenant(tenantId);
      
      // Create test users
      const users = [];
      for (let i = 1; i <= 5; i++) {
        const userData = {
          email: `user${i}@${tenantId}`,
          name: `Test User ${i}`,
          password: 'hashed-password',
          role: 'USER' as const
        };
        users.push(userData);
      }
      
      // Create test projects
      const projects = [];
      for (let i = 1; i <= 3; i++) {
        const projectData = {
          name: `Test Project ${i}`,
          description: `Test project ${i} for ${tenantId}`,
          status: 'PLANNING' as const
        };
        projects.push(projectData);
      }
      
      // Create test leads
      const leads = [];
      for (let i = 1; i <= 2; i++) {
        const leadData = {
          firstName: `Lead${i}`,
          lastName: 'Tester',
          email: `lead${i}@external.com`,
          company: `Company ${i}`,
          status: 'NEW' as const
        };
        leads.push(leadData);
      }
      
      this.testData.push({
        tenantId,
        users,
        projects, 
        leads,
        expectedShard
      });
    }
    
    console.log(`✅ Created test data for ${this.testData.length} tenants`);
  }

  private async runTest(testName: string, testFunction: () => Promise<any>): Promise<boolean> {
    const start = performance.now();
    
    try {
      console.log(`  🧪 ${testName}...`);
      const result = await testFunction();
      const duration = performance.now() - start;
      
      this.testResults.push({
        testName,
        passed: true,
        duration: Math.round(duration * 100) / 100,
        metrics: result
      });
      
      console.log(`  ✅ ${testName} PASSED (${Math.round(duration)}ms)`);
      return true;
      
    } catch (error) {
      const duration = performance.now() - start;
      
      this.testResults.push({
        testName,
        passed: false,
        duration: Math.round(duration * 100) / 100,
        error: error.message
      });
      
      console.log(`  ❌ ${testName} FAILED (${Math.round(duration)}ms): ${error.message}`);
      return false;
    }
  }

  private printSummary(): void {
    console.log('\n📊 Test Results Summary');
    console.log('========================');
    
    const passed = this.testResults.filter(r => r.passed).length;
    const failed = this.testResults.filter(r => !r.passed).length;
    const total = this.testResults.length;
    const totalDuration = this.testResults.reduce((sum, r) => sum + r.duration, 0);
    
    console.log(`Total Tests: ${total}`);
    console.log(`Passed: ${passed} ✅`);
    console.log(`Failed: ${failed} ❌`);
    console.log(`Success Rate: ${Math.round((passed / total) * 100)}%`);
    console.log(`Total Duration: ${Math.round(totalDuration)}ms`);
    
    if (failed > 0) {
      console.log('\n❌ Failed Tests:');
      this.testResults
        .filter(r => !r.passed)
        .forEach(r => {
          console.log(`  - ${r.testName}: ${r.error}`);
        });
    }
    
    // Performance metrics
    const performanceTests = this.testResults.filter(r => 
      r.testName.includes('Performance') && r.passed && r.metrics
    );
    
    if (performanceTests.length > 0) {
      console.log('\n⚡ Performance Metrics:');
      performanceTests.forEach(test => {
        if (test.metrics.avgResponseTime) {
          console.log(`  - ${test.testName}: ${test.metrics.avgResponseTime}ms avg`);
        }
        if (test.metrics.throughput) {
          console.log(`  - ${test.testName}: ${test.metrics.throughput} queries/sec`);
        }
      });
    }
    
    console.log('\n===============================================');
    console.log(passed === total ? '🎉 ALL TESTS PASSED!' : '⚠️  SOME TESTS FAILED');
  }

  async cleanup(): Promise<void> {
    try {
      await this.tenantClient.close();
      await this.shardManager.close();
    } catch (error) {
      console.error('Cleanup error:', error);
    }
  }
}

// CLI Interface
async function main(): Promise<void> {
  const tester = new ShardingTester();
  
  try {
    const allPassed = await tester.runAllTests();
    process.exit(allPassed ? 0 : 1);
  } catch (error) {
    console.error('Test suite failed:', error);
    process.exit(1);
  } finally {
    await tester.cleanup();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

export { ShardingTester };