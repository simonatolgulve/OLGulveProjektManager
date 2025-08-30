import * as cron from 'node-cron';
import { jobManager } from './job-manager';
import { cache } from '../lib/redis';
import { prisma } from '../lib/prisma';

interface ScheduledJob {
  name: string;
  schedule: string;
  task: cron.ScheduledTask;
  lastRun?: Date;
  nextRun?: Date;
  enabled: boolean;
}

export class CronSchedulerService {
  private static instance: CronSchedulerService;
  private scheduledJobs: Map<string, ScheduledJob> = new Map();

  public static getInstance(): CronSchedulerService {
    if (!CronSchedulerService.instance) {
      CronSchedulerService.instance = new CronSchedulerService();
    }
    return CronSchedulerService.instance;
  }

  constructor() {
    this.setupDefaultSchedules();
  }

  private setupDefaultSchedules(): void {
    console.log('⏰ Setting up default cron schedules...');

    // Cleanup temporary files - daily at 2:00 AM
    this.scheduleJob(
      'cleanup-temp-files',
      '0 2 * * *',
      async () => {
        console.log('🧹 Running scheduled temp file cleanup...');
        await jobManager.scheduleMaintenanceJob('cleanup_temp');
      },
      true
    );

    // Cleanup old jobs - weekly on Sunday at 3:00 AM
    this.scheduleJob(
      'cleanup-old-jobs',
      '0 3 * * 0',
      async () => {
        console.log('🧹 Running scheduled old jobs cleanup...');
        await jobManager.scheduleMaintenanceJob('cleanup_jobs');
      },
      true
    );

    // Health check - every 30 minutes
    this.scheduleJob(
      'health-check',
      '*/30 * * * *',
      async () => {
        console.log('🏥 Running scheduled health check...');
        await jobManager.scheduleMaintenanceJob('health_check');
      },
      true
    );

    // Data backup - daily at 1:00 AM
    this.scheduleJob(
      'data-backup',
      '0 1 * * *',
      async () => {
        console.log('💾 Running scheduled data backup...');
        await jobManager.scheduleMaintenanceJob('backup');
      },
      true
    );

    // Process pending AI analysis - every 10 minutes
    this.scheduleJob(
      'process-pending-ai',
      '*/10 * * * *',
      async () => {
        await this.processPendingAIAnalysis();
      },
      true
    );

    // Generate scheduled reports - daily at 8:00 AM
    this.scheduleJob(
      'generate-daily-reports',
      '0 8 * * *',
      async () => {
        await this.generateDailyReports();
      },
      true
    );

    // Send digest notifications - daily at 9:00 AM
    this.scheduleJob(
      'send-digest-notifications',
      '0 9 * * 1-5', // Monday to Friday
      async () => {
        await this.sendDigestNotifications();
      },
      true
    );

    // Cache warm-up - every hour
    this.scheduleJob(
      'cache-warmup',
      '0 * * * *',
      async () => {
        await this.warmUpCache();
      },
      true
    );

    // Database maintenance - weekly on Saturday at 4:00 AM
    this.scheduleJob(
      'database-maintenance',
      '0 4 * * 6',
      async () => {
        await this.performDatabaseMaintenance();
      },
      true
    );

    console.log(`✅ ${this.scheduledJobs.size} cron jobs scheduled`);
  }

