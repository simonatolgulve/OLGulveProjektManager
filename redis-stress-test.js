#!/usr/bin/env node

/**
 * Redis Cache Stress Test and Performance Validation
 * Comprehensive testing of Redis performance with realistic workloads
 */

const Redis = require('ioredis');
const { performance } = require('perf_hooks');

// Configuration
const CONFIG = {
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT) || 6380,
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || 'changeme',
  REDIS_DB: parseInt(process.env.REDIS_DB) || 0,
};

// Test configurations
const TEST_CONFIGS = {
  quick: {
    name: 'Quick Performance Test',
    operations: 1000,
    concurrency: 10,
    dataSize: 'medium',
  },
  comprehensive: {
    name: 'Comprehensive Performance Test',
    operations: 10000,
    concurrency: 50,
    dataSize: 'medium',
  },
  stress: {
    name: 'Stress Test',
    operations: 50000,
    concurrency: 100,
    dataSize: 'large',
  },
};

class RedisStressTester {
  constructor() {
    this.redis = null;
    this.results = [];
  }

  /**
   * Initialize Redis connection
   */
  async initialize() {
    try {
      this.redis = new Redis({
        host: CONFIG.REDIS_HOST,
        port: CONFIG.REDIS_PORT,
        password: CONFIG.REDIS_PASSWORD,
        db: CONFIG.REDIS_DB,
        retryStrategy: (times) => Math.min(times * 50, 2000),
        maxRetriesPerRequest: 3,
        enableOfflineQueue: true,
        lazyConnect: false,
      });

      // Test connection
      await this.redis.ping();
      
      // Get Redis info
      const info = await this.redis.info();
      const version = this.parseRedisInfo(info);
      
      console.log(`✅ Connected to Redis ${version.redis_version || 'Unknown'}`);
      console.log(`📊 Memory: ${version.used_memory_human || 'Unknown'}, Keys: ${await this.redis.dbsize()}`);
      
      return true;
    } catch (error) {
      console.error('❌ Redis connection failed:', error.message);
      return false;
    }
  }

  /**
   * Parse Redis INFO response
   */
  parseRedisInfo(info) {
    const metrics = {};
    const lines = info.split('\r\n');

    for (const line of lines) {
      if (line.includes(':')) {
        const [key, value] = line.split(':');
        const numValue = parseFloat(value);
        metrics[key] = isNaN(numValue) ? value : numValue;
      }
    }

    return metrics;
  }

  /**
   * Generate test data
   */
  generateTestData(size, count) {
    const data = [];
    
    for (let i = 0; i < count; i++) {
      let item;
      switch (size) {
        case 'small':
          item = {
            id: i,
            type: 'small',
            name: `Test Item ${i}`,
            data: 'x'.repeat(100),
            timestamp: Date.now(),
          };
          break;
        case 'large':
          item = {
            id: i,
            type: 'large',
            name: `Large Test Item ${i}`,
            description: 'x'.repeat(500),
            content: 'x'.repeat(5000),
            metadata: Array.from({ length: 50 }, (_, j) => ({
              key: `meta_${j}`,
              value: 'x'.repeat(100),
            })),
            timestamp: Date.now(),
          };
          break;
        case 'medium':
        default:
          item = {
            id: i,
            type: 'medium',
            name: `Medium Test Item ${i}`,
            description: 'x'.repeat(200),
            content: 'x'.repeat(1000),
            tags: Array.from({ length: 10 }, (_, j) => `tag_${j}`),
            timestamp: Date.now(),
          };
          break;
      }
      data.push(item);
    }
    
    return data;
  }

  /**
   * Run write performance test
   */
  async runWriteTest(config) {
    console.log(`\n🔧 Running Write Test: ${config.name}`);
    console.log(`   Operations: ${config.operations}, Concurrency: ${config.concurrency}, Data: ${config.dataSize}`);
    
    const testData = this.generateTestData(config.dataSize, config.operations);
    const latencies = [];
    const startTime = performance.now();
    
    const batchSize = Math.ceil(config.operations / config.concurrency);
    const promises = [];
    
    for (let batch = 0; batch < config.concurrency; batch++) {
      const start = batch * batchSize;
      const end = Math.min(start + batchSize, config.operations);
      
      promises.push(this.runWriteBatch(testData.slice(start, end), start, latencies));
    }
    
    const batchResults = await Promise.all(promises);
    const endTime = performance.now();
    
    const totalTime = endTime - startTime;
    const successfulOps = batchResults.reduce((sum, result) => sum + result.successful, 0);
    const failedOps = batchResults.reduce((sum, result) => sum + result.failed, 0);
    
    // Calculate statistics
    latencies.sort((a, b) => a - b);
    const avgLatency = latencies.reduce((sum, l) => sum + l, 0) / latencies.length;
    
    const result = {
      test: 'write',
      config,
      totalTime,
      successfulOps,
      failedOps,
      opsPerSecond: (successfulOps / totalTime) * 1000,
      latency: {
        avg: avgLatency,
        min: latencies[0] || 0,
        max: latencies[latencies.length - 1] || 0,
        p50: latencies[Math.floor(latencies.length * 0.5)] || 0,
        p95: latencies[Math.floor(latencies.length * 0.95)] || 0,
        p99: latencies[Math.floor(latencies.length * 0.99)] || 0,
      }
    };
    
    this.printTestResult(result);
    return result;
  }

