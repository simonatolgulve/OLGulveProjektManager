import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { PrismaClient, SalesCaseStage, EstimateStatus, ProjectStatus } from '@prisma/client';
import { app } from '../main';

const prisma = new PrismaClient();

describe('Sales Cases API', () => {
  // Test data
  let testUserId: string;
  let testLeadId: string;
  let testSalesCaseId: string;
  let testEstimateId: string;
  let testProjectId: string;

  beforeEach(async () => {
    // Clean up test data
    await prisma.estimate.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.salesCase.deleteMany({});
    await prisma.lead.deleteMany({});
    await prisma.user.deleteMany({});

    // Create test user
    const user = await prisma.user.create({
      data: {
        email: 'test@example.com',
        name: 'Test User',
        password: 'password123'
      }
    });
    testUserId = user.id;

    // Create test lead
    const lead = await prisma.lead.create({
      data: {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+45 12345678',
        company: 'Test Company',
        status: 'NEW'
      }
    });
    testLeadId = lead.id;
  });

  afterAll(async () => {
    // Clean up test data
    await prisma.estimate.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.salesCase.deleteMany({});
    await prisma.lead.deleteMany({});
    await prisma.user.deleteMany({});
    await prisma.$disconnect();
  });

  describe('POST /api/sales-cases', () => {
    it('should create a new sales case successfully', async () => {
      const salesCaseData = {
        title: 'Test Flooring Project',
        description: 'A test flooring project for unit testing',
        leadId: testLeadId,
        ownerId: testUserId,
        expectedRevenue: 50000
      };

      const response = await request(app)
        .post('/api/sales-cases')
        .send(salesCaseData)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.title).toBe(salesCaseData.title);
      expect(response.body.caseNumber).toMatch(/^SC-\d{4}$/);
      expect(response.body.stage).toBe(SalesCaseStage.QUALIFICATION);
      expect(response.body.leadId).toBe(testLeadId);
      expect(response.body.ownerId).toBe(testUserId);

      testSalesCaseId = response.body.id;
    });

    it('should fail with invalid owner ID', async () => {
      const salesCaseData = {
        title: 'Test Flooring Project',
        ownerId: 'invalid-id',
        expectedRevenue: 50000
      };

      await request(app)
        .post('/api/sales-cases')
        .send(salesCaseData)
        .expect(400);
    });
  });

  describe('GET /api/sales-cases', () => {
    beforeEach(async () => {
      // Create test sales case
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          description: 'A test flooring project for unit testing',
          leadId: testLeadId,
          ownerId: testUserId,
          expectedRevenue: 50000
        }
      });
      testSalesCaseId = salesCase.id;
    });

    it('should get all sales cases with pagination', async () => {
      const response = await request(app)
        .get('/api/sales-cases')
        .expect(200);

      expect(response.body).toHaveProperty('salesCases');
      expect(response.body).toHaveProperty('total');
      expect(response.body).toHaveProperty('page');
      expect(response.body).toHaveProperty('pageSize');
      expect(response.body.salesCases).toHaveLength(1);
      expect(response.body.salesCases[0].title).toBe('Test Flooring Project');
    });

    it('should filter sales cases by stage', async () => {
      const response = await request(app)
        .get('/api/sales-cases?stage=QUALIFICATION')
        .expect(200);

      expect(response.body.salesCases).toHaveLength(1);
      expect(response.body.salesCases[0].stage).toBe(SalesCaseStage.QUALIFICATION);
    });
  });

  describe('GET /api/sales-cases/:id', () => {
    beforeEach(async () => {
      // Create test sales case
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          description: 'A test flooring project for unit testing',
          leadId: testLeadId,
          ownerId: testUserId,
          expectedRevenue: 50000
        }
      });
      testSalesCaseId = salesCase.id;
    });

    it('should get a specific sales case by ID', async () => {
      const response = await request(app)
        .get(`/api/sales-cases/${testSalesCaseId}`)
        .expect(200);

      expect(response.body.id).toBe(testSalesCaseId);
      expect(response.body.title).toBe('Test Flooring Project');
      expect(response.body).toHaveProperty('owner');
      expect(response.body).toHaveProperty('lead');
      expect(response.body).toHaveProperty('estimates');
    });

    it('should return 404 for non-existent sales case', async () => {
      const response = await request(app)
        .get('/api/sales-cases/non-existent-id')
        .expect(404);

      expect(response.body.message).toBe('Sales case not found');
    });
  });

  describe('Sales Case to Project Conversion', () => {
    beforeEach(async () => {
      // Create test project for estimates
      const project = await prisma.project.create({
        data: {
          name: 'Test Project',
          userId: testUserId
        }
      });
      testProjectId = project.id;

      // Create won sales case with estimate
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          description: 'A test flooring project for unit testing',
          leadId: testLeadId,
          ownerId: testUserId,
          stage: SalesCaseStage.CLOSED_WON,
          expectedRevenue: 50000,
          actualRevenue: 45000
        }
      });
      testSalesCaseId = salesCase.id;

      // Create test estimate
      const estimate = await prisma.estimate.create({
        data: {
          estimateNumber: 'EST-0001',
          projectId: testProjectId,
          salesCaseId: testSalesCaseId,
          status: EstimateStatus.DRAFT,
          subtotal: 40000,
          taxAmount: 10000,
          totalAmount: 50000,
          items: {
            create: [
              {
                description: 'Hardwood flooring',
                quantity: 100,
                unitPrice: 400,
                totalPrice: 40000
              }
            ]
          }
        }
      });
      testEstimateId = estimate.id;
    });

    describe('GET /api/sales-cases/:id/conversion-eligibility', () => {
      it('should check conversion eligibility for won sales case', async () => {
        const response = await request(app)
          .get(`/api/sales-cases/${testSalesCaseId}/conversion-eligibility`)
          .expect(200);

        expect(response.body).toHaveProperty('canConvert');
        expect(response.body).toHaveProperty('eligibilityChecks');
        expect(response.body.eligibilityChecks.isWonStage).toBe(true);
        expect(response.body.eligibilityChecks.hasEstimates).toBe(true);
        expect(response.body).toHaveProperty('availableEstimates');
        expect(response.body.availableEstimates).toHaveLength(1);
      });

      it('should return false for non-won sales case', async () => {
        // Update sales case to non-won stage
        await prisma.salesCase.update({
          where: { id: testSalesCaseId },
          data: { stage: SalesCaseStage.PROPOSAL }
        });

        const response = await request(app)
          .get(`/api/sales-cases/${testSalesCaseId}/conversion-eligibility`)
          .expect(200);

        expect(response.body.canConvert).toBe(false);
        expect(response.body.reasons).toContain('Sales case must be in CLOSED_WON stage');
      });
    });

    describe('POST /api/sales-cases/:id/convert-to-project', () => {
      it('should successfully convert won sales case to project', async () => {
        const conversionData = {
          projectName: 'Converted Project',
          projectDescription: 'Project converted from sales case',
          estimateToLock: testEstimateId,
          preserveSalesCaseData: true
        };

        const response = await request(app)
          .post(`/api/sales-cases/${testSalesCaseId}/convert-to-project`)
          .send(conversionData)
          .expect(201);

        expect(response.body.message).toBe('Sales case successfully converted to project');
        expect(response.body.result).toHaveProperty('project');
        expect(response.body.result).toHaveProperty('lockedEstimate');
        expect(response.body.result).toHaveProperty('conversionMetadata');

        const project = response.body.result.project;
        expect(project.name).toBe('Converted Project');
        expect(project.description).toBe('Project converted from sales case');
        expect(project.status).toBe(ProjectStatus.PLANNING);
        expect(project.salesCaseId).toBe(testSalesCaseId);

        const lockedEstimate = response.body.result.lockedEstimate;
        expect(lockedEstimate.id).toBe(testEstimateId);
        expect(lockedEstimate.status).toBe(EstimateStatus.APPROVED);
        expect(lockedEstimate.projectId).toBe(project.id);
      });

      it('should fail to convert non-won sales case', async () => {
        // Update sales case to non-won stage
        await prisma.salesCase.update({
          where: { id: testSalesCaseId },
          data: { stage: SalesCaseStage.PROPOSAL }
        });

        const response = await request(app)
          .post(`/api/sales-cases/${testSalesCaseId}/convert-to-project`)
          .send({})
          .expect(400);

        expect(response.body.message).toBe('Only won sales cases can be converted to projects');
      });

      it('should fail to convert sales case without estimates', async () => {
        // Delete estimates
        await prisma.estimate.deleteMany({
          where: { salesCaseId: testSalesCaseId }
        });

        const response = await request(app)
          .post(`/api/sales-cases/${testSalesCaseId}/convert-to-project`)
          .send({})
          .expect(400);

        expect(response.body.message).toBe('Sales case must have at least one estimate before conversion');
      });

      it('should fail to convert sales case that already has a project', async () => {
        // Create a project linked to the sales case
        await prisma.project.create({
          data: {
            name: 'Existing Project',
            userId: testUserId,
            salesCaseId: testSalesCaseId
          }
        });

        const response = await request(app)
          .post(`/api/sales-cases/${testSalesCaseId}/convert-to-project`)
          .send({})
          .expect(400);

        expect(response.body.message).toBe('Sales case already has an associated project');
      });

      it('should use latest estimate when no specific estimate is provided', async () => {
        // Create another estimate
        const secondEstimate = await prisma.estimate.create({
          data: {
            estimateNumber: 'EST-0002',
            projectId: testProjectId,
            salesCaseId: testSalesCaseId,
            status: EstimateStatus.DRAFT,
            subtotal: 35000,
            taxAmount: 8750,
            totalAmount: 43750,
            items: {
              create: [
                {
                  description: 'Laminate flooring',
                  quantity: 100,
                  unitPrice: 350,
                  totalPrice: 35000
                }
              ]
            }
          }
        });

        const response = await request(app)
          .post(`/api/sales-cases/${testSalesCaseId}/convert-to-project`)
          .send({
            projectName: 'Latest Estimate Project'
          })
          .expect(201);

        const lockedEstimate = response.body.result.lockedEstimate;
        // Should lock the latest estimate (second one we created)
        expect(lockedEstimate.id).toBe(secondEstimate.id);
        expect(lockedEstimate.status).toBe(EstimateStatus.APPROVED);
      });
    });
  });

  describe('PUT /api/sales-cases/:id', () => {
    beforeEach(async () => {
      // Create test sales case
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          description: 'A test flooring project for unit testing',
          leadId: testLeadId,
          ownerId: testUserId,
          expectedRevenue: 50000
        }
      });
      testSalesCaseId = salesCase.id;
    });

    it('should update sales case successfully', async () => {
      const updateData = {
        title: 'Updated Flooring Project',
        stage: SalesCaseStage.PROPOSAL,
        probability: 0.7,
        expectedRevenue: 60000
      };

      const response = await request(app)
        .put(`/api/sales-cases/${testSalesCaseId}`)
        .send(updateData)
        .expect(200);

      expect(response.body.title).toBe('Updated Flooring Project');
      expect(response.body.stage).toBe(SalesCaseStage.PROPOSAL);
      expect(response.body.probability).toBe(0.7);
      expect(Number(response.body.expectedRevenue)).toBe(60000);
    });

    it('should return 404 for non-existent sales case', async () => {
      await request(app)
        .put('/api/sales-cases/non-existent-id')
        .send({ title: 'Updated Title' })
        .expect(404);
    });
  });

  describe('DELETE /api/sales-cases/:id', () => {
    it('should delete sales case without project successfully', async () => {
      // Create sales case without project
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          ownerId: testUserId
        }
      });

      const response = await request(app)
        .delete(`/api/sales-cases/${salesCase.id}`)
        .expect(200);

      expect(response.body.message).toBe('Sales case deleted successfully');
      expect(response.body.deletedSalesCase.id).toBe(salesCase.id);

      // Verify deletion
      const deletedSalesCase = await prisma.salesCase.findUnique({
        where: { id: salesCase.id }
      });
      expect(deletedSalesCase).toBeNull();
    });

    it('should fail to delete sales case with project containing significant data', async () => {
      // Create sales case with project and documents
      const salesCase = await prisma.salesCase.create({
        data: {
          caseNumber: 'SC-0001',
          title: 'Test Flooring Project',
          ownerId: testUserId
        }
      });

      const project = await prisma.project.create({
        data: {
          name: 'Test Project',
          userId: testUserId,
          salesCaseId: salesCase.id
        }
      });

      // Add a document to make it significant
      await prisma.document.create({
        data: {
          filename: 'test-doc.pdf',
          originalName: 'test-document.pdf',
          mimeType: 'application/pdf',
          fileSize: 1024,
          uploadPath: '/uploads/test-doc.pdf',
          projectId: project.id
        }
      });

      const response = await request(app)
        .delete(`/api/sales-cases/${salesCase.id}`)
        .expect(409);

      expect(response.body.message).toContain('Cannot delete sales case with associated project');
    });
  });
});