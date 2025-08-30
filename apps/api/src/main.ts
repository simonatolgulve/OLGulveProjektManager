import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import * as promClient from 'prom-client';
import authRouter from './routes/auth';
import leadsRouter from './routes/leads';
import salesCasesRouter from './routes/sales-cases';
import { createUploadsRouter } from './routes/uploads';
import documentsRouter from './routes/documents';
import documentViewerRouter from './routes/document-viewer';
import floorPlansRouter from './routes/floor-plans';
import projectsRouter from './routes/projects';
import roomsRouter from './routes/rooms';
import aiResultsRouter from './routes/ai-results';
import pricebookRouter from './routes/pricebook';
import estimatesRouter from './routes/estimates';
import roomSpecificationsRouter from './routes/room-specifications';
import quotesRouter from './routes/quotes';
import changeOrdersRouter from './routes/change-orders';
import dashboardRouter from './routes/dashboard';
import reviewItemsRouter from './routes/review-items';
import jobsRouter from './routes/jobs';
import cronRouter from './routes/cron';
import { createQARouter } from './routes/qa';
import timeImportsRouter from './routes/time-imports';
import timeEntriesRouter from './routes/time-entries';
import financialOverviewRouter from './routes/financial-overview';
import diagnosticsRouter from './routes/diagnostics';
import cacheRouter from './routes/cache';
import { initializeMinIO } from './lib/minio';
import { initializeRabbitMQ, initializeRabbitMQGracefully } from './lib/rabbitmq';
import { initializeRedis, initializeRedisGracefully, closeRedisConnections } from './lib/redis';
import { redisPool } from './lib/redis-cluster';
import { errorHandler } from './middleware/error-handler';
import { errorRequestLogger } from './middleware/request-logger';
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './config/swagger';
import { webSocketService } from './services/websocket';
import { jobProcessorRegistry } from './services/job-processors';
import { jobManager } from './services/job-manager';
import { cronScheduler } from './services/cron-scheduler';
import { diagnosticsService } from './services/diagnostics';
import { sandboxRunner } from './services/sandbox-runner';
import { getCacheMonitorService } from './services/cache-monitor';
import { getCacheWarmerService } from './services/cache-warmer';
import { prisma } from './lib/prisma';
import usersRouter from './routes/users';
import governanceRouter from './routes/governance';
import floorCodesRouter from './routes/floor-codes';
import estimationTemplatesRouter from './routes/estimation-templates';
import estimationRealtimeRouter from './routes/estimation-realtime';
import leadNurturingRouter from './routes/lead-nurturing';
import cdnDemoRouter from './routes/cdn-demo';
import financialReportingRouter from './routes/financial-reporting';
import financialAnalyticsRouter from './routes/financial-analytics';
import accountingIntegrationRouter from './routes/accounting-integration';
import monitoringRouter from './routes/monitoring';
import { estimationWebSocketService } from './services/estimation-websocket';
import nurturingCampaignsRouter from './routes/nurturing-campaigns';
import notificationsRouter from './routes/notifications';
import funnelAnalyticsRouter from './routes/funnel-analytics';
import { campaignSchedulerService } from './services/campaign-scheduler';
import { estimationCacheListener } from './services/estimation-cache-listener';
import { estimationRealtimeService } from './services/estimation-realtime';
import cacheMonitoringRouter from './routes/cache-monitoring';
import cachePerformanceRouter from './routes/cache-performance';
import complianceRouter from './routes/compliance';

// Import comprehensive logging and monitoring middleware
import { 
  correlationIdMiddleware, 
  requestLoggerMiddleware, 
  userContextMiddleware,
  performanceMiddleware 
} from './middleware/request-logger';
import { contextualLogger } from './services/logger';
import monitoringService from './services/monitoring';

// Import advanced performance profiling middleware
import { 
  performanceProfilingMiddleware,
  performanceCollector 
} from './middleware/performance-profiling';

const app = express();

// Initialize Prometheus metrics
const register = new promClient.Registry();
promClient.collectDefaultMetrics({ register });

// Custom metrics
const httpRequestDuration = new promClient.Histogram({
  name: 'http_request_duration_ms',
  help: 'Duration of HTTP requests in ms',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 5, 15, 50, 100, 500]
});

const httpRequestsTotal = new promClient.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code']
});

register.registerMetric(httpRequestDuration);
register.registerMetric(httpRequestsTotal);

