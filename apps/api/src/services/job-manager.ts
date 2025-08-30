import { Job } from 'bull';
import { 
  JobType, 
  JobPriority, 
  queueManager, 
  DocumentProcessingJobData,
  PDFGenerationJobData,
  AIAnalysisJobData,
  NotificationJobData,
  MaintenanceJobData 
} from '../lib/queue';
import { cache } from '../lib/redis';
import { webSocketService } from './websocket';
import { prisma } from '../lib/prisma';

// Job scheduling and management service
export class JobManagerService {
  private static instance: JobManagerService;

  public static getInstance(): JobManagerService {
    if (!JobManagerService.instance) {
      JobManagerService.instance = new JobManagerService();
    }
    return JobManagerService.instance;
  }

  constructor() {
    this.setupScheduledJobs();
  }

  // Document Processing Jobs
  public async processDocument(
    documentId: string,
    projectId: string,
    userId: string,
    filePath: string,
    options?: {
      aiAnalysis?: boolean;
      generateQuote?: boolean;
      priority?: JobPriority;
    }
  ): Promise<Job<DocumentProcessingJobData>> {
    const jobData: DocumentProcessingJobData = {
      documentId,
      projectId,
      userId,
      filePath,
      options
    };

    const job = await queueManager.addJob(JobType.DOCUMENT_PROCESSING, jobData, {
      priority: options?.priority || JobPriority.HIGH,
      delay: 0
    });

    // Track job in cache for quick lookup
    await cache.setJSON(`job:document:${documentId}`, {
      jobId: job.id,
      status: 'queued',
      createdAt: new Date().toISOString()
    }, 3600); // 1 hour TTL

    console.log(`📄 Document processing job queued: ${documentId} (Job ID: ${job.id})`);
    return job;
  }

  public async generatePDF(
    type: 'quote' | 'estimate' | 'report',
    entityId: string,
    projectId: string,
    userId: string,
    templateOptions?: any,
    priority: JobPriority = JobPriority.NORMAL
  ): Promise<Job<PDFGenerationJobData>> {
    const jobType = type === 'quote' ? JobType.QUOTE_PDF_GENERATION :
                   type === 'estimate' ? JobType.ESTIMATE_PDF_GENERATION :
                   JobType.REPORT_PDF_GENERATION;

    const jobData: PDFGenerationJobData = {
      type,
      entityId,
      projectId,
      userId,
      templateOptions
    };

    const job = await queueManager.addJob(jobType, jobData, {
      priority
    });

    // Track job in cache
    await cache.setJSON(`job:pdf:${type}:${entityId}`, {
      jobId: job.id,
      status: 'queued',
      type,
      createdAt: new Date().toISOString()
    }, 3600);

    console.log(`📄 PDF generation job queued: ${type} for ${entityId} (Job ID: ${job.id})`);
    return job;
  }

  // AI Processing Jobs
  public async processAIAnalysis(
    documentId: string,
    imageUrls: string[],
    analysisType: 'room_detection' | 'material_analysis' | 'measurement_extraction',
    projectId: string,
    userId: string,
    priority: JobPriority = JobPriority.NORMAL
  ): Promise<Job<AIAnalysisJobData>> {
    const jobData: AIAnalysisJobData = {
      documentId,
      imageUrls,
      analysisType,
      projectId,
      userId
    };

    const job = await queueManager.addJob(JobType.AI_ANALYSIS, jobData, {
      priority
    });

    console.log(`🤖 AI analysis job queued: ${analysisType} for ${documentId} (Job ID: ${job.id})`);
    return job;
  }

  // Notification Jobs
  public async sendNotification(
    type: 'email' | 'webhook',
    recipient: string,
    message: string,
    subject?: string,
    metadata?: any,
    delay: number = 0
  ): Promise<Job<NotificationJobData>> {
    const jobType = type === 'email' ? JobType.EMAIL_NOTIFICATION : JobType.WEBHOOK_NOTIFICATION;
    
    const jobData: NotificationJobData = {
      type,
      recipient,
      subject,
      message,
      metadata
    };

    const job = await queueManager.addJob(jobType, jobData, {
      priority: JobPriority.NORMAL,
      delay
    });

    console.log(`📧 Notification job queued: ${type} to ${recipient} (Job ID: ${job.id})`);
    return job;
  }

  // Bulk notification sending
  public async sendBulkNotifications(
    notifications: Array<{
      type: 'email' | 'webhook';
      recipient: string;
      message: string;
      subject?: string;
      metadata?: any;
    }>,
    batchSize: number = 10,
    delayBetweenBatches: number = 1000
  ): Promise<Job<NotificationJobData>[]> {
    const jobs: Job<NotificationJobData>[] = [];
    
    for (let i = 0; i < notifications.length; i += batchSize) {
      const batch = notifications.slice(i, i + batchSize);
      const batchDelay = Math.floor(i / batchSize) * delayBetweenBatches;
      
      for (const notification of batch) {
        const job = await this.sendNotification(
          notification.type,
          notification.recipient,
          notification.message,
          notification.subject,
          notification.metadata,
          batchDelay
        );
        jobs.push(job);
      }
    }

    console.log(`📧 Bulk notification jobs queued: ${notifications.length} notifications in ${Math.ceil(notifications.length / batchSize)} batches`);
    return jobs;
  }

  // Maintenance Jobs
  public async scheduleMaintenanceJob(
    type: 'cleanup_temp' | 'cleanup_jobs' | 'backup' | 'health_check',
    options?: any,
    delay: number = 0
  ): Promise<Job<MaintenanceJobData>> {
    const jobType = type === 'cleanup_temp' ? JobType.CLEANUP_TEMP_FILES :
                   type === 'cleanup_jobs' ? JobType.CLEANUP_OLD_JOBS :
                   type === 'backup' ? JobType.BACKUP_DATA :
                   JobType.HEALTH_CHECK;

    const jobData: MaintenanceJobData = {
      type,
      options
    };

    const job = await queueManager.addJob(jobType, jobData, {
      priority: JobPriority.MAINTENANCE,
      delay
    });

    console.log(`🔧 Maintenance job scheduled: ${type} (Job ID: ${job.id})`);
    return job;
  }

  // Job Status and Management
  public async getJobStatus(jobType: JobType, jobId: string): Promise<any> {
    try {
      const job = await queueManager.getJob(jobType, jobId);
      if (!job) {
        return { error: 'Job not found' };
      }

      const state = await job.getState();
      
      return {
        id: job.id,
        name: job.name,
        data: job.data,
        progress: job.progress(),
        state,
        createdAt: new Date(job.timestamp).toISOString(),
        processedOn: job.processedOn ? new Date(job.processedOn).toISOString() : null,
        finishedOn: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
        attemptsMade: job.attemptsMade,
        failedReason: job.failedReason,
        returnvalue: job.returnvalue
      };
    } catch (error) {
      console.error(`Error getting job status for ${jobType}:${jobId}:`, error);
      return { error: 'Failed to get job status' };
    }
  }

  public async getJobsByProject(projectId: string): Promise<any[]> {
    try {
      // Get jobs from cache first
      const cacheKey = `jobs:project:${projectId}`;
      const cachedJobs = await cache.getJSON<any[]>(cacheKey);
      
      if (cachedJobs) {
        return cachedJobs;
      }

      // If not in cache, search through all queues
      const allJobs: any[] = [];
      
      for (const queue of queueManager.getAllQueues().values()) {
        try {
          const [waiting, active, completed, failed] = await Promise.all([
            queue.getWaiting(),
            queue.getActive(),
            queue.getCompleted(),
            queue.getFailed()
          ]);

          const jobs = [...waiting, ...active, ...completed, ...failed];
          
          for (const job of jobs) {
            if (job.data && job.data.projectId === projectId) {
              const state = await job.getState();
              allJobs.push({
                id: job.id,
                name: job.name,
                queue: queue.name,
                state,
                progress: job.progress(),
                createdAt: new Date(job.timestamp).toISOString(),
                data: job.data
              });
            }
          }
        } catch (error) {
          console.error(`Error getting jobs from queue ${queue.name}:`, error);
        }
      }

      // Cache results for 5 minutes
      await cache.setJSON(cacheKey, allJobs, 300);
      
      return allJobs;
    } catch (error) {
      console.error(`Error getting jobs for project ${projectId}:`, error);
      return [];
    }
  }

  public async getJobsByUser(userId: string): Promise<any[]> {
    try {
      const allJobs: any[] = [];
      
      for (const queue of queueManager.getAllQueues().values()) {
        try {
          const [waiting, active, completed, failed] = await Promise.all([
            queue.getWaiting(),
            queue.getActive(),
            queue.getCompleted(),
            queue.getFailed()
          ]);

          const jobs = [...waiting, ...active, ...completed, ...failed];
          
          for (const job of jobs) {
            if (job.data && job.data.userId === userId) {
              const state = await job.getState();
              allJobs.push({
                id: job.id,
                name: job.name,
                queue: queue.name,
                state,
                progress: job.progress(),
                createdAt: new Date(job.timestamp).toISOString(),
                data: job.data
              });
            }
          }
        } catch (error) {
          console.error(`Error getting jobs from queue ${queue.name}:`, error);
        }
      }

      return allJobs;
    } catch (error) {
      console.error(`Error getting jobs for user ${userId}:`, error);
      return [];
    }
  }

