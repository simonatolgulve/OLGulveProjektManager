import express from 'express';
import { DisasterRecoveryService } from '../services/disaster-recovery';
import { RetryQueueService } from '../services/retry-queue';
import { MonitoringAlertingService } from '../services/monitoring-alerting';
import { getFailedMessages, retryFromDeadLetterQueue, getQueueMetrics } from '../lib/rabbitmq';
import path from 'path';

const router = express.Router();

// Initialize services
const drService = new DisasterRecoveryService({
  backupDir: process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'),
  retentionDays: parseInt(process.env.BACKUP_RETENTION_DAYS || '30'),
  drillMode: false,
  notificationWebhook: process.env.BACKUP_WEBHOOK_URL,
  monitoringInterval: 30000,
});

const retryQueueService = new RetryQueueService({
  name: 'disaster-recovery-retry',
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD,
  },
  defaultRetryPolicy: {
    maxAttempts: 3,
    backoffType: 'exponential',
    baseDelay: 5000,
    maxDelay: 60000,
    jitter: true,
  },
  deadLetterQueue: 'disaster-recovery-dlq',
  maxConcurrency: 5,
  enableMetrics: true,
});

const monitoringService = new MonitoringAlertingService();

// Initialize services on startup
(async () => {
  try {
    await drService.initialize();
    await retryQueueService.initialize();
    await monitoringService.initialize();
    console.log('🛡️ Disaster Recovery APIs initialized');
  } catch (error) {
    console.error('❌ Failed to initialize DR services:', error);
  }
})();

/**
 * Get disaster recovery system status
 */
router.get('/status', async (req, res) => {
  try {
    const [drMetrics, healthStatus, queueStats] = await Promise.all([
      drService.getMetrics(),
      monitoringService.getHealthStatus(),
      retryQueueService.getRetryQueueStats(),
    ]);

    res.json({
      timestamp: new Date(),
      disasterRecovery: {
        lastBackup: drMetrics.lastBackup,
        nextBackup: drMetrics.nextScheduledBackup,
        backupHealth: drMetrics.backupHealth,
        recoveryMetrics: {
          rto: drMetrics.rto,
          rpo: drMetrics.rpo,
          availabilityPercentage: drMetrics.availabilityPercentage,
        },
      },
      systemHealth: healthStatus,
      retryQueues: queueStats,
    });
  } catch (error) {
    console.error('❌ Failed to get DR status:', error);
    res.status(500).json({ error: 'Failed to get disaster recovery status' });
  }
});

/**
 * Create full backup
 */
