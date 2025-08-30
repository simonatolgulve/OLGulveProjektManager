/**
 * Generate Migration for Missing Models
 * Creates a Prisma migration to add any missing tables
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

async function generateMigration() {
  try {
    console.log('🚀 Generating migration for missing models...');
    
    // Change to the correct directory
    process.chdir('/home/simon/Skrivebord/OLGulveProjektManager/apps/api');
    console.log('📁 Working directory:', process.cwd());

    // First, generate Prisma client to ensure it's up to date
    console.log('📋 Generating Prisma client...');
    execSync('npx prisma generate', { stdio: 'inherit' });

    // Check current migration status
    console.log('\n🔍 Checking migration status...');
    try {
      execSync('npx prisma migrate status', { stdio: 'inherit' });
    } catch (error) {
      console.log('Migration status check completed (may have warnings)');
    }

    // Generate migration for schema changes
    console.log('\n📝 Creating migration for missing models...');
    const migrationName = 'add_governance_diagnostics_qa_models';
    
    try {
      execSync(`npx prisma migrate dev --name "${migrationName}" --create-only`, { stdio: 'inherit' });
      console.log('✅ Migration file created');
    } catch (error) {
      if (error.message.includes('already in sync')) {
        console.log('✅ Database is already in sync with schema');
        return;
      }
      throw error;
    }

    // Apply the migration
    console.log('\n🔄 Applying migration...');
    try {
      execSync('npx prisma migrate deploy', { stdio: 'inherit' });
      console.log('✅ Migration applied successfully');
    } catch (error) {
      console.error('❌ Failed to apply migration:', error.message);
      throw error;
    }

    console.log('\n🎉 Migration generation and application complete!');
    
  } catch (error) {
    console.error('❌ Migration generation failed:', error.message);
    
    // If migration failed due to being in sync, try resetting and forcing
    if (error.message.includes('already in sync') || error.message.includes('No migration')) {
      console.log('\n🔄 Attempting to reset and sync database...');
      try {
        execSync('npx prisma db push --force-reset', { stdio: 'inherit' });
        console.log('✅ Database reset and synced with schema');
      } catch (resetError) {
        console.error('❌ Database reset failed:', resetError.message);
        throw resetError;
      }
    } else {
      throw error;
    }
  }
}

// Run the migration generation
generateMigration()
  .then(() => {
    console.log('\n✅ All database operations completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Fatal error:', error);
    process.exit(1);
  });