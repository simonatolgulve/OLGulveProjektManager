#!/usr/bin/env node

/**
 * Test script to validate document viewer endpoints handle non-existent documents properly
 */

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3333';

// Test cases for document endpoints
const testCases = [
  {
    name: 'Non-existent document - API direct',
    url: `${API_BASE_URL}/api/documents/non-existent-doc-id`,
    method: 'GET',
    expectedStatus: 404,
    expectedErrorType: 'Document Not Found'
  },
  {
    name: 'Non-existent document download - API direct', 
    url: `${API_BASE_URL}/api/documents/non-existent-doc-id/download`,
    method: 'GET',
    expectedStatus: 404,
    expectedErrorType: 'Not Found'
  },
  {
    name: 'Non-existent document processed - API direct',
    url: `${API_BASE_URL}/api/documents/non-existent-doc-id/processed`,
    method: 'GET', 
    expectedStatus: 404,
    expectedErrorType: 'Not Found'
  },
  {
    name: 'MinIO storage health check',
    url: `${API_BASE_URL}/api/storage/health`,
    method: 'GET',
    expectedStatus: 200,
    expectedField: 'overall.healthy'
  },
  {
    name: 'Upload endpoint availability',
    url: `${API_BASE_URL}/api/uploads`,
    method: 'GET',
    expectedStatus: 200,
    expectedField: 'documents'
  }
];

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

async function runTest(testCase) {
  try {
    log(`\n🧪 Testing: ${testCase.name}`, 'blue');
    log(`   URL: ${testCase.url}`, 'yellow');
    
    const response = await fetch(testCase.url, {
      method: testCase.method,
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    const responseText = await response.text();
    let responseData;
    
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = { rawResponse: responseText };
    }
    
    // Check status code
    const statusMatch = response.status === testCase.expectedStatus;
    log(`   Status: ${response.status} ${statusMatch ? '✅' : '❌ Expected: ' + testCase.expectedStatus}`, 
        statusMatch ? 'green' : 'red');
    
    // Check error type if specified
    if (testCase.expectedErrorType) {
      const errorMatch = responseData.error === testCase.expectedErrorType;
      log(`   Error Type: ${responseData.error || 'none'} ${errorMatch ? '✅' : '❌'}`, 
          errorMatch ? 'green' : 'red');
      
      if (responseData.suggestions) {
        log(`   Suggestions: ${responseData.suggestions.length} provided ✅`, 'green');
      }
    }
    
    // Check expected field if specified
    if (testCase.expectedField) {
      const fieldValue = testCase.expectedField.split('.').reduce((obj, key) => obj?.[key], responseData);
      const fieldExists = fieldValue !== undefined;
      log(`   Field '${testCase.expectedField}': ${fieldExists ? '✅ Present' : '❌ Missing'}`, 
          fieldExists ? 'green' : 'red');
    }
    
    // Show response structure for successful calls
    if (response.status === 200 && responseData && typeof responseData === 'object') {
      const keys = Object.keys(responseData);
      log(`   Response fields: ${keys.join(', ')}`, 'yellow');
    }
    
    return {
      testCase: testCase.name,
      passed: statusMatch && (!testCase.expectedErrorType || responseData.error === testCase.expectedErrorType),
      status: response.status,
      response: responseData
    };
    
  } catch (error) {
    log(`   ❌ Network Error: ${error.message}`, 'red');
    return {
      testCase: testCase.name,
      passed: false,
      error: error.message
    };
  }
}

async function runAllTests() {
  log('\n🚀 Starting Document Viewer Endpoint Tests', 'bold');
  log('='.repeat(60), 'blue');
  
  const results = [];
  
  for (const testCase of testCases) {
    const result = await runTest(testCase);
    results.push(result);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  // Summary
  log('\n📊 Test Results Summary', 'bold');
  log('='.repeat(60), 'blue');
  
  const passed = results.filter(r => r.passed).length;
  const total = results.length;
  
  log(`\nTotal Tests: ${total}`);
  log(`Passed: ${passed} ✅`, 'green');
  log(`Failed: ${total - passed} ❌`, total - passed > 0 ? 'red' : 'green');
  log(`Success Rate: ${Math.round((passed / total) * 100)}%`, passed === total ? 'green' : 'yellow');
  
  // Failed tests details
  const failed = results.filter(r => !r.passed);
  if (failed.length > 0) {
    log('\n❌ Failed Tests:', 'red');
    failed.forEach(result => {
      log(`   - ${result.testCase}: ${result.error || 'Unexpected response'}`, 'red');
    });
  }
  
  log('\n✨ Document viewer endpoint testing complete!', 'bold');
  
  return passed === total;
}

// Check if API is accessible first
async function checkApiHealth() {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    const data = await response.json();
    
    if (response.ok && data.status === 'ok') {
      log(`\n✅ API is accessible at ${API_BASE_URL}`, 'green');
      return true;
    } else {
      log(`\n❌ API health check failed: ${data.status || 'unknown'}`, 'red');
      return false;
    }
  } catch (error) {
    log(`\n❌ Cannot connect to API at ${API_BASE_URL}: ${error.message}`, 'red');
    log('   Make sure the API server is running', 'yellow');
    return false;
  }
}

// Main execution
(async () => {
  log('🔍 Checking API availability...', 'blue');
  const apiHealthy = await checkApiHealth();
  
  if (apiHealthy) {
    const success = await runAllTests();
    process.exit(success ? 0 : 1);
  } else {
    log('\n🛑 Cannot run tests - API is not accessible', 'red');
    process.exit(1);
  }
})();