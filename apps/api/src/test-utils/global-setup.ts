import { setupTestDatabase } from './database';

export default async function globalSetup() {
  console.log('🚀 Setting up test environment...');
  
  // Set test environment variables
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-secret';
  process.env.REDIS_URL = 'redis://localhost:6380';
  process.env.MINIO_ENDPOINT = 'localhost:9001';
  process.env.MINIO_ACCESS_KEY = 'testuser';
  process.env.MINIO_SECRET_KEY = 'testpass123';
  
  // Setup test database
  await setupTestDatabase();
  
  console.log('✅ Test environment setup completed');
}