import { JobType, JobPriority, queueManager } from '../lib/queue';
import { jobManager } from './job-manager';
import { prisma } from '../lib/prisma';
import { webSocketService } from './websocket';
import { cache } from '../lib/redis';

/**
 * High-level background job service that provides convenient methods
 * for common job operations in the OL Gulve system
 */
export class BackgroundJobService {
  private static instance: BackgroundJobService;

  public static getInstance(): BackgroundJobService {
    if (!BackgroundJobService.instance) {
      BackgroundJobService.instance = new BackgroundJobService();
    }
    return BackgroundJobService.instance;
  }

  // Document Processing Pipeline
  public async processDocumentComplete(
    documentId: string,
    projectId: string,
    userId: string,
    filePath: string,
    options?: {
      generateQuote?: boolean;
      sendNotification?: boolean;
      priority?: JobPriority;
    }
  ): Promise<string> {
    try {
      console.log(`🔄 Starting complete document processing pipeline: ${documentId}`);

      // Start the main document processing job
      const job = await jobManager.processDocument(
        documentId,
        projectId,
        userId,
        filePath,
        {
          aiAnalysis: true,
          generateQuote: options?.generateQuote || false,
          priority: options?.priority || JobPriority.HIGH
        }
      );

      // Schedule follow-up notification if requested
      if (options?.sendNotification) {
        const user = await prisma.user.findUnique({
          where: { id: userId }
        });

        if (user?.email) {
          // Schedule notification for when processing completes
          await jobManager.sendNotification(
            'email',
            user.email,
            `Document processing has been queued for your project. You will receive another notification when processing is complete.`,
            'Document Processing Started',
            {
              documentId,
              projectId,
              userId,
              type: 'document_processing_started'
            },
            5000 // 5 second delay
          );
        }
      }

      // Broadcast to WebSocket clients
      webSocketService.broadcast({
        type: 'document.processing.queued',
        data: {
          documentId,
          projectId,
          jobId: job.id,
          timestamp: new Date().toISOString()
        }
      });

      console.log(`✅ Document processing pipeline queued: ${documentId} (Job ID: ${job.id})`);
      return job.id.toString();

    } catch (error) {
      console.error(`❌ Failed to start document processing pipeline: ${documentId}`, error);
      throw error;
    }
  }

