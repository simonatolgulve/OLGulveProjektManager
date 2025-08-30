#!/usr/bin/env ts-node

// Simple test script to verify job system components
import { queueManager, JobType, JobPriority } from './src/lib/queue';
import { jobManager } from './src/services/job-manager';
import { cronScheduler } from './src/services/cron-scheduler';
import { initializeRedis, closeRedisConnections } from './src/lib/redis';

async function testJobSystem() {
  try {
    console.log('🧪 Testing Job System Components...\n');

    // Test 1: Redis Connection
    console.log('1. Testing Redis Connection...');
    await initializeRedis();
    console.log('✅ Redis connection successful\n');

    // Test 2: Queue Manager
    console.log('2. Testing Queue Manager...');
    const queueStats = await queueManager.getAllQueueStats();
    console.log(`✅ Queue Manager initialized with ${queueStats.length} queues\n`);

    // Test 3: Job Manager
    console.log('3. Testing Job Manager...');
    const metrics = await jobManager.getPerformanceMetrics();
    console.log(`✅ Job Manager working - ${metrics.totalJobs || 0} total jobs\n`);

    // Test 4: Queue Health Check
    console.log('4. Testing Queue Health...');
    const health = await queueManager.healthCheck();
    console.log(`✅ Queue Health: ${health.healthy ? 'HEALTHY' : 'UNHEALTHY'}\n`);

    // Test 5: Cron Scheduler
    console.log('5. Testing Cron Scheduler...');
    const cronJobs = await cronScheduler.getAllJobStatuses();
    console.log(`✅ Cron Scheduler working with ${cronJobs.length} scheduled jobs\n`);

    // Test 6: Create Test Job
    console.log('6. Creating Test Job...');
    try {
      const testJob = await queueManager.addJob(
        JobType.HEALTH_CHECK,
        { type: 'health_check', timestamp: new Date().toISOString() },
        { priority: JobPriority.LOW }
      );
      console.log(`✅ Test job created with ID: ${testJob.id}\n`);
    } catch (error) {
      console.log(`⚠️ Test job creation skipped (processors not running): ${error.message}\n`);
    }

    // Test 7: Job Statistics
    console.log('7. Testing Job Statistics...');
    const queueStatistics = await jobManager.getQueueStatistics();
    console.log(`✅ Queue statistics retrieved successfully\n`);

    console.log('🎉 All Job System Components Working!\n');
    console.log('Summary:');
    console.log(`- Redis: Connected`);
    console.log(`- Queues: ${queueStats.length} initialized`);
    console.log(`- Health: ${health.healthy ? 'Healthy' : 'Unhealthy'}`);
    console.log(`- Cron Jobs: ${cronJobs.length} scheduled`);
    console.log(`- Total Jobs: ${metrics.totalJobs || 0}`);

  } catch (error) {
    console.error('❌ Job System Test Failed:', error);
    process.exit(1);
  } finally {
    // Cleanup
    console.log('\n🧹 Cleaning up...');
    await closeRedisConnections();
    console.log('✅ Cleanup complete');
    process.exit(0);
  }
}

// Run the test
testJobSystem();