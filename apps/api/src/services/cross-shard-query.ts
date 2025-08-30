import { EventEmitter } from 'events';
import { ShardManager } from '../lib/shard-manager';
import { redisPool } from '../lib/redis-cluster';

export interface CrossShardQuery {
  sql: string;
  params?: any[];
  shards?: string[];
  aggregation?: AggregationType;
  orderBy?: OrderByClause;
  limit?: number;
  offset?: number;
  timeout?: number;
}

export enum AggregationType {
  COUNT = 'COUNT',
  SUM = 'SUM',
  AVG = 'AVG',
  MIN = 'MIN',
  MAX = 'MAX',
  GROUP_BY = 'GROUP_BY',
  DISTINCT = 'DISTINCT'
}

export interface OrderByClause {
  column: string;
  direction: 'ASC' | 'DESC';
}

export interface QueryResult {
  rows: any[];
  rowCount: number;
  fields: Field[];
  executionTime: number;
  shardsQueried: string[];
}

export interface Field {
  name: string;
  dataType: string;
  nullable: boolean;
}

export interface QueryPlan {
  queryId: string;
  stages: QueryStage[];
  estimatedCost: number;
  estimatedRows: number;
  cacheStrategy: CacheStrategy;
}

export interface QueryStage {
  type: 'scatter' | 'gather' | 'merge' | 'aggregate' | 'sort' | 'limit';
  shards?: string[];
  operation?: string;
  cost?: number;
}

export interface CacheStrategy {
  enabled: boolean;
  ttl: number;
  key: string;
}

export class CrossShardQueryEngine extends EventEmitter {
  private shardManager: ShardManager;
  private queryCache: Map<string, { result: QueryResult; timestamp: number }> = new Map();
  private runningQueries: Map<string, Promise<QueryResult>> = new Map();
  private queryStats: Map<string, QueryStatistics> = new Map();
  private defaultTimeout: number = 30000; // 30 seconds
  private cacheTTL: number = 300000; // 5 minutes

  constructor(shardManager: ShardManager) {
    super();
    this.shardManager = shardManager;
    this.startCacheCleanup();
  }

  /**
   * Execute a cross-shard query
   */
  async executeQuery(query: CrossShardQuery): Promise<QueryResult> {
    const queryId = this.generateQueryId(query);
    const startTime = Date.now();

    try {
      // Check cache first
      const cached = await this.checkCache(query);
      if (cached) {
        this.emit('cacheHit', { queryId, query });
        return cached;
      }

      // Check if query is already running (deduplication)
      const runningQuery = this.runningQueries.get(queryId);
      if (runningQuery) {
        this.emit('queryDeduplicated', { queryId });
        return await runningQuery;
      }

      // Create and optimize query plan
      const plan = this.createQueryPlan(query);
      this.emit('queryPlanCreated', { queryId, plan });

      // Execute query
      const resultPromise = this.executeQueryPlan(plan, query);
      this.runningQueries.set(queryId, resultPromise);

      const result = await resultPromise;
      
      // Cache result if appropriate
      if (plan.cacheStrategy.enabled) {
        await this.cacheResult(plan.cacheStrategy.key, result, plan.cacheStrategy.ttl);
      }

      // Update statistics
      this.updateQueryStats(queryId, startTime, result);

      return result;

    } finally {
      this.runningQueries.delete(queryId);
    }
  }

