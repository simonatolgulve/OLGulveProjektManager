import { Router } from 'express';
import { jobManager } from '../services/job-manager';
import { queueManager, JobType } from '../lib/queue';
import { apiResponse } from '../lib/api-response';
import { cache } from '../lib/redis';

const router = Router();

// Get job queue dashboard statistics
router.get('/jobs/dashboard', async (req, res) => {
  try {
    const stats = await jobManager.getQueueStatistics();
    const performanceMetrics = await jobManager.getPerformanceMetrics();
    
    // Get recent job activity from cache
    const recentActivity = await cache.getJSON('jobs:recent_activity') || [];
    
    res.json(apiResponse.success({
      statistics: stats,
      performance: performanceMetrics,
      recentActivity,
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Error getting job dashboard:', error);
    res.status(500).json(apiResponse.error('Failed to get job dashboard', 500));
  }
});

// Get jobs by project
router.get('/jobs/project/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { status, limit = 50 } = req.query;
    
    let jobs = await jobManager.getJobsByProject(projectId);
    
    // Filter by status if specified
    if (status) {
      jobs = jobs.filter(job => job.state === status);
    }
    
    // Limit results
    jobs = jobs.slice(0, parseInt(limit as string));
    
    res.json(apiResponse.success({
      jobs,
      count: jobs.length,
      projectId
    }));
  } catch (error) {
    console.error('Error getting jobs by project:', error);
    res.status(500).json(apiResponse.error('Failed to get project jobs', 500));
  }
});

// Get jobs by user
router.get('/jobs/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const { status, limit = 50 } = req.query;
    
    let jobs = await jobManager.getJobsByUser(userId);
    
    // Filter by status if specified
    if (status) {
      jobs = jobs.filter(job => job.state === status);
    }
    
    // Limit results
    jobs = jobs.slice(0, parseInt(limit as string));
    
    res.json(apiResponse.success({
      jobs,
      count: jobs.length,
      userId
    }));
  } catch (error) {
    console.error('Error getting jobs by user:', error);
    res.status(500).json(apiResponse.error('Failed to get user jobs', 500));
  }
});

// Get specific job status
router.get('/jobs/:jobType/:jobId', async (req, res) => {
  try {
    const { jobType, jobId } = req.params;
    
    // Validate job type
    if (!Object.values(JobType).includes(jobType as JobType)) {
      return res.status(400).json(apiResponse.error('Invalid job type', 400));
    }
    
    const jobStatus = await jobManager.getJobStatus(jobType as JobType, jobId);
    
    if (jobStatus.error) {
      return res.status(404).json(apiResponse.error(jobStatus.error, 404));
    }
    
    res.json(apiResponse.success(jobStatus));
  } catch (error) {
    console.error('Error getting job status:', error);
    res.status(500).json(apiResponse.error('Failed to get job status', 500));
  }
});

// Retry a failed job
router.post('/jobs/:jobType/:jobId/retry', async (req, res) => {
  try {
    const { jobType, jobId } = req.params;
    
    // Validate job type
    if (!Object.values(JobType).includes(jobType as JobType)) {
      return res.status(400).json(apiResponse.error('Invalid job type', 400));
    }
    
    const success = await jobManager.retryJob(jobType as JobType, jobId);
    
    if (!success) {
      return res.status(400).json(apiResponse.error('Failed to retry job', 400));
    }
    
    res.json(apiResponse.success({ 
      message: 'Job retried successfully',
      jobType,
      jobId 
    }));
  } catch (error) {
    console.error('Error retrying job:', error);
    res.status(500).json(apiResponse.error('Failed to retry job', 500));
  }
});

