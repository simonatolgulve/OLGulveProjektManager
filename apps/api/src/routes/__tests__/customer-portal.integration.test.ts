import { describe, beforeAll, afterAll, beforeEach, it, expect } from '@jest/globals';
import request from 'supertest';
import { prisma } from '../../lib/prisma';
import { app } from '../../test-utils/app-setup';
import bcrypt from 'bcryptjs';

describe('Customer Portal Integration Tests', () => {
  let testCustomer: any;
  let testProject: any;
  let testUser: any;
  let customerToken: string;

  beforeAll(async () => {
    // Create test user first
    testUser = await prisma.user.create({
      data: {
        email: 'testuser@example.com',
        name: 'Test User',
        password: await bcrypt.hash('password123', 10),
        role: 'ADMIN'
      }
    });

    // Create test project
    testProject = await prisma.project.create({
      data: {
        name: 'Test Project',
        status: 'PLANNING',
        userId: testUser.id,
        description: 'Test project for customer portal'
      }
    });
  });

  beforeEach(async () => {
    // Clean up customer data before each test
    await prisma.customer.deleteMany({});
    await prisma.customerVerificationToken.deleteMany({});
    
    // Create fresh test customer
    testCustomer = await prisma.customer.create({
      data: {
        email: 'testcustomer@example.com',
        firstName: 'Test',
        lastName: 'Customer',
        phone: '+45 12345678',
        company: 'Test Company',
        passwordHash: await bcrypt.hash('password123', 10),
        isPortalEnabled: true,
        emailVerifiedAt: new Date()
      }
    });

    // Create customer project relationship
    await prisma.customerProject.create({
      data: {
        customerId: testCustomer.id,
        projectId: testProject.id,
        isActive: true,
        canViewProgress: true,
        canViewDocuments: true,
        canMessage: true
      }
    });
  });

  afterAll(async () => {
    // Clean up test data
    await prisma.customerProject.deleteMany({});
    await prisma.customer.deleteMany({});
    await prisma.customerVerificationToken.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.user.deleteMany({});
  });

  describe('POST /api/customer-portal/login', () => {
    it('should successfully login with valid credentials', async () => {
      const response = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('customer');
      expect(response.body.customer.email).toBe('testcustomer@example.com');
      expect(response.body.customer).not.toHaveProperty('passwordHash');

      customerToken = response.body.token;
    });

    it('should reject login with invalid credentials', async () => {
      const response = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'wrongpassword'
        });

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error', 'Invalid credentials');
    });

    it('should reject login for non-existent customer', async () => {
      const response = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'password123'
        });

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('GET /api/customer-portal/projects', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should return customer projects when authenticated', async () => {
      const response = await request(app)
        .get('/api/customer-portal/projects')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('projects');
      expect(Array.isArray(response.body.projects)).toBe(true);
      expect(response.body.projects.length).toBe(1);
      expect(response.body.projects[0].name).toBe('Test Project');
    });

    it('should reject unauthenticated requests', async () => {
      const response = await request(app)
        .get('/api/customer-portal/projects');

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error');
    });

    it('should reject requests with invalid token', async () => {
      const response = await request(app)
        .get('/api/customer-portal/projects')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('GET /api/customer-portal/dashboard', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should return dashboard data when authenticated', async () => {
      const response = await request(app)
        .get('/api/customer-portal/dashboard')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('projects');
      expect(response.body).toHaveProperty('notifications');
      expect(response.body).toHaveProperty('unreadMessages');
      expect(response.body).toHaveProperty('totalProjects');
      expect(response.body.totalProjects).toBe(1);
    });
  });

  describe('POST /api/customer-portal/feedback', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should successfully submit feedback', async () => {
      const feedbackData = {
        feedbackType: 'GENERAL',
        content: 'This is test feedback',
        rating: 5,
        projectId: testProject.id
      };

      const response = await request(app)
        .post('/api/customer-portal/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send(feedbackData);

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('message');
      expect(response.body).toHaveProperty('feedback');
      expect(response.body.feedback.content).toBe(feedbackData.content);
    });

    it('should validate feedback data', async () => {
      const response = await request(app)
        .post('/api/customer-portal/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          feedbackType: 'INVALID_TYPE',
          content: ''
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('errors');
    });
  });

  describe('GET /api/customer-portal/settings', () => {
    it('should return portal settings (public endpoint)', async () => {
      const response = await request(app)
        .get('/api/customer-portal/settings');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('isEnabled');
      expect(response.body).toHaveProperty('requireEmailVerification');
      expect(response.body).toHaveProperty('supportEmail');
      expect(response.body).toHaveProperty('companyName');
    });
  });

  describe('POST /api/customer-portal/request-password-reset', () => {
    it('should handle password reset request', async () => {
      const response = await request(app)
        .post('/api/customer-portal/request-password-reset')
        .send({
          email: 'testcustomer@example.com'
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message');
      expect(response.body.message).toContain('password reset link');
    });

    it('should handle non-existent email gracefully', async () => {
      const response = await request(app)
        .post('/api/customer-portal/request-password-reset')
        .send({
          email: 'nonexistent@example.com'
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message');
      // Should return success to prevent email enumeration
    });
  });

  describe('GET /api/customer-portal/profile', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should return customer profile when authenticated', async () => {
      const response = await request(app)
        .get('/api/customer-portal/profile')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.email).toBe('testcustomer@example.com');
      expect(response.body.firstName).toBe('Test');
      expect(response.body.lastName).toBe('Customer');
      expect(response.body).not.toHaveProperty('passwordHash');
    });
  });

  describe('PUT /api/customer-portal/profile', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should update customer profile', async () => {
      const updates = {
        firstName: 'Updated',
        lastName: 'Name',
        phone: '+45 87654321',
        company: 'Updated Company'
      };

      const response = await request(app)
        .put('/api/customer-portal/profile')
        .set('Authorization', `Bearer ${customerToken}`)
        .send(updates);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message');
      expect(response.body.customer.firstName).toBe('Updated');
      expect(response.body.customer.lastName).toBe('Name');
    });
  });

  describe('GET /api/customer-portal/notifications/preferences', () => {
    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/customer-portal/login')
        .send({
          email: 'testcustomer@example.com',
          password: 'password123'
        });
      customerToken = loginResponse.body.token;
    });

    it('should return default notification preferences', async () => {
      const response = await request(app)
        .get('/api/customer-portal/notifications/preferences')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('emailNotifications');
      expect(response.body).toHaveProperty('projectUpdates');
      expect(response.body).toHaveProperty('messageNotifications');
    });
  });
});