  /**
   * Create an optimized query plan
   */
  private createQueryPlan(query: CrossShardQuery): QueryPlan {
    const queryId = this.generateQueryId(query);
    const stages: QueryStage[] = [];
    
    // Determine target shards
    const targetShards = query.shards || this.shardManager.getAllShards();
    const healthyShards = targetShards.filter(id => 
      this.shardManager.isShardHealthy(id)
    );

    if (healthyShards.length === 0) {
      throw new Error('No healthy shards available');
    }

    // Stage 1: Scatter query to shards
    stages.push({
      type: 'scatter',
      shards: healthyShards,
      operation: 'parallel_execute',
      cost: healthyShards.length * 10
    });

    // Stage 2: Gather results
    stages.push({
      type: 'gather',
      operation: 'collect_results',
      cost: 5
    });

    // Stage 3: Aggregate if needed
    if (query.aggregation) {
      stages.push({
        type: 'aggregate',
        operation: query.aggregation,
        cost: this.estimateAggregationCost(query.aggregation)
      });
    }

    // Stage 4: Sort if needed
    if (query.orderBy) {
      stages.push({
        type: 'sort',
        operation: `ORDER BY ${query.orderBy.column} ${query.orderBy.direction}`,
        cost: 20
      });
    }

    // Stage 5: Apply limit if needed
    if (query.limit) {
      stages.push({
        type: 'limit',
        operation: `LIMIT ${query.limit} OFFSET ${query.offset || 0}`,
        cost: 1
      });
    }

    // Determine cache strategy
    const cacheStrategy = this.determineCacheStrategy(query);

    const estimatedCost = stages.reduce((sum, stage) => sum + (stage.cost || 0), 0);
    const estimatedRows = this.estimateRowCount(query, healthyShards.length);

    return {
      queryId,
      stages,
      estimatedCost,
      estimatedRows,
      cacheStrategy
    };
  }

  /**
   * Execute a query plan
   */
  private async executeQueryPlan(
    plan: QueryPlan,
    query: CrossShardQuery
  ): Promise<QueryResult> {
    const results: QueryResult[] = [];
    const timeout = query.timeout || this.defaultTimeout;

    for (const stage of plan.stages) {
      switch (stage.type) {
        case 'scatter':
          const shardResults = await this.scatterQuery(
            query.sql,
            query.params || [],
            stage.shards || [],
            timeout
          );
          results.push(...shardResults);
          break;

        case 'gather':
          // Results are already gathered in the array
          break;

        case 'aggregate':
          const aggregated = this.aggregateResults(results, query.aggregation!);
          results.length = 0;
          results.push(aggregated);
          break;

        case 'sort':
          const sorted = this.sortResults(results, query.orderBy!);
          results.length = 0;
          results.push(sorted);
          break;

        case 'limit':
          const limited = this.limitResults(results[0], query.limit!, query.offset || 0);
          results.length = 0;
          results.push(limited);
          break;
      }
    }

    // Merge final results
    return this.mergeResults(results);
  }

  /**
   * Scatter query to multiple shards
   */
  private async scatterQuery(
    sql: string,
    params: any[],
    shardIds: string[],
    timeout: number
  ): Promise<QueryResult[]> {
    const queryPromises = shardIds.map(async (shardId) => {
      try {
        const connection = this.shardManager.getConnection(shardId, true);
        if (!connection) {
          throw new Error(`No connection for shard ${shardId}`);
        }

        const startTime = Date.now();
        const result = await this.executeWithTimeout(
          () => connection.query(sql, params),
          timeout
        );

        return {
          rows: result.rows,
          rowCount: result.rowCount,
          fields: result.fields?.map((f: any) => ({
            name: f.name,
            dataType: f.dataTypeID,
            nullable: f.nullable
          })) || [],
          executionTime: Date.now() - startTime,
          shardsQueried: [shardId]
        };

      } catch (error) {
        console.error(`Query failed on shard ${shardId}:`, error);
        this.emit('shardQueryFailed', { shardId, error: error.message });
        
        // Return empty result for failed shard
        return {
          rows: [],
          rowCount: 0,
          fields: [],
          executionTime: 0,
          shardsQueried: [shardId]
        };
      }
    });

    const results = await Promise.all(queryPromises);
    return results.filter(r => r.rowCount > 0 || r.shardsQueried.length > 0);
  }

