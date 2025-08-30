import { Router, Request, Response } from 'express';
import Redis from 'ioredis';
import amqp from 'amqplib';
import { prisma } from '../lib/prisma';

const router = Router();

// Health check configuration
interface HealthCheckConfig {
  timeout: number;
  maxRetries: number;
  checkInterval: number;
}

const config: HealthCheckConfig = {
  timeout: 5000,
  maxRetries: 3,
  checkInterval: 30000,
};

// Health status interface
interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  version: string;
  service: string;
  environment: string;
  uptime: number;
  checks: {
    [key: string]: {
      status: 'healthy' | 'degraded' | 'unhealthy';
      responseTime: number;
      message?: string;
      details?: any;
    };
  };
  metrics: {
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
    cpu: {
      usage: number;
    };
    connections: {
      active: number;
      total: number;
    };
  };
}

// Service instances (singleton pattern)
let redis: Redis | null = null;

// Initialize service connections
const initializeServices = () => {
  
  if (!redis) {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    };
    
    // Check if Redis cluster mode
    if (process.env.REDIS_CLUSTER === 'true') {
      const redisNodes = (process.env.REDIS_NODES || 'localhost:7001,localhost:7002,localhost:7003')
        .split(',')
        .map(node => {
          const [host, port] = node.split(':');
          return { host, port: parseInt(port) };
        });
      
      redis = new Redis.Cluster(redisNodes, {
        redisOptions: {
          password: process.env.REDIS_PASSWORD,
          lazyConnect: true,
        },
        maxRedirections: 3,
      });
    } else {
      redis = new Redis(redisConfig);
    }
  }
};

// Database health check
async function checkDatabase(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; responseTime: number; message?: string; details?: any }> {
  const start = Date.now();
  
  try {
    if (!prisma) {
      throw new Error('Database client not initialized');
    }
    
    // Test basic connectivity
    await prisma.$queryRaw`SELECT 1`;
    
    // Check connection pool status
    const connectionInfo = await prisma.$queryRaw<Array<{
      active_connections: number;
      max_connections: number;
      database: string;
    }>>`
      SELECT 
        numbackends as active_connections,
        (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') as max_connections,
        datname as database
      FROM pg_stat_database 
      WHERE datname = current_database()
    `;
    
    const responseTime = Date.now() - start;
    
    if (connectionInfo.length > 0) {
      const info = connectionInfo[0];
      const connectionUsage = (info.active_connections / info.max_connections) * 100;
      
      return {
        status: connectionUsage > 80 ? 'degraded' : 'healthy',
        responseTime,
        message: `Connected to ${info.database}`,
        details: {
          activeConnections: info.active_connections,
          maxConnections: info.max_connections,
          connectionUsage: `${connectionUsage.toFixed(1)}%`,
        }
      };
    }
    
    return {
      status: 'healthy',
      responseTime,
      message: 'Database connected'
    };
    
  } catch (error) {
    return {
      status: 'unhealthy',
      responseTime: Date.now() - start,
      message: error instanceof Error ? error.message : 'Database connection failed',
      details: { error: String(error) }
    };
  }
}

