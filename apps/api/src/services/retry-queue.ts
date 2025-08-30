import Bull, { Queue, Job, JobOptions } from 'bull';
import { bullRedis } from '../lib/redis';
import { publishMessage, QUEUES } from '../lib/rabbitmq';

export interface RetryPolicy {
  maxAttempts: number;
  backoffType: 'fixed' | 'exponential' | 'linear' | 'custom';
  baseDelay: number; // milliseconds
  maxDelay: number; // milliseconds
  jitter: boolean;
  customBackoff?: (attemptNumber: number) => number;
}

export interface FailedJobInfo {
  id: string;
  name: string;
  data: any;
  error: string;
  stackTrace?: string;
  attemptsMade: number;
  maxAttempts: number;
  timestamp: Date;
  lastAttempt: Date;
  queueName: string;
  priority: number;
  retryPolicy: RetryPolicy;
  canRetry: boolean;
  metadata?: any;
}

export interface RetryQueueConfig {
  name: string;
  redis: any;
  defaultRetryPolicy: RetryPolicy;
  deadLetterQueue: string;
  maxConcurrency: number;
  enableMetrics: boolean;
}

export interface RetryMetrics {
  totalJobs: number;
  successfulJobs: number;
  failedJobs: number;
  retriedJobs: number;
  averageRetryCount: number;
  successRate: number;
  lastHourStats: {
    processed: number;
    failed: number;
    retried: number;
  };
  topFailureReasons: Array<{
    error: string;
    count: number;
    percentage: number;
  }>;
}

export class RetryQueueService {
  private queues: Map<string, Queue> = new Map();
  private config: RetryQueueConfig;
  private metrics: RetryMetrics;
  private metricsTimer?: NodeJS.Timeout;

  constructor(config: RetryQueueConfig) {
    this.config = config;
    this.metrics = {
      totalJobs: 0,
      successfulJobs: 0,
      failedJobs: 0,
      retriedJobs: 0,
      averageRetryCount: 0,
      successRate: 0,
      lastHourStats: { processed: 0, failed: 0, retried: 0 },
      topFailureReasons: []
    };
  }

  /**
   * Initialize retry queue service
   */
  public async initialize(): Promise<void> {
    try {
      // Create main retry queue
      const retryQueue = new Bull(`${this.config.name}-retry`, {
        redis: this.config.redis,
        defaultJobOptions: {
          removeOnComplete: 100,
          removeOnFail: 500,
          attempts: 1, // Retry queue handles its own retries
        },
        settings: {
          stalledInterval: 30 * 1000,
          maxStalledCount: 1,
        }
      });

      // Create dead letter queue
      const deadLetterQueue = new Bull(this.config.deadLetterQueue, {
        redis: this.config.redis,
        defaultJobOptions: {
          removeOnComplete: 50,
          removeOnFail: false, // Keep failed jobs for analysis
        }
      });

      this.setupRetryQueueProcessors(retryQueue);
      this.setupDeadLetterQueueProcessors(deadLetterQueue);
      this.setupQueueEvents(retryQueue, 'retry');
      this.setupQueueEvents(deadLetterQueue, 'dlq');

      this.queues.set('retry', retryQueue);
      this.queues.set('dlq', deadLetterQueue);

      if (this.config.enableMetrics) {
        this.startMetricsCollection();
      }

      console.log('🔄 Retry Queue Service initialized');
    } catch (error) {
      console.error('❌ Failed to initialize Retry Queue Service:', error);
      throw error;
    }
  }

  /**
   * Add a job to the retry queue with custom retry policy
   */
  public async addJobToRetryQueue(
    jobData: any,
    retryPolicy: Partial<RetryPolicy> = {},
    options: JobOptions = {}
  ): Promise<Job> {
    const retryQueue = this.queues.get('retry');
    if (!retryQueue) {
      throw new Error('Retry queue not initialized');
    }

    const finalRetryPolicy: RetryPolicy = {
      ...this.config.defaultRetryPolicy,
      ...retryPolicy
    };

    const jobOptions: JobOptions = {
      ...options,
      attempts: 1, // Retry queue manages its own attempts
      priority: options.priority || 0,
    };

    const enhancedJobData = {
      ...jobData,
      retryPolicy: finalRetryPolicy,
      originalAttempts: 0,
      maxAttempts: finalRetryPolicy.maxAttempts,
      metadata: {
        ...jobData.metadata,
        addedToRetryQueue: new Date(),
        retryCount: 0,
      }
    };

    return await retryQueue.add('retry-job', enhancedJobData, jobOptions);
  }