  /**
   * Execute with timeout
   */
  private async executeWithTimeout<T>(
    fn: () => Promise<T>,
    timeout: number
  ): Promise<T> {
    return Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Query timeout')), timeout);
      })
    ]);
  }

  /**
   * Aggregate results from multiple shards
   */
  private aggregateResults(
    results: QueryResult[],
    aggregation: AggregationType
  ): QueryResult {
    const startTime = Date.now();
    let aggregatedRows: any[] = [];
    const allShards = results.flatMap(r => r.shardsQueried);

    switch (aggregation) {
      case AggregationType.COUNT:
        const totalCount = results.reduce((sum, r) => {
          const countRow = r.rows[0];
          const count = countRow ? Object.values(countRow)[0] as number : 0;
          return sum + count;
        }, 0);
        aggregatedRows = [{ count: totalCount }];
        break;

      case AggregationType.SUM:
        const totalSum = results.reduce((sum, r) => {
          const sumRow = r.rows[0];
          const value = sumRow ? Object.values(sumRow)[0] as number : 0;
          return sum + value;
        }, 0);
        aggregatedRows = [{ sum: totalSum }];
        break;

      case AggregationType.AVG:
        const values = results.flatMap(r => 
          r.rows.map(row => Object.values(row)[0] as number)
        ).filter(v => v !== null && v !== undefined);
        
        const avg = values.length > 0 
          ? values.reduce((sum, v) => sum + v, 0) / values.length 
          : null;
        aggregatedRows = [{ avg }];
        break;

      case AggregationType.MIN:
        const minValues = results.map(r => {
          const minRow = r.rows[0];
          return minRow ? Object.values(minRow)[0] as number : null;
        }).filter(v => v !== null);
        
        const min = minValues.length > 0 ? Math.min(...minValues) : null;
        aggregatedRows = [{ min }];
        break;

      case AggregationType.MAX:
        const maxValues = results.map(r => {
          const maxRow = r.rows[0];
          return maxRow ? Object.values(maxRow)[0] as number : null;
        }).filter(v => v !== null);
        
        const max = maxValues.length > 0 ? Math.max(...maxValues) : null;
        aggregatedRows = [{ max }];
        break;

      case AggregationType.GROUP_BY:
        // Merge grouped results
        const groupMap = new Map<string, any>();
        
        for (const result of results) {
          for (const row of result.rows) {
            const key = this.getGroupKey(row);
            if (groupMap.has(key)) {
              const existing = groupMap.get(key);
              this.mergeGroupedRow(existing, row);
            } else {
              groupMap.set(key, { ...row });
            }
          }
        }
        
        aggregatedRows = Array.from(groupMap.values());
        break;

      case AggregationType.DISTINCT:
        // Collect distinct values
        const distinctSet = new Set<string>();
        
        for (const result of results) {
          for (const row of result.rows) {
            distinctSet.add(JSON.stringify(row));
          }
        }
        
        aggregatedRows = Array.from(distinctSet).map(s => JSON.parse(s));
        break;
    }

    return {
      rows: aggregatedRows,
      rowCount: aggregatedRows.length,
      fields: results[0]?.fields || [],
      executionTime: Date.now() - startTime,
      shardsQueried: allShards
    };
  }

  /**
   * Sort results
   */
  private sortResults(
    results: QueryResult[],
    orderBy: OrderByClause
  ): QueryResult {
    const allRows = results.flatMap(r => r.rows);
    
    allRows.sort((a, b) => {
      const aVal = a[orderBy.column];
      const bVal = b[orderBy.column];
      
      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;
      
      const comparison = aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
      return orderBy.direction === 'ASC' ? comparison : -comparison;
    });

    return {
      rows: allRows,
      rowCount: allRows.length,
      fields: results[0]?.fields || [],
      executionTime: 0,
      shardsQueried: results.flatMap(r => r.shardsQueried)
    };
  }

  /**
   * Apply limit and offset to results
   */
  private limitResults(
    result: QueryResult,
    limit: number,
    offset: number
  ): QueryResult {
    const limitedRows = result.rows.slice(offset, offset + limit);
    
    return {
      ...result,
      rows: limitedRows,
      rowCount: limitedRows.length
    };
  }

  /**
   * Merge multiple result sets
   */
  private mergeResults(results: QueryResult[]): QueryResult {
    if (results.length === 0) {
      return {
        rows: [],
        rowCount: 0,
        fields: [],
        executionTime: 0,
        shardsQueried: []
      };
    }

    if (results.length === 1) {
      return results[0];
    }

    const allRows = results.flatMap(r => r.rows);
    const totalTime = results.reduce((sum, r) => sum + r.executionTime, 0);
    const allShards = results.flatMap(r => r.shardsQueried);

    return {
      rows: allRows,
      rowCount: allRows.length,
      fields: results[0].fields,
      executionTime: totalTime,
      shardsQueried: [...new Set(allShards)]
    };
  }

  /**
   * Generate group key for GROUP BY aggregation
   */
  private getGroupKey(row: any): string {
    // Extract grouping columns (simplified - would need SQL parsing)
    const groupColumns = Object.keys(row).filter(k => !k.startsWith('count') && !k.startsWith('sum'));
    const keyParts = groupColumns.map(col => row[col]);
    return JSON.stringify(keyParts);
  }

  /**
   * Merge grouped rows for aggregation
   */
  private mergeGroupedRow(existing: any, newRow: any): void {
    for (const key of Object.keys(newRow)) {
      if (key.startsWith('count')) {
        existing[key] = (existing[key] || 0) + newRow[key];
      } else if (key.startsWith('sum')) {
        existing[key] = (existing[key] || 0) + newRow[key];
      } else if (key.startsWith('min')) {
        existing[key] = existing[key] !== undefined 
          ? Math.min(existing[key], newRow[key])
          : newRow[key];
      } else if (key.startsWith('max')) {
        existing[key] = existing[key] !== undefined
          ? Math.max(existing[key], newRow[key])
          : newRow[key];
      }
    }
  }

  /**
   * Check cache for query result
   */
  private async checkCache(query: CrossShardQuery): Promise<QueryResult | null> {
    const cacheKey = this.generateCacheKey(query);
    
    // Check in-memory cache first
    const memCached = this.queryCache.get(cacheKey);
    if (memCached && (Date.now() - memCached.timestamp) < this.cacheTTL) {
      return memCached.result;
    }

    // Check Redis cache
    if (redisPool.isConnected) {
      const redisCached = await redisPool.getJSON<QueryResult>(cacheKey);
      if (redisCached) {
        // Update in-memory cache
        this.queryCache.set(cacheKey, {
          result: redisCached,
          timestamp: Date.now()
        });
        return redisCached;
      }
    }

    return null;
  }

  /**
   * Cache query result
   */
  private async cacheResult(
    key: string,
    result: QueryResult,
    ttl: number
  ): Promise<void> {
    // Update in-memory cache
    this.queryCache.set(key, {
      result,
      timestamp: Date.now()
    });

    // Update Redis cache
    if (redisPool.isConnected) {
      await redisPool.setJSON(key, result, Math.floor(ttl / 1000));
    }
  }

  /**
   * Determine cache strategy for query
   */
  private determineCacheStrategy(query: CrossShardQuery): CacheStrategy {
    // Don't cache queries with parameters (likely user-specific)
    if (query.params && query.params.length > 0) {
      return { enabled: false, ttl: 0, key: '' };
    }

    // Cache aggregation queries longer
    if (query.aggregation) {
      return {
        enabled: true,
        ttl: 600000, // 10 minutes
        key: this.generateCacheKey(query)
      };
    }

    // Cache simple SELECT queries
    if (!query.sql.toLowerCase().includes('insert') &&
        !query.sql.toLowerCase().includes('update') &&
        !query.sql.toLowerCase().includes('delete')) {
      return {
        enabled: true,
        ttl: 300000, // 5 minutes
        key: this.generateCacheKey(query)
      };
    }

    return { enabled: false, ttl: 0, key: '' };
  }

  /**
   * Generate unique query ID
   */
  private generateQueryId(query: CrossShardQuery): string {
    const hashInput = `${query.sql}_${JSON.stringify(query.params)}_${query.aggregation}`;
    return require('crypto').createHash('md5').update(hashInput).digest('hex');
  }

  /**
   * Generate cache key
   */
  private generateCacheKey(query: CrossShardQuery): string {
    return `cross_shard:${this.generateQueryId(query)}`;
  }

  /**
   * Estimate aggregation cost
   */
  private estimateAggregationCost(aggregation: AggregationType): number {
    const costs: Record<AggregationType, number> = {
      [AggregationType.COUNT]: 5,
      [AggregationType.SUM]: 10,
      [AggregationType.AVG]: 15,
      [AggregationType.MIN]: 10,
      [AggregationType.MAX]: 10,
      [AggregationType.GROUP_BY]: 30,
      [AggregationType.DISTINCT]: 25
    };
    return costs[aggregation] || 10;
  }

  /**
   * Estimate row count
   */
  private estimateRowCount(query: CrossShardQuery, shardCount: number): number {
    if (query.aggregation) {
      switch (query.aggregation) {
        case AggregationType.COUNT:
        case AggregationType.SUM:
        case AggregationType.AVG:
        case AggregationType.MIN:
        case AggregationType.MAX:
          return 1;
        case AggregationType.GROUP_BY:
          return 100 * shardCount; // Estimate
        case AggregationType.DISTINCT:
          return 1000; // Estimate
      }
    }
    
    // Default estimate
    return 1000 * shardCount;
  }

  /**
   * Update query statistics
   */
  private updateQueryStats(
    queryId: string,
    startTime: number,
    result: QueryResult
  ): void {
    const executionTime = Date.now() - startTime;
    
    let stats = this.queryStats.get(queryId);
    if (!stats) {
      stats = {
        queryId,
        executionCount: 0,
        totalExecutionTime: 0,
        avgExecutionTime: 0,
        minExecutionTime: Infinity,
        maxExecutionTime: 0,
        totalRows: 0,
        avgRows: 0,
        lastExecuted: new Date()
      };
    }

    stats.executionCount++;
    stats.totalExecutionTime += executionTime;
    stats.avgExecutionTime = stats.totalExecutionTime / stats.executionCount;
    stats.minExecutionTime = Math.min(stats.minExecutionTime, executionTime);
    stats.maxExecutionTime = Math.max(stats.maxExecutionTime, executionTime);
    stats.totalRows += result.rowCount;
    stats.avgRows = stats.totalRows / stats.executionCount;
    stats.lastExecuted = new Date();

    this.queryStats.set(queryId, stats);
    this.emit('queryStatsUpdated', stats);
  }

  /**
   * Start cache cleanup interval
   */
  private startCacheCleanup(): void {
    setInterval(() => {
      const now = Date.now();
      const expiredKeys: string[] = [];

      for (const [key, cached] of this.queryCache) {
        if (now - cached.timestamp > this.cacheTTL) {
          expiredKeys.push(key);
        }
      }

      for (const key of expiredKeys) {
        this.queryCache.delete(key);
      }

      if (expiredKeys.length > 0) {
        this.emit('cacheCleanup', { removed: expiredKeys.length });
      }
    }, 60000); // Clean every minute
  }

  /**
   * Get query statistics
   */
  getQueryStats(queryId?: string): QueryStatistics | QueryStatistics[] | null {
    if (queryId) {
      return this.queryStats.get(queryId) || null;
    }
    return Array.from(this.queryStats.values());
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.queryCache.clear();
    this.emit('cacheCleared');
  }
}

interface QueryStatistics {
  queryId: string;
  executionCount: number;
  totalExecutionTime: number;
  avgExecutionTime: number;
  minExecutionTime: number;
  maxExecutionTime: number;
  totalRows: number;
  avgRows: number;
  lastExecuted: Date;
}

export default CrossShardQueryEngine;