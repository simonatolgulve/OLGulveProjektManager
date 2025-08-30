import { ShardManager } from '../lib/shard-manager';
import { TenantPrismaClient } from '../lib/tenant-prisma';
import { Pool } from 'pg';
import { EventEmitter } from 'events';

export interface AggregationQuery {
  sql: string;
  params?: any[];
  timeout?: number;
}

export interface CrossShardResult<T = any> {
  shardId: string;
  data: T[];
  error?: string;
  executionTime: number;
}

export interface AggregationOptions {
  parallel?: boolean;
  timeout?: number;
  includeShardInfo?: boolean;
  failFast?: boolean;
}

export class CrossShardAggregator extends EventEmitter {
  private shardManager: ShardManager;
  private tenantClient: TenantPrismaClient;
  private queryCache: Map<string, { result: any; timestamp: number }> = new Map();
  private cacheTimeout: number = 300000; // 5 minutes

  constructor(shardManager: ShardManager, tenantClient: TenantPrismaClient) {
    super();
    this.shardManager = shardManager;
    this.tenantClient = tenantClient;
  }

  /**
   * Execute query across all healthy shards and aggregate results
   */
  public async aggregateAcrossShards<T>(
    query: AggregationQuery,
    aggregationFunction: (results: CrossShardResult<T>[]) => T[],
    options: AggregationOptions = {}
  ): Promise<T[]> {
    const { parallel = true, timeout = 30000, includeShardInfo = false, failFast = false } = options;
    
    const cacheKey = this.generateCacheKey(query, JSON.stringify(options));
    const cached = this.queryCache.get(cacheKey);
    
    if (cached && (Date.now() - cached.timestamp) < this.cacheTimeout) {
      this.emit('cacheHit', { query: query.sql, cacheKey });
      return cached.result;
    }

    const healthyShards = this.shardManager.getAllShards().filter(shardId => 
      this.shardManager.isShardHealthy(shardId)
    );

    if (healthyShards.length === 0) {
      throw new Error('No healthy shards available for aggregation');
    }

    let results: CrossShardResult<T>[];

    if (parallel) {
      results = await this.executeParallelQueries(healthyShards, query, timeout, failFast);
    } else {
      results = await this.executeSequentialQueries(healthyShards, query, timeout, failFast);
    }

    // Filter out failed results if not in fail-fast mode
    const successfulResults = results.filter(r => !r.error);
    
    if (successfulResults.length === 0) {
      throw new Error('All shard queries failed');
    }

    const aggregatedData = aggregationFunction(successfulResults);
    
    // Cache the result
    this.queryCache.set(cacheKey, {
      result: aggregatedData,
      timestamp: Date.now()
    });

    this.emit('aggregationCompleted', {
      query: query.sql,
      shardsQueried: healthyShards.length,
      successfulResults: successfulResults.length,
      totalResults: aggregatedData.length
    });

    return aggregatedData;
  }

