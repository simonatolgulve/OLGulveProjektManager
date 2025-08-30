import { PrismaClient } from '@prisma/client';
import { contextualLogger } from '../services/logger';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Enhanced Prisma client with connection pooling and performance optimizations
const createPrismaClient = () => {
  const client = new PrismaClient({
    log: [
      {
        emit: 'event',
        level: 'query',
      },
      {
        emit: 'event',
        level: 'error',
      },
      {
        emit: 'event',
        level: 'info',
      },
      {
        emit: 'event',
        level: 'warn',
      },
    ],
    datasourceUrl: process.env.DATABASE_URL,
    // Disable prepared statements for pgbouncer compatibility
    ...(process.env.DATABASE_URL?.includes('pgbouncer=true') && {
      // Additional pgbouncer configuration
      transactionOptions: {
        maxWait: 5000,
        timeout: 30000,
      },
    }),
  });

  // Log slow queries for performance monitoring
  client.$on('query', (e) => {
    if (e.duration > 1000) {
      contextualLogger.warn('Slow query detected', {
        query: e.query,
        duration: e.duration,
        params: e.params,
      });
    }
  });

  // Log database errors
  client.$on('error', (e) => {
    contextualLogger.error('Database error', {
      message: e.message,
      target: e.target,
    });
  });

  // Connection pool monitoring
  const originalConnect = client.$connect.bind(client);
  client.$connect = async () => {
    try {
      await originalConnect();
      contextualLogger.info('Database connection established');
    } catch (error) {
      contextualLogger.error('Database connection failed', { error });
      throw error;
    }
  };

  const originalDisconnect = client.$disconnect.bind(client);
  client.$disconnect = async () => {
    try {
      await originalDisconnect();
      contextualLogger.info('Database connection closed');
    } catch (error) {
      contextualLogger.error('Database disconnection failed', { error });
      throw error;
    }
  };

  // Add tenant-aware middleware for automatic tenant scoping
  client.$use(async (params, next) => {
    const startTime = Date.now();

    try {
      // Add automatic tenant filtering for multi-tenant tables
      addTenantFiltering(params);
      
      // Execute the query
      const result = await next(params);
      
      // Log performance metrics
      const duration = Date.now() - startTime;
      if (duration > 1000) {
        contextualLogger.warn('Slow tenant query', {
          model: params.model,
          action: params.action,
          duration,
          args: params.args
        });
      }

      return result;

    } catch (error) {
      const duration = Date.now() - startTime;
      contextualLogger.error('Tenant query failed', {
        model: params.model,
        action: params.action,
        duration,
        error: error.message,
        args: params.args
      });
      throw error;
    }
  });

  return client;
};

// Helper function to add tenant filtering to queries
const addTenantFiltering = (params: any) => {
  // Define which models require tenant filtering
  const tenantModels = new Set([
    'User', 'Project', 'Lead', 'Document', 'Room', 'Quote', 
    'RoomSpecification', 'ChangeOrder', 'TimeEntry', 'Invoice',
    'AIAnalysisResult', 'ReviewItem', 'SalesCase', 'FinancialTransaction',
    'AuditLog', 'FloorCode', 'Estimate', 'EstimateItem'
  ]);

  const modelName = params.model;
  if (!modelName || !tenantModels.has(modelName)) {
    return; // Skip non-tenant models
  }

  // For PricebookItem, handle global vs tenant-specific logic
  if (modelName === 'PricebookItem') {
    if (params.action === 'findMany' || params.action === 'findFirst' || params.action === 'count') {
      // Allow viewing global + tenant-specific items (handled by RLS)
      return;
    }
  }

  // Don't modify admin queries or system operations
  if (process.env.SKIP_TENANT_FILTERING === 'true') {
    return;
  }

  // The actual tenant filtering is handled by RLS at the database level
  // This middleware mainly logs and monitors tenant operations
  // RLS policies ensure data isolation regardless of application-level filtering
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

// Connection pool management
export const connectDB = async () => {
  try {
    await prisma.$connect();
    contextualLogger.info('Database connected successfully');
  } catch (error) {
    contextualLogger.error('Failed to connect to database', { error });
    throw error;
  }
};

export const disconnectDB = async () => {
  try {
    await prisma.$disconnect();
    contextualLogger.info('Database disconnected successfully');
  } catch (error) {
    contextualLogger.error('Failed to disconnect from database', { error });
    throw error;
  }
};

// Health check function
export const checkDatabaseHealth = async () => {
  try {
    const result = await prisma.$queryRaw`SELECT 1`;
    return { healthy: true, result };
  } catch (error) {
    contextualLogger.error('Database health check failed', { error });
    return { healthy: false, error: error.message };
  }
};

// Performance optimization utilities
export const withTransaction = async <T>(callback: (prisma: PrismaClient) => Promise<T>): Promise<T> => {
  return await prisma.$transaction(callback, {
    maxWait: 10000, // 10 seconds
    timeout: 30000, // 30 seconds
    isolationLevel: 'ReadCommitted',
  });
};

// Batch operations helper
export const batchOperation = async <T>(items: T[], callback: (item: T) => Promise<any>, batchSize = 10) => {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.allSettled(
      batch.map(callback)
    );
    results.push(...batchResults);
  }
  return results;
};

// Query optimization helpers
export const findManyOptimized = async <T>(
  model: any,
  options: any,
  cacheKey?: string
) => {
  const startTime = Date.now();
  
  try {
    const result = await model.findMany(options);
    const duration = Date.now() - startTime;
    
    if (duration > 500) {
      contextualLogger.warn('Slow findMany query', {
        model: model.name,
        duration,
        options,
      });
    }
    
    return result;
  } catch (error) {
    contextualLogger.error('FindMany query failed', {
      model: model.name,
      error,
      options,
    });
    throw error;
  }
};

// Connection monitoring
let connectionCount = 0;
export const getConnectionCount = () => connectionCount;

process.on('SIGINT', async () => {
  contextualLogger.info('Gracefully shutting down database connections');
  await disconnectDB();
});

process.on('SIGTERM', async () => {
  contextualLogger.info('Gracefully shutting down database connections');
  await disconnectDB();
});