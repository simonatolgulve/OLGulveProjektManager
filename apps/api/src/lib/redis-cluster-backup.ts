import Redis, { Cluster } from 'ioredis';
import { performance } from 'perf_hooks';

interface CacheMetrics {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  errors: number;
  avgResponseTime: number;
  totalRequests: number;
  lastResetTime: Date;
}

interface ConnectionPoolConfig {
  enableOfflineQueue: boolean;
  maxRetriesPerRequest: number;
  retryDelayOnFailover: number;
  connectTimeout: number;
  commandTimeout: number;
  lazyConnect: boolean;
  keepAlive: number;
  family: 4 | 6;
}

class RedisConnectionPool {
  private cluster: Cluster | null = null;
  private fallbackClient: Redis | null = null;
  private isClusterMode: boolean = false;
  private isInitialized: boolean = false;
  private metrics: CacheMetrics;
  private readonly config: ConnectionPoolConfig;

  constructor() {
    this.config = {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      connectTimeout: 10000,
      commandTimeout: 5000,
      lazyConnect: true,
      keepAlive: 30000,
      family: 4,
    };

    this.metrics = this.createMetrics();
    this.setupGracefulShutdown();
  }

  private createMetrics(): CacheMetrics {
    return {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      errors: 0,
      avgResponseTime: 0,
      totalRequests: 0,
      lastResetTime: new Date(),
    };
  }

  async initialize(): Promise<boolean> {
    if (this.isInitialized) {
      return true;
    }

    try {
      // Try cluster mode first
      if (await this.initializeCluster()) {
        console.log('✅ Redis cluster initialized successfully');
        this.isClusterMode = true;
        this.isInitialized = true;
        return true;
      }

      // Fallback to single instance
      if (await this.initializeFallback()) {
        console.log('✅ Redis fallback instance initialized successfully');
        this.isClusterMode = false;
        this.isInitialized = true;
        return true;
      }

      console.error('❌ Failed to initialize Redis in any mode');
      return false;
    } catch (error) {
      console.error('❌ Redis initialization failed:', error);
      return false;
    }
  }

  private async initializeCluster(): Promise<boolean> {
    try {
      const clusterNodes = this.getClusterNodes();
      
      if (clusterNodes.length === 0) {
        console.log('🔍 No cluster nodes configured, skipping cluster mode');
        return false;
      }

      console.log(`🔧 Initializing Redis cluster with ${clusterNodes.length} nodes`);
      
      this.cluster = new Cluster(clusterNodes, {
        enableOfflineQueue: this.config.enableOfflineQueue,
        redisOptions: {
          password: process.env.REDIS_PASSWORD,
          maxRetriesPerRequest: this.config.maxRetriesPerRequest,
          // retryDelayOnFailover is not supported in redisOptions
          connectTimeout: this.config.connectTimeout,
          commandTimeout: this.config.commandTimeout,
          lazyConnect: this.config.lazyConnect,
          keepAlive: this.config.keepAlive,
          family: this.config.family,
        },
        scaleReads: 'slave',
        maxRedirections: 16,
        retryDelayOnFailover: 100,
        natMap: this.getNatMap(),
      });

      this.setupClusterEventHandlers();

      // Test cluster connection
      await this.cluster.ping();
      
      return true;
    } catch (error) {
      console.error('❌ Cluster initialization failed:', error);
      if (this.cluster) {
        try {
          await this.cluster.quit();
        } catch {}
        this.cluster = null;
      }
      return false;
    }
  }

  private async initializeFallback(): Promise<boolean> {
    try {
      console.log('🔧 Initializing Redis fallback client');
      
      this.fallbackClient = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
        ...this.config,
      });

      this.setupFallbackEventHandlers();

      // Test connection
      await this.fallbackClient.ping();
      
