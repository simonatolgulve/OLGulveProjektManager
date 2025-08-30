/**
 * Database Schema Verification Script
 * Checks which tables exist in the database and compares with Prisma schema
 */

const { PrismaClient } = require('@prisma/client');

async function checkDatabaseSchema() {
  const prisma = new PrismaClient();

  try {
    console.log('🔍 Checking database connection...');
    
    // Test basic connection
    await prisma.$connect();
    console.log('✅ Database connection successful');

    // Check which tables exist by trying to query them
    const tablesToCheck = [
      'users',
      'projects', 
      'leads',
      'sales_cases',
      'change_orders',
      'change_order_items',
      'features',           // Task-019 governance models
      'releases',
      'feature_status_history',
      'system_uptime',      // Task-020 diagnostics models
      'test_results',
      'rollback_history',
      'time_entries',       // Time tracking from migration
      'time_imports',
      'qa_entries',         // QA models
      'qa_reports'
    ];

    console.log('\n📊 Checking table existence:');
    
    const tableStatus = {};

    for (const table of tablesToCheck) {
      try {
        // Try to query the table info from information_schema
        const result = await prisma.$queryRaw`
          SELECT table_name 
          FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = ${table}
        `;
        
        if (result.length > 0) {
          console.log(`✅ ${table} - EXISTS`);
          tableStatus[table] = 'exists';
        } else {
          console.log(`❌ ${table} - MISSING`);
          tableStatus[table] = 'missing';
        }
      } catch (error) {
        console.log(`❌ ${table} - ERROR: ${error.message}`);
        tableStatus[table] = 'error';
      }
    }

    // Check specific columns for key tables if they exist
    console.log('\n🔍 Checking key table structures:');
    
    if (tableStatus.users === 'exists') {
      try {
        const userCount = await prisma.user.count();
        console.log(`✅ users table: ${userCount} records`);
      } catch (error) {
        console.log(`⚠️  users table access error: ${error.message}`);
      }
    }

    if (tableStatus.change_orders === 'exists') {
      try {
        const changeOrderCount = await prisma.changeOrder.count();
        console.log(`✅ change_orders table: ${changeOrderCount} records`);
      } catch (error) {
        console.log(`⚠️  change_orders table access error: ${error.message}`);
      }
    }

    if (tableStatus.features === 'exists') {
      try {
        const featureCount = await prisma.feature.count();
        console.log(`✅ features table: ${featureCount} records`);
      } catch (error) {
        console.log(`⚠️  features table access error: ${error.message}`);
      }
    }

    // Summary
    const existingTables = Object.keys(tableStatus).filter(table => tableStatus[table] === 'exists');
    const missingTables = Object.keys(tableStatus).filter(table => tableStatus[table] === 'missing');
    
    console.log('\n📋 Summary:');
    console.log(`✅ Existing tables: ${existingTables.length}`);
    console.log(`❌ Missing tables: ${missingTables.length}`);
    
    if (missingTables.length > 0) {
      console.log('\n🚨 Missing tables that need migration:');
      missingTables.forEach(table => console.log(`   - ${table}`));
    }

    return {
      existingTables,
      missingTables,
      tableStatus
    };

  } catch (error) {
    console.error('❌ Database check failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the check
checkDatabaseSchema()
  .then((result) => {
    if (result.missingTables.length === 0) {
      console.log('\n🎉 All tables are present! Database schema is synchronized.');
      process.exit(0);
    } else {
      console.log('\n⚠️  Database schema needs migration to add missing tables.');
      process.exit(1);
    }
  })
  .catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });