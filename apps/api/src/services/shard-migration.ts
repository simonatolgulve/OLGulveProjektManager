import { PrismaClient } from '@prisma/client';
import { EventEmitter } from 'events';
import crypto from 'crypto';
import { ShardManager } from '../lib/shard-manager';

export interface MigrationConfig {
  batchSize: number;
  parallelWorkers: number;
  verificationSampleRate: number;
  maxRetries: number;
  lockTimeout: number;
  enableDualWrite: boolean;
}

export interface MigrationPlan {
  id: string;
  tenantId: string;
  sourceShardId: string;
  targetShardId: string;
  entities: MigrationEntity[];
  estimatedRecords: number;
  estimatedDuration: number;
  status: MigrationStatus;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
}

export interface MigrationEntity {
  tableName: string;
  recordCount: number;
  dependencies: string[];
  migratedCount: number;
  verifiedCount: number;
  status: 'pending' | 'migrating' | 'verifying' | 'completed' | 'failed';
}

export enum MigrationStatus {
  PLANNED = 'planned',
  PREPARING = 'preparing',
  MIGRATING = 'migrating',
  VERIFYING = 'verifying',
  SWITCHING = 'switching',
  CLEANING = 'cleaning',
  COMPLETED = 'completed',
  FAILED = 'failed',
  ROLLED_BACK = 'rolled_back'
}

export interface MigrationProgress {
  planId: string;
  totalRecords: number;
  migratedRecords: number;
  verifiedRecords: number;
  failedRecords: number;
  percentage: number;
  estimatedTimeRemaining: number;
  currentPhase: string;
}

export class ShardMigrationOrchestrator extends EventEmitter {
  private shardManager: ShardManager;
  private activeMigrations: Map<string, MigrationPlan> = new Map();
  private dualWriteEnabled: Map<string, boolean> = new Map();
  private migrationLocks: Map<string, Date> = new Map();
  private config: MigrationConfig;

  constructor(shardManager: ShardManager, config?: Partial<MigrationConfig>) {
    super();
    this.shardManager = shardManager;
    this.config = {
      batchSize: 1000,
      parallelWorkers: 4,
      verificationSampleRate: 0.1, // Verify 10% of records
      maxRetries: 3,
      lockTimeout: 3600000, // 1 hour
      enableDualWrite: true,
      ...config
    };
  }

  /**
   * Create a migration plan for a tenant
   */
  async createMigrationPlan(
    tenantId: string,
    targetShardId: string
  ): Promise<MigrationPlan> {
    const sourceShardId = this.shardManager.getShardForTenant(tenantId);
    
    if (sourceShardId === targetShardId) {
      throw new Error('Source and target shards are the same');
    }

    // Analyze data to migrate
    const entities = await this.analyzeDataForMigration(tenantId, sourceShardId);
    const estimatedRecords = entities.reduce((sum, e) => sum + e.recordCount, 0);
    
    const plan: MigrationPlan = {
      id: crypto.randomUUID(),
      tenantId,
      sourceShardId,
      targetShardId,
      entities,
      estimatedRecords,
      estimatedDuration: this.estimateMigrationDuration(estimatedRecords),
      status: MigrationStatus.PLANNED,
      createdAt: new Date()
    };

    this.activeMigrations.set(plan.id, plan);
    this.emit('planCreated', plan);
    
    return plan;
  }

  /**
   * Execute a migration plan
   */
  async executeMigration(planId: string): Promise<void> {
    const plan = this.activeMigrations.get(planId);
    if (!plan) {
      throw new Error(`Migration plan ${planId} not found`);
    }

    if (plan.status !== MigrationStatus.PLANNED) {
      throw new Error(`Migration ${planId} is already in progress or completed`);
    }

    try {
      // Acquire migration lock
      await this.acquireMigrationLock(plan.tenantId);
      
      plan.status = MigrationStatus.PREPARING;
      plan.startedAt = new Date();
      this.emit('migrationStarted', plan);

      // Phase 1: Setup dual-write if enabled
      if (this.config.enableDualWrite) {
        await this.setupDualWrite(plan);
      }

      // Phase 2: Migrate historical data
      plan.status = MigrationStatus.MIGRATING;
      await this.migrateHistoricalData(plan);

      // Phase 3: Verify data consistency
      plan.status = MigrationStatus.VERIFYING;
      await this.verifyDataConsistency(plan);

      // Phase 4: Switch traffic to new shard
      plan.status = MigrationStatus.SWITCHING;
      await this.switchTraffic(plan);

      // Phase 5: Clean up old data
      plan.status = MigrationStatus.CLEANING;
      await this.cleanupOldData(plan);

      // Mark as completed
      plan.status = MigrationStatus.COMPLETED;
      plan.completedAt = new Date();
      
      this.emit('migrationCompleted', plan);
      console.log(`✅ Migration ${planId} completed successfully`);

    } catch (error) {
      plan.status = MigrationStatus.FAILED;
      plan.error = error.message;
      
      // Attempt rollback
      await this.rollbackMigration(plan);
      
      this.emit('migrationFailed', { plan, error });
      throw error;
      
    } finally {
      // Release migration lock
      this.releaseMigrationLock(plan.tenantId);
    }
  }