// Redis health check
async function checkRedis(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; responseTime: number; message?: string; details?: any }> {
  const start = Date.now();
  
  try {
    if (!redis) {
      throw new Error('Redis client not initialized');
    }
    
    // Test connectivity with ping
    await redis.ping();
    
    // Get Redis info
    const info = await redis.info('server');
    const memory = await redis.info('memory');
    const clients = await redis.info('clients');
    
    const responseTime = Date.now() - start;
    
    // Parse Redis info
    const parseRedisInfo = (infoString: string) => {
      return infoString.split('\r\n').reduce((acc, line) => {
        if (line && !line.startsWith('#') && line.includes(':')) {
          const [key, value] = line.split(':');
          acc[key] = value;
        }
        return acc;
      }, {} as Record<string, string>);
    };
    
    const serverInfo = parseRedisInfo(info);
    const memoryInfo = parseRedisInfo(memory);
    const clientsInfo = parseRedisInfo(clients);
    
    const memoryUsage = parseInt(memoryInfo.used_memory || '0');
    const maxMemory = parseInt(memoryInfo.maxmemory || '0');
    const connectedClients = parseInt(clientsInfo.connected_clients || '0');
    
    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    
    // Check for degraded performance indicators
    if (maxMemory > 0 && (memoryUsage / maxMemory) > 0.9) {
      status = 'degraded';
    }
    if (connectedClients > 1000) {
      status = 'degraded';
    }
    
    return {
      status,
      responseTime,
      message: `Redis ${serverInfo.redis_version} connected`,
      details: {
        version: serverInfo.redis_version,
        uptime: parseInt(serverInfo.uptime_in_seconds || '0'),
        memoryUsed: memoryUsage,
        maxMemory: maxMemory,
        connectedClients,
        mode: process.env.REDIS_CLUSTER === 'true' ? 'cluster' : 'standalone'
      }
    };
    
  } catch (error) {
    return {
      status: 'unhealthy',
      responseTime: Date.now() - start,
      message: error instanceof Error ? error.message : 'Redis connection failed',
      details: { error: String(error) }
    };
  }
}

// RabbitMQ health check
async function checkRabbitMQ(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; responseTime: number; message?: string; details?: any }> {
  const start = Date.now();
  
  try {
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://admin:changeme@localhost:5672';
    const connection = await amqp.connect(rabbitmqUrl);
    const channel = await connection.createChannel();
    
    // Test queue operations
    const testQueue = 'health-check-test';
    await channel.assertQueue(testQueue, { durable: false, autoDelete: true });
    await channel.deleteQueue(testQueue);
    
    await channel.close();
    await connection.close();
    
    const responseTime = Date.now() - start;
    
    return {
      status: 'healthy',
      responseTime,
      message: 'RabbitMQ connected and operational'
    };
    
  } catch (error) {
    return {
      status: 'unhealthy',
      responseTime: Date.now() - start,
      message: error instanceof Error ? error.message : 'RabbitMQ connection failed',
      details: { error: String(error) }
    };
  }
}

// MinIO health check
async function checkMinIO(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; responseTime: number; message?: string; details?: any }> {
  const start = Date.now();
  
  try {
    // Use native MinIO client instead of S3Client for better compatibility
    const { minioClient, testMinIOConnection } = await import('../lib/minio');
    
    // Test connection
    const connectionTest = await testMinIOConnection();
    if (!connectionTest.connected) {
      throw new Error(connectionTest.error || 'MinIO connection failed');
    }
    
    // Test bucket access
    const bucketName = 'documents';
    const bucketExists = await minioClient.bucketExists(bucketName);
    
    if (!bucketExists) {
      // Create the bucket if it doesn't exist
      await minioClient.makeBucket(bucketName);
    }
    
    const responseTime = Date.now() - start;
    
    return {
      status: 'healthy',
      responseTime,
      message: `MinIO connected - bucket '${bucketName}' accessible`,
      details: {
        bucketExists,
        endpoint: process.env.MINIO_ENDPOINT || 'localhost',
        port: process.env.MINIO_PORT || '9002'
      }
    };
    
  } catch (error: any) {
    return {
      status: 'unhealthy',
      responseTime: Date.now() - start,
      message: error.message || 'MinIO connection failed',
      details: { error: String(error) }
    };
  }
}

