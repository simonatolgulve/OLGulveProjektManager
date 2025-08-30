import { PrismaClient } from '@prisma/client';
import { ShardManager } from './shard-manager';
import { EventEmitter } from 'events';

export interface TenantContext {
  tenantId: string;
  userId?: string;
  permissions?: string[];
}

export interface QueryOptions {
  readOnly?: boolean;
  timeout?: number;
  retries?: number;
}

export class TenantPrismaClient extends EventEmitter {
  private shardManager: ShardManager;
  private clients: Map<string, PrismaClient> = new Map();
  private tenantClients: Map<string, PrismaClient> = new Map();
  private queryCache: Map<string, { result: any; timestamp: number }> = new Map();
  private cacheTimeout: number = 300000; // 5 minutes

  constructor(shardManager: ShardManager) {
    super();
    this.shardManager = shardManager;
    this.setupEventHandlers();
  }

  /**
   * Setup event handlers for shard manager
   */
  private setupEventHandlers(): void {
    this.shardManager.on('shardFailure', ({ shardId }) => {
      this.handleShardFailure(shardId);
    });

    this.shardManager.on('tenantRemapped', ({ tenantId, oldShardId, newShardId }) => {
      this.handleTenantRemapping(tenantId, oldShardId, newShardId);
    });
  }

  /**
   * Get Prisma client for a specific tenant
   */
  public async getClient(tenantId: string, options: QueryOptions = {}): Promise<PrismaClient> {
    const { readOnly = false } = options;
    const shardId = this.shardManager.getShardForTenant(tenantId);
    const clientKey = `${shardId}_${readOnly ? 'read' : 'write'}`;

    // Return cached client if available
    if (this.clients.has(clientKey)) {
      return this.clients.get(clientKey)!;
    }

    // Create new client
    const connectionOptions = this.shardManager.getConnectionOptions(shardId);
    const client = new PrismaClient({
      datasources: {
        db: {
          url: this.buildConnectionString(connectionOptions, shardId)
        }
      },
      log: process.env.NODE_ENV === 'development' ? ['query', 'error'] : ['error']
    });

    // Add middleware for tenant isolation
    this.addTenantMiddleware(client, tenantId);

    // Cache the client
    this.clients.set(clientKey, client);
    this.tenantClients.set(tenantId, client);

    this.emit('clientCreated', { tenantId, shardId, readOnly });
    return client;
  }

