#!/usr/bin/env node

/**
 * Redis Cache Performance Validation Script
 * Comprehensive testing of cache performance, hit rates, and invalidation
 */

const { performance } = require('perf_hooks');
const axios = require('axios');
const Redis = require('ioredis');

// Configuration
const CONFIG = {
  API_BASE: process.env.API_BASE_URL || 'http://localhost:4000',
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT) || 6380,
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || 'changeme',
  REDIS_DB: parseInt(process.env.REDIS_DB) || 0,
};

class CachePerformanceValidator {
  constructor() {
    this.redis = null;
    this.apiClient = axios.create({
      baseURL: CONFIG.API_BASE,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      }
    });

    this.results = {
      testStartTime: new Date(),
      redis: {
        connected: false,
        version: '',
        memory: {},
        keyCount: 0,
      },
      performance: {
        cacheHitTests: [],
        cacheMissTests: [],
        invalidationTests: [],
        endpointTests: [],
      },
      summary: {
        totalTests: 0,
        passedTests: 0,
        failedTests: 0,
        averageHitTime: 0,
        averageMissTime: 0,
        cacheHitRate: 0,
        overallScore: 0,
      }
    };
  }

  /**
   * Initialize Redis connection
   */
  async initializeRedis() {
    try {
      this.redis = new Redis({
        host: CONFIG.REDIS_HOST,
        port: CONFIG.REDIS_PORT,
        password: CONFIG.REDIS_PASSWORD,
        db: CONFIG.REDIS_DB,
        retryStrategy: (times) => Math.min(times * 50, 2000),
        maxRetriesPerRequest: 3,
      });

      // Test connection
      await this.redis.ping();
      console.log('✅ Redis connection established');
      
      // Get Redis info
      const info = await this.redis.info();
      const lines = info.split('\r\n');
      
      for (const line of lines) {
        if (line.includes('redis_version:')) {
          this.results.redis.version = line.split(':')[1];
        }
        if (line.includes('used_memory_human:')) {
          this.results.redis.memory.used = line.split(':')[1];
        }
        if (line.includes('used_memory_peak_human:')) {
          this.results.redis.memory.peak = line.split(':')[1];
        }
      }

      this.results.redis.keyCount = await this.redis.dbsize();
      this.results.redis.connected = true;
      
      return true;
    } catch (error) {
      console.error('❌ Redis connection failed:', error.message);
      this.results.redis.connected = false;
      return false;
    }
  }

  /**
   * Test direct Redis cache operations
   */
  async testDirectCacheOperations() {
    console.log('\n🔧 Testing Direct Redis Cache Operations...');
    
    const testData = {
      small: { id: 1, name: 'small test', data: 'x'.repeat(100) },
      medium: { id: 2, name: 'medium test', data: 'x'.repeat(1000) },
      large: { id: 3, name: 'large test', data: 'x'.repeat(10000) },
    };

    const tests = [];

    for (const [size, data] of Object.entries(testData)) {
      const key = `test:direct:${size}`;
      
      // Test SET operation
      const setStart = performance.now();
      await this.redis.setex(key, 300, JSON.stringify(data));
      const setTime = performance.now() - setStart;
      
      // Test GET operation (cache hit)
      const getStart = performance.now();
      const retrieved = await this.redis.get(key);
      const getTime = performance.now() - getStart;
      
      const parsed = JSON.parse(retrieved);
      const isValid = parsed.id === data.id;
      
      tests.push({
        size,
        setTime,
        getTime,
        isValid,
        dataSize: JSON.stringify(data).length,
      });
      
      console.log(`  ${size.toUpperCase()}: SET ${setTime.toFixed(2)}ms, GET ${getTime.toFixed(2)}ms, Valid: ${isValid}`);
    }

    // Test cache miss
    const missStart = performance.now();
    const missResult = await this.redis.get('test:nonexistent:key');
    const missTime = performance.now() - missStart;
    
    tests.push({
      size: 'miss',
      setTime: 0,
      getTime: missTime,
      isValid: missResult === null,
      dataSize: 0,
    });
    
    console.log(`  MISS: GET ${missTime.toFixed(2)}ms, Valid: ${missResult === null}`);

    this.results.performance.cacheHitTests = tests;
    return tests;
  }

  /**
   * Test API endpoint cache performance
   */
  async testAPIEndpointCache() {
    console.log('\n🌐 Testing API Endpoint Cache Performance...');
    
    const endpoints = [
      { name: 'Dashboard Stats', path: '/api/dashboard/stats' },
      { name: 'Active Projects', path: '/api/projects?status=IN_PROGRESS&limit=20' },
      { name: 'Financial Overview', path: '/api/financial-overview/dashboard' },
      { name: 'User Permissions', path: '/api/users/me' },
      { name: 'Estimation Templates', path: '/api/estimation-templates' },
    ];

    const endpointResults = [];

    for (const endpoint of endpoints) {
      console.log(`\n  Testing ${endpoint.name}...`);
      
      try {
        // Clear potential cache for this endpoint
        const cachePattern = `api:*${endpoint.path.split('?')[0].replace(/\//g, ':')}*`;
        const keys = await this.redis.keys(cachePattern);
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }

        // First request (cache miss)
        const miss1Start = performance.now();
        const response1 = await this.apiClient.get(endpoint.path);
        const miss1Time = performance.now() - miss1Start;
        const isCacheMiss1 = response1.headers['x-cache'] === 'MISS';

        // Second request (should be cache hit)
        const hit1Start = performance.now();
        const response2 = await this.apiClient.get(endpoint.path);
        const hit1Time = performance.now() - hit1Start;
        const isCacheHit1 = response2.headers['x-cache'] === 'HIT';

        // Third request (should be cache hit)
        const hit2Start = performance.now();
        const response3 = await this.apiClient.get(endpoint.path);
        const hit2Time = performance.now() - hit2Start;
        const isCacheHit2 = response3.headers['x-cache'] === 'HIT';

        const avgHitTime = (hit1Time + hit2Time) / 2;
        const improvement = miss1Time > 0 ? ((miss1Time - avgHitTime) / miss1Time * 100) : 0;

        const result = {
          name: endpoint.name,
          path: endpoint.path,
          missTime: miss1Time,
          avgHitTime: avgHitTime,
          improvement: improvement,
          cacheWorking: isCacheMiss1 && isCacheHit1 && isCacheHit2,
          statusCode: response1.status,
          dataSize: JSON.stringify(response1.data).length,
        };

        endpointResults.push(result);

        console.log(`    Miss: ${miss1Time.toFixed(2)}ms, Hit Avg: ${avgHitTime.toFixed(2)}ms`);
        console.log(`    Improvement: ${improvement.toFixed(1)}%, Cache Working: ${result.cacheWorking}`);

      } catch (error) {
        console.error(`    ❌ Error testing ${endpoint.name}:`, error.message);
        
        endpointResults.push({
          name: endpoint.name,
          path: endpoint.path,
          missTime: 0,
          avgHitTime: 0,
          improvement: 0,
          cacheWorking: false,
          error: error.message,
          statusCode: 0,
          dataSize: 0,
        });
      }
    }

    this.results.performance.endpointTests = endpointResults;
    return endpointResults;
  }

  /**
   * Test cache invalidation
   */
  async testCacheInvalidation() {
    console.log('\n🔄 Testing Cache Invalidation...');
    
    const tests = [];

    try {
      // Test pattern invalidation
      await this.redis.set('test:invalidation:item1', JSON.stringify({ id: 1 }), 'EX', 300);
      await this.redis.set('test:invalidation:item2', JSON.stringify({ id: 2 }), 'EX', 300);
      await this.redis.set('test:other:item3', JSON.stringify({ id: 3 }), 'EX', 300);

      // Verify keys exist
      const before = await this.redis.mget('test:invalidation:item1', 'test:invalidation:item2', 'test:other:item3');
      const beforeCount = before.filter(v => v !== null).length;

      // Invalidate by pattern
      const keys = await this.redis.keys('test:invalidation:*');
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }

      // Verify invalidation
      const after = await this.redis.mget('test:invalidation:item1', 'test:invalidation:item2', 'test:other:item3');
      const afterCount = after.filter(v => v !== null).length;

      tests.push({
        name: 'Pattern Invalidation',
        beforeCount,
        afterCount,
        expectedAfter: 1,
        success: afterCount === 1,
      });

      console.log(`  Pattern Invalidation: ${beforeCount} → ${afterCount} keys (Expected: 1)`);

    } catch (error) {
      console.error('  ❌ Invalidation test failed:', error.message);
      tests.push({
        name: 'Pattern Invalidation',
        success: false,
        error: error.message,
      });
    }

    this.results.performance.invalidationTests = tests;
    return tests;
  }

  /**
   * Test cache under load
   */
  async testCacheUnderLoad() {
    console.log('\n⚡ Testing Cache Under Load...');
    
    const operations = 1000;
    const concurrency = 10;
    const testData = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      name: `Load Test Item ${i}`,
      data: 'x'.repeat(500),
    }));

    // Pre-populate cache
    const pipeline1 = this.redis.pipeline();
    testData.forEach((item, i) => {
      pipeline1.setex(`load:test:${i}`, 300, JSON.stringify(item));
    });
    await pipeline1.exec();

    // Perform load test
    const startTime = performance.now();
    const promises = [];

    for (let i = 0; i < concurrency; i++) {
      promises.push(this.performLoadTestBatch(operations / concurrency));
    }

    const batchResults = await Promise.all(promises);
    const endTime = performance.now();
    
    const totalOperations = batchResults.reduce((sum, batch) => sum + batch.operations, 0);
    const totalHits = batchResults.reduce((sum, batch) => sum + batch.hits, 0);
    const totalMisses = batchResults.reduce((sum, batch) => sum + batch.misses, 0);
    const totalErrors = batchResults.reduce((sum, batch) => sum + batch.errors, 0);
    
    const duration = endTime - startTime;
    const opsPerSecond = (totalOperations / duration) * 1000;
    const hitRate = totalOperations > 0 ? (totalHits / totalOperations) * 100 : 0;

    const loadTestResult = {
      operations: totalOperations,
      concurrency,
      duration,
      opsPerSecond,
      hits: totalHits,
      misses: totalMisses,
      errors: totalErrors,
      hitRate,
    };

    console.log(`  Operations: ${totalOperations}, Duration: ${duration.toFixed(2)}ms`);
    console.log(`  Ops/sec: ${opsPerSecond.toFixed(2)}, Hit Rate: ${hitRate.toFixed(2)}%`);
    console.log(`  Hits: ${totalHits}, Misses: ${totalMisses}, Errors: ${totalErrors}`);

    return loadTestResult;
  }

  /**
   * Perform a batch of load test operations
   */
  async performLoadTestBatch(operations) {
    let hits = 0;
    let misses = 0;
    let errors = 0;

    for (let i = 0; i < operations; i++) {
      try {
        const key = `load:test:${Math.floor(Math.random() * 100)}`;
        const result = await this.redis.get(key);
        
        if (result) {
          hits++;
        } else {
          misses++;
        }
      } catch (error) {
        errors++;
      }
    }

    return { operations, hits, misses, errors };
  }

  /**
   * Calculate performance score
   */
  calculatePerformanceScore() {
    console.log('\n📊 Calculating Performance Score...');
    
    let score = 100;
    let penalties = [];

    // Redis connection penalty
    if (!this.results.redis.connected) {
      score -= 50;
      penalties.push('Redis not connected (-50)');
    }

    // Cache hit rate penalty
    const endpointTests = this.results.performance.endpointTests;
    const workingEndpoints = endpointTests.filter(t => t.cacheWorking).length;
    const totalEndpoints = endpointTests.length;
    
    if (totalEndpoints > 0) {
      const cacheSuccessRate = (workingEndpoints / totalEndpoints) * 100;
      if (cacheSuccessRate < 80) {
        const penalty = Math.floor((80 - cacheSuccessRate) / 2);
        score -= penalty;
        penalties.push(`Low cache success rate: ${cacheSuccessRate.toFixed(1)}% (-${penalty})`);
      }
    }

    // Performance improvement penalty
    const avgImprovement = endpointTests
      .filter(t => t.improvement > 0)
      .reduce((sum, t, _, arr) => sum + t.improvement / arr.length, 0);
    
    if (avgImprovement < 50) {
      const penalty = Math.floor((50 - avgImprovement) / 5);
      score -= penalty;
      penalties.push(`Low performance improvement: ${avgImprovement.toFixed(1)}% (-${penalty})`);
    }

    // Invalidation test penalty
    const invalidationTests = this.results.performance.invalidationTests;
    const workingInvalidation = invalidationTests.filter(t => t.success).length;
    if (workingInvalidation === 0) {
      score -= 20;
      penalties.push('Cache invalidation not working (-20)');
    }

    // Calculate summary metrics
    const hitTimes = endpointTests.filter(t => t.avgHitTime > 0).map(t => t.avgHitTime);
    const missTimes = endpointTests.filter(t => t.missTime > 0).map(t => t.missTime);
    
    this.results.summary.totalTests = endpointTests.length + invalidationTests.length;
    this.results.summary.passedTests = workingEndpoints + workingInvalidation;
    this.results.summary.failedTests = this.results.summary.totalTests - this.results.summary.passedTests;
    this.results.summary.averageHitTime = hitTimes.length > 0 
      ? hitTimes.reduce((sum, t) => sum + t, 0) / hitTimes.length 
      : 0;
    this.results.summary.averageMissTime = missTimes.length > 0 
      ? missTimes.reduce((sum, t) => sum + t, 0) / missTimes.length 
      : 0;
    this.results.summary.cacheHitRate = totalEndpoints > 0 ? (workingEndpoints / totalEndpoints) * 100 : 0;
    this.results.summary.overallScore = Math.max(0, score);

    console.log(`  Overall Score: ${score}/100`);
    if (penalties.length > 0) {
      console.log('  Penalties:');
      penalties.forEach(penalty => console.log(`    • ${penalty}`));
    }

    return score;
  }

  /**
   * Generate comprehensive report
   */
  generateReport() {
    console.log('\n📋 Performance Validation Report');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`Test Date: ${this.results.testStartTime.toISOString()}`);
    console.log(`Redis Version: ${this.results.redis.version || 'Unknown'}`);
    console.log(`Redis Memory: ${this.results.redis.memory.used || 'Unknown'}`);
    console.log(`Total Keys: ${this.results.redis.keyCount}`);
    console.log('');

    // Summary
    console.log('SUMMARY');
    console.log('───────────────────────────────────────────────────────');
    console.log(`Overall Score: ${this.results.summary.overallScore}/100`);
    console.log(`Tests Passed: ${this.results.summary.passedTests}/${this.results.summary.totalTests}`);
    console.log(`Cache Hit Rate: ${this.results.summary.cacheHitRate.toFixed(1)}%`);
    console.log(`Avg Hit Time: ${this.results.summary.averageHitTime.toFixed(2)}ms`);
    console.log(`Avg Miss Time: ${this.results.summary.averageMissTime.toFixed(2)}ms`);
    
    if (this.results.summary.averageMissTime > 0 && this.results.summary.averageHitTime > 0) {
      const improvement = ((this.results.summary.averageMissTime - this.results.summary.averageHitTime) / this.results.summary.averageMissTime) * 100;
      console.log(`Performance Improvement: ${improvement.toFixed(1)}%`);
    }
    console.log('');

    // Endpoint Results
    console.log('ENDPOINT CACHE PERFORMANCE');
    console.log('───────────────────────────────────────────────────────');
    this.results.performance.endpointTests.forEach(test => {
      const status = test.cacheWorking ? '✅' : '❌';
      console.log(`${status} ${test.name}`);
      console.log(`   Miss: ${test.missTime.toFixed(2)}ms → Hit: ${test.avgHitTime.toFixed(2)}ms (${test.improvement.toFixed(1)}% improvement)`);
      if (test.error) {
        console.log(`   Error: ${test.error}`);
      }
    });
    console.log('');

    // Recommendations
    console.log('RECOMMENDATIONS');
    console.log('───────────────────────────────────────────────────────');
    
    const recommendations = [];
    
    if (this.results.summary.overallScore < 70) {
      recommendations.push('🔴 Critical: Cache performance is below acceptable levels');
    } else if (this.results.summary.overallScore < 85) {
      recommendations.push('🟡 Warning: Cache performance needs improvement');
    } else {
      recommendations.push('🟢 Good: Cache performance is acceptable');
    }

    if (this.results.summary.cacheHitRate < 80) {
      recommendations.push('• Investigate cache invalidation patterns');
      recommendations.push('• Consider increasing TTL values');
      recommendations.push('• Implement cache warming strategies');
    }

    if (this.results.summary.averageHitTime > 10) {
      recommendations.push('• Consider Redis performance tuning');
      recommendations.push('• Check network latency to Redis');
    }

    const failedTests = this.results.performance.endpointTests.filter(t => !t.cacheWorking);
    if (failedTests.length > 0) {
      recommendations.push(`• Fix cache implementation for: ${failedTests.map(t => t.name).join(', ')}`);
    }

    if (this.results.performance.invalidationTests.some(t => !t.success)) {
      recommendations.push('• Fix cache invalidation mechanisms');
    }

    recommendations.forEach(rec => console.log(rec));
    console.log('═══════════════════════════════════════════════════════\n');

    // Return validation result
    return {
      passed: this.results.summary.overallScore >= 70,
      score: this.results.summary.overallScore,
      hitRate: this.results.summary.cacheHitRate,
      results: this.results,
    };
  }

  /**
   * Run all validation tests
   */
  async runValidation() {
    console.log('🚀 Starting Redis Cache Performance Validation\n');
    
    try {
      // Initialize Redis
      const redisConnected = await this.initializeRedis();
      if (!redisConnected) {
        console.log('❌ Cannot proceed without Redis connection');
        return this.generateReport();
      }

      // Run all tests
      await this.testDirectCacheOperations();
      await this.testAPIEndpointCache();
      await this.testCacheInvalidation();
      
      // Calculate final score
      this.calculatePerformanceScore();
      
      // Generate report
      return this.generateReport();
      
    } catch (error) {
      console.error('❌ Validation failed:', error);
      return {
        passed: false,
        score: 0,
        error: error.message,
        results: this.results,
      };
    } finally {
      // Cleanup
      if (this.redis) {
        await this.redis.quit();
      }
    }
  }
}

// Run validation if called directly
if (require.main === module) {
  const validator = new CachePerformanceValidator();
  validator.runValidation()
    .then(result => {
      process.exit(result.passed ? 0 : 1);
    })
    .catch(error => {
      console.error('Script failed:', error);
      process.exit(1);
    });
}

module.exports = CachePerformanceValidator;