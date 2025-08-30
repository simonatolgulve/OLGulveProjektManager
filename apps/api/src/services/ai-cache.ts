import { redisPool } from '../lib/redis-cluster';
import crypto from 'crypto';

interface AIProcessingResult {
  documentId: string;
  processingType: string;
  result: any;
  confidence: number;
  metadata: {
    modelVersion: string;
    processingTime: number;
    timestamp: Date;
    fileSize: number;
    fileName: string;
  };
  status: 'completed' | 'processing' | 'failed';
  errorMessage?: string;
}

interface AIProcessingQueue {
  id: string;
  documentId: string;
  processingType: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  queuedAt: Date;
  startedAt?: Date;
  estimatedCompletionTime?: Date;
  retryCount: number;
  maxRetries: number;
}

interface ModelPerformanceMetrics {
  modelVersion: string;
  totalProcessed: number;
  averageProcessingTime: number;
  averageConfidence: number;
  successRate: number;
  errorCount: number;
  lastUsed: Date;
}

export class AICacheService {
  private readonly AI_RESULT_PREFIX = 'ai:result:';
  private readonly AI_QUEUE_PREFIX = 'ai:queue:';
  private readonly AI_PROCESSING_PREFIX = 'ai:processing:';
  private readonly AI_METRICS_PREFIX = 'ai:metrics:';
  private readonly DOCUMENT_AI_INDEX = 'ai:document:';
  
  // Processing types
  private readonly PROCESSING_TYPES = [
    'room_detection',
    'object_detection',
    'ocr',
    'measurement_extraction',
    'material_classification',
    'image_segmentation',
    'quality_assessment',
  ] as const;

  // TTL configurations (in seconds)
  private readonly RESULT_TTL = 7 * 24 * 60 * 60; // 7 days
  private readonly QUEUE_TTL = 24 * 60 * 60; // 24 hours
  private readonly PROCESSING_TTL = 2 * 60 * 60; // 2 hours
  private readonly METRICS_TTL = 30 * 24 * 60 * 60; // 30 days

  /**
   * Generate cache key for AI processing result
   */
  private generateResultKey(documentId: string, processingType: string): string {
    return `${this.AI_RESULT_PREFIX}${documentId}:${processingType}`;
  }

  /**
   * Generate processing job ID
   */
  private generateJobId(documentId: string, processingType: string): string {
    const timestamp = Date.now();
    const hash = crypto.createHash('sha256')
      .update(`${documentId}:${processingType}:${timestamp}`)
      .digest('hex')
      .substring(0, 8);
    return `job_${hash}`;
  }

  /**
   * Store AI processing result
   */
  async storeResult(
    documentId: string,
    processingType: string,
    result: any,
    confidence: number,
    metadata: Omit<AIProcessingResult['metadata'], 'timestamp'>
  ): Promise<boolean> {
    try {
      const resultKey = this.generateResultKey(documentId, processingType);
      const documentIndexKey = `${this.DOCUMENT_AI_INDEX}${documentId}`;

      const aiResult: AIProcessingResult = {
        documentId,
        processingType,
        result,
        confidence,
        metadata: {
          ...metadata,
          timestamp: new Date(),
        },
        status: 'completed',
      };

      const pipeline = await redisPool.multi();
      
      // Store the result
      pipeline.setJSON(resultKey, aiResult, this.RESULT_TTL);
      
      // Index by document for easy retrieval
      pipeline.sadd(documentIndexKey, processingType);
      pipeline.expire(documentIndexKey, this.RESULT_TTL);
      
      // Update model metrics
      const metricsKey = `${this.AI_METRICS_PREFIX}${metadata.modelVersion}`;
      pipeline.hincrby(metricsKey, 'total_processed', 1);
      pipeline.hset(metricsKey, 'last_used', new Date().toISOString());
      pipeline.expire(metricsKey, this.METRICS_TTL);

      await pipeline.exec();

      // Update performance metrics asynchronously
      this.updateModelMetrics(metadata.modelVersion, metadata.processingTime, confidence);

      console.log(`✅ AI result stored: ${documentId} - ${processingType} (confidence: ${confidence})`);
      return true;
    } catch (error) {
      console.error(`❌ Error storing AI result for ${documentId}:${processingType}:`, error);
      return false;
    }
  }

  /**
   * Retrieve AI processing result
   */
  async getResult(documentId: string, processingType: string): Promise<AIProcessingResult | null> {
    try {
      const resultKey = this.generateResultKey(documentId, processingType);
      const result = await redisPool.getJSON<AIProcessingResult>(resultKey);
      
      if (result) {
        console.log(`🎯 AI result cache hit: ${documentId} - ${processingType}`);
      }
      
      return result;
    } catch (error) {
      console.error(`❌ Error getting AI result for ${documentId}:${processingType}:`, error);
      return null;
    }
  }

