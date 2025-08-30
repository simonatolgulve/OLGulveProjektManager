import request from 'supertest';
import { app } from '../main';
import { queueManager, JobType } from '../lib/queue';
import { jobManager } from '../services/job-manager';
import { cache } from '../lib/redis';

// Mock Redis and queue operations for testing
jest.mock('../lib/redis', () => ({
  cache: {
    ping: jest.fn().mockResolvedValue(true),
    setJSON: jest.fn().mockResolvedValue(true),
    getJSON: jest.fn().mockResolvedValue(null),
    del: jest.fn().mockResolvedValue(true)
  },
  initializeRedis: jest.fn().mockResolvedValue(undefined),
  closeRedisConnections: jest.fn().mockResolvedValue(undefined)
}));

jest.mock('../lib/queue', () => ({
  JobType: {
    DOCUMENT_PROCESSING: 'document:processing',
    QUOTE_PDF_GENERATION: 'pdf:quote-generation',
    EMAIL_NOTIFICATION: 'notification:email'
  },
  JobPriority: {
    HIGH: 2,
    NORMAL: 3,
    LOW: 4
  },
  queueManager: {
    getAllQueueStats: jest.fn().mockResolvedValue([
      {
        name: 'document-processing',
        waiting: 2,
        active: 1,
        completed: 10,
        failed: 0,
        delayed: 0,
        total: 13
      }
    ]),
    healthCheck: jest.fn().mockResolvedValue({
      healthy: true,
      queues: [{ name: 'document-processing', status: 'healthy' }]
    })
  }
}));

jest.mock('../services/job-manager', () => ({
  jobManager: {
    getQueueStatistics: jest.fn().mockResolvedValue({
      queues: [
        {
          name: 'document-processing',
          waiting: 2,
          active: 1,
          completed: 10,
          failed: 0,
          delayed: 0,
          total: 13
        }
      ],
      health: { healthy: true }
    }),
    getPerformanceMetrics: jest.fn().mockResolvedValue({
      totalJobs: 13,
      activeJobs: 1,
      completedJobs: 10,
      failedJobs: 0,
      successRate: 100,
      failureRate: 0,
      queueHealth: true
    }),
    getJobsByProject: jest.fn().mockResolvedValue([
      {
        id: 'job-1',
        name: 'document:processing',
        queue: 'document-processing',
        state: 'completed',
        progress: 100,
        createdAt: '2024-01-01T00:00:00.000Z',
        data: { documentId: 'doc-1', projectId: 'proj-1' }
      }
    ]),
    getJobStatus: jest.fn().mockResolvedValue({
      id: 'job-1',
      name: 'document:processing',
      data: { documentId: 'doc-1' },
      progress: 100,
      state: 'completed',
      createdAt: '2024-01-01T00:00:00.000Z',
      processedOn: '2024-01-01T00:01:00.000Z',
      finishedOn: '2024-01-01T00:02:00.000Z',
      attemptsMade: 1,
      failedReason: null,
      returnvalue: { success: true }
    }),
    processDocument: jest.fn().mockResolvedValue({
      id: 'job-new',
      name: 'document:processing'
    }),
    retryJob: jest.fn().mockResolvedValue(true),
    cancelJob: jest.fn().mockResolvedValue(true)
  }
}));

