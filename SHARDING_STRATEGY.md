# Multi-Database Sharding Strategy for Enterprise Scale

## Executive Summary

This document outlines a comprehensive tenant-based sharding strategy designed to handle 10,000+ tenants with horizontal scalability, consistent performance, and operational excellence. The architecture uses hash-based distribution with configurable shard counts, connection pooling, and advanced cross-shard query handling.

### Key Objectives
- Support 10,000+ active tenants across multiple database shards
- Achieve sub-200ms response times for 95% of queries
- Provide horizontal scalability with linear performance characteristics
- Ensure 99.9% uptime with automatic failover capabilities
- Minimize operational complexity while maximizing performance

## 1. Sharding Architecture Design

### 1.1 Overview
- **Sharding Type**: Horizontal partitioning by tenant/customer
- **Database**: PostgreSQL with logical replication
- **Routing Strategy**: Application-level routing with connection pooling
- **Consistency Model**: Strong consistency within shards, eventual consistency across shards

### 1.2 Shard Distribution Strategy

#### Primary Sharding Key: Tenant ID
```sql
-- Tenant identification through user organization
CREATE OR REPLACE FUNCTION get_tenant_id(user_id TEXT) 
RETURNS TEXT AS $$
BEGIN
  -- Extract tenant from user email domain or explicit tenant assignment
  RETURN COALESCE(
    (SELECT tenant_id FROM user_tenant_mapping WHERE user_id = $1),
    SPLIT_PART((SELECT email FROM users WHERE id = $1), '@', 2)
  );
END;
$$ LANGUAGE plpgsql;
```

#### Shard Allocation Algorithm
```javascript
// Consistent hashing for shard selection
function getShardForTenant(tenantId) {
  const hash = crypto.createHash('sha256').update(tenantId).digest('hex');
  const hashValue = parseInt(hash.substring(0, 8), 16);
  return `shard_${hashValue % TOTAL_SHARDS}`;
}
```

### 1.3 Shard Architecture

```mermaid
graph TB
    A[Application Layer] --> B[Routing Layer]
    B --> C[Shard Manager]
    C --> D[Connection Pool Manager]
    
    D --> E[Shard 1<br/>Tenant A,B,C]
    D --> F[Shard 2<br/>Tenant D,E,F]
    D --> G[Shard 3<br/>Tenant G,H,I]
    D --> H[Shard N<br/>Tenant X,Y,Z]
    
    E --> E1[Primary]
    E --> E2[Replica 1]
    E --> E3[Replica 2]
    
    F --> F1[Primary]
    F --> F2[Replica 1]
    F --> F3[Replica 2]
```

## 2. Database Routing Layer Implementation

### 2.1 Shard Manager Service

```typescript
// /apps/api/src/lib/shard-manager.ts
import { createHash } from 'crypto';
import { Pool } from 'pg';

interface ShardConfig {
  id: string;
  host: string;
  port: number;
  database: string;
  primary: boolean;
  weight: number;
  tenants: string[];
}

export class ShardManager {
  private shards: Map<string, Pool[]> = new Map();
  private tenantShardMap: Map<string, string> = new Map();
  private config: ShardConfig[];

  constructor(config: ShardConfig[]) {
    this.config = config;
    this.initializeConnections();
    this.buildTenantMap();
  }

  private initializeConnections(): void {
    this.config.forEach(shard => {
      const connections = [
        new Pool({
          host: shard.host,
          port: shard.port,
          database: shard.database,
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          max: 20,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 2000,
        })
      ];

      // Add read replicas if available
      shard.replicas?.forEach(replica => {
        connections.push(new Pool({
          host: replica.host,
          port: replica.port,
          database: replica.database,
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          max: 10,
        }));
      });

      this.shards.set(shard.id, connections);
    });
  }

  public getShardForTenant(tenantId: string): string {
    if (this.tenantShardMap.has(tenantId)) {
      return this.tenantShardMap.get(tenantId)!;
    }

    // Consistent hashing for new tenants
    const hash = createHash('sha256').update(tenantId).digest('hex');
    const hashValue = parseInt(hash.substring(0, 8), 16);
    const shardIndex = hashValue % this.config.length;
    const shardId = this.config[shardIndex].id;
    
    this.tenantShardMap.set(tenantId, shardId);
    return shardId;
  }

  public getConnection(shardId: string, readOnly: boolean = false): Pool {
    const connections = this.shards.get(shardId);
    if (!connections) {
      throw new Error(`Shard ${shardId} not found`);
    }

    // Primary for writes, replica for reads
    return readOnly && connections.length > 1 
      ? connections[Math.floor(Math.random() * (connections.length - 1)) + 1]
      : connections[0];
  }
}
```

