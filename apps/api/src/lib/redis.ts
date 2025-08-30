import Redis from 'ioredis';

// Redis client configuration
const isDevelopment = process.env.NODE_ENV !== 'production';
const redisAuthEnabled = process.env.ENABLE_REDIS_AUTH === 'true';

const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  // Use password if provided in environment, regardless of development mode
  // This allows Redis server to work with or without auth as configured
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: 3,
  retryDelayOnFailover: 100,
  enableReadyCheck: true,
  maxConnections: 50,
  lazyConnect: true,
  keepAlive: 30000,
  family: 4, // IPv4
  db: 0,
  connectTimeout: 5000,
  commandTimeout: 5000,
};

// Development Redis availability check flag
let redisAvailable = true;

// Main Redis client instance (lazy connection in development)
export const redis = new Redis({
  ...redisConfig,
  lazyConnect: true, // Don't connect immediately
});

// Secondary Redis client for Bull (separate connection)
export const bullRedis = new Redis({
  ...redisConfig,
  lazyConnect: true, // Don't connect immediately
});

// Cache Redis client (can use different DB)
export const cacheRedis = new Redis({
  ...redisConfig,
  db: 1, // Use different database for caching
  lazyConnect: true, // Don't connect immediately
});

// Redis connection management
export async function initializeRedis(): Promise<void> {
  try {
    // Test main Redis connection
    await redis.ping();
    console.log('✅ Redis main client connected successfully');

    // Test Bull Redis connection
    await bullRedis.ping();
    console.log('✅ Redis Bull client connected successfully');

    // Test cache Redis connection
    await cacheRedis.ping();
    console.log('✅ Redis cache client connected successfully');

    // Set up error handlers
    redis.on('error', (error) => {
      console.error('Redis main client error:', error);
    });

    bullRedis.on('error', (error) => {
      console.error('Redis Bull client error:', error);
    });

    cacheRedis.on('error', (error) => {
      console.error('Redis cache client error:', error);
    });

    // Set up connection event handlers
    redis.on('connect', () => {
      console.log('📡 Redis main client connected');
    });

    redis.on('ready', () => {
      console.log('⚡ Redis main client ready');
    });

    redis.on('close', () => {
      console.log('🔌 Redis main client disconnected');
    });

  } catch (error) {
    console.error('❌ Failed to initialize Redis:', error);
    throw error;
  }
}

// Check if Redis is reachable before trying to connect
async function isRedisReachable(): Promise<boolean> {
  const net = await import('net');
  
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const timeout = 2000; // 2 second timeout
    
    socket.setTimeout(timeout);
    
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    
    socket.on('error', () => {
      resolve(false);
    });
    
    try {
      socket.connect(parseInt(process.env.REDIS_PORT || '6379'), process.env.REDIS_HOST || 'localhost');
    } catch (error) {
      resolve(false);
    }
  });
}

// Graceful Redis initialization for development mode
export async function initializeRedisGracefully(): Promise<boolean> {
  try {
    // First check if Redis is reachable at all
    console.log('🔍 Checking if Redis is reachable...');
    const reachable = await isRedisReachable();
    
    if (!reachable) {
      console.log('❌ Redis is not reachable - skipping connection');
      redisAvailable = false;
      return false;
    }
    
    console.log('✅ Redis is reachable, attempting connection...');
    console.log(`🔧 Redis config: host=${redisConfig.host}:${redisConfig.port}, auth=${redisConfig.password ? 'enabled' : 'disabled'}, dev=${isDevelopment}`);
    
    // Additional debugging for troubleshooting
    if (isDevelopment) {
      console.log('🔍 Development mode Redis troubleshooting:');
      console.log(`   - REDIS_HOST: ${process.env.REDIS_HOST || 'undefined'}`);
      console.log(`   - REDIS_PORT: ${process.env.REDIS_PORT || 'undefined'}`);
      console.log(`   - REDIS_PASSWORD: ${process.env.REDIS_PASSWORD ? '***SET***' : 'undefined'}`);
      console.log(`   - REDIS_URL: ${process.env.REDIS_URL ? '***SET***' : 'undefined'}`);
    }
    
    // Now try to connect and authenticate with timeout and error handling
    try {
      await Promise.race([
        redis.connect(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Connection timeout')), 5000))
      ]);
      
      await Promise.race([
        redis.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Ping timeout')), 3000))
      ]);
      console.log('✅ Redis main client connected successfully');
    } catch (error) {
      console.error('❌ Redis main client failed:', error.message);
      
      // Provide specific guidance for authentication errors
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('💡 Redis authentication error detected. Check:');
        console.error('   - REDIS_PASSWORD environment variable');
        console.error('   - Redis server AUTH configuration');
        console.error('   - Connection string format');
      }
      
      throw error;
    }

    try {
      await Promise.race([
        bullRedis.connect(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Bull connection timeout')), 5000))
      ]);
      
      await Promise.race([
        bullRedis.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Bull ping timeout')), 3000))
      ]);
      console.log('✅ Redis Bull client connected successfully');
    } catch (error) {
      console.error('❌ Redis Bull client failed:', error.message);
      
      // Provide specific guidance for authentication errors
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('💡 Bull Redis authentication error. Same credentials needed as main Redis.');
      }
      
      throw error;
    }

    try {
      await Promise.race([
        cacheRedis.connect(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Cache connection timeout')), 5000))
      ]);
      
      await Promise.race([
        cacheRedis.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Cache ping timeout')), 3000))
      ]);
      console.log('✅ Redis cache client connected successfully');
    } catch (error) {
      console.error('❌ Redis cache client failed:', error.message);
      
      // Provide specific guidance for authentication errors
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('💡 Cache Redis authentication error. Same credentials needed as main Redis.');
      }
      
      throw error;
    }

    // Set up enhanced error handlers with recovery
    redis.on('error', (error) => {
      console.error('Redis main client error:', error);
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('🔑 CRITICAL: Redis authentication failed - check credentials');
        console.error('💡 Verify REDIS_PASSWORD matches Redis server configuration');
      }
    });

    bullRedis.on('error', (error) => {
      console.error('Redis Bull client error:', error);
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('🔑 CRITICAL: Bull Redis authentication failed - check credentials');
      }
    });

    cacheRedis.on('error', (error) => {
      console.error('Redis cache client error:', error);
      if (error.message && error.message.includes('NOAUTH')) {
        console.error('🔑 CRITICAL: Cache Redis authentication failed - check credentials');
      }
    });

    // Set up connection event handlers
    redis.on('connect', () => {
      console.log('📡 Redis main client connected');
    });

    redis.on('ready', () => {
      console.log('⚡ Redis main client ready');
    });

    redis.on('close', () => {
      console.log('🔌 Redis main client disconnected');
    });

    redisAvailable = true;
    return true;
  } catch (error) {
    console.error('❌ Failed to initialize Redis (non-fatal in development):', error);
    
    // Provide specific guidance based on error type
    if (error.message && error.message.includes('NOAUTH')) {
      console.error('🔑 Authentication Issue - Redis requires a password but connection failed');
      console.error('📋 To fix this issue:');
      console.error('   1. Check if REDIS_PASSWORD is set in your .env file');
      console.error('   2. Verify Redis server is configured to require authentication');
      console.error('   3. Or disable Redis auth in your Redis server configuration');
    } else if (error.message && error.message.includes('ECONNREFUSED')) {
      console.error('🔌 Connection Issue - Redis server is not running or not accessible');
      console.error('📋 To fix: Start your Redis server (redis-server)');
    }
    
    console.log('⚠️ Server will continue without Redis-dependent features');
    
    redisAvailable = false;
    
    // Disconnect clients to prevent further connection attempts
    try {
      // Disconnect without waiting, as they may not be connected
      if (redis.status !== 'wait') {
        try { redis.disconnect(); } catch {}
      }
      if (bullRedis.status !== 'wait') {
        try { bullRedis.disconnect(); } catch {}
      }
      if (cacheRedis.status !== 'wait') {
        try { cacheRedis.disconnect(); } catch {}
      }
      
      console.log('🔌 Redis clients disconnected cleanly');
    } catch (disconnectError) {
      console.warn('⚠️ Error disconnecting Redis clients:', disconnectError);
    }
    
    return false;
  }
}

// Graceful shutdown function
export async function closeRedisConnections(): Promise<void> {
  try {
    await Promise.all([
      redis.quit(),
      bullRedis.quit(),
      cacheRedis.quit()
    ]);
    console.log('✅ All Redis connections closed gracefully');
  } catch (error) {
    console.error('❌ Error closing Redis connections:', error);
  }
}

// Cache helper functions
export class RedisCache {
  private client: Redis;

  constructor(client: Redis = cacheRedis) {
    this.client = client;
  }

  async get(key: string): Promise<string | null> {
    try {
      if (!redisAvailable) {
        return null;
      }
      return await this.client.get(key);
    } catch (error) {
      console.error(`Cache get error for key ${key}:`, error);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
    try {
      if (!redisAvailable) {
        return false;
      }
      if (ttlSeconds) {
        await this.client.setex(key, ttlSeconds, value);
      } else {
        await this.client.set(key, value);
      }
      return true;
    } catch (error) {
      console.error(`Cache set error for key ${key}:`, error);
      return false;
    }
  }

  async setJSON(key: string, data: any, ttlSeconds?: number): Promise<boolean> {
    try {
      const value = JSON.stringify(data);
      return await this.set(key, value, ttlSeconds);
    } catch (error) {
      console.error(`Cache setJSON error for key ${key}:`, error);
      return false;
    }
  }

  async getJSON<T>(key: string): Promise<T | null> {
    try {
      const value = await this.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      console.error(`Cache getJSON error for key ${key}:`, error);
      return null;
    }
  }

  async del(key: string): Promise<boolean> {
    try {
      const result = await this.client.del(key);
      return result > 0;
    } catch (error) {
      console.error(`Cache del error for key ${key}:`, error);
      return false;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (error) {
      console.error(`Cache exists error for key ${key}:`, error);
      return false;
    }
  }

  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    try {
      const result = await this.client.expire(key, ttlSeconds);
      return result === 1;
    } catch (error) {
      console.error(`Cache expire error for key ${key}:`, error);
      return false;
    }
  }

  async incr(key: string): Promise<number | null> {
    try {
      return await this.client.incr(key);
    } catch (error) {
      console.error(`Cache incr error for key ${key}:`, error);
      return null;
    }
  }

  async decr(key: string): Promise<number | null> {
    try {
      return await this.client.decr(key);
    } catch (error) {
      console.error(`Cache decr error for key ${key}:`, error);
      return null;
    }
  }

  // Pattern-based operations
  async keys(pattern: string): Promise<string[]> {
    try {
      return await this.client.keys(pattern);
    } catch (error) {
      console.error(`Cache keys error for pattern ${pattern}:`, error);
      return [];
    }
  }

  async deletePattern(pattern: string): Promise<number> {
    try {
      const keys = await this.keys(pattern);
      if (keys.length === 0) return 0;
      
      return await this.client.del(...keys);
    } catch (error) {
      console.error(`Cache deletePattern error for pattern ${pattern}:`, error);
      return 0;
    }
  }

  // Health check
  async ping(): Promise<boolean> {
    try {
      if (!redisAvailable) {
        return false;
      }
      const result = await this.client.ping();
      return result === 'PONG';
    } catch (error) {
      console.error('Cache ping error:', error);
      return false;
    }
  }
}

// Export default cache instance
export const cache = new RedisCache();

// Connection status helpers
export function getRedisStatus() {
  return {
    main: redis.status,
    bull: bullRedis.status,
    cache: cacheRedis.status
  };
}

export function isRedisHealthy(): boolean {
  if (!redisAvailable) {
    return false;
  }
  
  const status = getRedisStatus();
  return status.main === 'ready' && 
         status.bull === 'ready' && 
         status.cache === 'ready';
}

export function isRedisAvailable(): boolean {
  return redisAvailable;
}