  /**
   * Run a batch of write operations
   */
  async runWriteBatch(data, startIndex, latencies) {
    let successful = 0;
    let failed = 0;
    
    for (let i = 0; i < data.length; i++) {
      const key = `stress:write:${startIndex + i}`;
      const value = JSON.stringify(data[i]);
      
      const start = performance.now();
      try {
        await this.redis.setex(key, 300, value);
        const latency = performance.now() - start;
        latencies.push(latency);
        successful++;
      } catch (error) {
        failed++;
      }
    }
    
    return { successful, failed };
  }

  /**
   * Run read performance test
   */
  async runReadTest(config) {
    console.log(`\n📖 Running Read Test: ${config.name}`);
    console.log(`   Operations: ${config.operations}, Concurrency: ${config.concurrency}, Data: ${config.dataSize}`);
    
    // First, populate the cache
    console.log('   Populating cache...');
    const testData = this.generateTestData(config.dataSize, config.operations);
    for (let i = 0; i < testData.length; i++) {
      const key = `stress:read:${i}`;
      const value = JSON.stringify(testData[i]);
      await this.redis.setex(key, 300, value);
    }
    
    const latencies = [];
    const startTime = performance.now();
    
    const batchSize = Math.ceil(config.operations / config.concurrency);
    const promises = [];
    
    for (let batch = 0; batch < config.concurrency; batch++) {
      const start = batch * batchSize;
      const end = Math.min(start + batchSize, config.operations);
      
      promises.push(this.runReadBatch(start, end, latencies));
    }
    
    const batchResults = await Promise.all(promises);
    const endTime = performance.now();
    
    const totalTime = endTime - startTime;
    const hits = batchResults.reduce((sum, result) => sum + result.hits, 0);
    const misses = batchResults.reduce((sum, result) => sum + result.misses, 0);
    
    // Calculate statistics
    latencies.sort((a, b) => a - b);
    const avgLatency = latencies.reduce((sum, l) => sum + l, 0) / latencies.length;
    
    const result = {
      test: 'read',
      config,
      totalTime,
      hits,
      misses,
      hitRate: hits + misses > 0 ? (hits / (hits + misses)) * 100 : 0,
      opsPerSecond: ((hits + misses) / totalTime) * 1000,
      latency: {
        avg: avgLatency,
        min: latencies[0] || 0,
        max: latencies[latencies.length - 1] || 0,
        p50: latencies[Math.floor(latencies.length * 0.5)] || 0,
        p95: latencies[Math.floor(latencies.length * 0.95)] || 0,
        p99: latencies[Math.floor(latencies.length * 0.99)] || 0,
      }
    };
    
    this.printTestResult(result);
    return result;
  }

  /**
   * Run a batch of read operations
   */
  async runReadBatch(start, end, latencies) {
    let hits = 0;
    let misses = 0;
    
    for (let i = start; i < end; i++) {
      const key = `stress:read:${i}`;
      
      const startTime = performance.now();
      try {
        const result = await this.redis.get(key);
        const latency = performance.now() - startTime;
        latencies.push(latency);
        
        if (result) {
          hits++;
        } else {
          misses++;
        }
      } catch (error) {
        misses++;
      }
    }
    
    return { hits, misses };
  }

