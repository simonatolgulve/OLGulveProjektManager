import request from 'supertest';
import { app } from '../main';
import { prisma } from '../lib/prisma';

describe('Dashboard API', () => {
  beforeAll(async () => {
    // Ensure database connection
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('GET /api/dashboard/stats', () => {
    it('should return dashboard statistics', async () => {
      const response = await request(app)
        .get('/api/dashboard/stats')
        .expect(200);

      expect(response.body).toHaveProperty('activeProjects');
      expect(response.body).toHaveProperty('newLeads');
      expect(response.body).toHaveProperty('pendingQuotes');
      expect(response.body).toHaveProperty('lowConfidenceItems');
      expect(response.body).toHaveProperty('completedThisMonth');
      expect(response.body).toHaveProperty('totalRevenue');

      // Verify data types
      expect(typeof response.body.activeProjects).toBe('number');
      expect(typeof response.body.newLeads).toBe('number');
      expect(typeof response.body.pendingQuotes).toBe('number');
      expect(typeof response.body.lowConfidenceItems).toBe('number');
      expect(typeof response.body.completedThisMonth).toBe('number');
      expect(typeof response.body.totalRevenue).toBe('number');
    });
  });

  describe('GET /api/dashboard/activities', () => {
    it('should return dashboard activities', async () => {
      const response = await request(app)
        .get('/api/dashboard/activities')
        .expect(200);

      expect(response.body).toHaveProperty('activities');
      expect(Array.isArray(response.body.activities)).toBe(true);

      // If activities exist, verify structure
      if (response.body.activities.length > 0) {
        const activity = response.body.activities[0];
        expect(activity).toHaveProperty('id');
        expect(activity).toHaveProperty('type');
        expect(activity).toHaveProperty('action');
        expect(activity).toHaveProperty('user');
        expect(activity).toHaveProperty('time');
        expect(activity).toHaveProperty('icon');
        
        // Verify activity types
        expect(['lead', 'project', 'quote', 'document']).toContain(activity.type);
      }
    });

    it('should respect limit parameter', async () => {
      const response = await request(app)
        .get('/api/dashboard/activities?limit=5')
        .expect(200);

      expect(response.body).toHaveProperty('activities');
      expect(response.body.activities.length).toBeLessThanOrEqual(5);
    });
  });

  describe('GET /api/dashboard/revenue', () => {
    it('should return revenue metrics', async () => {
      const response = await request(app)
        .get('/api/dashboard/revenue')
        .expect(200);

      expect(response.body).toHaveProperty('currentMonth');
      expect(response.body).toHaveProperty('lastMonth');
      expect(response.body).toHaveProperty('growthPercentage');
      expect(response.body).toHaveProperty('projectedRevenue');
      expect(response.body).toHaveProperty('currency');

      // Verify data types
      expect(typeof response.body.currentMonth).toBe('number');
      expect(typeof response.body.lastMonth).toBe('number');
      expect(typeof response.body.growthPercentage).toBe('number');
      expect(typeof response.body.projectedRevenue).toBe('number');
      expect(response.body.currency).toBe('DKK');
    });
  });
});