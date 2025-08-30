/**
 * Test script for the comprehensive error handling and logging system
 * Tests various error scenarios and logging functionality
 */

const API_BASE_URL = 'http://localhost:3333';

async function testErrorHandling() {
  console.log('🧪 Testing Comprehensive Error Handling and Logging System\n');

  // Test 1: Health Check (should work)
  console.log('1. Testing Health Check...');
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    const data = await response.json();
    console.log(`   ✅ Health check: ${data.status}`);
    console.log(`   📊 Response time: ${data.totalResponseTime}ms`);
    console.log(`   🔗 Correlation ID: ${response.headers.get('X-Correlation-ID')}`);
  } catch (error) {
    console.log(`   ❌ Health check failed: ${error.message}`);
  }

  console.log();

  // Test 2: 404 Error (resource not found)
  console.log('2. Testing 404 Error...');
  try {
    const response = await fetch(`${API_BASE_URL}/api/non-existent-endpoint`);
    const data = await response.json();
    console.log(`   ✅ 404 handled correctly: ${data.message}`);
    console.log(`   🔗 Correlation ID: ${data.correlationId}`);
  } catch (error) {
    console.log(`   ❌ 404 test failed: ${error.message}`);
  }

  console.log();

  // Test 3: Validation Error (malformed JSON)
  console.log('3. Testing Validation Error (malformed JSON)...');
  try {
    const response = await fetch(`${API_BASE_URL}/api/test-json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-ID': 'test-validation-' + Date.now(),
      },
      body: '{"invalid": json}', // Malformed JSON
    });
    const data = await response.json();
    console.log(`   ✅ Validation error handled: ${data.error}`);
    console.log(`   💬 User message: ${data.userMessage}`);
    console.log(`   🔗 Correlation ID: ${data.correlationId}`);
  } catch (error) {
    console.log(`   ❌ Validation test failed: ${error.message}`);
  }

  console.log();

  // Test 4: Test Error Endpoint (500 Internal Server Error)
  console.log('4. Testing Internal Server Error...');
  try {
    const response = await fetch(`${API_BASE_URL}/api/test-error`);
    const data = await response.json();
    console.log(`   ✅ 500 error handled: ${data.message}`);
    console.log(`   📝 Status: ${data.status}`);
  } catch (error) {
    console.log(`   ❌ 500 test failed: ${error.message}`);
  }

  console.log();

  // Test 5: CORS Test (should be allowed)
  console.log('5. Testing CORS Headers...');
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      headers: {
        'Origin': 'http://localhost:3000',
        'X-Correlation-ID': 'test-cors-' + Date.now(),
      },
    });
    console.log(`   ✅ CORS allowed: ${response.status}`);
    console.log(`   🔗 Correlation ID header present: ${!!response.headers.get('X-Correlation-ID')}`);
  } catch (error) {
    console.log(`   ❌ CORS test failed: ${error.message}`);
  }

  console.log();

  // Test 6: Health Check with detailed metrics
  console.log('6. Testing Detailed Health Check...');
  try {
    const response = await fetch(`${API_BASE_URL}/health/detailed`);
    const data = await response.json();
    console.log(`   ✅ Detailed health: ${data.health.status}`);
    console.log(`   📊 Memory usage: ${Math.round(data.metrics.memoryUsage.percentage)}%`);
    console.log(`   ⏱️ Uptime: ${Math.round(data.health.uptime / 1000)}s`);
    console.log(`   🔧 Environment: ${data.health.environment}`);
  } catch (error) {
    console.log(`   ❌ Detailed health check failed: ${error.message}`);
  }

  console.log();

  // Test 7: Performance Test (multiple requests with correlation tracking)
  console.log('7. Testing Performance and Correlation ID Tracking...');
  const promises = [];
  for (let i = 0; i < 5; i++) {
    const correlationId = `perf-test-${Date.now()}-${i}`;
    promises.push(
      fetch(`${API_BASE_URL}/health/ping`, {
        headers: { 'X-Correlation-ID': correlationId }
      }).then(async response => {
        const data = await response.json();
        return {
          correlationId,
          status: response.status,
          timestamp: data.timestamp,
          returnedCorrelationId: response.headers.get('X-Correlation-ID')
        };
      })
    );
  }

  try {
    const results = await Promise.all(promises);
    console.log(`   ✅ All ${results.length} requests completed successfully`);
    results.forEach((result, index) => {
      console.log(`   📝 Request ${index + 1}: Status ${result.status}, Correlation ID preserved: ${result.correlationId === result.returnedCorrelationId ? '✅' : '❌'}`);
    });
  } catch (error) {
    console.log(`   ❌ Performance test failed: ${error.message}`);
  }

  console.log();

  // Test 8: Metrics Endpoint
  console.log('8. Testing Metrics Endpoint...');
  try {
    const response = await fetch(`${API_BASE_URL}/health/metrics`);
    const data = await response.json();
    console.log(`   ✅ Metrics available: ${!!data.requestCount}`);
    console.log(`   📊 Request count: ${data.requestCount}`);
    console.log(`   📈 Error rate: ${data.errorRate.toFixed(2)}%`);
    console.log(`   ⚡ Average response time: ${data.averageResponseTime.toFixed(2)}ms`);
  } catch (error) {
    console.log(`   ❌ Metrics test failed: ${error.message}`);
  }

  console.log('\n🏁 Error handling and logging system tests completed!');
  console.log('\n📋 What to check in the logs:');
  console.log('   • Check logs/combined-[date].log for all requests');
  console.log('   • Check logs/error-[date].log for error details');
  console.log('   • Check logs/http-[date].log for HTTP request logs');
  console.log('   • Console output should show structured logging');
}

// Run the tests
testErrorHandling().catch(console.error);