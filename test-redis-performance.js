const Redis = require('ioredis');
require('dotenv').config();

console.log('=== Redis Cache Performance Test ===');

// Test configuration
const PERFORMANCE_TARGETS = {
  operations_per_second: 10000, // Target: 10k ops/sec minimum
  latency_p95_ms: 5,            // Target: <5ms P95 latency
  cache_hit_rate: 0.5           // Target: >50% hit rate
};

const TEST_OPERATIONS = 1000;
const TEST_KEYS_PREFIX = 'perf_test:';

async function createRedisClient() {
  const client = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6380'),
    password: process.env.REDIS_PASSWORD || 'redispassword123',
    retryDelayOnFailover: 100,
    maxRetriesPerRequest: 3,
    lazyConnect: true
  });

  try {
    await client.connect();
    await client.ping();
    console.log('✅ Connected to Redis successfully');
    return client;
  } catch (error) {
    console.error('❌ Redis connection failed:', error.message);
    throw error;
  }
}

async function measureLatency(operations) {
  const latencies = operations.map(op => op.latency).sort((a, b) => a - b);
  
  return {
    min: Math.min(...latencies),
    max: Math.max(...latencies),
    avg: latencies.reduce((sum, lat) => sum + lat, 0) / latencies.length,
    p50: latencies[Math.floor(latencies.length * 0.5)],
    p95: latencies[Math.floor(latencies.length * 0.95)],
    p99: latencies[Math.floor(latencies.length * 0.99)]
  };
}

