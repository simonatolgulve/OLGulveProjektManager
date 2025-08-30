#!/usr/bin/env node
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function createSimpleTestData() {
  try {
    console.log('🔧 Setting up minimal test data for customer portal authentication...');

    // Check if test customer already exists
    let customer = await prisma.customer.findUnique({
      where: { email: 'test@customer.com' }
    });

    if (customer) {
      console.log('✅ Test customer already exists with email: test@customer.com');
      console.log('🔑 Password: password123');
      return;
    }

    // Create test manager user if not exists
    let user = await prisma.user.findFirst({
      where: { email: 'manager@olgulve.dk' }
    });

    if (!user) {
      const managerPasswordHash = await bcrypt.hash('manager123', 10);
      user = await prisma.user.create({
        data: {
          email: 'manager@olgulve.dk',
          name: 'Project Manager',
          role: 'MANAGER',
          password: managerPasswordHash
        }
      });
      console.log('✅ Test manager created: manager@olgulve.dk / manager123');
    }

    // Create test customer
    const passwordHash = await bcrypt.hash('password123', 10);
    customer = await prisma.customer.create({
      data: {
        email: 'test@customer.com',
        firstName: 'Test',
        lastName: 'Customer',
        phone: '+45 12 34 56 78',
        company: 'Test Company A/S',
        passwordHash,
        isPortalEnabled: true
      }
    });

    console.log('✅ Test customer created successfully!');
    console.log('📧 Email: test@customer.com');
    console.log('🔑 Password: password123');
    console.log('🆔 Customer ID:', customer.id);

    // Create a simple test project
    const project = await prisma.project.create({
      data: {
        name: 'Kitchen Renovation Project',
        description: 'Complete kitchen makeover with new flooring and cabinets',
        status: 'IN_PROGRESS',
        startDate: new Date('2024-01-15'),
        endDate: new Date('2024-03-15'),
        userId: user.id
      }
    });

    // Link customer to project
    await prisma.customerProject.create({
      data: {
        customerId: customer.id,
        projectId: project.id,
        isActive: true,
        canViewProgress: true,
        canViewDocuments: true,
        canViewInvoices: true,
        canMessage: true,
        canSchedule: true
      }
    });

    console.log('✅ Test project created and linked to customer');
    console.log('📋 Project: Kitchen Renovation Project');

    // Create a test notification
    await prisma.customerNotification.create({
      data: {
        customerId: customer.id,
        projectId: project.id,
        notificationType: 'PROJECT_UPDATE',
        title: 'Welcome to Your Project Portal',
        message: 'Your kitchen renovation project portal is now active. You can track progress, view updates, and communicate with your project team.',
        isRead: false,
        priority: 'MEDIUM'
      }
    });

    console.log('✅ Test notification created');

    console.log('\n🚀 Customer portal authentication is ready for testing!');
    console.log('🌐 Go to: http://localhost:3000/customer-portal/login');
    console.log('📧 Email: test@customer.com');
    console.log('🔑 Password: password123');

  } catch (error) {
    console.error('❌ Error setting up test data:', error);
  } finally {
    await prisma.$disconnect();
  }
}

createSimpleTestData();