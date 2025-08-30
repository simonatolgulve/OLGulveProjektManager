import { createHash } from 'crypto';
import { Pool, PoolConfig } from 'pg';
import { EventEmitter } from 'events';

export interface ShardConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  primary: boolean;
  weight: number;
  maxConnections: number;
  replicas?: ShardReplicaConfig[];
  tenants?: string[];
}

export interface ShardReplicaConfig {
  id: string;
  host: string;
  port: number;
  database: string;
  lagThreshold: number; // milliseconds
}

export interface ShardMetrics {
  shardId: string;
  connections: {
    active: number;
    idle: number;
    waiting: number;
    total: number;
    maxConnections: number;
    utilization: number;
  };
  performance: {
    avgQueryTime: number;
    queriesPerSecond: number;
    slowQueries: number;
  };
  replication: {
    isReplica: boolean;
    lagMs?: number;
    healthStatus: 'healthy' | 'warning' | 'critical';
  };
  health: {
    status: 'online' | 'offline' | 'degraded';
    lastCheck: Date;
    uptime: number;
  };
}

export class ShardManager extends EventEmitter {
  private shards: Map<string, Pool[]> = new Map();
  private tenantShardMap: Map<string, string> = new Map();
  private config: ShardConfig[];
  private healthCheckers: Map<string, NodeJS.Timeout> = new Map();
  private metrics: Map<string, ShardMetrics> = new Map();

  constructor(config: ShardConfig[]) {
    super();
    this.config = config;
    this.initializeConnections();
    this.buildTenantMap();
    this.startHealthChecking();
  }

  /**
   * Initialize database connections for all shards and replicas
   */
  private initializeConnections(): void {
    this.config.forEach(shard => {
      const connections: Pool[] = [];
      
      // Primary connection
      const primaryPool = new Pool({
        host: shard.host,
        port: shard.port,
        database: shard.database,
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        max: shard.maxConnections || 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        statement_timeout: 30000,
        query_timeout: 30000,
      });

      // Add event handlers for primary connection
      primaryPool.on('connect', (client) => {
        client.query(`
          SET statement_timeout = 30000;
          SET lock_timeout = 10000;
          SET idle_in_transaction_session_timeout = 60000;
          SET application_name = 'shard_manager_${shard.id}';
        `).catch(console.error);
      });

      primaryPool.on('error', (err) => {
        console.error(`Primary pool error for shard ${shard.id}:`, err);
        this.emit('shardError', { shardId: shard.id, error: err, type: 'primary' });
      });

      connections.push(primaryPool);

      // Replica connections
      if (shard.replicas) {
        shard.replicas.forEach(replica => {
          const replicaPool = new Pool({
            host: replica.host,
            port: replica.port,
            database: replica.database,
            user: process.env.DB_USER || 'postgres',
            password: process.env.DB_PASSWORD,
            max: Math.floor(shard.maxConnections / 2) || 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 5000,
          });

          replicaPool.on('error', (err) => {
            console.error(`Replica pool error for ${replica.id}:`, err);
            this.emit('shardError', { shardId: shard.id, replicaId: replica.id, error: err, type: 'replica' });
          });

          connections.push(replicaPool);
        });
      }

      this.shards.set(shard.id, connections);
    });
  }

  /**
   * Build tenant to shard mapping for quick lookups
   */
  private buildTenantMap(): void {
    this.config.forEach(shard => {
      if (shard.tenants) {
        shard.tenants.forEach(tenantId => {
          this.tenantShardMap.set(tenantId, shard.id);
        });
      }
    });
  }

  /**
   * Get shard ID for a tenant using consistent hashing
   */
  public getShardForTenant(tenantId: string): string {
    // Check if tenant is explicitly mapped
    if (this.tenantShardMap.has(tenantId)) {
      return this.tenantShardMap.get(tenantId)!;
    }

    // Use consistent hashing for new tenants
    const hash = createHash('sha256').update(tenantId).digest('hex');
    const hashValue = parseInt(hash.substring(0, 8), 16);
    const availableShards = this.config.filter(s => this.isShardHealthy(s.id));
    
    if (availableShards.length === 0) {
      throw new Error('No healthy shards available');
    }

    const shardIndex = hashValue % availableShards.length;
    const shardId = availableShards[shardIndex].id;
    
    // Cache the mapping
    this.tenantShardMap.set(tenantId, shardId);
    
    this.emit('tenantMapped', { tenantId, shardId });
    return shardId;
  }

  /**
   * Get database connection for a specific shard
   */
  public getConnection(shardId: string, readOnly: boolean = false): Pool {
    const connections = this.shards.get(shardId);
    if (!connections || connections.length === 0) {
      throw new Error(`Shard ${shardId} not found or has no connections`);
    }

    // For read-only queries, prefer replicas if available and healthy
    if (readOnly && connections.length > 1) {
      // Check replica health and choose best one
      const replicas = connections.slice(1);
      const healthyReplica = this.findHealthyReplica(shardId, replicas);
      if (healthyReplica) {
        return healthyReplica;
      }
    }

    // Return primary connection
    return connections[0];
  }

  /**
   * Get connection options for a specific shard (for Prisma)
   */
  public getConnectionOptions(shardId: string): {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  } {
    const shard = this.config.find(s => s.id === shardId);
    if (!shard) {
      throw new Error(`Shard ${shardId} not found in configuration`);
    }

    return {
      host: shard.host,
      port: shard.port,
      database: shard.database,
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
    };
  }

  /**
   * Find a healthy replica connection
   */
  private findHealthyReplica(shardId: string, replicas: Pool[]): Pool | null {
    const metrics = this.metrics.get(shardId);
    if (!metrics || metrics.replication.lagMs === undefined) {
      return replicas[0]; // Return first replica if no metrics available
    }

    // Choose replica with lowest lag
    return replicas[0]; // Simplified for now
  }

  /**
   * Execute query with automatic shard routing
   */
  public async executeQuery(
    tenantId: string,
    query: string,
    params: any[] = [],
    readOnly: boolean = false
  ): Promise<any> {
    const shardId = this.getShardForTenant(tenantId);
    const connection = this.getConnection(shardId, readOnly);
    
    try {
      const result = await connection.query(query, params);
      
      // Update metrics
      this.updateQueryMetrics(shardId, Date.now(), true);
      
      return result;
    } catch (error) {
      this.updateQueryMetrics(shardId, Date.now(), false);
      this.emit('queryError', { shardId, tenantId, query, error });
      throw error;
    }
  }

  /**
   * Get all available shard IDs
   */
  public getAllShards(): string[] {
    return this.config.map(s => s.id);
  }

  /**
   * Check if a shard is healthy
   */
  public isShardHealthy(shardId: string): boolean {
    const metrics = this.metrics.get(shardId);
    return metrics?.health.status === 'online' || false;
  }

  /**
   * Start health checking for all shards
   */
  private startHealthChecking(): void {
    this.config.forEach(shard => {
      const checker = setInterval(
        () => this.checkShardHealth(shard.id),
        30000 // Check every 30 seconds
      );
      this.healthCheckers.set(shard.id, checker);
    });
  }

  /**
   * Perform health check on a specific shard
   */
  private async checkShardHealth(shardId: string): Promise<void> {
    try {
      const connection = this.getConnection(shardId);
      const startTime = Date.now();
      
      const result = await connection.query('SELECT 1 as health_check');
      const responseTime = Date.now() - startTime;
      
      if (result.rows[0]?.health_check === 1) {
        await this.updateShardMetrics(shardId, responseTime);
      } else {
        this.handleShardFailure(shardId, new Error('Health check returned unexpected result'));
      }
      
    } catch (error) {
      console.error(`Health check failed for shard ${shardId}:`, error);
      this.handleShardFailure(shardId, error as Error);
    }
  }

