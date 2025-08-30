import { PrismaClient } from '@prisma/client';
import * as path from 'path';
import * as fs from 'fs';

// Import fixture data
const fixturesDir = path.join(__dirname, '../fixtures');
const danishNames = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'danish-names.json'), 'utf8'));
const danishAddresses = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'danish-addresses.json'), 'utf8'));
const danishCompanies = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'danish-companies.json'), 'utf8'));

type ProgressCallback = (current: number, total: number, item: string) => void;

// Danish company suffixes
const companySuffixes = ['A/S', 'ApS', 'I/S', 'K/S', 'AmbA', 'SMV A/S'];

// Danish business types for floor projects
const businessTypes = [
  'Kontor & Administration',
  'Butik & Handel',
  'Restaurant & Café',
  'Hotel & Overnatning',
  'Sundhed & Pleje', 
  'Uddannelse & Børneinstitution',
  'Industri & Produktion',
  'Lager & Logistik',
  'Sport & Fritid',
  'Boligbyggeri',
  'Offentlig sektor'
];

// Project descriptions in Danish
const projectDescriptions = [
  'Nyt gulv til kontorområde',
  'Renovering af butiksgulv',
  'Udskiftning af gulv i restaurant',
  'Nyt gulv til hotellobby og gange',
  'Hospitalgulv renovering',
  'Skolegulv udskiftning',
  'Industrigulv til produktionshal',
  'Lagergulv renovering',
  'Fitness center gulvløsning',
  'Lejligheder nyt gulv',
  'Kontorbygning totalrenovering',
  'Butikscenter gulvprojekt'
];

// Lead sources in Danish
const leadSources = [
  'WEBSITE', 'REFERRAL', 'PHONE', 'EMAIL', 'DIRECT', 'ADVERTISING', 'SOCIAL_MEDIA', 'TRADE_FAIR'
];

// Lead statuses - aligned with Prisma enum
const leadStatuses = [
  'NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST'
];

// Project statuses - aligned with Prisma enum
const projectStatuses = [
  'PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'CANCELLED'
];

// Room types in Danish
const danishRoomTypes = [
  'Kontor', 'Mødelokale', 'Reception', 'Gang', 'Stue', 'Køkken', 
  'Soveværelse', 'Badeværelse', 'Produktionshal', 'Lager', 
  'Butik', 'Restaurant', 'Klinik', 'Klasselokale'
];

function generateDanishPhoneNumber(): string {
  // Danish phone numbers: +45 followed by 8 digits
  const firstDigit = Math.floor(Math.random() * 6) + 2; // 2-7
  const remainingDigits = Array.from({ length: 7 }, () => Math.floor(Math.random() * 10)).join('');
  return `+45 ${firstDigit}${remainingDigits.slice(0, 3)} ${remainingDigits.slice(3)}`;
}

