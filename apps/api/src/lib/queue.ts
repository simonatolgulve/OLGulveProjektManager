import Bull from 'bull';
import { Queue, Job, JobOptions } from 'bull';
import { bullRedis, isRedisAvailable } from './redis';

// Job types and priorities
export enum JobType {
  // Document processing jobs
  DOCUMENT_PROCESSING = 'document:processing',
  PDF_TO_IMAGES = 'document:pdf-to-images',
  AI_ANALYSIS = 'document:ai-analysis',
  
  // PDF generation jobs
  QUOTE_PDF_GENERATION = 'pdf:quote-generation',
  ESTIMATE_PDF_GENERATION = 'pdf:estimate-generation',
  REPORT_PDF_GENERATION = 'pdf:report-generation',
  
  // AI processing jobs
  AI_ROOM_DETECTION = 'ai:room-detection',
  AI_MATERIAL_ANALYSIS = 'ai:material-analysis',
  AI_MEASUREMENT_EXTRACTION = 'ai:measurement-extraction',
  
  // Notification jobs
  EMAIL_NOTIFICATION = 'notification:email',
  WEBHOOK_NOTIFICATION = 'notification:webhook',
  
  // Maintenance jobs
  CLEANUP_TEMP_FILES = 'maintenance:cleanup-temp',
  CLEANUP_OLD_JOBS = 'maintenance:cleanup-jobs',
  BACKUP_DATA = 'maintenance:backup',
  HEALTH_CHECK = 'maintenance:health-check',
  
  // Review and validation jobs
  CONFIDENCE_REVIEW = 'review:confidence-check',
  DATA_VALIDATION = 'review:data-validation',
}

export enum JobPriority {
  CRITICAL = 1,
  HIGH = 2,
  NORMAL = 3,
  LOW = 4,
  MAINTENANCE = 5
}

// Queue configurations
export const QUEUE_CONFIG = {
  [JobType.DOCUMENT_PROCESSING]: {
    name: 'document-processing',
    concurrency: 3,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 20,
      removeOnFail: 50,
    }
  },
  [JobType.PDF_TO_IMAGES]: {
    name: 'pdf-to-images',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 2,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 10,
      removeOnFail: 20,
    }
  },
  [JobType.AI_ANALYSIS]: {
    name: 'ai-analysis',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 15,
      removeOnFail: 30,
    }
  },
  [JobType.QUOTE_PDF_GENERATION]: {
    name: 'quote-pdf-generation',
    concurrency: 4,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 2000,
      },
      removeOnComplete: 30,
      removeOnFail: 10,
    }
  },
  [JobType.EMAIL_NOTIFICATION]: {
    name: 'email-notification',
    concurrency: 5,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 50,
      removeOnFail: 20,
    }
  },
  [JobType.CLEANUP_TEMP_FILES]: {
    name: 'cleanup-temp-files',
    concurrency: 1,
    defaultJobOptions: {
      priority: JobPriority.MAINTENANCE,
      attempts: 1,
      removeOnComplete: 5,
      removeOnFail: 5,
    }
  },
  // Add missing queue configurations
  [JobType.ESTIMATE_PDF_GENERATION]: {
    name: 'estimate-pdf-generation',
    concurrency: 4,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 2000,
      },
      removeOnComplete: 30,
      removeOnFail: 10,
    }
  },
  [JobType.REPORT_PDF_GENERATION]: {
    name: 'report-pdf-generation',
    concurrency: 4,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 2000,
      },
      removeOnComplete: 30,
      removeOnFail: 10,
    }
  },
  [JobType.AI_ROOM_DETECTION]: {
    name: 'ai-room-detection',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 15,
      removeOnFail: 30,
    }
  },
  [JobType.AI_MATERIAL_ANALYSIS]: {
    name: 'ai-material-analysis',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 15,
      removeOnFail: 30,
    }
  },
  [JobType.AI_MEASUREMENT_EXTRACTION]: {
    name: 'ai-measurement-extraction',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 15,
      removeOnFail: 30,
    }
  },
  [JobType.WEBHOOK_NOTIFICATION]: {
    name: 'webhook-notification',
    concurrency: 3,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 50,
      removeOnFail: 20,
    }
  },
  [JobType.CLEANUP_OLD_JOBS]: {
    name: 'cleanup-old-jobs',
    concurrency: 1,
    defaultJobOptions: {
      priority: JobPriority.MAINTENANCE,
      attempts: 1,
      removeOnComplete: 5,
      removeOnFail: 5,
    }
  },
  [JobType.BACKUP_DATA]: {
    name: 'backup-data',
    concurrency: 1,
    defaultJobOptions: {
      priority: JobPriority.MAINTENANCE,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 5000,
      },
      removeOnComplete: 10,
      removeOnFail: 10,
    }
  },
  [JobType.HEALTH_CHECK]: {
    name: 'health-check',
    concurrency: 1,
    defaultJobOptions: {
      priority: JobPriority.MAINTENANCE,
      attempts: 1,
      removeOnComplete: 5,
      removeOnFail: 5,
    }
  },
  [JobType.CONFIDENCE_REVIEW]: {
    name: 'confidence-review',
    concurrency: 2,
    defaultJobOptions: {
      priority: JobPriority.NORMAL,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 2000,
      },
      removeOnComplete: 20,
      removeOnFail: 10,
    }
  },
  [JobType.DATA_VALIDATION]: {
    name: 'data-validation',
    concurrency: 3,
    defaultJobOptions: {
      priority: JobPriority.HIGH,
      attempts: 2,
      backoff: {
        type: 'fixed',
        delay: 2000,
      },
      removeOnComplete: 20,
      removeOnFail: 10,
    }
  }
};