// Cancel a job
router.delete('/jobs/:jobType/:jobId', async (req, res) => {
  try {
    const { jobType, jobId } = req.params;
    
    // Validate job type
    if (!Object.values(JobType).includes(jobType as JobType)) {
      return res.status(400).json(apiResponse.error('Invalid job type', 400));
    }
    
    const success = await jobManager.cancelJob(jobType as JobType, jobId);
    
    if (!success) {
      return res.status(400).json(apiResponse.error('Failed to cancel job', 400));
    }
    
    res.json(apiResponse.success({ 
      message: 'Job cancelled successfully',
      jobType,
      jobId 
    }));
  } catch (error) {
    console.error('Error cancelling job:', error);
    res.status(500).json(apiResponse.error('Failed to cancel job', 500));
  }
});

// Queue management endpoints

// Pause a queue
router.post('/jobs/queues/:jobType/pause', async (req, res) => {
  try {
    const { jobType } = req.params;
    
    // Validate job type
    if (!Object.values(JobType).includes(jobType as JobType)) {
      return res.status(400).json(apiResponse.error('Invalid job type', 400));
    }
    
    const success = await jobManager.pauseQueue(jobType as JobType);
    
    if (!success) {
      return res.status(400).json(apiResponse.error('Failed to pause queue', 400));
    }
    
    res.json(apiResponse.success({ 
      message: 'Queue paused successfully',
      jobType 
    }));
  } catch (error) {
    console.error('Error pausing queue:', error);
    res.status(500).json(apiResponse.error('Failed to pause queue', 500));
  }
});

// Resume a queue
router.post('/jobs/queues/:jobType/resume', async (req, res) => {
  try {
    const { jobType } = req.params;
    
    // Validate job type
    if (!Object.values(JobType).includes(jobType as JobType)) {
      return res.status(400).json(apiResponse.error('Invalid job type', 400));
    }
    
    const success = await jobManager.resumeQueue(jobType as JobType);
    
    if (!success) {
      return res.status(400).json(apiResponse.error('Failed to resume queue', 400));
    }
    
    res.json(apiResponse.success({ 
      message: 'Queue resumed successfully',
      jobType 
    }));
  } catch (error) {
    console.error('Error resuming queue:', error);
    res.status(500).json(apiResponse.error('Failed to resume queue', 500));
  }
});