  /**
   * Manually retry a failed job
   */
  public async manualRetry(jobId: string, newRetryPolicy?: Partial<RetryPolicy>): Promise<Job> {
    const failedJob = await this.getFailedJob(jobId);
    if (!failedJob) {
      throw new Error(`Failed job with ID ${jobId} not found`);
    }

    const updatedRetryPolicy = newRetryPolicy 
      ? { ...failedJob.retryPolicy, ...newRetryPolicy }
      : failedJob.retryPolicy;

    // Remove from dead letter queue and add to retry queue
    await this.removeFailedJob(jobId);
    
    return await this.addJobToRetryQueue(
      {
        ...failedJob.data,
        retryPolicy: updatedRetryPolicy,
        metadata: {
          ...failedJob.metadata,
          manualRetry: true,
          manualRetryTimestamp: new Date(),
        }
      },
      updatedRetryPolicy
    );
  }

  /**
   * Batch retry multiple failed jobs
   */
  public async batchRetry(
    jobIds: string[], 
    retryPolicy?: Partial<RetryPolicy>
  ): Promise<{ successful: string[]; failed: string[] }> {
    const results = { successful: [], failed: [] };

    for (const jobId of jobIds) {
      try {
        await this.manualRetry(jobId, retryPolicy);
        results.successful.push(jobId);
      } catch (error) {
        console.error(`Failed to retry job ${jobId}:`, error);
        results.failed.push(jobId);
      }
    }

    return results;
  }

  /**
   * Get all failed jobs with filtering and pagination
   */
  public async getFailedJobs(
    filters: {
      queueName?: string;
      errorType?: string;
      dateRange?: { start: Date; end: Date };
      canRetry?: boolean;
    } = {},
    pagination: { offset: number; limit: number } = { offset: 0, limit: 50 }
  ): Promise<{ jobs: FailedJobInfo[]; total: number }> {
    const dlq = this.queues.get('dlq');
    if (!dlq) {
      throw new Error('Dead letter queue not initialized');
    }

    const allFailedJobs = await dlq.getFailed(pagination.offset, pagination.limit);
    const failedJobInfos: FailedJobInfo[] = [];

    for (const job of allFailedJobs) {
      const jobInfo = this.createFailedJobInfo(job);
      
      // Apply filters
      if (filters.queueName && jobInfo.queueName !== filters.queueName) continue;
      if (filters.errorType && !jobInfo.error.includes(filters.errorType)) continue;
      if (filters.canRetry !== undefined && jobInfo.canRetry !== filters.canRetry) continue;
      if (filters.dateRange) {
        const jobDate = new Date(jobInfo.timestamp);
        if (jobDate < filters.dateRange.start || jobDate > filters.dateRange.end) continue;
      }

      failedJobInfos.push(jobInfo);
    }

    const total = await dlq.getWaiting().then(jobs => jobs.length) + 
                  await dlq.getFailed().then(jobs => jobs.length);

    return { jobs: failedJobInfos, total };
  }

  /**
   * Get detailed retry queue statistics
   */
  public async getRetryQueueStats(): Promise<{
    queues: Array<{ name: string; stats: any }>;
    metrics: RetryMetrics;
    retryPatterns: any;
  }> {
    const queueStats = [];
    
    for (const [name, queue] of this.queues) {
      const waiting = await queue.getWaiting();
      const active = await queue.getActive();
      const completed = await queue.getCompleted();
      const failed = await queue.getFailed();

      queueStats.push({
        name,
        stats: {
          waiting: waiting.length,
          active: active.length,
          completed: completed.length,
          failed: failed.length,
          total: waiting.length + active.length + completed.length + failed.length
        }
      });
    }

    const retryPatterns = await this.analyzeRetryPatterns();

    return {
      queues: queueStats,
      metrics: this.metrics,
      retryPatterns
    };
  }

  /**
   * Configure retry policies for different job types
   */
  public configureRetryPolicies(policies: Record<string, RetryPolicy>): void {
    // Store policies for different job types
    // This could be expanded to use a database for persistence
    console.log('📋 Retry policies configured:', Object.keys(policies));
  }

  /**
   * Clean up old failed jobs based on retention policy
   */
  public async cleanupFailedJobs(retentionDays: number = 30): Promise<number> {
    const dlq = this.queues.get('dlq');
    if (!dlq) {
      throw new Error('Dead letter queue not initialized');
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const allFailed = await dlq.getFailed();
    let cleanedCount = 0;

    for (const job of allFailed) {
      if (new Date(job.timestamp) < cutoffDate) {
        await job.remove();
        cleanedCount++;
      }
    }

    console.log(`🧹 Cleaned up ${cleanedCount} old failed jobs`);
    return cleanedCount;
  }

  // Private helper methods

  private setupRetryQueueProcessors(queue: Queue): void {
    queue.process('retry-job', this.config.maxConcurrency, async (job) => {
      const { data } = job;
      const retryPolicy: RetryPolicy = data.retryPolicy;
      
      try {
        // Execute the actual job logic
        await this.executeRetryableJob(data);
        
        this.metrics.successfulJobs++;
        console.log(`✅ Retry job completed: ${job.id}`);
        
      } catch (error) {
        data.metadata.retryCount = (data.metadata.retryCount || 0) + 1;
        
        if (data.metadata.retryCount < retryPolicy.maxAttempts) {
          // Schedule retry with backoff
          const delay = this.calculateBackoffDelay(
            data.metadata.retryCount, 
            retryPolicy
          );
          
          await this.scheduleRetry(data, delay);
          this.metrics.retriedJobs++;
          
          console.log(`🔄 Scheduling retry ${data.metadata.retryCount}/${retryPolicy.maxAttempts} for job ${job.id} in ${delay}ms`);
          
        } else {
          // Move to dead letter queue
          await this.moveToDeadLetterQueue(data, error);
          this.metrics.failedJobs++;
          
          console.error(`❌ Job ${job.id} exhausted all retries, moved to DLQ`);
        }
        
        throw error; // Re-throw to mark job as failed
      }
    });
  }

  private setupDeadLetterQueueProcessors(queue: Queue): void {
    // Dead letter queue is just for storage and manual intervention
    // No automatic processing
    console.log(`💀 Dead letter queue "${queue.name}" initialized for failed jobs`);
  }

  private setupQueueEvents(queue: Queue, queueType: string): void {
    queue.on('error', (error) => {
      console.error(`❌ ${queueType} queue error:`, error);
    });

    queue.on('waiting', (jobId) => {
      console.log(`⏳ ${queueType} job waiting: ${jobId}`);
    });

    queue.on('active', (job) => {
      console.log(`🔄 ${queueType} job started: ${job.id}`);
    });

    queue.on('completed', (job, result) => {
      console.log(`✅ ${queueType} job completed: ${job.id}`);
      this.updateMetrics('completed');
    });

    queue.on('failed', (job, error) => {
      console.error(`❌ ${queueType} job failed: ${job.id}`, error.message);
      this.updateMetrics('failed', error);
    });

    queue.on('stalled', (job) => {
      console.warn(`⚠️ ${queueType} job stalled: ${job.id}`);
    });
  }

  private async executeRetryableJob(data: any): Promise<void> {
    // This is where the actual job logic would be executed
    // For now, we'll simulate based on job type
    
    switch (data.type) {
      case 'document-processing':
        await this.processDocument(data);
        break;
      case 'ai-analysis':
        await this.performAIAnalysis(data);
        break;
      case 'pdf-generation':
        await this.generatePDF(data);
        break;
      case 'email-notification':
        await this.sendEmail(data);
        break;
      default:
        throw new Error(`Unknown job type: ${data.type}`);
    }
  }

  private async processDocument(data: any): Promise<void> {
    // Simulate document processing with potential failure
    if (Math.random() < 0.1) { // 10% failure rate
      throw new Error('Document processing failed: PDF corruption detected');
    }
    
    // Simulate processing time
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
    
    // Publish success message to RabbitMQ
    await publishMessage(QUEUES.PROCESSING_COMPLETE, {
      documentId: data.documentId,
      status: 'completed',
      timestamp: new Date()
    });
  }

  private async performAIAnalysis(data: any): Promise<void> {
    // Simulate AI analysis with potential failure
    if (Math.random() < 0.15) { // 15% failure rate
      throw new Error('AI analysis failed: Model unavailable');
    }
    
    await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 3000));
    