  /**
   * Update metrics for a specific shard
   */
  private async updateShardMetrics(shardId: string, responseTime: number): Promise<void> {
    try {
      const connection = this.getConnection(shardId, true);
      
      // Get connection stats
      const connResult = await connection.query(`
        SELECT 
          state,
          COUNT(*) as count
        FROM pg_stat_activity 
        WHERE datname = current_database()
        GROUP BY state
      `);
      
      // Get performance stats
      const perfResult = await connection.query(`
        SELECT 
          COALESCE(AVG(mean_time), 0) as avg_query_time,
          COALESCE(SUM(calls), 0) as total_queries
        FROM pg_stat_statements
        WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
      `);

      // Calculate metrics
      const connectionStats = this.parseConnectionStats(connResult.rows);
      const maxConnections = this.config.find(s => s.id === shardId)?.maxConnections || 20;
      
      const metrics: ShardMetrics = {
        shardId,
        connections: {
          ...connectionStats,
          maxConnections,
          utilization: (connectionStats.total / maxConnections) * 100
        },
        performance: {
          avgQueryTime: parseFloat(perfResult.rows[0]?.avg_query_time) || 0,
          queriesPerSecond: 0, // Calculate from difference
          slowQueries: 0 // Implement slow query detection
        },
        replication: {
          isReplica: false, // Determine based on shard config
          healthStatus: responseTime < 100 ? 'healthy' : responseTime < 1000 ? 'warning' : 'critical'
        },
        health: {
          status: 'online',
          lastCheck: new Date(),
          uptime: Date.now() // Simplified
        }
      };

      this.metrics.set(shardId, metrics);
      this.emit('metricsUpdated', { shardId, metrics });

    } catch (error) {
      console.error(`Failed to update metrics for shard ${shardId}:`, error);
    }
  }

  /**
   * Parse connection statistics from pg_stat_activity
   */
  private parseConnectionStats(rows: any[]): {
    active: number;
    idle: number;
    waiting: number;
    total: number;
  } {
    const stats = {
      active: 0,
      idle: 0,
      waiting: 0,
      total: 0
    };

    rows.forEach(row => {
      const count = parseInt(row.count) || 0;
      stats.total += count;
      
      switch (row.state) {
        case 'active':
          stats.active += count;
          break;
        case 'idle':
          stats.idle += count;
          break;
        case 'waiting':
          stats.waiting += count;
          break;
      }
    });

    return stats;
  }

  /**
   * Handle shard failure
   */
  private handleShardFailure(shardId: string, error: Error): void {
    console.error(`Shard ${shardId} failure detected:`, error);
    
    // Update metrics to reflect failure
    const metrics = this.metrics.get(shardId) || this.createDefaultMetrics(shardId);
    metrics.health.status = 'offline';
    metrics.health.lastCheck = new Date();
    this.metrics.set(shardId, metrics);

    this.emit('shardFailure', { shardId, error });
  }

  /**
   * Create default metrics structure
   */
  private createDefaultMetrics(shardId: string): ShardMetrics {
    return {
      shardId,
      connections: { active: 0, idle: 0, waiting: 0, total: 0, maxConnections: 20, utilization: 0 },
      performance: { avgQueryTime: 0, queriesPerSecond: 0, slowQueries: 0 },
      replication: { isReplica: false, healthStatus: 'critical' },
      health: { status: 'offline', lastCheck: new Date(), uptime: 0 }
    };
  }

  /**
   * Update query metrics
   */
  private updateQueryMetrics(shardId: string, timestamp: number, success: boolean): void {
    // Implementation for tracking query metrics
    // This would update performance statistics
  }

  /**
   * Get current metrics for a shard
   */
  public getShardMetrics(shardId: string): ShardMetrics | null {
    return this.metrics.get(shardId) || null;
  }

  /**
   * Get metrics for all shards
   */
  public getAllShardMetrics(): ShardMetrics[] {
    return Array.from(this.metrics.values());
  }

  /**
   * Update tenant to shard mapping
   */
  public async updateTenantMapping(tenantId: string, newShardId: string): Promise<void> {
    if (!this.shards.has(newShardId)) {
      throw new Error(`Target shard ${newShardId} does not exist`);
    }

    const oldShardId = this.tenantShardMap.get(tenantId);
    this.tenantShardMap.set(tenantId, newShardId);
    
    this.emit('tenantRemapped', { tenantId, oldShardId, newShardId });
  }

  /**
   * Close all connections and stop health checking
   */
  public async close(): Promise<void> {
    // Stop health checkers
    this.healthCheckers.forEach(checker => clearInterval(checker));
    this.healthCheckers.clear();

    // Close all connections
    const closePromises: Promise<void>[] = [];
    
    this.shards.forEach(connections => {
      connections.forEach(pool => {
        closePromises.push(pool.end());
      });
    });

    await Promise.all(closePromises);
    
    this.shards.clear();
    this.tenantShardMap.clear();
    this.metrics.clear();

    this.emit('closed');
  }
}

export default ShardManager;