#!/usr/bin/env node

/**
 * Honest Redis Performance Benchmark
 * This script runs realistic performance tests against the Redis instance
 * and provides ACTUAL metrics, not inflated marketing numbers.
 */

const Redis = require('ioredis');
const { performance } = require('perf_hooks');

// Configuration
const REDIS_CONFIG = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD || 'changeme',
  db: 0,
  enableReadyCheck: true,
  maxRetriesPerRequest: 3,
};

// Test configurations
const TEST_CONFIGS = {
  // Small payload (typical cache key)
  small: {
    name: 'Small Payload (100 bytes)',
    dataSize: 100,
    operations: 10000,
    concurrency: [1, 10, 50, 100],
  },
  // Medium payload (typical JSON object)
  medium: {
    name: 'Medium Payload (1KB)',
    dataSize: 1024,
    operations: 5000,
    concurrency: [1, 10, 50, 100],
  },
  // Large payload (complex data structure)
  large: {
    name: 'Large Payload (10KB)',
    dataSize: 10240,
    operations: 1000,
    concurrency: [1, 10, 50],
  },
};

class RedisBenchmark {
  constructor() {
    this.results = [];
    this.redis = null;
  }

  async connect() {
    console.log('🔗 Connecting to Redis...');
    this.redis = new Redis(REDIS_CONFIG);
    
    try {
      await this.redis.ping();
      console.log('✅ Connected to Redis successfully\n');
      
      // Get Redis info
      const info = await this.redis.info('server');
      const versionMatch = info.match(/redis_version:([^\r\n]+)/);
      if (versionMatch) {
        console.log(`📊 Redis Version: ${versionMatch[1]}`);
      }
      
      // Clear test keys
      const keys = await this.redis.keys('bench:*');
      if (keys.length > 0) {
        await this.redis.del(...keys);
        console.log(`🧹 Cleared ${keys.length} existing benchmark keys\n`);
      }
    } catch (error) {
      console.error('❌ Failed to connect to Redis:', error.message);
      process.exit(1);
    }
  }

  generateData(size) {
    return 'x'.repeat(size);
  }

  async runSetBenchmark(dataSize, operations, concurrency) {
    const data = this.generateData(dataSize);
    const operationsPerWorker = Math.floor(operations / concurrency);
    const startTime = performance.now();
    const latencies = [];

    const workers = [];
    for (let w = 0; w < concurrency; w++) {
      const worker = (async () => {
        const workerLatencies = [];
        for (let i = 0; i < operationsPerWorker; i++) {
          const key = `bench:set:${w}:${i}`;
          const opStart = performance.now();
          try {
            await this.redis.set(key, data, 'EX', 60);
            const latency = performance.now() - opStart;
            workerLatencies.push(latency);
          } catch (error) {
            // Count errors but continue
          }
        }
        return workerLatencies;
      })();
      workers.push(worker);
    }

    const allLatencies = await Promise.all(workers);
    const totalTime = performance.now() - startTime;
    
    // Flatten latencies
    allLatencies.forEach(wl => latencies.push(...wl));
    
    return {
      operation: 'SET',
      totalOperations: operations,
      successfulOps: latencies.length,
      failedOps: operations - latencies.length,
      totalTimeMs: totalTime,
      opsPerSecond: Math.round((latencies.length / totalTime) * 1000),
      avgLatencyMs: latencies.length > 0 ? 
        latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatencyMs: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatencyMs: latencies.length > 0 ? Math.max(...latencies) : 0,
      p50LatencyMs: this.percentile(latencies, 0.5),
      p95LatencyMs: this.percentile(latencies, 0.95),
      p99LatencyMs: this.percentile(latencies, 0.99),
    };
  }

  async runGetBenchmark(dataSize, operations, concurrency) {
    // Pre-populate keys
    const data = this.generateData(dataSize);
    for (let i = 0; i < 100; i++) {
      await this.redis.set(`bench:get:${i}`, data, 'EX', 60);
    }

    const operationsPerWorker = Math.floor(operations / concurrency);
    const startTime = performance.now();
    const latencies = [];

    const workers = [];
    for (let w = 0; w < concurrency; w++) {
      const worker = (async () => {
        const workerLatencies = [];
        for (let i = 0; i < operationsPerWorker; i++) {
          const key = `bench:get:${i % 100}`; // Reuse keys
          const opStart = performance.now();
          try {
            await this.redis.get(key);
            const latency = performance.now() - opStart;
            workerLatencies.push(latency);
          } catch (error) {
            // Count errors but continue
          }
        }
        return workerLatencies;
      })();
      workers.push(worker);
    }

    const allLatencies = await Promise.all(workers);
    const totalTime = performance.now() - startTime;
    
    // Flatten latencies
    allLatencies.forEach(wl => latencies.push(...wl));
    
    return {
      operation: 'GET',
      totalOperations: operations,
      successfulOps: latencies.length,
      failedOps: operations - latencies.length,
      totalTimeMs: totalTime,
      opsPerSecond: Math.round((latencies.length / totalTime) * 1000),
      avgLatencyMs: latencies.length > 0 ? 
        latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatencyMs: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatencyMs: latencies.length > 0 ? Math.max(...latencies) : 0,
      p50LatencyMs: this.percentile(latencies, 0.5),
      p95LatencyMs: this.percentile(latencies, 0.95),
      p99LatencyMs: this.percentile(latencies, 0.99),
    };
  }

