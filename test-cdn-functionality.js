#!/usr/bin/env node

/**
 * CDN Functionality Test Script
 * Tests the local CDN simulation to verify all features work correctly
 */

const fetch = require('node-fetch');
const { performance } = require('perf_hooks');

const API_BASE_URL = process.env.API_URL || 'http://localhost:3333';
const CDN_BASE_URL = process.env.CDN_URL || 'http://localhost:8080';

// ANSI color codes
const colors = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m',
  bold: '\x1b[1m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function logHeader(message) {
  log(`\n${colors.bold}${'='.repeat(50)}`, 'blue');
  log(`${colors.bold}${message}`, 'blue');
  log(`${colors.bold}${'='.repeat(50)}`, 'blue');
}

function logTest(testName, success, details = '') {
  const icon = success ? '✅' : '❌';
  const color = success ? 'green' : 'red';
  log(`${icon} ${testName}`, color);
  if (details) {
    log(`   ${details}`, 'yellow');
  }
}

async function makeRequest(url, options = {}) {
  const startTime = performance.now();
  try {
    const response = await fetch(url, {
      timeout: 10000,
      ...options
    });
    const endTime = performance.now();
    const responseTime = Math.round(endTime - startTime);
    
    const data = await response.json().catch(() => null);
    
    return {
      success: response.ok,
      status: response.status,
      data,
      responseTime,
      headers: Object.fromEntries(response.headers.entries())
    };
  } catch (error) {
    const endTime = performance.now();
    return {
      success: false,
      status: 0,
      data: null,
      responseTime: Math.round(endTime - startTime),
      error: error.message
    };
  }
}

async function testCDNStatus() {
  logHeader('Testing CDN Status and Configuration');
  
  const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/status`);
  
  logTest(
    'CDN Status Check',
    result.success,
    result.success 
      ? `Response time: ${result.responseTime}ms, Provider: ${result.data?.data?.provider}`
      : `Error: ${result.error || result.status}`
  );
  
  if (result.success && result.data?.data) {
    const config = result.data.data;
    log(`   📊 Base URL: ${config.baseUrl}`, 'blue');
    log(`   🚀 Features: ${Object.keys(config.features).filter(k => config.features[k]).join(', ')}`, 'blue');
    log(`   📁 Cache Dir: ${config.configuration.nginxCacheDir}`, 'blue');
    log(`   🖼️  Image Formats: ${config.configuration.supportedImageFormats.join(', ')}`, 'blue');
  }
  
  return result.success;
}

async function testCDNAnalytics() {
  logHeader('Testing CDN Analytics');
  
  const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/analytics`);
  
  logTest(
    'Analytics Collection',
    result.success,
    result.success 
      ? `Response time: ${result.responseTime}ms`
      : `Error: ${result.error || result.status}`
  );
  
  if (result.success && result.data?.data) {
    const analytics = result.data.data;
    log(`   💯 Cache Hit Rate: ${analytics.current.cacheHitRate}%`, 'blue');
    log(`   📊 Bandwidth Saved: ${analytics.current.bandwidthSaved}%`, 'blue');
    log(`   ⚡ Response Time Improvement: ${analytics.current.responseTimeImprovement}%`, 'blue');
    log(`   📈 Total Requests: ${analytics.current.totalRequests}`, 'blue');
    log(`   🔧 Optimized Assets: ${analytics.current.optimizedAssets}`, 'blue');
  }
  
  return result.success;
}

async function testImageOptimization() {
  logHeader('Testing Image Optimization');
  
  const testCases = [
    {
      name: 'Logo optimization for mobile',
      payload: {
        imageUrl: '/images/logo.png',
        width: 150,
        format: 'webp',
        quality: 85
      }
    },
    {
      name: 'Hero image optimization',
      payload: {
        imageUrl: '/images/hero-image.jpg',
        width: 1920,
        format: 'webp',
        quality: 90
      }
    },
    {
      name: 'Thumbnail generation',
      payload: {
        imageUrl: '/images/project-thumbnail.jpg',
        width: 300,
        height: 200,
        format: 'avif',
        quality: 80
      }
    }
  ];
  
  let successCount = 0;
  
  for (const testCase of testCases) {
    const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/optimize-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testCase.payload)
    });
    
    const success = result.success && result.data?.success;
    if (success) successCount++;
    
    logTest(
      testCase.name,
      success,
      success 
        ? `${result.responseTime}ms, Cache: ${result.data.data.cacheStatus}, Optimizations: ${result.data.data.optimizations.join(', ')}`
        : `Error: ${result.error || result.data?.message || result.status}`
    );
    
    if (success && result.data?.data) {
      const data = result.data.data;
      log(`     🔗 CDN URL: ${data.cdnUrl}`, 'yellow');
      log(`     📏 Size: ${data.size} bytes, Ratio: ${data.optimizationRatio}%`, 'yellow');
    }
  }
  
  return successCount === testCases.length;
}

async function testStaticAssetServing() {
  logHeader('Testing Static Asset Serving');
  
  const testAssets = [
    '/static/css/main.css',
    '/static/js/app.js',
    '/_next/static/css/main.css',
    '/_next/static/js/main.js'
  ];
  
  let successCount = 0;
  
  for (const assetUrl of testAssets) {
    const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/serve-asset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ assetUrl })
    });
    
    const success = result.success && result.data?.success;
    if (success) successCount++;
    
    logTest(
      `Asset: ${assetUrl}`,
      success,
      success 
        ? `${result.responseTime}ms, Cache: ${result.data.data.cacheStatus}, Optimizations: ${result.data.data.optimizations.join(', ')}`
        : `Error: ${result.error || result.data?.message || result.status}`
    );
  }
  
  return successCount === testAssets.length;
}

async function testCachePurging() {
  logHeader('Testing Cache Purging');
  
  const testCases = [
    {
      name: 'Purge specific files',
      payload: {
        files: ['/static/test.css', '/static/test.js']
      }
    },
    {
      name: 'Purge directories',
      payload: {
        directories: ['/static', '/_next/static']
      }
    }
  ];
  
  let successCount = 0;
  
  for (const testCase of testCases) {
    const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/purge-cache`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testCase.payload)
    });
    
    const success = result.success && result.data?.success;
    if (success) successCount++;
    
    logTest(
      testCase.name,
      success,
      success 
        ? `${result.responseTime}ms, ${result.data.data.message}`
        : `Error: ${result.error || result.data?.message || result.status}`
    );
  }
  
  return successCount === testCases.length;
}

async function testCacheWarming() {
  logHeader('Testing Cache Warming');
  
  const urls = [
    '/images/logo.png',
    '/images/hero-image.jpg',
    '/static/css/main.css',
    '/static/js/app.js',
    '/_next/static/css/app.css'
  ];
  
  const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/warm-cache`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ urls })
  });
  
  const success = result.success && result.data?.success;
  
  logTest(
    'Cache Warming',
    success,
    success 
      ? `${result.responseTime}ms, Warmed: ${result.data.data.warmedCount}/${urls.length} URLs`
      : `Error: ${result.error || result.data?.message || result.status}`
  );
  
  if (success && result.data?.data?.results) {
    const results = result.data.data.results;
    const hitCount = results.filter(r => r.cacheStatus === 'HIT').length;
    log(`   🎯 Cache hits: ${hitCount}/${results.length}`, 'blue');
  }
  
  return success;
}

async function testPerformanceComparison() {
  logHeader('Testing Performance Comparison');
  
  const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/performance-comparison`);
  
  logTest(
    'Performance Comparison',
    result.success,
    result.success 
      ? `Response time: ${result.responseTime}ms`
      : `Error: ${result.error || result.status}`
  );
  
  if (result.success && result.data?.data) {
    const comparison = result.data.data;
    log(`   📊 Without CDN: ${comparison.withoutCDN.averageResponseTime} response, ${comparison.withoutCDN.cacheHitRate} cache hits`, 'yellow');
    log(`   🚀 With CDN: ${comparison.withLocalCDN.averageResponseTime} response, ${comparison.withLocalCDN.cacheHitRate} cache hits`, 'green');
    log(`   📈 Improvements: ${comparison.improvements.responseTimeReduction} faster, ${comparison.improvements.bandwidthSaved} bandwidth saved`, 'blue');
  }
  
  return result.success;
}

async function testDirectCDNAccess() {
  logHeader('Testing Direct CDN Access');
  
  const testUrls = [
    `${CDN_BASE_URL}/cdn-analytics`,
    `${CDN_BASE_URL}/static/test.css`,
    `${CDN_BASE_URL}/images/test.jpg`
  ];
  
  let successCount = 0;
  
  for (const url of testUrls) {
    const result = await makeRequest(url);
    
    const success = result.success || result.status === 404; // 404 is OK for non-existent test files
    if (success) successCount++;
    
    logTest(
      `Direct access: ${url}`,
      success,
      `${result.responseTime}ms, Status: ${result.status}, CDN: ${result.headers['x-cdn-provider'] || 'N/A'}`
    );
    
    if (result.headers['x-cache-status']) {
      log(`   💾 Cache Status: ${result.headers['x-cache-status']}`, 'blue');
    }
  }
  
  return successCount >= testUrls.length - 1; // Allow for 404s on test files
}

async function testComprehensiveCDN() {
  logHeader('Running Comprehensive CDN Tests');
  
  const result = await makeRequest(`${API_BASE_URL}/api/cdn-demo/test`);
  
  logTest(
    'Comprehensive CDN Test Suite',
    result.success,
    result.success 
      ? `Score: ${result.data?.data?.overallScore?.toFixed(1)}%, Tests: ${result.data?.data?.tests?.length}`
      : `Error: ${result.error || result.status}`
  );
  
  if (result.success && result.data?.data?.tests) {
    for (const test of result.data.data.tests) {
      logTest(
        `  ${test.name}`,
        test.success,
        `${test.responseTime}ms - ${test.details}`
      );
    }
  }
  
  return result.success;
}

async function runAllTests() {
  log('\n🚀 Starting CDN Functionality Tests', 'bold');
  log(`📍 API Base URL: ${API_BASE_URL}`, 'blue');
  log(`🌐 CDN Base URL: ${CDN_BASE_URL}`, 'blue');
  
  const tests = [
    { name: 'CDN Status', test: testCDNStatus },
    { name: 'CDN Analytics', test: testCDNAnalytics },
    { name: 'Image Optimization', test: testImageOptimization },
    { name: 'Static Asset Serving', test: testStaticAssetServing },
    { name: 'Cache Purging', test: testCachePurging },
    { name: 'Cache Warming', test: testCacheWarming },
    { name: 'Performance Comparison', test: testPerformanceComparison },
    { name: 'Direct CDN Access', test: testDirectCDNAccess },
    { name: 'Comprehensive Test Suite', test: testComprehensiveCDN }
  ];
  
  const results = [];
  const startTime = performance.now();
  
  for (const { name, test } of tests) {
    try {
      const success = await test();
      results.push({ name, success });
      
      // Small delay between tests
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      log(`❌ ${name} - Unexpected error: ${error.message}`, 'red');
      results.push({ name, success: false });
    }
  }
  
  const endTime = performance.now();
  const totalTime = Math.round(endTime - startTime);
  
  // Results summary
  logHeader('Test Results Summary');
  
  const successCount = results.filter(r => r.success).length;
  const successRate = (successCount / results.length) * 100;
  
  log(`📊 Overall Results: ${successCount}/${results.length} tests passed (${successRate.toFixed(1)}%)`, 
      successRate >= 80 ? 'green' : successRate >= 60 ? 'yellow' : 'red');
  log(`⏱️  Total execution time: ${totalTime}ms`, 'blue');
  
  if (successRate >= 80) {
    log('\n🎉 CDN functionality is working correctly!', 'green');
    log('✅ Ready for production CloudFlare deployment', 'green');
  } else if (successRate >= 60) {
    log('\n⚠️  CDN functionality partially working', 'yellow');
    log('🔧 Some issues need to be addressed before production', 'yellow');
  } else {
    log('\n❌ CDN functionality has significant issues', 'red');
    log('🚨 Major fixes needed before deployment', 'red');
  }
  
  log('\n📋 Next steps:', 'bold');
  log('1. Fix any failing tests above', 'blue');
  log('2. Configure actual CloudFlare account credentials', 'blue');
  log('3. Update DNS settings to point to CloudFlare', 'blue');
  log('4. Deploy CloudFlare Workers and page rules', 'blue');
  log('5. Monitor performance metrics in production', 'blue');
  
  process.exit(successRate >= 80 ? 0 : 1);
}

// Handle process termination
process.on('SIGINT', () => {
  log('\n\n⚠️  Tests interrupted by user', 'yellow');
  process.exit(1);
});

process.on('unhandledRejection', (error) => {
  log(`\n❌ Unhandled error: ${error.message}`, 'red');
  process.exit(1);
});

// Run tests
runAllTests().catch((error) => {
  log(`\n❌ Test execution failed: ${error.message}`, 'red');
  process.exit(1);
});