// Job data interfaces
export interface DocumentProcessingJobData {
  documentId: string;
  projectId: string;
  userId: string;
  filePath: string;
  options?: {
    aiAnalysis?: boolean;
    generateQuote?: boolean;
    priority?: JobPriority;
  };
}

export interface PDFGenerationJobData {
  type: 'quote' | 'estimate' | 'report';
  entityId: string;
  projectId: string;
  userId: string;
  templateOptions?: any;
  outputPath?: string;
}

export interface AIAnalysisJobData {
  documentId: string;
  imageUrls: string[];
  analysisType: 'room_detection' | 'material_analysis' | 'measurement_extraction';
  projectId: string;
  userId: string;
}

export interface NotificationJobData {
  type: 'email' | 'webhook';
  recipient: string;
  subject?: string;
  message: string;
  metadata?: any;
}

export interface MaintenanceJobData {
  type: 'cleanup_temp' | 'cleanup_jobs' | 'backup' | 'health_check';
  options?: any;
}

// Queue manager class
export class QueueManager {
  private queues: Map<string, Queue> = new Map();
  private static instance: QueueManager;

  public static getInstance(): QueueManager {
    if (!QueueManager.instance) {
      QueueManager.instance = new QueueManager();
    }
    return QueueManager.instance;
  }

  constructor() {
    this.initializeQueues();
  }

  private initializeQueues(): void {
    // Create queues for each job type
    Object.entries(QUEUE_CONFIG).forEach(([jobType, config]) => {
      try {
        const queue = new Bull(config.name, {
          redis: {
            host: bullRedis.options.host,
            port: bullRedis.options.port,
            password: bullRedis.options.password,
            db: bullRedis.options.db || 0,
          },
          defaultJobOptions: config.defaultJobOptions,
          settings: {
            stalledInterval: 30 * 1000, // 30 seconds
            maxStalledCount: 1,
          }
        });

        // Set up event listeners
        this.setupQueueEvents(queue, jobType);
        
        this.queues.set(jobType, queue);
        console.log(`📋 Queue initialized: ${config.name}`);
      } catch (error) {
        console.error(`❌ Failed to initialize queue ${config.name}:`, error);
        // Continue with other queues even if one fails
      }
    });
  }

  // Graceful initialization method for development
  public async initializeGracefully(): Promise<boolean> {
    // Don't initialize queues if Redis is not available
    if (!isRedisAvailable()) {
      console.log('⚠️ Redis unavailable - skipping queue initialization');
      return false;
    }
    
    try {
      // Create queues for each job type
      const initPromises = Object.entries(QUEUE_CONFIG).map(async ([jobType, config]) => {
        try {
          const queue = new Bull(config.name, {
            redis: {
              host: bullRedis.options.host,
              port: bullRedis.options.port,
              password: bullRedis.options.password,
              db: bullRedis.options.db || 0,
            },
            defaultJobOptions: config.defaultJobOptions,
            settings: {
              stalledInterval: 30 * 1000, // 30 seconds
              maxStalledCount: 1,
            }
          });

          // Test the queue connection
          await queue.isReady();

          // Set up event listeners
          this.setupQueueEvents(queue, jobType);
          
          this.queues.set(jobType, queue);
          console.log(`📋 Queue initialized: ${config.name}`);
          return true;
        } catch (error) {
          console.error(`❌ Failed to initialize queue ${config.name} (non-fatal):`, error);
          return false;
        }
      });

      const results = await Promise.all(initPromises);
      const successCount = results.filter(Boolean).length;
      const totalCount = results.length;

      if (successCount === 0) {
        console.warn('⚠️ No queues could be initialized - job processing disabled');
        return false;
      } else if (successCount < totalCount) {
        console.warn(`⚠️ Only ${successCount}/${totalCount} queues initialized - some job types may not work`);
        return true;
      } else {
        console.log(`✅ All ${totalCount} queues initialized successfully`);
        return true;
      }
    } catch (error) {
      console.error('❌ Queue initialization failed:', error);
      return false;
    }
  }

  private setupQueueEvents(queue: Queue, jobType: string): void {
    queue.on('error', (error) => {
      console.error(`❌ Queue error [${jobType}]:`, error);
    });

    queue.on('waiting', (jobId) => {
      console.log(`⏳ Job waiting [${jobType}]: ${jobId}`);
    });

    queue.on('active', (job) => {
      console.log(`🔄 Job started [${jobType}]: ${job.id} - ${job.name}`);
    });

    queue.on('completed', (job, result) => {
      console.log(`✅ Job completed [${jobType}]: ${job.id} - Duration: ${job.processedOn! - job.timestamp}ms`);
    });

    queue.on('failed', (job, error) => {
      console.error(`❌ Job failed [${jobType}]: ${job.id} - Attempts: ${job.attemptsMade}/${job.opts.attempts}`, error.message);
    });

    queue.on('stalled', (job) => {
      console.warn(`⚠️ Job stalled [${jobType}]: ${job.id}`);
    });

    queue.on('progress', (job, progress) => {
      console.log(`📊 Job progress [${jobType}]: ${job.id} - ${progress}%`);
    });
  }

  // Add job to queue
  public async addJob<T>(
    jobType: JobType,
    data: T,
    options?: JobOptions
  ): Promise<Job<T>> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      const errorMsg = `Queue not found for job type: ${jobType}. Available queues: ${Array.from(this.queues.keys()).join(', ')}`;
      console.error(errorMsg);
      
      if (process.env.NODE_ENV === 'development') {
        // In development, log error but don't crash - return a mock job
        console.warn('⚠️ Development mode: Creating mock job to prevent crash');
        return {
          id: `mock-${Date.now()}`,
          data,
          opts: { ...QUEUE_CONFIG[jobType]?.defaultJobOptions, ...options },
          name: jobType,
          progress: () => 0,
          remove: () => Promise.resolve(),
          retry: () => Promise.resolve(),
          processedOn: null,
          timestamp: Date.now(),
        } as any;
      }
      