  /**
   * Get all AI results for a document
   */
  async getDocumentResults(documentId: string): Promise<Record<string, AIProcessingResult>> {
    try {
      const documentIndexKey = `${this.DOCUMENT_AI_INDEX}${documentId}`;
      const processingTypes = await redisPool.smembers(documentIndexKey);
      
      if (processingTypes.length === 0) {
        return {};
      }

      const results: Record<string, AIProcessingResult> = {};
      const pipeline = await redisPool.multi();

      for (const processingType of processingTypes) {
        const resultKey = this.generateResultKey(documentId, processingType);
        pipeline.get(resultKey);
      }

      const pipelineResults = await pipeline.exec();
      
      for (let i = 0; i < processingTypes.length; i++) {
        const processingType = processingTypes[i];
        const resultData = pipelineResults?.[i]?.[1] as string;
        
        if (resultData) {
          try {
            results[processingType] = JSON.parse(resultData);
          } catch (parseError) {
            console.error(`❌ Error parsing AI result for ${documentId}:${processingType}:`, parseError);
          }
        }
      }

      return results;
    } catch (error) {
      console.error(`❌ Error getting document AI results for ${documentId}:`, error);
      return {};
    }
  }

  /**
   * Queue AI processing job
   */
  async queueProcessing(
    documentId: string,
    processingType: string,
    priority: AIProcessingQueue['priority'] = 'medium',
    maxRetries: number = 3
  ): Promise<string> {
    try {
      const jobId = this.generateJobId(documentId, processingType);
      const queueKey = `${this.AI_QUEUE_PREFIX}${jobId}`;
      const processingQueueKey = `ai:queue:${priority}`;

      const queueItem: AIProcessingQueue = {
        id: jobId,
        documentId,
        processingType,
        priority,
        queuedAt: new Date(),
        retryCount: 0,
        maxRetries,
      };

      const pipeline = await redisPool.multi();
      
      // Store queue item details
      pipeline.setJSON(queueKey, queueItem, this.QUEUE_TTL);
      
      // Add to priority queue
      const priorityScore = this.getPriorityScore(priority);
      pipeline.zadd(processingQueueKey, priorityScore, jobId);
      
      await pipeline.exec();

      console.log(`📋 AI processing queued: ${jobId} (${documentId} - ${processingType})`);
      return jobId;
    } catch (error) {
      console.error(`❌ Error queueing AI processing for ${documentId}:${processingType}:`, error);
      throw error;
    }
  }

  /**
   * Get priority score for queue ordering
   */
  private getPriorityScore(priority: AIProcessingQueue['priority']): number {
    const scores = {
      low: 1,
      medium: 2,
      high: 3,
      critical: 4,
    };
    return scores[priority] * 1000 + Date.now(); // Higher priority + FIFO within priority
  }

  /**
   * Get next processing job from queue
   */
  async getNextJob(priority: AIProcessingQueue['priority'] = 'medium'): Promise<AIProcessingQueue | null> {
    try {
      const processingQueueKey = `ai:queue:${priority}`;
      
      // Get highest priority job
      const jobIds = await redisPool.zrevrange(processingQueueKey, 0, 0);
      
      if (jobIds.length === 0) {
        return null;
      }

      const jobId = jobIds[0];
      const queueKey = `${this.AI_QUEUE_PREFIX}${jobId}`;
      const jobData = await redisPool.getJSON<AIProcessingQueue>(queueKey);
      
      if (!jobData) {
        // Clean up stale queue entry
        await redisPool.zrem(processingQueueKey, jobId);
        return null;
      }

      // Mark as processing
      await this.markJobProcessing(jobId);
      
      // Remove from queue
      await redisPool.zrem(processingQueueKey, jobId);

      return jobData;
    } catch (error) {
      console.error(`❌ Error getting next AI job:`, error);
      return null;
    }
  }

  /**
   * Mark job as processing
   */
  async markJobProcessing(jobId: string): Promise<void> {
    try {
      const queueKey = `${this.AI_QUEUE_PREFIX}${jobId}`;
      const processingKey = `${this.AI_PROCESSING_PREFIX}${jobId}`;
      
      const jobData = await redisPool.getJSON<AIProcessingQueue>(queueKey);
      if (jobData) {
        jobData.startedAt = new Date();
        jobData.estimatedCompletionTime = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes estimate
        
        await redisPool.setJSON(processingKey, jobData, this.PROCESSING_TTL);
      }
    } catch (error) {
      console.error(`❌ Error marking job as processing: ${jobId}:`, error);
    }
  }

