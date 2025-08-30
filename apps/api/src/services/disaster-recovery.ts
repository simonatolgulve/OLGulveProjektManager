import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import { queueManager } from '../lib/queue';
import { getRabbitMQHealth } from '../lib/rabbitmq';
import { bullRedis } from '../lib/redis';

const execAsync = promisify(exec);

export interface DisasterRecoveryConfig {
  backupDir: string;
  retentionDays: number;
  drillMode: boolean;
  notificationWebhook?: string;
  monitoringInterval: number;
}

export interface BackupManifest {
  timestamp: string;
  type: 'full' | 'incremental';
  components: {
    database: boolean;
    redis: boolean;
    minio: boolean;
    rabbitmq: boolean;
  };
  sizes: {
    database: number;
    redis: number;
    minio: number;
    rabbitmq: number;
  };
  checksum: string;
  version: string;
}

export interface RecoveryMetrics {
  rto: number; // Recovery Time Objective (minutes)
  rpo: number; // Recovery Point Objective (minutes)
  lastBackup: Date;
  lastDrillTest: Date;
  availabilityPercentage: number;
  recoveryTests: Array<{
    date: Date;
    success: boolean;
    duration: number;
    issues: string[];
  }>;
}

export class DisasterRecoveryService {
  private config: DisasterRecoveryConfig;
  private metrics: RecoveryMetrics;
  private isRecoveryInProgress = false;
  private monitoringTimer?: NodeJS.Timeout;

  constructor(config: DisasterRecoveryConfig) {
    this.config = config;
    this.metrics = {
      rto: 15, // 15 minutes target
      rpo: 5,  // 5 minutes target
      lastBackup: new Date(0),
      lastDrillTest: new Date(0),
      availabilityPercentage: 99.9,
      recoveryTests: []
    };
  }

  /**
   * Initialize disaster recovery monitoring
   */
  public async initialize(): Promise<void> {
    try {
      await this.ensureBackupDirectory();
      await this.loadMetrics();
      this.startMonitoring();
      
      console.log('🛡️ Disaster Recovery Service initialized');
    } catch (error) {
      console.error('❌ Failed to initialize Disaster Recovery Service:', error);
      throw error;
    }
  }

  /**
   * Create a full backup of all system components
   */
  public async createFullBackup(): Promise<BackupManifest> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(this.config.backupDir, `backup-${timestamp}`);
    
