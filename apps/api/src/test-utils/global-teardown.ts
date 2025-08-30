import { teardownTestDatabase } from './database';

export default async function globalTeardown() {
  console.log('🧹 Cleaning up test environment...');
  
  // Teardown test database
  await teardownTestDatabase();
  
  console.log('✅ Test environment cleanup completed');
}