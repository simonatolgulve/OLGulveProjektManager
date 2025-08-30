const Redis = require('ioredis');

// Create Redis client
const redis = new Redis({
  host: 'localhost',
  port: 6380,
  password: 'MGJD1l97jPhN',
  retryDelayOnFailover: 100,
  connectTimeout: 10000,
  lazyConnect: true
});

async function testCachePerformance() {
  try {
    console.log('🔌 Connecting to Redis...');
    await redis.connect();
    console.log('✅ Connected to Redis');

    // Test 1: Basic SET/GET performance
    console.log('\n📊 Test 1: Basic SET/GET performance');
    const numOperations = 1000;
    const testKey = 'performance_test';
    const testValue = JSON.stringify({
      id: 'test_123',
      data: 'A'.repeat(1000), // 1KB of data
      timestamp: Date.now(),
      metadata: {
        user: 'test_user',
        project: 'test_project'
      }
    });

    // SET performance
    const setStartTime = process.hrtime();
    for (let i = 0; i < numOperations; i++) {
      await redis.set(`${testKey}_${i}`, testValue, 'EX', 60); // 60 second expiry
    }
    const setEndTime = process.hrtime(setStartTime);
    const setDurationMs = setEndTime[0] * 1000 + setEndTime[1] / 1000000;
    const setOpsPerSecond = (numOperations / (setDurationMs / 1000)).toFixed(0);

    console.log(`SET: ${numOperations} operations in ${setDurationMs.toFixed(2)}ms`);
    console.log(`SET: ${setOpsPerSecond} ops/second`);

    // GET performance
    const getStartTime = process.hrtime();
    for (let i = 0; i < numOperations; i++) {
      await redis.get(`${testKey}_${i}`);
    }
    const getEndTime = process.hrtime(getStartTime);
    const getDurationMs = getEndTime[0] * 1000 + getEndTime[1] / 1000000;
    const getOpsPerSecond = (numOperations / (getDurationMs / 1000)).toFixed(0);

    console.log(`GET: ${numOperations} operations in ${getDurationMs.toFixed(2)}ms`);
    console.log(`GET: ${getOpsPerSecond} ops/second`);

    // Test 2: Pipeline performance
    console.log('\n📊 Test 2: Pipeline performance');
    const pipelineStartTime = process.hrtime();
    
    const pipeline = redis.pipeline();
    for (let i = 0; i < numOperations; i++) {
      pipeline.set(`pipeline_test_${i}`, testValue, 'EX', 60);
    }
    await pipeline.exec();
    
    const pipelineEndTime = process.hrtime(pipelineStartTime);
    const pipelineDurationMs = pipelineEndTime[0] * 1000 + pipelineEndTime[1] / 1000000;
    const pipelineOpsPerSecond = (numOperations / (pipelineDurationMs / 1000)).toFixed(0);

    console.log(`Pipeline SET: ${numOperations} operations in ${pipelineDurationMs.toFixed(2)}ms`);
    console.log(`Pipeline SET: ${pipelineOpsPerSecond} ops/second`);
    console.log(`Pipeline speedup: ${(setDurationMs / pipelineDurationMs).toFixed(2)}x faster`);

    // Test 3: Memory usage check
    console.log('\n📊 Test 3: Memory usage and cache info');
    const info = await redis.info('memory');
    const usedMemory = info.match(/used_memory:(\d+)/)?.[1];
    const maxMemory = info.match(/maxmemory:(\d+)/)?.[1];
    const keyCount = await redis.dbsize();

    console.log(`Used memory: ${(parseInt(usedMemory) / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Max memory: ${maxMemory === '0' ? 'Unlimited' : (parseInt(maxMemory) / 1024 / 1024).toFixed(2) + ' MB'}`);
    console.log(`Total keys: ${keyCount}`);

    // Test 4: Cache hit/miss simulation
    console.log('\n📊 Test 4: Cache hit/miss ratio test');
    const cacheTestKeys = Array.from({length: 100}, (_, i) => `cache_test_${i}`);
    
    // Populate some keys (50% cache hit ratio)
    for (let i = 0; i < 50; i++) {
      await redis.set(cacheTestKeys[i], `cached_value_${i}`, 'EX', 30);
    }

    let hits = 0;
    let misses = 0;
    
    const hitTestStartTime = process.hrtime();
    for (const key of cacheTestKeys) {
      const result = await redis.get(key);
      if (result) hits++;
      else misses++;
    }
    const hitTestEndTime = process.hrtime(hitTestStartTime);
    const hitTestDurationMs = hitTestEndTime[0] * 1000 + hitTestEndTime[1] / 1000000;

    console.log(`Cache hits: ${hits}, misses: ${misses}`);
    console.log(`Hit ratio: ${((hits / (hits + misses)) * 100).toFixed(1)}%`);
    console.log(`Hit/miss test completed in ${hitTestDurationMs.toFixed(2)}ms`);

    // Cleanup
    console.log('\n🧹 Cleaning up test data...');
    await redis.flushdb();

    console.log('\n✅ Cache performance test completed successfully');
    
    // Performance summary
    console.log('\n📋 Performance Summary:');
    console.log(`- SET operations: ${setOpsPerSecond} ops/sec`);
    console.log(`- GET operations: ${getOpsPerSecond} ops/sec`);
    console.log(`- Pipeline SET: ${pipelineOpsPerSecond} ops/sec (${(setDurationMs / pipelineDurationMs).toFixed(2)}x faster)`);
    console.log(`- Cache lookup latency: ${(hitTestDurationMs / 100).toFixed(2)}ms per operation`);
    
    // Performance assessment
    const minAcceptableSetOps = 5000;
    const minAcceptableGetOps = 10000;
    const setPass = parseInt(setOpsPerSecond) >= minAcceptableSetOps;
    const getPass = parseInt(getOpsPerSecond) >= minAcceptableGetOps;
    
    console.log('\n🎯 Performance Assessment:');
    console.log(`SET performance: ${setPass ? '✅ PASS' : '❌ FAIL'} (${setOpsPerSecond} ops/sec, minimum: ${minAcceptableSetOps})`);
    console.log(`GET performance: ${getPass ? '✅ PASS' : '❌ FAIL'} (${getOpsPerSecond} ops/sec, minimum: ${minAcceptableGetOps})`);
    
    if (setPass && getPass) {
      console.log('🎉 Redis cache performance meets requirements!');
      process.exit(0);
    } else {
      console.log('⚠️  Redis cache performance below requirements');
      process.exit(1);
    }

  } catch (error) {
    console.error('❌ Cache performance test failed:', error.message);
    process.exit(1);
  } finally {
    redis.disconnect();
  }
}

// Handle cleanup on exit
process.on('SIGINT', () => {
  console.log('\n🛑 Test interrupted, cleaning up...');
  redis.flushdb().then(() => {
    redis.disconnect();
    process.exit(0);
  });
});

testCachePerformance();