      throw new Error(errorMsg);
    }

    const jobOptions = {
      ...QUEUE_CONFIG[jobType].defaultJobOptions,
      ...options,
    };

    const job = await queue.add(jobType, data, jobOptions);
    console.log(`➕ Job added [${jobType}]: ${job.id}`);
    
    return job;
  }

  // Get queue by job type
  public getQueue(jobType: JobType): Queue | undefined {
    return this.queues.get(jobType);
  }

  // Get all queues
  public getAllQueues(): Map<string, Queue> {
    return this.queues;
  }

  // Get queue statistics
  public async getQueueStats(jobType: JobType): Promise<any> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      throw new Error(`Queue not found for job type: ${jobType}`);
    }

    const [waiting, active, completed, failed, delayed] = await Promise.all([
      queue.getWaiting(),
      queue.getActive(),
      queue.getCompleted(),
      queue.getFailed(),
      queue.getDelayed(),
    ]);

    return {
      name: queue.name,
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
      total: waiting.length + active.length + completed.length + failed.length + delayed.length,
    };
  }

  // Get all queue statistics
  public async getAllQueueStats(): Promise<any[]> {
    const stats = [];
    for (const jobType of Object.keys(JobType)) {
      try {
        const queueStats = await this.getQueueStats(JobType[jobType as keyof typeof JobType]);
        stats.push(queueStats);
      } catch (error) {
        console.error(`Error getting stats for ${jobType}:`, error);
      }
    }
    return stats;
  }

  // Clean up old jobs
  public async cleanQueue(jobType: JobType, grace: number = 24 * 60 * 60 * 1000): Promise<void> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      throw new Error(`Queue not found for job type: ${jobType}`);
    }

    await queue.clean(grace, 'completed');
    await queue.clean(grace, 'failed');
    console.log(`🧹 Cleaned queue: ${jobType}`);
  }

  // Clean all queues
  public async cleanAllQueues(grace: number = 24 * 60 * 60 * 1000): Promise<void> {
    for (const jobType of Object.keys(JobType)) {
      try {
        await this.cleanQueue(JobType[jobType as keyof typeof JobType], grace);
      } catch (error) {
        console.error(`Error cleaning queue ${jobType}:`, error);
      }
    }
  }

  // Pause queue
  public async pauseQueue(jobType: JobType): Promise<void> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      throw new Error(`Queue not found for job type: ${jobType}`);
    }

    await queue.pause();
    console.log(`⏸️ Queue paused: ${jobType}`);
  }

  // Resume queue
  public async resumeQueue(jobType: JobType): Promise<void> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      throw new Error(`Queue not found for job type: ${jobType}`);
    }

    await queue.resume();
    console.log(`▶️ Queue resumed: ${jobType}`);
  }

  // Get job by ID
  public async getJob(jobType: JobType, jobId: string): Promise<Job | null> {
    const queue = this.queues.get(jobType);
    if (!queue) {
      throw new Error(`Queue not found for job type: ${jobType}`);
    }

    return await queue.getJob(jobId);
  }

  // Remove job
  public async removeJob(jobType: JobType, jobId: string): Promise<void> {
    const job = await this.getJob(jobType, jobId);
    if (job) {
      await job.remove();
      console.log(`🗑️ Job removed [${jobType}]: ${jobId}`);
    }
  }

  // Retry failed job
  public async retryJob(jobType: JobType, jobId: string): Promise<void> {
    const job = await this.getJob(jobType, jobId);
    if (job) {
      await job.retry();
      console.log(`🔄 Job retried [${jobType}]: ${jobId}`);
    }
  }

  // Graceful shutdown
  public async shutdown(): Promise<void> {
    console.log('🛑 Shutting down queue manager...');
    
    const shutdownPromises = Array.from(this.queues.values()).map(async (queue) => {
      try {
        await queue.close();
        console.log(`✅ Queue closed: ${queue.name}`);
      } catch (error) {
        console.error(`❌ Error closing queue ${queue.name}:`, error);
      }
    });

    await Promise.all(shutdownPromises);
    console.log('✅ Queue manager shutdown complete');
  }

  // Health check
  public async healthCheck(): Promise<{
    healthy: boolean;
    queues: Array<{ name: string; status: string; }>
  }> {
    const queueStatuses = [];
    let allHealthy = true;

    for (const [jobType, queue] of Array.from(this.queues)) {
      try {
        // Check if queue is responsive
        await queue.getWaiting();
        queueStatuses.push({ name: queue.name, status: 'healthy' });
      } catch (error) {
        queueStatuses.push({ name: queue.name, status: 'unhealthy' });
        allHealthy = false;
        console.error(`Queue health check failed for ${jobType}:`, error);
      }
    }

    return {
      healthy: allHealthy,
      queues: queueStatuses
    };
  }
}

// Export singleton instance
export const queueManager = QueueManager.getInstance();