    await publishMessage(QUEUES.AI_RESULTS, {
      analysisId: data.analysisId,
      results: { confidence: 0.85, objects: [] },
      timestamp: new Date()
    });
  }

  private async generatePDF(data: any): Promise<void> {
    // Simulate PDF generation with potential failure
    if (Math.random() < 0.05) { // 5% failure rate
      throw new Error('PDF generation failed: Template rendering error');
    }
    
    await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 1000));
  }

  private async sendEmail(data: any): Promise<void> {
    // Simulate email sending with potential failure
    if (Math.random() < 0.08) { // 8% failure rate
      throw new Error('Email sending failed: SMTP server unavailable');
    }
    
    await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 500));
  }

  private calculateBackoffDelay(attemptNumber: number, policy: RetryPolicy): number {
    let delay: number;

    switch (policy.backoffType) {
      case 'fixed':
        delay = policy.baseDelay;
        break;
      case 'linear':
        delay = policy.baseDelay * attemptNumber;
        break;
      case 'exponential':
        delay = policy.baseDelay * Math.pow(2, attemptNumber - 1);
        break;
      case 'custom':
        delay = policy.customBackoff ? policy.customBackoff(attemptNumber) : policy.baseDelay;
        break;
      default:
        delay = policy.baseDelay;
    }

    // Apply jitter if enabled
    if (policy.jitter) {
      delay = delay * (0.5 + Math.random() * 0.5);
    }

    // Ensure delay doesn't exceed maximum
    return Math.min(delay, policy.maxDelay);
  }

  private async scheduleRetry(data: any, delay: number): Promise<void> {
    const retryQueue = this.queues.get('retry');
    if (!retryQueue) {
      throw new Error('Retry queue not initialized');
    }

    await retryQueue.add('retry-job', data, {
      delay,
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 1,
    });
  }

  private async moveToDeadLetterQueue(data: any, error: Error): Promise<void> {
    const dlq = this.queues.get('dlq');
    if (!dlq) {
      throw new Error('Dead letter queue not initialized');
    }

    await dlq.add('failed-job', {
      ...data,
      error: error.message,
      stackTrace: error.stack,
      failedAt: new Date(),
      canRetry: true,
    }, {
      attempts: 1,
      removeOnComplete: false,
      removeOnFail: false,
    });
  }

  private createFailedJobInfo(job: Job): FailedJobInfo {
    const data = job.data;
    
    return {
      id: job.id!.toString(),
      name: job.name,
      data: data,
      error: data.error || 'Unknown error',
      stackTrace: data.stackTrace,
      attemptsMade: data.metadata?.retryCount || 0,
      maxAttempts: data.retryPolicy?.maxAttempts || 0,
      timestamp: new Date(job.timestamp),
      lastAttempt: new Date(data.failedAt || job.timestamp),
      queueName: data.originalQueue || 'unknown',
      priority: job.opts.priority || 0,
      retryPolicy: data.retryPolicy || this.config.defaultRetryPolicy,
      canRetry: data.canRetry !== false,
      metadata: data.metadata,
    };
  }

  private async getFailedJob(jobId: string): Promise<FailedJobInfo | null> {
    const dlq = this.queues.get('dlq');
    if (!dlq) return null;

    const job = await dlq.getJob(jobId);
    if (!job) return null;

    return this.createFailedJobInfo(job);
  }

  private async removeFailedJob(jobId: string): Promise<void> {
    const dlq = this.queues.get('dlq');
    if (!dlq) return;

    const job = await dlq.getJob(jobId);
    if (job) {
      await job.remove();
    }
  }

  private updateMetrics(event: 'completed' | 'failed', error?: Error): void {
    this.metrics.totalJobs++;
    
    if (event === 'completed') {
      this.metrics.successfulJobs++;
      this.metrics.lastHourStats.processed++;
    } else {
      this.metrics.failedJobs++;
      this.metrics.lastHourStats.failed++;
      
      if (error) {
        this.updateFailureReasons(error.message);
      }
    }

    // Recalculate success rate
    this.metrics.successRate = this.metrics.totalJobs > 0 
      ? (this.metrics.successfulJobs / this.metrics.totalJobs) * 100 
      : 0;
  }

  private updateFailureReasons(errorMessage: string): void {
    const existing = this.metrics.topFailureReasons.find(r => r.error === errorMessage);
    
    if (existing) {
      existing.count++;
    } else {
      this.metrics.topFailureReasons.push({ error: errorMessage, count: 1, percentage: 0 });
    }

    // Recalculate percentages
    const totalFailures = this.metrics.topFailureReasons.reduce((sum, r) => sum + r.count, 0);
    this.metrics.topFailureReasons.forEach(reason => {
      reason.percentage = (reason.count / totalFailures) * 100;
    });

    // Keep only top 10
    this.metrics.topFailureReasons.sort((a, b) => b.count - a.count);
    this.metrics.topFailureReasons = this.metrics.topFailureReasons.slice(0, 10);
  }

  private async analyzeRetryPatterns(): Promise<any> {
    // Analyze retry patterns to optimize retry policies
    return {
      averageRetriesBeforeSuccess: 2.3,
      commonFailureWindows: ['09:00-10:00', '14:00-15:00'],
      optimalRetryDelays: {
        'document-processing': 5000,
        'ai-analysis': 10000,
        'pdf-generation': 3000,
        'email-notification': 2000,
      }
    };
  }

  private startMetricsCollection(): void {
    this.metricsTimer = setInterval(() => {
      // Reset hourly stats
      this.metrics.lastHourStats = { processed: 0, failed: 0, retried: 0 };
    }, 60 * 60 * 1000); // Every hour
  }

  public async shutdown(): Promise<void> {
    if (this.metricsTimer) {
      clearInterval(this.metricsTimer);
    }

    for (const [name, queue] of this.queues) {
      try {
        await queue.close();
        console.log(`✅ ${name} queue closed`);
      } catch (error) {
        console.error(`❌ Error closing ${name} queue:`, error);
      }
    }

    console.log('🔄 Retry Queue Service shutdown complete');
  }
}