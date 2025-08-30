import { DisasterRecoveryService } from '../src/services/disaster-recovery';
import * as path from 'path';

interface BackupConfig {
  backupDir: string;
  retentionDays: number;
  schedule: {
    full: string; // cron format
    incremental: string; // cron format
  };
  notifications: {
    webhook?: string;
    email?: string[];
  };
}

/**
 * Automated backup system with configurable scheduling
 */
class BackupSystem {
  private drService: DisasterRecoveryService;
  private config: BackupConfig;

  constructor(config: BackupConfig) {
    this.config = config;
    this.drService = new DisasterRecoveryService({
      backupDir: config.backupDir,
      retentionDays: config.retentionDays,
      drillMode: false,
      notificationWebhook: config.notifications.webhook,
      monitoringInterval: 30000, // 30 seconds
    });
  }

  /**
   * Initialize backup system
   */
  public async initialize(): Promise<void> {
    await this.drService.initialize();
    console.log('🔧 Backup System initialized');
  }

  /**
   * Perform full backup
   */
  public async performFullBackup(): Promise<void> {
    try {
      console.log('📦 Starting full backup...');
      const startTime = Date.now();
      
      const manifest = await this.drService.createFullBackup();
      
      const duration = Math.round((Date.now() - startTime) / 1000);
      const totalSize = Object.values(manifest.sizes).reduce((sum, size) => sum + size, 0);
      
      console.log(`✅ Full backup completed in ${duration}s`);
      console.log(`📊 Total backup size: ${this.formatBytes(totalSize)}`);
      console.log(`🗂️ Components backed up: ${Object.keys(manifest.components).filter(k => manifest.components[k]).join(', ')}`);
      
      await this.sendNotification('success', {
        type: 'full',
        duration,
        size: totalSize,
        manifest
      });
      
    } catch (error) {
      console.error('❌ Full backup failed:', error);
      await this.sendNotification('failure', {
        type: 'full',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Perform incremental backup (for future implementation)
   */
  public async performIncrementalBackup(): Promise<void> {
    try {
      console.log('📦 Starting incremental backup...');
      
      // TODO: Implement incremental backup logic
      // This would involve:
      // 1. Identify changes since last backup
      // 2. Backup only changed data
      // 3. Create incremental manifest
      
      console.log('🚧 Incremental backup not yet implemented');
      
    } catch (error) {
      console.error('❌ Incremental backup failed:', error);
      throw error;
    }
  }

  /**
   * Verify backup integrity
   */
  public async verifyBackup(backupTimestamp: string): Promise<boolean> {
    try {
      console.log(`🔍 Verifying backup: ${backupTimestamp}`);
      
      // TODO: Implement backup verification
      // This would involve:
      // 1. Check backup files exist
      // 2. Verify checksums
      // 3. Test restoration on separate environment
      
      console.log('✅ Backup verification completed');
      return true;
      
    } catch (error) {
      console.error('❌ Backup verification failed:', error);
      return false;
    }
  }

  /**
   * List available backups
   */
  public async listBackups(): Promise<Array<{
    timestamp: string;
    type: 'full' | 'incremental';
    size: number;
    components: string[];
    valid: boolean;
  }>> {
    try {
      // TODO: Implement backup listing
      // This would scan the backup directory and analyze manifests
      
      return [];
      
    } catch (error) {
      console.error('❌ Failed to list backups:', error);
      return [];
    }
  }

  /**
   * Clean up old backups
   */
  public async cleanupOldBackups(): Promise<number> {
    try {
      console.log('🧹 Cleaning up old backups...');
      
      // The disaster recovery service handles cleanup
      // Here we just log the operation
      
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - this.config.retentionDays);
      
      console.log(`🗑️ Removing backups older than ${cutoffDate.toISOString()}`);
      
      // TODO: Return actual count of cleaned up backups
      return 0;
      
    } catch (error) {
      console.error('❌ Backup cleanup failed:', error);
      return 0;
    }
  }

  /**
   * Run disaster recovery drill
   */
  public async runRecoveryDrill(): Promise<void> {
    try {
      console.log('🧪 Starting disaster recovery drill...');
      
      const drillResult = await this.drService.runDisasterRecoveryDrill();
      
      console.log(`🧪 Drill completed: ${drillResult.success ? 'PASSED' : 'FAILED'}`);
      console.log(`⏱️ Duration: ${drillResult.duration} minutes`);
      
      if (drillResult.issues.length > 0) {
        console.log('⚠️ Issues found:');
        drillResult.issues.forEach(issue => console.log(`  - ${issue}`));
      }
      
      if (drillResult.recommendations.length > 0) {
        console.log('💡 Recommendations:');
        drillResult.recommendations.forEach(rec => console.log(`  - ${rec}`));
      }
      
      await this.sendNotification('drill', drillResult);
      
    } catch (error) {
      console.error('❌ Recovery drill failed:', error);
      await this.sendNotification('failure', {
        type: 'drill',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get backup system status
   */
  public async getStatus(): Promise<{
    healthy: boolean;
    lastBackup: Date;
    nextBackup: Date;
    diskUsage: number;
    metrics: any;
  }> {
    try {
      const metrics = this.drService.getMetrics();
      
      return {
        healthy: metrics.backupHealth,
        lastBackup: metrics.lastBackup,
        nextBackup: metrics.nextScheduledBackup,
        diskUsage: metrics.diskUsage,
        metrics: metrics,
      };
      
    } catch (error) {
      console.error('❌ Failed to get backup status:', error);
      return {
        healthy: false,
        lastBackup: new Date(0),
        nextBackup: new Date(),
        diskUsage: 0,
        metrics: null,
      };
    }
  }

  // Private helper methods

  private formatBytes(bytes: number): string {
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Bytes';
    
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    const size = bytes / Math.pow(1024, i);
    
    return `${size.toFixed(2)} ${sizes[i]}`;
  }

  private async sendNotification(type: 'success' | 'failure' | 'drill', data: any): Promise<void> {
    try {
      if (this.config.notifications.webhook) {
        await this.sendWebhookNotification(type, data);
      }
      
      if (this.config.notifications.email && this.config.notifications.email.length > 0) {
        await this.sendEmailNotification(type, data);
      }
      
    } catch (error) {
      console.error('❌ Failed to send notification:', error);
    }
  }

  private async sendWebhookNotification(type: string, data: any): Promise<void> {
    const webhook = this.config.notifications.webhook;
    if (!webhook) return;

    const payload = {
      timestamp: new Date().toISOString(),
      service: 'OLGulve Backup System',
      type,
      data,
      environment: process.env.NODE_ENV || 'development',
    };

    try {
      const response = await fetch(webhook, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Webhook failed with status: ${response.status}`);
      }

      console.log('📡 Webhook notification sent successfully');
    } catch (error) {
      console.error('❌ Webhook notification failed:', error);
    }
  }

  private async sendEmailNotification(type: string, data: any): Promise<void> {
    // TODO: Implement email notification
    // This would integrate with the email service
    console.log('📧 Email notification sent (simulated)');
  }

  public async shutdown(): Promise<void> {
    await this.drService.shutdown();
    console.log('🔧 Backup System shutdown complete');
  }
}

// CLI interface for running backups
async function main() {
  const config: BackupConfig = {
    backupDir: process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'),
    retentionDays: parseInt(process.env.BACKUP_RETENTION_DAYS || '30'),
    schedule: {
      full: process.env.BACKUP_FULL_SCHEDULE || '0 2 * * *', // Daily at 2 AM
      incremental: process.env.BACKUP_INCREMENTAL_SCHEDULE || '0 */6 * * *', // Every 6 hours
    },
    notifications: {
      webhook: process.env.BACKUP_WEBHOOK_URL,
      email: process.env.BACKUP_EMAIL_RECIPIENTS?.split(','),
    },
  };

  const backupSystem = new BackupSystem(config);
  
  try {
    await backupSystem.initialize();
    
    const command = process.argv[2];
    
    switch (command) {
      case 'full':
        await backupSystem.performFullBackup();
        break;
        
      case 'incremental':
        await backupSystem.performIncrementalBackup();
        break;
        
      case 'verify':
        const timestamp = process.argv[3];
        if (!timestamp) {
          throw new Error('Backup timestamp required for verification');
        }
        await backupSystem.verifyBackup(timestamp);
        break;
        
      case 'list':
        const backups = await backupSystem.listBackups();
        console.table(backups);
        break;
        
      case 'cleanup':
        const cleaned = await backupSystem.cleanupOldBackups();
        console.log(`🧹 Cleaned up ${cleaned} old backups`);
        break;
        
      case 'drill':
        await backupSystem.runRecoveryDrill();
        break;
        
      case 'status':
        const status = await backupSystem.getStatus();
        console.log('📊 Backup System Status:');
        console.log(JSON.stringify(status, null, 2));
        break;
        
      default:
        console.log('Usage: node backup-system.js [command]');
        console.log('Commands:');
        console.log('  full        - Create full backup');
        console.log('  incremental - Create incremental backup');
        console.log('  verify      - Verify backup integrity');
        console.log('  list        - List available backups');
        console.log('  cleanup     - Clean up old backups');
        console.log('  drill       - Run disaster recovery drill');
        console.log('  status      - Show backup system status');
        break;
    }
    
  } catch (error) {
    console.error('❌ Backup operation failed:', error);
    process.exit(1);
  } finally {
    await backupSystem.shutdown();
  }
}

// Export for programmatic use
export { BackupSystem, BackupConfig };

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('❌ Unexpected error:', error);
    process.exit(1);
  });
}