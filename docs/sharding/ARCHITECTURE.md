# Database Sharding Architecture

## Overview

This document describes the technical architecture for horizontal database sharding in the OL Gulve platform.

## System Components

### 1. Shard Manager

The central component responsible for shard coordination and management.

```typescript
interface ShardManager {
  // Shard discovery and registration
  registerShard(config: ShardConfig): Promise<void>;
  unregisterShard(shardId: string): Promise<void>;
  discoverShards(): Promise<ShardInfo[]>;
  
  // Shard routing
  routeQuery(query: Query, context: QueryContext): ShardRoute;
  routeWrite(data: WriteData, context: WriteContext): ShardRoute;
  
  // Shard health monitoring
  checkShardHealth(shardId: string): Promise<HealthStatus>;
  monitorAllShards(): Promise<Map<string, HealthStatus>>;
  
  // Rebalancing operations
  initiateRebalancing(): Promise<RebalancingPlan>;
  executeRebalancing(plan: RebalancingPlan): Promise<void>;
}
```

### 2. Shard Router

Intelligent query routing based on shard keys and query patterns.

```typescript
interface ShardRouter {
  // Query analysis
  analyzeQuery(sql: string): QueryAnalysis;
  extractShardKey(query: Query): ShardKey;
  
  // Routing decisions
  selectShard(key: ShardKey): ShardId;
  selectShards(keys: ShardKey[]): ShardId[];
  
  // Query execution
  executeOnShard(shardId: string, query: Query): Promise<ResultSet>;
  executeOnMultipleShards(shardIds: string[], query: Query): Promise<ResultSet[]>;
  
  // Result aggregation
  mergeResults(results: ResultSet[]): ResultSet;
  aggregateResults(results: ResultSet[], aggregation: AggregationType): ResultSet;
}
```

### 3. Connection Pool Manager

Manages database connections across all shards.

```typescript
interface ConnectionPoolManager {
  // Pool management
  createPool(shardId: string, config: PoolConfig): ConnectionPool;
  getPool(shardId: string): ConnectionPool;
  destroyPool(shardId: string): Promise<void>;
  
  // Connection operations
  getConnection(shardId: string): Promise<Connection>;
  releaseConnection(connection: Connection): Promise<void>;
  
  // Pool monitoring
  getPoolStats(shardId: string): PoolStatistics;
  getAllPoolStats(): Map<string, PoolStatistics>;
}
```

## Sharding Strategies

### 1. Hash-Based Sharding

```typescript
class HashShardingStrategy implements ShardingStrategy {
  private readonly shardCount: number;
  
  selectShard(key: string): number {
    const hash = this.computeHash(key);
    return hash % this.shardCount;
  }
  
  private computeHash(key: string): number {
    // Use consistent hashing for better distribution
    return crc32(key);
  }
}
```

### 2. Range-Based Sharding

```typescript
class RangeShardingStrategy implements ShardingStrategy {
  private ranges: ShardRange[];
  
  selectShard(key: string): number {
    for (const range of this.ranges) {
      if (key >= range.start && key < range.end) {
        return range.shardId;
      }
    }
    throw new Error(`No shard found for key: ${key}`);
  }
}
```

### 3. Geographic Sharding

```typescript
class GeoShardingStrategy implements ShardingStrategy {
  private regions: Map<string, number>;
  
  selectShard(location: GeoLocation): number {
    const region = this.determineRegion(location);
    return this.regions.get(region) || this.defaultShard;
  }
  
  private determineRegion(location: GeoLocation): string {
    // Determine region based on coordinates
    if (location.lat > 35 && location.lng < -30) return 'EU';
    if (location.lat > 20 && location.lng > -130) return 'US';
    return 'APAC';
  }
}
```

## Query Processing Pipeline

### 1. Query Parser

```typescript
class ShardQueryParser {
  parse(sql: string): ParsedQuery {
    const ast = this.parseSQL(sql);
    
    return {
      type: this.determineQueryType(ast),
      tables: this.extractTables(ast),
      conditions: this.extractConditions(ast),
      shardKey: this.extractShardKey(ast),
      aggregations: this.extractAggregations(ast)
    };
  }
}
```

