#!/usr/bin/env node
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function createTestCustomer() {
  try {
    console.log('🔧 Setting up test customer for portal authentication...');

    // Check if test customer already exists
    const existingCustomer = await prisma.customer.findUnique({
      where: { email: 'test@customer.com' }
    });

    if (existingCustomer) {
      console.log('✅ Test customer already exists with email: test@customer.com');
      console.log('🔑 Password: password123');
      return;
    }

    // First, create a user for the project manager
    let user = await prisma.user.findFirst({
      where: { email: 'manager@olgulve.dk' }
    });

    if (!user) {
      console.log('Creating test project manager user...');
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

    // Hash the customer password
    const passwordHash = await bcrypt.hash('password123', 10);

    // Create test customer
    const customer = await prisma.customer.create({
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

    // Create a test project for the customer
    const project = await prisma.project.create({
      data: {
        name: 'Kitchen Renovation Project',
        description: 'Complete kitchen makeover with new flooring and cabinets',
        status: 'IN_PROGRESS',
        startDate: new Date('2024-01-15'),
        endDate: new Date('2024-03-15'),
        userId: user.id // Link to the project manager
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

    // Create some test milestones
    await prisma.milestone.createMany({
      data: [
        {
          projectId: project.id,
          name: 'Design Phase',
          description: 'Complete design and planning',
          status: 'COMPLETED',
          progressPercent: 100,
          targetDate: new Date('2024-02-01'),
          actualDate: new Date('2024-01-30'),
          sortOrder: 1,
          isVisibleToCustomer: true
        },
        {
          projectId: project.id,
          name: 'Material Procurement',
          description: 'Order and receive materials',
          status: 'IN_PROGRESS',
          progressPercent: 80,
          targetDate: new Date('2024-02-15'),
          sortOrder: 2,
          isVisibleToCustomer: true
        },
        {
          projectId: project.id,
          name: 'Installation',
          description: 'Install flooring and cabinets',
          status: 'PENDING',
          progressPercent: 0,
          targetDate: new Date('2024-03-01'),
          sortOrder: 3,
          isVisibleToCustomer: true
        }
      ]
    });

    // Create some test notifications
    await prisma.customerNotification.createMany({
      data: [
        {
          customerId: customer.id,
          projectId: project.id,
          notificationType: 'PROJECT_UPDATE',
          title: 'Project Progress Update',
          message: 'Your kitchen renovation is 65% complete. Cabinet installation is now finished.',
          isRead: false,
          priority: 'MEDIUM'
        },
        {
          customerId: customer.id,
          projectId: project.id,
          notificationType: 'MILESTONE_COMPLETE',
          title: 'Design Phase Complete',
          message: 'The design phase of your project has been completed successfully.',
          isRead: true,
          priority: 'MEDIUM'
        }
      ]
    });

    console.log('✅ Test project and data created successfully!');
    console.log('📋 Project: Kitchen Renovation Project');
    console.log('🏗️ Status: 65% complete');

    console.log('\n🚀 You can now test customer portal authentication:');
    console.log('1. Go to http://localhost:3000/customer-portal/login');
    console.log('2. Login with test@customer.com / password123');
    console.log('3. You should see the project dashboard with test data');

  } catch (error) {
    console.error('❌ Error setting up test customer:', error);
  } finally {
    await prisma.$disconnect();
  }
}

createTestCustomer();