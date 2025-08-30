/**
 * Enhanced Redis Cluster Implementation
 * Provides high-performance caching with clustering, monitoring, and failover
 */

import Redis, { Cluster, RedisOptions, ClusterOptions } from 'ioredis';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { promisify } from 'util';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

// Cache configuration constants
export const CACHE_CONFIG = {
  TTL: {
    VERY_SHORT: 30,      // 30 seconds
    SHORT: 60,            // 1 minute
    MEDIUM: 300,          // 5 minutes
    LONG: 3600,           // 1 hour
    VERY_LONG: 86400,     // 24 hours
    PERMANENT: 0,         // No expiration
  },
  
  PREFIXES: {
    API: 'api:',
    SESSION: 'session:',
    USER: 'user:',
    PROJECT: 'project:',
    DOCUMENT: 'doc:',
    AI_RESULT: 'ai:',
    QUOTE: 'quote:',
    ESTIMATE: 'estimate:',
    LEAD: 'lead:',
    ROOM: 'room:',
    TEMP: 'temp:',
    LOCK: 'lock:',
    QUEUE: 'queue:',
    METRICS: 'metrics:',
  },
  
  COMPRESSION: {
    ENABLED: true,
    THRESHOLD: 1024, // Compress if larger than 1KB
    LEVEL: 6, // zlib compression level (1-9)
  },
  
  CLUSTER: {
    MAX_REDIRECTIONS: 16,
    RETRY_DELAY_BASE: 100,
    RETRY_DELAY_MAX: 3000,
    HEALTH_CHECK_INTERVAL: 30000,
    SLOT_REFRESH_INTERVAL: 60000,
  },
  
  PERFORMANCE: {
    BATCH_SIZE: 100,
    PIPELINE_SIZE: 1000,
    MAX_RESPONSE_TIME_SAMPLES: 1000,
    METRICS_INTERVAL: 10000,
  },
};

// Metrics interface
interface CacheMetrics {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  errors: number;
  compressions: number;
  decompressions: number;
  avgResponseTime: number;
  p95ResponseTime: number;
  p99ResponseTime: number;
  totalRequests: number;
  totalDataTransferred: number;
  cacheSize: number;
  evictions: number;
  connections: number;
  hitRate: number;
  lastResetTime: Date;
}

// Cluster node interface
interface ClusterNode {
  host: string;
  port: number;
  role?: 'master' | 'slave';
}

// Enhanced cache options
interface CacheOptions {
  ttl?: number;
  compress?: boolean;
  tags?: string[];
  nx?: boolean; // Only set if not exists
  xx?: boolean; // Only set if exists
  keepTTL?: boolean; // Keep existing TTL on update
}

// Cache entry metadata
interface CacheEntry<T = any> {
  data: T;
  compressed: boolean;
  timestamp: number;
  ttl: number;
  tags: string[];
  size: number;
  accessCount: number;
  lastAccess: number;
}

/**
 * Enhanced Redis Cluster Manager
 * Provides high-performance caching with advanced features
 */
export class RedisClusterManager extends EventEmitter {
  private client: Redis | Cluster | null = null;
  private isInitialized: boolean = false;
  private isClusterMode: boolean = false;
  private metrics: CacheMetrics;
  private responseTimeBuffer: number[] = [];
  private metricsTimer?: NodeJS.Timeout;
  private healthCheckTimer?: NodeJS.Timeout;
  private localCache: Map<string, { value: any; expires: number }> = new Map();
  private readonly MAX_LOCAL_CACHE_SIZE = 1000;

  constructor() {
    super();
    this.metrics = this.initializeMetrics();
    this.setupMetricsCollection();
  }

  /**
   * Initialize metrics object
   */
  private initializeMetrics(): CacheMetrics {
    return {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      errors: 0,
      compressions: 0,
      decompressions: 0,
      avgResponseTime: 0,
      p95ResponseTime: 0,
      p99ResponseTime: 0,
      totalRequests: 0,
      totalDataTransferred: 0,
      cacheSize: 0,
      evictions: 0,
      connections: 0,
      hitRate: 0,
      lastResetTime: new Date(),
    };
  }

  /**
   * Setup metrics collection intervals
   */
  private setupMetricsCollection(): void {
    this.metricsTimer = setInterval(() => {
      this.calculateMetrics();
      this.cleanupLocalCache();
    }, CACHE_CONFIG.PERFORMANCE.METRICS_INTERVAL);
  }

  /**
   * Calculate performance metrics
   */
  private calculateMetrics(): void {
    // Calculate hit rate
    const total = this.metrics.hits + this.metrics.misses;
    this.metrics.hitRate = total > 0 ? (this.metrics.hits / total) * 100 : 0;

    // Calculate response time percentiles
    if (this.responseTimeBuffer.length > 0) {
      const sorted = [...this.responseTimeBuffer].sort((a, b) => a - b);
      const len = sorted.length;
      
      this.metrics.avgResponseTime = sorted.reduce((a, b) => a + b, 0) / len;
      this.metrics.p95ResponseTime = sorted[Math.floor(len * 0.95)] || 0;
      this.metrics.p99ResponseTime = sorted[Math.floor(len * 0.99)] || 0;

      // Keep only recent samples
      if (len > CACHE_CONFIG.PERFORMANCE.MAX_RESPONSE_TIME_SAMPLES) {
        this.responseTimeBuffer = this.responseTimeBuffer.slice(-CACHE_CONFIG.PERFORMANCE.MAX_RESPONSE_TIME_SAMPLES);
      }
    }

    // Emit metrics event
    this.emit('metrics', this.getMetrics());
  }

  /**
   * Initialize Redis connection
   */
  async initialize(clusterMode: boolean = false): Promise<boolean> {
    if (this.isInitialized) {
      return true;
    }

    try {
      // Use environment variable to determine mode if not specified
      clusterMode = clusterMode || process.env.REDIS_CLUSTER_MODE === 'true';

      if (clusterMode) {
        console.log('🚀 Initializing Redis Cluster for high-performance caching');
        await this.initializeCluster();
      } else {
        console.log('🔧 Initializing Redis Standalone');
        await this.initializeStandalone();
      }

      this.isInitialized = true;
      this.emit('ready');
      
      // Start health monitoring
      this.startHealthMonitoring();
      
      return true;
    } catch (error) {
      console.error('❌ Redis initialization failed:', error);
      await this.cleanup();
      this.emit('error', error);
      return false;
    }
  }

  /**
   * Initialize Redis Cluster
   */
  private async initializeCluster(): Promise<void> {
    const nodes = this.parseClusterNodes();
    
    const clusterOptions: ClusterOptions = {
      redisOptions: {
        password: process.env.REDIS_PASSWORD,
        connectTimeout: 10000,
        commandTimeout: 5000,
        enableReadyCheck: true,
        maxRetriesPerRequest: 3,
        enableAutoPipelining: true,
        autoPipeliningIgnoredCommands: ['info', 'ping', 'scan'],
      },
      clusterRetryStrategy: (times: number) => {
        const delay = Math.min(
          CACHE_CONFIG.CLUSTER.RETRY_DELAY_BASE * times,
          CACHE_CONFIG.CLUSTER.RETRY_DELAY_MAX
        );
        return delay;
      },
      enableOfflineQueue: true,
      maxRedirections: CACHE_CONFIG.CLUSTER.MAX_REDIRECTIONS,
      scaleReads: 'slave', // Read from replicas for better performance
      slotsRefreshTimeout: CACHE_CONFIG.CLUSTER.SLOT_REFRESH_INTERVAL,
    };

    this.client = new Cluster(nodes, clusterOptions);
    this.isClusterMode = true;
    
    this.setupEventHandlers();
    
    // Test cluster connection
    await this.client.ping();
    
    // Get cluster info
    const masterNodes = (this.client as Cluster).nodes('master');
    const slaveNodes = (this.client as Cluster).nodes('slave');
    
    console.log(`✅ Redis Cluster initialized:`);
    console.log(`   - Masters: ${masterNodes.length}`);
    console.log(`   - Replicas: ${slaveNodes.length}`);
    console.log(`   - Total slots: 16384`);
    
    // Warm up connections
    await this.warmupConnections();
  }