  /**
   * Build connection string from connection options
   */
  private buildConnectionString(options: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  }, shardId: string): string {
    return `postgresql://${options.user}:${options.password}@${options.host}:${options.port}/${options.database}?schema=public&application_name=tenant_client_${shardId}`;
  }

  /**
   * Add tenant isolation middleware to Prisma client
   */
  private addTenantMiddleware(client: PrismaClient, tenantId: string): void {
    client.$use(async (params, next) => {
      const startTime = Date.now();

      try {
        // Add tenant filtering for multi-tenant tables
        this.addTenantFiltering(params, tenantId);

        // Execute query
        const result = await next(params);

        // Log performance metrics
        const duration = Date.now() - startTime;
        this.emit('queryExecuted', {
          tenantId,
          model: params.model,
          action: params.action,
          duration,
          success: true
        });

        return result;

      } catch (error) {
        const duration = Date.now() - startTime;
        this.emit('queryExecuted', {
          tenantId,
          model: params.model,
          action: params.action,
          duration,
          success: false,
          error: error.message
        });

        throw error;
      }
    });
  }

  /**
   * Add tenant filtering to query parameters
   */
  private addTenantFiltering(params: any, tenantId: string): void {
    // Define tenant filtering rules for each model
    const tenantFilters = {
      user: (where: any) => ({
        ...where,
        email: { endsWith: `@${tenantId}` }
      }),
      project: (where: any) => ({
        ...where,
        user: {
          email: { endsWith: `@${tenantId}` }
        }
      }),
      lead: (where: any) => ({
        ...where,
        OR: [
          { createdBy: { email: { endsWith: `@${tenantId}` } } },
          { assignedTo: { email: { endsWith: `@${tenantId}` } } }
        ]
      })
    };

    const modelName = params.model?.toLowerCase();
    if (modelName && tenantFilters[modelName]) {
      if (params.args?.where) {
        params.args.where = tenantFilters[modelName](params.args.where);
      } else if (['findMany', 'findFirst', 'count'].includes(params.action)) {
        params.args = params.args || {};
        params.args.where = tenantFilters[modelName]({});
      }
    }
  }

  /**
   * Execute raw query with tenant context
   */
  public async executeRawQuery<T = any>(
    tenantId: string,
    query: string,
    params: any[] = [],
    options: QueryOptions = {}
  ): Promise<T> {
    const { readOnly = false, timeout = 30000, retries = 3 } = options;
    
    // Check cache for read-only queries
    if (readOnly) {
      const cacheKey = `${tenantId}:${query}:${JSON.stringify(params)}`;
      const cached = this.queryCache.get(cacheKey);
      
      if (cached && (Date.now() - cached.timestamp) < this.cacheTimeout) {
        this.emit('cacheHit', { tenantId, query });
        return cached.result;
      }
    }

    let lastError: Error;
    
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const client = await this.getClient(tenantId, { readOnly });
        const result = await this.executeWithTimeout(
          () => client.$queryRawUnsafe(query, ...params),
          timeout
        );

        // Cache result for read-only queries
        if (readOnly && result) {
          const cacheKey = `${tenantId}:${query}:${JSON.stringify(params)}`;
          this.queryCache.set(cacheKey, {
            result,
            timestamp: Date.now()
          });
        }

        return result as T;

      } catch (error) {
        lastError = error as Error;
        console.error(`Query attempt ${attempt} failed for tenant ${tenantId}:`, error);
        
        if (attempt < retries) {
          // Wait before retry (exponential backoff)
          await this.sleep(Math.pow(2, attempt) * 1000);
        }
      }
    }

    this.emit('queryFailed', { tenantId, query, error: lastError, attempts: retries });
    throw lastError!;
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
   * Execute transaction across tenant data
   */
  public async executeTransaction<T>(
    tenantId: string,
    transactionFn: (client: PrismaClient) => Promise<T>
  ): Promise<T> {
    const client = await this.getClient(tenantId, { readOnly: false });
    
    try {
      const result = await client.$transaction(async (tx) => {
        return await transactionFn(tx as any);
      });

      this.emit('transactionCompleted', { tenantId });
      return result;

    } catch (error) {
      this.emit('transactionFailed', { tenantId, error: error.message });
      throw error;
    }
  }

  /**
   * Batch operations for multiple tenants
   */
  public async executeBatchOperation<T>(
    operations: Array<{
      tenantId: string;
      operation: (client: PrismaClient) => Promise<T>;
    }>,
    options: { parallel?: boolean; failFast?: boolean } = {}
  ): Promise<Array<{ tenantId: string; result?: T; error?: string }>> {
    const { parallel = false, failFast = true } = options;
    const results: Array<{ tenantId: string; result?: T; error?: string }> = [];

    if (parallel) {
      const promises = operations.map(async (op) => {
        try {
          const client = await this.getClient(op.tenantId);
          const result = await op.operation(client);
          return { tenantId: op.tenantId, result };
        } catch (error) {
          const errorResult = { tenantId: op.tenantId, error: error.message };
          if (failFast) throw error;
          return errorResult;
        }
      });

      const settledResults = await Promise.allSettled(promises);
      settledResults.forEach((settled, index) => {
        if (settled.status === 'fulfilled') {
          results.push(settled.value);
        } else {
          results.push({ 
            tenantId: operations[index].tenantId, 
            error: settled.reason.message 
          });
        }
      });

    } else {
      for (const op of operations) {
        try {
          const client = await this.getClient(op.tenantId);
          const result = await op.operation(client);
          results.push({ tenantId: op.tenantId, result });
        } catch (error) {
          const errorResult = { tenantId: op.tenantId, error: error.message };
          results.push(errorResult);
          if (failFast) throw error;
        }
      }
    }

    return results;
  }

  /**
   * Get tenant statistics
   */
  public async getTenantStats(tenantId: string): Promise<{
    users: number;
    projects: number;
    leads: number;
    documents: number;
    lastActivity: Date | null;
  }> {
    const client = await this.getClient(tenantId, { readOnly: true });

    const [users, projects, leads, documents] = await Promise.all([
      client.user.count(),
      client.project.count(),
      client.lead.count(),
      client.document.count()
    ]);

    // Get last activity timestamp
    const lastActivity = await client.user.findFirst({
      select: { updatedAt: true },
      orderBy: { updatedAt: 'desc' }
    });

    return {
      users,
      projects,
      leads,
      documents,
      lastActivity: lastActivity?.updatedAt || null
    };
  }

  /**
   * Handle shard failure
   */
  private async handleShardFailure(shardId: string): Promise<void> {
    console.log(`Handling shard failure for ${shardId}`);
    
    // Remove failed shard clients
    const clientsToRemove = [];
    for (const [key, client] of this.clients.entries()) {
      if (key.startsWith(shardId)) {
        clientsToRemove.push(key);
        await client.$disconnect();
      }
    }

    clientsToRemove.forEach(key => this.clients.delete(key));
    
    // Clear cache
    this.clearCache();
    
    this.emit('shardFailureHandled', { shardId });
  }

  /**
   * Handle tenant remapping
   */
  private async handleTenantRemapping(
    tenantId: string, 
    oldShardId: string, 
    newShardId: string
  ): Promise<void> {
    console.log(`Handling tenant remapping: ${tenantId} from ${oldShardId} to ${newShardId}`);
    
    // Remove old client for this tenant
    const oldClient = this.tenantClients.get(tenantId);
    if (oldClient) {
      await oldClient.$disconnect();
      this.tenantClients.delete(tenantId);
    }

    // Clear tenant-specific cache
    this.clearTenantCache(tenantId);
    
    this.emit('tenantRemapped', { tenantId, oldShardId, newShardId });
  }

  /**
   * Clear query cache
   */
  private clearCache(): void {
    this.queryCache.clear();
  }

  /**
   * Clear cache for a specific tenant
   */
  private clearTenantCache(tenantId: string): void {
    for (const key of this.queryCache.keys()) {
      if (key.startsWith(`${tenantId}:`)) {
        this.queryCache.delete(key);
      }
    }
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get cache statistics
   */
  public getCacheStats(): {
    size: number;
    hitRate: number;
    oldestEntry: number;
  } {
    const now = Date.now();
    let oldestTimestamp = now;
    
    for (const cached of this.queryCache.values()) {
      if (cached.timestamp < oldestTimestamp) {
        oldestTimestamp = cached.timestamp;
      }
    }

    return {
      size: this.queryCache.size,
      hitRate: 0, // Would need to track hits vs misses
      oldestEntry: now - oldestTimestamp
    };
  }

  /**
   * Close all connections and clean up
   */
  public async close(): Promise<void> {
    // Disconnect all clients
    const disconnectPromises = Array.from(this.clients.values()).map(client => 
      client.$disconnect()
    );
    
    await Promise.all(disconnectPromises);
    
    this.clients.clear();
    this.tenantClients.clear();
    this.clearCache();

    this.emit('closed');
  }
}

export default TenantPrismaClient;