### 2.2 Tenant-Aware Prisma Client

```typescript
// /apps/api/src/lib/tenant-prisma.ts
import { PrismaClient } from '@prisma/client';
import { ShardManager } from './shard-manager';

export class TenantPrismaClient {
  private shardManager: ShardManager;
  private clients: Map<string, PrismaClient> = new Map();

  constructor(shardManager: ShardManager) {
    this.shardManager = shardManager;
  }

  public async getClient(tenantId: string, readOnly: boolean = false): Promise<PrismaClient> {
    const shardId = this.shardManager.getShardForTenant(tenantId);
    const clientKey = `${shardId}_${readOnly ? 'read' : 'write'}`;

    if (!this.clients.has(clientKey)) {
      const connection = this.shardManager.getConnection(shardId, readOnly);
      const client = new PrismaClient({
        datasource: {
          url: connection.options.connectionString,
        },
      });
      this.clients.set(clientKey, client);
    }

    return this.clients.get(clientKey)!;
  }

  public async executeQuery(tenantId: string, query: string, params: any[] = [], readOnly: boolean = false) {
    const client = await this.getClient(tenantId, readOnly);
    return client.$queryRawUnsafe(query, ...params);
  }
}
```

## 3. Data Migration Strategy

### 3.1 Migration Planning

#### Phase 1: Preparation
```bash
#!/bin/bash
# /apps/api/scripts/migration/prepare-sharding.sh

# 1. Analyze current data distribution
echo "Analyzing tenant distribution..."
psql $DATABASE_URL -c "
  SELECT 
    SPLIT_PART(email, '@', 2) as domain,
    COUNT(*) as user_count,
    SUM(project_count) as total_projects
  FROM (
    SELECT u.email, COUNT(p.id) as project_count
    FROM users u
    LEFT JOIN projects p ON u.id = p.\"userId\"
    GROUP BY u.id, u.email
  ) user_projects
  GROUP BY SPLIT_PART(email, '@', 2)
  ORDER BY user_count DESC;
"

# 2. Create tenant mapping
echo "Creating tenant mapping..."
psql $DATABASE_URL -c "
  CREATE TABLE IF NOT EXISTS tenant_shard_mapping (
    tenant_id VARCHAR(255) PRIMARY KEY,
    shard_id VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    migrated_at TIMESTAMP
  );
"
```

#### Phase 2: Shard Setup
```sql
-- Create identical schema on each shard
-- /apps/api/scripts/migration/setup-shard.sql

DO $$
DECLARE
    shard_name TEXT;
    shard_configs TEXT[] := ARRAY['shard_1', 'shard_2', 'shard_3', 'shard_4'];
BEGIN
    FOREACH shard_name IN ARRAY shard_configs LOOP
        EXECUTE format('CREATE DATABASE %I', shard_name);
        
        -- Run schema migration on each shard
        EXECUTE format('
            COPY (
                SELECT pg_get_ddl_command(c.oid) 
                FROM pg_class c 
                WHERE c.relnamespace = ''public''::regnamespace
            ) TO PROGRAM ''psql -d %I''
        ', shard_name);
    END LOOP;
END $$;
```

### 3.2 Data Migration Process

```typescript
// /apps/api/scripts/migration/migrate-tenant-data.ts

interface MigrationJob {
  tenantId: string;
  sourceConnection: Pool;
  targetConnection: Pool;
  tables: string[];
  batchSize: number;
}

class TenantDataMigrator {
  async migrateTenant(job: MigrationJob): Promise<void> {
    const { tenantId, sourceConnection, targetConnection, tables } = job;
    
    try {
      await targetConnection.query('BEGIN');
      
      for (const table of tables) {
        await this.migrateTable(table, tenantId, sourceConnection, targetConnection);
      }
      
      await targetConnection.query('COMMIT');
      await this.updateMigrationStatus(tenantId, 'completed');
      
    } catch (error) {
      await targetConnection.query('ROLLBACK');
      await this.updateMigrationStatus(tenantId, 'failed', error.message);
      throw error;
    }
  }

  private async migrateTable(
    tableName: string, 
    tenantId: string, 
    source: Pool, 
    target: Pool
  ): Promise<void> {
    
    // Get tenant filter conditions
    const conditions = this.getTenantConditions(tableName, tenantId);
    
    let offset = 0;
    const batchSize = 1000;
    
    while (true) {
      const query = `
        SELECT * FROM ${tableName} 
        WHERE ${conditions}
        ORDER BY created_at
        LIMIT ${batchSize} OFFSET ${offset}
      `;
      
      const result = await source.query(query);
      
      if (result.rows.length === 0) break;
      
      // Bulk insert into target shard
      await this.bulkInsert(target, tableName, result.rows);
      
      offset += batchSize;
      
      // Progress logging
      console.log(`Migrated ${offset} records from ${tableName} for tenant ${tenantId}`);
    }
  }

  private getTenantConditions(tableName: string, tenantId: string): string {
    const tenantFilters = {
      users: `email LIKE '%@${tenantId}'`,
      projects: `"userId" IN (SELECT id FROM users WHERE email LIKE '%@${tenantId}')`,
      leads: `"createdById" IN (SELECT id FROM users WHERE email LIKE '%@${tenantId}')`,
      // Add conditions for all tables
    };
    
    return tenantFilters[tableName] || 'FALSE';
  }
}
```

## 4. Cross-Shard Query Handling

### 4.1 Aggregation Service

```typescript
// /apps/api/src/services/cross-shard-aggregator.ts

export class CrossShardAggregator {
  constructor(private shardManager: ShardManager) {}

  async aggregateAcrossShards<T>(
    query: string,
    aggregationFunction: (results: T[][]) => T[]
  ): Promise<T[]> {
    const promises = Array.from(this.shardManager.getAllShards()).map(async (shardId) => {
      const client = await this.shardManager.getConnection(shardId, true);
      return client.query(query);
    });

    const results = await Promise.all(promises);
    return aggregationFunction(results.map(r => r.rows));
  }

  // Example: Global project statistics
  async getGlobalProjectStats(): Promise<ProjectStats> {
    const query = `
      SELECT 
        status,
        COUNT(*) as count,
        AVG(EXTRACT(EPOCH FROM (updated_at - created_at))) as avg_duration
      FROM projects 
      GROUP BY status
    `;

    return this.aggregateAcrossShards(query, (shardResults) => {
      const combined = new Map<string, { count: number, duration: number }>();
      
      shardResults.forEach(shardData => {
        shardData.forEach(row => {
          const existing = combined.get(row.status) || { count: 0, duration: 0 };
          combined.set(row.status, {
            count: existing.count + parseInt(row.count),
            duration: (existing.duration + parseFloat(row.avg_duration)) / 2
          });
        });
      });

      return Array.from(combined.entries()).map(([status, data]) => ({
        status,
        ...data
      }));
    });
  }
}
```

### 4.2 Search and Reporting Service

```typescript
// /apps/api/src/services/distributed-search.ts

export class DistributedSearchService {
  async searchAcrossTenants(
    query: SearchQuery,
    allowedTenants: string[]
  ): Promise<SearchResult[]> {
    
    // Group tenants by shard for efficient querying
    const shardTenantMap = new Map<string, string[]>();
    allowedTenants.forEach(tenantId => {
      const shardId = this.shardManager.getShardForTenant(tenantId);
      const tenants = shardTenantMap.get(shardId) || [];
      tenants.push(tenantId);
      shardTenantMap.set(shardId, tenants);
    });

    // Execute search on relevant shards only
    const searchPromises = Array.from(shardTenantMap.entries()).map(
      ([shardId, tenants]) => this.searchInShard(shardId, query, tenants)
    );

    const results = await Promise.all(searchPromises);
    return this.mergeAndRankResults(results, query);
  }
}
```

## 5. Shard Rebalancing Procedures

### 5.1 Rebalancing Strategy

```typescript
// /apps/api/src/services/shard-rebalancer.ts

export class ShardRebalancer {
  async analyzeShardBalance(): Promise<BalanceReport> {
    const shardMetrics = await this.collectShardMetrics();
    
    return {
      overloadedShards: shardMetrics.filter(s => s.loadFactor > 0.8),
      underloadedShards: shardMetrics.filter(s => s.loadFactor < 0.3),
      recommendations: this.generateRebalancingPlan(shardMetrics)
    };
  }

  async rebalanceTenant(tenantId: string, fromShard: string, toShard: string): Promise<void> {
    const migrationPlan = await this.createMigrationPlan(tenantId, fromShard, toShard);
    
    try {
      // 1. Start replication lag monitoring
      const replicationMonitor = new ReplicationMonitor([fromShard, toShard]);
      
      // 2. Copy data to new shard
      await this.copyTenantData(tenantId, fromShard, toShard);
      
      // 3. Update routing table (atomic operation)
      await this.updateTenantRouting(tenantId, toShard);
      
      // 4. Verify data integrity
      await this.verifyMigrationIntegrity(tenantId, fromShard, toShard);
      
      // 5. Clean up old data
      await this.cleanupOldShardData(tenantId, fromShard);
      
    } catch (error) {
      // Rollback on failure
      await this.rollbackRebalancing(tenantId, fromShard);
      throw error;
    }
  }

  private async createMigrationPlan(
    tenantId: string, 
    fromShard: string, 
    toShard: string
  ): Promise<MigrationPlan> {
    
    const dataSize = await this.estimateTenantDataSize(tenantId);
    const estimatedDuration = dataSize / MIGRATION_THROUGHPUT;
    
    return {
      tenantId,
      fromShard,
      toShard,
      estimatedDuration,
      maintenanceWindow: this.calculateMaintenanceWindow(estimatedDuration),
      rollbackPlan: await this.createRollbackPlan(tenantId, fromShard, toShard)
    };
  }
}
```