// AI Services health check (via RabbitMQ queue inspection)
async function checkAIServices(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; responseTime: number; message?: string; details?: any }> {
  const start = Date.now();
  
  try {
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://admin:changeme@localhost:5672';
    const connection = await amqp.connect(rabbitmqUrl);
    const channel = await connection.createChannel();
    
    // Check key AI processing queues
    const queues = ['pdf.uploaded', 'images.ready', 'rooms.detected', 'objects.detected', 'processing.complete'];
    const queueStats: any = {};
    
    for (const queueName of queues) {
      try {
        // Assert queue exists and get message count
        const queueInfo = await channel.checkQueue(queueName);
        queueStats[queueName] = {
          messageCount: queueInfo.messageCount,
          consumerCount: queueInfo.consumerCount
        };
      } catch (error) {
        // Queue doesn't exist, which is ok for optional queues
        queueStats[queueName] = { messageCount: 0, consumerCount: 0 };
      }
    }
    
    await channel.close();
    await connection.close();
    
    const responseTime = Date.now() - start;
    
    // Check if we have consumers on key queues (indicates AI services are running)
    const totalConsumers = Object.values(queueStats).reduce((sum: number, queue: any) => sum + queue.consumerCount, 0);
    const totalMessages = Object.values(queueStats).reduce((sum: number, queue: any) => sum + queue.messageCount, 0);
    
    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    let message = 'AI Services operational';
    
    if (totalConsumers === 0) {
      status = 'unhealthy';
      message = 'No AI service consumers detected';
    } else if (totalMessages > 100) {
      status = 'degraded';
      message = 'AI Services operational but queue backlog detected';
    }
    
    return {
      status,
      responseTime,
      message,
      details: {
        totalConsumers,
        totalMessages,
        queues: queueStats
      }
    };
    
  } catch (error) {
    return {
      status: 'unhealthy',
      responseTime: Date.now() - start,
      message: error instanceof Error ? error.message : 'AI Services queue check failed',
      details: { error: String(error) }
    };
  }
}

// Get system metrics
function getSystemMetrics() {
  const memUsage = process.memoryUsage();
  const cpuUsage = process.cpuUsage();
  
  return {
    memory: {
      used: memUsage.heapUsed,
      total: memUsage.heapTotal,
      percentage: (memUsage.heapUsed / memUsage.heapTotal) * 100
    },
    cpu: {
      usage: (cpuUsage.user + cpuUsage.system) / 1000000 // Convert to seconds
    },
    connections: {
      active: 0, // Would need to implement actual connection counting
      total: 0
    }
  };
}

// Determine overall health status
function determineOverallStatus(checks: HealthStatus['checks']): 'healthy' | 'degraded' | 'unhealthy' {
  const statuses = Object.values(checks).map(check => check.status);
  
  if (statuses.some(status => status === 'unhealthy')) {
    return 'unhealthy';
  }
  
  if (statuses.some(status => status === 'degraded')) {
    return 'degraded';
  }
  
  return 'healthy';
}

// Main health check endpoint
router.get('/', async (req: Request, res: Response) => {
  const startTime = Date.now();
  
  try {
    // Initialize services
    initializeServices();
    
    // Run all health checks concurrently
    const [
      databaseCheck,
      redisCheck,
      rabbitmqCheck,
      minioCheck,
      aiServicesCheck
    ] = await Promise.allSettled([
      checkDatabase(),
      checkRedis(),
      checkRabbitMQ(),
      checkMinIO(),
      checkAIServices()
    ]);
    
    // Build health status response
    const healthStatus: HealthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.API_VERSION || '1.0.0',
      service: 'OLGulve API',
      environment: process.env.NODE_ENV || 'development',
      uptime: process.uptime(),
      checks: {
        database: databaseCheck.status === 'fulfilled' ? databaseCheck.value : {
          status: 'unhealthy',
          responseTime: 0,
          message: 'Health check failed',
          details: { error: databaseCheck.reason }
        },
        redis: redisCheck.status === 'fulfilled' ? redisCheck.value : {
          status: 'unhealthy',
          responseTime: 0,
          message: 'Health check failed',
          details: { error: redisCheck.reason }
        },
        rabbitmq: rabbitmqCheck.status === 'fulfilled' ? rabbitmqCheck.value : {
          status: 'unhealthy',
          responseTime: 0,
          message: 'Health check failed',
          details: { error: rabbitmqCheck.reason }
        },
        minio: minioCheck.status === 'fulfilled' ? minioCheck.value : {
          status: 'unhealthy',
          responseTime: 0,
          message: 'Health check failed',
          details: { error: minioCheck.reason }
        },
        aiServices: aiServicesCheck.status === 'fulfilled' ? aiServicesCheck.value : {
          status: 'unhealthy',
          responseTime: 0,
          message: 'Health check failed',
          details: { error: aiServicesCheck.reason }
        }
      },
      metrics: getSystemMetrics()
    };
    
    // Determine overall status
    healthStatus.status = determineOverallStatus(healthStatus.checks);
    
    // Set appropriate HTTP status code
    const httpStatus = healthStatus.status === 'healthy' ? 200 : 
                     healthStatus.status === 'degraded' ? 200 : 503;
    
    // Add total response time
    const totalResponseTime = Date.now() - startTime;
    (healthStatus as any).totalResponseTime = totalResponseTime;
    
    res.status(httpStatus).json(healthStatus);
    
  } catch (error) {
    console.error('Health check error:', error);
    
    const errorResponse: HealthStatus = {
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      version: process.env.API_VERSION || '1.0.0',
      service: 'OLGulve API',
      environment: process.env.NODE_ENV || 'development',
      uptime: process.uptime(),
      checks: {},
      metrics: getSystemMetrics()
    };
    
    res.status(503).json(errorResponse);
  }
});

