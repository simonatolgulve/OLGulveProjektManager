import { ShardConfig } from '../lib/shard-manager';

/**
 * Centralized sharding configuration
 * 
 * This file defines the complete sharding setup including:
 * - Shard definitions and connection details
 * - Performance tuning parameters
 * - Monitoring and alerting thresholds
 * - Rebalancing triggers and policies
 */

export interface ShardingGlobalConfig {
  // Core sharding settings
  totalShards: number;
  hashAlgorithm: 'md5' | 'sha256';
  consistentHashing: boolean;
  
  // Performance settings
  connectionPool: {
    maxConnections: number;
    minConnections: number;
    acquireTimeoutMs: number;
    idleTimeoutMs: number;
    reapIntervalMs: number;
  };
  
  // Query settings
  query: {
    timeoutMs: number;
    retries: number;
    batchSize: number;
    cacheTimeout: number;
  };
  
  // Health monitoring
  healthCheck: {
    intervalMs: number;
    timeoutMs: number;
    consecutiveFailures: number;
  };
  
  // Rebalancing triggers
  rebalancing: {
    maxTenantsPerShard: number;
    maxShardSizeGB: number;
    connectionUtilizationThreshold: number;
    responseTimeThresholdMs: number;
    maintenanceWindow: {
      start: string; // HH:mm format
      end: string;   // HH:mm format
      timezone: string;
    };
  };
  
  // Alerting thresholds
  alerts: {
    connectionUtilization: number; // percentage
    queryResponseTime: number;     // milliseconds
    replicationLag: number;        // seconds
    diskUsage: number;             // percentage
    errorRate: number;             // percentage
  };
}

// Environment-specific configurations
const developmentConfig: ShardingGlobalConfig = {
  totalShards: 4,
  hashAlgorithm: 'sha256',
  consistentHashing: true,
  
  connectionPool: {
    maxConnections: 20,
    minConnections: 5,
    acquireTimeoutMs: 5000,
    idleTimeoutMs: 300000,
    reapIntervalMs: 1000,
  },
  
  query: {
    timeoutMs: 30000,
    retries: 3,
    batchSize: 1000,
    cacheTimeout: 300000, // 5 minutes
  },
  
  healthCheck: {
    intervalMs: 30000,
    timeoutMs: 5000,
    consecutiveFailures: 3,
  },
  
  rebalancing: {
    maxTenantsPerShard: 1000, // Lower for dev
    maxShardSizeGB: 10,       // Lower for dev
    connectionUtilizationThreshold: 80,
    responseTimeThresholdMs: 1000,
    maintenanceWindow: {
      start: '02:00',
      end: '04:00',
      timezone: 'UTC',
    },
  },
  
  alerts: {
    connectionUtilization: 70,
    queryResponseTime: 500,
    replicationLag: 30,
    diskUsage: 80,
    errorRate: 5,
  },
};

const productionConfig: ShardingGlobalConfig = {
  totalShards: 16, // Start with more shards for production
  hashAlgorithm: 'sha256',
  consistentHashing: true,
  
  connectionPool: {
    maxConnections: 50,
    minConnections: 10,
    acquireTimeoutMs: 10000,
    idleTimeoutMs: 300000,
    reapIntervalMs: 1000,
  },
  
  query: {
    timeoutMs: 60000,
    retries: 3,
    batchSize: 5000,
    cacheTimeout: 600000, // 10 minutes
  },
  
  healthCheck: {
    intervalMs: 15000,
    timeoutMs: 3000,
    consecutiveFailures: 5,
  },
  
  rebalancing: {
    maxTenantsPerShard: 2500,
    maxShardSizeGB: 100,
    connectionUtilizationThreshold: 85,
    responseTimeThresholdMs: 2000,
    maintenanceWindow: {
      start: '02:00',
      end: '04:00',
      timezone: 'UTC',
    },
  },
  
  alerts: {
    connectionUtilization: 80,
    queryResponseTime: 1000,
    replicationLag: 60,
    diskUsage: 85,
    errorRate: 2,
  },
};