### 5.2 Automated Rebalancing

```bash
#!/bin/bash
# /apps/api/scripts/rebalancing/auto-rebalance.sh

# Automated shard rebalancing cron job
# Runs every Sunday at 2 AM during low traffic

LOGFILE="/var/log/shard-rebalancing.log"
METRICS_ENDPOINT="http://localhost:3333/api/diagnostics/shard-metrics"

echo "$(date): Starting automated shard rebalancing analysis" >> $LOGFILE

# Check shard balance
BALANCE_REPORT=$(curl -s $METRICS_ENDPOINT/balance-report)
NEEDS_REBALANCING=$(echo $BALANCE_REPORT | jq '.needsRebalancing')

if [ "$NEEDS_REBALANCING" = "true" ]; then
    echo "$(date): Imbalance detected, starting rebalancing" >> $LOGFILE
    
    # Get rebalancing recommendations
    RECOMMENDATIONS=$(echo $BALANCE_REPORT | jq -r '.recommendations[]')
    
    # Execute rebalancing operations
    echo "$RECOMMENDATIONS" | while read -r rec; do
        TENANT_ID=$(echo $rec | jq -r '.tenantId')
        FROM_SHARD=$(echo $rec | jq -r '.fromShard')
        TO_SHARD=$(echo $rec | jq -r '.toShard')
        
        echo "$(date): Rebalancing tenant $TENANT_ID from $FROM_SHARD to $TO_SHARD" >> $LOGFILE
        
        # Execute rebalancing
        node /apps/api/dist/scripts/rebalance-tenant.js \
            --tenant "$TENANT_ID" \
            --from "$FROM_SHARD" \
            --to "$TO_SHARD" >> $LOGFILE 2>&1
    done
    
else
    echo "$(date): Shards are balanced, no action needed" >> $LOGFILE
fi
```

## 6. Failover and Replication Strategy

### 6.1 Master-Slave Replication Setup

```sql
-- Primary shard configuration
-- postgresql.conf additions for each primary shard

# Replication settings
wal_level = replica
max_wal_senders = 3
max_replication_slots = 3
synchronous_commit = on
synchronous_standby_names = 'replica1,replica2'

# Connection settings
max_connections = 200
shared_buffers = 256MB
effective_cache_size = 1GB

# Monitoring
track_activities = on
track_counts = on
track_io_timing = on
```

```bash
# /apps/api/scripts/replication/setup-replica.sh

#!/bin/bash
# Set up streaming replication for a shard

PRIMARY_HOST=$1
REPLICA_HOST=$2
SHARD_NAME=$3

# Stop replica if running
systemctl stop postgresql@${SHARD_NAME}

# Remove existing data directory
rm -rf /var/lib/postgresql/data/${SHARD_NAME}

# Create base backup from primary
pg_basebackup -h $PRIMARY_HOST -D /var/lib/postgresql/data/${SHARD_NAME} \
    -U replication -P -W -R -X stream

# Set up recovery configuration
cat > /var/lib/postgresql/data/${SHARD_NAME}/standby.signal << EOF
# Standby mode signal file
EOF

cat >> /var/lib/postgresql/data/${SHARD_NAME}/postgresql.conf << EOF
# Standby server configuration
hot_standby = on
max_standby_streaming_delay = 30s
wal_receiver_status_interval = 10s
hot_standby_feedback = on
EOF

# Start replica
systemctl start postgresql@${SHARD_NAME}
systemctl enable postgresql@${SHARD_NAME}

echo "Replica setup complete for shard: $SHARD_NAME"
```

### 6.2 Failover Automation

