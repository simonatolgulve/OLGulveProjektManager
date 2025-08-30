#!/usr/bin/env node

/**
 * Tenant Data Migration Script
 * 
 * This script migrates tenant data between shards with zero-downtime approach:
 * 1. Validates source and target shards
 * 2. Creates tenant data snapshot
 * 3. Copies data to target shard
 * 4. Updates routing table
 * 5. Verifies data integrity
 * 6. Cleans up source data
 */

import { Pool } from 'pg';
import { createHash } from 'crypto';
import { performance } from 'perf_hooks';
import * as fs from 'fs/promises';
import * as path from 'path';

interface MigrationConfig {
  sourceShardId: number;
  targetShardId: number;
  tenantId: string;
  batchSize: number;
  verifyData: boolean;
  cleanupSource: boolean;
  dryRun: boolean;
  parallelTables: number;
}

interface TableMigrationInfo {
  tableName: string;
  tenantColumn: string;
  dependsOn: string[];
  recordCount: number;
  estimatedSize: number;
}

class TenantMigrator {
  private config: MigrationConfig;
  private sourcePools: Map<number, Pool> = new Map();
  private migrationLog: string[] = [];
  private startTime: number = 0;

  // Define table migration order and tenant relationships
  private readonly TABLE_MIGRATION_MAP: TableMigrationInfo[] = [
    {
      tableName: 'users',
      tenantColumn: 'email',
      dependsOn: [],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'roles',
      tenantColumn: 'none', // Global data
      dependsOn: [],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'user_role_assignments',
      tenantColumn: 'userId',
      dependsOn: ['users', 'roles'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'leads',
      tenantColumn: 'createdById',
      dependsOn: ['users'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'lead_status_history',
      tenantColumn: 'leadId',
      dependsOn: ['leads'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'sales_cases',
      tenantColumn: 'ownerId',
      dependsOn: ['users', 'leads'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'projects',
      tenantColumn: 'userId',
      dependsOn: ['users', 'sales_cases'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'documents',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'rooms',
      tenantColumn: 'projectId',
      dependsOn: ['projects', 'documents'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'room_specifications',
      tenantColumn: 'roomId',
      dependsOn: ['rooms'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'estimates',
      tenantColumn: 'projectId',
      dependsOn: ['projects', 'sales_cases'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'estimate_items',
      tenantColumn: 'estimateId',
      dependsOn: ['estimates'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'quotes',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'review_items',
      tenantColumn: 'assignedToId',
      dependsOn: ['projects', 'documents', 'rooms'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'change_orders',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'change_order_items',
      tenantColumn: 'changeOrderId',
      dependsOn: ['change_orders'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'qa_entries',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'qa_photos',
      tenantColumn: 'qaEntryId',
      dependsOn: ['qa_entries'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'qa_material_usage',
      tenantColumn: 'qaEntryId',
      dependsOn: ['qa_entries'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'qa_reports',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'time_entries',
      tenantColumn: 'userId',
      dependsOn: ['users', 'projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'time_imports',
      tenantColumn: 'uploadedById',
      dependsOn: ['users'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'floor_codes',
      tenantColumn: 'projectId',
      dependsOn: ['projects'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'floor_code_components',
      tenantColumn: 'floorCodeId',
      dependsOn: ['floor_codes'],
      recordCount: 0,
      estimatedSize: 0
    },
    {
      tableName: 'floor_code_calculations',
      tenantColumn: 'floorCodeId',
      dependsOn: ['floor_codes'],
      recordCount: 0,
      estimatedSize: 0
    }
  ];

  constructor(config: MigrationConfig) {
    this.config = config;
    this.startTime = performance.now();
  }

  async migrate(): Promise<boolean> {
    try {
      this.log(`🚀 Starting tenant migration: ${this.config.tenantId}`);
      this.log(`📊 Source: shard_${this.config.sourceShardId} → Target: shard_${this.config.targetShardId}`);
      
      if (this.config.dryRun) {
        this.log('🔍 DRY RUN MODE - No actual data will be moved');
      }

      // Step 1: Initialize connections
      await this.initializeConnections();

      // Step 2: Validate migration preconditions
      await this.validateMigration();

      // Step 3: Analyze tenant data
      await this.analyzeTenantData();

      // Step 4: Create migration plan
      const migrationPlan = await this.createMigrationPlan();

      // Step 5: Execute migration
      if (!this.config.dryRun) {
        await this.executeMigration(migrationPlan);

        // Step 6: Update routing table
        await this.updateRoutingTable();

        // Step 7: Verify data integrity
        if (this.config.verifyData) {
          await this.verifyDataIntegrity();
        }

        // Step 8: Cleanup source data
        if (this.config.cleanupSource) {
          await this.cleanupSourceData();
        }
      }

      // Step 9: Generate migration report
      await this.generateMigrationReport();

      this.log(`✅ Migration completed successfully in ${this.getElapsedTime()}ms`);
      return true;

    } catch (error) {
      this.log(`❌ Migration failed: ${error.message}`);
      console.error('Migration error:', error);
      
      // Attempt rollback if not dry run
      if (!this.config.dryRun) {
        await this.rollbackMigration();
      }
      
      return false;
    } finally {
      await this.cleanup();
    }
  }

  private async initializeConnections(): Promise<void> {
    this.log('🔌 Initializing database connections...');

    const shardIds = [this.config.sourceShardId, this.config.targetShardId];
    
    for (const shardId of shardIds) {
      const pool = new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: `olgulve_shard_${shardId}`,
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
      });

      // Test connection
      await pool.query('SELECT 1');
      this.sourcePools.set(shardId, pool);
      this.log(`✅ Connected to shard_${shardId}`);
    }
  }

  private async validateMigration(): Promise<void> {
    this.log('🔍 Validating migration preconditions...');

    // Check if tenant exists on source shard
    const sourcePool = this.sourcePools.get(this.config.sourceShardId)!;
    const tenantDomain = this.extractTenantDomain(this.config.tenantId);
    
    const tenantCheck = await sourcePool.query(
      'SELECT COUNT(*) as count FROM users WHERE email LIKE $1',
      [`%@${tenantDomain}`]
    );

    if (parseInt(tenantCheck.rows[0].count) === 0) {
      throw new Error(`Tenant ${this.config.tenantId} not found on source shard`);
    }

    // Check if tenant already exists on target shard
    const targetPool = this.sourcePools.get(this.config.targetShardId)!;
    const targetCheck = await targetPool.query(
      'SELECT COUNT(*) as count FROM users WHERE email LIKE $1',
      [`%@${tenantDomain}`]
    );

    if (parseInt(targetCheck.rows[0].count) > 0) {
      throw new Error(`Tenant ${this.config.tenantId} already exists on target shard`);
    }

    // Validate shard health
    await this.validateShardHealth();

    this.log('✅ Migration validation passed');
  }

  private async validateShardHealth(): Promise<void> {
    const shardIds = [this.config.sourceShardId, this.config.targetShardId];
    
    for (const shardId of shardIds) {
      const pool = this.sourcePools.get(shardId)!;
      
      // Check connection count
      const connResult = await pool.query(`
        SELECT count(*) as connections 
        FROM pg_stat_activity 
        WHERE datname = current_database()
      `);
      
      const connections = parseInt(connResult.rows[0].connections);
      if (connections > 80) {
        this.log(`⚠️  Warning: High connection count on shard_${shardId}: ${connections}`);
      }

      // Check for long-running transactions
      const lockResult = await pool.query(`
        SELECT count(*) as locks 
        FROM pg_stat_activity 
        WHERE state = 'active' 
        AND now() - query_start > interval '5 minutes'
      `);

      const locks = parseInt(lockResult.rows[0].locks);
      if (locks > 0) {
        this.log(`⚠️  Warning: ${locks} long-running queries on shard_${shardId}`);
      }
    }
  }

  private async analyzeTenantData(): Promise<void> {
    this.log('📊 Analyzing tenant data...');

    const sourcePool = this.sourcePools.get(this.config.sourceShardId)!;
    const tenantDomain = this.extractTenantDomain(this.config.tenantId);

    let totalRecords = 0;
    let totalSizeBytes = 0;

    for (const table of this.TABLE_MIGRATION_MAP) {
      const query = this.buildTenantCountQuery(table.tableName, table.tenantColumn, tenantDomain);
      const result = await sourcePool.query(query);
      
      table.recordCount = parseInt(result.rows[0].count || '0');
      table.estimatedSize = table.recordCount * this.estimateRecordSize(table.tableName);
      
      totalRecords += table.recordCount;
      totalSizeBytes += table.estimatedSize;

      if (table.recordCount > 0) {
        this.log(`  📋 ${table.tableName}: ${table.recordCount} records (~${this.formatBytes(table.estimatedSize)})`);
      }
    }

    this.log(`📈 Total tenant data: ${totalRecords} records (~${this.formatBytes(totalSizeBytes)})`);
  }

  private buildTenantCountQuery(tableName: string, tenantColumn: string, tenantDomain: string): string {
    switch (tenantColumn) {
      case 'email':
        return `SELECT COUNT(*) as count FROM ${tableName} WHERE email LIKE '%@${tenantDomain}'`;
      
      case 'userId':
      case 'createdById':
      case 'assignedToId':
      case 'ownerId':
      case 'uploadedById':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT id FROM users WHERE email LIKE '%@${tenantDomain}'
          )
        `;
      
      case 'projectId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT p.id FROM projects p
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;
      
      case 'leadId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT l.id FROM leads l
            JOIN users u ON COALESCE(l."assignedToId", l."createdById") = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'roomId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT r.id FROM rooms r
            JOIN projects p ON r."projectId" = p.id
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'estimateId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT e.id FROM estimates e
            JOIN projects p ON e."projectId" = p.id
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'changeOrderId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT co.id FROM change_orders co
            JOIN projects p ON co."projectId" = p.id
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'qaEntryId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT qa.id FROM qa_entries qa
            JOIN projects p ON qa."projectId" = p.id
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'floorCodeId':
        return `
          SELECT COUNT(*) as count FROM ${tableName} 
          WHERE ${tenantColumn} IN (
            SELECT fc.id FROM floor_codes fc
            JOIN projects p ON fc."projectId" = p.id
            JOIN users u ON p."userId" = u.id
            WHERE u.email LIKE '%@${tenantDomain}'
          )
        `;

      case 'none':
        return `SELECT 0 as count`; // Skip global tables

      default:
        return `SELECT COUNT(*) as count FROM ${tableName}`;
    }
  }

  private estimateRecordSize(tableName: string): number {
    // Rough estimates in bytes based on table structure
    const sizeEstimates: Record<string, number> = {
      users: 500,
      projects: 800,
      leads: 600,
      documents: 1000,
      estimates: 400,
      estimate_items: 200,
      time_entries: 300,
      qa_entries: 600,
      qa_photos: 2000,
      rooms: 400,
      room_specifications: 300,
      quotes: 500,
      review_items: 800,
      change_orders: 600,
      change_order_items: 200,
      floor_codes: 400,
      floor_code_components: 300,
      floor_code_calculations: 250
    };

    return sizeEstimates[tableName] || 300;
  }

  private async createMigrationPlan(): Promise<TableMigrationInfo[]> {
    this.log('📋 Creating migration execution plan...');

    // Filter tables with data and sort by dependencies
    const tablesWithData = this.TABLE_MIGRATION_MAP.filter(t => t.recordCount > 0);
    
    // Estimate total time
    const totalRecords = tablesWithData.reduce((sum, t) => sum + t.recordCount, 0);
    const estimatedMinutes = Math.ceil(totalRecords / (this.config.batchSize * 60)); // Assume 1 batch per second
    
    this.log(`📅 Estimated migration time: ${estimatedMinutes} minutes`);
    this.log(`🔄 Migration order:`);
    
    tablesWithData.forEach((table, index) => {
      this.log(`  ${index + 1}. ${table.tableName} (${table.recordCount} records)`);
    });

    return tablesWithData;
  }

  private async executeMigration(plan: TableMigrationInfo[]): Promise<void> {
    this.log('🔄 Executing migration...');

    const sourcePool = this.sourcePools.get(this.config.sourceShardId)!;
    const targetPool = this.sourcePools.get(this.config.targetShardId)!;
    const tenantDomain = this.extractTenantDomain(this.config.tenantId);

    // Start transaction on target
    await targetPool.query('BEGIN');

    try {
      for (const table of plan) {
        await this.migrateTable(sourcePool, targetPool, table, tenantDomain);
      }

      await targetPool.query('COMMIT');
      this.log('✅ All table migrations completed successfully');

    } catch (error) {
      await targetPool.query('ROLLBACK');
      throw new Error(`Migration failed during table migration: ${error.message}`);
    }
  }

  private async migrateTable(
    sourcePool: Pool,
    targetPool: Pool,
    table: TableMigrationInfo,
    tenantDomain: string
  ): Promise<void> {
    this.log(`📦 Migrating ${table.tableName}...`);

    const selectQuery = this.buildTenantSelectQuery(table.tableName, table.tenantColumn, tenantDomain);
    let offset = 0;
    let totalMigrated = 0;

    while (true) {
      const batchQuery = `${selectQuery} LIMIT ${this.config.batchSize} OFFSET ${offset}`;
      const result = await sourcePool.query(batchQuery);

      if (result.rows.length === 0) {
        break;
      }

      // Batch insert into target
      if (result.rows.length > 0) {
        await this.bulkInsert(targetPool, table.tableName, result.rows);
        totalMigrated += result.rows.length;
        
        this.log(`  ✅ Migrated ${totalMigrated}/${table.recordCount} records from ${table.tableName}`);
      }

      offset += this.config.batchSize;

      // Small delay to prevent overwhelming the database
      await this.sleep(10);
    }

    this.log(`✅ Completed ${table.tableName}: ${totalMigrated} records migrated`);
  }

  private buildTenantSelectQuery(tableName: string, tenantColumn: string, tenantDomain: string): string {
    // Build select query based on tenant column type
    const baseQuery = `SELECT * FROM ${tableName}`;
    const whereClause = this.buildTenantWhereClause(tableName, tenantColumn, tenantDomain);
    
    if (whereClause === '') {
      return baseQuery; // Global table
    }
    
    return `${baseQuery} WHERE ${whereClause} ORDER BY created_at`;
  }

  private buildTenantWhereClause(tableName: string, tenantColumn: string, tenantDomain: string): string {
    // Same logic as count query but for WHERE clause
    switch (tenantColumn) {
      case 'email':
        return `email LIKE '%@${tenantDomain}'`;
      
      case 'userId':
      case 'createdById':
      case 'assignedToId':
      case 'ownerId':
      case 'uploadedById':
        return `${tenantColumn} IN (SELECT id FROM users WHERE email LIKE '%@${tenantDomain}')`;
      
      case 'projectId':
        return `${tenantColumn} IN (
          SELECT p.id FROM projects p
          JOIN users u ON p."userId" = u.id
          WHERE u.email LIKE '%@${tenantDomain}'
        )`;

      case 'none':
        return ''; // Global table

      default:
        return '1=1'; // Fallback
    }
  }

  private async bulkInsert(pool: Pool, tableName: string, rows: any[]): Promise<void> {
    if (rows.length === 0) return;

    // Get column names from first row
    const columns = Object.keys(rows[0]);
    const columnNames = columns.map(col => `"${col}"`).join(', ');
    
    // Build values placeholder
    const placeholders = rows.map((_, rowIndex) => {
      const rowPlaceholders = columns.map((_, colIndex) => 
        `$${rowIndex * columns.length + colIndex + 1}`
      ).join(', ');
      return `(${rowPlaceholders})`;
    }).join(', ');

    // Flatten values array
    const values: any[] = [];
    rows.forEach(row => {
      columns.forEach(col => {
        values.push(row[col]);
      });
    });

    const query = `
      INSERT INTO ${tableName} (${columnNames})
      VALUES ${placeholders}
      ON CONFLICT DO NOTHING
    `;

    await pool.query(query, values);
  }

  private async updateRoutingTable(): Promise<void> {
    this.log('🔄 Updating routing table...');

    // Connect to main database for routing table update
    const mainPool = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      database: process.env.DATABASE_NAME || 'olgulve_db',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
    });

    try {
      await mainPool.query(`
        UPDATE shard_routing_metadata 
        SET shard_id = $1, 
            shard_name = $2, 
            updated_at = NOW(),
            migration_status = 'active'
        WHERE tenant_id = $3
      `, [
        this.config.targetShardId,
        `olgulve_shard_${this.config.targetShardId}`,
        this.config.tenantId
      ]);

      this.log('✅ Routing table updated successfully');
    } finally {
      await mainPool.end();
    }
  }

  private async verifyDataIntegrity(): Promise<void> {
    this.log('🔍 Verifying data integrity...');

    const sourcePool = this.sourcePools.get(this.config.sourceShardId)!;
    const targetPool = this.sourcePools.get(this.config.targetShardId)!;
    const tenantDomain = this.extractTenantDomain(this.config.tenantId);

    let allVerified = true;

    for (const table of this.TABLE_MIGRATION_MAP.filter(t => t.recordCount > 0)) {
      const sourceCountQuery = this.buildTenantCountQuery(table.tableName, table.tenantColumn, tenantDomain);
      const targetCountQuery = sourceCountQuery; // Same query

      const [sourceResult, targetResult] = await Promise.all([
        sourcePool.query(sourceCountQuery),
        targetPool.query(targetCountQuery)
      ]);

      const sourceCount = parseInt(sourceResult.rows[0].count);
      const targetCount = parseInt(targetResult.rows[0].count);

      if (sourceCount !== targetCount) {
        this.log(`❌ Data mismatch in ${table.tableName}: source=${sourceCount}, target=${targetCount}`);
        allVerified = false;
      } else {
        this.log(`✅ ${table.tableName}: ${targetCount} records verified`);
      }
    }

    if (!allVerified) {
      throw new Error('Data integrity verification failed');
    }

    this.log('✅ Data integrity verification passed');
  }

  private async cleanupSourceData(): Promise<void> {
    this.log('🧹 Cleaning up source data...');

    const sourcePool = this.sourcePools.get(this.config.sourceShardId)!;
    const tenantDomain = this.extractTenantDomain(this.config.tenantId);

    await sourcePool.query('BEGIN');

    try {
      // Delete in reverse dependency order
      const reversePlan = [...this.TABLE_MIGRATION_MAP].reverse().filter(t => t.recordCount > 0);

      for (const table of reversePlan) {
        const whereClause = this.buildTenantWhereClause(table.tableName, table.tenantColumn, tenantDomain);
        
        if (whereClause !== '') {
          const deleteQuery = `DELETE FROM ${table.tableName} WHERE ${whereClause}`;
          const result = await sourcePool.query(deleteQuery);
          this.log(`🗑️  Deleted ${result.rowCount} records from ${table.tableName}`);
        }
      }

      await sourcePool.query('COMMIT');
      this.log('✅ Source data cleanup completed');

    } catch (error) {
      await sourcePool.query('ROLLBACK');
      throw new Error(`Source cleanup failed: ${error.message}`);
    }
  }

  private async rollbackMigration(): Promise<void> {
    this.log('↩️  Attempting migration rollback...');

    try {
      const targetPool = this.sourcePools.get(this.config.targetShardId)!;
      const tenantDomain = this.extractTenantDomain(this.config.tenantId);

      await targetPool.query('BEGIN');

      // Delete migrated data in reverse order
      const reversePlan = [...this.TABLE_MIGRATION_MAP].reverse().filter(t => t.recordCount > 0);

      for (const table of reversePlan) {
        const whereClause = this.buildTenantWhereClause(table.tableName, table.tenantColumn, tenantDomain);
        
        if (whereClause !== '') {
          const deleteQuery = `DELETE FROM ${table.tableName} WHERE ${whereClause}`;
          await targetPool.query(deleteQuery);
        }
      }

      await targetPool.query('COMMIT');
      this.log('✅ Migration rollback completed');

    } catch (error) {
      this.log(`❌ Rollback failed: ${error.message}`);
    }
  }

  private async generateMigrationReport(): Promise<void> {
    const reportPath = path.join(__dirname, `migration-report-${this.config.tenantId}-${Date.now()}.txt`);
    const report = this.migrationLog.join('\n');
    
    await fs.writeFile(reportPath, report);
    this.log(`📄 Migration report saved to: ${reportPath}`);
  }

  private async cleanup(): Promise<void> {
    for (const pool of this.sourcePools.values()) {
      await pool.end();
    }
  }

  private extractTenantDomain(tenantId: string): string {
    // Assuming tenantId is in format "tenant_domain" or just "domain"
    return tenantId.replace(/^tenant_/, '');
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  private getElapsedTime(): number {
    return Math.round(performance.now() - this.startTime);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private log(message: string): void {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message}`;
    console.log(logMessage);
    this.migrationLog.push(logMessage);
  }
}

// CLI Interface
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  
  if (args.length < 3) {
    console.log(`
Usage: node migrate-tenant-data.ts <tenantId> <sourceShardId> <targetShardId> [options]

Options:
  --batch-size <size>     Number of records per batch (default: 1000)
  --verify               Verify data integrity after migration
  --cleanup              Remove source data after successful migration
  --dry-run              Show what would be migrated without moving data
  --parallel <count>     Number of parallel table migrations (default: 1)

Examples:
  # Migrate tenant from shard 0 to shard 1
  node migrate-tenant-data.ts company.com 0 1 --verify --cleanup

  # Dry run to see what would be migrated
  node migrate-tenant-data.ts company.com 0 1 --dry-run
`);
    process.exit(1);
  }

  const config: MigrationConfig = {
    tenantId: args[0],
    sourceShardId: parseInt(args[1]),
    targetShardId: parseInt(args[2]),
    batchSize: 1000,
    verifyData: false,
    cleanupSource: false,
    dryRun: false,
    parallelTables: 1
  };

  // Parse options
  for (let i = 3; i < args.length; i++) {
    switch (args[i]) {
      case '--batch-size':
        config.batchSize = parseInt(args[++i]);
        break;
      case '--verify':
        config.verifyData = true;
        break;
      case '--cleanup':
        config.cleanupSource = true;
        break;
      case '--dry-run':
        config.dryRun = true;
        break;
      case '--parallel':
        config.parallelTables = parseInt(args[++i]);
        break;
    }
  }

  const migrator = new TenantMigrator(config);
  const success = await migrator.migrate();
  
  process.exit(success ? 0 : 1);
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
}

export { TenantMigrator, MigrationConfig };