  /**
   * Analyze data for migration
   */
  private async analyzeDataForMigration(
    tenantId: string,
    shardId: string
  ): Promise<MigrationEntity[]> {
    const connection = this.shardManager.getConnection(shardId);
    if (!connection) {
      throw new Error(`No connection available for shard ${shardId}`);
    }

    // Define migration order based on dependencies
    const migrationOrder = [
      { table: 'users', dependencies: [] },
      { table: 'roles', dependencies: [] },
      { table: 'user_role_assignments', dependencies: ['users', 'roles'] },
      { table: 'leads', dependencies: ['users'] },
      { table: 'sales_cases', dependencies: ['leads', 'users'] },
      { table: 'projects', dependencies: ['users', 'sales_cases'] },
      { table: 'documents', dependencies: ['projects'] },
      { table: 'rooms', dependencies: ['projects', 'documents'] },
      { table: 'room_specifications', dependencies: ['rooms'] },
      { table: 'estimates', dependencies: ['projects', 'sales_cases'] },
      { table: 'estimate_items', dependencies: ['estimates'] },
      { table: 'quotes', dependencies: ['projects'] },
      { table: 'change_orders', dependencies: ['projects', 'users'] },
      { table: 'review_items', dependencies: ['documents', 'projects', 'rooms', 'users'] },
      { table: 'time_entries', dependencies: ['users', 'projects'] }
    ];

    const entities: MigrationEntity[] = [];

    for (const { table, dependencies } of migrationOrder) {
      try {
        // Get record count for tenant
        const countQuery = this.buildCountQuery(table, tenantId);
        const result = await connection.query(countQuery);
        const recordCount = parseInt(result.rows[0]?.count || '0');

        if (recordCount > 0) {
          entities.push({
            tableName: table,
            recordCount,
            dependencies,
            migratedCount: 0,
            verifiedCount: 0,
            status: 'pending'
          });
        }
      } catch (error) {
        console.warn(`Failed to analyze table ${table}:`, error);
      }
    }

    return entities;
  }

  /**
   * Build count query for a table with tenant filtering
   */
  private buildCountQuery(tableName: string, tenantId: string): string {
    // Simplified tenant filtering - in production, this would be more sophisticated
    const tenantFilters: Record<string, string> = {
      users: `WHERE email LIKE '%@${tenantId}'`,
      projects: `WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@${tenantId}')`,
      leads: `WHERE created_by_id IN (SELECT id FROM users WHERE email LIKE '%@${tenantId}')`,
      documents: `WHERE project_id IN (SELECT id FROM projects WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@${tenantId}'))`
    };

    const filter = tenantFilters[tableName] || '';
    return `SELECT COUNT(*) as count FROM ${tableName} ${filter}`;
  }

  /**
   * Setup dual-write for live data
   */
  private async setupDualWrite(plan: MigrationPlan): Promise<void> {
    console.log(`🔄 Setting up dual-write for tenant ${plan.tenantId}`);
    
    // Enable dual-write flag
    this.dualWriteEnabled.set(plan.tenantId, true);
    
    // Configure application to write to both shards
    // This would be implemented in the application layer
    
    this.emit('dualWriteEnabled', { 
      tenantId: plan.tenantId, 
      sourceShardId: plan.sourceShardId,
      targetShardId: plan.targetShardId 
    });
  }

  /**
   * Migrate historical data
   */
  private async migrateHistoricalData(plan: MigrationPlan): Promise<void> {
    console.log(`📦 Migrating historical data for tenant ${plan.tenantId}`);
    
    const sourceConnection = this.shardManager.getConnection(plan.sourceShardId);
    const targetConnection = this.shardManager.getConnection(plan.targetShardId);
    
    if (!sourceConnection || !targetConnection) {
      throw new Error('Failed to get database connections');
    }

    // Migrate each entity in dependency order
    for (const entity of plan.entities) {
      if (entity.status === 'completed') continue;
      
      entity.status = 'migrating';
      this.emit('entityMigrationStarted', { planId: plan.id, entity });
      
      try {
        await this.migrateEntity(
          entity,
          plan.tenantId,
          sourceConnection,
          targetConnection
        );
        
        entity.status = 'completed';
        this.emit('entityMigrationCompleted', { planId: plan.id, entity });
        
      } catch (error) {
        entity.status = 'failed';
        throw new Error(`Failed to migrate ${entity.tableName}: ${error.message}`);
      }
    }
  }