### 2. Query Planner

```typescript
class ShardQueryPlanner {
  createPlan(query: ParsedQuery): QueryPlan {
    if (this.isSingleShardQuery(query)) {
      return this.createSingleShardPlan(query);
    }
    
    return this.createMultiShardPlan(query);
  }
  
  private createMultiShardPlan(query: ParsedQuery): QueryPlan {
    return {
      stages: [
        { type: 'scatter', shards: this.determineShards(query) },
        { type: 'gather', aggregation: query.aggregations },
        { type: 'merge', orderBy: query.orderBy }
      ]
    };
  }
}
```

### 3. Query Executor

```typescript
class ShardQueryExecutor {
  async execute(plan: QueryPlan): Promise<ResultSet> {
    const stages = plan.stages;
    let results: ResultSet[] = [];
    
    for (const stage of stages) {
      switch (stage.type) {
        case 'scatter':
          results = await this.scatter(stage);
          break;
        case 'gather':
          results = [await this.gather(results, stage)];
          break;
        case 'merge':
          results = [await this.merge(results, stage)];
          break;
      }
    }
    
    return results[0];
  }
}
```

## Data Migration

### 1. Online Migration

```typescript
class OnlineDataMigrator {
  async migrate(source: ShardId, target: ShardId, criteria: MigrationCriteria): Promise<void> {
    // Step 1: Create change data capture
    const cdc = await this.setupCDC(source);
    
    // Step 2: Initial bulk copy
    await this.bulkCopy(source, target, criteria);
    
    // Step 3: Apply incremental changes
    await this.applyIncrementalChanges(cdc, target);
    
    // Step 4: Verify consistency
    await this.verifyConsistency(source, target, criteria);
    
    // Step 5: Switch traffic
    await this.switchTraffic(source, target, criteria);
    
    // Step 6: Cleanup
    await this.cleanup(source, criteria);
  }
}
```

### 2. Batch Migration

```typescript
class BatchDataMigrator {
  async migrateBatch(batch: DataBatch): Promise<void> {
    const pipeline = new MigrationPipeline();
    
    pipeline
      .extract(batch.source)
      .transform(this.transformData)
      .validate(this.validateData)
      .load(batch.target)
      .verify(this.verifyData);
    
    await pipeline.execute();
  }
}
```

## Consistency Management

### 1. Two-Phase Commit

```typescript
class TwoPhaseCommitCoordinator {
  async executeTransaction(transaction: DistributedTransaction): Promise<void> {
    const participants = transaction.participants;
    
    // Phase 1: Prepare
    const prepareResults = await Promise.all(
      participants.map(p => this.prepare(p))
    );
    
    if (prepareResults.every(r => r.canCommit)) {
      // Phase 2: Commit
      await Promise.all(
        participants.map(p => this.commit(p))
      );
    } else {
      // Abort transaction
      await Promise.all(
        participants.map(p => this.abort(p))
      );
      throw new Error('Transaction aborted');
    }
  }
}
```

### 2. Saga Pattern

```typescript
class SagaOrchestrator {
  async executeSaga(saga: Saga): Promise<void> {
    const completedSteps: SagaStep[] = [];
    
    try {
      for (const step of saga.steps) {
        await step.execute();
        completedSteps.push(step);
      }
    } catch (error) {
      // Compensate in reverse order
      for (const step of completedSteps.reverse()) {
        await step.compensate();
      }
      throw error;
    }
  }
}
```

## Performance Optimization

### 1. Query Cache

```typescript
class ShardQueryCache {
  private cache: Map<string, CachedResult>;
  
  async get(query: Query, shardId: string): Promise<ResultSet | null> {
    const key = this.generateKey(query, shardId);
    const cached = this.cache.get(key);
    
    if (cached && !this.isExpired(cached)) {
      return cached.result;
    }
    
    return null;
  }
  
  async set(query: Query, shardId: string, result: ResultSet): Promise<void> {
    const key = this.generateKey(query, shardId);
    this.cache.set(key, {
      result,
      timestamp: Date.now(),
      ttl: this.calculateTTL(query)
    });
  }
}
```