router.post('/backup/full', async (req, res) => {
  try {
    const manifest = await drService.createFullBackup();
    
    res.json({
      success: true,
      manifest,
      message: 'Full backup completed successfully',
    });
  } catch (error) {
    console.error('❌ Full backup failed:', error);
    res.status(500).json({ 
      success: false,
      error: 'Full backup failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Run disaster recovery drill
 */
router.post('/drill', async (req, res) => {
  try {
    const drillResult = await drService.runDisasterRecoveryDrill();
    
    res.json({
      success: drillResult.success,
      result: drillResult,
      message: drillResult.success ? 'Disaster recovery drill passed' : 'Disaster recovery drill failed',
    });
  } catch (error) {
    console.error('❌ DR drill failed:', error);
    res.status(500).json({ 
      success: false,
      error: 'Disaster recovery drill failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Restore from backup
 */
router.post('/restore', async (req, res) => {
  try {
    const { backupTimestamp, drillMode = true } = req.body;
    
    if (!backupTimestamp) {
      return res.status(400).json({ 
        error: 'Backup timestamp is required' 
      });
    }
    
    await drService.restoreFromBackup(backupTimestamp, drillMode);
    
    res.json({
      success: true,
      message: `${drillMode ? 'Drill' : 'Production'} restore completed successfully`,
    });
  } catch (error) {
    console.error('❌ Restore failed:', error);
    res.status(500).json({ 
      success: false,
      error: 'Restore operation failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get failed jobs from retry system
 */
router.get('/failed-jobs', async (req, res) => {
  try {
    const {
      queueName,
      errorType,
      startDate,
      endDate,
      canRetry,
      offset = 0,
      limit = 50
    } = req.query;

    const filters: any = {};
    
    if (queueName) filters.queueName = queueName as string;
    if (errorType) filters.errorType = errorType as string;
    if (canRetry !== undefined) filters.canRetry = canRetry === 'true';
    if (startDate && endDate) {
      filters.dateRange = {
        start: new Date(startDate as string),
        end: new Date(endDate as string),
      };
    }

    const pagination = {
      offset: parseInt(offset as string) || 0,
      limit: Math.min(parseInt(limit as string) || 50, 200), // Max 200
    };

    const result = await retryQueueService.getFailedJobs(filters, pagination);
    
    res.json({
      success: true,
      data: result.jobs,
      pagination: {
        offset: pagination.offset,
        limit: pagination.limit,
        total: result.total,
        hasMore: (pagination.offset + pagination.limit) < result.total,
      },
    });
  } catch (error) {
    console.error('❌ Failed to get failed jobs:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve failed jobs',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Retry single failed job
 */
router.post('/failed-jobs/:jobId/retry', async (req, res) => {
  try {
    const { jobId } = req.params;
    const { retryPolicy } = req.body;
    
    const result = await retryQueueService.manualRetry(jobId, retryPolicy);
    
    res.json({
      success: true,
      jobId: result.id,
      message: 'Job queued for retry successfully',
    });
  } catch (error) {
    console.error(`❌ Failed to retry job ${req.params.jobId}:`, error);
    res.status(500).json({ 
      error: 'Failed to retry job',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Batch retry multiple failed jobs
 */
router.post('/failed-jobs/batch-retry', async (req, res) => {
  try {
    const { jobIds, retryPolicy } = req.body;
    
    if (!Array.isArray(jobIds) || jobIds.length === 0) {
      return res.status(400).json({ 
        error: 'jobIds array is required and must not be empty' 
      });
    }
    
    if (jobIds.length > 100) {
      return res.status(400).json({ 
        error: 'Maximum 100 jobs can be retried at once' 
      });
    }
    
    const result = await retryQueueService.batchRetry(jobIds, retryPolicy);
    
    res.json({
      success: true,
      result,
      message: `Successfully queued ${result.successful.length} jobs for retry`,
    });
  } catch (error) {
    console.error('❌ Batch retry failed:', error);
    res.status(500).json({ 
      error: 'Batch retry operation failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get RabbitMQ failed messages
 */
router.get('/rabbitmq/failed-messages', async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const maxLimit = Math.min(parseInt(limit as string) || 50, 200);
    
    const failedMessages = await getFailedMessages(maxLimit);
    
    res.json({
      success: true,
      data: failedMessages,
      count: failedMessages.length,
    });
  } catch (error) {
    console.error('❌ Failed to get RabbitMQ failed messages:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve failed messages',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Retry RabbitMQ failed message
 */
router.post('/rabbitmq/failed-messages/:messageId/retry', async (req, res) => {
  try {
    const { messageId } = req.params;
    const { targetQueue } = req.body;
    
    const success = await retryFromDeadLetterQueue(messageId, targetQueue);
    
    if (success) {
      res.json({
        success: true,
        message: 'Message successfully retried',
      });
    } else {
      res.status(404).json({
        success: false,
        error: 'Message not found or retry failed',
      });
    }
  } catch (error) {
    console.error(`❌ Failed to retry RabbitMQ message ${req.params.messageId}:`, error);
    res.status(500).json({ 
      error: 'Failed to retry message',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get queue metrics and health
 */
router.get('/queues/metrics', async (req, res) => {
  try {
    const metrics = await getQueueMetrics();
    
    res.json({
      success: true,
      data: metrics,
      timestamp: new Date(),
    });
  } catch (error) {
    console.error('❌ Failed to get queue metrics:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve queue metrics',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get monitoring alerts
 */
router.get('/alerts', async (req, res) => {
  try {
    const {
      severity,
      resolved,
      startDate,
      endDate,
      ruleId
    } = req.query;

    const filters: any = {};
    
    if (severity) {
      filters.severity = (severity as string).split(',');
    }
    if (resolved !== undefined) {
      filters.resolved = resolved === 'true';
    }
    if (startDate && endDate) {
      filters.timeRange = {
        start: new Date(startDate as string),
        end: new Date(endDate as string),
      };
    }
    if (ruleId) {
      filters.ruleId = ruleId as string;
    }

    const alerts = monitoringService.getAlerts(filters);
    
    res.json({
      success: true,
      data: alerts,
      count: alerts.length,
    });
  } catch (error) {
    console.error('❌ Failed to get alerts:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve alerts',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Acknowledge alert
 */
router.post('/alerts/:alertId/acknowledge', async (req, res) => {
  try {
    const { alertId } = req.params;
    const { userId, note } = req.body;
    
    if (!userId) {
      return res.status(400).json({ 
        error: 'userId is required' 
      });
    }
    
    const success = monitoringService.acknowledgeAlert(alertId, userId, note);
    
    if (success) {
      res.json({
        success: true,
        message: 'Alert acknowledged successfully',
      });
    } else {
      res.status(404).json({
        success: false,
        error: 'Alert not found or already resolved',
      });
    }
  } catch (error) {
    console.error(`❌ Failed to acknowledge alert ${req.params.alertId}:`, error);
    res.status(500).json({ 
      error: 'Failed to acknowledge alert',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Resolve alert
 */
router.post('/alerts/:alertId/resolve', async (req, res) => {
  try {
    const { alertId } = req.params;
    const { userId } = req.body;
    
    const success = monitoringService.resolveAlert(alertId, userId);
    
    if (success) {
      res.json({
        success: true,
        message: 'Alert resolved successfully',
      });
    } else {
      res.status(404).json({
        success: false,
        error: 'Alert not found or already resolved',
      });
    }
  } catch (error) {
    console.error(`❌ Failed to resolve alert ${req.params.alertId}:`, error);
    res.status(500).json({ 
      error: 'Failed to resolve alert',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get current system metrics
 */
router.get('/metrics', async (req, res) => {
  try {
    const metrics = await monitoringService.getCurrentMetrics();
    
    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    console.error('❌ Failed to get system metrics:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve system metrics',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get historical metrics
 */
router.get('/metrics/historical', async (req, res) => {
  try {
    const { hours = 1 } = req.query;
    const hoursNum = Math.min(parseInt(hours as string) || 1, 24); // Max 24 hours
    
    const metrics = monitoringService.getHistoricalMetrics(hoursNum);
    
    res.json({
      success: true,
      data: metrics,
      timeRange: {
        hours: hoursNum,
        from: new Date(Date.now() - hoursNum * 60 * 60 * 1000),
        to: new Date(),
      },
    });
  } catch (error) {
    console.error('❌ Failed to get historical metrics:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve historical metrics',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('🛑 Shutting down disaster recovery services...');
  await Promise.all([
    drService.shutdown(),
    retryQueueService.shutdown(),
    monitoringService.shutdown(),
  ]);
  console.log('✅ Disaster recovery services shutdown complete');
});

export default router;