  /**
   * Migrate a single entity
   */
  private async migrateEntity(
    entity: MigrationEntity,
    tenantId: string,
    sourceConnection: any,
    targetConnection: any
  ): Promise<void> {
    const { tableName, recordCount } = entity;
    const { batchSize, parallelWorkers } = this.config;
    
    console.log(`  Migrating ${recordCount} records from ${tableName}`);
    
    let offset = 0;
    const workers: Promise<void>[] = [];
    
    // Create worker pool
    const workerQueue = this.createWorkerQueue(parallelWorkers);
    
    while (offset < recordCount) {
      const worker = workerQueue.getWorker();
      
      workers.push(
        worker.execute(async () => {
          const currentOffset = offset;
          offset += batchSize;
          
          // Fetch batch from source
          const selectQuery = this.buildSelectQuery(tableName, tenantId, batchSize, currentOffset);
          const { rows } = await sourceConnection.query(selectQuery);
          
          if (rows.length > 0) {
            // Insert batch into target
            const insertQuery = this.buildInsertQuery(tableName, rows);
            await targetConnection.query(insertQuery);
            
            entity.migratedCount += rows.length;
            
            // Emit progress
            this.emit('migrationProgress', {
              planId: entity.tableName,
              entity: tableName,
              progress: (entity.migratedCount / recordCount) * 100
            });
          }
        })
      );
      
      // Limit concurrent workers
      if (workers.length >= parallelWorkers) {
        await Promise.race(workers);
        workers.splice(workers.findIndex(w => w), 1);
      }
    }
    
    // Wait for all workers to complete
    await Promise.all(workers);
  }

  /**
   * Build SELECT query for migration
   */
  private buildSelectQuery(
    tableName: string,
    tenantId: string,
    limit: number,
    offset: number
  ): string {
    // Simplified - would need proper tenant filtering per table
    return `
      SELECT * FROM ${tableName}
      WHERE tenant_id = '${tenantId}'
      ORDER BY id
      LIMIT ${limit} OFFSET ${offset}
    `;
  }

  /**
   * Build INSERT query for batch insert
   */
  private buildInsertQuery(tableName: string, rows: any[]): string {
    if (rows.length === 0) return '';
    
    const columns = Object.keys(rows[0]);
    const values = rows.map(row => {
      const vals = columns.map(col => {
        const val = row[col];
        if (val === null) return 'NULL';
        if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
        if (val instanceof Date) return `'${val.toISOString()}'`;
        return val;
      });
      return `(${vals.join(',')})`;
    });
    
    return `
      INSERT INTO ${tableName} (${columns.join(',')})
      VALUES ${values.join(',')}
      ON CONFLICT DO NOTHING
    `;
  }

  /**
   * Verify data consistency
   */
  private async verifyDataConsistency(plan: MigrationPlan): Promise<void> {
    console.log(`🔍 Verifying data consistency for tenant ${plan.tenantId}`);
    
    const sourceConnection = this.shardManager.getConnection(plan.sourceShardId);
    const targetConnection = this.shardManager.getConnection(plan.targetShardId);
    
    if (!sourceConnection || !targetConnection) {
      throw new Error('Failed to get database connections');
    }

    for (const entity of plan.entities) {
      if (entity.status !== 'completed') continue;
      
      entity.status = 'verifying';
      
      // Verify record counts match
      const sourceCount = await this.getRecordCount(
        sourceConnection,
        entity.tableName,
        plan.tenantId
      );
      
      const targetCount = await this.getRecordCount(
        targetConnection,
        entity.tableName,
        plan.tenantId
      );
      
      if (sourceCount !== targetCount) {
        throw new Error(
          `Record count mismatch for ${entity.tableName}: ` +
          `source=${sourceCount}, target=${targetCount}`
        );
      }
      
      // Sample verification
      if (this.config.verificationSampleRate > 0) {
        await this.verifySampleRecords(
          entity,
          plan.tenantId,
          sourceConnection,
          targetConnection
        );
      }
      
      entity.verifiedCount = sourceCount;
    }
    
    console.log(`✅ Data consistency verified`);
  }

