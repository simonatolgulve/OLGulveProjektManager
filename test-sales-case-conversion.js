#!/usr/bin/env node

/**
 * Manual test script for Sales Case to Project Conversion API
 * This script tests the main functionality without relying on the Jest setup
 */

const { PrismaClient } = require('@prisma/client');
const express = require('express');
const request = require('supertest');

// Import our sales cases router
let salesCasesRouter;
try {
  salesCasesRouter = require('./apps/api/src/routes/sales-cases.ts').default;
} catch (error) {
  console.log('❌ Could not import sales-cases router:', error.message);
  console.log('This is expected if TypeScript compilation is needed.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function setupTestData() {
  console.log('🧹 Cleaning up existing test data...');
  
  // Clean up in correct order due to foreign key constraints
  await prisma.estimate.deleteMany({ where: { estimateNumber: { startsWith: 'TEST-' } } });
  await prisma.project.deleteMany({ where: { name: { startsWith: 'TEST-' } } });
  await prisma.salesCase.deleteMany({ where: { caseNumber: { startsWith: 'TEST-' } } });
  await prisma.lead.deleteMany({ where: { email: { contains: 'test-conversion' } } });
  await prisma.user.deleteMany({ where: { email: { contains: 'test-conversion' } } });

  console.log('👤 Creating test user...');
  const user = await prisma.user.create({
    data: {
      email: 'test-conversion@example.com',
      name: 'Test Conversion User',
      password: 'password123'
    }
  });

  console.log('🎯 Creating test lead...');
  const lead = await prisma.lead.create({
    data: {
      firstName: 'John',
      lastName: 'TestConversion',
      email: 'john.test-conversion@example.com',
      phone: '+45 12345678',
      company: 'Test Conversion Company',
      status: 'QUALIFIED'
    }
  });

  console.log('💼 Creating test sales case...');
  const salesCase = await prisma.salesCase.create({
    data: {
      caseNumber: 'TEST-SC-001',
      title: 'Test Conversion Flooring Project',
      description: 'A test sales case for conversion testing',
      leadId: lead.id,
      ownerId: user.id,
      stage: 'CLOSED_WON',
      expectedRevenue: 50000,
      actualRevenue: 45000
    }
  });

  console.log('🏗️ Creating temporary project for estimate...');
  const tempProject = await prisma.project.create({
    data: {
      name: 'TEST-Temp-Project',
      userId: user.id
    }
  });

  console.log('📊 Creating test estimate...');
  const estimate = await prisma.estimate.create({
    data: {
      estimateNumber: 'TEST-EST-001',
      projectId: tempProject.id,
      salesCaseId: salesCase.id,
      status: 'DRAFT',
      subtotal: 40000,
      taxAmount: 10000,
      totalAmount: 50000,
      items: {
        create: [
          {
            description: 'Test Hardwood flooring',
            quantity: 100,
            unitPrice: 400,
            totalPrice: 40000
          }
        ]
      }
    }
  });

  return { user, lead, salesCase, estimate, tempProject };
}

async function testConversionEligibility(app, salesCaseId) {
  console.log('🔍 Testing conversion eligibility...');
  
  const response = await request(app)
    .get(`/api/sales-cases/${salesCaseId}/conversion-eligibility`)
    .expect(200);

  console.log('✅ Eligibility check result:', {
    canConvert: response.body.canConvert,
    reasons: response.body.reasons,
    warnings: response.body.warnings
  });

  return response.body.canConvert;
}

async function testConversion(app, salesCaseId, estimateId) {
  console.log('🔄 Testing sales case to project conversion...');
  
  const conversionData = {
    projectName: 'TEST-Converted Project',
    projectDescription: 'Project converted from test sales case',
    estimateToLock: estimateId,
    preserveSalesCaseData: true
  };

  const response = await request(app)
    .post(`/api/sales-cases/${salesCaseId}/convert-to-project`)
    .send(conversionData)
    .expect(201);

  console.log('✅ Conversion successful!');
  console.log('📋 Project created:', {
    id: response.body.result.project.id,
    name: response.body.result.project.name,
    status: response.body.result.project.status
  });
  console.log('🔒 Estimate locked:', {
    id: response.body.result.lockedEstimate.id,
    status: response.body.result.lockedEstimate.status
  });

  return response.body.result;
}

async function verifyConversion(projectId, estimateId) {
  console.log('🔎 Verifying conversion results...');
  
  // Check project was created correctly
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      salesCase: true,
      estimates: true
    }
  });

  if (!project) {
    throw new Error('Project not found after conversion');
  }

  console.log('✅ Project verification passed:', {
    name: project.name,
    status: project.status,
    linkedToSalesCase: !!project.salesCase
  });

  // Check estimate was locked correctly
  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId }
  });

  if (!estimate || estimate.status !== 'APPROVED') {
    throw new Error('Estimate was not locked correctly');
  }

  console.log('✅ Estimate verification passed:', {
    status: estimate.status,
    linkedToProject: estimate.projectId === projectId
  });
}

async function cleanup() {
  console.log('🧹 Cleaning up test data...');
  
  await prisma.estimate.deleteMany({ where: { estimateNumber: { startsWith: 'TEST-' } } });
  await prisma.project.deleteMany({ where: { name: { startsWith: 'TEST-' } } });
  await prisma.salesCase.deleteMany({ where: { caseNumber: { startsWith: 'TEST-' } } });
  await prisma.lead.deleteMany({ where: { email: { contains: 'test-conversion' } } });
  await prisma.user.deleteMany({ where: { email: { contains: 'test-conversion' } } });
  
  await prisma.$disconnect();
}

async function main() {
  console.log('🚀 Starting Sales Case to Project Conversion Test\n');

  try {
    // Setup Express app with our router
    const app = express();
    app.use(express.json());
    app.use('/api', salesCasesRouter);

    // Setup test data
    const { user, lead, salesCase, estimate } = await setupTestData();
    
    console.log('\n📋 Test data created:', {
      userId: user.id,
      leadId: lead.id,
      salesCaseId: salesCase.id,
      estimateId: estimate.id
    });

    // Test conversion eligibility
    const canConvert = await testConversionEligibility(app, salesCase.id);
    
    if (!canConvert) {
      throw new Error('Sales case is not eligible for conversion');
    }

    // Test the actual conversion
    const conversionResult = await testConversion(app, salesCase.id, estimate.id);
    
    // Verify the conversion worked correctly
    await verifyConversion(conversionResult.project.id, conversionResult.lockedEstimate.id);

    console.log('\n🎉 All tests passed! Sales case conversion is working correctly.');

  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    if (error.stack) {
      console.error('Stack trace:', error.stack);
    }
    process.exit(1);
  } finally {
    await cleanup();
  }
}

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Run the test if this file is executed directly
if (require.main === module) {
  main();
}

module.exports = { setupTestData, testConversion, verifyConversion, cleanup };