  // Batch Document Processing
  public async processBatchDocuments(
    documents: Array<{
      documentId: string;
      projectId: string;
      userId: string;
      filePath: string;
    }>,
    options?: {
      batchSize?: number;
      delayBetweenBatches?: number;
      priority?: JobPriority;
    }
  ): Promise<string[]> {
    try {
      const batchSize = options?.batchSize || 3;
      const delay = options?.delayBetweenBatches || 2000; // 2 seconds
      const jobIds: string[] = [];

      console.log(`📋 Processing batch of ${documents.length} documents in batches of ${batchSize}`);

      for (let i = 0; i < documents.length; i += batchSize) {
        const batch = documents.slice(i, i + batchSize);
        const batchDelay = Math.floor(i / batchSize) * delay;

        for (const doc of batch) {
          const job = await jobManager.processDocument(
            doc.documentId,
            doc.projectId,
            doc.userId,
            doc.filePath,
            {
              aiAnalysis: true,
              priority: options?.priority || JobPriority.NORMAL
            }
          );

          jobIds.push(job.id.toString());

          // Add delay between documents in the same batch
          if (batchDelay > 0) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }

        // Delay between batches
        if (i + batchSize < documents.length && delay > 0) {
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }

      console.log(`✅ Batch document processing queued: ${jobIds.length} jobs created`);
      return jobIds;

    } catch (error) {
      console.error('❌ Failed to process batch documents:', error);
      throw error;
    }
  }

  // Quote Generation Pipeline
  public async generateQuoteComplete(
    projectId: string,
    userId: string,
    templateOptions?: any,
    deliveryOptions?: {
      email?: string;
      webhook?: string;
      generateThumbnail?: boolean;
    }
  ): Promise<string> {
    try {
      console.log(`💰 Starting complete quote generation pipeline: ${projectId}`);

      // Generate the quote PDF
      const job = await jobManager.generatePDF(
        'quote',
        projectId,
        projectId,
        userId,
        templateOptions,
        JobPriority.HIGH
      );

      // Schedule follow-up jobs
      if (deliveryOptions?.email) {
        await jobManager.sendNotification(
          'email',
          deliveryOptions.email,
          `Your quote for project ${projectId} has been generated and is being processed.`,
          'Quote Generation Started',
          {
            projectId,
            userId,
            type: 'quote_generation_started'
          },
          10000 // 10 second delay
        );
      }

      if (deliveryOptions?.webhook) {
        await jobManager.sendNotification(
          'webhook',
          deliveryOptions.webhook,
          JSON.stringify({
            event: 'quote_generation_started',
            projectId,
            userId,
            timestamp: new Date().toISOString()
          }),
          undefined,
          {
            projectId,
            userId,
            type: 'quote_generation_webhook'
          },
          5000 // 5 second delay
        );
      }

      console.log(`✅ Quote generation pipeline queued: ${projectId} (Job ID: ${job.id})`);
      return job.id.toString();

    } catch (error) {
      console.error(`❌ Failed to start quote generation pipeline: ${projectId}`, error);
      throw error;
    }
  }

  // Project Completion Workflow
  public async completeProjectWorkflow(
    projectId: string,
    userId: string,
    options?: {
      generateFinalReport?: boolean;
      sendClientNotification?: boolean;
      archiveDocuments?: boolean;
      createBackup?: boolean;
    }
  ): Promise<string[]> {
    try {
      console.log(`🎯 Starting project completion workflow: ${projectId}`);
      const jobIds: string[] = [];

      // Update project status
      await prisma.project.update({
        where: { id: projectId },
        data: { status: 'COMPLETED' }
      });

      // Generate final report
      if (options?.generateFinalReport) {
        const reportJob = await jobManager.generatePDF(
          'report',
          projectId,
          projectId,
          userId,
          { type: 'final_report' },
          JobPriority.HIGH
        );
        jobIds.push(reportJob.id.toString());
      }

      // Send client notification
      if (options?.sendClientNotification) {
        const project = await prisma.project.findUnique({
          where: { id: projectId },
          include: { 
            salesCase: {
              include: {
                lead: true
              }
            }
          }
        });

        if (project?.salesCase?.lead?.email) {
          const notificationJob = await jobManager.sendNotification(
            'email',
            project.salesCase.lead.email,
            `Your project "${project.name}" has been completed. Final reports and documentation are being prepared.`,
            'Project Completion',
            {
              projectId,
              userId,
              type: 'project_completion'
            },
            30000 // 30 second delay
          );
          jobIds.push(notificationJob.id.toString());
        }
      }

      // Create backup
      if (options?.createBackup) {
        const backupJob = await jobManager.scheduleMaintenanceJob(
          'backup',
          { projectId, type: 'project_completion' },
          60000 // 1 minute delay
        );
        jobIds.push(backupJob.id.toString());
      }

      console.log(`✅ Project completion workflow queued: ${projectId} (${jobIds.length} jobs)`);
      return jobIds;

    } catch (error) {
      console.error(`❌ Failed to start project completion workflow: ${projectId}`, error);
      throw error;
    }
  }

  // AI Analysis Retry System
  public async retryFailedAIAnalysis(
    maxRetries: number = 3,
    confidenceThreshold: number = 80
  ): Promise<{
    retriedCount: number;
    successCount: number;
    failedCount: number;
  }> {
    try {
      console.log(`🤖 Starting AI analysis retry system (threshold: ${confidenceThreshold}%)`);

      // Find documents with failed AI analysis or low confidence
      const documentsToRetry = await prisma.document.findMany({
        where: {
          OR: [
            { status: 'FAILED' },
            {
              AND: [
                { status: 'COMPLETED' },
                // Add condition for low confidence based on metadata
              ]
            }
          ]
        },
        take: 50 // Limit to prevent overwhelming the system
      });

      let retriedCount = 0;
      let successCount = 0;
      let failedCount = 0;

      for (const document of documentsToRetry) {
        try {
          // Check retry count
          const retryKey = `ai_retry:${document.id}`;
          const currentRetries = await cache.getJSON<number>(retryKey) || 0;

          if (currentRetries >= maxRetries) {
            console.log(`⚠️ Max retries reached for document: ${document.id}`);
            failedCount++;
            continue;
          }

          // Queue AI analysis retry
          await jobManager.processDocument(
            document.id,
            document.projectId || '',
            'system', // No userId in Document model, using system user
            document.filename,
            {
              aiAnalysis: true,
              priority: JobPriority.LOW // Lower priority for retries
            }
          );

          // Update retry count
          await cache.setJSON(retryKey, currentRetries + 1, 86400); // 24 hours TTL

          retriedCount++;
          successCount++; // Count as success for queuing

        } catch (error) {
          console.error(`❌ Failed to retry AI analysis for document ${document.id}:`, error);
          failedCount++;
        }
      }

      console.log(`✅ AI analysis retry completed: ${retriedCount} retried, ${successCount} queued, ${failedCount} failed`);

      return {
        retriedCount,
        successCount,
        failedCount
      };

    } catch (error) {
      console.error('❌ Failed to run AI analysis retry system:', error);
      throw error;
    }
  }

  // System Health Check and Recovery
  public async performSystemHealthCheckAndRecovery(): Promise<{
    healthy: boolean;
    issues: string[];
    actionsToken: string[];
  }> {
    try {
      console.log('🏥 Performing system health check and recovery...');

      const issues: string[] = [];
      const actionsTaken: string[] = [];

      // Check queue health
      const queueHealth = await queueManager.healthCheck();
      if (!queueHealth.healthy) {
        issues.push('Job queues are unhealthy');
        // Attempt to restart unhealthy queues
        for (const queue of queueHealth.queues) {
          if (queue.status === 'unhealthy') {
            try {
              // Add recovery logic here
              actionsTaken.push(`Attempted to recover queue: ${queue.name}`);
            } catch (error) {
              issues.push(`Failed to recover queue: ${queue.name}`);
            }
          }
        }
      }

      // Check Redis health
      const redisHealth = await cache.ping();
      if (!redisHealth) {
        issues.push('Redis connection is unhealthy');
        // Add Redis recovery logic here
      }

      // Check database health
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch (error) {
        issues.push('Database connection is unhealthy');
        // Add database recovery logic here
      }

      // Check for stalled jobs
      const performance = await jobManager.getPerformanceMetrics();
      if (performance.failureRate > 10) { // More than 10% failure rate
        issues.push(`High job failure rate: ${performance.failureRate}%`);
        
        // Schedule cleanup of failed jobs
        await jobManager.scheduleMaintenanceJob('cleanup_jobs');
        actionsTaken.push('Scheduled failed job cleanup');
      }

      // Check disk space (simplified)
      // In production, you'd want to check actual disk usage
      
      // Check memory usage
      const memUsage = process.memoryUsage();
      const memUsagePercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;
      if (memUsagePercent > 80) {
        issues.push(`High memory usage: ${memUsagePercent.toFixed(1)}%`);
        
        // Trigger garbage collection if possible
        if (global.gc) {
          global.gc();
          actionsTaken.push('Triggered garbage collection');
        }
      }

      const healthy = issues.length === 0;

      // Store health check results
      await cache.setJSON('system:health_check', {
        healthy,
        issues,
        actionsTaken,
        timestamp: new Date().toISOString()
      }, 300); // 5 minutes TTL

      console.log(`🏥 Health check completed: ${healthy ? 'HEALTHY' : 'ISSUES FOUND'}`);
      if (issues.length > 0) {
        console.log(`⚠️ Issues found: ${issues.join(', ')}`);
      }
      if (actionsTaken.length > 0) {
        console.log(`🔧 Actions taken: ${actionsTaken.join(', ')}`);
      }

      return {
        healthy,
        issues,
        actionsToken: actionsTaken
      };

    } catch (error) {
      console.error('❌ System health check failed:', error);
      return {
        healthy: false,
        issues: ['Health check system failure'],
        actionsToken: []
      };
    }
  }

  // Get job processing statistics
  public async getProcessingStatistics(timeRange: 'hour' | 'day' | 'week' = 'day'): Promise<any> {
    try {
      const performance = await jobManager.getPerformanceMetrics();
      const queueStats = await jobManager.getQueueStatistics();

      // Get time-based statistics from cache if available
      const cacheKey = `stats:processing:${timeRange}`;
      const cachedStats = await cache.getJSON(cacheKey);

      const stats = {
        performance,
        queues: queueStats,
        timeRange,
        cached: cachedStats,
        timestamp: new Date().toISOString()
      };

      // Cache the stats
      const ttl = timeRange === 'hour' ? 300 : timeRange === 'day' ? 1800 : 7200;
      await cache.setJSON(cacheKey, stats, ttl);

      return stats;

    } catch (error) {
      console.error('Error getting processing statistics:', error);
      throw error;
    }
  }

  // Emergency stop all processing
  public async emergencyStopProcessing(reason: string): Promise<boolean> {
    try {
      console.log(`🚨 Emergency stop initiated: ${reason}`);

      // Pause all queues
      const queues = Object.values(JobType);
      const pausePromises = queues.map(async (jobType) => {
        try {
          await jobManager.pauseQueue(jobType);
          return { jobType, success: true };
        } catch (error) {
          console.error(`Failed to pause queue ${jobType}:`, error);
          return { jobType, success: false };
        }
      });

      const results = await Promise.all(pausePromises);
      const successCount = results.filter(r => r.success).length;

      // Store emergency stop information
      await cache.setJSON('system:emergency_stop', {
        reason,
        timestamp: new Date().toISOString(),
        queuesPaused: successCount,
        totalQueues: queues.length
      }, 3600); // 1 hour TTL

      // Broadcast emergency stop to all clients
      webSocketService.broadcast({
        type: 'system.emergency_stop',
        data: {
          reason,
          queuesPaused: successCount,
          totalQueues: queues.length,
          timestamp: new Date().toISOString()
        }
      });

      console.log(`🚨 Emergency stop completed: ${successCount}/${queues.length} queues paused`);
      return successCount === queues.length;

    } catch (error) {
      console.error('❌ Emergency stop failed:', error);
      return false;
    }
  }

  // Resume processing after emergency stop
  public async resumeProcessing(): Promise<boolean> {
    try {
      console.log('▶️ Resuming processing after emergency stop...');

      // Resume all queues
      const queues = Object.values(JobType);
      const resumePromises = queues.map(async (jobType) => {
        try {
          await jobManager.resumeQueue(jobType);
          return { jobType, success: true };
        } catch (error) {
          console.error(`Failed to resume queue ${jobType}:`, error);
          return { jobType, success: false };
        }
      });

      const results = await Promise.all(resumePromises);
      const successCount = results.filter(r => r.success).length;

      // Clear emergency stop information
      await cache.del('system:emergency_stop');

      // Broadcast resumption to all clients
      webSocketService.broadcast({
        type: 'system.processing_resumed',
        data: {
          queuesResumed: successCount,
          totalQueues: queues.length,
          timestamp: new Date().toISOString()
        }
      });

      console.log(`▶️ Processing resumed: ${successCount}/${queues.length} queues resumed`);
      return successCount === queues.length;

    } catch (error) {
      console.error('❌ Failed to resume processing:', error);
      return false;
    }
  }
}

// Export singleton instance
export const backgroundJobService = BackgroundJobService.getInstance();