// Initialize monitoring service Sentry handlers first
app.use(monitoringService.getSentryRequestHandler());

// CORS configuration with security headers
const corsOptions = {
  origin: function(origin, callback) {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);
    
    const allowedOrigins = process.env.NODE_ENV === 'production' 
      ? [process.env.FRONTEND_URL || 'http://localhost:3000']
      : ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:3001'];
    
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  optionsSuccessStatus: 200,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Correlation-ID'],
  exposedHeaders: ['X-Total-Count', 'X-Page', 'X-Page-Size', 'X-Correlation-ID'],
};

// Apply CORS to all routes
app.use(cors(corsOptions));

// Add correlation ID and request context early
app.use(correlationIdMiddleware);

// Prometheus metrics middleware
app.use((req, res, next) => {
  const start = Date.now();
  const end = httpRequestDuration.startTimer({
    method: req.method,
    route: req.route?.path || req.path
  });

  res.on('finish', () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode.toString();
    const route = req.route?.path || req.path;
    
    httpRequestsTotal.inc({
      method: req.method,
      route: route,
      status_code: statusCode
    });
    
    end({ status_code: statusCode });
  });

  next();
});

// Request logging with performance monitoring
app.use(requestLoggerMiddleware);
app.use(performanceMiddleware);

// Advanced performance profiling (enabled in development and when needed)
if (process.env.ENABLE_PERFORMANCE_PROFILING === 'true' || process.env.NODE_ENV === 'development') {
  app.use(performanceProfilingMiddleware({
    enabled: true,
    sampleRate: 0.1, // Sample 10% of requests
    slowRequestThreshold: 1000, // Log requests taking > 1s
    captureHeapSnapshot: false // Don't capture heap snapshots by default
  }));
}

// Import security headers middleware
import { securityHeadersMiddleware, SecurityHeaders } from './middleware/security-headers';
import { comprehensiveAuditMiddleware } from './middleware/audit-logger';

// Import rate limiting middleware
import { 
  rateLimiter,
  defaultRateLimit,
  authRateLimit,
  apiRateLimit,
  uploadRateLimit,
  exportRateLimit,
  aiProcessingRateLimit,
  sensitiveRateLimit,
  publicRateLimit,
  RateLimitStrategy
} from './middleware/rate-limiter';

// Import API key management service
import { apiKeyService, requireApiKey } from './services/apiKey.service';

// Import enhanced validation middleware
import { validateContentType } from './middleware/validation';

// Import encryption middleware for PII protection
import { encryptionMiddleware } from './services/encryption';

// HTTPS enforcement in production
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    // Enforce HTTPS
    if (req.header('x-forwarded-proto') !== 'https') {
      return res.redirect(`https://${req.header('host')}${req.url}`);
    }
    
    // Set secure cookie options in response headers
    res.setHeader('Set-Cookie', 'Secure; HttpOnly; SameSite=Strict');
    
    next();
  });
}

// Apply comprehensive security headers
app.use(securityHeadersMiddleware());

// Apply default rate limiting to all routes
app.use(defaultRateLimit);

// CSP violation reporting endpoint
app.post('/api/security/csp-report', express.json({ type: 'application/csp-report' }), 
  SecurityHeaders.cspReportHandler());

// Comprehensive audit logging for all requests
app.use(comprehensiveAuditMiddleware);

// Content-Type validation for JSON endpoints
app.use('/api/*', validateContentType(['application/json', 'multipart/form-data']));

// Body parser middleware with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Apply encryption middleware to sensitive routes
// This must be after body parser to access req.body
app.use('/api/users', encryptionMiddleware);
app.use('/api/financial-overview', encryptionMiddleware);
app.use('/api/financial-reporting', encryptionMiddleware);
app.use('/api/financial-analytics', encryptionMiddleware);
app.use('/api/projects', encryptionMiddleware);
app.use('/api/leads', encryptionMiddleware);
app.use('/api/sales-cases', encryptionMiddleware);
app.use('/api/customer-portal', encryptionMiddleware);
app.use('/api/compliance', encryptionMiddleware);
console.log('🔒 Encryption middleware applied to sensitive routes');

// Import comprehensive health check routes
import healthRoutes from './routes/health';
import customerPortalRouter from './routes/customer-portal';

// Health endpoints - comprehensive monitoring
app.use('/health', healthRoutes);
app.use('/api/health', healthRoutes);