### 2. Parallel Query Execution

```typescript
class ParallelQueryExecutor {
  async executeParallel(queries: ShardQuery[]): Promise<ResultSet[]> {
    const executors = queries.map(q => ({
      shardId: q.shardId,
      promise: this.executeOnShard(q)
    }));
    
    // Execute with timeout and circuit breaker
    const results = await Promise.allSettled(
      executors.map(e => 
        this.withTimeout(
          this.withCircuitBreaker(e.promise, e.shardId),
          this.queryTimeout
        )
      )
    );
    
    return this.handleResults(results);
  }
}
```

## Monitoring & Alerting

### 1. Metrics Collection

```typescript
interface ShardMetricsCollector {
  // Performance metrics
  recordQueryLatency(shardId: string, latency: number): void;
  recordThroughput(shardId: string, qps: number): void;
  
  // Resource metrics
  recordCPUUsage(shardId: string, usage: number): void;
  recordMemoryUsage(shardId: string, usage: number): void;
  recordDiskUsage(shardId: string, usage: number): void;
  
  // Business metrics
  recordTenantActivity(shardId: string, tenantId: string): void;
  recordDataGrowth(shardId: string, bytes: number): void;
}
```

### 2. Alert Rules

```typescript
interface ShardAlertRules {
  rules: [
    { metric: 'queryLatencyP99', threshold: 100, action: 'page' },
    { metric: 'cpuUsage', threshold: 80, action: 'alert' },
    { metric: 'diskUsage', threshold: 90, action: 'page' },
    { metric: 'replicationLag', threshold: 60, action: 'alert' },
    { metric: 'connectionCount', threshold: 900, action: 'scale' }
  ];
}
```

## Security

### 1. Encryption

```typescript
class ShardEncryption {
  // Data encryption at rest
  async encryptData(data: Buffer, shardId: string): Promise<Buffer> {
    const key = await this.getShardKey(shardId);
    return crypto.encrypt(data, key);
  }
  
  // Connection encryption
  getSSLConfig(shardId: string): SSLConfig {
    return {
      ca: this.getCACert(shardId),
      cert: this.getClientCert(shardId),
      key: this.getClientKey(shardId),
      rejectUnauthorized: true
    };
  }
}
```

### 2. Access Control

```typescript
class ShardAccessControl {
  async authorize(user: User, shard: string, operation: Operation): Promise<boolean> {
    // Check tenant isolation
    if (!this.isTenantAuthorized(user.tenantId, shard)) {
      return false;
    }
    
    // Check operation permissions
    if (!this.hasPermission(user.role, operation)) {
      return false;
    }
    
    // Audit log
    await this.auditAccess(user, shard, operation);
    
    return true;
  }
}
```

## Testing Strategy

### 1. Unit Tests

```typescript
describe('ShardRouter', () => {
  it('should route to correct shard based on tenant ID', async () => {
    const router = new ShardRouter();
    const shardId = router.selectShard({ tenantId: 'tenant-123' });
    expect(shardId).toBe('shard-1');
  });
  
  it('should handle cross-shard queries', async () => {
    const router = new ShardRouter();
    const results = await router.executeMultiShard(query);
    expect(results).toHaveLength(3);
  });
});
```

### 2. Integration Tests

```typescript
describe('Sharding Integration', () => {
  it('should maintain consistency across shards', async () => {
    const tx = new DistributedTransaction();
    await tx.begin();
    
    await tx.insert('shard-1', data1);
    await tx.insert('shard-2', data2);
    
    await tx.commit();
    
    const result1 = await query('shard-1', data1.id);
    const result2 = await query('shard-2', data2.id);
    
    expect(result1).toBeDefined();
    expect(result2).toBeDefined();
  });
});
```

### 3. Performance Tests

```typescript
describe('Sharding Performance', () => {
  it('should handle 100K QPS across shards', async () => {
    const load = new LoadGenerator();
    const results = await load.generate({
      qps: 100000,
      duration: 60,
      shards: 10
    });
    
    expect(results.p95Latency).toBeLessThan(50);
    expect(results.errorRate).toBeLessThan(0.01);
  });
});
```