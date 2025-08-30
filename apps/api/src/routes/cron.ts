import { Router } from 'express';
import { cronScheduler } from '../services/cron-scheduler';
import { apiResponse } from '../lib/api-response';

const router = Router();

// Get all scheduled jobs status
router.get('/cron/jobs', async (req, res) => {
  try {
    const jobs = await cronScheduler.getAllJobStatuses();
    
    res.json(apiResponse.success({
      jobs,
      count: jobs.length,
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Error getting cron jobs:', error);
    res.status(500).json(apiResponse.error('Failed to get cron jobs', 500));
  }
});

// Get specific job status
router.get('/cron/jobs/:jobName', async (req, res) => {
  try {
    const { jobName } = req.params;
    
    const jobStatus = await cronScheduler.getJobStatus(jobName);
    
    if (jobStatus.error) {
      return res.status(404).json(apiResponse.error(jobStatus.error, 404));
    }
    
    res.json(apiResponse.success(jobStatus));
  } catch (error) {
    console.error('Error getting cron job status:', error);
    res.status(500).json(apiResponse.error('Failed to get cron job status', 500));
  }
});

// Enable a scheduled job
router.post('/cron/jobs/:jobName/enable', async (req, res) => {
  try {
    const { jobName } = req.params;
    
    const success = cronScheduler.enableJob(jobName);
    
    if (!success) {
      return res.status(404).json(apiResponse.error('Job not found or failed to enable', 404));
    }
    
    res.json(apiResponse.success({
      message: 'Job enabled successfully',
      jobName,
      enabled: true
    }));
  } catch (error) {
    console.error('Error enabling cron job:', error);
    res.status(500).json(apiResponse.error('Failed to enable cron job', 500));
  }
});

// Disable a scheduled job
router.post('/cron/jobs/:jobName/disable', async (req, res) => {
  try {
    const { jobName } = req.params;
    
    const success = cronScheduler.disableJob(jobName);
    
    if (!success) {
      return res.status(404).json(apiResponse.error('Job not found or failed to disable', 404));
    }
    
    res.json(apiResponse.success({
      message: 'Job disabled successfully',
      jobName,
      enabled: false
    }));
  } catch (error) {
    console.error('Error disabling cron job:', error);
    res.status(500).json(apiResponse.error('Failed to disable cron job', 500));
  }
});

// Remove a scheduled job
router.delete('/cron/jobs/:jobName', async (req, res) => {
  try {
    const { jobName } = req.params;
    
    const success = cronScheduler.removeJob(jobName);
    
    if (!success) {
      return res.status(404).json(apiResponse.error('Job not found or failed to remove', 404));
    }
    
    res.json(apiResponse.success({
      message: 'Job removed successfully',
      jobName
    }));
  } catch (error) {
    console.error('Error removing cron job:', error);
    res.status(500).json(apiResponse.error('Failed to remove cron job', 500));
  }
});

// Create a new scheduled job
router.post('/cron/jobs', async (req, res) => {
  try {
    const { name, schedule, enabled = true } = req.body;
    
    // Validate required fields
    if (!name || !schedule) {
      return res.status(400).json(apiResponse.error('Missing required fields: name, schedule', 400));
    }
    
    // Basic cron validation (basic check)
    const cronRegex = /^(\*|[0-5]?\d|\*\/\d+) (\*|[01]?\d|2[0-3]|\*\/\d+) (\*|[12]?\d|3[01]|\*\/\d+) (\*|[01]?\d|\*\/\d+) (\*|[0-6]|\*\/\d+)$/;
    if (!cronRegex.test(schedule)) {
      return res.status(400).json(apiResponse.error('Invalid cron expression', 400));
    }
    
    // For security reasons, only allow predefined job types
    const allowedJobTypes = [
      'cleanup-temp-files',
      'cleanup-old-jobs',
      'health-check',
      'data-backup',
      'process-pending-ai',
      'generate-daily-reports',
      'send-digest-notifications',
      'cache-warmup',
      'database-maintenance'
    ];
    
    if (!allowedJobTypes.includes(name)) {
      return res.status(400).json(apiResponse.error('Job type not allowed', 400));
    }
    
    // Note: For security, we don't allow creating arbitrary jobs via API
    // This endpoint could be extended to allow specific predefined job types
    
    res.status(501).json(apiResponse.error('Creating custom jobs via API is not implemented for security reasons', 501));
  } catch (error) {
    console.error('Error creating cron job:', error);
    res.status(500).json(apiResponse.error('Failed to create cron job', 500));
  }
});

// Get cron job statistics
router.get('/cron/stats', async (req, res) => {
  try {
    const jobs = await cronScheduler.getAllJobStatuses();
    
    const stats = {
      totalJobs: jobs.length,
      enabledJobs: jobs.filter(job => job.enabled).length,
      disabledJobs: jobs.filter(job => !job.enabled).length,
      jobsWithErrors: jobs.filter(job => job.error).length,
      recentlyRun: jobs.filter(job => {
        if (!job.lastRun) return false;
        const lastRun = new Date(job.lastRun);
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        return lastRun > oneHourAgo;
      }).length
    };
    
    res.json(apiResponse.success({
      statistics: stats,
      jobs: jobs.map(job => ({
        name: job.name,
        schedule: job.schedule,
        enabled: job.enabled,
        lastRun: job.lastRun,
        success: job.success,
        error: job.error
      })),
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Error getting cron statistics:', error);
    res.status(500).json(apiResponse.error('Failed to get cron statistics', 500));
  }
});

export default router;