```typescript
// /apps/api/src/services/failover-manager.ts

export class FailoverManager {
  private healthCheckers: Map<string, NodeJS.Timer> = new Map();
  
  constructor(private shardManager: ShardManager) {
    this.initializeHealthChecking();
  }

  private initializeHealthChecking(): void {
    this.shardManager.getAllShards().forEach(shardId => {
      const checker = setInterval(
        () => this.checkShardHealth(shardId),
        30000 // Check every 30 seconds
      );
      this.healthCheckers.set(shardId, checker);
    });
  }

  private async checkShardHealth(shardId: string): Promise<void> {
    try {
      const connection = this.shardManager.getConnection(shardId);
      const result = await connection.query('SELECT 1');
      
      if (!result) {
        await this.handleShardFailure(shardId);
      }
      
    } catch (error) {
      console.error(`Health check failed for shard ${shardId}:`, error);
      await this.handleShardFailure(shardId);
    }
  }

  private async handleShardFailure(shardId: string): Promise<void> {
    console.log(`Shard ${shardId} failure detected, initiating failover`);
    
    // 1. Mark shard as failed
    await this.markShardAsFailed(shardId);
    
    // 2. Promote replica to primary
    const replicaId = await this.getHealthyReplica(shardId);
    if (replicaId) {
      await this.promoteReplica(shardId, replicaId);
    } else {
      // Emergency: redirect traffic to other shards
      await this.redistributeTraffic(shardId);
    }
    
    // 3. Update routing configuration
    await this.updateRoutingAfterFailover(shardId, replicaId);
    
    // 4. Send alerts
    await this.sendFailoverAlert(shardId, replicaId);
  }

  private async promoteReplica(shardId: string, replicaId: string): Promise<void> {
    // Execute promotion on the replica server
    const promotionScript = `
      # Stop the replica
      systemctl stop postgresql@${replicaId}
      
      # Promote to primary
      pg_promote -D /var/lib/postgresql/data/${replicaId}
      
      # Update configuration
      sed -i '/standby.signal/d' /var/lib/postgresql/data/${replicaId}/postgresql.conf
      
      # Start as primary
      systemctl start postgresql@${replicaId}
      
      echo "Replica ${replicaId} promoted to primary"
    `;
    
    // Execute via SSH or container orchestration
    await this.executeRemoteCommand(replicaId, promotionScript);
  }
}
```

## 7. Monitoring and Health Checks

### 7.1 Comprehensive Monitoring Setup

```typescript
// /apps/api/src/services/shard-monitor.ts

export class ShardMonitor {
  private metrics: Map<string, ShardMetrics> = new Map();

  async collectShardMetrics(): Promise<ShardMetrics[]> {
    const promises = this.shardManager.getAllShards().map(async (shardId) => {
      const metrics = await this.collectSingleShardMetrics(shardId);
      this.metrics.set(shardId, metrics);
      return { shardId, ...metrics };
    });

    return Promise.all(promises);
  }

  private async collectSingleShardMetrics(shardId: string): Promise<ShardMetrics> {
    const connection = this.shardManager.getConnection(shardId, true);
    
    const [connectionStats, diskStats, replicationStats] = await Promise.all([
      this.getConnectionStats(connection),
      this.getDiskUsageStats(connection),
      this.getReplicationStats(connection)
    ]);

    return {
      connections: connectionStats,
      diskUsage: diskStats,
      replication: replicationStats,
      queryPerformance: await this.getQueryPerformance(connection),
      healthStatus: this.calculateHealthStatus(connectionStats, diskStats, replicationStats)
    };
  }

  private async getConnectionStats(connection: Pool): Promise<ConnectionStats> {
    const result = await connection.query(`
      SELECT 
        state,
        COUNT(*) as count,
        AVG(EXTRACT(EPOCH FROM (now() - state_change))) as avg_duration
      FROM pg_stat_activity 
      WHERE datname = current_database()
      GROUP BY state
    `);

    return {
      active: result.rows.find(r => r.state === 'active')?.count || 0,
      idle: result.rows.find(r => r.state === 'idle')?.count || 0,
      waiting: result.rows.find(r => r.state === 'waiting')?.count || 0,
      total: result.rows.reduce((sum, row) => sum + parseInt(row.count), 0)
    };
  }

  private async getDiskUsageStats(connection: Pool): Promise<DiskStats> {
    const result = await connection.query(`
      SELECT 
        pg_database_size(current_database()) as database_size,
        pg_size_pretty(pg_database_size(current_database())) as database_size_pretty
    `);

    return {
      totalSize: parseInt(result.rows[0].database_size),
      totalSizePretty: result.rows[0].database_size_pretty,
      tableSizes: await this.getTableSizes(connection)
    };
  }
}
```

### 7.2 Alerting System

```typescript
// /apps/api/src/services/shard-alerting.ts

export class ShardAlertingService {
  private alertRules: AlertRule[] = [
    {
      metric: 'connection_usage',
      threshold: 80,
      severity: 'warning',
      message: 'Connection pool usage above 80%'
    },
    {
      metric: 'replication_lag',
      threshold: 60, // seconds
      severity: 'critical',
      message: 'Replication lag exceeds 60 seconds'
    },
    {
      metric: 'disk_usage',
      threshold: 90,
      severity: 'critical',
      message: 'Disk usage above 90%'
    },
    {
      metric: 'query_response_time',
      threshold: 5000, // ms
      severity: 'warning',
      message: 'Average query response time above 5 seconds'
    }
  ];

  async evaluateAlerts(metrics: ShardMetrics[]): Promise<Alert[]> {
    const alerts: Alert[] = [];

    metrics.forEach(shardMetrics => {
      this.alertRules.forEach(rule => {
        if (this.shouldAlert(shardMetrics, rule)) {
          alerts.push({
            shardId: shardMetrics.shardId,
            rule,
            value: this.getMetricValue(shardMetrics, rule.metric),
            timestamp: new Date(),
            acknowledged: false
          });
        }
      });
    });

    // Send alerts via configured channels
    if (alerts.length > 0) {
      await this.sendAlerts(alerts);
    }

    return alerts;
  }

  private async sendAlerts(alerts: Alert[]): Promise<void> {
    // Send to multiple channels
    await Promise.all([
      this.sendSlackAlerts(alerts),
      this.sendEmailAlerts(alerts),
      this.logAlerts(alerts)
    ]);
  }
}
```

## 8. Performance Optimization

### 8.1 Connection Pooling Configuration

```typescript
// /apps/api/src/config/connection-pool.ts

export const CONNECTION_POOL_CONFIG = {
  // Per-shard configuration
  maxConnections: 20,
  minConnections: 5,
  acquireTimeoutMillis: 5000,
  idleTimeoutMillis: 300000,
  reapIntervalMillis: 1000,
  
  // Connection validation
  testOnBorrow: true,
  validationQuery: 'SELECT 1',
  
  // Performance tuning
  statementTimeout: 30000,
  queryTimeout: 30000,
  connectionTimeout: 5000,
  
  // Monitoring
  logConnections: process.env.NODE_ENV === 'development',
  logSlowQueries: true,
  slowQueryThreshold: 1000
};

export class OptimizedConnectionPool {
  private pools: Map<string, Pool> = new Map();
  
  createPool(shardConfig: ShardConfig): Pool {
    const pool = new Pool({
      ...CONNECTION_POOL_CONFIG,
      host: shardConfig.host,
      port: shardConfig.port,
      database: shardConfig.database,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });

    // Add connection event handlers
    pool.on('connect', (client) => {
      // Set session parameters for optimal performance
      client.query(`
        SET statement_timeout = ${CONNECTION_POOL_CONFIG.statementTimeout};
        SET lock_timeout = 10000;
        SET idle_in_transaction_session_timeout = 60000;
      `);
    });

    pool.on('error', (err) => {
      console.error('Pool error:', err);
      this.handlePoolError(shardConfig.id, err);
    });

    return pool;
  }
}
```

### 8.2 Query Optimization

```sql
-- Performance indexes for sharded tables
-- /apps/api/scripts/optimization/shard-indexes.sql

-- Users table optimization
CREATE INDEX CONCURRENTLY idx_users_tenant_email 
ON users (SPLIT_PART(email, '@', 2), email);

CREATE INDEX CONCURRENTLY idx_users_created_at_desc 
ON users (created_at DESC);

-- Projects table optimization  
CREATE INDEX CONCURRENTLY idx_projects_user_status 
ON projects ("userId", status);

CREATE INDEX CONCURRENTLY idx_projects_created_at_partial 
ON projects (created_at) 
WHERE status IN ('IN_PROGRESS', 'REVIEW');

-- Composite indexes for common queries
CREATE INDEX CONCURRENTLY idx_projects_tenant_status_date 
ON projects (
    (SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = "userId"),
    status,
    created_at DESC
);

-- Partial indexes for active records
CREATE INDEX CONCURRENTLY idx_active_leads_tenant 
ON leads (
    (SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = "createdById"),
    status,
    created_at DESC
) 
WHERE status NOT IN ('CLOSED_WON', 'CLOSED_LOST');
```

## 9. Backup and Disaster Recovery

### 9.1 Shard-Specific Backup Strategy

