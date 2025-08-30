import { PrismaClient } from '@prisma/client';
import { seedDanishLeadsAndProjects } from './seeds/danish-leads-projects';
import { seedDocumentsAndAI } from './seeds/documents-ai';
import { seedPricebookAndFinancial } from './seeds/pricebook-financial';

const prisma = new PrismaClient();

async function testSeeds() {
  const logProgress = (current: number, total: number, item: string) => {
    console.log(`[${current}/${total}] ${item}`);
  };

  try {
    // Test Danish leads and projects
    console.log('Testing Danish leads and projects...');
    await seedDanishLeadsAndProjects(prisma, logProgress);
    console.log('✅ Danish leads and projects - OK');
  } catch (error) {
    console.error('❌ Danish leads and projects - ERROR:', error);
  }

  try {
    // Test documents and AI
    console.log('\nTesting documents and AI...');
    await seedDocumentsAndAI(prisma, logProgress);
    console.log('✅ Documents and AI - OK');
  } catch (error) {
    console.error('❌ Documents and AI - ERROR:', error);
  }

  try {
    // Test pricebook and financial
    console.log('\nTesting pricebook and financial...');
    await seedPricebookAndFinancial(prisma, logProgress);
    console.log('✅ Pricebook and financial - OK');
  } catch (error) {
    console.error('❌ Pricebook and financial - ERROR:', error);
  }

  await prisma.$disconnect();
}

testSeeds().catch(console.error);