// Get queue statistics
router.get('/jobs/queues/stats', async (req, res) => {
  try {
    const stats = await queueManager.getAllQueueStats();
    
    res.json(apiResponse.success({
      queues: stats,
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Error getting queue stats:', error);
    res.status(500).json(apiResponse.error('Failed to get queue statistics', 500));
  }
});

// Get performance metrics
router.get('/jobs/metrics', async (req, res) => {
  try {
    const metrics = await jobManager.getPerformanceMetrics();
    
    res.json(apiResponse.success(metrics));
  } catch (error) {
    console.error('Error getting performance metrics:', error);
    res.status(500).json(apiResponse.error('Failed to get performance metrics', 500));
  }
});

// Job creation endpoints

// Create document processing job
router.post('/jobs/document-processing', async (req, res) => {
  try {
    const { documentId, projectId, userId, filePath, options } = req.body;
    
    // Validate required fields
    if (!documentId || !projectId || !userId || !filePath) {
      return res.status(400).json(apiResponse.error('Missing required fields', 400));
    }
    
    const job = await jobManager.processDocument(
      documentId,
      projectId,
      userId,
      filePath,
      options
    );
    
    res.json(apiResponse.success({
      message: 'Document processing job created',
      jobId: job.id,
      documentId
    }));
  } catch (error) {
    console.error('Error creating document processing job:', error);
    res.status(500).json(apiResponse.error('Failed to create document processing job', 500));
  }
});

// Create PDF generation job
router.post('/jobs/pdf-generation', async (req, res) => {
  try {
    const { type, entityId, projectId, userId, templateOptions, priority } = req.body;
    
    // Validate required fields
    if (!type || !entityId || !projectId || !userId) {
      return res.status(400).json(apiResponse.error('Missing required fields', 400));
    }
    
    // Validate PDF type
    if (!['quote', 'estimate', 'report'].includes(type)) {
      return res.status(400).json(apiResponse.error('Invalid PDF type', 400));
    }
    
    const job = await jobManager.generatePDF(
      type,
      entityId,
      projectId,
      userId,
      templateOptions,
      priority
    );
    
    res.json(apiResponse.success({
      message: `${type} PDF generation job created`,
      jobId: job.id,
      entityId,
      type
    }));
  } catch (error) {
    console.error('Error creating PDF generation job:', error);
    res.status(500).json(apiResponse.error('Failed to create PDF generation job', 500));
  }
});

// Create notification job
router.post('/jobs/notification', async (req, res) => {
  try {
    const { type, recipient, message, subject, metadata, delay } = req.body;
    
    // Validate required fields
    if (!type || !recipient || !message) {
      return res.status(400).json(apiResponse.error('Missing required fields', 400));
    }
    
    // Validate notification type
    if (!['email', 'webhook'].includes(type)) {
      return res.status(400).json(apiResponse.error('Invalid notification type', 400));
    }
    
    const job = await jobManager.sendNotification(
      type,
      recipient,
      message,
      subject,
      metadata,
      delay || 0
    );
    
    res.json(apiResponse.success({
      message: `${type} notification job created`,
      jobId: job.id,
      recipient,
      type
    }));
  } catch (error) {
    console.error('Error creating notification job:', error);
    res.status(500).json(apiResponse.error('Failed to create notification job', 500));
  }
});

// Create bulk notification jobs
router.post('/jobs/notification/bulk', async (req, res) => {
  try {
    const { notifications, batchSize, delayBetweenBatches } = req.body;
    
    // Validate required fields
    if (!notifications || !Array.isArray(notifications) || notifications.length === 0) {
      return res.status(400).json(apiResponse.error('Invalid notifications array', 400));
    }
    
    // Validate each notification
    for (const notification of notifications) {
      if (!notification.type || !notification.recipient || !notification.message) {
        return res.status(400).json(apiResponse.error('Invalid notification format', 400));
      }
      
      if (!['email', 'webhook'].includes(notification.type)) {
        return res.status(400).json(apiResponse.error('Invalid notification type', 400));
      }
    }
    
    const jobs = await jobManager.sendBulkNotifications(
      notifications,
      batchSize || 10,
      delayBetweenBatches || 1000
    );
    
    res.json(apiResponse.success({
      message: `${jobs.length} notification jobs created`,
      jobIds: jobs.map(job => job.id),
      totalNotifications: notifications.length
    }));
  } catch (error) {
    console.error('Error creating bulk notification jobs:', error);
    res.status(500).json(apiResponse.error('Failed to create bulk notification jobs', 500));
  }
});

// Create maintenance job
router.post('/jobs/maintenance', async (req, res) => {
  try {
    const { type, options, delay } = req.body;
    
    // Validate required fields
    if (!type) {
      return res.status(400).json(apiResponse.error('Missing job type', 400));
    }
    
    // Validate maintenance type
    if (!['cleanup_temp', 'cleanup_jobs', 'backup', 'health_check'].includes(type)) {
      return res.status(400).json(apiResponse.error('Invalid maintenance type', 400));
    }
    
    const job = await jobManager.scheduleMaintenanceJob(
      type,
      options,
      delay || 0
    );
    
    res.json(apiResponse.success({
      message: `${type} maintenance job created`,
      jobId: job.id,
      type
    }));
  } catch (error) {
    console.error('Error creating maintenance job:', error);
    res.status(500).json(apiResponse.error('Failed to create maintenance job', 500));
  }
});

// Health check endpoint for job system
router.get('/jobs/health', async (req, res) => {
  try {
    const queueHealth = await queueManager.healthCheck();
    const redisHealth = await cache.ping();
    
    const healthy = queueHealth.healthy && redisHealth;
    
    res.status(healthy ? 200 : 503).json(apiResponse.success({
      healthy,
      components: {
        queues: queueHealth,
        redis: redisHealth
      },
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Error checking job system health:', error);
    res.status(503).json(apiResponse.error('Job system health check failed', 503));
  }
});

export default router;