  /**
   * Complete processing job
   */
  async completeJob(jobId: string, success: boolean = true, errorMessage?: string): Promise<void> {
    try {
      const queueKey = `${this.AI_QUEUE_PREFIX}${jobId}`;
      const processingKey = `${this.AI_PROCESSING_PREFIX}${jobId}`;
      
      // Clean up queue and processing entries
      await redisPool.del([queueKey, processingKey]);
      
      if (!success && errorMessage) {
        console.error(`❌ AI processing job failed: ${jobId} - ${errorMessage}`);
        
        // TODO: Implement retry logic here
        await this.handleJobRetry(jobId, errorMessage);
      } else {
        console.log(`✅ AI processing job completed: ${jobId}`);
      }
    } catch (error) {
      console.error(`❌ Error completing job ${jobId}:`, error);
    }
  }

  /**
   * Handle job retry
   */
  private async handleJobRetry(jobId: string, errorMessage: string): Promise<void> {
    try {
      // Implementation for job retry logic
      // This would check retry count and requeue if within limits
      console.log(`🔄 Handling retry for job: ${jobId}`);
    } catch (error) {
      console.error(`❌ Error handling job retry for ${jobId}:`, error);
    }
  }

  /**
   * Get processing queue status
   */
  async getQueueStatus(): Promise<{
    low: number;
    medium: number;
    high: number;
    critical: number;
    processing: number;
  }> {
    try {
      const [low, medium, high, critical] = await Promise.all([
        redisPool.zcard('ai:queue:low'),
        redisPool.zcard('ai:queue:medium'),
        redisPool.zcard('ai:queue:high'),
        redisPool.zcard('ai:queue:critical'),
      ]);

      const processingKeys = await redisPool.keys(`${this.AI_PROCESSING_PREFIX}*`);
      const processing = processingKeys.length;

      return { low, medium, high, critical, processing };
    } catch (error) {
      console.error('❌ Error getting queue status:', error);
      return { low: 0, medium: 0, high: 0, critical: 0, processing: 0 };
    }
  }

  /**
   * Update model performance metrics
   */
  private async updateModelMetrics(
    modelVersion: string,
    processingTime: number,
    confidence: number
  ): Promise<void> {
    try {
      const metricsKey = `${this.AI_METRICS_PREFIX}${modelVersion}`;
      
      // Get current metrics
      const currentMetrics = await redisPool.hmget(
        metricsKey,
        'total_processed',
        'total_processing_time',
        'total_confidence',
        'success_count'
      );

      const totalProcessed = parseInt(currentMetrics[0] || '0');
      const totalProcessingTime = parseFloat(currentMetrics[1] || '0');
      const totalConfidence = parseFloat(currentMetrics[2] || '0');
      const successCount = parseInt(currentMetrics[3] || '0');

      // Calculate new averages
      const newTotalProcessed = totalProcessed + 1;
      const newTotalProcessingTime = totalProcessingTime + processingTime;
      const newTotalConfidence = totalConfidence + confidence;
      const newSuccessCount = successCount + 1;

      const avgProcessingTime = newTotalProcessingTime / newTotalProcessed;
      const avgConfidence = newTotalConfidence / newTotalProcessed;
      const successRate = newSuccessCount / newTotalProcessed;

      // Update metrics
      await redisPool.hmset(metricsKey, {
        total_processed: newTotalProcessed.toString(),
        total_processing_time: newTotalProcessingTime.toString(),
        total_confidence: newTotalConfidence.toString(),
        success_count: newSuccessCount.toString(),
        avg_processing_time: avgProcessingTime.toFixed(2),
        avg_confidence: avgConfidence.toFixed(4),
        success_rate: successRate.toFixed(4),
      });

    } catch (error) {
      console.error(`❌ Error updating model metrics for ${modelVersion}:`, error);
    }
  }

  /**
   * Get model performance metrics
   */
  async getModelMetrics(modelVersion?: string): Promise<Record<string, ModelPerformanceMetrics> | ModelPerformanceMetrics | null> {
    try {
      if (modelVersion) {
        const metricsKey = `${this.AI_METRICS_PREFIX}${modelVersion}`;
        const metrics = await redisPool.hgetall(metricsKey);
        
        if (Object.keys(metrics).length === 0) {
          return null;
        }

        return {
          modelVersion,
          totalProcessed: parseInt(metrics.total_processed || '0'),
          averageProcessingTime: parseFloat(metrics.avg_processing_time || '0'),
          averageConfidence: parseFloat(metrics.avg_confidence || '0'),
          successRate: parseFloat(metrics.success_rate || '0'),
          errorCount: parseInt(metrics.error_count || '0'),
          lastUsed: new Date(metrics.last_used || new Date().toISOString()),
        };
      } else {
        // Get all model metrics
        const metricsKeys = await redisPool.keys(`${this.AI_METRICS_PREFIX}*`);
        const allMetrics: Record<string, ModelPerformanceMetrics> = {};

        for (const key of metricsKeys) {
          const modelVersion = key.replace(this.AI_METRICS_PREFIX, '');
          const metrics = await this.getModelMetrics(modelVersion) as ModelPerformanceMetrics;
          if (metrics) {
            allMetrics[modelVersion] = metrics;
          }
        }

        return allMetrics;
      }
    } catch (error) {
      console.error('❌ Error getting model metrics:', error);
      return modelVersion ? null : {};
    }
  }

