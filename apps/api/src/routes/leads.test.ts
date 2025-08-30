import request from 'supertest';
import { app } from '../main';
import { LeadStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';

describe('Sales Lead API Endpoints', () => {
  // Clean up test data after each test
  afterEach(async () => {
    try {
      await prisma.lead.deleteMany({
        where: {
          email: {
            contains: '@example.com'
          }
        }
      });
    } catch (error) {
      // Ignore errors during cleanup
    }
  });
  
  describe('POST /api/leads', () => {
    it('should create a new lead with valid data', async () => {
      const newLead = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+45 12345678',
        company: 'Acme Corp',
        status: 'new'
      };

      const response = await request(app)
        .post('/api/leads')
        .send(newLead)
        .expect(201);

      expect(response.body).toMatchObject({
        id: expect.any(String),
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+45 12345678',
        company: 'Acme Corp',
        status: 'new',
        createdAt: expect.any(String),
        updatedAt: expect.any(String)
      });
    });

    it('should validate required fields', async () => {
      const invalidLead = {
        firstName: 'John'
        // Missing required fields
      };

      const response = await request(app)
        .post('/api/leads')
        .send(invalidLead)
        .expect(400);

      expect(response.body).toMatchObject({
        error: 'Validation Error',
        message: expect.stringContaining('required'),
        status: 400
      });
    });

    it('should validate email format', async () => {
      const invalidLead = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'invalid-email',
        phone: '+45 12345678',
        company: 'Acme Corp',
        status: 'new'
      };

      const response = await request(app)
        .post('/api/leads')
        .send(invalidLead)
        .expect(400);

      expect(response.body.message).toContain('email');
    });

    it('should validate phone format', async () => {
      const invalidLead = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: 'invalid-phone',
        company: 'Acme Corp',
        status: 'new'
      };

      const response = await request(app)
        .post('/api/leads')
        .send(invalidLead)
        .expect(400);

      expect(response.body.message).toContain('phone');
    });
  });

  describe('GET /api/leads', () => {
    it('should return list of leads', async () => {
      const response = await request(app)
        .get('/api/leads')
        .expect(200);

      expect(response.body).toMatchObject({
        leads: expect.any(Array),
        total: expect.any(Number),
        page: expect.any(Number),
        limit: expect.any(Number)
      });
    });

    it('should support pagination', async () => {
      const response = await request(app)
        .get('/api/leads?page=1&limit=10')
        .expect(200);

      expect(response.body.page).toBe(1);
      expect(response.body.limit).toBe(10);
      expect(response.body.leads.length).toBeLessThanOrEqual(10);
    });

    it('should filter by status', async () => {
      const response = await request(app)
        .get('/api/leads?status=new')
        .expect(200);

      expect(response.body.leads.every((lead: any) => lead.status === 'new' || response.body.leads.length === 0)).toBe(true);
    });
  });

  describe('GET /api/leads/:id', () => {
    it('should return a specific lead by ID', async () => {
      // First create a lead
      const newLead = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe.specific@example.com',
        phone: '+45 12345678',
        company: 'Acme Corp'
      };

      const createResponse = await request(app)
        .post('/api/leads')
        .send(newLead)
        .expect(201);

      const leadId = createResponse.body.id;

      // Get the specific lead
      const response = await request(app)
        .get(`/api/leads/${leadId}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: leadId,
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe.specific@example.com',
        phone: '+45 12345678',
        company: 'Acme Corp',
        status: 'new'
      });
    });

    it('should return 404 for non-existent lead', async () => {
      const nonExistentId = 'cljk12345678901234567890';

      const response = await request(app)
        .get(`/api/leads/${nonExistentId}`)
        .expect(404);

      expect(response.body).toMatchObject({
        error: 'Not Found',
        message: 'Lead not found',
        status: 404
      });
    });
  });

  describe('PUT /api/leads/:id', () => {
    it('should update existing lead', async () => {
      // First create a lead to update
      const newLead = {
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane.smith@example.com',
        phone: '+45 87654321',
        company: 'Smith Industries'
      };

      const createResponse = await request(app)
        .post('/api/leads')
        .send(newLead)
        .expect(201);

      const leadId = createResponse.body.id;

      // Update the lead
      const updateData = {
        status: 'contacted',
        notes: 'Initial contact made'
      };

      const response = await request(app)
        .put(`/api/leads/${leadId}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        id: leadId,
        firstName: 'Jane',
        lastName: 'Smith',
        status: 'contacted',
        notes: 'Initial contact made',
        updatedAt: expect.any(String)
      });
    });

    it('should validate status transitions', async () => {
      // Create a lead in NEW status
      const newLead = {
        firstName: 'Test',
        lastName: 'User',
        email: 'test.transitions@example.com',
        phone: '+45 12345678'
      };

      const createResponse = await request(app)
        .post('/api/leads')
        .send(newLead)
        .expect(201);

      const leadId = createResponse.body.id;

      // Valid transition: NEW → CONTACTED
      await request(app)
        .put(`/api/leads/${leadId}`)
        .send({ status: 'contacted' })
        .expect(200);

      // Invalid transition: CONTACTED → CLOSED_WON (should be rejected)
      const invalidResponse = await request(app)
        .put(`/api/leads/${leadId}`)
        .send({ status: 'closed-won' })
        .expect(400);

      expect(invalidResponse.body).toMatchObject({
        error: 'Validation Error',
        message: expect.stringContaining('Invalid status transition'),
        status: 400
      });
    });

    it('should return 404 for non-existent lead', async () => {
      const nonExistentId = 'cljk12345678901234567890';
      const updateData = { status: 'contacted' };

      const response = await request(app)
        .put(`/api/leads/${nonExistentId}`)
        .send(updateData)
        .expect(404);

      expect(response.body).toMatchObject({
        error: 'Not Found',
        message: 'Lead not found',
        status: 404
      });
    });

    it('should validate update data', async () => {
      // First create a lead to update
      const newLead = {
        firstName: 'Test',
        lastName: 'User',
        email: 'test.validation@example.com',
        phone: '+45 12345678',
        company: 'Test Corp'
      };

      const createResponse = await request(app)
        .post('/api/leads')
        .send(newLead)
        .expect(201);

      const leadId = createResponse.body.id;

      // Try to update with invalid email
      const invalidUpdate = {
        email: 'invalid-email-format'
      };

      const response = await request(app)
        .put(`/api/leads/${leadId}`)
        .send(invalidUpdate)
        .expect(400);

      expect(response.body.error).toBe('Validation Error');
    });
  });

  describe('GET /api/leads/status-transitions', () => {
    it('should return valid status transitions', async () => {
      const response = await request(app)
        .get('/api/leads/status-transitions')
        .expect(200);

      expect(response.body).toMatchObject({
        transitions: expect.objectContaining({
          new: expect.arrayContaining(['contacted', 'closed-lost']),
          contacted: expect.arrayContaining(['qualified', 'closed-lost']),
          qualified: expect.arrayContaining(['proposal', 'closed-lost']),
          proposal: expect.arrayContaining(['negotiation', 'closed-lost']),
          negotiation: expect.arrayContaining(['closed-won', 'closed-lost']),
          'closed-won': [],
          'closed-lost': []
        })
      });
    });
  });

  describe('Lead Status Values', () => {
    it('should create leads with default status', async () => {
      const leadData = {
        firstName: 'Test',
        lastName: 'User',
        email: 'test.default@example.com',
        phone: '+45 12345678',
        company: 'Test Corp'
      };

      const response = await request(app)
        .post('/api/leads')
        .send(leadData)
        .expect(201);

      expect(response.body.status).toBe('new');
    });

    it('should validate required fields', async () => {
      const leadData = {
        firstName: 'Test'
        // Missing required lastName and email
      };

      const response = await request(app)
        .post('/api/leads')
        .send(leadData)
        .expect(400);

      expect(response.body.error).toBe('Validation Error');
    });
  });
});