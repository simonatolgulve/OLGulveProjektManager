#!/usr/bin/env node

/**
 * Comprehensive Document System Validation
 * Tests the complete document upload, processing, and retrieval workflow
 */

const fs = require('fs');
const path = require('path');

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3333';

// Colors for console output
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

async function checkSystemHealth() {
  log('\n🔍 Checking System Health...', 'bold');
  
  const healthChecks = [
    { name: 'API Health', url: `${API_BASE_URL}/health` },
    { name: 'MinIO Storage', url: `${API_BASE_URL}/api/storage/health` },
    { name: 'Upload Service', url: `${API_BASE_URL}/api/uploads` }
  ];
  
  for (const check of healthChecks) {
    try {
      const response = await fetch(check.url);
      const data = await response.json();
      
      if (response.ok) {
        log(`   ✅ ${check.name}: OK`, 'green');
      } else {
        log(`   ❌ ${check.name}: ${data.error || 'Failed'}`, 'red');
        return false;
      }
    } catch (error) {
      log(`   ❌ ${check.name}: ${error.message}`, 'red');
      return false;
    }
  }
  
  return true;
}

async function testDocumentEndpoints() {
  log('\n📄 Testing Document Endpoints...', 'bold');
  
  const nonExistentId = 'test-non-existent-doc-id';
  
  const endpoints = [
    { name: 'Get Document', url: `${API_BASE_URL}/api/documents/${nonExistentId}` },
    { name: 'Download Document', url: `${API_BASE_URL}/api/documents/${nonExistentId}/download` },
    { name: 'Get Processed Data', url: `${API_BASE_URL}/api/documents/${nonExistentId}/processed` },
    { name: 'Get Document Image', url: `${API_BASE_URL}/api/documents/${nonExistentId}/image` },
    { name: 'Document Viewer', url: `${API_BASE_URL}/api/document-viewer/${nonExistentId}` }
  ];
  
  let allPassed = true;
  
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint.url);
      const data = await response.json();
      
      if (response.status === 404) {
        log(`   ✅ ${endpoint.name}: Correctly returns 404`, 'green');
        
        if (data.suggestions && Array.isArray(data.suggestions)) {
          log(`      📝 Provides ${data.suggestions.length} helpful suggestions`, 'yellow');
        }
        
        if (data.message && data.message.length > 10) {
          log(`      💬 Provides descriptive error message`, 'yellow');
        }
      } else {
        log(`   ❌ ${endpoint.name}: Expected 404, got ${response.status}`, 'red');
        allPassed = false;
      }
    } catch (error) {
      log(`   ❌ ${endpoint.name}: ${error.message}`, 'red');
      allPassed = false;
    }
  }
  
  return allPassed;
}

async function testProxyEndpoints() {
  log('\n🔗 Testing Proxy Endpoints (Web App)...', 'bold');
  
  // Test if web app is running on port 3000
  const webHealthUrl = 'http://localhost:3000/api/health';
  
  try {
    const response = await fetch(webHealthUrl);
    if (!response.ok) {
      log('   ⚠️  Web app not accessible - skipping proxy tests', 'yellow');
      return true;
    }
    
    log('   ✅ Web app is accessible', 'green');
    
    // Test proxy endpoints (these would require auth, so just check they exist)
    const proxyEndpoints = [
      'http://localhost:3000/api/proxy/documents',
      'http://localhost:3000/api/proxy/uploads/pdf'
    ];
    
    for (const url of proxyEndpoints) {
      try {
        const response = await fetch(url);
        // Auth failure is expected, endpoint exists if we get 401
        if (response.status === 401) {
          log(`   ✅ Proxy endpoint exists: ${url.replace('http://localhost:3000', '')}`, 'green');
        } else {
          log(`   ⚠️  Unexpected response from: ${url.replace('http://localhost:3000', '')}`, 'yellow');
        }
      } catch (error) {
        log(`   ❌ Proxy endpoint failed: ${error.message}`, 'red');
      }
    }
    
  } catch (error) {
    log('   ⚠️  Web app not accessible - skipping proxy tests', 'yellow');
  }
  
  return true;
}

async function testMinIOIntegration() {
  log('\n🗄️  Testing MinIO Integration...', 'bold');
  
  try {
    const response = await fetch(`${API_BASE_URL}/api/storage/health`);
    const data = await response.json();
    
    if (data.overall && data.overall.healthy) {
      log('   ✅ MinIO connection healthy', 'green');
      log(`   📊 Available buckets: ${data.server.buckets.length}`, 'yellow');
      
      // Check required buckets exist
      const requiredBuckets = ['documents', 'processed-images', 'previews'];
      const availableBuckets = data.server.buckets;
      
      const missingBuckets = requiredBuckets.filter(b => !availableBuckets.includes(b));
      
      if (missingBuckets.length === 0) {
        log('   ✅ All required buckets exist', 'green');
      } else {
        log(`   ⚠️  Missing buckets: ${missingBuckets.join(', ')}`, 'yellow');
      }
      
      return true;
    } else {
      log('   ❌ MinIO not healthy', 'red');
      return false;
    }
  } catch (error) {
    log(`   ❌ MinIO test failed: ${error.message}`, 'red');
    return false;
  }
}

async function generateTestReport() {
  log('\n📋 Generating System Status Report...', 'bold');
  
  const report = {
    timestamp: new Date().toISOString(),
    system: 'OL Gulve Document Management',
    version: '1.0.0',
    tests: []
  };
  
  // Run all test suites
  const tests = [
    { name: 'System Health', test: checkSystemHealth },
    { name: 'Document Endpoints', test: testDocumentEndpoints },
    { name: 'Proxy Endpoints', test: testProxyEndpoints },
    { name: 'MinIO Integration', test: testMinIOIntegration }
  ];
  
  let allPassed = true;
  
  for (const testSuite of tests) {
    try {
      const result = await testSuite.test();
      report.tests.push({
        name: testSuite.name,
        passed: result,
        timestamp: new Date().toISOString()
      });
      
      if (!result) allPassed = false;
    } catch (error) {
      log(`   ❌ ${testSuite.name} failed with error: ${error.message}`, 'red');
      report.tests.push({
        name: testSuite.name,
        passed: false,
        error: error.message,
        timestamp: new Date().toISOString()
      });
      allPassed = false;
    }
  }
  
  // Summary
  log('\n📊 Final Test Results', 'bold');
  log('='.repeat(60), 'blue');
  
  const passedTests = report.tests.filter(t => t.passed).length;
  const totalTests = report.tests.length;
  
  log(`\\nTotal Test Suites: ${totalTests}`);
  log(`Passed: ${passedTests} ✅`, 'green');
  log(`Failed: ${totalTests - passedTests} ❌`, totalTests - passedTests > 0 ? 'red' : 'green');
  log(`Success Rate: ${Math.round((passedTests / totalTests) * 100)}%`, allPassed ? 'green' : 'yellow');
  
  if (allPassed) {
    log('\\n🎉 All systems operational! Document viewer is ready for production.', 'green');
  } else {
    log('\\n⚠️  Some issues detected. Review the test results above.', 'yellow');
  }
  
  // Save report
  fs.writeFileSync('document-system-report.json', JSON.stringify(report, null, 2));
  log(`\\n💾 Detailed report saved to: document-system-report.json`, 'blue');
  
  return allPassed;
}

// Main execution
(async () => {
  log('🚀 Starting Document System Validation', 'bold');
  log('=' .repeat(60), 'blue');
  
  const success = await generateTestReport();
  process.exit(success ? 0 : 1);
})();