// Prometheus metrics endpoint
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    res.status(500).end(error);
  }
});

// CDN demo endpoints (separate from main API - no auth required)
app.use('/cdn-demo', cdnDemoRouter);

// Public cache performance monitoring (no auth required)
app.get('/cache-status', async (req, res) => {
  try {
    const { getCacheManager } = require('./lib/cache');
    const { getCacheStats, getCacheHitRate } = require('./middleware/cache-middleware-enhanced');
    
    const cache = getCacheManager();
    const basicStats = cache.getStats();
    const overallHitRate = getCacheHitRate();
    const middlewareStats = getCacheStats() as Map<string, any>;
    
    const routePerformance = Array.from(middlewareStats.entries()).slice(0, 10).map(([route, stats]) => ({
      route,
      hits: stats.hits || 0,
      misses: stats.misses || 0,
      hitRate: stats.hits + stats.misses > 0 
        ? ((stats.hits || 0) / (stats.hits + stats.misses) * 100).toFixed(1) + '%' 
        : '0%',
    }));
    
    res.json({
      timestamp: new Date().toISOString(),
      performance: {
        overallHitRate: overallHitRate.toFixed(1) + '%',
        totalHits: basicStats.hits,
        totalMisses: basicStats.misses,
        totalErrors: basicStats.errors,
      },
      topRoutes: routePerformance,
    });
  } catch (error) {
    res.status(500).json({ error: 'Cache status unavailable' });
  }
});


// Simple health endpoints for backward compatibility
app.get('/bff/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'BFF Layer'
  });
});

// Test error endpoint for testing error handling
app.get('/api/test-error', (req, res) => {
  res.status(500).json({
    error: 'Internal Server Error',
    message: 'Test error endpoint',
    status: 500
  });
});

// Test JSON endpoint for Core API
app.post('/api/test-json', (req, res) => {
  res.json({
    received: req.body,
    service: 'Core API'
  });
});