function generateCompanyName(): string {
  const business = businessTypes[Math.floor(Math.random() * businessTypes.length)];
  const suffix = companySuffixes[Math.floor(Math.random() * companySuffixes.length)];
  const adjectives = ['Nordic', 'Dansk', 'Moderne', 'Premium', 'Kvalitets', 'Professionel', 'Solid'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  
  const baseNames = [
    'Gulv & Byg', 'Byg Solutions', 'Design Byg', 'Kvalitets Byg',
    'Erhverv Services', 'Projekt Management', 'Facility Management',
    'Property Development', 'Construction', 'Renovation'
  ];
  
  const baseName = baseNames[Math.floor(Math.random() * baseNames.length)];
  return `${adjective} ${baseName} ${suffix}`;
}

function generatePersonName(): { firstName: string, lastName: string, fullName: string } {
  const firstName = danishNames.firstNames[Math.floor(Math.random() * danishNames.firstNames.length)];
  const lastName = danishNames.lastNames[Math.floor(Math.random() * danishNames.lastNames.length)];
  return {
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`
  };
}

function generateAddress() {
  return danishAddresses[Math.floor(Math.random() * danishAddresses.length)];
}

function generateEstimatedValue(): number {
  // Danish market rates - various project sizes
  const sizes = [
    { min: 25000, max: 75000 },    // Small projects
    { min: 75000, max: 200000 },   // Medium projects  
    { min: 200000, max: 500000 },  // Large projects
    { min: 500000, max: 1500000 }  // Major projects
  ];
  
  const sizeCategory = sizes[Math.floor(Math.random() * sizes.length)];
  return Math.floor(Math.random() * (sizeCategory.max - sizeCategory.min) + sizeCategory.min);
}

function generateProjectValue(): number {
  // Projects tend to be more accurate than initial estimates
  const baseValue = generateEstimatedValue();
  const variation = (Math.random() - 0.5) * 0.3; // ±15% variation
  return Math.floor(baseValue * (1 + variation));
}

export async function seedDanishLeadsAndProjects(
  prisma: PrismaClient, 
  logProgress: ProgressCallback
) {
  console.log('🇩🇰 Seeding Danish leads and projects...');
  
  // Get user IDs for assignment
  const users = await prisma.user.findMany();
  const userIds = users.map(u => u.id);
  
  if (userIds.length === 0) {
    throw new Error('No users found. Please seed users first.');
  }
  
  const leads = [];
  const TOTAL_LEADS = 120;
  
  console.log(`   Creating ${TOTAL_LEADS} realistic Danish leads...`);
  
  // Generate leads
  for (let i = 1; i <= TOTAL_LEADS; i++) {
    const person = generatePersonName();
    const address = generateAddress();
    const companyName = generateCompanyName();
    const businessType = businessTypes[Math.floor(Math.random() * businessTypes.length)];
    const projectDesc = projectDescriptions[Math.floor(Math.random() * projectDescriptions.length)];
    
    const lead = {
      id: `lead-dk-${i.toString().padStart(3, '0')}`,
      firstName: person.firstName,
      lastName: person.lastName,
      email: `${person.firstName.toLowerCase()}.${person.lastName.toLowerCase()}@${companyName.toLowerCase().replace(/ /g, '').replace(/&/g, 'og').substring(0, 15)}.dk`,
      phone: generateDanishPhoneNumber(),
      company: companyName,
      notes: `${projectDesc} - ${businessType}. Ca. ${Math.floor(Math.random() * 800 + 100)} m² gulvflade.`,
      status: leadStatuses[Math.floor(Math.random() * leadStatuses.length)] as any,
      source: leadSources[Math.floor(Math.random() * leadSources.length)] as any,
      assignedToId: userIds[Math.floor(Math.random() * userIds.length)],
      createdAt: new Date(Date.now() - Math.floor(Math.random() * 90) * 24 * 60 * 60 * 1000), // Last 90 days
      updatedAt: new Date(),
    };
    
    leads.push(lead);
    logProgress(i, TOTAL_LEADS, `Lead: ${companyName.substring(0, 30)}...`);
  }
  
  // Batch insert leads
  console.log('\n   Inserting leads into database...');
  for (let i = 0; i < leads.length; i++) {
    await prisma.lead.upsert({
      where: { id: leads[i].id },
      update: leads[i],
      create: leads[i],
    });
    logProgress(i + 1, leads.length, `Saving lead ${i + 1}`);
  }
  
  // Generate projects from some leads (about 40% conversion)
  const projectCount = Math.floor(TOTAL_LEADS * 0.4);
  const wonLeads = leads.filter(lead => 
    ['CLOSED_WON', 'QUALIFIED'].includes(lead.status)
  ).slice(0, projectCount);
  
  console.log(`\n   Creating ${projectCount} projects from won leads...`);
  
  const projects = [];
  
  for (let i = 0; i < projectCount; i++) {
    const lead = wonLeads[i] || leads[i]; // Fallback if not enough won leads
    const person = generatePersonName();
    const address = generateAddress();
    const businessType = businessTypes[Math.floor(Math.random() * businessTypes.length)];
    
    const project = {
      id: `proj-dk-${(i + 1).toString().padStart(3, '0')}`,
      name: `${lead.company} - Gulvprojekt`,
      description: lead.notes,
      status: projectStatuses[Math.floor(Math.random() * projectStatuses.length)] as any,
      address: address.address,
      city: address.city,
      postalCode: address.postalCode,
      projectType: businessType,
      startDate: new Date(Date.now() + Math.floor(Math.random() * 30) * 24 * 60 * 60 * 1000), // Next 30 days
      endDate: new Date(Date.now() + Math.floor(Math.random() * 90 + 30) * 24 * 60 * 60 * 1000), // 30-120 days from now
      totalValue: generateProjectValue(),
      userId: lead.assignedToId,
      createdAt: new Date(lead.createdAt.getTime() + Math.floor(Math.random() * 7) * 24 * 60 * 60 * 1000), // A few days after lead
      updatedAt: new Date(),
    };
    
    projects.push(project);
    logProgress(i + 1, projectCount, `Project: ${project.name.substring(0, 30)}...`);
  }
  
  // Insert projects
  console.log('\n   Inserting projects into database...');
  for (let i = 0; i < projects.length; i++) {
    await prisma.project.upsert({
      where: { id: projects[i].id },
      update: projects[i],
      create: projects[i],
    });
    logProgress(i + 1, projects.length, `Saving project ${i + 1}`);
  }
  
  // Generate rooms for projects
  console.log('\n   Creating rooms for projects...');
  const allRooms = [];
  
  for (let projIndex = 0; projIndex < projects.length; projIndex++) {
    const project = projects[projIndex];
    const roomCount = Math.floor(Math.random() * 8) + 2; // 2-9 rooms per project
    
    for (let roomIndex = 1; roomIndex <= roomCount; roomIndex++) {
      const roomType = danishRoomTypes[Math.floor(Math.random() * danishRoomTypes.length)];
      
      const room = {
        id: `room-dk-${project.id}-${roomIndex.toString().padStart(2, '0')}`,
        projectId: project.id,
        name: `${roomType} ${roomIndex > 1 ? roomIndex : ''}`.trim(),
        roomType: roomType.toUpperCase().replace('Æ', 'AE').replace('Ø', 'O').replace('Å', 'A'),
        area: parseFloat((Math.random() * 150 + 15).toFixed(1)), // 15-165 m²
        height: parseFloat((Math.random() * 1.5 + 2.4).toFixed(1)), // 2.4-3.9m
        metadata: { notes: `${roomType} i ${project.name}` },
        createdAt: project.createdAt,
        updatedAt: new Date(),
      };
      
      allRooms.push(room);
    }
    
    logProgress(projIndex + 1, projects.length, `Rooms for project ${projIndex + 1}`);
  }
  
  // Insert rooms in batches
  console.log('\n   Inserting rooms into database...');
  for (let i = 0; i < allRooms.length; i++) {
    await prisma.room.upsert({
      where: { id: allRooms[i].id },
      update: allRooms[i],
      create: allRooms[i],
    });
    
    if (i % 10 === 0 || i === allRooms.length - 1) {
      logProgress(i + 1, allRooms.length, `Saving room ${i + 1}/${allRooms.length}`);
    }
  }
  
  console.log('\n✅ Danish leads and projects seeded successfully!');
  console.log(`   📊 Created:`);
  console.log(`      - ${leads.length} leads`);
  console.log(`      - ${projects.length} projects`);  
  console.log(`      - ${allRooms.length} rooms`);
  console.log();
}