```bash
#!/bin/bash
# /apps/api/scripts/backup/shard-backup.sh

BACKUP_DIR="/backups/shards"
RETENTION_DAYS=30
PARALLEL_JOBS=4

# Function to backup a single shard
backup_shard() {
    local shard_id=$1
    local shard_host=$2
    local shard_port=$3
    local shard_db=$4
    
    local backup_file="${BACKUP_DIR}/${shard_id}_$(date +%Y%m%d_%H%M%S).dump"
    
    echo "Starting backup for shard: $shard_id"
    
    # Create compressed backup with parallel processing
    pg_dump \
        -h "$shard_host" \
        -p "$shard_port" \
        -d "$shard_db" \
        -U "$DB_USER" \
        --format=custom \
        --compress=9 \
        --jobs="$PARALLEL_JOBS" \
        --verbose \
        --file="$backup_file"
    
    if [ $? -eq 0 ]; then
        echo "Backup completed successfully: $backup_file"
        
        # Verify backup integrity
        pg_restore --list "$backup_file" > /dev/null 2>&1
        if [ $? -eq 0 ]; then
            echo "Backup verification passed for: $shard_id"
        else
            echo "ERROR: Backup verification failed for: $shard_id"
            exit 1
        fi
        
        # Update backup registry
        echo "$(date '+%Y-%m-%d %H:%M:%S'),$shard_id,$backup_file,$(stat -f%z "$backup_file" 2>/dev/null || stat -c%s "$backup_file")" \
            >> "${BACKUP_DIR}/backup_registry.csv"
            
    else
        echo "ERROR: Backup failed for shard: $shard_id"
        exit 1
    fi
}

# Read shard configuration and backup each shard
while IFS=',' read -r shard_id host port database; do
    if [[ ! "$shard_id" =~ ^#.*$ ]]; then  # Skip comment lines
        backup_shard "$shard_id" "$host" "$port" "$database" &
    fi
done < /etc/shard-config.csv

# Wait for all backup jobs to complete
wait

# Cleanup old backups
find "$BACKUP_DIR" -name "*.dump" -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -name "*.log" -mtime +$RETENTION_DAYS -delete

echo "Shard backup process completed"
```

### 9.2 Point-in-Time Recovery

```bash
#!/bin/bash
# /apps/api/scripts/recovery/pitr-recovery.sh

SHARD_ID=$1
TARGET_TIME=$2
RECOVERY_DIR="/recovery/${SHARD_ID}"

echo "Starting Point-in-Time Recovery for shard: $SHARD_ID to time: $TARGET_TIME"

# Create recovery directory
mkdir -p "$RECOVERY_DIR"
cd "$RECOVERY_DIR"

# Find the appropriate base backup
BASE_BACKUP=$(find /backups/shards -name "${SHARD_ID}_*.dump" -newermt "$TARGET_TIME" | sort | head -1)

if [ -z "$BASE_BACKUP" ]; then
    echo "ERROR: No suitable base backup found before target time"
    exit 1
fi

echo "Using base backup: $BASE_BACKUP"

# Restore base backup
createdb "${SHARD_ID}_recovery"
pg_restore -d "${SHARD_ID}_recovery" -j 4 -v "$BASE_BACKUP"

# Apply WAL files up to target time
cat > recovery.conf << EOF
restore_command = 'cp /backups/wal/${SHARD_ID}/%f %p'
recovery_target_time = '$TARGET_TIME'
recovery_target_action = 'promote'
EOF

# Start recovery instance
pg_ctl -D "$RECOVERY_DIR" -o "-p 5433" start

echo "Point-in-Time Recovery initiated. Monitor logs for completion."
```

## 10. Operational Procedures

### 10.1 Daily Operations Checklist

```bash
#!/bin/bash
# /apps/api/scripts/operations/daily-health-check.sh

LOGFILE="/var/log/shard-operations.log"
ALERT_THRESHOLD_CONNECTION=80
ALERT_THRESHOLD_REPLICATION_LAG=30

echo "$(date): Starting daily shard health check" >> $LOGFILE

# Check each shard's health
for shard in $(cat /etc/shard-list.txt); do
    echo "Checking shard: $shard" >> $LOGFILE
    
    # Connection count check
    CONNECTION_COUNT=$(psql -h $shard -c "SELECT count(*) FROM pg_stat_activity" -t | xargs)
    echo "  Connection count: $CONNECTION_COUNT" >> $LOGFILE
    
    # Replication lag check
    if [ "$shard" != "primary" ]; then
        REPLICATION_LAG=$(psql -h $shard -c "SELECT EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp()))" -t | xargs)
        echo "  Replication lag: ${REPLICATION_LAG}s" >> $LOGFILE
        
        if (( $(echo "$REPLICATION_LAG > $ALERT_THRESHOLD_REPLICATION_LAG" | bc -l) )); then
            echo "ALERT: High replication lag on $shard: ${REPLICATION_LAG}s" >> $LOGFILE
        fi
    fi
    
    # Disk space check
    DISK_USAGE=$(psql -h $shard -c "SELECT pg_database_size(current_database())" -t | xargs)
    echo "  Database size: $DISK_USAGE bytes" >> $LOGFILE
    
    # Long running queries check
    LONG_QUERIES=$(psql -h $shard -c "
        SELECT count(*) 
        FROM pg_stat_activity 
        WHERE state = 'active' 
        AND now() - query_start > interval '5 minutes'
    " -t | xargs)
    
    if [ "$LONG_QUERIES" -gt 0 ]; then
        echo "WARNING: $LONG_QUERIES long-running queries on $shard" >> $LOGFILE
    fi
done

echo "$(date): Daily health check completed" >> $LOGFILE
```

### 10.2 Emergency Response Procedures

```markdown
# Emergency Response Runbook

## Shard Failure Response

### Immediate Actions (0-5 minutes)
1. **Identify Impact**
   ```bash
   # Check which tenants are affected
   curl -s http://localhost:3333/api/diagnostics/shard-impact/$SHARD_ID
   ```

2. **Enable Emergency Mode**
   ```bash
   # Redirect traffic to healthy shards
   node /apps/api/scripts/emergency/enable-emergency-mode.js --shard $SHARD_ID
   ```

3. **Notify Stakeholders**
   ```bash
   # Send immediate notification
   curl -X POST $SLACK_WEBHOOK -d "{\"text\":\"CRITICAL: Shard $SHARD_ID failure detected\"}"
   ```

### Recovery Actions (5-30 minutes)
1. **Attempt Automatic Failover**
   ```bash
   node /apps/api/scripts/failover/auto-failover.js --shard $SHARD_ID --force
   ```

2. **Manual Failover if Needed**
   ```bash
   # Promote replica manually
   /apps/api/scripts/failover/manual-failover.sh $SHARD_ID $REPLICA_ID
   ```

3. **Verify Service Restoration**
   ```bash
   # Test critical endpoints
   /apps/api/scripts/testing/smoke-test.sh --shard $SHARD_ID
   ```

### Post-Incident Actions (30+ minutes)
1. **Root Cause Analysis**
2. **Update Monitoring**
3. **Review and Update Procedures**
4. **Schedule Maintenance for Permanent Fix**

## Performance Degradation Response

### Symptoms
- Query response times > 5 seconds
- Connection pool exhaustion
- High CPU/Memory usage

### Investigation Steps
1. **Check System Metrics**
   ```bash
   # Get real-time shard metrics
   curl -s http://localhost:3333/api/diagnostics/shard-metrics
   ```

2. **Identify Slow Queries**
   ```sql
   SELECT query, mean_time, calls 
   FROM pg_stat_statements 
   ORDER BY mean_time DESC 
   LIMIT 10;
   ```

3. **Check Lock Contention**
   ```sql
   SELECT * FROM pg_stat_activity 
   WHERE waiting = true;
   ```

### Resolution Actions
1. **Immediate Relief**
   - Scale connection pools
   - Kill long-running queries
   - Enable read-only mode if necessary

2. **Medium-term Fixes**
   - Add missing indexes
   - Optimize problematic queries
   - Rebalance tenant distribution

3. **Long-term Improvements**
   - Add more shards
   - Implement query caching
   - Review data archival strategy
```

## 11. Implementation Timeline

### Phase 1: Foundation (Weeks 1-4)
- [ ] Set up shard infrastructure
- [ ] Implement routing layer
- [ ] Create monitoring framework
- [ ] Test backup/recovery procedures

### Phase 2: Data Migration (Weeks 5-8)
- [ ] Migrate pilot tenants
- [ ] Validate cross-shard queries
- [ ] Performance testing
- [ ] Rollback procedures testing

### Phase 3: Full Deployment (Weeks 9-12)
- [ ] Migrate remaining tenants
- [ ] Implement rebalancing automation
- [ ] Complete monitoring setup
- [ ] Documentation and training

### Phase 4: Optimization (Weeks 13-16)
- [ ] Performance tuning
- [ ] Advanced monitoring features
- [ ] Automated scaling policies
- [ ] Security enhancements

## 12. Success Metrics

### Performance Metrics
- **Query Response Time**: < 100ms average (down from current 500ms)
- **Throughput**: 10,000+ requests/second (up from 1,000/second)
- **Connection Utilization**: < 70% average per shard
- **Storage Growth**: Linear scaling with data volume

### Availability Metrics
- **Uptime**: 99.9% per shard
- **Recovery Time**: < 5 minutes for automatic failover
- **Data Loss**: 0 with synchronous replication

### Operational Metrics
- **Rebalancing Time**: < 4 hours for tenant migration
- **Backup Success Rate**: 100%
- **Alert Resolution Time**: < 15 minutes average

## Conclusion

This comprehensive sharding strategy provides a robust foundation for scaling the OLGulve Project Manager to enterprise levels. The tenant-based sharding approach ensures data isolation while maintaining performance, and the comprehensive monitoring and automation features ensure operational excellence.

The strategy balances complexity with maintainability, providing clear operational procedures and automated failover capabilities to minimize downtime and ensure business continuity.