  /**
   * Initialize standalone Redis
   */
  private async initializeStandalone(): Promise<void> {
    const options: RedisOptions = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0'),
      maxRetriesPerRequest: 3,
      connectTimeout: 10000,
      commandTimeout: 5000,
      enableOfflineQueue: true,
      lazyConnect: false,
      enableAutoPipelining: true,
      autoPipeliningIgnoredCommands: ['info', 'ping', 'scan'],
      retryStrategy: (times: number) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      },
    };

    this.client = new Redis(options);
    this.isClusterMode = false;
    
    this.setupEventHandlers();
    
    // Test connection
    await this.client.ping();
    console.log('✅ Redis Standalone initialized');
  }

  /**
   * Parse cluster nodes from environment
   */
  private parseClusterNodes(): ClusterNode[] {
    const nodesEnv = process.env.REDIS_CLUSTER_NODES || 'localhost:7001,localhost:7002,localhost:7003,localhost:7004,localhost:7005,localhost:7006';
    
    return nodesEnv.split(',').map(node => {
      const [host, port] = node.trim().split(':');
      return { host, port: parseInt(port) };
    });
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    if (!this.client) return;

    this.client.on('error', (error) => {
      console.error('❌ Redis error:', error);
      this.metrics.errors++;
      this.emit('error', error);
    });

    this.client.on('connect', () => {
      console.log('📡 Redis connected');
      this.metrics.connections++;
      this.emit('connect');
    });

    this.client.on('ready', () => {
      console.log('⚡ Redis ready for commands');
      this.emit('ready');
    });

    this.client.on('close', () => {
      console.log('🔌 Redis connection closed');
      this.metrics.connections = Math.max(0, this.metrics.connections - 1);
      this.emit('close');
    });

    this.client.on('reconnecting', (delay: number) => {
      console.log(`🔄 Redis reconnecting in ${delay}ms...`);
      this.emit('reconnecting', delay);
    });

    // Cluster-specific events
    if (this.isClusterMode && this.client instanceof Cluster) {
      this.client.on('node error', (error, node) => {
        console.error(`❌ Cluster node error (${node}):`, error);
        this.emit('node-error', { error, node });
      });

      this.client.on('+node', (node) => {
        console.log(`➕ Cluster node added: ${node.options.host}:${node.options.port}`);
        this.emit('node-added', node);
      });

      this.client.on('-node', (node) => {
        console.log(`➖ Cluster node removed: ${node.options.host}:${node.options.port}`);
        this.emit('node-removed', node);
      });
    }
  }

  /**
   * Warm up connections to all nodes
   */
  private async warmupConnections(): Promise<void> {
    if (!this.isClusterMode || !(this.client instanceof Cluster)) return;

    try {
      const nodes = (this.client as Cluster).nodes('all');
      const promises = nodes.map(node => node.ping().catch(() => {}));
      await Promise.all(promises);
      console.log('🔥 Warmed up connections to all cluster nodes');
    } catch (error) {
      console.warn('⚠️ Error warming up connections:', error);
    }
  }

  /**
   * Start health monitoring
   */
  private startHealthMonitoring(): void {
    this.healthCheckTimer = setInterval(async () => {
      try {
        await this.performHealthCheck();
      } catch (error) {
        console.error('❌ Health check error:', error);
      }
    }, CACHE_CONFIG.CLUSTER.HEALTH_CHECK_INTERVAL);
  }

  /**
   * Perform health check
   */
  private async performHealthCheck(): Promise<void> {
    if (!this.client) return;

    try {
      // Basic ping test
      const pingStart = Date.now();
      await this.client.ping();
      const pingTime = Date.now() - pingStart;

      if (pingTime > 100) {
        console.warn(`⚠️ High Redis latency: ${pingTime}ms`);
        this.emit('high-latency', pingTime);
      }

      // Cluster health check
      if (this.isClusterMode && this.client instanceof Cluster) {
        const nodes = (this.client as Cluster).nodes('all');
        let healthyNodes = 0;
        let unhealthyNodes: string[] = [];

        for (const node of nodes) {
          if (node.status === 'ready') {
            healthyNodes++;
          } else {
            unhealthyNodes.push(`${node.options.host}:${node.options.port}`);
          }
        }

        const healthPercentage = (healthyNodes / nodes.length) * 100;

        if (healthPercentage < 100) {
          console.warn(`⚠️ Cluster health: ${healthPercentage.toFixed(1)}% (${healthyNodes}/${nodes.length} nodes healthy)`);
          
          if (unhealthyNodes.length > 0) {
            console.warn(`   Unhealthy nodes: ${unhealthyNodes.join(', ')}`);
          }
        }

        if (healthPercentage < 50) {
          this.emit('cluster-degraded', {
            healthPercentage,
            healthyNodes,
            totalNodes: nodes.length,
            unhealthyNodes,
          });
        }
      }

      // Memory check
      const info = await this.client.info('memory');
      const memoryUsage = this.parseMemoryInfo(info);
      
      if (memoryUsage.usedMemoryRss > memoryUsage.maxMemory * 0.9) {
        console.warn('⚠️ Redis memory usage above 90%');
        this.emit('high-memory', memoryUsage);
      }

    } catch (error) {
      console.error('❌ Health check failed:', error);
      this.emit('health-check-failed', error);
    }
  }

  /**
   * Parse memory info from Redis INFO command
   */
  private parseMemoryInfo(info: string): any {
    const lines = info.split('\r\n');
    const memoryInfo: any = {};

    for (const line of lines) {
      if (line.includes(':')) {
        const [key, value] = line.split(':');
        if (key && value) {
          memoryInfo[key] = value;
        }
      }
    }

    return {
      usedMemory: parseInt(memoryInfo.used_memory || '0'),
      usedMemoryRss: parseInt(memoryInfo.used_memory_rss || '0'),
      usedMemoryPeak: parseInt(memoryInfo.used_memory_peak || '0'),
      maxMemory: parseInt(memoryInfo.maxmemory || '0') || Infinity,
      memFragmentationRatio: parseFloat(memoryInfo.mem_fragmentation_ratio || '1'),
    };
  }

  /**
   * Get client instance
   */
  private getClient(): Redis | Cluster | null {
    return this.client;
  }

  /**
   * Record response time
   */
  private recordResponseTime(startTime: number): void {
    const responseTime = Date.now() - startTime;
    this.responseTimeBuffer.push(responseTime);
  }

  /**
   * Compress data if needed
   */
  private async compress(data: string): Promise<{ data: Buffer | string; compressed: boolean }> {
    if (!CACHE_CONFIG.COMPRESSION.ENABLED || data.length < CACHE_CONFIG.COMPRESSION.THRESHOLD) {
      return { data, compressed: false };
    }

    try {
      const compressed = await gzip(Buffer.from(data), {
        level: CACHE_CONFIG.COMPRESSION.LEVEL,
      });
      
      // Only use compression if it reduces size
      if (compressed.length < data.length * 0.9) {
        this.metrics.compressions++;
        return { data: compressed, compressed: true };
      }
    } catch (error) {
      console.error('Compression error:', error);
    }

    return { data, compressed: false };
  }

  /**
   * Decompress data if needed
   */
  private async decompress(data: string | Buffer, compressed: boolean): Promise<string> {
    if (!compressed || typeof data === 'string') {
      return data.toString();
    }

    try {
      const decompressed = await gunzip(data);
      this.metrics.decompressions++;
      return decompressed.toString();
    } catch (error) {
      console.error('Decompression error:', error);
      throw error;
    }
  }

  /**
   * Clean up local cache
   */
  private cleanupLocalCache(): void {
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.localCache.entries()) {
      if (entry.expires > 0 && entry.expires < now) {
        keysToDelete.push(key);
      }
    }

    for (const key of keysToDelete) {
      this.localCache.delete(key);
    }

    // Enforce size limit
    if (this.localCache.size > this.MAX_LOCAL_CACHE_SIZE) {
      const excess = this.localCache.size - this.MAX_LOCAL_CACHE_SIZE;
      const keys = Array.from(this.localCache.keys());
      
      for (let i = 0; i < excess; i++) {
        this.localCache.delete(keys[i]);
      }
    }
  }

  /**
   * Enhanced GET operation with local caching
   */
  async get<T = string>(key: string, options?: { useLocalCache?: boolean }): Promise<T | null> {
    const startTime = Date.now();

    // Check local cache first
    if (options?.useLocalCache) {
      const local = this.localCache.get(key);
      if (local && (local.expires === 0 || local.expires > Date.now())) {
        this.metrics.hits++;
        this.metrics.totalRequests++;
        return local.value as T;
      }
    }

    const client = this.getClient();
    if (!client) return null;

    try {
      const result = await client.get(key);
      
      if (result !== null) {
        this.metrics.hits++;
        
        // Try to parse as JSON
        try {
          const parsed = JSON.parse(result);
          
          // Check if it's a cache entry with metadata
          if (parsed.data !== undefined && parsed.compressed !== undefined) {
            const entry = parsed as CacheEntry<T>;
            
            // Decompress if needed
            let data = entry.data;
            if (entry.compressed && typeof data === 'string') {
              data = JSON.parse(await this.decompress(Buffer.from(data, 'base64'), true)) as T;
            }
            
            // Update access metadata
            await this.updateAccessMetadata(key, entry);
            
            // Store in local cache if requested
            if (options?.useLocalCache) {
              const ttl = await client.ttl(key);
              this.localCache.set(key, {
                value: data,
                expires: ttl > 0 ? Date.now() + (ttl * 1000) : 0,
              });
            }
            
            this.metrics.totalDataTransferred += result.length;
            return data;
          }
          
          return parsed as T;
        } catch {
          // Not JSON, return as string
          return result as unknown as T;
        }
      } else {
        this.metrics.misses++;
      }
      
      this.metrics.totalRequests++;
      this.recordResponseTime(startTime);
      return null;
    } catch (error) {
      this.metrics.errors++;
      this.recordResponseTime(startTime);
      console.error(`Redis GET error for key ${key}:`, error);
      return null;
    }
  }

  /**
   * Enhanced SET operation with compression and metadata
   */
  async set<T = string>(
    key: string,
    value: T,
    options: CacheOptions = {}
  ): Promise<boolean> {
    const startTime = Date.now();
    const client = this.getClient();
    if (!client) return false;

    try {
      const ttl = options.ttl ?? CACHE_CONFIG.TTL.MEDIUM;
      const tags = options.tags || [];
      
      // Prepare data
      let dataToStore: any = value;
      let compressed = false;
      let dataSize = 0;

      // Handle compression for large data
      if (options.compress !== false) {
        const jsonStr = JSON.stringify(value);
        dataSize = jsonStr.length;
        
        const compressionResult = await this.compress(jsonStr);
        if (compressionResult.compressed) {
          dataToStore = compressionResult.data.toString('base64');
          compressed = true;
        }
      }

      // Create cache entry with metadata
      const entry: CacheEntry<any> = {
        data: dataToStore,
        compressed,
        timestamp: Date.now(),
        ttl,
        tags,
        size: dataSize,
        accessCount: 0,
        lastAccess: Date.now(),
      };

      // Set with options
      let result: string | null = null;
      const entryStr = JSON.stringify(entry);
      
      if (options.nx) {
        // Only set if not exists
        result = await client.set(key, entryStr, 'EX', ttl, 'NX');
      } else if (options.xx) {
        // Only set if exists
        if (options.keepTTL) {
          result = await client.set(key, entryStr, 'KEEPTTL', 'XX');
        } else {
          result = await client.set(key, entryStr, 'EX', ttl, 'XX');
        }
      } else {
        // Normal set
        result = await client.setex(key, ttl, entryStr);
      }

      if (result === 'OK') {
        this.metrics.sets++;
        this.metrics.cacheSize++;
        this.metrics.totalDataTransferred += entryStr.length;
        
        // Index by tags
        if (tags.length > 0) {
          await this.indexByTags(key, tags, ttl);
        }
        
        // Update local cache
        if (options.compress === false) {
          this.localCache.set(key, {
            value,
            expires: ttl > 0 ? Date.now() + (ttl * 1000) : 0,
          });
        }
        
        this.recordResponseTime(startTime);
        return true;
      }
      
      this.recordResponseTime(startTime);
      return false;
    } catch (error) {
      this.metrics.errors++;
      this.recordResponseTime(startTime);
      console.error(`Redis SET error for key ${key}:`, error);
      return false;
    }
  }

  /**
   * Update access metadata for cache entries
   */
  private async updateAccessMetadata(key: string, entry: CacheEntry): Promise<void> {
    try {
      entry.accessCount++;
      entry.lastAccess = Date.now();
      
      // Update in background, don't wait
      const client = this.getClient();
      if (client) {
        client.set(key, JSON.stringify(entry), 'KEEPTTL', 'XX').catch(() => {});
      }
    } catch (error) {
      // Ignore errors in metadata update
    }
  }

  /**
   * Index cache entries by tags
   */
  private async indexByTags(key: string, tags: string[], ttl: number): Promise<void> {
    const client = this.getClient();
    if (!client) return;

    try {
      const pipeline = client.pipeline();
      
      for (const tag of tags) {
        const tagKey = `${CACHE_CONFIG.PREFIXES.TEMP}tag:${tag}`;
        pipeline.sadd(tagKey, key);
        pipeline.expire(tagKey, ttl + 60); // Tag index lives slightly longer
      }
      
      await pipeline.exec();
    } catch (error) {
      console.error('Error indexing by tags:', error);
    }
  }

  /**
   * Delete keys
   */
  async del(keys: string | string[]): Promise<number> {
    const startTime = Date.now();
    const client = this.getClient();
    if (!client) return 0;

    try {
      const keysArray = Array.isArray(keys) ? keys : [keys];
      if (keysArray.length === 0) return 0;

      const result = await client.del(...keysArray);
      
      this.metrics.deletes += result;
      this.metrics.cacheSize = Math.max(0, this.metrics.cacheSize - result);
      this.metrics.totalRequests++;
      
      // Remove from local cache
      for (const key of keysArray) {
        this.localCache.delete(key);
      }
      
      this.recordResponseTime(startTime);
      return result;
    } catch (error) {
      this.metrics.errors++;
      this.recordResponseTime(startTime);
      console.error('Redis DEL error:', error);
      return 0;
    }
  }

  /**
   * Batch GET operation
   */
  async mget<T = string>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    
    const startTime = Date.now();
    const client = this.getClient();
    if (!client) return keys.map(() => null);

    try {
      const results = await client.mget(...keys);
      const parsed: (T | null)[] = [];

      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        
        if (result !== null) {
          this.metrics.hits++;
          
          try {
            const data = JSON.parse(result);
            
            // Handle cache entry format
            if (data.data !== undefined && data.compressed !== undefined) {
              const entry = data as CacheEntry<T>;
              let value = entry.data;
              
              if (entry.compressed && typeof value === 'string') {
                value = JSON.parse(await this.decompress(Buffer.from(value, 'base64'), true)) as T;
              }
              
              parsed.push(value);
            } else {
              parsed.push(data as T);
            }
          } catch {
            parsed.push(result as unknown as T);
          }
        } else {
          this.metrics.misses++;
          parsed.push(null);
        }
      }

      this.metrics.totalRequests += keys.length;
      this.recordResponseTime(startTime);
      
      return parsed;
    } catch (error) {
      this.metrics.errors++;
      this.recordResponseTime(startTime);
      console.error('Redis MGET error:', error);
      return keys.map(() => null);
    }
  }

  /**
   * Batch SET operation using pipeline
   */
  async mset<T = string>(
    items: Array<{ key: string; value: T; options?: CacheOptions }>
  ): Promise<boolean> {
    if (items.length === 0) return true;

    const startTime = Date.now();
    const client = this.getClient();
    if (!client) return false;

    try {
      const pipeline = client.pipeline();

      for (const { key, value, options = {} } of items) {
        const ttl = options.ttl ?? CACHE_CONFIG.TTL.MEDIUM;
        const tags = options.tags || [];
        
        // Prepare cache entry
        const entry: CacheEntry<T> = {
          data: value,
          compressed: false,
          timestamp: Date.now(),
          ttl,
          tags,
          size: JSON.stringify(value).length,
          accessCount: 0,
          lastAccess: Date.now(),
        };

        pipeline.setex(key, ttl, JSON.stringify(entry));
        
        // Index tags
        if (tags.length > 0) {
          for (const tag of tags) {
            const tagKey = `${CACHE_CONFIG.PREFIXES.TEMP}tag:${tag}`;
            pipeline.sadd(tagKey, key);
            pipeline.expire(tagKey, ttl + 60);
          }
        }
      }

      const results = await pipeline.exec();
      
      if (results) {
        const successCount = results.filter(([err]) => !err).length;
        this.metrics.sets += successCount;
        this.metrics.cacheSize += successCount;
        this.metrics.totalRequests += items.length;
      }

      this.recordResponseTime(startTime);
      return true;
    } catch (error) {
      this.metrics.errors++;
      this.recordResponseTime(startTime);
      console.error('Redis MSET error:', error);
      return false;
    }
  }

  /**
   * Get or set pattern (cache-aside)
   */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    options: CacheOptions = {}
  ): Promise<T | null> {
    try {
      // Try to get from cache first
      const cached = await this.get<T>(key);
      if (cached !== null) {
        return cached;
      }

      // Not in cache, execute factory
      const value = await factory();
      
      if (value !== null && value !== undefined) {
        await this.set(key, value, options);
      }

      return value;
    } catch (error) {
      console.error(`Error in getOrSet for key ${key}:`, error);
      this.metrics.errors++;
      return null;
    }
  }

  /**
   * Invalidate cache by pattern
   */
  async invalidatePattern(pattern: string, batchSize: number = 100): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      let totalDeleted = 0;
      let cursor = '0';

      do {
        // Use SCAN for better performance
        const [newCursor, keys] = await client.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          batchSize
        );

        cursor = newCursor;

        if (keys.length > 0) {
          const deleted = await this.del(keys);
          totalDeleted += deleted;
        }
      } while (cursor !== '0');

      console.log(`🗑️ Invalidated ${totalDeleted} keys matching pattern: ${pattern}`);
      return totalDeleted;
    } catch (error) {
      console.error(`Error invalidating pattern ${pattern}:`, error);
      this.metrics.errors++;
      return 0;
    }
  }

  /**
   * Invalidate cache by tags
   */
  async invalidateByTags(tags: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      let totalDeleted = 0;

      for (const tag of tags) {
        const tagKey = `${CACHE_CONFIG.PREFIXES.TEMP}tag:${tag}`;
        const keys = await client.smembers(tagKey);

        if (keys.length > 0) {
          const deleted = await this.del(keys);
          totalDeleted += deleted;
          
          // Clean up tag index
          await client.del(tagKey);
        }
      }

      console.log(`🗑️ Invalidated ${totalDeleted} keys for tags: ${tags.join(', ')}`);
      return totalDeleted;
    } catch (error) {
      console.error('Error invalidating by tags:', error);
      this.metrics.errors++;
      return 0;
    }
  }

  /**
   * Distributed lock implementation
   */
  async acquireLock(
    resource: string,
    ttl: number = 30000,
    retries: number = 3,
    retryDelay: number = 100
  ): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    const lockKey = `${CACHE_CONFIG.PREFIXES.LOCK}${resource}`;
    const lockValue = crypto.randomBytes(16).toString('hex');

    for (let i = 0; i < retries; i++) {
      try {
        const result = await client.set(
          lockKey,
          lockValue,
          'PX',
          ttl,
          'NX'
        );

        if (result === 'OK') {
          return lockValue;
        }

        // Wait before retry
        if (i < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, retryDelay * (i + 1)));
        }
      } catch (error) {
        console.error(`Error acquiring lock for ${resource}:`, error);
      }
    }

    return null;
  }

  /**
   * Release distributed lock
   */
  async releaseLock(resource: string, lockValue: string): Promise<boolean> {
    const client = this.getClient();
    if (!client) return false;

    const lockKey = `${CACHE_CONFIG.PREFIXES.LOCK}${resource}`;
    
    // Lua script to ensure atomic release
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;

    try {
      const result = await client.eval(script, 1, lockKey, lockValue) as number;
      return result === 1;
    } catch (error) {
      console.error(`Error releasing lock for ${resource}:`, error);
      return false;
    }
  }

  /**
   * Get cache statistics
   */
  getMetrics(): CacheMetrics {
    return { ...this.metrics };
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = this.initializeMetrics();
    this.responseTimeBuffer = [];
  }

  /**
   * Get detailed Redis info (memory, stats, etc.)
   */
  async getDetailedInfo(): Promise<any> {
    const client = this.getClient();
    if (!client) return null;

    try {
      const info = await client.info();
      const lines = info.split('\r\n');
      const parsed: any = {};
      
      let currentSection = 'general';
      
      for (const line of lines) {
        if (line.startsWith('#')) {
          // Section header
          currentSection = line.substring(2).toLowerCase().replace(' ', '_');
          parsed[currentSection] = {};
        } else if (line.includes(':')) {
          // Key-value pair
          const [key, value] = line.split(':');
          if (key && value) {
            parsed[currentSection][key] = value;
          }
        }
      }
      
      return parsed;
    } catch (error) {
      console.error('Error getting detailed Redis info:', error);
      return null;
    }
  }


  /**
   * Get detailed connection info
   */
  async getConnectionInfo(): Promise<any> {
    const basicInfo = {
      isInitialized: this.isInitialized,
      isClusterMode: this.isClusterMode,
      localCacheSize: this.localCache.size,
      metrics: this.getMetrics(),
    };

    if (!this.client) return basicInfo;

    try {
      if (this.isClusterMode && this.client instanceof Cluster) {
        const nodes = (this.client as Cluster).nodes('all');
        const masterNodes = (this.client as Cluster).nodes('master');
        const slaveNodes = (this.client as Cluster).nodes('slave');

        const nodeHealth = await Promise.all(
          nodes.map(async (node) => {
            try {
              const start = Date.now();
              await node.ping();
              const latency = Date.now() - start;
              
              return {
                endpoint: `${node.options.host}:${node.options.port}`,
                status: node.status,
                latency,
                healthy: true,
              };
            } catch (error) {
              return {
                endpoint: `${node.options.host}:${node.options.port}`,
                status: node.status,
                latency: -1,
                healthy: false,
              };
            }
          })
        );

        return {
          ...basicInfo,
          cluster: {
            totalNodes: nodes.length,
            masterNodes: masterNodes.length,
            slaveNodes: slaveNodes.length,
            nodeHealth,
            readPolicy: 'slave',
          },
        };
      } else {
        // Standalone info
        const info = await this.client.info();
        const memoryInfo = this.parseMemoryInfo(info);

        return {
          ...basicInfo,
          standalone: {
            host: (this.client as Redis).options.host,
            port: (this.client as Redis).options.port,
            memory: memoryInfo,
          },
        };
      }
    } catch (error) {
      console.error('Error getting connection info:', error);
      return basicInfo;
    }
  }

  /**
   * Perform cache warmup
   */
  async warmup(
    queries: Array<{
      key: string;
      factory: () => Promise<any>;
      options?: CacheOptions;
    }>
  ): Promise<void> {
    console.log(`🔥 Starting cache warmup for ${queries.length} entries...`);
    const startTime = Date.now();

    const results = await Promise.allSettled(
      queries.map(({ key, factory, options }) =>
        this.getOrSet(key, factory, options)
      )
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;
    const duration = Date.now() - startTime;

    console.log(`🔥 Cache warmup completed in ${duration}ms`);
    console.log(`   ✅ Successful: ${successful}`);
    if (failed > 0) {
      console.log(`   ❌ Failed: ${failed}`);
    }
  }

  /**
   * Cleanup and disconnect
   */
  async disconnect(): Promise<void> {
    try {
      // Clear timers
      if (this.metricsTimer) {
        clearInterval(this.metricsTimer);
      }
      if (this.healthCheckTimer) {
        clearInterval(this.healthCheckTimer);
      }

      // Clear local cache
      this.localCache.clear();

      // Disconnect Redis
      if (this.client) {
        await this.client.quit();
        this.client = null;
      }

      this.isInitialized = false;
      this.isClusterMode = false;
      
      console.log('✅ Redis disconnected gracefully');
      this.emit('disconnected');
    } catch (error) {
      console.error('❌ Error during disconnect:', error);
      throw error;
    }
  }

  /**
   * Cleanup helper
   */
  private async cleanup(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {}
      this.client = null;
    }
    this.isInitialized = false;
    this.isClusterMode = false;
  }
}

// Export singleton instance
export const redisCluster = new RedisClusterManager();

// Export cache key builders
export const CacheKeys = {
  // API responses
  api: (endpoint: string, params?: any) => {
    const paramsHash = params ? crypto.createHash('md5').update(JSON.stringify(params)).digest('hex').substring(0, 8) : '';
    return `${CACHE_CONFIG.PREFIXES.API}${endpoint}${paramsHash ? ':' + paramsHash : ''}`;
  },
  
  // User data
  user: (id: string) => `${CACHE_CONFIG.PREFIXES.USER}${id}`,
  userByEmail: (email: string) => `${CACHE_CONFIG.PREFIXES.USER}email:${email}`,
  userSession: (token: string) => `${CACHE_CONFIG.PREFIXES.SESSION}${token}`,
  
  // Project data
  project: (id: string) => `${CACHE_CONFIG.PREFIXES.PROJECT}${id}`,
  projectList: (userId: string, page = 1) => `${CACHE_CONFIG.PREFIXES.PROJECT}list:${userId}:${page}`,
  projectStats: (id: string) => `${CACHE_CONFIG.PREFIXES.PROJECT}stats:${id}`,
  
  // Document data
  document: (id: string) => `${CACHE_CONFIG.PREFIXES.DOCUMENT}${id}`,
  documentsByProject: (projectId: string) => `${CACHE_CONFIG.PREFIXES.DOCUMENT}project:${projectId}`,
  documentAIResult: (docId: string) => `${CACHE_CONFIG.PREFIXES.AI_RESULT}doc:${docId}`,
  
  // Lead data
  lead: (id: string) => `${CACHE_CONFIG.PREFIXES.LEAD}${id}`,
  leadList: (filters?: any) => {
    const filterHash = filters ? crypto.createHash('md5').update(JSON.stringify(filters)).digest('hex').substring(0, 8) : 'all';
    return `${CACHE_CONFIG.PREFIXES.LEAD}list:${filterHash}`;
  },
  
  // Room data
  room: (id: string) => `${CACHE_CONFIG.PREFIXES.ROOM}${id}`,
  roomsByProject: (projectId: string) => `${CACHE_CONFIG.PREFIXES.ROOM}project:${projectId}`,
  
  // Estimate data
  estimate: (id: string) => `${CACHE_CONFIG.PREFIXES.ESTIMATE}${id}`,
  estimateByProject: (projectId: string) => `${CACHE_CONFIG.PREFIXES.ESTIMATE}project:${projectId}`,
  
  // Quote data
  quote: (id: string) => `${CACHE_CONFIG.PREFIXES.QUOTE}${id}`,
  quotesByProject: (projectId: string) => `${CACHE_CONFIG.PREFIXES.QUOTE}project:${projectId}`,
  
  // Metrics
  metrics: (type: string, period?: string) => `${CACHE_CONFIG.PREFIXES.METRICS}${type}${period ? ':' + period : ''}`,
};

// Export default instance
export default redisCluster;