  public async retryJob(jobType: JobType, jobId: string): Promise<boolean> {
    try {
      await queueManager.retryJob(jobType, jobId);
      console.log(`🔄 Job retried: ${jobType}:${jobId}`);
      return true;
    } catch (error) {
      console.error(`Error retrying job ${jobType}:${jobId}:`, error);
      return false;
    }
  }

  public async cancelJob(jobType: JobType, jobId: string): Promise<boolean> {
    try {
      await queueManager.removeJob(jobType, jobId);
      console.log(`❌ Job cancelled: ${jobType}:${jobId}`);
      return true;
    } catch (error) {
      console.error(`Error cancelling job ${jobType}:${jobId}:`, error);
      return false;
    }
  }

  // Queue Management
  public async getQueueStatistics(): Promise<any> {
    try {
      const stats = await queueManager.getAllQueueStats();
      
      // Add system health information
      const healthCheck = await queueManager.healthCheck();
      
      return {
        queues: stats,
        health: healthCheck,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('Error getting queue statistics:', error);
      return { error: 'Failed to get queue statistics' };
    }
  }

  public async pauseQueue(jobType: JobType): Promise<boolean> {
    try {
      await queueManager.pauseQueue(jobType);
      console.log(`⏸️ Queue paused: ${jobType}`);
      return true;
    } catch (error) {
      console.error(`Error pausing queue ${jobType}:`, error);
      return false;
    }
  }

  public async resumeQueue(jobType: JobType): Promise<boolean> {
    try {
      await queueManager.resumeQueue(jobType);
      console.log(`▶️ Queue resumed: ${jobType}`);
      return true;
    } catch (error) {
      console.error(`Error resuming queue ${jobType}:`, error);
      return false;
    }
  }

  // Scheduled Jobs Setup
  private setupScheduledJobs(): void {
    console.log('⏰ Setting up scheduled maintenance jobs...');

    // Schedule daily cleanup of temporary files (every day at 2 AM)
    setInterval(async () => {
      const now = new Date();
      if (now.getHours() === 2 && now.getMinutes() === 0) {
        await this.scheduleMaintenanceJob('cleanup_temp');
      }
    }, 60 * 1000); // Check every minute

    // Schedule weekly cleanup of old jobs (every Sunday at 3 AM)
    setInterval(async () => {
      const now = new Date();
      if (now.getDay() === 0 && now.getHours() === 3 && now.getMinutes() === 0) {
        await this.scheduleMaintenanceJob('cleanup_jobs');
      }
    }, 60 * 1000);

    // Schedule health checks every 30 minutes
    setInterval(async () => {
      await this.scheduleMaintenanceJob('health_check');
    }, 30 * 60 * 1000);

    console.log('✅ Scheduled maintenance jobs configured');
  }

  // Performance and Monitoring
  public async getPerformanceMetrics(): Promise<any> {
    try {
      const stats = await this.getQueueStatistics();
      
      // Calculate performance metrics
      const totalJobs = stats.queues.reduce((sum: number, queue: any) => sum + queue.total, 0);
      const activeJobs = stats.queues.reduce((sum: number, queue: any) => sum + queue.active, 0);
      const failedJobs = stats.queues.reduce((sum: number, queue: any) => sum + queue.failed, 0);
      const completedJobs = stats.queues.reduce((sum: number, queue: any) => sum + queue.completed, 0);
      
      const successRate = totalJobs > 0 ? ((completedJobs / totalJobs) * 100) : 100;
      const failureRate = totalJobs > 0 ? ((failedJobs / totalJobs) * 100) : 0;
      
      return {
        totalJobs,
        activeJobs,
        completedJobs,
        failedJobs,
        successRate: Math.round(successRate * 100) / 100,
        failureRate: Math.round(failureRate * 100) / 100,
        queueHealth: stats.health.healthy,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('Error getting performance metrics:', error);
      return { error: 'Failed to get performance metrics' };
    }
  }

  // Graceful shutdown
  public async shutdown(): Promise<void> {
    console.log('🛑 Shutting down job manager...');
    
    try {
      // Wait for active jobs to complete (with timeout)
      const activeJobsTimeout = 30000; // 30 seconds
      const startTime = Date.now();
      
      while (Date.now() - startTime < activeJobsTimeout) {
        const stats = await this.getQueueStatistics();
        const activeJobs = stats.queues?.reduce((sum: number, queue: any) => sum + queue.active, 0) || 0;
        
        if (activeJobs === 0) {
          break;
        }
        
        console.log(`⏳ Waiting for ${activeJobs} active jobs to complete...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      console.log('✅ Job manager shutdown complete');
    } catch (error) {
      console.error('❌ Error during job manager shutdown:', error);
    }
  }
}

// Export singleton instance
export const jobManager = JobManagerService.getInstance();