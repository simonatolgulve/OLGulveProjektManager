import request from 'supertest';
import { app } from '../../../main';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = new PrismaClient();

// Mock JWT token for testing
const mockUserId = 'test-user-id';
const mockToken = jwt.sign(
  { id: mockUserId, email: 'test@example.com' },
  process.env.JWT_SECRET || 'test-secret',
  { expiresIn: '1h' }
);

describe('Governance API Integration Tests', () => {
  let testFeature: any;
  let testRelease: any;
  let testFreeze: any;

  beforeAll(async () => {
    // Create test user if not exists
    await prisma.user.upsert({
      where: { id: mockUserId },
      update: {},
      create: {
        id: mockUserId,
        email: 'test@example.com',
        name: 'Test User',
        password: 'hashed-password'
      }
    });
  });

  afterAll(async () => {
    // Cleanup test data
    if (testFreeze) {
      await prisma.changeFreeze.delete({ 
        where: { id: testFreeze.id } 
      }).catch(() => {});
    }
    if (testRelease) {
      await prisma.release.delete({ 
        where: { id: testRelease.id } 
      }).catch(() => {});
    }
    if (testFeature) {
      await prisma.feature.delete({ 
        where: { id: testFeature.id } 
      }).catch(() => {});
    }
    
    await prisma.$disconnect();
  });

  describe('Dashboard Endpoints', () => {
    test('GET /api/governance - should return dashboard overview', async () => {
      const response = await request(app)
        .get('/api/governance')
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('summary');
      expect(response.body.data).toHaveProperty('systemStatus');
      expect(response.body.data).toHaveProperty('recentActivity');
    });

    test('GET /api/governance/health - should return health status', async () => {
      const response = await request(app)
        .get('/api/governance/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('status');
      expect(response.body.data).toHaveProperty('services');
      expect(response.body.data).toHaveProperty('checks');
    });
  });

  describe('Feature Management', () => {
    test('POST /api/governance/features - should create feature', async () => {
      const featureData = {
        key: 'test-feature-integration',
        name: 'Test Feature for Integration',
        description: 'Test feature created during integration testing',
        category: 'Testing',
        version: '1.0.0'
      };

      const response = await request(app)
        .post('/api/governance/features')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(featureData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.key).toBe(featureData.key);
      expect(response.body.data.name).toBe(featureData.name);

      testFeature = response.body.data;
    });

    test('GET /api/governance/features - should list features', async () => {
      const response = await request(app)
        .get('/api/governance/features')
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('features');
      expect(response.body.data).toHaveProperty('pagination');
      expect(Array.isArray(response.body.data.features)).toBe(true);
    });

    test('GET /api/governance/features/:id - should get feature details', async () => {
      if (!testFeature) return;

      const response = await request(app)
        .get(`/api/governance/features/${testFeature.id}`)
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(testFeature.id);
      expect(response.body.data).toHaveProperty('statusHistory');
      expect(response.body.data).toHaveProperty('dependencies');
    });

    test('POST /api/governance/features/:id/status - should update feature status', async () => {
      if (!testFeature) return;

      const statusData = {
        status: 'TESTING',
        reason: 'Moving to testing phase'
      };

      const response = await request(app)
        .post(`/api/governance/features/${testFeature.id}/status`)
        .set('Authorization', `Bearer ${mockToken}`)
        .send(statusData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('TESTING');
    });
  });

  describe('Release Management', () => {
    test('POST /api/governance/releases - should create release', async () => {
      if (!testFeature) return;

      const releaseData = {
        version: '1.0.0-test',
        title: 'Test Release',
        description: 'Integration test release',
        releaseType: 'MINOR',
        featureIds: [testFeature.id]
      };

      const response = await request(app)
        .post('/api/governance/releases')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(releaseData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.version).toBe(releaseData.version);
      expect(response.body.data.title).toBe(releaseData.title);

      testRelease = response.body.data;
    });

    test('GET /api/governance/releases/:id/changelog - should generate changelog', async () => {
      if (!testRelease) return;

      const response = await request(app)
        .get(`/api/governance/releases/${testRelease.id}/changelog`)
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('changelog');
      expect(typeof response.body.data.changelog).toBe('string');
      expect(response.body.data.changelog).toContain('Release 1.0.0-test');
    });
  });

  describe('Change Freeze Management', () => {
    test('POST /api/governance/change-freeze - should create freeze', async () => {
      const freezeData = {
        title: 'Test Integration Freeze',
        reason: 'Integration testing period',
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour from now
      };

      const response = await request(app)
        .post('/api/governance/change-freeze')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(freezeData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.title).toBe(freezeData.title);
      expect(response.body.data.status).toBe('PLANNED');

      testFreeze = response.body.data;
    });

    test('POST /api/governance/change-freeze/:id/status - should activate freeze', async () => {
      if (!testFreeze) return;

      const statusData = {
        status: 'ACTIVE'
      };

      const response = await request(app)
        .post(`/api/governance/change-freeze/${testFreeze.id}/status`)
        .set('Authorization', `Bearer ${mockToken}`)
        .send(statusData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('ACTIVE');
    });

    test('Feature status change should be blocked during active freeze', async () => {
      if (!testFeature || !testFreeze) return;

      const statusData = {
        status: 'PRODUCTION',
        reason: 'Trying to deploy during freeze'
      };

      const response = await request(app)
        .post(`/api/governance/features/${testFeature.id}/status`)
        .set('Authorization', `Bearer ${mockToken}`)
        .send(statusData)
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Change freeze is active');
    });
  });

  describe('Test Results Integration', () => {
    test('POST /api/governance/test-results - should record test results', async () => {
      if (!testFeature) return;

      const testData = {
        featureId: testFeature.id,
        testSuite: 'integration-tests',
        testType: 'INTEGRATION',
        status: 'PASSED',
        coverage: 95.5,
        duration: 1200,
        buildId: 'test-build-123'
      };

      const response = await request(app)
        .post('/api/governance/test-results')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(testData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('PASSED');
      expect(response.body.data.coverage).toBe(95.5);
    });
  });

  describe('Uptime Monitoring', () => {
    test('POST /api/governance/uptime/record - should record uptime', async () => {
      const uptimeData = {
        service: 'test-api',
        status: 'UP',
        responseTime: 150,
        errorRate: 0.1
      };

      const response = await request(app)
        .post('/api/governance/uptime/record')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(uptimeData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.service).toBe('test-api');
      expect(response.body.data.status).toBe('UP');
    });

    test('GET /api/governance/uptime/status - should get system status', async () => {
      const response = await request(app)
        .get('/api/governance/uptime/status')
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('services');
    });
  });

  describe('Error Handling', () => {
    test('Should require authentication', async () => {
      await request(app)
        .get('/api/governance/features')
        .expect(401);
    });

    test('Should handle invalid feature ID', async () => {
      const response = await request(app)
        .get('/api/governance/features/invalid-id')
        .set('Authorization', `Bearer ${mockToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Feature not found');
    });

    test('Should validate feature creation data', async () => {
      const invalidData = {
        key: '', // Empty key should fail validation
        name: 'Test Feature'
      };

      const response = await request(app)
        .post('/api/governance/features')
        .set('Authorization', `Bearer ${mockToken}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });
});