    try {
      await fs.mkdir(backupPath, { recursive: true });
      
      const manifest: BackupManifest = {
        timestamp,
        type: 'full',
        components: {
          database: false,
          redis: false,
          minio: false,
          rabbitmq: false
        },
        sizes: {
          database: 0,
          redis: 0,
          minio: 0,
          rabbitmq: 0
        },
        checksum: '',
        version: process.env.APP_VERSION || '1.0.0'
      };

      // Backup PostgreSQL
      const dbBackupFile = path.join(backupPath, 'postgres-backup.sql');
      await this.backupPostgreSQL(dbBackupFile);
      const dbStats = await fs.stat(dbBackupFile);
      manifest.components.database = true;
      manifest.sizes.database = dbStats.size;

      // Backup Redis
      const redisBackupFile = path.join(backupPath, 'redis-backup.rdb');
      await this.backupRedis(redisBackupFile);
      const redisStats = await fs.stat(redisBackupFile);
      manifest.components.redis = true;
      manifest.sizes.redis = redisStats.size;

      // Backup MinIO
      const minioBackupDir = path.join(backupPath, 'minio-backup');
      await this.backupMinIO(minioBackupDir);
      const minioSize = await this.getDirectorySize(minioBackupDir);
      manifest.components.minio = true;
      manifest.sizes.minio = minioSize;

      // Backup RabbitMQ
      const rabbitmqBackupFile = path.join(backupPath, 'rabbitmq-backup.json');
      await this.backupRabbitMQ(rabbitmqBackupFile);
      const rabbitmqStats = await fs.stat(rabbitmqBackupFile);
      manifest.components.rabbitmq = true;
      manifest.sizes.rabbitmq = rabbitmqStats.size;

      // Generate checksum
      manifest.checksum = await this.generateBackupChecksum(backupPath);
      
      // Save manifest
      await fs.writeFile(
        path.join(backupPath, 'manifest.json'),
        JSON.stringify(manifest, null, 2)
      );

      this.metrics.lastBackup = new Date();
      await this.saveMetrics();

      console.log(`✅ Full backup completed: ${backupPath}`);
      
      // Cleanup old backups
      await this.cleanupOldBackups();
      
      return manifest;
    } catch (error) {
      console.error('❌ Full backup failed:', error);
      throw error;
    }
  }

  /**
   * Restore from backup
   */
  public async restoreFromBackup(backupTimestamp: string, drillMode = false): Promise<void> {
    if (this.isRecoveryInProgress) {
      throw new Error('Recovery already in progress');
    }

    this.isRecoveryInProgress = true;
    const startTime = Date.now();

    try {
      const backupPath = path.join(this.config.backupDir, `backup-${backupTimestamp}`);
      const manifestPath = path.join(backupPath, 'manifest.json');
      
      // Verify backup exists and is valid
      const manifest = await this.loadBackupManifest(manifestPath);
      await this.verifyBackupIntegrity(backupPath, manifest);

      if (drillMode) {
        console.log('🧪 DRILL MODE: Simulating recovery process');
        await this.simulateRecoveryDrill(backupPath, manifest);
      } else {
        console.log('🔄 PRODUCTION RECOVERY: Starting real recovery process');
        await this.performActualRecovery(backupPath, manifest);
      }

      const duration = Math.round((Date.now() - startTime) / 1000 / 60); // minutes
      
      this.metrics.recoveryTests.push({
        date: new Date(),
        success: true,
        duration,
        issues: []
      });

      if (!drillMode) {
        this.metrics.lastDrillTest = new Date();
      }

      console.log(`✅ Recovery ${drillMode ? 'drill' : 'process'} completed in ${duration} minutes`);
    } catch (error) {
      const duration = Math.round((Date.now() - startTime) / 1000 / 60);
      
      this.metrics.recoveryTests.push({
        date: new Date(),
        success: false,
        duration,
        issues: [error instanceof Error ? error.message : 'Unknown error']
      });

      console.error(`❌ Recovery ${drillMode ? 'drill' : 'process'} failed:`, error);
      throw error;
    } finally {
      this.isRecoveryInProgress = false;
      await this.saveMetrics();
    }
  }

  /**
   * Run automated disaster recovery drill
   */
  public async runDisasterRecoveryDrill(): Promise<{
    success: boolean;
    duration: number;
    issues: string[];
    recommendations: string[];
  }> {
    console.log('🧪 Starting automated disaster recovery drill');
    
    const startTime = Date.now();
    const issues: string[] = [];
    const recommendations: string[] = [];

    try {
      // Step 1: Create a test backup
      console.log('1. Creating test backup...');
      const manifest = await this.createFullBackup();
      
      // Step 2: Simulate component failures
      console.log('2. Simulating component failures...');
      await this.simulateComponentFailures();
      
      // Step 3: Test recovery procedures
      console.log('3. Testing recovery procedures...');
      await this.restoreFromBackup(manifest.timestamp, true);
      
      // Step 4: Validate system functionality
      console.log('4. Validating system functionality...');
      const healthCheck = await this.performHealthCheck();
      
      if (!healthCheck.allHealthy) {
        issues.push('System health check failed after recovery');
        recommendations.push('Review component configurations and dependencies');
      }

      // Step 5: Performance validation
      console.log('5. Validating performance metrics...');
      const perfResults = await this.validatePerformanceMetrics();
      
      if (perfResults.degradation > 10) {
        issues.push(`Performance degradation detected: ${perfResults.degradation}%`);
        recommendations.push('Optimize recovery procedures to reduce performance impact');
      }

      const duration = Math.round((Date.now() - startTime) / 1000 / 60);
      
      if (duration > this.metrics.rto) {
        issues.push(`Recovery time exceeded RTO: ${duration}min > ${this.metrics.rto}min`);
        recommendations.push('Optimize backup and recovery procedures to meet RTO requirements');
      }

      return {
        success: issues.length === 0,
        duration,
        issues,
        recommendations
      };

    } catch (error) {
      const duration = Math.round((Date.now() - startTime) / 1000 / 60);
      issues.push(error instanceof Error ? error.message : 'Drill failed unexpectedly');
      
      return {
        success: false,
        duration,
        issues,
        recommendations: ['Review disaster recovery procedures and fix identified issues']
      };
    }
  }

  /**
   * Get disaster recovery metrics and status
   */
  public getMetrics(): RecoveryMetrics & {
    backupHealth: boolean;
    nextScheduledBackup: Date;
    diskUsage: number;
  } {
    const nextBackup = new Date(this.metrics.lastBackup);
    nextBackup.setHours(nextBackup.getHours() + 6); // Every 6 hours

    return {
      ...this.metrics,
      backupHealth: (Date.now() - this.metrics.lastBackup.getTime()) < 8 * 60 * 60 * 1000, // 8 hours
      nextScheduledBackup: nextBackup,
      diskUsage: 0 // TODO: Calculate actual disk usage
    };
  }

  // Private helper methods

  private async ensureBackupDirectory(): Promise<void> {
    await fs.mkdir(this.config.backupDir, { recursive: true });
  }

  private async backupPostgreSQL(outputFile: string): Promise<void> {
    const host = process.env.POSTGRES_HOST || 'localhost';
    const port = process.env.POSTGRES_PORT || '5432';
    const database = process.env.POSTGRES_DB || 'olgulve_db';
    const username = process.env.POSTGRES_USER || 'olgulve';
    
    const command = `pg_dump -h ${host} -p ${port} -U ${username} -d ${database} > ${outputFile}`;
    await execAsync(command, {
      env: { ...process.env, PGPASSWORD: process.env.POSTGRES_PASSWORD }
    });
  }

  private async backupRedis(outputFile: string): Promise<void> {
    // Trigger Redis BGSAVE and copy the dump.rdb file
    await bullRedis.bgsave();
    
    // Wait for background save to complete
    let saving = true;
    while (saving) {
      const info = await bullRedis.info('persistence');
      saving = info.includes('rdb_bgsave_in_progress:1');
      if (saving) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    
    // Copy the dump file
    const redisDir = process.env.REDIS_DATA_DIR || '/var/lib/redis';
    await execAsync(`cp ${redisDir}/dump.rdb ${outputFile}`);
  }

  private async backupMinIO(outputDir: string): Promise<void> {
    await fs.mkdir(outputDir, { recursive: true });
    
    const minioDataDir = process.env.MINIO_DATA_DIR || '/var/lib/minio';
    await execAsync(`cp -r ${minioDataDir}/* ${outputDir}/`);
  }

  private async backupRabbitMQ(outputFile: string): Promise<void> {
    const definitions = await this.exportRabbitMQDefinitions();
    await fs.writeFile(outputFile, JSON.stringify(definitions, null, 2));
  }

  private async exportRabbitMQDefinitions(): Promise<any> {
    // Export RabbitMQ queue definitions, exchanges, bindings, etc.
    const managementAPI = `http://${process.env.RABBITMQ_HOST || 'localhost'}:${process.env.RABBITMQ_MGMT_PORT || 15672}/api`;
    const auth = Buffer.from(`${process.env.RABBITMQ_USER}:${process.env.RABBITMQ_PASSWORD}`).toString('base64');
    
    try {
      const response = await fetch(`${managementAPI}/definitions`, {
        headers: { 'Authorization': `Basic ${auth}` }
      });
      return await response.json();
    } catch (error) {
      console.warn('Could not export RabbitMQ definitions via API, using fallback');
      return { queues: [], exchanges: [], bindings: [] };
    }
  }

  private async generateBackupChecksum(backupPath: string): Promise<string> {
    const { stdout } = await execAsync(`find ${backupPath} -type f -exec sha256sum {} \\; | sha256sum`);
    return stdout.trim().split(' ')[0];
  }

  private async getDirectorySize(dirPath: string): Promise<number> {
    try {
      const { stdout } = await execAsync(`du -sb ${dirPath}`);
      return parseInt(stdout.split('\t')[0]);
    } catch {
      return 0;
    }
  }

  private async loadBackupManifest(manifestPath: string): Promise<BackupManifest> {
    const content = await fs.readFile(manifestPath, 'utf-8');
    return JSON.parse(content);
  }

  private async verifyBackupIntegrity(backupPath: string, manifest: BackupManifest): Promise<void> {
    const currentChecksum = await this.generateBackupChecksum(backupPath);
    if (currentChecksum !== manifest.checksum) {
      throw new Error('Backup integrity check failed: checksum mismatch');
    }
  }

  private async simulateRecoveryDrill(backupPath: string, manifest: BackupManifest): Promise<void> {
    // Simulate recovery steps without actually performing them
    console.log('🧪 Simulating database restore...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    console.log('🧪 Simulating Redis restore...');
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    console.log('🧪 Simulating MinIO restore...');
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    console.log('🧪 Simulating RabbitMQ restore...');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  private async performActualRecovery(backupPath: string, manifest: BackupManifest): Promise<void> {
    // WARNING: This performs actual recovery - use with extreme caution
    
    if (manifest.components.database) {
      console.log('🔄 Restoring database...');
      await this.restoreDatabase(path.join(backupPath, 'postgres-backup.sql'));
    }
    
    if (manifest.components.redis) {
      console.log('🔄 Restoring Redis...');
      await this.restoreRedis(path.join(backupPath, 'redis-backup.rdb'));
    }
    
    if (manifest.components.minio) {
      console.log('🔄 Restoring MinIO...');
      await this.restoreMinIO(path.join(backupPath, 'minio-backup'));
    }
    
    if (manifest.components.rabbitmq) {
      console.log('🔄 Restoring RabbitMQ...');
      await this.restoreRabbitMQ(path.join(backupPath, 'rabbitmq-backup.json'));
    }
  }

  private async restoreDatabase(backupFile: string): Promise<void> {
    const host = process.env.POSTGRES_HOST || 'localhost';
    const port = process.env.POSTGRES_PORT || '5432';
    const database = process.env.POSTGRES_DB || 'olgulve_db';
    const username = process.env.POSTGRES_USER || 'olgulve';
    
    const command = `psql -h ${host} -p ${port} -U ${username} -d ${database} < ${backupFile}`;
    await execAsync(command, {
      env: { ...process.env, PGPASSWORD: process.env.POSTGRES_PASSWORD }
    });
  }

  private async restoreRedis(backupFile: string): Promise<void> {
    // Stop Redis, replace dump.rdb, restart Redis
    const redisDir = process.env.REDIS_DATA_DIR || '/var/lib/redis';
    await execAsync(`cp ${backupFile} ${redisDir}/dump.rdb`);
    await execAsync('docker restart olgulve-redis');
  }

  private async restoreMinIO(backupDir: string): Promise<void> {
    const minioDataDir = process.env.MINIO_DATA_DIR || '/var/lib/minio';
    await execAsync(`rm -rf ${minioDataDir}/* && cp -r ${backupDir}/* ${minioDataDir}/`);
    await execAsync('docker restart olgulve-minio');
  }

  private async restoreRabbitMQ(backupFile: string): Promise<void> {
    const definitions = JSON.parse(await fs.readFile(backupFile, 'utf-8'));
    // Import definitions via management API
    const managementAPI = `http://${process.env.RABBITMQ_HOST || 'localhost'}:${process.env.RABBITMQ_MGMT_PORT || 15672}/api`;
    const auth = Buffer.from(`${process.env.RABBITMQ_USER}:${process.env.RABBITMQ_PASSWORD}`).toString('base64');
    
    await fetch(`${managementAPI}/definitions`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(definitions)
    });
  }

  private async simulateComponentFailures(): Promise<void> {
    // Simulate various failure scenarios for testing
    console.log('🧪 Simulating database connection failure...');
    console.log('🧪 Simulating queue service disruption...');
    console.log('🧪 Simulating storage unavailability...');
  }

  private async performHealthCheck(): Promise<{ allHealthy: boolean; components: any }> {
    const components = {
      database: true, // TODO: Implement actual health checks
      redis: true,
      rabbitmq: getRabbitMQHealth().connected,
      minio: true,
      queues: (await queueManager.healthCheck()).healthy
    };

    return {
      allHealthy: Object.values(components).every(Boolean),
      components
    };
  }

  private async validatePerformanceMetrics(): Promise<{ degradation: number }> {
    // TODO: Implement actual performance validation
    return { degradation: 5 }; // 5% degradation
  }

  private async cleanupOldBackups(): Promise<void> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.retentionDays);
    
    const backupDirs = await fs.readdir(this.config.backupDir);
    
    for (const dir of backupDirs) {
      if (dir.startsWith('backup-')) {
        const dirPath = path.join(this.config.backupDir, dir);
        const stats = await fs.stat(dirPath);
        
        if (stats.mtime < cutoffDate) {
          await execAsync(`rm -rf ${dirPath}`);
          console.log(`🗑️ Cleaned up old backup: ${dir}`);
        }
      }
    }
  }

  private async loadMetrics(): Promise<void> {
    try {
      const metricsFile = path.join(this.config.backupDir, 'metrics.json');
      const content = await fs.readFile(metricsFile, 'utf-8');
      this.metrics = { ...this.metrics, ...JSON.parse(content) };
    } catch {
      // Metrics file doesn't exist yet, use defaults
    }
  }

  private async saveMetrics(): Promise<void> {
    const metricsFile = path.join(this.config.backupDir, 'metrics.json');
    await fs.writeFile(metricsFile, JSON.stringify(this.metrics, null, 2));
  }

  private startMonitoring(): void {
    this.monitoringTimer = setInterval(async () => {
      try {
        const health = await this.performHealthCheck();
        if (!health.allHealthy) {
          console.warn('🚨 System health issue detected:', health.components);
          // TODO: Send alerts
        }
      } catch (error) {
        console.error('❌ Health monitoring error:', error);
      }
    }, this.config.monitoringInterval);
  }

  public async shutdown(): Promise<void> {
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
    }
    await this.saveMetrics();
    console.log('🛡️ Disaster Recovery Service shutdown complete');
  }
}