// Shard definitions - configured per environment
const getShardConfigurations = (): ShardConfig[] => {
  const environment = process.env.NODE_ENV || 'development';
  const isProduction = environment === 'production';
  
  // Base configuration for all environments
  const baseShardConfig = {
    primary: true,
    weight: 1.0,
    maxConnections: isProduction ? 50 : 20,
  };

  if (isProduction) {
    // Production shard configuration
    return [
      {
        ...baseShardConfig,
        id: 'shard_0',
        name: 'olgulve_shard_0',
        host: process.env.SHARD_0_HOST || 'localhost',
        port: parseInt(process.env.SHARD_0_PORT || '5432'),
        database: 'olgulve_shard_0',
        replicas: [
          {
            id: 'shard_0_replica_1',
            host: process.env.SHARD_0_REPLICA_1_HOST || 'localhost',
            port: parseInt(process.env.SHARD_0_REPLICA_1_PORT || '5433'),
            database: 'olgulve_shard_0',
            lagThreshold: 1000,
          },
          {
            id: 'shard_0_replica_2',
            host: process.env.SHARD_0_REPLICA_2_HOST || 'localhost',
            port: parseInt(process.env.SHARD_0_REPLICA_2_PORT || '5434'),
            database: 'olgulve_shard_0',
            lagThreshold: 1000,
          },
        ],
      },
      {
        ...baseShardConfig,
        id: 'shard_1',
        name: 'olgulve_shard_1',
        host: process.env.SHARD_1_HOST || 'localhost',
        port: parseInt(process.env.SHARD_1_PORT || '5432'),
        database: 'olgulve_shard_1',
        replicas: [
          {
            id: 'shard_1_replica_1',
            host: process.env.SHARD_1_REPLICA_1_HOST || 'localhost',
            port: parseInt(process.env.SHARD_1_REPLICA_1_PORT || '5433'),
            database: 'olgulve_shard_1',
            lagThreshold: 1000,
          },
        ],
      },
      // Add more shards as needed...
    ];
  } else {
    // Development shard configuration
    return [
      {
        ...baseShardConfig,
        id: 'shard_0',
        name: 'olgulve_shard_0',
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: 'olgulve_shard_0',
      },
      {
        ...baseShardConfig,
        id: 'shard_1',
        name: 'olgulve_shard_1',
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: 'olgulve_shard_1',
      },
      {
        ...baseShardConfig,
        id: 'shard_2',
        name: 'olgulve_shard_2',
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: 'olgulve_shard_2',
      },
      {
        ...baseShardConfig,
        id: 'shard_3',
        name: 'olgulve_shard_3',
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: 'olgulve_shard_3',
      },
    ];
  }
};

// Get current configuration based on environment
export const getShardingConfig = (): ShardingGlobalConfig => {
  const environment = process.env.NODE_ENV || 'development';
  
  switch (environment) {
    case 'production':
      return productionConfig;
    case 'staging':
      return {
        ...productionConfig,
        totalShards: 8, // Fewer shards for staging
        connectionPool: {
          ...productionConfig.connectionPool,
          maxConnections: 30,
        },
      };
    case 'test':
      return {
        ...developmentConfig,
        totalShards: 2, // Minimal for testing
        connectionPool: {
          ...developmentConfig.connectionPool,
          maxConnections: 5,
        },
      };
    default:
      return developmentConfig;
  }
};

export const getShardConfigs = (): ShardConfig[] => {
  return getShardConfigurations();
};

// Utility functions for shard configuration
export class ShardConfigManager {
  private static config = getShardingConfig();
  private static shards = getShardConfigs();

  static getConfig(): ShardingGlobalConfig {
    return this.config;
  }

  static getShards(): ShardConfig[] {
    return this.shards;
  }

  static getShardById(shardId: string): ShardConfig | undefined {
    return this.shards.find(s => s.id === shardId);
  }

  static getHealthyShards(): ShardConfig[] {
    // In a real implementation, this would check actual health status
    return this.shards.filter(s => s.primary);
  }

  static isMaintenanceWindow(): boolean {
    const now = new Date();
    const config = this.config.rebalancing.maintenanceWindow;
    
    // Convert times to minutes since midnight
    const currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
    
    const [startHour, startMin] = config.start.split(':').map(Number);
    const [endHour, endMin] = config.end.split(':').map(Number);
    
    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;
    
    if (startMinutes <= endMinutes) {
      // Same day window
      return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    } else {
      // Crosses midnight
      return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }
  }

  static shouldTriggerRebalancing(shardMetrics: {
    shardId: string;
    tenantCount: number;
    sizeGB: number;
    connectionUtilization: number;
    avgResponseTime: number;
  }[]): boolean {
    const config = this.config.rebalancing;
    
    return shardMetrics.some(metric => 
      metric.tenantCount > config.maxTenantsPerShard ||
      metric.sizeGB > config.maxShardSizeGB ||
      metric.connectionUtilization > config.connectionUtilizationThreshold ||
      metric.avgResponseTime > config.responseTimeThresholdMs
    );
  }

  static getConnectionString(shardId: string, readOnly: boolean = false): string {
    const shard = this.getShardById(shardId);
    if (!shard) {
      throw new Error(`Shard ${shardId} not found in configuration`);
    }

    let host = shard.host;
    let port = shard.port;
    
    // Use replica for read-only queries if available
    if (readOnly && shard.replicas && shard.replicas.length > 0) {
      const replica = shard.replicas[0]; // Simple selection, could be more sophisticated
      host = replica.host;
      port = replica.port;
    }

    const user = process.env.DB_USER || 'postgres';
    const password = process.env.DB_PASSWORD;
    const database = shard.database;

    return `postgresql://${user}:${password}@${host}:${port}/${database}?application_name=shard_${shardId}`;
  }

  static validateConfiguration(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Check required environment variables
    const requiredEnvVars = ['DB_PASSWORD'];
    for (const envVar of requiredEnvVars) {
      if (!process.env[envVar]) {
        errors.push(`Missing required environment variable: ${envVar}`);
      }
    }

    // Validate shard configurations
    if (this.shards.length === 0) {
      errors.push('No shards configured');
    }

    // Check for duplicate shard IDs
    const shardIds = this.shards.map(s => s.id);
    const uniqueShardIds = new Set(shardIds);
    if (shardIds.length !== uniqueShardIds.size) {
      errors.push('Duplicate shard IDs found');
    }

    // Validate configuration values
    if (this.config.totalShards !== this.shards.length) {
      errors.push(`Mismatch between totalShards (${this.config.totalShards}) and actual shards (${this.shards.length})`);
    }

    if (this.config.connectionPool.maxConnections <= this.config.connectionPool.minConnections) {
      errors.push('maxConnections must be greater than minConnections');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  static logConfiguration(): void {
    console.log('Sharding Configuration:');
    console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`  Total Shards: ${this.config.totalShards}`);
    console.log(`  Hash Algorithm: ${this.config.hashAlgorithm}`);
    console.log(`  Max Connections per Shard: ${this.config.connectionPool.maxConnections}`);
    console.log(`  Query Timeout: ${this.config.query.timeoutMs}ms`);
    console.log(`  Health Check Interval: ${this.config.healthCheck.intervalMs}ms`);
    console.log(`  Configured Shards:`);
    
    this.shards.forEach(shard => {
      console.log(`    - ${shard.id}: ${shard.host}:${shard.port}/${shard.database}`);
      if (shard.replicas && shard.replicas.length > 0) {
        shard.replicas.forEach(replica => {
          console.log(`      Replica: ${replica.id}: ${replica.host}:${replica.port}`);
        });
      }
    });
  }
}

// Export default configuration
export default {
  config: getShardingConfig(),
  shards: getShardConfigs(),
  manager: ShardConfigManager
};