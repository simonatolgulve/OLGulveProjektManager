#!/usr/bin/env node
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function resetTestData() {
  try {
    console.log('🗑️ Cleaning up existing test data...');
    
    // Delete test customer and related data
    const testCustomer = await prisma.customer.findUnique({
      where: { email: 'test@customer.com' }
    });

    if (testCustomer) {
      // Clean up in correct order due to foreign key constraints
      await prisma.customerNotification.deleteMany({
        where: { customerId: testCustomer.id }
      });
      
      await prisma.customerPortalActivity.deleteMany({
        where: { customerId: testCustomer.id }
      });
      
      await prisma.customerPortalSession.deleteMany({
        where: { customerId: testCustomer.id }
      });
      
      await prisma.customerProject.deleteMany({
        where: { customerId: testCustomer.id }
      });
      
      await prisma.customer.delete({
        where: { id: testCustomer.id }
      });
      
      console.log('✅ Test customer data cleaned up');
    }

    // Delete test manager
    const testManager = await prisma.user.findUnique({
      where: { email: 'manager@olgulve.dk' }
    });

    if (testManager) {
      // Delete related projects first
      await prisma.project.deleteMany({
        where: { userId: testManager.id }
      });
      
      await prisma.user.delete({
        where: { id: testManager.id }
      });
      
      console.log('✅ Test manager cleaned up');
    }

    console.log('🧹 Test data cleanup complete!');
    
  } catch (error) {
    console.error('❌ Error during cleanup:', error);
  } finally {
    await prisma.$disconnect();
  }
}

resetTestData();