// Liveness probe - simple endpoint for Kubernetes/Docker health checks
router.get('/live', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    service: 'OLGulve API'
  });
});

// Readiness probe - check if service is ready to serve traffic
router.get('/ready', async (req: Request, res: Response) => {
  try {
    initializeServices();
    
    // Quick check of critical dependencies
    const [databaseReady, redisReady] = await Promise.allSettled([
      prisma?.$queryRaw<any>`SELECT 1`,
      redis?.ping()
    ]);
    
    const isReady = databaseReady.status === 'fulfilled' && redisReady.status === 'fulfilled';
    
    if (isReady) {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        service: 'OLGulve API'
      });
    } else {
      res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString(),
        service: 'OLGulve API',
        details: {
          database: databaseReady.status,
          redis: redisReady.status
        }
      });
    }
    
  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      timestamp: new Date().toISOString(),
      service: 'OLGulve API',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Encryption health check endpoint
router.get('/encryption', (req: Request, res: Response) => {
  try {
    const { encryptionService } = require('../services/encryption');
    
    // Test encryption/decryption cycle
    const testData = 'test-data-' + Date.now();
    const encrypted = encryptionService.encrypt(testData, 'test');
    const decrypted = encryptionService.decrypt(encrypted, 'test');
    
    const isWorking = decrypted === testData;
    
    res.json({
      status: isWorking ? 'healthy' : 'unhealthy',
      encryption: {
        algorithm: 'aes-256-gcm',
        testPassed: isWorking,
        masterKeyPresent: !!process.env.ENCRYPTION_MASTER_KEY,
        fieldsSupported: ['ssn', 'creditCard', 'bankAccount', 'taxId', 'email', 'phone']
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    });
  }
});

// Metrics endpoint for Prometheus
router.get('/metrics', async (req: Request, res: Response) => {
  try {
    const metrics = getSystemMetrics();
    
    // Prometheus format
    const prometheusMetrics = `
# HELP nodejs_heap_memory_used_bytes Node.js heap memory used
# TYPE nodejs_heap_memory_used_bytes gauge
nodejs_heap_memory_used_bytes ${metrics.memory.used}

# HELP nodejs_heap_memory_total_bytes Node.js heap memory total
# TYPE nodejs_heap_memory_total_bytes gauge
nodejs_heap_memory_total_bytes ${metrics.memory.total}

# HELP nodejs_heap_memory_usage_percent Node.js heap memory usage percentage
# TYPE nodejs_heap_memory_usage_percent gauge
nodejs_heap_memory_usage_percent ${metrics.memory.percentage}

# HELP nodejs_process_uptime_seconds Node.js process uptime
# TYPE nodejs_process_uptime_seconds counter
nodejs_process_uptime_seconds ${process.uptime()}
    `.trim();
    
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(prometheusMetrics);
    
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate metrics' });
  }
});

export default router;