async function runPerformanceTest(client) {
  console.log('\n🚀 Starting performance test...');
  
  // Cleanup previous test keys
  const existingKeys = await client.keys(`${TEST_KEYS_PREFIX}*`);
  if (existingKeys.length > 0) {
    await client.del(...existingKeys);
    console.log(`🧹 Cleaned up ${existingKeys.length} existing test keys`);
  }
  
  const results = {
    write_operations: [],
    read_operations: [],
    cached_read_operations: []
  };
  
  // Test 1: Write performance
  console.log('\n📝 Testing WRITE performance...');
  const writeStart = Date.now();
  
  for (let i = 0; i < TEST_OPERATIONS; i++) {
    const key = `${TEST_KEYS_PREFIX}write_${i}`;
    const value = JSON.stringify({
      id: i,
      data: `test_data_${i}`,
      timestamp: Date.now(),
      metadata: { test: true, index: i }
    });
    
    const opStart = process.hrtime.bigint();
    await client.setex(key, 300, value); // 5 min TTL
    const opEnd = process.hrtime.bigint();
    
    results.write_operations.push({
      key,
      latency: Number(opEnd - opStart) / 1000000 // Convert to milliseconds
    });
  }
  
  const writeEnd = Date.now();
  const writeTime = writeEnd - writeStart;
  const writeOpsPerSec = (TEST_OPERATIONS / writeTime) * 1000;
  
  // Test 2: Read performance (cache misses)
  console.log('\n📖 Testing READ performance (fresh reads)...');
  const readStart = Date.now();
  
  for (let i = 0; i < TEST_OPERATIONS; i++) {
    const key = `${TEST_KEYS_PREFIX}read_${i}`; // Keys that don't exist
    
    const opStart = process.hrtime.bigint();
    const result = await client.get(key);
    const opEnd = process.hrtime.bigint();
    
    results.read_operations.push({
      key,
      hit: result !== null,
      latency: Number(opEnd - opStart) / 1000000
    });
  }
  
  const readEnd = Date.now();
  const readTime = readEnd - readStart;
  const readOpsPerSec = (TEST_OPERATIONS / readTime) * 1000;
  
  // Test 3: Cached read performance (cache hits)
  console.log('\n💾 Testing CACHED READ performance (cache hits)...');
  const cachedReadStart = Date.now();
  
  for (let i = 0; i < TEST_OPERATIONS; i++) {
    const key = `${TEST_KEYS_PREFIX}write_${i % Math.min(TEST_OPERATIONS, 100)}`; // Reuse existing keys
    
    const opStart = process.hrtime.bigint();
    const result = await client.get(key);
    const opEnd = process.hrtime.bigint();
    
    results.cached_read_operations.push({
      key,
      hit: result !== null,
      latency: Number(opEnd - opStart) / 1000000
    });
  }
  
  const cachedReadEnd = Date.now();
  const cachedReadTime = cachedReadEnd - cachedReadStart;
  const cachedReadOpsPerSec = (TEST_OPERATIONS / cachedReadTime) * 1000;
  
  // Calculate metrics
  const writeLatencies = await measureLatency(results.write_operations);
  const readLatencies = await measureLatency(results.read_operations);
  const cachedReadLatencies = await measureLatency(results.cached_read_operations);
  
  const cacheHits = results.cached_read_operations.filter(op => op.hit).length;
  const cacheHitRate = cacheHits / results.cached_read_operations.length;
  
  // Performance summary
  console.log('\n📊 Performance Results:');
  console.log('========================');
  
  console.log('\n🔥 Operations per Second:');
  console.log(`  Write Operations: ${Math.round(writeOpsPerSec).toLocaleString()} ops/sec`);
  console.log(`  Read Operations:  ${Math.round(readOpsPerSec).toLocaleString()} ops/sec`);
  console.log(`  Cached Reads:     ${Math.round(cachedReadOpsPerSec).toLocaleString()} ops/sec`);
  
  console.log('\n⚡ Latency Metrics (ms):');
  console.log('  WRITE:');
  console.log(`    Average: ${writeLatencies.avg.toFixed(2)}ms`);
  console.log(`    P95:     ${writeLatencies.p95.toFixed(2)}ms`);
  console.log(`    P99:     ${writeLatencies.p99.toFixed(2)}ms`);
  
  console.log('  READ (uncached):');
  console.log(`    Average: ${readLatencies.avg.toFixed(2)}ms`);
  console.log(`    P95:     ${readLatencies.p95.toFixed(2)}ms`);
  console.log(`    P99:     ${readLatencies.p99.toFixed(2)}ms`);
  
  console.log('  READ (cached):');
  console.log(`    Average: ${cachedReadLatencies.avg.toFixed(2)}ms`);
  console.log(`    P95:     ${cachedReadLatencies.p95.toFixed(2)}ms`);
  console.log(`    P99:     ${cachedReadLatencies.p99.toFixed(2)}ms`);
  
  console.log('\n🎯 Cache Performance:');
  console.log(`  Cache Hit Rate: ${(cacheHitRate * 100).toFixed(1)}%`);
  console.log(`  Cache Hits: ${cacheHits}/${results.cached_read_operations.length}`);
  
  // Evaluate against targets
  console.log('\n🎯 Target Evaluation:');
  console.log('=====================');
  
  const maxOpsPerSec = Math.max(writeOpsPerSec, readOpsPerSec, cachedReadOpsPerSec);
  const worstP95 = Math.max(writeLatencies.p95, readLatencies.p95, cachedReadLatencies.p95);
  
  console.log(`✓ Operations/sec: ${Math.round(maxOpsPerSec).toLocaleString()} ${maxOpsPerSec >= PERFORMANCE_TARGETS.operations_per_second ? '✅ PASS' : '❌ FAIL'} (target: ${PERFORMANCE_TARGETS.operations_per_second.toLocaleString()})`);
  console.log(`✓ P95 Latency: ${worstP95.toFixed(2)}ms ${worstP95 <= PERFORMANCE_TARGETS.latency_p95_ms ? '✅ PASS' : '❌ FAIL'} (target: <${PERFORMANCE_TARGETS.latency_p95_ms}ms)`);
  console.log(`✓ Cache Hit Rate: ${(cacheHitRate * 100).toFixed(1)}% ${cacheHitRate >= PERFORMANCE_TARGETS.cache_hit_rate ? '✅ PASS' : '❌ FAIL'} (target: >${(PERFORMANCE_TARGETS.cache_hit_rate * 100)}%)`);
  
  const allPassed = maxOpsPerSec >= PERFORMANCE_TARGETS.operations_per_second && 
                   worstP95 <= PERFORMANCE_TARGETS.latency_p95_ms && 
                   cacheHitRate >= PERFORMANCE_TARGETS.cache_hit_rate;
  
  console.log(`\n🏆 Overall Result: ${allPassed ? '✅ ALL TARGETS MET' : '❌ SOME TARGETS FAILED'}`);
  
  return {
    passed: allPassed,
    metrics: {
      operations_per_second: maxOpsPerSec,
      p95_latency_ms: worstP95,
      cache_hit_rate: cacheHitRate
    }
  };
}

async function main() {
  let client;
  
  try {
    client = await createRedisClient();
    
    // Get Redis info
    const info = await client.info('server');
    const redisVersion = info.match(/redis_version:([^\r\n]+)/)[1];
    console.log(`📋 Redis version: ${redisVersion}`);
    
    // Run performance test
    const result = await runPerformanceTest(client);
    
    // Cleanup
    const testKeys = await client.keys(`${TEST_KEYS_PREFIX}*`);
    if (testKeys.length > 0) {
      await client.del(...testKeys);
      console.log(`\n🧹 Cleaned up ${testKeys.length} test keys`);
    }
    
    process.exit(result.passed ? 0 : 1);
    
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  } finally {
    if (client) {
      await client.quit();
    }
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Test interrupted');
  process.exit(1);
});

main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});