  /**
   * Invalidate AI results for document
   */
  async invalidateDocumentResults(documentId: string): Promise<number> {
    try {
      const documentIndexKey = `${this.DOCUMENT_AI_INDEX}${documentId}`;
      const processingTypes = await redisPool.smembers(documentIndexKey);
      
      if (processingTypes.length === 0) {
        return 0;
      }

      const keysToDelete = [documentIndexKey];
      for (const processingType of processingTypes) {
        keysToDelete.push(this.generateResultKey(documentId, processingType));
      }

      const deleted = await redisPool.del(keysToDelete);
      console.log(`🗑️ Invalidated ${deleted} AI cache entries for document: ${documentId}`);
      
      return deleted;
    } catch (error) {
      console.error(`❌ Error invalidating AI results for document ${documentId}:`, error);
      return 0;
    }
  }

  /**
   * Get AI processing statistics
   */
  async getProcessingStats(): Promise<{
    totalResults: number;
    resultsByType: Record<string, number>;
    averageConfidence: number;
    queueStatus: Awaited<ReturnType<typeof this.getQueueStatus>>;
  }> {
    try {
      const resultKeys = await redisPool.keys(`${this.AI_RESULT_PREFIX}*`);
      const totalResults = resultKeys.length;
      
      const resultsByType: Record<string, number> = {};
      let totalConfidence = 0;
      let resultCount = 0;

      // Sample a subset for performance
      const sampleKeys = resultKeys.slice(0, Math.min(100, resultKeys.length));
      
      for (const key of sampleKeys) {
        const result = await redisPool.getJSON<AIProcessingResult>(key);
        if (result) {
          resultsByType[result.processingType] = (resultsByType[result.processingType] || 0) + 1;
          totalConfidence += result.confidence;
          resultCount++;
        }
      }

      const averageConfidence = resultCount > 0 ? totalConfidence / resultCount : 0;
      const queueStatus = await this.getQueueStatus();

      return {
        totalResults,
        resultsByType,
        averageConfidence,
        queueStatus,
      };
    } catch (error) {
      console.error('❌ Error getting AI processing stats:', error);
      return {
        totalResults: 0,
        resultsByType: {},
        averageConfidence: 0,
        queueStatus: { low: 0, medium: 0, high: 0, critical: 0, processing: 0 },
      };
    }
  }

  /**
   * Clear all AI cache data
   */
  async clearAllCache(): Promise<number> {
    try {
      const patterns = [
        `${this.AI_RESULT_PREFIX}*`,
        `${this.AI_QUEUE_PREFIX}*`,
        `${this.AI_PROCESSING_PREFIX}*`,
        `${this.DOCUMENT_AI_INDEX}*`,
        'ai:queue:*',
      ];

      let totalDeleted = 0;
      
      for (const pattern of patterns) {
        const keys = await redisPool.keys(pattern);
        if (keys.length > 0) {
          const deleted = await redisPool.del(keys);
          totalDeleted += deleted;
        }
      }

      console.log(`🗑️ Cleared ${totalDeleted} AI cache entries`);
      return totalDeleted;
    } catch (error) {
      console.error('❌ Error clearing AI cache:', error);
      return 0;
    }
  }

  /**
   * Check if document has been processed
   */
  async isDocumentProcessed(documentId: string, processingType: string): Promise<boolean> {
    try {
      const resultKey = this.generateResultKey(documentId, processingType);
      const exists = await redisPool.exists(resultKey);
      return exists === 1;
    } catch (error) {
      console.error(`❌ Error checking if document is processed:`, error);
      return false;
    }
  }

  /**
   * Get documents pending AI processing
   */
  async getPendingDocuments(): Promise<string[]> {
    try {
      const allQueues = ['low', 'medium', 'high', 'critical'];
      const pendingDocuments = new Set<string>();

      for (const priority of allQueues) {
        const queueKey = `ai:queue:${priority}`;
        const jobIds = await redisPool.zrange(queueKey, 0, -1);
        
        for (const jobId of jobIds) {
          const jobKey = `${this.AI_QUEUE_PREFIX}${jobId}`;
          const jobData = await redisPool.getJSON<AIProcessingQueue>(jobKey);
          
          if (jobData) {
            pendingDocuments.add(jobData.documentId);
          }
        }
      }

      return Array.from(pendingDocuments);
    } catch (error) {
      console.error('❌ Error getting pending documents:', error);
      return [];
    }
  }
}

// Export singleton instance
export const aiCache = new AICacheService();