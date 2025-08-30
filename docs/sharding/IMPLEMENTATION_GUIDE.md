# Database Sharding Implementation Guide

## Table of Contents

1. [Overview](#overview)
2. [Quick Start](#quick-start)
3. [Configuration](#configuration)
4. [API Reference](#api-reference)
5. [Migration Guide](#migration-guide)
6. [Monitoring & Operations](#monitoring--operations)
7. [Troubleshooting](#troubleshooting)
8. [Best Practices](#best-practices)

## Overview

The OL Gulve platform implements a comprehensive horizontal database sharding solution to support enterprise-scale operations with:

- **100M+ documents and AI results**
- **10,000+ concurrent users**
- **Multi-tenant data isolation**
- **Global distribution capability**
- **Sub-100ms query response times**
- **99.99% uptime**

### Key Components

1. **Shard Manager**: Central coordinator for shard operations
2. **Tenant Prisma Client**: Tenant-aware database client
3. **Cross-Shard Query Engine**: Distributed query execution
4. **Migration Orchestrator**: Zero-downtime data migration
5. **Monitoring Service**: Real-time health and performance monitoring

## Quick Start

### Installation

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env

# Initialize database shards
npm run db:shard:init

# Start the application
npm run dev
```

### Basic Usage

```typescript
import { shardManager } from './lib/shard-manager';
import { TenantPrismaClient } from './lib/tenant-prisma';

// Initialize shard manager
await shardManager.initialize();

// Create tenant-aware client
const tenantClient = new TenantPrismaClient(shardManager);

// Get client for specific tenant
const client = await tenantClient.getClient('tenant-123');

// Execute queries
const users = await client.user.findMany();
```

## Configuration

### Environment Variables

```bash
# Primary database (default shard)
DATABASE_URL=postgresql://user:pass@localhost:5432/olgulve
DIRECT_DATABASE_URL=postgresql://user:pass@localhost:5432/olgulve

# Shard configuration
SHARD_CONFIG_PATH=/config/shards.json
ENABLE_AUTO_SHARDING=true
SHARD_REBALANCE_INTERVAL=3600000

# Monitoring
MONITORING_ENABLED=true
MONITORING_INTERVAL=30000
ALERT_WEBHOOK_URL=https://hooks.slack.com/...

# Migration
MIGRATION_BATCH_SIZE=1000
MIGRATION_PARALLEL_WORKERS=4
ENABLE_DUAL_WRITE=true
```

### Shard Configuration File

```json
{
  "shards": [
    {
      "id": "shard-eu-1",
      "name": "Europe Primary",
      "host": "eu-db-1.example.com",
      "port": 5432,
      "database": "olgulve_eu",
      "region": "EU",
      "capacity": {
        "maxConnections": 100,
        "maxStorageGB": 500,
        "maxTenants": 1000,
        "maxDocuments": 10000000
      },
      "replicas": [
        {
          "id": "shard-eu-1-replica-1",
          "host": "eu-db-1-replica.example.com",
          "port": 5432,
          "database": "olgulve_eu",
          "lagThreshold": 1000
        }
      ]
    },
    {
      "id": "shard-us-1",
      "name": "US Primary",
      "host": "us-db-1.example.com",
      "port": 5432,
      "database": "olgulve_us",
      "region": "US",
      "capacity": {
        "maxConnections": 100,
        "maxStorageGB": 500,
        "maxTenants": 1000,
        "maxDocuments": 10000000
      }
    }
  ],
  "routing": {
    "strategy": "hybrid",
    "defaultShard": "shard-eu-1",
    "tenantMappings": {
      "enterprise-customer-1": "shard-dedicated-1",
      "enterprise-customer-2": "shard-dedicated-2"
    }
  }
}
```

## API Reference

### Shard Manager

```typescript
class ShardManager {
  // Initialization
  async initialize(): Promise<void>
  async shutdown(): Promise<void>
  
  // Shard management
  async registerShard(config: ShardConfig): Promise<void>
  async unregisterShard(shardId: string): Promise<void>
  async discoverShards(): Promise<ShardInfo[]>
  
  // Routing
  routeQuery(key: ShardKey, operation?: 'read' | 'write'): ShardRoute
  getShardForTenant(tenantId: string): string
  
  // Health monitoring
  async checkShardHealth(shardId: string): Promise<ShardStatus>
  async monitorAllShards(): Promise<Map<string, ShardStatus>>
  
  // Rebalancing
  async initiateRebalancing(): Promise<RebalancingPlan>
  async executeRebalancing(plan: RebalancingPlan): Promise<void>
  
  // Utilities
  getConnection(shardId: string): PrismaClient | undefined
  getShardCount(): number
  getHealthyShardCount(): number
  getTotalCapacity(): ShardCapacity
}
```

### Tenant Prisma Client

```typescript
class TenantPrismaClient {
  // Client management
  async getClient(tenantId: string, options?: QueryOptions): Promise<PrismaClient>
  
  // Query execution
  async executeRawQuery<T>(
    tenantId: string,
    query: string,
    params?: any[],
    options?: QueryOptions
  ): Promise<T>
  
  // Transactions
  async executeTransaction<T>(
    tenantId: string,
    transactionFn: (client: PrismaClient) => Promise<T>
  ): Promise<T>
  
  // Batch operations
  async executeBatchOperation<T>(
    operations: BatchOperation<T>[],
    options?: BatchOptions
  ): Promise<BatchResult<T>[]>
  
  // Statistics
  async getTenantStats(tenantId: string): Promise<TenantStats>
  
  // Cache management
  getCacheStats(): CacheStatistics
  clearCache(): void
  
  // Cleanup
  async close(): Promise<void>
}
```

### Cross-Shard Query Engine

```typescript
class CrossShardQueryEngine {
  // Query execution
  async executeQuery(query: CrossShardQuery): Promise<QueryResult>
  
  // Statistics
  getQueryStats(queryId?: string): QueryStatistics | QueryStatistics[]
  
  // Cache management
  clearCache(): void
}

interface CrossShardQuery {
  sql: string
  params?: any[]
  shards?: string[]
  aggregation?: AggregationType
  orderBy?: OrderByClause
  limit?: number
  offset?: number
  timeout?: number
}
```

### Migration Orchestrator

```typescript
class ShardMigrationOrchestrator {
  // Migration planning
  async createMigrationPlan(
    tenantId: string,
    targetShardId: string
  ): Promise<MigrationPlan>
  
  // Migration execution
  async executeMigration(planId: string): Promise<void>
  async cancelMigration(planId: string): Promise<void>
  
  // Progress tracking
  getMigrationProgress(planId: string): MigrationProgress | null
  getActiveMigrations(): MigrationPlan[]
}
```

### Monitoring Service

```typescript
class ShardMonitoringService {
  // Service control
  start(): void
  stop(): void
  
  // Health monitoring
  getHealthStatus(): Map<string, ShardHealthReport>
  async getCapacityMetrics(shardId: string): Promise<CapacityMetrics>
  
  // Alerts
  getAlerts(shardId?: string, acknowledged?: boolean): Alert[]
  acknowledgeAlert(alertId: string): boolean
  
  // Performance
  getPerformanceTrends(shardId: string, duration?: number): PerformanceMetrics[]
  
  // Reporting
  generateReport(): MonitoringReport
}
```

## Migration Guide

### Migrating from Single Database

#### Step 1: Prepare Shards

```bash
# Create shard databases
psql -c "CREATE DATABASE olgulve_shard_1"
psql -c "CREATE DATABASE olgulve_shard_2"

# Run migrations on each shard
npm run db:migrate -- --shard=shard-1
npm run db:migrate -- --shard=shard-2
```

#### Step 2: Configure Sharding

```typescript
// config/sharding.ts
export const shardingConfig = {
  shards: [
    { id: 'shard-1', /* ... */ },
    { id: 'shard-2', /* ... */ }
  ],
  migrationStrategy: 'gradual', // or 'immediate'
  dualWritePeriod: 86400000 // 24 hours
};
```

#### Step 3: Migrate Data

```typescript
// scripts/migrate-to-shards.ts
import { ShardMigrationOrchestrator } from '../services/shard-migration';

async function migrateToShards() {
  const orchestrator = new ShardMigrationOrchestrator(shardManager);
  
  // Get all tenants
  const tenants = await getAllTenants();
  
  // Create migration plans
  for (const tenant of tenants) {
    const targetShard = selectTargetShard(tenant);
    const plan = await orchestrator.createMigrationPlan(
      tenant.id,
      targetShard
    );
    
    // Execute migration
    await orchestrator.executeMigration(plan.id);
    
    // Monitor progress
    const interval = setInterval(async () => {
      const progress = orchestrator.getMigrationProgress(plan.id);
      console.log(`Migration ${progress.percentage}% complete`);
      
      if (progress.percentage >= 100) {
        clearInterval(interval);
      }
    }, 5000);
  }
}
```

### Adding New Shards

```typescript
// Add new shard at runtime
await shardManager.registerShard({
  id: 'shard-new-1',
  name: 'New Shard',
  host: 'new-db.example.com',
  port: 5432,
  database: 'olgulve_new',
  capacity: {
    maxConnections: 100,
    maxStorageGB: 500,
    maxTenants: 1000,
    maxDocuments: 10000000
  }
});

// Rebalance data
const plan = await shardManager.initiateRebalancing();
await shardManager.executeRebalancing(plan);
```

## Monitoring & Operations

### Health Checks

```typescript
// Check individual shard health
const health = await shardManager.checkShardHealth('shard-1');
console.log(`Shard health: ${health}`);

// Get comprehensive health report
const report = monitoringService.generateReport();
console.log(`Healthy shards: ${report.summary.healthyShards}`);
console.log(`Critical alerts: ${report.alerts.critical}`);
```

### Performance Monitoring

```typescript
// Get performance metrics
const metrics = monitoringService.getPerformanceTrends('shard-1', 3600000);

// Analyze query performance
const queryStats = queryEngine.getQueryStats();
const slowQueries = queryStats.filter(s => s.avgExecutionTime > 1000);
```

### Alert Management

```typescript
// Set up alert handlers
monitoringService.on('alertCreated', (alert) => {
  if (alert.severity === 'critical') {
    // Send to PagerDuty
    await notifyOncall(alert);
  } else if (alert.severity === 'warning') {
    // Send to Slack
    await sendSlackNotification(alert);
  }
});

// Acknowledge alerts
const alerts = monitoringService.getAlerts(undefined, false);
for (const alert of alerts) {
  if (isResolved(alert)) {
    monitoringService.acknowledgeAlert(alert.id);
  }
}
```

### Capacity Planning

```typescript
// Get capacity metrics
const capacity = await monitoringService.getCapacityMetrics('shard-1');

console.log(`Storage used: ${capacity.usedStorage}GB / ${capacity.totalStorage}GB`);
console.log(`Estimated days until full: ${capacity.estimatedCapacityDays}`);

// Plan for expansion
if (capacity.estimatedCapacityDays < 30) {
  await planShardExpansion(capacity.shardId);
}
```

## Troubleshooting

### Common Issues

#### Issue: High Query Latency

**Symptoms**: Queries taking longer than expected

**Solutions**:
1. Check shard health status
2. Review slow query logs
3. Analyze query plans
4. Consider adding indexes
5. Enable query result caching

```typescript
// Diagnose slow queries
const stats = queryEngine.getQueryStats();
const slowQueries = stats.filter(s => s.maxExecutionTime > 5000);

// Enable caching for frequently used queries
const result = await queryEngine.executeQuery({
  sql: 'SELECT COUNT(*) FROM documents',
  aggregation: AggregationType.COUNT,
  // This query will be cached
});
```

#### Issue: Uneven Data Distribution

**Symptoms**: Some shards overloaded while others underutilized

**Solutions**:
1. Review tenant distribution
2. Initiate rebalancing
3. Adjust sharding strategy

```typescript
// Check shard distribution
const shards = await shardManager.discoverShards();
for (const shard of shards) {
  console.log(`${shard.id}: ${shard.tenants.length} tenants`);
}

// Rebalance if needed
if (isUnbalanced(shards)) {
  const plan = await shardManager.initiateRebalancing();
  await shardManager.executeRebalancing(plan);
}
```

#### Issue: Migration Failures

**Symptoms**: Data migration fails or gets stuck

**Solutions**:
1. Check migration logs
2. Verify network connectivity
3. Ensure sufficient resources
4. Retry with smaller batch size

```typescript
// Retry failed migration with adjusted settings
const orchestrator = new ShardMigrationOrchestrator(shardManager, {
  batchSize: 500, // Smaller batch
  parallelWorkers: 2, // Fewer workers
  maxRetries: 5 // More retries
});

await orchestrator.executeMigration(planId);
```

### Debugging Tools

```bash
# Check shard status
npm run shard:status

# Analyze query performance
npm run shard:analyze-queries

# Verify data consistency
npm run shard:verify-consistency -- --tenant=tenant-123

# Export monitoring metrics
npm run shard:export-metrics -- --format=json
```

## Best Practices

### 1. Shard Key Selection

- **Use tenant ID as primary shard key** for multi-tenant applications
- **Consider geographic distribution** for global applications
- **Avoid hot spots** by ensuring even distribution
- **Plan for growth** when selecting shard keys

### 2. Query Optimization

```typescript
// Good: Query with shard hint
const result = await tenantClient.executeRawQuery(
  'tenant-123',
  'SELECT * FROM projects WHERE status = $1',
  ['active'],
  { readOnly: true } // Use read replica
);

// Better: Use cached queries for aggregations
const count = await queryEngine.executeQuery({
  sql: 'SELECT COUNT(*) FROM documents',
  aggregation: AggregationType.COUNT
  // Will be cached automatically
});
```

### 3. Migration Best Practices

- **Always test migrations** in staging environment
- **Use dual-write** for zero-downtime migrations
- **Verify data consistency** after migration
- **Keep migration windows small** (migrate in batches)
- **Monitor performance** during migration

### 4. Monitoring Configuration

```typescript
// Configure appropriate thresholds
const monitoringConfig = {
  alertThresholds: {
    cpuUsage: 80, // Alert at 80% CPU
    memoryUsage: 85, // Alert at 85% memory
    connectionUtilization: 90, // Alert at 90% connections
    queryLatency: 1000, // Alert if queries > 1s
    replicationLag: 60000, // Alert if lag > 1 minute
    diskUsage: 90, // Alert at 90% disk
    errorRate: 5 // Alert if error rate > 5%
  },
  enableAutoRecovery: true, // Enable automatic recovery
  enableAlerts: true // Enable alert notifications
};
```

### 5. Capacity Management

- **Monitor growth trends** regularly
- **Plan for 20% headroom** in capacity
- **Automate scaling** where possible
- **Archive old data** to reduce storage needs

### 6. Security Considerations

```typescript
// Implement row-level security
client.$use(async (params, next) => {
  // Add tenant filtering
  if (params.model && tenantModels.includes(params.model)) {
    params.args = params.args || {};
    params.args.where = {
      ...params.args.where,
      tenantId: getCurrentTenantId()
    };
  }
  return next(params);
});

// Encrypt sensitive data
const encryptedData = encrypt(sensitiveData, shardKey);
```

### 7. Testing Strategies

```typescript
// Test shard failover
describe('Shard Failover', () => {
  it('should handle shard failure gracefully', async () => {
    // Simulate shard failure
    await simulateShardFailure('shard-1');
    
    // Verify system continues to function
    const result = await queryEngine.executeQuery({
      sql: 'SELECT 1',
      shards: ['shard-2'] // Use remaining shard
    });
    
    expect(result).toBeDefined();
  });
});
```

## Performance Benchmarks

### Expected Performance Metrics

| Operation | Single Shard | 10 Shards | 100 Shards |
|-----------|-------------|-----------|------------|
| Simple Query | <10ms | <15ms | <20ms |
| Complex Join | <50ms | <75ms | <100ms |
| Aggregation | <100ms | <150ms | <200ms |
| Cross-Shard Query | N/A | <200ms | <500ms |
| Write Operation | <20ms | <25ms | <30ms |
| Batch Insert (1000 rows) | <500ms | <600ms | <800ms |

### Scaling Characteristics

- **Linear scalability** up to 100 shards
- **Sub-linear overhead** for cross-shard operations
- **Constant time** tenant routing
- **Logarithmic** rebalancing complexity

## Conclusion

The sharding implementation provides a robust, scalable solution for enterprise-level database operations. By following this guide and best practices, you can effectively manage data at scale while maintaining performance and reliability.

For additional support, consult the API documentation or contact the development team.