      return true;
    } catch (error) {
      console.error('❌ Fallback initialization failed:', error);
      if (this.fallbackClient) {
        try {
          await this.fallbackClient.quit();
        } catch {}
        this.fallbackClient = null;
      }
      return false;
    }
  }

  private getClusterNodes(): Array<{ host: string; port: number }> {
    const nodes = [];
    const clusterConfig = process.env.REDIS_CLUSTER_NODES;
    
    if (clusterConfig) {
      const nodeStrings = clusterConfig.split(',');
      for (const nodeString of nodeStrings) {
        const [host, port] = nodeString.trim().split(':');
        if (host && port) {
          nodes.push({ host, port: parseInt(port) });
        }
      }
    }
    
    // Default cluster nodes for development
    if (nodes.length === 0 && process.env.NODE_ENV === 'development') {
      for (let i = 7001; i <= 7006; i++) {
        nodes.push({ host: 'localhost', port: i });
      }
    }
    
    return nodes;
  }

  private getNatMap(): Record<string, { host: string; port: number }> | undefined {
    if (process.env.NODE_ENV === 'development') {
      return {
        'redis-node-1:6379': { host: 'localhost', port: 7001 },
        'redis-node-2:6379': { host: 'localhost', port: 7002 },
        'redis-node-3:6379': { host: 'localhost', port: 7003 },
        'redis-node-4:6379': { host: 'localhost', port: 7004 },
        'redis-node-5:6379': { host: 'localhost', port: 7005 },
        'redis-node-6:6379': { host: 'localhost', port: 7006 },
      };
    }
    return undefined;
  }

  private setupClusterEventHandlers(): void {
    if (!this.cluster) return;

    this.cluster.on('connect', () => {
      console.log('📡 Redis cluster connected');
    });

    this.cluster.on('ready', () => {
      console.log('⚡ Redis cluster ready');
    });

    this.cluster.on('error', (error) => {
      console.error('❌ Redis cluster error:', error);
      this.metrics.errors++;
    });

    this.cluster.on('close', () => {
      console.log('🔌 Redis cluster disconnected');
    });

    this.cluster.on('reconnecting', (ms) => {
      console.log(`🔄 Redis cluster reconnecting in ${ms}ms`);
    });

    this.cluster.on('end', () => {
      console.log('🔚 Redis cluster connection ended');
    });

    this.cluster.on('+node', (node) => {
      console.log(`➕ Redis cluster node added: ${node.options.host}:${node.options.port}`);
    });

    this.cluster.on('-node', (node) => {
      console.log(`➖ Redis cluster node removed: ${node.options.host}:${node.options.port}`);
    });

    this.cluster.on('failover', () => {
      console.log('🔄 Redis cluster failover occurred');
    });
  }

  private setupFallbackEventHandlers(): void {
    if (!this.fallbackClient) return;

    this.fallbackClient.on('connect', () => {
      console.log('📡 Redis fallback client connected');
    });

    this.fallbackClient.on('ready', () => {
      console.log('⚡ Redis fallback client ready');
    });

    this.fallbackClient.on('error', (error) => {
      console.error('❌ Redis fallback error:', error);
      this.metrics.errors++;
    });

    this.fallbackClient.on('close', () => {
      console.log('🔌 Redis fallback client disconnected');
    });

    this.fallbackClient.on('reconnecting', (ms) => {
      console.log(`🔄 Redis fallback client reconnecting in ${ms}ms`);
    });
  }

  private setupGracefulShutdown(): void {
    const shutdown = async () => {
      console.log('🛑 Shutting down Redis connections...');
      await this.disconnect();
      process.exit(0);
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  }

  private getClient(): Redis | Cluster | null {
    if (!this.isInitialized) {
      throw new Error('Redis connection pool not initialized. Call initialize() first.');
    }
    return this.isClusterMode ? this.cluster : this.fallbackClient;
  }

  private async executeWithMetrics<T>(
    operation: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const startTime = performance.now();
    
    try {
      const result = await fn();
      
      // Update metrics
      const endTime = performance.now();
      const responseTime = endTime - startTime;
      
      this.metrics.totalRequests++;
      this.metrics.avgResponseTime = 
        (this.metrics.avgResponseTime * (this.metrics.totalRequests - 1) + responseTime) / 
        this.metrics.totalRequests;
      
      if (operation === 'get') {
        if (result !== null) {
          this.metrics.hits++;
        } else {
          this.metrics.misses++;
        }
      } else if (operation === 'set') {
        this.metrics.sets++;
      } else if (operation === 'del') {
        this.metrics.deletes++;
      }
      
      return result;
    } catch (error) {
      this.metrics.errors++;
      throw error;
    }
  }

  async get(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    return this.executeWithMetrics('get', async () => {
      return await client.get(key);
    });
  }

  async set(key: string, value: string, ttl?: number): Promise<'OK' | null> {
    const client = this.getClient();
    if (!client) return null;

    return this.executeWithMetrics('set', async () => {
      if (ttl) {
        return await client.setex(key, ttl, value);
      } else {
        return await client.set(key, value);
      }
    });
  }

  async setJSON(key: string, data: any, ttl?: number): Promise<'OK' | null> {
    return this.set(key, JSON.stringify(data), ttl);
  }

  async getJSON<T>(key: string): Promise<T | null> {
    const value = await this.get(key);
    if (!value) return null;
    
    try {
      return JSON.parse(value);
    } catch (error) {
      console.error(`Failed to parse JSON for key ${key}:`, error);
      return null;
    }
  }

  async del(key: string | string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return this.executeWithMetrics('del', async () => {
      const keys = Array.isArray(key) ? key : [key];
      return await client.del(...keys);
    });
  }

  async exists(key: string | string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    const keys = Array.isArray(key) ? key : [key];
    return await client.exists(...keys);
  }

  async expire(key: string, seconds: number): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.expire(key, seconds);
  }

  async ttl(key: string): Promise<number> {
    const client = this.getClient();
    if (!client) return -2;

    return await client.ttl(key);
  }

  async incr(key: string, by: number = 1): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    if (by === 1) {
      return await client.incr(key);
    } else {
      return await client.incrby(key, by);
    }
  }

  async decr(key: string, by: number = 1): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    if (by === 1) {
      return await client.decr(key);
    } else {
      return await client.decrby(key, by);
    }
  }

  // Hash operations for complex data structures
  async hget(key: string, field: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    return await client.hget(key, field);
  }

  async hset(key: string, field: string, value: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.hset(key, field, value);
  }

  async hmget(key: string, ...fields: string[]): Promise<Array<string | null>> {
    const client = this.getClient();
    if (!client) return [];

    return await client.hmget(key, ...fields);
  }

  async hmset(key: string, data: Record<string, string>): Promise<'OK'> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    return await client.hmset(key, data);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    const client = this.getClient();
    if (!client) return {};

    return await client.hgetall(key);
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.hdel(key, ...fields);
  }

  // Set operations for unique collections
  async sadd(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.sadd(key, ...members);
  }

  async smembers(key: string): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    return await client.smembers(key);
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.srem(key, ...members);
  }

  async sismember(key: string, member: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.sismember(key, member);
  }

  // List operations for ordered collections
  async lpush(key: string, ...elements: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.lpush(key, ...elements);
  }

  async rpush(key: string, ...elements: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.rpush(key, ...elements);
  }

  async lpop(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    return await client.lpop(key);
  }

  async rpop(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    return await client.rpop(key);
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    return await client.lrange(key, start, stop);
  }

  async ltrim(key: string, start: number, stop: number): Promise<'OK'> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    return await client.ltrim(key, start, stop);
  }

  // Pub/Sub operations
  async publish(channel: string, message: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.publish(channel, message);
  }

  async subscribe(channel: string, callback: (message: string) => void): Promise<void> {
    const client = this.getClient();
    if (!client) return;

    if (client instanceof Cluster) {
      // For cluster, create a dedicated subscriber
      const subscriber = this.cluster?.duplicate();
      if (subscriber) {
        await subscriber.subscribe(channel);
        subscriber.on('message', (receivedChannel, message) => {
          if (receivedChannel === channel) {
            callback(message);
          }
        });
      }
    } else {
      await client.subscribe(channel);
      client.on('message', (receivedChannel, message) => {
        if (receivedChannel === channel) {
          callback(message);
        }
      });
    }
  }

  // Transaction support
  async multi(): Promise<any> {
    const client = this.getClient();
    if (!client) return null;

    return client.multi();
  }

  // Pipeline for batch operations
  async pipeline(commands: Array<[string, ...any[]]>): Promise<any[]> {
    const client = this.getClient();
    if (!client) return [];

    const pipeline = client.pipeline();
    
    for (const [command, ...args] of commands) {
      (pipeline as any)[command](...args);
    }
    
    return await pipeline.exec();
  }

  // Sorted set operations (for AI queues)
  async zadd(key: string, score: number, member: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.zadd(key, score, member);
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    return await client.zrevrange(key, start, stop);
  }

  async zrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    return await client.zrange(key, start, stop);
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.zrem(key, ...members);
  }

  async zcard(key: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    return await client.zcard(key);
  }

  // Pattern-based operations (use carefully in cluster mode)
  async keys(pattern: string): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    if (this.isClusterMode) {
      // In cluster mode, we need to scan all nodes
      const nodes = (this.cluster as Cluster).nodes('master');
      const allKeys: string[] = [];
      
      for (const node of nodes) {
        const keys = await node.keys(pattern);
        allKeys.push(...keys);
      }
      
      return [...new Set(allKeys)]; // Remove duplicates
    } else {
      return await (client as Redis).keys(pattern);
    }
  }

  async deletePattern(pattern: string): Promise<number> {
    const keys = await this.keys(pattern);
    if (keys.length === 0) return 0;
    
    return await this.del(keys);
  }

  // Health and monitoring
  async ping(): Promise<string> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    return await client.ping();
  }

  async info(section?: string): Promise<string> {
    const client = this.getClient();
    if (!client) return '';

    return await client.info(section);
  }

  getMetrics(): CacheMetrics {
    return { ...this.metrics };
  }

  resetMetrics(): void {
    this.metrics = this.createMetrics();
  }

  getConnectionInfo() {
    return {
      isInitialized: this.isInitialized,
      isClusterMode: this.isClusterMode,
      clusterNodes: this.isClusterMode && this.cluster ? 
        (this.cluster as Cluster).nodes('all').length : 0,
      status: this.getClient()?.status || 'disconnected',
    };
  }

  async disconnect(): Promise<void> {
    try {
      if (this.cluster) {
        await this.cluster.quit();
        this.cluster = null;
      }
      
      if (this.fallbackClient) {
        await this.fallbackClient.quit();
        this.fallbackClient = null;
      }
      
      this.isInitialized = false;
      console.log('✅ Redis connections closed gracefully');
    } catch (error) {
      console.error('❌ Error during Redis disconnect:', error);
    }
  }
}

// Export singleton instance
export const redisPool = new RedisConnectionPool();
export default redisPool;