  /**
   * Run mixed workload test
   */
  async runMixedTest(config) {
    console.log(`\n🔄 Running Mixed Test: ${config.name}`);
    console.log(`   Operations: ${config.operations}, Concurrency: ${config.concurrency}, Data: ${config.dataSize}`);
    
    // Populate 50% of keys first
    console.log('   Pre-populating cache...');
    const testData = this.generateTestData(config.dataSize, config.operations);
    const halfSize = Math.floor(config.operations / 2);
    for (let i = 0; i < halfSize; i++) {
      const key = `stress:mixed:${i}`;
      const value = JSON.stringify(testData[i]);
      await this.redis.setex(key, 300, value);
    }
    
    const latencies = [];
    const operations = { reads: 0, writes: 0, hits: 0, misses: 0 };
    const startTime = performance.now();
    
    const batchSize = Math.ceil(config.operations / config.concurrency);
    const promises = [];
    
    for (let batch = 0; batch < config.concurrency; batch++) {
      const start = batch * batchSize;
      const end = Math.min(start + batchSize, config.operations);
      
      promises.push(this.runMixedBatch(testData, start, end, latencies, operations));
    }
    
    await Promise.all(promises);
    const endTime = performance.now();
    
    const totalTime = endTime - startTime;
    const totalOps = operations.reads + operations.writes;
    
    // Calculate statistics
    latencies.sort((a, b) => a - b);
    const avgLatency = latencies.reduce((sum, l) => sum + l, 0) / latencies.length;
    
    const result = {
      test: 'mixed',
      config,
      totalTime,
      operations,
      hitRate: operations.reads > 0 ? (operations.hits / operations.reads) * 100 : 0,
      opsPerSecond: (totalOps / totalTime) * 1000,
      latency: {
        avg: avgLatency,
        min: latencies[0] || 0,
        max: latencies[latencies.length - 1] || 0,
        p50: latencies[Math.floor(latencies.length * 0.5)] || 0,
        p95: latencies[Math.floor(latencies.length * 0.95)] || 0,
        p99: latencies[Math.floor(latencies.length * 0.99)] || 0,
      }
    };
    
    this.printTestResult(result);
    return result;
  }

  /**
   * Run a batch of mixed operations
   */
  async runMixedBatch(testData, start, end, latencies, operations) {
    for (let i = start; i < end; i++) {
      const key = `stress:mixed:${i}`;
      const isRead = Math.random() > 0.3; // 70% reads, 30% writes
      
      const opStart = performance.now();
      try {
        if (isRead) {
          const result = await this.redis.get(key);
          operations.reads++;
          
          if (result) {
            operations.hits++;
          } else {
            operations.misses++;
          }
        } else {
          const value = JSON.stringify(testData[i]);
          await this.redis.setex(key, 300, value);
          operations.writes++;
        }
        
        const latency = performance.now() - opStart;
        latencies.push(latency);
      } catch (error) {
        if (isRead) {
          operations.misses++;
        }
      }
    }
  }

  /**
   * Print test result
   */
  printTestResult(result) {
    console.log(`\n   📊 ${result.test.toUpperCase()} Results:`);
    console.log(`   ├─ Duration: ${result.totalTime.toFixed(2)}ms`);
    console.log(`   ├─ Ops/sec: ${result.opsPerSecond.toFixed(2)}`);
    
    if (result.test === 'write') {
      console.log(`   ├─ Successful: ${result.successfulOps}, Failed: ${result.failedOps}`);
    } else if (result.test === 'read') {
      console.log(`   ├─ Hits: ${result.hits}, Misses: ${result.misses}`);
      console.log(`   ├─ Hit Rate: ${result.hitRate.toFixed(1)}%`);
    } else if (result.test === 'mixed') {
      console.log(`   ├─ Reads: ${result.operations.reads}, Writes: ${result.operations.writes}`);
      console.log(`   ├─ Hit Rate: ${result.hitRate.toFixed(1)}%`);
    }
    
    console.log(`   ├─ Avg Latency: ${result.latency.avg.toFixed(2)}ms`);
    console.log(`   ├─ P95 Latency: ${result.latency.p95.toFixed(2)}ms`);
    console.log(`   └─ P99 Latency: ${result.latency.p99.toFixed(2)}ms`);
  }

  /**
   * Test cache invalidation patterns
   */
  async testCacheInvalidation() {
    console.log(`\n🔄 Testing Cache Invalidation...`);
    
    // Create test keys with patterns
    const patterns = ['user:', 'project:', 'doc:', 'session:'];
    const testKeys = [];
    
    for (const pattern of patterns) {
      for (let i = 0; i < 10; i++) {
        const key = `${pattern}${i}`;
        testKeys.push(key);
        await this.redis.setex(key, 300, JSON.stringify({ id: i, pattern }));
      }
    }
    
    console.log(`   Created ${testKeys.length} test keys`);
    
    // Test pattern deletion
    const results = {};
    
    for (const pattern of patterns) {
      const beforeCount = await this.redis.keys(`${pattern}*`).then(keys => keys.length);
      
      const deleteStart = performance.now();
      const keys = await this.redis.keys(`${pattern}*`);
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
      const deleteTime = performance.now() - deleteStart;
      
      const afterCount = await this.redis.keys(`${pattern}*`).then(keys => keys.length);
      
      results[pattern] = {
        beforeCount,
        afterCount,
        deleteTime,
        success: afterCount === 0,
      };
      
      console.log(`   ${pattern}* ${beforeCount} → ${afterCount} keys (${deleteTime.toFixed(2)}ms)`);
    }
    
    const overallSuccess = Object.values(results).every(r => r.success);
    console.log(`   ✨ Invalidation ${overallSuccess ? 'SUCCESS' : 'FAILED'}`);
    
    return results;
  }

  /**
   * Monitor Redis memory and performance
   */
  async monitorRedisMetrics() {
    console.log(`\n📈 Redis Metrics Monitor...`);
    
    try {
      const info = await this.redis.info();
      const metrics = this.parseRedisInfo(info);
      const keyCount = await this.redis.dbsize();
      
      const memoryMB = (metrics.used_memory || 0) / 1024 / 1024;
      const peakMemoryMB = (metrics.used_memory_peak || 0) / 1024 / 1024;
      const fragmentation = metrics.mem_fragmentation_ratio || 1;
      const evictions = metrics.evicted_keys || 0;
      const connections = metrics.connected_clients || 0;
      
      console.log(`   ├─ Version: ${metrics.redis_version || 'Unknown'}`);
      console.log(`   ├─ Memory: ${memoryMB.toFixed(1)}MB (Peak: ${peakMemoryMB.toFixed(1)}MB)`);
      console.log(`   ├─ Fragmentation: ${fragmentation.toFixed(2)}`);
      console.log(`   ├─ Keys: ${keyCount}`);
      console.log(`   ├─ Evictions: ${evictions}`);
      console.log(`   ├─ Connections: ${connections}`);
      console.log(`   └─ Ops/sec: ${metrics.instantaneous_ops_per_sec || 0}`);
      
      return {
        version: metrics.redis_version,
        memory: { used: memoryMB, peak: peakMemoryMB, fragmentation },
        keys: keyCount,
        evictions,
        connections,
        opsPerSec: metrics.instantaneous_ops_per_sec || 0,
      };
    } catch (error) {
      console.error('   ❌ Failed to get metrics:', error.message);
      return null;
    }
  }

  /**
   * Generate performance report
   */
  generateReport() {
    if (this.results.length === 0) {
      console.log('\n❌ No test results to report');
      return;
    }

    console.log('\n📋 REDIS CACHE PERFORMANCE REPORT');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`Generated: ${new Date().toISOString()}`);
    console.log(`Redis: ${CONFIG.REDIS_HOST}:${CONFIG.REDIS_PORT}`);
    
    console.log('\nSUMMARY');
    console.log('───────────────────────────────────────────────────────');
    
    for (const result of this.results) {
      console.log(`\n${result.config.name} (${result.test.toUpperCase()})`);
      console.log(`  Operations/sec: ${result.opsPerSecond.toFixed(2)}`);
      console.log(`  P95 Latency: ${result.latency.p95.toFixed(2)}ms`);
      
      if (result.hitRate !== undefined) {
        console.log(`  Hit Rate: ${result.hitRate.toFixed(1)}%`);
      }
      
      if (result.successfulOps !== undefined) {
        const successRate = ((result.successfulOps / (result.successfulOps + result.failedOps)) * 100).toFixed(1);
        console.log(`  Success Rate: ${successRate}%`);
      }
    }
    
    console.log('\nPERFORMANCE ANALYSIS');
    console.log('───────────────────────────────────────────────────────');
    
    const writeResults = this.results.filter(r => r.test === 'write');
    const readResults = this.results.filter(r => r.test === 'read');
    const mixedResults = this.results.filter(r => r.test === 'mixed');
    
    if (writeResults.length > 0) {
      const avgWriteOps = writeResults.reduce((sum, r) => sum + r.opsPerSecond, 0) / writeResults.length;
      const avgWriteLatency = writeResults.reduce((sum, r) => sum + r.latency.p95, 0) / writeResults.length;
      console.log(`Write Performance: ${avgWriteOps.toFixed(0)} ops/sec, P95: ${avgWriteLatency.toFixed(2)}ms`);
    }
    