// Customer portal login endpoint (bypass ALL middleware by using root path)
app.post('/customer-login', async (req, res) => {
  try {
    console.log('[MAIN] Customer portal login called');
    const bcrypt = require('bcryptjs');
    const jwt = require('jsonwebtoken');
    const { prisma } = require('./lib/prisma');
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    
    const customer = await prisma.customer.findUnique({
      where: { email },
      include: {
        projects: {
          where: { isActive: true },
          include: {
            project: {
              select: {
                id: true,
                name: true,
                status: true,
                startDate: true,
                endDate: true
              }
            }
          }
        }
      }
    });
    
    if (!customer || !customer.isPortalEnabled) {
      return res.status(401).json({ error: 'Invalid credentials or portal access disabled' });
    }
    
    if (!customer.passwordHash) {
      return res.status(401).json({ error: 'Password not set. Please contact support.' });
    }
    
    const isPasswordValid = await bcrypt.compare(password, customer.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Generate JWT token for customer
    const token = jwt.sign(
      { customerId: customer.id, email: customer.email },
      process.env.CUSTOMER_JWT_SECRET || process.env.NEXTAUTH_SECRET,
      { expiresIn: '7d' }
    );
    
    const { passwordHash: _, ...customerResponse } = customer;
    
    console.log('[MAIN] Customer login successful:', customer.email);
    res.json({
      message: 'Login successful',
      token,
      customer: customerResponse
    });
    
    await prisma.$disconnect();
  } catch (error) {
    console.error('[MAIN] Customer login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// BFF proxy endpoint
app.get('/bff/proxy/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Core API'
  });
});

// Add user context middleware after authentication (will be applied by auth routes)
app.use(userContextMiddleware);

// Debug middleware to trace requests (only in development)
if (process.env.NODE_ENV === 'development') {
  app.use('/api/*', (req, res, next) => {
    contextualLogger.withContext(req.context).debug('API request received', {
      method: req.method,
      url: req.originalUrl || req.url,
      hasAuth: !!req.headers.authorization,
    });
    next();
  });
}

// Monitoring routes (no authentication required)
app.use('/api/monitoring', monitoringRouter);

// API routes
// Apply specific rate limits to sensitive endpoints
app.use('/api/auth/login', authRateLimit);
app.use('/api/auth/register', authRateLimit);
app.use('/api/auth/reset-password', authRateLimit);
app.use('/api/uploads', uploadRateLimit);
app.use('/api/exports', exportRateLimit);
app.use('/api/ai-*', aiProcessingRateLimit);
app.use('/api/financial-*', sensitiveRateLimit);
app.use('/api/compliance', sensitiveRateLimit);

// API Key management endpoints
app.post('/api/keys/generate', requireApiKey, async (req, res) => {
  try {
    const { tenantId, userId, config } = req.body;
    const result = await apiKeyService.generateApiKey(tenantId, userId, config);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate API key' });
  }
});

app.post('/api/keys/rotate/:keyId', requireApiKey, async (req, res) => {
  try {
    const { keyId } = req.params;
    const userId = (req as any).apiKey.userId;
    const result = await apiKeyService.rotateApiKey(keyId, userId);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to rotate API key' });
  }
});

app.delete('/api/keys/:keyId', requireApiKey, async (req, res) => {
  try {
    const { keyId } = req.params;
    const { reason } = req.body;
    const userId = (req as any).apiKey.userId;
    await apiKeyService.revokeApiKey(keyId, userId, reason);
    res.json({ message: 'API key revoked successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to revoke API key' });
  }
});

app.get('/api/keys', requireApiKey, async (req, res) => {
  try {
    const { userId, tenantId } = (req as any).apiKey;
    const keys = await apiKeyService.listApiKeys(userId, tenantId);
    res.json(keys);
  } catch (error) {
    res.status(500).json({ error: 'Failed to list API keys' });
  }
});

app.get('/api/keys/:keyId/usage', requireApiKey, async (req, res) => {
  try {
    const { keyId } = req.params;
    const stats = await apiKeyService.getUsageStats(keyId);
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get usage statistics' });
  }
});

// Customer portal routes (must be before authRouter to avoid conflicts)
app.use('/api/customer-portal', customerPortalRouter);
// CDN demo routes (public access for testing)
app.use('/api/cdn-demo', cdnDemoRouter);
app.use('/api', authRouter);
app.use('/api', leadsRouter);
app.use('/api', salesCasesRouter);
app.use('/api/uploads', createUploadsRouter());
app.use('/api', documentsRouter);
app.use('/api', documentViewerRouter);
app.use('/api', floorPlansRouter);
app.use('/api', projectsRouter);
app.use('/api', roomsRouter);
app.use('/api', aiResultsRouter);
app.use('/api', pricebookRouter);
app.use('/api', estimatesRouter);
app.use('/api', roomSpecificationsRouter);
app.use('/api', quotesRouter);
app.use('/api/change-orders', changeOrdersRouter);
app.use('/api', dashboardRouter);
app.use('/api', reviewItemsRouter);
app.use('/api', jobsRouter);
app.use('/api', cronRouter);
app.use('/api/qa', createQARouter());
app.use('/api/time-imports', timeImportsRouter);
app.use('/api/time-entries', timeEntriesRouter);
app.use('/api/financial-overview', financialOverviewRouter);
app.use('/api/users', usersRouter);
app.use('/api/governance', governanceRouter);
app.use('/api/floor-codes', floorCodesRouter);
app.use('/api', estimationTemplatesRouter);
app.use('/api', estimationRealtimeRouter);
app.use('/api/lead-nurturing', leadNurturingRouter);
app.use('/api/financial-reporting', financialReportingRouter);
app.use('/api/financial-analytics', financialAnalyticsRouter);
app.use('/api/accounting', accountingIntegrationRouter);
app.use('/api/diagnostics', diagnosticsRouter);
app.use('/api/cache', cacheRouter);

// AI Floor Estimation Integration
import aiFloorEstimationRouter from './routes/ai-floor-estimation';
app.use('/api', aiFloorEstimationRouter);

// Data Annotation System
import annotationsRouter from './routes/annotations';
app.use('/api/annotations', annotationsRouter);

// CRM Lead Scoring and Attribution
import leadScoringRouter from './routes/lead-scoring';
import leadAttributionRouter from './routes/lead-attribution';
import leadAnalyticsRouter from './routes/lead-analytics';
import leadEngagementsRouter from './routes/lead-engagements';
app.use('/api/lead-scoring', leadScoringRouter);
app.use('/api/lead-attribution', leadAttributionRouter);
app.use('/api/lead-analytics', leadAnalyticsRouter);
app.use('/api/lead-engagements', leadEngagementsRouter);

// Customer Communication Workflow System
import customerCommunicationsRouter from './routes/customer-communications';
// customerPortalRouter is already imported above
app.use('/api/customer-communications', customerCommunicationsRouter);
// customerPortalRouter is already registered above

// Automated Nurturing and Funnel Analytics
app.use('/api', nurturingCampaignsRouter);
app.use('/api', notificationsRouter);
app.use('/api', funnelAnalyticsRouter);

// Cache Monitoring (Admin only)
app.use('/api/admin/cache', cacheMonitoringRouter);
app.use('/api/cache-performance', cachePerformanceRouter);

// GDPR Compliance and Audit Logging
app.use('/api/compliance', complianceRouter);

// Swagger UI documentation endpoint
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  explorer: true,
  customSiteTitle: 'OLGulve API Documentation',
  customfavIcon: '/favicon.ico'
}));