  /**
   * Get record count for verification
   */
  private async getRecordCount(
    connection: any,
    tableName: string,
    tenantId: string
  ): Promise<number> {
    const query = this.buildCountQuery(tableName, tenantId);
    const result = await connection.query(query);
    return parseInt(result.rows[0]?.count || '0');
  }

  /**
   * Verify sample records
   */
  private async verifySampleRecords(
    entity: MigrationEntity,
    tenantId: string,
    sourceConnection: any,
    targetConnection: any
  ): Promise<void> {
    const sampleSize = Math.ceil(entity.recordCount * this.config.verificationSampleRate);
    
    // Get random sample of IDs from source
    const sampleQuery = `
      SELECT id FROM ${entity.tableName}
      WHERE tenant_id = '${tenantId}'
      ORDER BY RANDOM()
      LIMIT ${sampleSize}
    `;
    
    const { rows: sampleIds } = await sourceConnection.query(sampleQuery);
    
    for (const { id } of sampleIds) {
      // Compare records
      const sourceRecord = await sourceConnection.query(
        `SELECT * FROM ${entity.tableName} WHERE id = $1`,
        [id]
      );
      
      const targetRecord = await targetConnection.query(
        `SELECT * FROM ${entity.tableName} WHERE id = $1`,
        [id]
      );
      
      if (!this.compareRecords(sourceRecord.rows[0], targetRecord.rows[0])) {
        throw new Error(`Record mismatch for ${entity.tableName} ID ${id}`);
      }
    }
  }

