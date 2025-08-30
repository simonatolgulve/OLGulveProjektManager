/**
 * Redis Cache Performance Benchmarking Tool
 * Measures cache performance under various load conditions
 */

import { redisCluster, CacheKeys, CACHE_CONFIG } from '../lib/redis-cluster-enhanced';
import { performance } from 'perf_hooks';
import * as crypto from 'crypto';
import { EventEmitter } from 'events';

// Benchmark configuration
interface BenchmarkConfig {
  name: string;
  description: string;
  operations: number;
  concurrency: number;
  dataSize: 'small' | 'medium' | 'large' | 'xlarge';
  operationType: 'read' | 'write' | 'mixed' | 'complex';
  compression: boolean;
  useLocalCache: boolean;
  ttl: number;
}

// Benchmark results
interface BenchmarkResult {
  config: BenchmarkConfig;
  startTime: Date;
  endTime: Date;
  duration: number;
  operationsPerSecond: number;
  latency: {
    min: number;
    max: number;
    mean: number;
    median: number;
    p95: number;
    p99: number;
  };
  throughput: {
    bytesRead: number;
    bytesWritten: number;
    totalBytes: number;
    bytesPerSecond: number;
  };
  errors: number;
  successRate: number;
  cacheMetrics: {
    hitRate: number;
    missRate: number;
    evictions: number;
  };
}

// Test data generators
class TestDataGenerator {
  static generateSmallData(): any {
    return {
      id: crypto.randomUUID(),
      name: `Test-${Math.random().toString(36).substring(7)}`,
      value: Math.random() * 1000,
      timestamp: new Date(),
    };
  }

  static generateMediumData(): any {
    return {
      ...this.generateSmallData(),
      description: crypto.randomBytes(256).toString('base64'),
      metadata: Array(10).fill(null).map(() => ({
        key: crypto.randomBytes(16).toString('hex'),
        value: crypto.randomBytes(32).toString('hex'),
      })),
      tags: Array(5).fill(null).map(() => crypto.randomBytes(8).toString('hex')),
    };
  }

  static generateLargeData(): any {
    return {
      ...this.generateMediumData(),
      content: crypto.randomBytes(10240).toString('base64'), // 10KB
      nested: Array(50).fill(null).map(() => this.generateSmallData()),
      matrix: Array(100).fill(null).map(() => 
        Array(100).fill(null).map(() => Math.random())
      ),
    };
  }

  static generateXLargeData(): any {
    return {
      ...this.generateLargeData(),
      blob: crypto.randomBytes(102400).toString('base64'), // 100KB
      documents: Array(100).fill(null).map(() => this.generateMediumData()),
    };
  }

  static generateData(size: 'small' | 'medium' | 'large' | 'xlarge'): any {
    switch (size) {
      case 'small':
        return this.generateSmallData();
      case 'medium':
        return this.generateMediumData();
      case 'large':
        return this.generateLargeData();
      case 'xlarge':
        return this.generateXLargeData();
    }
  }
}

/**
 * Cache Benchmark Runner
 */
export class CacheBenchmark extends EventEmitter {
  private results: BenchmarkResult[] = [];
  private isRunning: boolean = false;

  /**
   * Run a single benchmark
   */
  async runBenchmark(config: BenchmarkConfig): Promise<BenchmarkResult> {
    if (this.isRunning) {
      throw new Error('Benchmark already running');
    }

    this.isRunning = true;
    console.log(`\n🏁 Starting benchmark: ${config.name}`);
    console.log(`   ${config.description}`);

    const result: BenchmarkResult = {
      config,
      startTime: new Date(),
      endTime: new Date(),
      duration: 0,
      operationsPerSecond: 0,
      latency: {
        min: Infinity,
        max: 0,
        mean: 0,
        median: 0,
        p95: 0,
        p99: 0,
      },
      throughput: {
        bytesRead: 0,
        bytesWritten: 0,
        totalBytes: 0,
        bytesPerSecond: 0,
      },
      errors: 0,
      successRate: 0,
      cacheMetrics: {
        hitRate: 0,
        missRate: 0,
        evictions: 0,
      },
    };

    try {
      // Initialize Redis connection
      await redisCluster.initialize();

      // Clear metrics
      redisCluster.resetMetrics();

      // Prepare test data
      const testData = this.prepareTestData(config);

      // Run benchmark based on operation type
      switch (config.operationType) {
        case 'read':
          await this.benchmarkReadOperations(config, testData, result);
          break;
        case 'write':
          await this.benchmarkWriteOperations(config, testData, result);
          break;
        case 'mixed':
          await this.benchmarkMixedOperations(config, testData, result);
          break;
        case 'complex':
          await this.benchmarkComplexOperations(config, testData, result);
          break;
      }

      // Calculate final metrics
      result.endTime = new Date();
      result.duration = result.endTime.getTime() - result.startTime.getTime();
      result.operationsPerSecond = (config.operations / result.duration) * 1000;
      result.successRate = ((config.operations - result.errors) / config.operations) * 100;

      // Get cache metrics
      const metrics = redisCluster.getMetrics();
      result.cacheMetrics.hitRate = metrics.hitRate;
      result.cacheMetrics.missRate = 100 - metrics.hitRate;
      result.cacheMetrics.evictions = metrics.evictions;

      // Calculate throughput
      result.throughput.totalBytes = result.throughput.bytesRead + result.throughput.bytesWritten;
      result.throughput.bytesPerSecond = (result.throughput.totalBytes / result.duration) * 1000;

      // Store result
      this.results.push(result);

      // Print summary
      this.printBenchmarkSummary(result);

      return result;

    } catch (error) {
      console.error(`❌ Benchmark failed: ${error.message}`);
      throw error;
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Prepare test data
   */
  private prepareTestData(config: BenchmarkConfig): Map<string, any> {
    const data = new Map<string, any>();
    
    // Generate unique keys and data
    for (let i = 0; i < config.operations; i++) {
      const key = `benchmark:${config.name}:${i}`;
      const value = TestDataGenerator.generateData(config.dataSize);
      data.set(key, value);
    }

    return data;
  }

  /**
   * Benchmark read operations
   */
  private async benchmarkReadOperations(
    config: BenchmarkConfig,
    testData: Map<string, any>,
    result: BenchmarkResult
  ): Promise<void> {
    const latencies: number[] = [];
    const keys = Array.from(testData.keys());

    // First, populate cache
    console.log('   Populating cache...');
    for (const [key, value] of testData.entries()) {
      await redisCluster.set(key, value, {
        ttl: config.ttl,
        compress: config.compression,
      });
    }

    // Perform read operations
    console.log(`   Performing ${config.operations} read operations...`);
    const batchSize = Math.ceil(config.operations / config.concurrency);

    for (let batch = 0; batch < config.concurrency; batch++) {
      const batchPromises: Promise<void>[] = [];

      for (let i = 0; i < batchSize && (batch * batchSize + i) < config.operations; i++) {
        const index = batch * batchSize + i;
        const key = keys[index % keys.length];

        batchPromises.push(
          this.measureOperation(async () => {
            const start = performance.now();
            const value = await redisCluster.get(key, {
              useLocalCache: config.useLocalCache,
            });
            const latency = performance.now() - start;

            if (value) {
              result.throughput.bytesRead += JSON.stringify(value).length;
            } else {
              result.errors++;
            }

            latencies.push(latency);
          })
        );
      }

      await Promise.all(batchPromises);
      this.emit('progress', {
        current: Math.min((batch + 1) * batchSize, config.operations),
        total: config.operations,
      });
    }

    // Calculate latency statistics
    this.calculateLatencyStats(latencies, result);
  }

  /**
   * Benchmark write operations
   */
  private async benchmarkWriteOperations(
    config: BenchmarkConfig,
    testData: Map<string, any>,
    result: BenchmarkResult
  ): Promise<void> {
    const latencies: number[] = [];
    const entries = Array.from(testData.entries());

    console.log(`   Performing ${config.operations} write operations...`);
    const batchSize = Math.ceil(config.operations / config.concurrency);

    for (let batch = 0; batch < config.concurrency; batch++) {
      const batchPromises: Promise<void>[] = [];

      for (let i = 0; i < batchSize && (batch * batchSize + i) < config.operations; i++) {
        const index = batch * batchSize + i;
        const [key, value] = entries[index % entries.length];

        batchPromises.push(
          this.measureOperation(async () => {
            const start = performance.now();
            const success = await redisCluster.set(key, value, {
              ttl: config.ttl,
              compress: config.compression,
            });
            const latency = performance.now() - start;

            if (success) {
              result.throughput.bytesWritten += JSON.stringify(value).length;
            } else {
              result.errors++;
            }

            latencies.push(latency);
          })
        );
      }

      await Promise.all(batchPromises);
      this.emit('progress', {
        current: Math.min((batch + 1) * batchSize, config.operations),
        total: config.operations,
      });
    }

    // Calculate latency statistics
    this.calculateLatencyStats(latencies, result);
  }

  /**
   * Benchmark mixed operations
   */
  private async benchmarkMixedOperations(
    config: BenchmarkConfig,
    testData: Map<string, any>,
    result: BenchmarkResult
  ): Promise<void> {
    const latencies: number[] = [];
    const entries = Array.from(testData.entries());

    // Pre-populate some data
    console.log('   Pre-populating cache...');
    const halfSize = Math.floor(entries.length / 2);
    for (let i = 0; i < halfSize; i++) {
      const [key, value] = entries[i];
      await redisCluster.set(key, value, {
        ttl: config.ttl,
        compress: config.compression,
      });
    }

    console.log(`   Performing ${config.operations} mixed operations...`);
    const batchSize = Math.ceil(config.operations / config.concurrency);

    for (let batch = 0; batch < config.concurrency; batch++) {
      const batchPromises: Promise<void>[] = [];

      for (let i = 0; i < batchSize && (batch * batchSize + i) < config.operations; i++) {
        const index = batch * batchSize + i;
        const [key, value] = entries[index % entries.length];
        const isRead = Math.random() > 0.5;

        batchPromises.push(
          this.measureOperation(async () => {
            const start = performance.now();

            if (isRead) {
              const data = await redisCluster.get(key, {
                useLocalCache: config.useLocalCache,
              });
              if (data) {
                result.throughput.bytesRead += JSON.stringify(data).length;
              }
            } else {
              const success = await redisCluster.set(key, value, {
                ttl: config.ttl,
                compress: config.compression,
              });
              if (success) {
                result.throughput.bytesWritten += JSON.stringify(value).length;
              } else {
                result.errors++;
              }
            }

            const latency = performance.now() - start;
            latencies.push(latency);
          })
        );
      }

      await Promise.all(batchPromises);
      this.emit('progress', {
        current: Math.min((batch + 1) * batchSize, config.operations),
        total: config.operations,
      });
    }

    // Calculate latency statistics
    this.calculateLatencyStats(latencies, result);
  }

  /**
   * Benchmark complex operations
   */
  private async benchmarkComplexOperations(
    config: BenchmarkConfig,
    testData: Map<string, any>,
    result: BenchmarkResult
  ): Promise<void> {
    const latencies: number[] = [];
    const entries = Array.from(testData.entries());

    console.log(`   Performing ${config.operations} complex operations...`);
    const batchSize = Math.ceil(config.operations / config.concurrency);

    for (let batch = 0; batch < config.concurrency; batch++) {
      const batchPromises: Promise<void>[] = [];

      for (let i = 0; i < batchSize && (batch * batchSize + i) < config.operations; i++) {
        const index = batch * batchSize + i;

        batchPromises.push(
          this.measureOperation(async () => {
            const start = performance.now();

            // Complex operation: batch get, process, batch set
            const batchKeys = entries.slice(index % entries.length, (index % entries.length) + 5)
              .map(([key]) => key);

            // Batch get
            const values = await redisCluster.mget(batchKeys);
            result.throughput.bytesRead += values
              .filter(v => v !== null)
              .reduce((sum, v) => sum + JSON.stringify(v).length, 0);

            // Process data
            const processedData = values.map((v, i) => ({
              original: v,
              processed: true,
              timestamp: new Date(),
              index: i,
            }));

            // Batch set
            const setPromises = processedData.map((data, i) => 
              redisCluster.set(`processed:${batchKeys[i]}`, data, {
                ttl: config.ttl,
                compress: config.compression,
              })
            );

            const results = await Promise.all(setPromises);
            const successCount = results.filter(r => r).length;
            result.throughput.bytesWritten += successCount * JSON.stringify(processedData[0]).length;

            if (successCount < results.length) {
              result.errors += results.length - successCount;
            }

            const latency = performance.now() - start;
            latencies.push(latency);
          })
        );
      }

      await Promise.all(batchPromises);
      this.emit('progress', {
        current: Math.min((batch + 1) * batchSize, config.operations),
        total: config.operations,
      });
    }

    // Calculate latency statistics
    this.calculateLatencyStats(latencies, result);
  }

  /**
   * Measure a single operation
   */
  private async measureOperation(operation: () => Promise<void>): Promise<void> {
    try {
      await operation();
    } catch (error) {
      // Count as error but continue
      console.error('Operation error:', error.message);
    }
  }

  /**
   * Calculate latency statistics
   */
  private calculateLatencyStats(latencies: number[], result: BenchmarkResult): void {
    if (latencies.length === 0) return;

    latencies.sort((a, b) => a - b);

    result.latency.min = latencies[0];
    result.latency.max = latencies[latencies.length - 1];
    result.latency.mean = latencies.reduce((sum, l) => sum + l, 0) / latencies.length;
    result.latency.median = latencies[Math.floor(latencies.length / 2)];
    result.latency.p95 = latencies[Math.floor(latencies.length * 0.95)];
    result.latency.p99 = latencies[Math.floor(latencies.length * 0.99)];
  }

  /**
   * Print benchmark summary
   */
  private printBenchmarkSummary(result: BenchmarkResult): void {
    console.log('\n📊 Benchmark Results:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`Name: ${result.config.name}`);
    console.log(`Duration: ${result.duration}ms`);
    console.log(`Operations: ${result.config.operations}`);
    console.log(`Concurrency: ${result.config.concurrency}`);
    console.log(`Data Size: ${result.config.dataSize}`);
    console.log(`Compression: ${result.config.compression ? 'Enabled' : 'Disabled'}`);
    console.log('───────────────────────────────────────────────────────');
    console.log(`Operations/sec: ${result.operationsPerSecond.toFixed(2)}`);
    console.log(`Success Rate: ${result.successRate.toFixed(2)}%`);
    console.log(`Errors: ${result.errors}`);
    console.log('───────────────────────────────────────────────────────');
    console.log('Latency (ms):');
    console.log(`  Min: ${result.latency.min.toFixed(2)}`);
    console.log(`  Max: ${result.latency.max.toFixed(2)}`);
    console.log(`  Mean: ${result.latency.mean.toFixed(2)}`);
    console.log(`  Median: ${result.latency.median.toFixed(2)}`);
    console.log(`  P95: ${result.latency.p95.toFixed(2)}`);
    console.log(`  P99: ${result.latency.p99.toFixed(2)}`);
    console.log('───────────────────────────────────────────────────────');
    console.log('Throughput:');
    console.log(`  Read: ${this.formatBytes(result.throughput.bytesRead)}`);
    console.log(`  Written: ${this.formatBytes(result.throughput.bytesWritten)}`);
    console.log(`  Total: ${this.formatBytes(result.throughput.totalBytes)}`);
    console.log(`  Speed: ${this.formatBytes(result.throughput.bytesPerSecond)}/s`);
    console.log('───────────────────────────────────────────────────────');
    console.log('Cache Metrics:');
    console.log(`  Hit Rate: ${result.cacheMetrics.hitRate.toFixed(2)}%`);
    console.log(`  Miss Rate: ${result.cacheMetrics.missRate.toFixed(2)}%`);
    console.log(`  Evictions: ${result.cacheMetrics.evictions}`);
    console.log('═══════════════════════════════════════════════════════\n');
  }

  /**
   * Format bytes for display
   */
  private formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /**
   * Run multiple benchmarks
   */
  async runBenchmarkSuite(configs: BenchmarkConfig[]): Promise<BenchmarkResult[]> {
    console.log(`\n🏁 Starting benchmark suite with ${configs.length} tests\n`);
    
    const results: BenchmarkResult[] = [];

    for (const config of configs) {
      try {
        const result = await this.runBenchmark(config);
        results.push(result);
        
        // Wait between benchmarks
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error(`Failed to run benchmark ${config.name}:`, error);
      }
    }

    // Print comparison
    this.printComparison(results);

    return results;
  }

  /**
   * Print comparison of benchmark results
   */
  private printComparison(results: BenchmarkResult[]): void {
    if (results.length < 2) return;

    console.log('\n📈 Benchmark Comparison:');
    console.log('═══════════════════════════════════════════════════════');
    console.log('Name                     | Ops/sec  | Latency(P95) | Hit Rate');
    console.log('─────────────────────────────────────────────────────────');

    for (const result of results) {
      const name = result.config.name.padEnd(23);
      const opsPerSec = result.operationsPerSecond.toFixed(0).padStart(8);
      const p95 = `${result.latency.p95.toFixed(2)}ms`.padStart(12);
      const hitRate = `${result.cacheMetrics.hitRate.toFixed(1)}%`.padStart(8);
      
      console.log(`${name} | ${opsPerSec} | ${p95} | ${hitRate}`);
    }

    console.log('═══════════════════════════════════════════════════════\n');
  }

  /**
   * Get all results
   */
  getResults(): BenchmarkResult[] {
    return [...this.results];
  }

  /**
   * Clear results
   */
  clearResults(): void {
    this.results = [];
  }

  /**
   * Export results to JSON
   */
  exportResults(filename: string): void {
    const fs = require('fs');
    const data = JSON.stringify(this.results, null, 2);
    fs.writeFileSync(filename, data);
    console.log(`✅ Results exported to ${filename}`);
  }
}

// Predefined benchmark suites
export const BENCHMARK_SUITES = {
  basic: [
    {
      name: 'small-reads',
      description: 'Small data read performance',
      operations: 10000,
      concurrency: 10,
      dataSize: 'small' as const,
      operationType: 'read' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
    {
      name: 'small-writes',
      description: 'Small data write performance',
      operations: 10000,
      concurrency: 10,
      dataSize: 'small' as const,
      operationType: 'write' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
    {
      name: 'small-mixed',
      description: 'Small data mixed operations',
      operations: 10000,
      concurrency: 10,
      dataSize: 'small' as const,
      operationType: 'mixed' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
  ],
  
  compression: [
    {
      name: 'large-uncompressed',
      description: 'Large data without compression',
      operations: 1000,
      concurrency: 5,
      dataSize: 'large' as const,
      operationType: 'mixed' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
    {
      name: 'large-compressed',
      description: 'Large data with compression',
      operations: 1000,
      concurrency: 5,
      dataSize: 'large' as const,
      operationType: 'mixed' as const,
      compression: true,
      useLocalCache: false,
      ttl: 300,
    },
  ],
  
  concurrency: [
    {
      name: 'low-concurrency',
      description: 'Low concurrency test',
      operations: 5000,
      concurrency: 1,
      dataSize: 'medium' as const,
      operationType: 'mixed' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
    {
      name: 'medium-concurrency',
      description: 'Medium concurrency test',
      operations: 5000,
      concurrency: 10,
      dataSize: 'medium' as const,
      operationType: 'mixed' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
    {
      name: 'high-concurrency',
      description: 'High concurrency test',
      operations: 5000,
      concurrency: 50,
      dataSize: 'medium' as const,
      operationType: 'mixed' as const,
      compression: false,
      useLocalCache: false,
      ttl: 300,
    },
  ],
  
  stress: [
    {
      name: 'stress-test',
      description: 'High load stress test',
      operations: 50000,
      concurrency: 100,
      dataSize: 'medium' as const,
      operationType: 'mixed' as const,
      compression: true,
      useLocalCache: true,
      ttl: 60,
    },
  ],
};

// Export benchmark runner
export const benchmark = new CacheBenchmark();