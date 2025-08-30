#!/usr/bin/env node

/**
 * Complete Database Synchronization Script
 * Ensures all Prisma models are available in the database
 */

const { execSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

function runCommand(command, description) {
  console.log(`\n🔧 ${description}...`);
  try {
    execSync(command, { stdio: 'pipe' });
    console.log(`✅ ${description} completed`);
    return true;
  } catch (error) {
    console.log(`⚠️  ${description} - ${error.message}`);
    return false;
  }
}

async function testDatabaseModels() {
  const prisma = new PrismaClient();
  
  try {
    await prisma.$connect();
    console.log('✅ Database connection successful');

    // Test key models for each task
    const modelTests = [
      { name: 'ChangeOrder (Task-013)', test: () => prisma.changeOrder.findMany({ take: 1 }) },
      { name: 'Feature (Task-019)', test: () => prisma.feature.findMany({ take: 1 }) },
      { name: 'SystemUptime (Task-020)', test: () => prisma.systemUptime.findMany({ take: 1 }) },
      { name: 'QAEntry (Task-014)', test: () => prisma.qAEntry.findMany({ take: 1 }) },
      { name: 'TimeEntry (Task-015)', test: () => prisma.timeEntry.findMany({ take: 1 }) },
    ];

    console.log('\n📊 Testing critical models:');
    let allAccessible = true;

    for (const modelTest of modelTests) {
      try {
        await modelTest.test();
        console.log(`✅ ${modelTest.name} - Accessible`);
      } catch (error) {
        console.log(`❌ ${modelTest.name} - Missing/Error`);
        allAccessible = false;
      }
    }

    return allAccessible;
  } catch (error) {
    console.error('❌ Database test failed:', error);
    return false;
  } finally {
    await prisma.$disconnect();
  }
}

async function synchronizeDatabase() {
  console.log('🚀 Starting Complete Database Synchronization');
  console.log('===============================================');

  // Change to API directory
  process.chdir('/home/simon/Skrivebord/OLGulveProjektManager/apps/api');
  console.log('📁 Working directory:', process.cwd());

  // Step 1: Generate Prisma client
  runCommand('npx prisma generate', 'Generating Prisma client');

  // Step 2: Test initial state
  console.log('\n🔍 Testing initial database state...');
  const initialState = await testDatabaseModels();
  
  if (initialState) {
    console.log('\n🎉 All models are already accessible! Database is synchronized.');
    return;
  }

  // Step 3: Try to apply existing migrations
  console.log('\n🔄 Applying existing migrations...');
  runCommand('npx prisma migrate deploy', 'Deploying migrations');

  // Step 4: Test after migration deploy
  console.log('\n🔍 Testing after migration deploy...');
  const afterMigrations = await testDatabaseModels();
  
  if (afterMigrations) {
    console.log('\n🎉 All models are now accessible after applying migrations!');
    return;
  }

  // Step 5: Force database sync with schema
  console.log('\n🔄 Forcing database sync with schema...');
  console.log('⚠️  This will update the database to match the current schema');
  
  try {
    execSync('npx prisma db push', { stdio: 'inherit' });
    console.log('✅ Database push completed');
  } catch (error) {
    console.log('⚠️  Database push had warnings, but may have succeeded');
  }

  // Step 6: Final verification
  console.log('\n🔍 Final verification...');
  const finalState = await testDatabaseModels();
  
  if (finalState) {
    console.log('\n🎉 All models are now accessible! Database synchronization complete.');
  } else {
    console.log('\n❌ Some models are still not accessible. Manual intervention may be required.');
    console.log('\nSuggested actions:');
    console.log('1. Check database connection settings');
    console.log('2. Verify PostgreSQL is running');
    console.log('3. Check schema.prisma for syntax errors');
    console.log('4. Run: npx prisma migrate reset (WARNING: This will delete all data)');
    process.exit(1);
  }
}

// Run synchronization
synchronizeDatabase()
  .then(() => {
    console.log('\n✅ Database synchronization completed successfully');
    console.log('🔧 All models required by API routes are now available');
  })
  .catch((error) => {
    console.error('\n❌ Database synchronization failed:', error);
    process.exit(1);
  });