  /**
   * Compare two records for equality
   */
  private compareRecords(source: any, target: any): boolean {
    if (!source || !target) return false;
    
    // Compare all fields except timestamps
    const ignoreFields = ['created_at', 'updated_at', 'migrated_at'];
    
    for (const key of Object.keys(source)) {
      if (ignoreFields.includes(key)) continue;
      
      if (JSON.stringify(source[key]) !== JSON.stringify(target[key])) {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Switch traffic to new shard
   */
  private async switchTraffic(plan: MigrationPlan): Promise<void> {
    console.log(`🔀 Switching traffic to new shard for tenant ${plan.tenantId}`);
    
    // Update shard mapping
    await this.shardManager.updateTenantMapping(plan.tenantId, plan.targetShardId);
    
    // Disable dual-write
    if (this.dualWriteEnabled.get(plan.tenantId)) {
      this.dualWriteEnabled.set(plan.tenantId, false);
      this.emit('dualWriteDisabled', { tenantId: plan.tenantId });
    }
    
    // Wait for in-flight requests to complete
    await this.waitForInflightRequests(plan.tenantId);
    
    console.log(`✅ Traffic switched successfully`);
  }

  /**
   * Wait for in-flight requests to complete
   */
  private async waitForInflightRequests(tenantId: string): Promise<void> {
    // Wait for a grace period to allow in-flight requests to complete
    const gracePeriod = 5000; // 5 seconds
    await new Promise(resolve => setTimeout(resolve, gracePeriod));
  }

  /**
   * Clean up old data
   */
  private async cleanupOldData(plan: MigrationPlan): Promise<void> {
    console.log(`🧹 Cleaning up old data for tenant ${plan.tenantId}`);
    
    const sourceConnection = this.shardManager.getConnection(plan.sourceShardId);
    if (!sourceConnection) {
      console.warn('Source connection not available for cleanup');
      return;
    }

    // Delete data from old shard (in reverse dependency order)
    const reversedEntities = [...plan.entities].reverse();
    
    for (const entity of reversedEntities) {
      try {
        const deleteQuery = `
          DELETE FROM ${entity.tableName}
          WHERE tenant_id = '${plan.tenantId}'
        `;
        
        await sourceConnection.query(deleteQuery);
        console.log(`  Cleaned up ${entity.tableName}`);
        
      } catch (error) {
        console.warn(`Failed to cleanup ${entity.tableName}:`, error);
      }
    }
    
    console.log(`✅ Cleanup completed`);
  }

  /**
   * Rollback a failed migration
   */
  private async rollbackMigration(plan: MigrationPlan): Promise<void> {
    console.log(`⏮ Rolling back migration ${plan.id}`);
    
    try {
      // Restore shard mapping
      await this.shardManager.updateTenantMapping(plan.tenantId, plan.sourceShardId);
      
      // Disable dual-write
      if (this.dualWriteEnabled.get(plan.tenantId)) {
        this.dualWriteEnabled.set(plan.tenantId, false);
      }
      
      // Clean up partially migrated data
      const targetConnection = this.shardManager.getConnection(plan.targetShardId);
      if (targetConnection) {
        for (const entity of [...plan.entities].reverse()) {
          if (entity.migratedCount > 0) {
            try {
              await targetConnection.query(
                `DELETE FROM ${entity.tableName} WHERE tenant_id = $1`,
                [plan.tenantId]
              );
            } catch (error) {
              console.warn(`Failed to cleanup ${entity.tableName} during rollback:`, error);
            }
          }
        }
      }
      
      plan.status = MigrationStatus.ROLLED_BACK;
      console.log(`✅ Migration rolled back successfully`);
      
    } catch (error) {
      console.error('❌ Rollback failed:', error);
      throw error;
    }
  }

  /**
   * Estimate migration duration
   */
  private estimateMigrationDuration(recordCount: number): number {
    // Estimate based on 10,000 records per minute
    const recordsPerMinute = 10000;
    return Math.ceil(recordCount / recordsPerMinute) * 60 * 1000; // milliseconds
  }

  /**
   * Create worker queue for parallel processing
   */
  private createWorkerQueue(maxWorkers: number) {
    const workers: any[] = [];
    
    for (let i = 0; i < maxWorkers; i++) {
      workers.push({
        busy: false,
        execute: async (task: () => Promise<void>) => {
          workers[i].busy = true;
          try {
            await task();
          } finally {
            workers[i].busy = false;
          }
        }
      });
    }
    
    return {
      getWorker: () => {
        const availableWorker = workers.find(w => !w.busy);
        if (availableWorker) return availableWorker;
        
        // Wait for a worker to become available
        return new Promise(resolve => {
          const checkInterval = setInterval(() => {
            const worker = workers.find(w => !w.busy);
            if (worker) {
              clearInterval(checkInterval);
              resolve(worker);
            }
          }, 100);
        });
      }
    };
  }

  /**
   * Acquire migration lock
   */
  private async acquireMigrationLock(tenantId: string): Promise<void> {
    const existingLock = this.migrationLocks.get(tenantId);
    
    if (existingLock) {
      const lockAge = Date.now() - existingLock.getTime();
      if (lockAge < this.config.lockTimeout) {
        throw new Error(`Migration already in progress for tenant ${tenantId}`);
      }
      // Lock expired, remove it
      this.migrationLocks.delete(tenantId);
    }
    
    this.migrationLocks.set(tenantId, new Date());
  }

  /**
   * Release migration lock
   */
  private releaseMigrationLock(tenantId: string): void {
    this.migrationLocks.delete(tenantId);
  }

  /**
   * Get migration progress
   */
  getMigrationProgress(planId: string): MigrationProgress | null {
    const plan = this.activeMigrations.get(planId);
    if (!plan) return null;
    
    const totalRecords = plan.estimatedRecords;
    const migratedRecords = plan.entities.reduce((sum, e) => sum + e.migratedCount, 0);
    const verifiedRecords = plan.entities.reduce((sum, e) => sum + e.verifiedCount, 0);
    const failedRecords = plan.entities.filter(e => e.status === 'failed').length;
    
    const percentage = totalRecords > 0 ? (migratedRecords / totalRecords) * 100 : 0;
    
    // Estimate time remaining
    const elapsedTime = plan.startedAt ? Date.now() - plan.startedAt.getTime() : 0;
    const recordsPerMs = migratedRecords > 0 ? migratedRecords / elapsedTime : 0;
    const remainingRecords = totalRecords - migratedRecords;
    const estimatedTimeRemaining = recordsPerMs > 0 ? remainingRecords / recordsPerMs : 0;
    
    return {
      planId,
      totalRecords,
      migratedRecords,
      verifiedRecords,
      failedRecords,
      percentage,
      estimatedTimeRemaining,
      currentPhase: plan.status
    };
  }

  /**
   * Get all active migrations
   */
  getActiveMigrations(): MigrationPlan[] {
    return Array.from(this.activeMigrations.values());
  }

  /**
   * Cancel a migration
   */
  async cancelMigration(planId: string): Promise<void> {
    const plan = this.activeMigrations.get(planId);
    if (!plan) {
      throw new Error(`Migration plan ${planId} not found`);
    }
    
    if (plan.status === MigrationStatus.COMPLETED) {
      throw new Error('Cannot cancel completed migration');
    }
    
    // Rollback the migration
    await this.rollbackMigration(plan);
    
    // Remove from active migrations
    this.activeMigrations.delete(planId);
    
    this.emit('migrationCancelled', plan);
  }
}

export default ShardMigrationOrchestrator;