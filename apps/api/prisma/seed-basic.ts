import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting basic seed...');
  
  // Create test users that match the ones in NextAuth
  const password = await bcrypt.hash('password123', 10);
  
  const users = [
    {
      id: '1',
      email: 'admin@olgulve.test',
      password,
      name: 'Admin User',
      role: 'ADMIN' as const,
    },
    {
      id: '2', 
      email: 'manager@olgulve.test',
      password,
      name: 'Manager User',
      role: 'MANAGER' as const,
    },
    {
      id: '3',
      email: 'user@olgulve.test', 
      password,
      name: 'Regular User',
      role: 'USER' as const,
    }
  ];

  for (const userData of users) {
    await prisma.user.upsert({
      where: { email: userData.email },
      update: {},
      create: userData,
    });
    
    console.log(`Created/Updated user: ${userData.email}`);
  }

  // Create sample projects (using connect for user relation)
  const projects = [
    {
      id: 'proj-1',
      projectName: 'Office Renovation - Floor 3',
      customerName: 'Nordic Tech AS',
      contactInfo: 'contact@nordictech.no',
      status: 'ACTIVE' as const,
      createdAt: new Date('2024-01-15'),
      updatedAt: new Date(),
      totalValue: 250000.00,
      user: { connect: { id: '2' } }, // Connect to existing user
    },
    {
      id: 'proj-2',
      projectName: 'Warehouse Flooring Installation',
      customerName: 'Logistics Solutions AS',
      contactInfo: 'info@logistics.no',
      status: 'PENDING' as const,
      createdAt: new Date('2024-02-01'),
      updatedAt: new Date(),
      totalValue: 180000.00,
      user: { connect: { id: '2' } },
    },
    {
      id: 'proj-3',
      projectName: 'Residential Complex - Building A',
      customerName: 'Property Development AS',
      contactInfo: 'projects@propdev.no',
      status: 'COMPLETED' as const,
      createdAt: new Date('2023-10-01'),
      updatedAt: new Date(),
      completedAt: new Date('2024-01-10'),
      totalValue: 450000.00,
      user: { connect: { id: '3' } },
    }
  ];

  for (const projectData of projects) {
    await prisma.project.upsert({
      where: { id: projectData.id },
      update: {},
      create: projectData,
    });
    console.log(`Created/Updated project: ${projectData.projectName}`);
  }

  // Create sample leads with proper relations
  const leads = [
    {
      id: 'lead-1',
      customerName: 'Tech Startup AS',
      contactEmail: 'cto@techstartup.no',
      contactPhone: '+47 12345678',
      projectDescription: 'New office space flooring, 500 sqm',
      estimatedValue: 120000.00,
      status: 'NEW' as const,
      source: 'WEBSITE' as const,
      createdAt: new Date('2024-08-20'),
      updatedAt: new Date(),
      assignedTo: { connect: { id: '2' } },
      createdBy: { connect: { id: '1' } },
    },
    {
      id: 'lead-2',
      customerName: 'Restaurant Chain AS',
      contactEmail: 'facilities@restaurant.no',
      contactPhone: '+47 87654321',
      projectDescription: 'Kitchen floor renovation for 3 locations',
      estimatedValue: 85000.00,
      status: 'CONTACTED' as const,
      source: 'REFERRAL' as const,
      createdAt: new Date('2024-08-22'),
      updatedAt: new Date(),
      assignedTo: { connect: { id: '3' } },
      createdBy: { connect: { id: '2' } },
    },
    {
      id: 'lead-3',
      customerName: 'Shopping Center AS',
      contactEmail: 'management@shoppingcenter.no',
      contactPhone: '+47 99887766',
      projectDescription: 'Complete floor replacement, 2000 sqm',
      estimatedValue: 500000.00,
      status: 'QUALIFIED' as const,
      source: 'DIRECT' as const,
      createdAt: new Date('2024-08-15'),
      updatedAt: new Date(),
      assignedTo: { connect: { id: '2' } },
      createdBy: { connect: { id: '1' } },
    }
  ];

  for (const leadData of leads) {
    await prisma.lead.upsert({
      where: { id: leadData.id },
      update: {},
      create: leadData,
    });
    console.log(`Created/Updated lead: ${leadData.customerName}`);
  }

  // Create sample rooms for projects
  const rooms = [
    {
      id: 'room-1',
      name: 'Conference Room A',
      roomType: 'CONFERENCE',
      floorNumber: 3,
      area: 45.5,
      height: 2.8,
      project: { connect: { id: 'proj-1' } },
    },
    {
      id: 'room-2',
      name: 'Open Office Space',
      roomType: 'OFFICE',
      floorNumber: 3,
      area: 120.0,
      height: 2.8,
      project: { connect: { id: 'proj-1' } },
    },
    {
      id: 'room-3',
      name: 'Main Warehouse',
      roomType: 'WAREHOUSE',
      floorNumber: 1,
      area: 800.0,
      height: 5.5,
      project: { connect: { id: 'proj-2' } },
    },
    {
      id: 'room-4',
      name: 'Apartment 101',
      roomType: 'RESIDENTIAL',
      floorNumber: 1,
      area: 85.0,
      height: 2.6,
      project: { connect: { id: 'proj-3' } },
    }
  ];

  for (const roomData of rooms) {
    await prisma.room.upsert({
      where: { id: roomData.id },
      update: {},
      create: roomData,
    });
    console.log(`Created/Updated room: ${roomData.name}`);
  }

  // Create simple floor codes with all required fields
  const floorCodes = [
    {
      id: 'fc-1',
      arkNumber: 'ARK-001',
      code: 'EP-100',
      name: 'Epoxy Coating Standard',
      location: 'Warehouse',
      category: 'LARGE_ROOM' as const,
      templateType: 'OPRETNING' as const,
      groupNumber: 1,
      totalSquareMeters: 800.0,
      averageRoomSize: 800.0,
      numberOfRooms: 1,
      squareMetersPerHour: 25.0,
      pricePerSquareMeter: 250.00,
      totalPrice: 200000.00,
      materialCost: 120000.00,
      laborCost: 80000.00,
      dbPercentage: 28.57,
      dbAmount: 57140.00,
      status: 'ACTIVE' as const,
      project: { connect: { id: 'proj-2' } },
    },
    {
      id: 'fc-2',
      arkNumber: 'ARK-002',
      code: 'VIN-200',
      name: 'Vinyl Flooring Premium',
      location: 'Office',
      category: 'STANDARD_ROOM' as const,
      templateType: 'ISOLERING' as const,
      groupNumber: 2,
      totalSquareMeters: 165.5,
      averageRoomSize: 82.75,
      numberOfRooms: 2,
      squareMetersPerHour: 20.0,
      pricePerSquareMeter: 180.00,
      totalPrice: 29790.00,
      materialCost: 18000.00,
      laborCost: 11790.00,
      dbPercentage: 28.57,
      dbAmount: 8511.00,
      status: 'ACTIVE' as const,
      project: { connect: { id: 'proj-1' } },
    }
  ];

  for (const floorCodeData of floorCodes) {
    await prisma.floorCode.upsert({
      where: { id: floorCodeData.id },
      update: {},
      create: floorCodeData,
    });
    console.log(`Created/Updated floor code: ${floorCodeData.name}`);
  }

  // Create room specifications
  const roomSpecs = [
    {
      id: 'spec-1',
      area: 45.5,
      quantity: 45.5,
      unitPrice: 180.00,
      totalPrice: 8190.00,
      notes: 'Premium vinyl for conference room',
      room: { connect: { id: 'room-1' } },
      floorCode: { connect: { id: 'fc-2' } },
    },
    {
      id: 'spec-2',
      area: 120.0,
      quantity: 120.0,
      unitPrice: 180.00,
      totalPrice: 21600.00,
      notes: 'Vinyl flooring for open office',
      room: { connect: { id: 'room-2' } },
      floorCode: { connect: { id: 'fc-2' } },
    },
    {
      id: 'spec-3',
      area: 800.0,
      quantity: 800.0,
      unitPrice: 250.00,
      totalPrice: 200000.00,
      notes: 'Heavy-duty epoxy for warehouse',
      room: { connect: { id: 'room-3' } },
      floorCode: { connect: { id: 'fc-1' } },
    }
  ];

  for (const specData of roomSpecs) {
    await prisma.roomSpecification.upsert({
      where: { id: specData.id },
      update: {},
      create: specData,
    });
    console.log(`Created/Updated room specification for room`);
  }
  
  console.log('Basic seed completed successfully with test data');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });