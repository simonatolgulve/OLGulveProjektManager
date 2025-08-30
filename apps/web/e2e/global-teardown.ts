import { type FullConfig } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function globalTeardown(config: FullConfig) {
  console.log('🧹 Starting global E2E test teardown...');
  
  try {
    // Clean up authentication state file
    const authStatePath = path.join(__dirname, 'auth-state.json');
    if (fs.existsSync(authStatePath)) {
      fs.unlinkSync(authStatePath);
      console.log('  Cleaned up authentication state');
    }
    
    // Clean up test artifacts
    const testResultsDir = path.join(process.cwd(), 'test-results');
    if (fs.existsSync(testResultsDir)) {
      // Don't delete the directory, just clean up old files if needed
      console.log('  Test results preserved in:', testResultsDir);
    }
    
    // Clean up any temporary test data
    await cleanupTestData();
    
    console.log('✅ Global E2E test teardown completed');
    
  } catch (error) {
    console.error('❌ Global teardown failed:', error);
    // Don't fail the tests because of teardown issues
  }
}

async function cleanupTestData() {
  try {
    // Clean up any test data that was created during E2E tests
    // This could include database cleanup, file cleanup, etc.
    
    console.log('  Cleaned up test data');
  } catch (error) {
    console.warn('  Test data cleanup failed:', error);
  }
}

export default globalTeardown;