    if (readResults.length > 0) {
      const avgReadOps = readResults.reduce((sum, r) => sum + r.opsPerSecond, 0) / readResults.length;
      const avgReadLatency = readResults.reduce((sum, r) => sum + r.latency.p95, 0) / readResults.length;
      const avgHitRate = readResults.reduce((sum, r) => sum + r.hitRate, 0) / readResults.length;
      console.log(`Read Performance: ${avgReadOps.toFixed(0)} ops/sec, P95: ${avgReadLatency.toFixed(2)}ms, Hit Rate: ${avgHitRate.toFixed(1)}%`);
    }
    
    if (mixedResults.length > 0) {
      const avgMixedOps = mixedResults.reduce((sum, r) => sum + r.opsPerSecond, 0) / mixedResults.length;
      const avgMixedLatency = mixedResults.reduce((sum, r) => sum + r.latency.p95, 0) / mixedResults.length;
      const avgMixedHitRate = mixedResults.reduce((sum, r) => sum + r.hitRate, 0) / mixedResults.length;
      console.log(`Mixed Performance: ${avgMixedOps.toFixed(0)} ops/sec, P95: ${avgMixedLatency.toFixed(2)}ms, Hit Rate: ${avgMixedHitRate.toFixed(1)}%`);
    }
    
    console.log('\nRECOMMENDATIONS');
    console.log('───────────────────────────────────────────────────────');
    
    // Analyze results and provide recommendations
    const recommendations = [];
    
    if (readResults.some(r => r.latency.p95 > 5)) {
      recommendations.push('• High read latency detected - consider Redis optimization');
    }
    
    if (writeResults.some(r => r.latency.p95 > 10)) {
      recommendations.push('• High write latency detected - check Redis memory/disk I/O');
    }
    
    if (mixedResults.some(r => r.hitRate < 70)) {
      recommendations.push('• Low cache hit rate - review TTL settings and cache warming');
    }
    
    if (readResults.some(r => r.opsPerSecond < 10000)) {
      recommendations.push('• Low throughput - consider Redis configuration tuning');
    }
    
    if (recommendations.length === 0) {
      recommendations.push('✅ Redis performance is within acceptable ranges');
    }
    
    recommendations.forEach(rec => console.log(rec));
    
    console.log('═══════════════════════════════════════════════════════\n');
  }

  /**
   * Run all performance tests
   */
  async runAllTests(testType = 'quick') {
    const config = TEST_CONFIGS[testType] || TEST_CONFIGS.quick;
    
    console.log(`\n🚀 Starting Redis Performance Tests: ${config.name}`);
    console.log(`⚙️  Configuration: ${config.operations} ops, ${config.concurrency} concurrent, ${config.dataSize} data`);
    
    try {
      // Monitor initial state
      await this.monitorRedisMetrics();
      
      // Run write test
      const writeResult = await this.runWriteTest(config);
      this.results.push(writeResult);
      
      // Run read test
      const readResult = await this.runReadTest(config);
      this.results.push(readResult);
      
      // Run mixed workload test
      const mixedResult = await this.runMixedTest(config);
      this.results.push(mixedResult);
      
      // Test invalidation
      await this.testCacheInvalidation();
      
      // Monitor final state
      await this.monitorRedisMetrics();
      
      // Generate report
      this.generateReport();
      
      return {
        passed: true,
        results: this.results,
      };
      
    } catch (error) {
      console.error('\n❌ Test suite failed:', error);
      return {
        passed: false,
        error: error.message,
        results: this.results,
      };
    }
  }

  /**
   * Cleanup resources
   */
  async cleanup() {
    if (this.redis) {
      // Clean up test data
      const patterns = ['stress:*', 'user:*', 'project:*', 'doc:*', 'session:*'];
      for (const pattern of patterns) {
        try {
          const keys = await this.redis.keys(pattern);
          if (keys.length > 0) {
            await this.redis.del(...keys);
          }
        } catch (error) {
          // Ignore cleanup errors
        }
      }
      
      await this.redis.quit();
    }
  }
}

// Main execution
async function main() {
  const testType = process.argv[2] || 'quick';
  const tester = new RedisStressTester();
  
  try {
    const connected = await tester.initialize();
    if (!connected) {
      process.exit(1);
    }
    
    const result = await tester.runAllTests(testType);
    
    await tester.cleanup();
    
    process.exit(result.passed ? 0 : 1);
    
  } catch (error) {
    console.error('Test execution failed:', error);
    await tester.cleanup();
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = RedisStressTester;