  /**
   * Execute queries in parallel across shards
   */
  private async executeParallelQueries<T>(
    shardIds: string[],
    query: AggregationQuery,
    timeout: number,
    failFast: boolean
  ): Promise<CrossShardResult<T>[]> {
    const promises = shardIds.map(async (shardId) => {
      return this.executeSingleShardQuery<T>(shardId, query, timeout);
    });

    if (failFast) {
      return Promise.all(promises);
    } else {
      const results = await Promise.allSettled(promises);
      return results.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value;
        } else {
          return {
            shardId: shardIds[index],
            data: [],
            error: result.reason.message,
            executionTime: 0
          };
        }
      });
    }
  }

  /**
   * Execute queries sequentially across shards
   */
  private async executeSequentialQueries<T>(
    shardIds: string[],
    query: AggregationQuery,
    timeout: number,
    failFast: boolean
  ): Promise<CrossShardResult<T>[]> {
    const results: CrossShardResult<T>[] = [];

    for (const shardId of shardIds) {
      try {
        const result = await this.executeSingleShardQuery<T>(shardId, query, timeout);
        results.push(result);
      } catch (error) {
        const errorResult: CrossShardResult<T> = {
          shardId,
          data: [],
          error: error.message,
          executionTime: 0
        };
        
        results.push(errorResult);
        
        if (failFast) {
          throw error;
        }
      }
    }

    return results;
  }

  /**
   * Execute query on a single shard
   */
  private async executeSingleShardQuery<T>(
    shardId: string,
    query: AggregationQuery,
    timeout: number
  ): Promise<CrossShardResult<T>> {
    const startTime = Date.now();

    try {
      const connection = this.shardManager.getConnection(shardId, true);
      const result = await this.executeWithTimeout(
        () => connection.query(query.sql, query.params || []),
        timeout
      );

      return {
        shardId,
        data: result.rows,
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      this.emit('shardQueryError', { shardId, error: error.message, query: query.sql });
      throw error;
    }
  }

  /**
   * Execute query with timeout
   */
  private async executeWithTimeout<T>(
    queryFn: () => Promise<T>,
    timeout: number
  ): Promise<T> {
    return Promise.race([
      queryFn(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Query timeout')), timeout);
      })
    ]);
  }

  /**
   * Common aggregation functions
   */
  public static aggregationFunctions = {
    /**
     * Sum numeric values across shards
     */
    sum: <T extends Record<string, any>>(
      field: keyof T
    ) => (results: CrossShardResult<T>[]): T[] => {
      const combined = new Map<string, number>();
      
      results.forEach(result => {
        result.data.forEach(row => {
          const key = JSON.stringify(row, (k, v) => k === field ? undefined : v);
          const value = Number(row[field]) || 0;
          combined.set(key, (combined.get(key) || 0) + value);
        });
      });

      return Array.from(combined.entries()).map(([key, sum]) => ({
        ...JSON.parse(key),
        [field]: sum
      } as T));
    },

    /**
     * Count records across shards
     */
    count: <T extends Record<string, any>>(
      groupBy: (keyof T)[] = []
    ) => (results: CrossShardResult<T>[]): Array<T & { count: number }> => {
      const counts = new Map<string, number>();
      
      results.forEach(result => {
        result.data.forEach(row => {
          const key = groupBy.length > 0 
            ? JSON.stringify(groupBy.map(field => row[field]))
            : 'total';
          counts.set(key, (counts.get(key) || 0) + (Number(row.count) || 1));
        });
      });

      return Array.from(counts.entries()).map(([key, count]) => {
        if (key === 'total') {
          return { count } as T & { count: number };
        }
        const groupValues = JSON.parse(key);
        const result: any = { count };
        groupBy.forEach((field, index) => {
          result[field] = groupValues[index];
        });
        return result as T & { count: number };
      });
    },

    /**
     * Union results from all shards
     */
    union: <T>() => (results: CrossShardResult<T>[]): T[] => {
      const allData: T[] = [];
      results.forEach(result => {
        allData.push(...result.data);
      });
      return allData;
    },

    /**
     * Get top N results across shards
     */
    topN: <T extends Record<string, any>>(
      sortField: keyof T,
      limit: number,
      sortOrder: 'asc' | 'desc' = 'desc'
    ) => (results: CrossShardResult<T>[]): T[] => {
      const allData: T[] = [];
      results.forEach(result => {
        allData.push(...result.data);
      });

      allData.sort((a, b) => {
        const aVal = a[sortField];
        const bVal = b[sortField];
        const comparison = aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
        return sortOrder === 'desc' ? -comparison : comparison;
      });

      return allData.slice(0, limit);
    },

    /**
     * Calculate average across shards
     */
    average: <T extends Record<string, any>>(
      valueField: keyof T,
      countField: keyof T = 'count'
    ) => (results: CrossShardResult<T>[]): T[] => {
      const combined = new Map<string, { sum: number; count: number; sample: T }>();
      
      results.forEach(result => {
        result.data.forEach(row => {
          const key = JSON.stringify(row, (k, v) => 
            k === valueField || k === countField ? undefined : v
          );
          const value = Number(row[valueField]) || 0;
          const count = Number(row[countField]) || 1;
          
          const existing = combined.get(key) || { sum: 0, count: 0, sample: row };
          combined.set(key, {
            sum: existing.sum + (value * count),
            count: existing.count + count,
            sample: existing.sample
          });
        });
      });

      return Array.from(combined.entries()).map(([key, data]) => ({
        ...data.sample,
        [valueField]: data.sum / data.count
      } as T));
    }
  };

  /**
   * Common queries for multi-tenant applications
   */
  public async getGlobalUserCount(): Promise<{ total: number }> {
    const results = await this.aggregateAcrossShards(
      { sql: 'SELECT COUNT(*) as count FROM users' },
      CrossShardAggregator.aggregationFunctions.sum('count')
    );

    return { total: results[0]?.count || 0 };
  }

  public async getProjectStatsByStatus(): Promise<Array<{ status: string; count: number }>> {
    return this.aggregateAcrossShards(
      { 
        sql: 'SELECT status, COUNT(*) as count FROM projects GROUP BY status' 
      },
      CrossShardAggregator.aggregationFunctions.sum('count')
    );
  }

  public async getTopTenantsByProjects(limit: number = 10): Promise<Array<{ 
    tenant: string; 
    projectCount: number; 
    userCount: number;
  }>> {
    return this.aggregateAcrossShards(
      {
        sql: `
          SELECT 
            SPLIT_PART(u.email, '@', 2) as tenant,
            COUNT(DISTINCT p.id) as project_count,
            COUNT(DISTINCT u.id) as user_count
          FROM users u
          LEFT JOIN projects p ON u.id = p."userId"
          GROUP BY SPLIT_PART(u.email, '@', 2)
        `
      },
      (results) => {
        const tenantStats = new Map<string, { projectCount: number; userCount: number }>();
        
        results.forEach(result => {
          result.data.forEach((row: any) => {
            const existing = tenantStats.get(row.tenant) || { projectCount: 0, userCount: 0 };
            tenantStats.set(row.tenant, {
              projectCount: existing.projectCount + (Number(row.project_count) || 0),
              userCount: existing.userCount + (Number(row.user_count) || 0)
            });
          });
        });

        return Array.from(tenantStats.entries())
          .map(([tenant, stats]) => ({ tenant, ...stats }))
          .sort((a, b) => b.projectCount - a.projectCount)
          .slice(0, limit);
      }
    );
  }

  public async getRevenueByMonth(months: number = 12): Promise<Array<{
    month: string;
    revenue: number;
  }>> {
    return this.aggregateAcrossShards(
      {
        sql: `
          SELECT 
            TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') as month,
            SUM(COALESCE("actualRevenue", "expectedRevenue", 0)) as revenue
          FROM sales_cases
          WHERE created_at >= NOW() - INTERVAL '${months} months'
          AND status = 'CLOSED_WON'
          GROUP BY DATE_TRUNC('month', created_at)
          ORDER BY month
        `
      },
      CrossShardAggregator.aggregationFunctions.sum('revenue')
    );
  }

  /**
   * Search across all shards with pagination
   */
  public async searchGlobally<T>(
    searchQuery: string,
    table: string,
    searchFields: string[],
    limit: number = 100,
    offset: number = 0
  ): Promise<{ results: T[]; total: number }> {
    const whereClause = searchFields
      .map(field => `${field} ILIKE $1`)
      .join(' OR ');

    const [results, countResults] = await Promise.all([
      this.aggregateAcrossShards<T>(
        {
          sql: `
            SELECT * FROM ${table} 
            WHERE ${whereClause}
            ORDER BY created_at DESC
            LIMIT ${limit} OFFSET ${offset}
          `,
          params: [`%${searchQuery}%`]
        },
        CrossShardAggregator.aggregationFunctions.union<T>()
      ),
      this.aggregateAcrossShards(
        {
          sql: `
            SELECT COUNT(*) as count FROM ${table} 
            WHERE ${whereClause}
          `,
          params: [`%${searchQuery}%`]
        },
        CrossShardAggregator.aggregationFunctions.sum('count')
      )
    ]);

    return {
      results,
      total: countResults[0]?.count || 0
    };
  }

  /**
   * Generate cache key
   */
  private generateCacheKey(query: AggregationQuery, options: string): string {
    return `agg:${Buffer.from(query.sql + JSON.stringify(query.params) + options).toString('base64')}`;
  }

  /**
   * Clear aggregation cache
   */
  public clearCache(): void {
    this.queryCache.clear();
    this.emit('cacheCleared');
  }

  /**
   * Get cache statistics
   */
  public getCacheStats(): {
    size: number;
    oldestEntry: number;
    newestEntry: number;
  } {
    const now = Date.now();
    let oldestTimestamp = now;
    let newestTimestamp = 0;
    
    for (const cached of this.queryCache.values()) {
      if (cached.timestamp < oldestTimestamp) {
        oldestTimestamp = cached.timestamp;
      }
      if (cached.timestamp > newestTimestamp) {
        newestTimestamp = cached.timestamp;
      }
    }

    return {
      size: this.queryCache.size,
      oldestEntry: now - oldestTimestamp,
      newestEntry: now - newestTimestamp
    };
  }
}

export default CrossShardAggregator;