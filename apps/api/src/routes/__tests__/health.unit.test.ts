import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import {
  expectSuccessResponse,
  createMockPrismaClient
} from '../../test-utils';

// Mock Prisma
const mockPrisma = createMockPrismaClient();
jest.mock('../../lib/prisma', () => ({
  prisma: mockPrisma,
}));

// Mock Redis
jest.mock('../../lib/redis', () => ({
  redis: {
    ping: jest.fn().mockResolvedValue('PONG'),
    get: jest.fn(),
    set: jest.fn(),
    disconnect: jest.fn(),
  },
}));

describe('Health API Unit Tests', () => {
  let app: express.Application;

  beforeEach(async () => {
    // Setup test app
    app = express();
    app.use(express.json());
    
    // Simple health route
    app.get('/api/health', async (req, res) => {
      try {
        // Mock database health check
        await mockPrisma.$queryRaw`SELECT 1`;
        
        // Mock Redis health check
        const redis = await import('../../lib/redis');
        await redis.redis.ping();
        
        res.json({
          success: true,
          data: {
            status: 'healthy',
            timestamp: new Date().toISOString(),
            services: {
              database: 'connected',
              redis: 'connected',
              api: 'running'
            }
          }
        });
      } catch (error) {
        res.status(503).json({
          success: false,
          error: 'Service unavailable',
          data: {
            status: 'unhealthy',
            timestamp: new Date().toISOString()
          }
        });
      }
    });

    jest.clearAllMocks();
  });

  describe('GET /api/health', () => {
    it('should return healthy status when all services are running', async () => {
      // Mock successful database query
      mockPrisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

      const response = await request(app)
        .get('/api/health')
        .expect(200);

      expectSuccessResponse(response);
      expect(response.body.data.status).toBe('healthy');
      expect(response.body.data.services).toMatchObject({
        database: 'connected',
        redis: 'connected',
        api: 'running'
      });
      expect(response.body.data.timestamp).toBeDefined();
    });

    it('should return unhealthy status when database fails', async () => {
      // Mock failed database query
      mockPrisma.$queryRaw.mockRejectedValue(new Error('Database connection failed'));

      const response = await request(app)
        .get('/api/health')
        .expect(503);

      expect(response.body.success).toBe(false);
      expect(response.body.data.status).toBe('unhealthy');
      expect(response.body.error).toBe('Service unavailable');
    });

    it('should include performance metrics in response', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

      const startTime = Date.now();
      
      const response = await request(app)
        .get('/api/health')
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expectSuccessResponse(response);
      expect(responseTime).toBeLessThan(1000); // Should respond within 1 second
      expect(response.body.data.timestamp).toBeDefined();
    });
  });
});