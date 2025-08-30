import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding floor codes...');

  // First, create a test project if it doesn't exist
  const project = await prisma.project.upsert({
    where: { id: 'test-project-1' },
    update: {},
    create: {
      id: 'test-project-1',
      name: 'Test Project - Apartment Complex',
      description: 'Sample apartment renovation project',
      address: 'Test Address 123',
      status: 'PLANNING',
      city: 'Copenhagen',
      postalCode: '2100',
      projectType: 'RENOVATION',
      userId: 'test-user-1',
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
    }
  });

  console.log('Created/Updated project:', project.name);

  // Create floor codes for the project - using only fields that exist in schema
  const floorCodes = [
    {
      id: 'fc-1',
      projectId: project.id,
      arkNumber: 'Ark 1',
      code: 'FC001',
      name: 'Badeværelse Epoxy',
      location: 'Badeværelse',
      category: 'SMALL_ROOM' as const,
      templateType: 'EPOXY' as const,
      totalSquareMeters: 125.5,
      averageRoomSize: 12.55,
      numberOfRooms: 10,
      squareMetersPerHour: 1.0,
      pricePerSquareMeter: 450,
      totalPrice: 56475,
      materialCost: 31375,
      laborCost: 15687.5,
      dbPercentage: 28.57,
      dbAmount: 13112.5,
      status: 'ACTIVE' as const,
      notes: 'Standard bathroom epoxy flooring'
    },
    {
      id: 'fc-2',
      projectId: project.id,
      arkNumber: 'Ark 2',
      code: 'FC002',
      name: 'Køkken Opretning',
      location: 'Køkken',
      category: 'STANDARD_ROOM' as const,
      templateType: 'OPRETNING' as const,
      totalSquareMeters: 85.3,
      averageRoomSize: 28.43,
      numberOfRooms: 3,
      squareMetersPerHour: 1.42,
      pricePerSquareMeter: 380,
      totalPrice: 32414,
      materialCost: 18000,
      laborCost: 9000,
      dbPercentage: 28.57,
      dbAmount: 7714,
      status: 'ACTIVE' as const,
      notes: 'Kitchen floor leveling'
    },
    {
      id: 'fc-3',
      projectId: project.id,
      arkNumber: 'Ark 3',
      code: 'FC003',
      name: 'Stue Isolering',
      location: 'Stue/Opholdsstue',
      category: 'LARGE_ROOM' as const,
      templateType: 'ISOLERING' as const,
      totalSquareMeters: 245.8,
      averageRoomSize: 35.11,
      numberOfRooms: 7,
      squareMetersPerHour: 1.38,
      pricePerSquareMeter: 520,
      totalPrice: 127816,
      materialCost: 71000,
      laborCost: 35500,
      dbPercentage: 28.57,
      dbAmount: 30450,
      status: 'ACTIVE' as const,
      notes: 'Living room insulation and flooring'
    },
    {
      id: 'fc-4',
      projectId: project.id,
      arkNumber: 'Ark 4',
      code: 'FC004',
      name: 'Soveværelse Lyddæmpning',
      location: 'Soveværelser',
      category: 'STANDARD_ROOM' as const,
      templateType: 'LYDDEMPING' as const,
      totalSquareMeters: 186.2,
      averageRoomSize: 18.62,
      numberOfRooms: 10,
      squareMetersPerHour: 1.28,
      pricePerSquareMeter: 420,
      totalPrice: 78204,
      materialCost: 43500,
      laborCost: 21750,
      dbPercentage: 28.57,
      dbAmount: 18600,
      status: 'ACTIVE' as const,
      notes: 'Bedroom soundproofing flooring'
    },
    {
      id: 'fc-5',
      projectId: project.id,
      arkNumber: 'Ark 5',
      code: 'FC005',
      name: 'Kælder Fugtspærre',
      location: 'Kælder',
      category: 'SPECIAL' as const,
      templateType: 'SPECIAL' as const,
      totalSquareMeters: 95.0,
      averageRoomSize: 47.5,
      numberOfRooms: 2,
      squareMetersPerHour: 0.93,
      pricePerSquareMeter: 580,
      totalPrice: 55100,
      materialCost: 30600,
      laborCost: 15300,
      dbPercentage: 28.57,
      dbAmount: 13100,
      status: 'ACTIVE' as const,
      notes: 'Basement moisture barrier and insulation'
    }
  ];

  // Delete existing floor codes for clean slate
  await prisma.floorCode.deleteMany({
    where: { projectId: project.id }
  });

  // Create floor codes
  for (const fc of floorCodes) {
    const { notes, ...floorCodeData } = fc; // Remove notes field
    const created = await prisma.floorCode.create({
      data: floorCodeData
    });
    console.log(`Created floor code: ${created.code} - ${created.name}`);
  }

  console.log('\n✅ Floor codes seeding completed!');
  console.log(`Created ${floorCodes.length} floor codes for project: ${project.name}`);
}

main()
  .catch((e) => {
    console.error('Error seeding floor codes:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });