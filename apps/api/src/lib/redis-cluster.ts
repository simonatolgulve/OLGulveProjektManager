import Redis from 'ioredis';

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

class RedisConnectionPool {
  private client: Redis | null = null;
  private isInitialized: boolean = false;
  private metrics: CacheMetrics;

  constructor() {
    this.metrics = this.initMetrics();
  }

  private initMetrics(): CacheMetrics {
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
      console.log('🔧 Initializing Redis fallback client');
      
      this.client = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
        maxRetriesPerRequest: 3,
        connectTimeout: 10000,
        commandTimeout: 5000,
        lazyConnect: true,
      });

      this.client.on('error', (error) => {
        console.error('❌ Redis error:', error);
        this.metrics.errors++;
      });

      this.client.on('connect', () => {
        console.log('📡 Redis connected');
      });

      this.client.on('ready', () => {
        console.log('⚡ Redis ready');
      });

      // Test connection
      await this.client.ping();
      
      this.isInitialized = true;
      console.log('✅ Redis initialized successfully');
      return true;
    } catch (error) {
      console.error('❌ Redis initialization failed:', error);
      if (this.client) {
        try {
          await this.client.quit();
        } catch {}
        this.client = null;
      }
      return false;
    }
  }

  private getClient(): Redis | null {
    return this.client;
  }

  public getClientInstance(): Redis | null {
    return this.client;
  }

  public get isConnected(): boolean {
    return this.isInitialized && this.client?.status === 'ready';
  }

  async get(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    try {
      const result = await client.get(key);
      if (result !== null) {
        this.metrics.hits++;
      } else {
        this.metrics.misses++;
      }
      this.metrics.totalRequests++;
      return result;
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis GET error for key ${key}:`, error);
      return null;
    }
  }

  async set(key: string, value: string, ttl?: number): Promise<'OK' | null> {
    const client = this.getClient();
    if (!client) return null;

    try {
      let result: 'OK';
      if (ttl) {
        result = await client.setex(key, ttl, value);
      } else {
        result = await client.set(key, value);
      }
      this.metrics.sets++;
      this.metrics.totalRequests++;
      return result;
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SET error for key ${key}:`, error);
      return null;
    }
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

    try {
      const keys = Array.isArray(key) ? key : [key];
      const result = await client.del(...keys);
      this.metrics.deletes++;
      this.metrics.totalRequests++;
      return result;
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis DEL error for key(s):`, key, error);
      return 0;
    }
  }

  async exists(key: string | string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      const keys = Array.isArray(key) ? key : [key];
      return await client.exists(...keys);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis EXISTS error for key(s):`, key, error);
      return 0;
    }
  }

  async expire(key: string, seconds: number): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.expire(key, seconds);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis EXPIRE error for key ${key}:`, error);
      return 0;
    }
  }

  async ttl(key: string): Promise<number> {
    const client = this.getClient();
    if (!client) return -2;

    try {
      return await client.ttl(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis TTL error for key ${key}:`, error);
      return -2;
    }
  }

  async incr(key: string, by: number = 1): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      if (by === 1) {
        return await client.incr(key);
      } else {
        return await client.incrby(key, by);
      }
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis INCR error for key ${key}:`, error);
      return 0;
    }
  }

  async decr(key: string, by: number = 1): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      if (by === 1) {
        return await client.decr(key);
      } else {
        return await client.decrby(key, by);
      }
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis DECR error for key ${key}:`, error);
      return 0;
    }
  }

  // Sorted set operations (for AI queues)
  async zadd(key: string, score: number, member: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.zadd(key, score, member);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZADD error for key ${key}:`, error);
      return 0;
    }
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.zrevrange(key, start, stop);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZREVRANGE error for key ${key}:`, error);
      return [];
    }
  }

  async zrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.zrange(key, start, stop);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZRANGE error for key ${key}:`, error);
      return [];
    }
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.zrem(key, ...members);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZREM error for key ${key}:`, error);
      return 0;
    }
  }

  async zcard(key: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.zcard(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZCARD error for key ${key}:`, error);
      return 0;
    }
  }

  // Hash operations
  async hget(key: string, field: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    try {
      return await client.hget(key, field);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HGET error for key ${key}:`, error);
      return null;
    }
  }

  async hset(key: string, field: string, value: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.hset(key, field, value);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HSET error for key ${key}:`, error);
      return 0;
    }
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    const client = this.getClient();
    if (!client) return {};

    try {
      return await client.hgetall(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HGETALL error for key ${key}:`, error);
      return {};
    }
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.hdel(key, ...fields);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HDEL error for key ${key}:`, error);
      return 0;
    }
  }

  // List operations
  async lpush(key: string, ...elements: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.lpush(key, ...elements);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis LPUSH error for key ${key}:`, error);
      return 0;
    }
  }

  async rpush(key: string, ...elements: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.rpush(key, ...elements);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis RPUSH error for key ${key}:`, error);
      return 0;
    }
  }

  async lpop(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    try {
      return await client.lpop(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis LPOP error for key ${key}:`, error);
      return null;
    }
  }

  async rpop(key: string): Promise<string | null> {
    const client = this.getClient();
    if (!client) return null;

    try {
      return await client.rpop(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis RPOP error for key ${key}:`, error);
      return null;
    }
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.lrange(key, start, stop);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis LRANGE error for key ${key}:`, error);
      return [];
    }
  }

  async ltrim(key: string, start: number, stop: number): Promise<'OK'> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    try {
      return await client.ltrim(key, start, stop);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis LTRIM error for key ${key}:`, error);
      throw error;
    }
  }

  // Set operations
  async sadd(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.sadd(key, ...members);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SADD error for key ${key}:`, error);
      return 0;
    }
  }

  async smembers(key: string): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.smembers(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SMEMBERS error for key ${key}:`, error);
      return [];
    }
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.srem(key, ...members);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SREM error for key ${key}:`, error);
      return 0;
    }
  }

  async sismember(key: string, member: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.sismember(key, member);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SISMEMBER error for key ${key}:`, error);
      return 0;
    }
  }

  async scard(key: string): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.scard(key);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis SCARD error for key ${key}:`, error);
      return 0;
    }
  }

  async zremrangebyrank(key: string, start: number, stop: number): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.zremrangebyrank(key, start, stop);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZREMRANGEBYRANK error for key ${key}:`, error);
      return 0;
    }
  }

  async zremrangebyscore(key: string, min: string | number, max: string | number): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    try {
      return await client.zremrangebyscore(key, min, max);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis ZREMRANGEBYSCORE error for key ${key}:`, error);
      return 0;
    }
  }

  // Pattern-based operations
  async keys(pattern: string): Promise<string[]> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.keys(pattern);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis KEYS error for pattern ${pattern}:`, error);
      return [];
    }
  }

  async deletePattern(pattern: string): Promise<number> {
    const keys = await this.keys(pattern);
    if (keys.length === 0) return 0;
    
    return await this.del(keys);
  }

  // Multi/transaction operations
  async multi(): Promise<any> {
    const client = this.getClient();
    if (!client) return null;

    try {
      return client.multi();
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis MULTI error:`, error);
      return null;
    }
  }

  // Hash multi operations
  async hmget(key: string, ...fields: string[]): Promise<Array<string | null>> {
    const client = this.getClient();
    if (!client) return [];

    try {
      return await client.hmget(key, ...fields);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HMGET error for key ${key}:`, error);
      return [];
    }
  }

  async hmset(key: string, data: Record<string, string>): Promise<'OK'> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    try {
      return await client.hmset(key, data);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis HMSET error for key ${key}:`, error);
      throw error;
    }
  }

  // Health and monitoring
  async ping(): Promise<string> {
    const client = this.getClient();
    if (!client) throw new Error('Redis not available');

    try {
      return await client.ping();
    } catch (error) {
      this.metrics.errors++;
      throw error;
    }
  }

  async info(section?: string): Promise<string> {
    const client = this.getClient();
    if (!client) return '';

    try {
      return await client.info(section);
    } catch (error) {
      this.metrics.errors++;
      console.error(`Redis INFO error:`, error);
      return '';
    }
  }

  getMetrics(): CacheMetrics {
    return { ...this.metrics };
  }

  resetMetrics(): void {
    this.metrics = this.initMetrics();
  }

  getConnectionInfo() {
    return {
      isInitialized: this.isInitialized,
      isClusterMode: false,
      clusterNodes: 0,
      status: this.client?.status || 'disconnected',
    };
  }

  async disconnect(): Promise<void> {
    try {
      if (this.client) {
        await this.client.quit();
        this.client = null;
      }
      
      this.isInitialized = false;
      console.log('✅ Redis connection closed gracefully');
    } catch (error) {
      console.error('❌ Error during Redis disconnect:', error);
    }
  }
}

// Export singleton instance
export const redisPool = new RedisConnectionPool();
export default redisPool;