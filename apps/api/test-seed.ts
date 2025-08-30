import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function logProgress(current: number, total: number, item: string) {
  console.log(`Progress: ${current}/${total} - ${item}`);
}

async function testLeadSeeding() {
  console.log('Testing lead seeding...');
  
  // Basic user setup
  const password = await bcrypt.hash('password123', 10);
  await prisma.user.upsert({
    where: { email: 'test@olgulve.dk' },
    update: { password, name: 'Test User', role: 'ADMIN' },
    create: { email: 'test@olgulve.dk', password, name: 'Test User', role: 'ADMIN' },
  });
  
  const users = await prisma.user.findMany();
  const userIds = users.map(u => u.id);
  
  // Create a simple lead
  const lead = {
    id: 'test-lead-001',
    firstName: 'Lars',
    lastName: 'Hansen',
    email: 'lars.hansen@test.dk',
    phone: '+45 12345678',
    company: 'Test Company A/S',
    notes: 'Test gulvprojekt - ca. 100 m²',
    status: 'NEW' as const,
    source: 'WEBSITE',
    assignedToId: userIds[0],
    createdById: userIds[0],
  };
  
  await prisma.lead.upsert({
    where: { id: lead.id },
    update: lead,
    create: lead,
  });
  
  console.log('Lead created successfully:', lead.email);
  
  // Create a simple project
  const project = {
    id: 'test-proj-001',
    name: 'Test Project',
    description: 'Test gulvprojekt',
    status: 'ACTIVE' as const,
    address: 'Test Vej 1',
    city: 'København',
    postalCode: '2100',
    projectType: 'Test',
    totalValue: 50000,
    userId: userIds[0],
  };
  
  await prisma.project.upsert({
    where: { id: project.id },
    update: project,
    create: project,
  });
  
  console.log('Project created successfully:', project.name);
  
  // Create a room
  const room = {
    id: 'test-room-001',
    projectId: project.id,
    name: 'Stue',
    roomType: 'LIVING_ROOM',
    floorNumber: 1,
    area: 25.5,
    height: 2.7,
  };
  
  await prisma.room.upsert({
    where: { id: room.id },
    update: room,
    create: room,
  });
  
  console.log('Room created successfully:', room.name);
  
  console.log('✅ Test seeding complete!');
}

testLeadSeeding()
  .catch((e) => {
    console.error('❌ Test failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });