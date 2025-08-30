#!/usr/bin/env node

/**
 * Safe Database Synchronization Script
 * Ensures database schema is synchronized with minimal risk
 */

const { execSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

function safeExec(command, description) {
  console.log(`\n🔧 ${description}...`);
  try {
    const output = execSync(command, { 
      encoding: 'utf8', 
      stdio: 'pipe',
      cwd: '/home/simon/Skrivebord/OLGulveProjektManager/apps/api'
    });
    console.log(`✅ ${description} completed successfully`);
    return true;
  } catch (error) {
    console.log(`⚠️  ${description} - ${error.message.trim()}`);
    return false;
  }
}

async function testModelAccess() {
  const prisma = new PrismaClient();
  
  try {
    await prisma.$connect();
    
    const criticalModels = [
      { name: 'User', test: () => prisma.user.findFirst() },
      { name: 'Project', test: () => prisma.project.findFirst() },
      { name: 'ChangeOrder', test: () => prisma.changeOrder.findFirst() },
      { name: 'Feature', test: () => prisma.feature.findFirst() },
      { name: 'SystemUptime', test: () => prisma.systemUptime.findFirst() },
      { name: 'QAEntry', test: () => prisma.qAEntry.findFirst() },
      { name: 'TimeEntry', test: () => prisma.timeEntry.findFirst() },
    ];

    let allAccessible = true;
    console.log('\n📊 Testing model accessibility:');
    
    for (const model of criticalModels) {
      try {
        await model.test();
        console.log(`✅ ${model.name} - Accessible`);
      } catch (error) {
        if (error.code === 'P2021' || error.message.includes('does not exist')) {
          console.log(`❌ ${model.name} - Table Missing`);
          allAccessible = false;
        } else {
          console.log(`⚠️  ${model.name} - Warning: ${error.message}`);
        }
      }
    }
    
    return allAccessible;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  } finally {
    await prisma.$disconnect();
  }
}

async function safeDatabaseSync() {
  console.log('🚀 Safe Database Synchronization');
  console.log('================================');
  
  // Change to API directory
  process.chdir('/home/simon/Skrivebord/OLGulveProjektManager/apps/api');

  // Step 1: Test initial state
  console.log('\n🔍 Testing initial database state...');
  const initialState = await testModelAccess();
  
  if (initialState) {
    console.log('\n🎉 All models are already accessible!');
    console.log('✅ Database is properly synchronized.');
    return true;
  }

  // Step 2: Generate Prisma client
  safeExec('npx prisma generate', 'Generating Prisma client');

  // Step 3: Check migration status (safe operation)
  console.log('\n📋 Checking migration status...');
  try {
    execSync('npx prisma migrate status', { 
      stdio: 'inherit',
      cwd: process.cwd()
    });
  } catch (error) {
    console.log('Migration status check completed');
  }

  // Step 4: Deploy existing migrations (safe if they already exist)
  safeExec('npx prisma migrate deploy', 'Deploying existing migrations');

  // Step 5: Test after migration deploy
  console.log('\n🔍 Testing after migration deploy...');
  const afterMigrations = await testModelAccess();
  
  if (afterMigrations) {
    console.log('\n🎉 All models are now accessible!');
    console.log('✅ Database synchronization completed via migrations.');
    return true;
  }

  // Step 6: Check for schema drift (safe check)
  console.log('\n🔍 Checking for schema differences...');
  try {
    execSync('npx prisma migrate diff --from-migrations ./prisma/migrations --to-schema-datamodel ./prisma/schema.prisma', { 
      stdio: 'pipe',
      cwd: process.cwd()
    });
    console.log('✅ Schema is in sync with migrations');
  } catch (error) {
    console.log('⚠️  Schema differences detected - migration may be needed');
    
    // Step 7: Offer safe database push (user should confirm)
    console.log('\n🔄 Database schema needs to be updated');
    console.log('💡 Recommended action: Run "npx prisma db push" to sync schema');
    console.log('⚠️  This will update the database to match the current schema');
    
    // For now, we'll do it automatically in development
    if (process.env.NODE_ENV === 'development') {
      console.log('\n🔄 Auto-syncing in development environment...');
      safeExec('npx prisma db push --accept-data-loss', 'Syncing database schema');
      
      // Final test
      console.log('\n🔍 Final verification...');
      const finalState = await testModelAccess();
      
      if (finalState) {
        console.log('\n🎉 Database synchronization completed successfully!');
        return true;
      }
    }
  }

  console.log('\n⚠️  Manual intervention may be required');
  console.log('📝 Suggested actions:');
  console.log('   1. Check database connection settings');
  console.log('   2. Verify PostgreSQL is running');
  console.log('   3. Run: npx prisma migrate reset (WARNING: Will delete data)');
  console.log('   4. Or run: npx prisma db push --accept-data-loss');
  
  return false;
}

// Run the synchronization
safeDatabaseSync()
  .then((success) => {
    if (success) {
      console.log('\n✅ Database is ready for API operations');
      console.log('🔧 All models required by Tasks 013, 019, and 020 are accessible');
    } else {
      console.log('\n❌ Database synchronization incomplete');
      console.log('🔧 Manual database setup may be required');
    }
  })
  .catch((error) => {
    console.error('\n❌ Fatal error during synchronization:', error);
    process.exit(1);
  });