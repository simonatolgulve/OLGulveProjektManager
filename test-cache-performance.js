#!/usr/bin/env node

/**
 * Cache Performance Test Script
 * Tests the cache implementation and measures performance metrics
 */

const http = require('http');

// Test configuration
const API_URL = 'http://localhost:3333';
const AUTH_TOKEN = 'test-token';
const TEST_ROUNDS = 10;
const ENDPOINTS = [
  { path: '/api/dashboard/stats', name: 'Dashboard Stats' },
  { path: '/api/projects', name: 'Projects List' },
  { path: '/api/leads', name: 'Leads List' },
  { path: '/api/financial-overview/dashboard', name: 'Financial Overview' },
  { path: '/api/estimation-templates', name: 'Estimation Templates' },
];

// Make HTTP request and measure time
function makeRequest(endpoint) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    
    const options = {
      hostname: 'localhost',
      port: 3333,
      path: endpoint.path,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${AUTH_TOKEN}`,
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        const endTime = Date.now();
        const duration = endTime - startTime;
        const cacheHit = res.headers['x-cache'] === 'HIT';
        
        resolve({
          endpoint: endpoint.name,
          path: endpoint.path,
          status: res.statusCode,
          duration,
          cacheHit,
          cacheHeader: res.headers['x-cache'],
          cacheAge: res.headers['x-cache-age'],
        });
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.end();
  });
}

// Run performance tests
async function runTests() {
  console.log('🚀 Redis Cache Performance Test');
  console.log('================================\n');

  const results = [];
  let totalRequests = 0;
  let cacheHits = 0;
  let totalResponseTime = 0;
  let cachedResponseTime = 0;
  let uncachedResponseTime = 0;
  let cachedRequests = 0;
  let uncachedRequests = 0;

  // Test each endpoint multiple times
  for (const endpoint of ENDPOINTS) {
    console.log(`Testing ${endpoint.name}...`);
    
    for (let round = 0; round < TEST_ROUNDS; round++) {
      try {
        const result = await makeRequest(endpoint);
        results.push(result);
        
        totalRequests++;
        totalResponseTime += result.duration;
        
        if (result.cacheHit) {
          cacheHits++;
          cachedResponseTime += result.duration;
          cachedRequests++;
        } else {
          uncachedResponseTime += result.duration;
          uncachedRequests++;
        }
        
        // First call is always a miss, subsequent should be hits
        if (round === 0) {
          console.log(`  Round ${round + 1}: ${result.duration}ms (${result.cacheHeader || 'NO HEADER'})`);
        } else if (round === TEST_ROUNDS - 1) {
          console.log(`  Round ${round + 1}: ${result.duration}ms (${result.cacheHeader || 'NO HEADER'})`);
        }
        
        // Small delay between requests
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (err) {
        console.error(`  Error: ${err.message}`);
      }
    }
    console.log('');
  }

  // Calculate statistics
  const hitRate = (cacheHits / totalRequests) * 100;
  const avgResponseTime = totalResponseTime / totalRequests;
  const avgCachedTime = cachedRequests > 0 ? cachedResponseTime / cachedRequests : 0;
  const avgUncachedTime = uncachedRequests > 0 ? uncachedResponseTime / uncachedRequests : 0;
  const responseTimeReduction = avgUncachedTime > 0 ? 
    ((avgUncachedTime - avgCachedTime) / avgUncachedTime) * 100 : 0;

  // Print results
  console.log('📊 Performance Metrics');
  console.log('======================');
  console.log(`Total Requests: ${totalRequests}`);
  console.log(`Cache Hits: ${cacheHits}`);
  console.log(`Cache Misses: ${totalRequests - cacheHits}`);
  console.log(`Cache Hit Rate: ${hitRate.toFixed(2)}%`);
  console.log('');
  console.log('⏱️  Response Times');
  console.log('==================');
  console.log(`Average Response Time: ${avgResponseTime.toFixed(2)}ms`);
  console.log(`Average Cached Response: ${avgCachedTime.toFixed(2)}ms`);
  console.log(`Average Uncached Response: ${avgUncachedTime.toFixed(2)}ms`);
  console.log(`Response Time Reduction: ${responseTimeReduction.toFixed(2)}%`);
  console.log('');
  
  // Check against targets
  console.log('🎯 Target Achievement');
  console.log('=====================');
  const targets = [
    { 
      name: 'Cache Hit Rate > 50%', 
      achieved: hitRate > 50,
      actual: `${hitRate.toFixed(2)}%`,
    },
    { 
      name: 'Response Time Reduction > 40%', 
      achieved: responseTimeReduction > 40,
      actual: `${responseTimeReduction.toFixed(2)}%`,
    },
    { 
      name: 'Dashboard Load < 200ms', 
      achieved: results.find(r => r.endpoint === 'Dashboard Stats' && r.cacheHit)?.duration < 200,
      actual: `${results.find(r => r.endpoint === 'Dashboard Stats' && r.cacheHit)?.duration || 'N/A'}ms`,
    },
  ];

  targets.forEach(target => {
    const icon = target.achieved ? '✅' : '❌';
    console.log(`${icon} ${target.name}: ${target.actual}`);
  });

  // Summary
  console.log('\n📈 Summary');
  console.log('==========');
  if (targets.every(t => t.achieved)) {
    console.log('🎉 All performance targets achieved!');
  } else {
    console.log('⚠️  Some targets not yet achieved. Continue optimization.');
  }

  // Endpoint-specific stats
  console.log('\n📍 Endpoint Statistics');
  console.log('======================');
  for (const endpoint of ENDPOINTS) {
    const endpointResults = results.filter(r => r.endpoint === endpoint.name);
    const hits = endpointResults.filter(r => r.cacheHit).length;
    const avgTime = endpointResults.reduce((sum, r) => sum + r.duration, 0) / endpointResults.length;
    console.log(`${endpoint.name}:`);
    console.log(`  Hit Rate: ${((hits / endpointResults.length) * 100).toFixed(2)}%`);
    console.log(`  Avg Time: ${avgTime.toFixed(2)}ms`);
  }
}

// Run the tests
runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});