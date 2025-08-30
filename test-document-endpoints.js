#!/usr/bin/env node

/**
 * Test script to validate document viewer endpoints handle non-existent documents properly
 * This script tests the core functionality implemented in task-005.01
 */

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3333';
const WEB_BASE_URL = process.env.WEB_BASE_URL || 'http://localhost:3000';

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
    expectedErrorType: 'Document Not Found'
  },
  {
    name: 'Non-existent document processed - API direct',
    url: `${API_BASE_URL}/api/documents/non-existent-doc-id/processed`,
    method: 'GET', 
    expectedStatus: 404,
    expectedErrorType: 'Document Not Found'
  },
  {
    name: 'Non-existent document image - API direct',
    url: `${API_BASE_URL}/api/documents/non-existent-doc-id/image`,
    method: 'GET',
    expectedStatus: 404,
    expectedErrorType: 'Document Not Found'
  },
  {
    name: 'Non-existent document viewer - API direct',
    url: `${API_BASE_URL}/api/document-viewer/non-existent-doc-id`,
    method: 'GET',
    expectedStatus: 404,
    expectedErrorType: 'Document Not Found'
  },
  {
    name: 'MinIO storage health check',
    url: `${API_BASE_URL}/api/storage/health`,
    method: 'GET',
    expectedStatus: 200,
    expectedField: 'overall.healthy'
  },
  {
    name: 'Document storage stats',
    url: `${API_BASE_URL}/api/storage/stats`,
    method: 'GET',
    expectedStatus: 200,
    expectedField: 'database.totalDocuments'
  },
  {
    name: 'Upload endpoint availability',
    url: `${API_BASE_URL}/api/uploads`,
    method: 'GET',
    expectedStatus: 200,
    expectedField: 'documents'
  }
];\n\n// Colors for console output\nconst colors = {\n  green: '\\x1b[32m',\n  red: '\\x1b[31m',\n  yellow: '\\x1b[33m',\n  blue: '\\x1b[34m',\n  reset: '\\x1b[0m',\n  bold: '\\x1b[1m'\n};\n\nfunction log(message, color = 'reset') {\n  console.log(`${colors[color]}${message}${colors.reset}`);\n}\n\nasync function runTest(testCase) {\n  try {\n    log(`\\n🧪 Testing: ${testCase.name}`, 'blue');\n    log(`   URL: ${testCase.url}`, 'yellow');\n    \n    const response = await fetch(testCase.url, {\n      method: testCase.method,\n      headers: {\n        'Content-Type': 'application/json'\n      }\n    });\n    \n    const responseText = await response.text();\n    let responseData;\n    \n    try {\n      responseData = JSON.parse(responseText);\n    } catch {\n      responseData = { rawResponse: responseText };\n    }\n    \n    // Check status code\n    const statusMatch = response.status === testCase.expectedStatus;\n    log(`   Status: ${response.status} ${statusMatch ? '✅' : '❌ Expected: ' + testCase.expectedStatus}`, \n        statusMatch ? 'green' : 'red');\n    \n    // Check error type if specified\n    if (testCase.expectedErrorType) {\n      const errorMatch = responseData.error === testCase.expectedErrorType;\n      log(`   Error Type: ${responseData.error || 'none'} ${errorMatch ? '✅' : '❌'}`, \n          errorMatch ? 'green' : 'red');\n      \n      if (responseData.suggestions) {\n        log(`   Suggestions: ${responseData.suggestions.length} provided ✅`, 'green');\n      }\n    }\n    \n    // Check expected field if specified\n    if (testCase.expectedField) {\n      const fieldValue = testCase.expectedField.split('.').reduce((obj, key) => obj?.[key], responseData);\n      const fieldExists = fieldValue !== undefined;\n      log(`   Field '${testCase.expectedField}': ${fieldExists ? '✅ Present' : '❌ Missing'}`, \n          fieldExists ? 'green' : 'red');\n    }\n    \n    // Show response structure for successful calls\n    if (response.status === 200 && responseData && typeof responseData === 'object') {\n      const keys = Object.keys(responseData);\n      log(`   Response fields: ${keys.join(', ')}`, 'yellow');\n    }\n    \n    return {\n      testCase: testCase.name,\n      passed: statusMatch && (!testCase.expectedErrorType || responseData.error === testCase.expectedErrorType),\n      status: response.status,\n      response: responseData\n    };\n    \n  } catch (error) {\n    log(`   ❌ Network Error: ${error.message}`, 'red');\n    return {\n      testCase: testCase.name,\n      passed: false,\n      error: error.message\n    };\n  }\n}\n\nasync function runAllTests() {\n  log('\\n🚀 Starting Document Viewer Endpoint Tests', 'bold');\n  log('=' .repeat(60), 'blue');\n  \n  const results = [];\n  \n  for (const testCase of testCases) {\n    const result = await runTest(testCase);\n    results.push(result);\n    await new Promise(resolve => setTimeout(resolve, 100)); // Small delay between tests\n  }\n  \n  // Summary\n  log('\\n📊 Test Results Summary', 'bold');\n  log('=' .repeat(60), 'blue');\n  \n  const passed = results.filter(r => r.passed).length;\n  const total = results.length;\n  \n  log(`\\nTotal Tests: ${total}`);\n  log(`Passed: ${passed} ✅`, 'green');\n  log(`Failed: ${total - passed} ❌`, total - passed > 0 ? 'red' : 'green');\n  log(`Success Rate: ${Math.round((passed / total) * 100)}%`, passed === total ? 'green' : 'yellow');\n  \n  // Failed tests details\n  const failed = results.filter(r => !r.passed);\n  if (failed.length > 0) {\n    log('\\n❌ Failed Tests:', 'red');\n    failed.forEach(result => {\n      log(`   - ${result.testCase}: ${result.error || 'Unexpected response'}`, 'red');\n    });\n  }\n  \n  log('\\n✨ Document viewer endpoint testing complete!', 'bold');\n  \n  // Exit with appropriate code\n  process.exit(passed === total ? 0 : 1);\n}\n\n// Check if API is accessible first\nasync function checkApiHealth() {\n  try {\n    const response = await fetch(`${API_BASE_URL}/health`);\n    const data = await response.json();\n    \n    if (response.ok && data.status === 'ok') {\n      log(`\\n✅ API is accessible at ${API_BASE_URL}`, 'green');\n      return true;\n    } else {\n      log(`\\n❌ API health check failed: ${data.status || 'unknown'}`, 'red');\n      return false;\n    }\n  } catch (error) {\n    log(`\\n❌ Cannot connect to API at ${API_BASE_URL}: ${error.message}`, 'red');\n    log('   Make sure the API server is running with: npm run dev', 'yellow');\n    return false;\n  }\n}\n\n// Main execution\nif (require.main === module) {\n  (async () => {\n    log('🔍 Checking API availability...', 'blue');\n    const apiHealthy = await checkApiHealth();\n    \n    if (apiHealthy) {\n      await runAllTests();\n    } else {\n      log('\\n🛑 Cannot run tests - API is not accessible', 'red');\n      process.exit(1);\n    }\n  })();\n}\n\nmodule.exports = { runAllTests, testCases };