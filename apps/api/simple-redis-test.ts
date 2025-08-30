#!/usr/bin/env ts-node

// Simple Redis and Queue test
import Redis from 'ioredis';
import Bull from 'bull';

async function testRedisAndQueue() {
  try {
    console.log('🧪 Testing Redis and Bull Queue...\n');

    // Test Redis connection
    console.log('1. Testing Redis Connection...');
    const redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || 'changeme',
      maxRetriesPerRequest: 3,
      lazyConnect: true
    });

    await redis.ping();
    console.log('✅ Redis connection successful');

    // Test Bull Queue
    console.log('2. Testing Bull Queue...');
    const testQueue = new Bull('test-queue', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD || 'changeme'
      }
    });

    // Add a simple test job
    const job = await testQueue.add('test-job', {
      message: 'Hello from job system!',
      timestamp: new Date().toISOString()
    });

    console.log(`✅ Bull queue job added with ID: ${job.id}`);

    // Clean up
    await testQueue.close();
    await redis.quit();

    console.log('\n🎉 Redis and Bull Queue test successful!\n');
    console.log('✅ Background Job System Infrastructure Ready');

  } catch (error) {
    console.error('❌ Test failed:', error);
    console.log('\n💡 Make sure Redis is running:');
    console.log('   docker-compose up -d redis');
    process.exit(1);
  }
}

testRedisAndQueue();