// 404 handler with logging (excluding Socket.IO paths)
app.use((req, res) => {
  // Skip 404 handling for Socket.IO paths - they are handled by Socket.IO server
  if (req.path.startsWith('/ws/socket.io')) {
    return; // Let Socket.IO handle this
  }
  
  contextualLogger.withContext(req.context).warn('Route not found', {
    method: req.method,
    url: req.originalUrl || req.url,
    userAgent: req.get('User-Agent'),
  });
  
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found',
    status: 404,
    correlationId: req.correlationId,
  });
});

// Sentry error handler (must be before other error handlers)
app.use(monitoringService.getSentryErrorHandler());

// Error request logger
app.use(errorRequestLogger);

// Enhanced global error handler
app.use(errorHandler);

const port = process.env.PORT || 3001;

// Initialize services and start server
async function startServer() {
  try {
    // Create HTTP server for both Express and WebSocket
    const server = createServer(app);
    
    // Initialize WebSocket service BEFORE other middleware
    console.log('🔄 Initializing WebSocket service...');
    try {
      webSocketService.initialize(server);
      console.log('✅ WebSocket service initialized successfully');
    } catch (error) {
      console.error('❌ WebSocket service initialization failed:', error);
    }
    
    // Initialize Estimation Realtime service (includes WebSocket handling)
    console.log('🔄 Starting estimation realtime service...');
    // The service starts automatically in its constructor
    if (estimationRealtimeService.isActive()) {
      console.log('✅ Estimation realtime service started successfully');
    } else {
      console.log('⚠️ Estimation realtime service failed to start');
    }
    
    // Initialize estimation cache listener
    console.log('🔄 Starting estimation cache listener...');
    // The listener starts automatically in its constructor
    if (estimationCacheListener.isActive()) {
      console.log('✅ Estimation cache listener started successfully');
    } else {
      console.log('⚠️ Estimation cache listener failed to start');
    }
    
    // Initialize infrastructure services in development mode (graceful degradation)
    const isDevelopment = process.env.NODE_ENV === 'development';
    let redisInitialized = false;
    let redisClusterInitialized = false;
    let rabbitmqInitialized = false;
    
    if (isDevelopment) {
      // Graceful initialization for development
      console.log('🔧 Development mode: Using graceful service initialization...');
      
      // Initialize Redis cluster for high-performance caching
      console.log('🔄 Initializing Redis cluster for caching...');
      redisClusterInitialized = await redisPool.initialize();
      if (redisClusterInitialized) {
        console.log('✅ Redis cluster initialized successfully');
        
        // Start cache monitoring
        const cacheMonitor = getCacheMonitorService();
        cacheMonitor.startMonitoring(60000); // Monitor every minute
        console.log('📊 Cache monitoring started');
        
        // Initialize cache warmer
        const cacheWarmer = getCacheWarmerService();
        cacheWarmer.start();
        console.log('🔥 Cache warmer started');
      } else {
        console.log('⚠️ Redis cluster unavailable - using fallback mode');
      }
      
      redisInitialized = await initializeRedisGracefully();
      if (redisInitialized) {
        console.log('✅ Redis initialized successfully');
      } else {
        console.log('⚠️ Redis unavailable - job queues disabled');
      }
      
      rabbitmqInitialized = await initializeRabbitMQGracefully();
      if (rabbitmqInitialized) {
        console.log('✅ RabbitMQ initialized successfully');
        
        // Initialize WebSocket RabbitMQ consumers after RabbitMQ is ready
        console.log('🔌 Setting up WebSocket RabbitMQ consumers...');
        const wsConsumersInitialized = await webSocketService.setupRabbitMQConsumersGracefully();
        if (wsConsumersInitialized) {
          console.log('✅ WebSocket RabbitMQ consumers initialized');
        } else {
          console.log('⚠️ WebSocket RabbitMQ consumers failed to initialize (non-fatal)');
        }
      } else {
        console.log('⚠️ RabbitMQ unavailable - messaging disabled');
      }
    } else {
      // Production mode: Fail fast if critical services are unavailable
      console.log('🚀 Production mode: Strict service initialization...');
      
      // Initialize Redis cluster for caching
      console.log('🔄 Initializing Redis cluster for caching...');
      redisClusterInitialized = await redisPool.initialize();
      if (!redisClusterInitialized) {
        throw new Error('Redis cluster initialization failed - required for production');
      }
      console.log('✅ Redis cluster initialized');
      
      // Start cache monitoring
      try {
        const cacheMonitor = getCacheMonitorService();
        cacheMonitor.startMonitoring(60000); // Monitor every minute
        console.log('📊 Cache monitoring started');
      } catch (error) {
        console.warn('⚠️ Cache monitoring failed to start:', error?.message || error);
      }
      
      // Initialize cache warmer with error handling
      try {
        const cacheWarmer = getCacheWarmerService();
        cacheWarmer.start();
        console.log('🔥 Cache warmer started');
      } catch (error) {
        console.warn('⚠️ Cache warmer failed to start:', error?.message || error);
        console.log('   Continuing without cache warming...');
      }
      
      await initializeRedis();
      await initializeRabbitMQ();
      redisInitialized = true;
      rabbitmqInitialized = true;
      console.log('✅ All critical services initialized');
      
      // Initialize WebSocket RabbitMQ consumers in production
      console.log('🔌 Setting up WebSocket RabbitMQ consumers...');
      await webSocketService.setupRabbitMQConsumers();
      console.log('✅ WebSocket RabbitMQ consumers initialized');
    }
    
    // Initialize job processing system only if Redis is available
    if (redisInitialized) {
      console.log('📋 Initializing job processing system...');
      // Initialize gracefully if possible
      try {
        const { queueManager } = await import('./lib/queue');
        if (isDevelopment && queueManager.initializeGracefully) {
          const queueInitialized = await queueManager.initializeGracefully();
          if (queueInitialized) {
            console.log('✅ Queue system initialized');
            
            // Show available queues
            const availableQueues = Array.from(queueManager.getAllQueues().keys());
            console.log(`📋 Available queues: ${availableQueues.join(', ')}`);
            
            // Initialize job processors
            console.log('📋 Initializing job processors...');
            const registry = jobProcessorRegistry; // This triggers singleton creation and registerProcessors()
            console.log('✅ Job processors initialized');

            // Initialize job manager
            console.log('📋 Initializing job manager...');
            const manager = jobManager; // This triggers singleton creation and scheduled job setup
            console.log('✅ Job manager initialized');
          } else {
            console.log('⚠️ Queue system partially initialized or failed');
          }
        } else {
          console.log('📋 Initializing job processors (fallback)...');
          const registry = jobProcessorRegistry; // This triggers singleton creation and registerProcessors()
          console.log('✅ Job processors initialized (fallback)');

          console.log('📋 Initializing job manager (fallback)...');
          const manager = jobManager; // This triggers singleton creation and scheduled job setup
          console.log('✅ Job manager initialized (fallback)');
        }
      } catch (error) {
        console.error('⚠️ Job processing initialization failed (non-fatal in dev):', error);
      }
    } else {
      console.log('⚠️ Job processing skipped - Redis unavailable');
    }
    
    // Initialize cron scheduler
    console.log('⏰ Initializing cron scheduler...');
    try {
      cronScheduler; // Initialize cron jobs
      console.log('✅ Cron scheduler initialized');
    } catch (error) {
      console.error('⚠️ Cron scheduler initialization failed (non-fatal):', error);
    }
    
    // Initialize MinIO storage (non-blocking)
    initializeMinIO().catch(error => {
      console.error('⚠️ MinIO initialization failed (non-fatal):', error);
      console.log('📦 Server will continue without MinIO storage');
    });
    
    // Start server
    server.listen(port, () => {
      contextualLogger.info('Server started successfully', {
        port,
        environment: process.env.NODE_ENV || 'development',
        version: process.env.API_VERSION || '1.0.0',
        nodeVersion: process.version,
      });
      
      console.log(`🚀 Server running on port ${port}`);
      console.log('🌐 WebSocket server available at ws://localhost:' + port + '/ws');
      console.log('📊 Estimation WebSocket server available at ws://localhost:' + port + '/ws/estimation');
      
      // Service status summary
      console.log('\n📊 Service Status Summary:');
      console.log(`   Redis: ${redisInitialized ? '✅ Connected' : '❌ Unavailable'}`);
      console.log(`   Redis Cluster: ${redisClusterInitialized ? '✅ Connected' : '❌ Unavailable'}`);
      console.log(`   RabbitMQ: ${rabbitmqInitialized ? '✅ Connected' : '❌ Unavailable'}`);
      console.log(`   Job Processing: ${redisInitialized ? '✅ Active' : '❌ Disabled'}`);
      console.log(`   Cache Monitoring: ${redisClusterInitialized ? '✅ Active' : '❌ Disabled'}`);
      
      // Available endpoints
      console.log('\n🔗 Available Endpoints:');
      console.log('   📋 Job queue dashboard: /api/jobs/dashboard');
      console.log('   ⏰ Cron jobs status: /api/cron/jobs');
      console.log('   🔍 Health check: /health');
      console.log('   📊 Diagnostics system: /api/diagnostics');
      console.log('   🚀 Cache statistics: /api/cache/stats');
      console.log('   📈 Cache metrics: /api/cache/metrics');
      console.log('   📑 Cache report: /api/cache/report');
      console.log('   📡 Live log streaming: ws://localhost:' + port + '/ws (diagnostic topics)');
      console.log('   📊 Real-time estimation updates: ws://localhost:' + port + '/ws/estimation');
      console.log('   🧮 Estimation API: /api/estimation/*');
      console.log('   🔄 Job replay & scenarios: /api/diagnostics/replay, /api/diagnostics/scenarios');
      console.log('   📸 Configuration snapshots: /api/diagnostics/snapshots');
      
      if (!redisInitialized || !rabbitmqInitialized) {
        console.log('\n⚠️  Development Mode Notice:');
        console.log('   Some features may be limited due to unavailable services.');
        console.log('   Start infrastructure services with: docker-compose up -d');
      }
      
      console.log('\n🎉 API server ready to accept requests!\n');
      
      // Log service initialization completion
      contextualLogger.info('All services initialized successfully', {
        redisInitialized,
        redisClusterInitialized,
        rabbitmqInitialized,
        environment: process.env.NODE_ENV || 'development',
      });
    });
    
    // Graceful shutdown
    const shutdown = async () => {
      console.log('\nShutting down server...');
      
      try {
        // Shutdown job system
        console.log('🛑 Shutting down job system...');
        await jobManager.shutdown();
        
        // Shutdown cron scheduler
        console.log('🛑 Shutting down cron scheduler...');
        cronScheduler.shutdown();
        
        // Shutdown diagnostics service
        console.log('🛑 Shutting down diagnostics service...');
        await diagnosticsService.shutdown();
        
        // Shutdown sandbox runner
        console.log('🛑 Shutting down sandbox runner...');
        await sandboxRunner.shutdown();
        
        // Stop cache monitoring
        console.log('🛑 Stopping cache monitoring...');
        try {
          const cacheMonitor = getCacheMonitorService();
          cacheMonitor.stopMonitoring();
        } catch (error) {
          console.warn('⚠️ Failed to stop cache monitoring:', error?.message || error);
        }
        
        // Close Redis cluster connections
        console.log('🛑 Closing Redis cluster connections...');
        await redisPool.disconnect();
        
        // Close Redis connections
        console.log('🛑 Closing Redis connections...');
        await closeRedisConnections();
        
        // Shutdown estimation services
        console.log('🛋 Shutting down estimation cache listener...');
        await estimationCacheListener.shutdown();
        
        console.log('🛋 Shutting down estimation realtime service...');
        await estimationRealtimeService.shutdown();
        
        // Close WebSocket services
        webSocketService.close();
        
        // Close server
        server.close(() => {
          console.log('✅ Server closed gracefully');
          process.exit(0);
        });
        
        // Force exit after 30 seconds
        setTimeout(() => {
          console.log('⚠️ Forced shutdown after timeout');
          process.exit(1);
        }, 30000);
        
      } catch (error) {
        console.error('❌ Error during shutdown:', error);
        process.exit(1);
      }
    };
    
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
    
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Only start server if not in test mode
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export { app };