  public scheduleJob(
    name: string,
    schedule: string,
    taskFunction: () => Promise<void>,
    enabled: boolean = true
  ): void {
    try {
      // Validate cron expression
      if (!cron.validate(schedule)) {
        throw new Error(`Invalid cron expression: ${schedule}`);
      }

      // Remove existing job if it exists
      if (this.scheduledJobs.has(name)) {
        this.removeJob(name);
      }

      // Create scheduled task
      const task = cron.schedule(schedule, async () => {
        try {
          console.log(`📅 Executing scheduled job: ${name}`);
          const startTime = Date.now();
          
          await taskFunction();
          
          const duration = Date.now() - startTime;
          console.log(`✅ Scheduled job completed: ${name} (${duration}ms)`);
          
          // Update job statistics
          const jobInfo = this.scheduledJobs.get(name);
          if (jobInfo) {
            jobInfo.lastRun = new Date();
            // Store job execution statistics
            await cache.setJSON(`cron:stats:${name}`, {
              lastRun: jobInfo.lastRun.toISOString(),
              duration,
              success: true
            }, 86400); // 24 hours TTL
          }
        } catch (error) {
          console.error(`❌ Scheduled job failed: ${name}`, error);
          
          // Store error statistics
          await cache.setJSON(`cron:stats:${name}`, {
            lastRun: new Date().toISOString(),
            error: error instanceof Error ? error.message : 'Unknown error',
            success: false
          }, 86400);
        }
      }, {
        scheduled: enabled,
        timezone: 'UTC'
      });

      // Store job information
      this.scheduledJobs.set(name, {
        name,
        schedule,
        task,
        enabled
      });

      console.log(`📅 Scheduled job registered: ${name} (${schedule}) - ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      console.error(`❌ Failed to schedule job ${name}:`, error);
    }
  }

  public removeJob(name: string): boolean {
    try {
      const jobInfo = this.scheduledJobs.get(name);
      if (jobInfo) {
        jobInfo.task.stop();
        // Note: destroy() method doesn't exist on ScheduledTask in node-cron v3
        // The task will be garbage collected after stop()
        this.scheduledJobs.delete(name);
        console.log(`🗑️ Scheduled job removed: ${name}`);
        return true;
      }
      return false;
    } catch (error) {
      console.error(`❌ Failed to remove job ${name}:`, error);
      return false;
    }
  }

  public enableJob(name: string): boolean {
    try {
      const jobInfo = this.scheduledJobs.get(name);
      if (jobInfo) {
        jobInfo.task.start();
        jobInfo.enabled = true;
        console.log(`▶️ Scheduled job enabled: ${name}`);
        return true;
      }
      return false;
    } catch (error) {
      console.error(`❌ Failed to enable job ${name}:`, error);
      return false;
    }
  }

  public disableJob(name: string): boolean {
    try {
      const jobInfo = this.scheduledJobs.get(name);
      if (jobInfo) {
        jobInfo.task.stop();
        jobInfo.enabled = false;
        console.log(`⏸️ Scheduled job disabled: ${name}`);
        return true;
      }
      return false;
    } catch (error) {
      console.error(`❌ Failed to disable job ${name}:`, error);
      return false;
    }
  }

  public async getJobStatus(name: string): Promise<any> {
    try {
      const jobInfo = this.scheduledJobs.get(name);
      if (!jobInfo) {
        return { error: 'Job not found' };
      }

      const stats = await cache.getJSON(`cron:stats:${name}`) as any;
      
      return {
        name: jobInfo.name,
        schedule: jobInfo.schedule,
        enabled: jobInfo.enabled,
        lastRun: stats?.lastRun || null,
        duration: stats?.duration || null,
        success: stats?.success !== false,
        error: stats?.error || null
      };
    } catch (error) {
      console.error(`Error getting job status for ${name}:`, error);
      return { error: 'Failed to get job status' };
    }
  }

  public getAllJobStatuses(): Promise<any[]> {
    const statusPromises = Array.from(this.scheduledJobs.keys()).map(
      jobName => this.getJobStatus(jobName)
    );
    
    return Promise.all(statusPromises);
  }

  // Specialized job functions

  private async processPendingAIAnalysis(): Promise<void> {
    try {
      // Find documents that need AI analysis
      const pendingDocuments = await prisma.document.findMany({
        where: {
          status: 'PENDING',
          // Add condition to check if AI analysis is needed
        },
        take: 5 // Process max 5 at a time
      });

      for (const document of pendingDocuments) {
        try {
          await jobManager.processDocument(
            document.id,
            document.projectId || '',
            'system', // No userId in Document model, using system user
            document.filename,
            { aiAnalysis: true }
          );
        } catch (error) {
          console.error(`Failed to queue AI analysis for document ${document.id}:`, error);
        }
      }

      console.log(`📋 Queued AI analysis for ${pendingDocuments.length} documents`);
    } catch (error) {
      console.error('Error processing pending AI analysis:', error);
    }
  }

  private async generateDailyReports(): Promise<void> {
    try {
      // Find projects that need daily reports
      const projects = await prisma.project.findMany({
        where: {
          status: 'IN_PROGRESS',
          // Add condition for projects that need reports
        }
      });

      for (const project of projects) {
        try {
          await jobManager.generatePDF(
            'report',
            project.id,
            project.id,
            'system', // System user ID
            { type: 'daily_report', date: new Date().toISOString().split('T')[0] }
          );
        } catch (error) {
          console.error(`Failed to generate daily report for project ${project.id}:`, error);
        }
      }

      console.log(`📊 Queued daily reports for ${projects.length} projects`);
    } catch (error) {
      console.error('Error generating daily reports:', error);
    }
  }

  private async sendDigestNotifications(): Promise<void> {
    try {
      // Find users who should receive digest notifications
      const users = await prisma.user.findMany({
        where: {
          // Add condition for active users who want digest notifications
        }
      });

      const notifications = users.map(user => ({
        type: 'email' as const,
        recipient: user.email || '',
        subject: 'Daily Project Digest',
        message: 'Your daily project digest is ready.',
        metadata: {
          userId: user.id,
          type: 'digest',
          date: new Date().toISOString().split('T')[0]
        }
      }));

      if (notifications.length > 0) {
        await jobManager.sendBulkNotifications(notifications);
        console.log(`📧 Queued digest notifications for ${notifications.length} users`);
      }
    } catch (error) {
      console.error('Error sending digest notifications:', error);
    }
  }

  private async warmUpCache(): Promise<void> {
    try {
      console.log('🔥 Warming up cache...');
      
      // Cache frequently accessed data
      const cachePromises = [
        // Cache project statistics
        this.cacheProjectStatistics(),
        // Cache user activity
        this.cacheUserActivity(),
        // Cache system health metrics
        this.cacheSystemMetrics()
      ];

      await Promise.all(cachePromises);
      
      console.log('✅ Cache warm-up completed');
    } catch (error) {
      console.error('Error warming up cache:', error);
    }
  }

  private async cacheProjectStatistics(): Promise<void> {
    try {
      const stats = await prisma.project.groupBy({
        by: ['status'],
        _count: {
          status: true
        }
      });

      await cache.setJSON('cache:project_stats', stats, 3600); // 1 hour TTL
    } catch (error) {
      console.error('Error caching project statistics:', error);
    }
  }

  private async cacheUserActivity(): Promise<void> {
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const activity = await prisma.user.count({
        where: {
          updatedAt: {
            gte: thirtyDaysAgo
          }
        }
      });

      await cache.setJSON('cache:user_activity', { activeUsers: activity }, 3600);
    } catch (error) {
      console.error('Error caching user activity:', error);
    }
  }

  private async cacheSystemMetrics(): Promise<void> {
    try {
      const metrics = await jobManager.getPerformanceMetrics();
      await cache.setJSON('cache:system_metrics', metrics, 900); // 15 minutes TTL
    } catch (error) {
      console.error('Error caching system metrics:', error);
    }
  }

  private async performDatabaseMaintenance(): Promise<void> {
    try {
      console.log('🔧 Performing database maintenance...');
      
      // Clean up old records
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      // Clean up old logs (if you have a logs table)
      // await prisma.log.deleteMany({
      //   where: {
      //     createdAt: {
      //       lt: thirtyDaysAgo
      //     }
      //   }
      // });

      // Clean up temporary files references
      await prisma.document.deleteMany({
        where: {
          status: 'FAILED',
          createdAt: {
            lt: thirtyDaysAgo
          }
        }
      });

      console.log('✅ Database maintenance completed');
    } catch (error) {
      console.error('Error performing database maintenance:', error);
    }
  }

  // Graceful shutdown
  public shutdown(): void {
    console.log('🛑 Shutting down cron scheduler...');
    
    for (const [name, jobInfo] of this.scheduledJobs) {
      try {
        jobInfo.task.stop();
        // Note: destroy() method doesn't exist on ScheduledTask in node-cron v3
        // The task will be garbage collected after stop()
        console.log(`⏹️ Stopped scheduled job: ${name}`);
      } catch (error) {
        console.error(`❌ Error stopping job ${name}:`, error);
      }
    }
    
    this.scheduledJobs.clear();
    console.log('✅ Cron scheduler shutdown complete');
  }
}

// Export singleton instance
export const cronScheduler = CronSchedulerService.getInstance();