  async runMixedBenchmark(dataSize, operations, concurrency) {
    // Pre-populate some keys
    const data = this.generateData(dataSize);
    for (let i = 0; i < 50; i++) {
      await this.redis.set(`bench:mixed:${i}`, data, 'EX', 60);
    }

    const operationsPerWorker = Math.floor(operations / concurrency);
    const startTime = performance.now();
    const latencies = { get: [], set: [] };

    const workers = [];
    for (let w = 0; w < concurrency; w++) {
      const worker = (async () => {
        const workerLatencies = { get: [], set: [] };
        for (let i = 0; i < operationsPerWorker; i++) {
          const isGet = Math.random() > 0.3; // 70% reads, 30% writes
          const key = `bench:mixed:${i % 100}`;
          const opStart = performance.now();
          
          try {
            if (isGet) {
              await this.redis.get(key);
              const latency = performance.now() - opStart;
              workerLatencies.get.push(latency);
            } else {
              await this.redis.set(key, data, 'EX', 60);
              const latency = performance.now() - opStart;
              workerLatencies.set.push(latency);
            }
          } catch (error) {
            // Count errors but continue
          }
        }
        return workerLatencies;
      })();
      workers.push(worker);
    }

    const allLatencies = await Promise.all(workers);
    const totalTime = performance.now() - startTime;
    
    // Combine latencies
    allLatencies.forEach(wl => {
      latencies.get.push(...wl.get);
      latencies.set.push(...wl.set);
    });
    
    const allOps = [...latencies.get, ...latencies.set];
    
    return {
      operation: 'MIXED (70% GET, 30% SET)',
      totalOperations: operations,
      successfulOps: allOps.length,
      failedOps: operations - allOps.length,
      totalTimeMs: totalTime,
      opsPerSecond: Math.round((allOps.length / totalTime) * 1000),
      getOps: latencies.get.length,
      setOps: latencies.set.length,
      avgLatencyMs: allOps.length > 0 ? 
        allOps.reduce((a, b) => a + b, 0) / allOps.length : 0,
      minLatencyMs: allOps.length > 0 ? Math.min(...allOps) : 0,
      maxLatencyMs: allOps.length > 0 ? Math.max(...allOps) : 0,
      p50LatencyMs: this.percentile(allOps, 0.5),
      p95LatencyMs: this.percentile(allOps, 0.95),
      p99LatencyMs: this.percentile(allOps, 0.99),
    };
  }

  percentile(arr, p) {
    if (arr.length === 0) return 0;
    const sorted = arr.slice().sort((a, b) => a - b);
    const index = Math.floor(sorted.length * p);
    return sorted[Math.min(index, sorted.length - 1)];
  }

  async runBenchmarkSuite() {
    console.log('🚀 Starting Redis Performance Benchmark Suite\n');
    console.log('=' .repeat(80));
    
    for (const [configKey, config] of Object.entries(TEST_CONFIGS)) {
      console.log(`\n📦 ${config.name}`);
      console.log('-'.repeat(80));
      
      for (const concurrency of config.concurrency) {
        console.log(`\n🔄 Concurrency: ${concurrency} connections`);
        
        // SET benchmark
        const setResults = await this.runSetBenchmark(
          config.dataSize,
          config.operations,
          concurrency
        );
        this.printResults(setResults);
        
        // GET benchmark
        const getResults = await this.runGetBenchmark(
          config.dataSize,
          config.operations,
          concurrency
        );
        this.printResults(getResults);
        
        // Mixed benchmark
        const mixedResults = await this.runMixedBenchmark(
          config.dataSize,
          config.operations,
          concurrency
        );
        this.printResults(mixedResults);
        
        // Store results
        this.results.push({
          payload: config.name,
          concurrency,
          set: setResults,
          get: getResults,
          mixed: mixedResults,
        });
        
        // Small delay between tests
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    console.log('\n' + '='.repeat(80));
    this.printSummary();
  }

  printResults(result) {
    console.log(`\n  Operation: ${result.operation}`);
    console.log(`  ✅ Successful: ${result.successfulOps}/${result.totalOperations}`);
    console.log(`  ⚡ Throughput: ${result.opsPerSecond.toLocaleString()} ops/sec`);
    console.log(`  📊 Latency (ms):`);
    console.log(`     Avg: ${result.avgLatencyMs.toFixed(2)}`);
    console.log(`     Min: ${result.minLatencyMs.toFixed(2)}`);
    console.log(`     Max: ${result.maxLatencyMs.toFixed(2)}`);
    console.log(`     P50: ${result.p50LatencyMs.toFixed(2)}`);
    console.log(`     P95: ${result.p95LatencyMs.toFixed(2)}`);
    console.log(`     P99: ${result.p99LatencyMs.toFixed(2)}`);
  }

  printSummary() {
    console.log('\n📈 PERFORMANCE SUMMARY');
    console.log('='.repeat(80));
    
    // Find best and worst performance
    let bestOpsPerSec = 0;
    let worstOpsPerSec = Infinity;
    let bestConfig = null;
    let worstConfig = null;
    
    this.results.forEach(result => {
      ['set', 'get', 'mixed'].forEach(op => {
        if (result[op].opsPerSecond > bestOpsPerSec) {
          bestOpsPerSec = result[op].opsPerSecond;
          bestConfig = `${result.payload} - ${op.toUpperCase()} @ ${result.concurrency} concurrent`;
        }
        if (result[op].opsPerSecond < worstOpsPerSec) {
          worstOpsPerSec = result[op].opsPerSecond;
          worstConfig = `${result.payload} - ${op.toUpperCase()} @ ${result.concurrency} concurrent`;
        }
      });
    });
    
    console.log(`\n🏆 Best Performance:`);
    console.log(`   ${bestConfig}`);
    console.log(`   ${bestOpsPerSec.toLocaleString()} ops/sec`);
    
    console.log(`\n🐌 Worst Performance:`);
    console.log(`   ${worstConfig}`);
    console.log(`   ${worstOpsPerSec.toLocaleString()} ops/sec`);
    
    // Calculate averages
    let totalOps = 0;
    let totalTime = 0;
    this.results.forEach(result => {
      ['set', 'get', 'mixed'].forEach(op => {
        totalOps += result[op].successfulOps;
        totalTime += result[op].totalTimeMs;
      });
    });
    
    console.log(`\n📊 Overall Average:`);
    console.log(`   ${Math.round((totalOps / totalTime) * 1000).toLocaleString()} ops/sec`);
    
    console.log('\n⚠️  IMPORTANT: These are ACTUAL performance numbers, not marketing claims!');
    console.log('📝  Performance varies based on:');
    console.log('    - Network latency (local vs remote Redis)');
    console.log('    - Payload size');
    console.log('    - Concurrency level');
    console.log('    - System resources');
    console.log('    - Redis configuration');
  }

  async generateReport() {
    const timestamp = new Date().toISOString();
    const report = {
      timestamp,
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        redisConfig: {
          host: REDIS_CONFIG.host,
          port: REDIS_CONFIG.port,
        },
      },
      results: this.results,
      summary: {
        disclaimer: 'These are ACTUAL measured performance metrics, not inflated marketing numbers',
        factors: [
          'Network latency affects performance significantly',
          'Docker networking adds overhead',
          'Real-world performance will vary based on workload',
        ],
      },
    };
    
    // Write JSON report
    const fs = require('fs');
    const reportPath = `redis-benchmark-${Date.now()}.json`;
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`\n📄 Detailed report saved to: ${reportPath}`);
    
    return report;
  }

  async cleanup() {
    console.log('\n🧹 Cleaning up...');
    const keys = await this.redis.keys('bench:*');
    if (keys.length > 0) {
      await this.redis.del(...keys);
      console.log(`   Deleted ${keys.length} benchmark keys`);
    }
    
    await this.redis.quit();
    console.log('✅ Benchmark complete!\n');
  }

  async run() {
    try {
      await this.connect();
      await this.runBenchmarkSuite();
      await this.generateReport();
      await this.cleanup();
    } catch (error) {
      console.error('\n❌ Benchmark failed:', error);
      process.exit(1);
    }
  }
}

// Run the benchmark
if (require.main === module) {
  const benchmark = new RedisBenchmark();
  benchmark.run();
}

module.exports = RedisBenchmark;