describe('Jobs API', () => {
  describe('GET /api/jobs/dashboard', () => {
    it('should return job dashboard data', async () => {
      const response = await request(app)
        .get('/api/jobs/dashboard')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('statistics');
      expect(response.body.data).toHaveProperty('performance');
      expect(response.body.data.statistics.queues).toHaveLength(1);
    });
  });

  describe('GET /api/jobs/project/:projectId', () => {
    it('should return jobs for a specific project', async () => {
      const response = await request(app)
        .get('/api/jobs/project/proj-1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.jobs).toHaveLength(1);
      expect(response.body.data.jobs[0]).toHaveProperty('id', 'job-1');
      expect(response.body.data.projectId).toBe('proj-1');
    });

    it('should filter jobs by status', async () => {
      const response = await request(app)
        .get('/api/jobs/project/proj-1?status=completed')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.jobs).toHaveLength(1);
      expect(response.body.data.jobs[0].state).toBe('completed');
    });

    it('should limit the number of jobs returned', async () => {
      const response = await request(app)
        .get('/api/jobs/project/proj-1?limit=5')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.jobs.length).toBeLessThanOrEqual(5);
    });
  });

  describe('GET /api/jobs/:jobType/:jobId', () => {
    it('should return job status for valid job', async () => {
      const response = await request(app)
        .get('/api/jobs/document:processing/job-1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id', 'job-1');
      expect(response.body.data).toHaveProperty('state', 'completed');
      expect(response.body.data).toHaveProperty('progress', 100);
    });

    it('should return 400 for invalid job type', async () => {
      const response = await request(app)
        .get('/api/jobs/invalid-type/job-1')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Invalid job type');
    });

    it('should return 404 for non-existent job', async () => {
      // Mock job not found
      jest.mocked(jobManager.getJobStatus).mockResolvedValueOnce({ error: 'Job not found' });

      const response = await request(app)
        .get('/api/jobs/document:processing/non-existent')
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Job not found');
    });
  });

  describe('POST /api/jobs/:jobType/:jobId/retry', () => {
    it('should retry a failed job', async () => {
      const response = await request(app)
        .post('/api/jobs/document:processing/job-1/retry')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.message).toBe('Job retried successfully');
      expect(jobManager.retryJob).toHaveBeenCalledWith('document:processing', 'job-1');
    });

    it('should return 400 for invalid job type', async () => {
      const response = await request(app)
        .post('/api/jobs/invalid-type/job-1/retry')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Invalid job type');
    });

    it('should return 400 when retry fails', async () => {
      jest.mocked(jobManager.retryJob).mockResolvedValueOnce(false);

      const response = await request(app)
        .post('/api/jobs/document:processing/job-1/retry')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Failed to retry job');
    });
  });

  describe('DELETE /api/jobs/:jobType/:jobId', () => {
    it('should cancel a job', async () => {
      const response = await request(app)
        .delete('/api/jobs/document:processing/job-1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.message).toBe('Job cancelled successfully');
      expect(jobManager.cancelJob).toHaveBeenCalledWith('document:processing', 'job-1');
    });
  });

  describe('POST /api/jobs/document-processing', () => {
    it('should create a document processing job', async () => {
      const jobData = {
        documentId: 'doc-1',
        projectId: 'proj-1',
        userId: 'user-1',
        filePath: '/path/to/file.pdf',
        options: {
          aiAnalysis: true,
          generateQuote: false
        }
      };

      const response = await request(app)
        .post('/api/jobs/document-processing')
        .send(jobData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.message).toBe('Document processing job created');
      expect(response.body.data.jobId).toBe('job-new');
      expect(response.body.data.documentId).toBe('doc-1');

      expect(jobManager.processDocument).toHaveBeenCalledWith(
        'doc-1',
        'proj-1',
        'user-1',
        '/path/to/file.pdf',
        { aiAnalysis: true, generateQuote: false }
      );
    });

    it('should return 400 for missing required fields', async () => {
      const incompleteData = {
        documentId: 'doc-1',
        // Missing projectId, userId, filePath
      };

      const response = await request(app)
        .post('/api/jobs/document-processing')
        .send(incompleteData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Missing required fields');
    });
  });

  describe('POST /api/jobs/pdf-generation', () => {
    it('should create a PDF generation job', async () => {
      jest.mocked(jobManager.generatePDF).mockResolvedValueOnce({
        id: 'pdf-job-1',
        name: 'pdf:quote-generation'
      } as any);

      const jobData = {
        type: 'quote',
        entityId: 'proj-1',
        projectId: 'proj-1',
        userId: 'user-1',
        templateOptions: { format: 'A4' }
      };

      const response = await request(app)
        .post('/api/jobs/pdf-generation')
        .send(jobData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.message).toBe('quote PDF generation job created');
      expect(response.body.data.jobId).toBe('pdf-job-1');
    });

    it('should return 400 for invalid PDF type', async () => {
      const invalidData = {
        type: 'invalid',
        entityId: 'proj-1',
        projectId: 'proj-1',
        userId: 'user-1'
      };

      const response = await request(app)
        .post('/api/jobs/pdf-generation')
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('Invalid PDF type');
    });
  });

  describe('GET /api/jobs/health', () => {
    it('should return healthy status when all systems are working', async () => {
      const response = await request(app)
        .get('/api/jobs/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.healthy).toBe(true);
      expect(response.body.data.components).toHaveProperty('queues');
      expect(response.body.data.components).toHaveProperty('redis');
    });

    it('should return unhealthy status when systems are down', async () => {
      // Mock unhealthy systems
      jest.mocked(queueManager.healthCheck).mockResolvedValueOnce({
        healthy: false,
        queues: [{ name: 'document-processing', status: 'unhealthy' }]
      });
      jest.mocked(cache.ping).mockResolvedValueOnce(false);

      const response = await request(app)
        .get('/api/jobs/health')
        .expect(503);

      expect(response.body.success).toBe(true);
      expect(response.body.data.healthy).toBe(false);
    });
  });

  describe('GET /api/jobs/metrics', () => {
    it('should return performance metrics', async () => {
      const response = await request(app)
        .get('/api/jobs/metrics')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('totalJobs');
      expect(response.body.data).toHaveProperty('successRate');
      expect(response.body.data).toHaveProperty('failureRate');
      expect(response.body.data).toHaveProperty('queueHealth');
    });
  });
});

describe('Error Handling', () => {
  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();
  });

  it('should handle service errors gracefully', async () => {
    // Mock service error
    jest.mocked(jobManager.getQueueStatistics).mockRejectedValueOnce(new Error('Service unavailable'));

    const response = await request(app)
      .get('/api/jobs/dashboard')
      .expect(500);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toBe('Failed to get job dashboard');
  });

  it('should handle queue manager errors', async () => {
    jest.mocked(queueManager.getAllQueueStats).mockRejectedValueOnce(new Error('Queue error'));

    const response = await request(app)
      .get('/api/jobs/queues/stats')
      .expect(500);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toBe('Failed to get queue statistics');
  });
});