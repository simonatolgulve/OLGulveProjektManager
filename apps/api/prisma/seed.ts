#!/usr/bin/env ts-node

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

interface SeedOptions {
  force?: boolean;
  leads?: boolean;
  documents?: boolean;
  pricebook?: boolean;
  basic?: boolean;
  all?: boolean;
  reset?: boolean;
}

function parseArgs(): SeedOptions {
  const args = process.argv.slice(2);
  const options: SeedOptions = {};
  
  for (const arg of args) {
    switch (arg) {
      case '--force':
        options.force = true;
        break;
      case '--leads':
        options.leads = true;
        break;
      case '--documents':
        options.documents = true;
        break;
      case '--pricebook':
        options.pricebook = true;
        break;
      case '--basic':
        options.basic = true;
        break;
      case '--all':
        options.all = true;
        break;
      case '--reset':
        options.reset = true;
        break;
      case '--help':
        console.log(`
Usage: ts-node prisma/seed.ts [options]

Options:
  --basic       Seed basic users and test data only
  --leads       Seed Danish leads and projects data
  --documents   Seed documents and AI results data
  --pricebook   Seed pricebook and financial data
  --all         Seed all data types (default)
  --force       Force re-seed even if data exists
  --reset       Reset all data before seeding
  --help        Show this help message

Examples:
  ts-node prisma/seed.ts --basic
  ts-node prisma/seed.ts --leads --documents
  ts-node prisma/seed.ts --all --force
  ts-node prisma/seed.ts --reset --all
        `);
        process.exit(0);
    }
  }
  
  // Default to all if no specific type is selected
  if (!options.basic && !options.leads && !options.documents && !options.pricebook) {
    options.all = true;
  }
  
  return options;
}

async function resetDatabase() {
  console.log('🗑️  Resetting database...');
  
  const tableNames = [
    'RoomSpecification',
    'Room',
    'ProjectMessage',
    'CustomerFeedback',
    'AIAnalysisResult',
    'Document',
    'FloorCode',
    'Lead',
    'Project',
    'User'
  ];
  
  for (const tableName of tableNames) {
    try {
      await prisma.$executeRawUnsafe(`DELETE FROM "${tableName}"`);
      console.log(`   ✓ Cleared ${tableName}`);
    } catch (error) {
      console.log(`   ⚠️  Could not clear ${tableName}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  console.log('✅ Database reset complete\n');
}

async function seedBasicUsers() {
  console.log('👥 Seeding basic users...');
  
  const password = await bcrypt.hash('password123', 10);
  
  const users = [
    {
      email: 'admin@olgulve.dk',
      password,
      name: 'Admin Bruger',
      role: 'ADMIN' as const,
    },
    {
      email: 'manager@olgulve.dk',
      password,
      name: 'Manager Bruger',
      role: 'MANAGER' as const,
    },
    {
      email: 'user@olgulve.dk', 
      password,
      name: 'Standard Bruger',
      role: 'USER' as const,
    },
    {
      email: 'salgschef@olgulve.dk',
      password,
      name: 'Lars Salgschef',
      role: 'MANAGER' as const,
    },
    {
      email: 'montør@olgulve.dk',
      password,
      name: 'Jens Montør',
      role: 'USER' as const,
    }
  ];

  for (const userData of users) {
    await prisma.user.upsert({
      where: { email: userData.email },
      update: {
        password: userData.password,
        name: userData.name,
        role: userData.role,
      },
      create: userData,
    });
    
    console.log(`   ✓ ${userData.name} (${userData.email})`);
  }
  
  console.log('✅ Basic users seeded\n');
}

async function checkDataExists(type: string): Promise<boolean> {
  switch (type) {
    case 'leads':
      const leadCount = await prisma.lead.count();
      return leadCount > 10; // Consider substantial if more than 10
    case 'documents':
      const docCount = await prisma.document.count();
      return docCount > 5;
    case 'pricebook':
      const floorCodeCount = await prisma.floorCode.count();
      return floorCodeCount > 20; // Consider substantial if more than 20
    default:
      return false;
  }
}

function logProgress(current: number, total: number, item: string) {
  const percentage = Math.round((current / total) * 100);
  const progressBar = '█'.repeat(Math.floor(percentage / 5)) + '░'.repeat(20 - Math.floor(percentage / 5));
  process.stdout.write(`\r   [${progressBar}] ${percentage}% - ${item}`);
  if (current === total) {
    console.log(); // New line when complete
  }
}

async function main() {
  const options = parseArgs();
  
  console.log('🌱 OLGulve Seed Data Generator');
  console.log('==============================\n');
  
  if (options.reset) {
    await resetDatabase();
  }
  
  // Always seed basic users
  await seedBasicUsers();
  
  if (options.basic) {
    console.log('✅ Basic seeding complete!');
    return;
  }
  
  const tasks = [];
  
  // Determine what to seed
  if (options.all || options.leads) {
    const shouldSeed = options.force || !(await checkDataExists('leads'));
    if (shouldSeed) {
      const { seedDanishLeadsAndProjects } = await import('./seeds/danish-leads-projects');
      tasks.push({ name: 'leads', fn: () => seedDanishLeadsAndProjects(prisma, logProgress) });
    } else {
      console.log('⏭️  Skipping leads (data exists, use --force to override)');
    }
  }
  
  if (options.all || options.documents) {
    const shouldSeed = options.force || !(await checkDataExists('documents'));
    if (shouldSeed) {
      const { seedDocumentsAndAI } = await import('./seeds/documents-ai');
      tasks.push({ name: 'documents', fn: () => seedDocumentsAndAI(prisma, logProgress) });
    } else {
      console.log('⏭️  Skipping documents (data exists, use --force to override)');
    }
  }
  
  if (options.all || options.pricebook) {
    const shouldSeed = options.force || !(await checkDataExists('pricebook'));
    if (shouldSeed) {
      const { seedPricebookAndFinancial } = await import('./seeds/pricebook-financial');
      tasks.push({ name: 'pricebook', fn: () => seedPricebookAndFinancial(prisma, logProgress) });
    } else {
      console.log('⏭️  Skipping pricebook (data exists, use --force to override)');
    }
  }
  
  // Execute seeding tasks
  for (const task of tasks) {
    try {
      await task.fn();
    } catch (error) {
      console.error(`❌ Error seeding ${task.name}:`, error);
      throw error;
    }
  }
  
  // Final summary
  console.log('\n🎉 Seeding completed successfully!');
  console.log('=====================================');
  
  const stats = await Promise.all([
    prisma.user.count(),
    prisma.lead.count(),
    prisma.project.count(),
    prisma.document.count(),
    prisma.floorCode.count(),
    prisma.room.count(),
  ]);
  
  console.log(`📊 Database Statistics:`);
  console.log(`   Users: ${stats[0]}`);
  console.log(`   Leads: ${stats[1]}`);
  console.log(`   Projects: ${stats[2]}`);
  console.log(`   Documents: ${stats[3]}`);
  console.log(`   Floor Codes: ${stats[4]}`);
  console.log(`   Rooms: ${stats[5]}`);
  console.log();
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });