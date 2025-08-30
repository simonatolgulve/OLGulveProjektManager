import http from 'k6/http';
import { check, sleep, fail } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import exec from 'k6/execution';

// Custom metrics for stress testing
const errorRate = new Rate('errors');
const systemBreakingPoint = new Gauge('breaking_point_vus');
const recoveryTime = new Trend('recovery_time');
const degradationRate = new Rate('performance_degradation');
const timeoutRate = new Rate('timeouts');
const memoryErrors = new Counter('memory_errors');
const connectionErrors = new Counter('connection_errors');

// Configuration
const BASE_URL = __ENV.API_URL || 'http://localhost:3000';

// Stress test configuration - pushing system to its limits
export const options = {
  stages: [
    { duration: '2m', target: 200 },   // Warm up
    { duration: '3m', target: 500 },   // Ramp to normal peak
    { duration: '3m', target: 1000 },  // Push to stress level
    { duration: '5m', target: 1500 },  // Extreme stress
    { duration: '3m', target: 2000 },  // Breaking point discovery
    { duration: '2m', target: 1000 },  // Scale down
    { duration: '2m', target: 100 },   // Recovery phase
  ],
  thresholds: {
    'http_req_duration': ['p(95)<2000'], // Relaxed for stress test
    'errors': ['rate<0.1'],              // Allow up to 10% errors
    'timeouts': ['rate<0.05'],           // Max 5% timeouts
  },
};

// Track system state
let systemHealthy = true;
let breakingPointFound = false;
let lastSuccessfulVUs = 0;

// Helper to make requests with timeout handling
function makeStressRequest(url, token, method = 'GET', payload = null) {
  const params = {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    timeout: '10s', // Shorter timeout for stress testing
    tags: { name: 'stress_request' },
  };
  
  const startTime = new Date();
  let response;
  
  try {
    switch (method) {
      case 'POST':
        response = http.post(url, payload ? JSON.stringify(payload) : null, params);
        break;
      case 'PUT':
        response = http.put(url, payload ? JSON.stringify(payload) : null, params);
        break;
      case 'DELETE':
        response = http.del(url, null, params);
        break;
      default:
        response = http.get(url, params);
    }
  } catch (e) {
    connectionErrors.add(1);
    errorRate.add(1);
    return null;
  }
  
  const duration = new Date() - startTime;
  
  // Check for timeouts
  if (duration > 10000) {
    timeoutRate.add(1);
  } else {
    timeoutRate.add(0);
  }
  
  // Check for performance degradation
  if (duration > 2000) {
    degradationRate.add(1);
  } else {
    degradationRate.add(0);
  }
  
  // Check for memory errors
  if (response && response.body && response.body.includes('out of memory')) {
    memoryErrors.add(1);
  }
  
  // Track breaking point
  if (response && response.status >= 500 && !breakingPointFound) {
    systemBreakingPoint.add(exec.vu.idInTest);
    breakingPointFound = true;
  }
  
  return response;
}

// Memory-intensive operations
function testMemoryStress(token) {
  // Large data set request
  const largeDataRes = makeStressRequest(
    `${BASE_URL}/api/projects?limit=1000&includeDetails=true`,
    token
  );
  
  check(largeDataRes, {
    'large dataset handled': (r) => r && r.status === 200,
    'no memory error': (r) => r && !r.body.includes('memory'),
  });
  
  // Multiple large file uploads simulation
  const files = [];
  for (let i = 0; i < 5; i++) {
    const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(7);
    const fileContent = 'x'.repeat(1024 * 1024 * 2); // 2MB files
    const fileName = `stress_${exec.vu.idInTest}_${i}.pdf`;
    
    const body = `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
      `Content-Type: application/pdf\r\n\r\n` +
      `${fileContent}\r\n` +
      `--${boundary}--\r\n`;
    
    files.push({ boundary, body, fileName });
  }
  
  // Upload files in parallel
  files.forEach(file => {
    const uploadRes = http.post(`${BASE_URL}/api/documents/upload`, file.body, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${file.boundary}`,
      },
      timeout: '30s',
      tags: { name: 'stress_file_upload' },
    });
    
    check(uploadRes, {
      'file upload under stress': (r) => r && (r.status === 201 || r.status === 200 || r.status === 413),
    });
  });
}

// CPU-intensive operations
function testCPUStress(token) {
  // Complex calculations
  const calculations = [];
  
  for (let i = 0; i < 10; i++) {
    calculations.push({
      roomType: ['LIVING_ROOM', 'BEDROOM', 'KITCHEN', 'BATHROOM'][Math.floor(Math.random() * 4)],
      area: Math.random() * 200 + 50,
      floorType: ['HARDWOOD', 'TILE', 'CARPET', 'LAMINATE'][Math.floor(Math.random() * 4)],
      complexity: Math.floor(Math.random() * 10) + 1,
      includeOptimization: true,
      includeMLPrediction: true,
    });
  }
  
  // Batch calculation request
  const batchCalcRes = makeStressRequest(
    `${BASE_URL}/api/room-specifications/batch-calculate`,
    token,
    'POST',
    { rooms: calculations }
  );
  
  check(batchCalcRes, {
    'CPU intensive calc completed': (r) => r && r.status === 200,
    'calculation timeout avoided': (r) => r && r.timings.duration < 10000,
  });
  
  // Complex report generation
  const reportRes = makeStressRequest(
    `${BASE_URL}/api/reports/generate`,
    token,
    'POST',
    {
      type: 'COMPREHENSIVE',
      projectIds: Array.from({ length: 20 }, (_, i) => i + 1),
      includeCharts: true,
      format: 'PDF',
    }
  );
  
  check(reportRes, {
    'report generation handled': (r) => r && (r.status === 200 || r.status === 202),
  });
}

// Database connection stress
function testDatabaseStress(token) {
  const queries = [];
  
  // Rapid fire database queries
  for (let i = 0; i < 50; i++) {
    queries.push(
      makeStressRequest(
        `${BASE_URL}/api/leads/${Math.floor(Math.random() * 1000) + 1}`,
        token
      )
    );
  }
  
  let successCount = 0;
  let connectionPoolErrors = 0;
  
  queries.forEach(res => {
    if (res && res.status === 200) {
      successCount++;
    }
    if (res && res.body && res.body.includes('connection pool')) {
      connectionPoolErrors++;
    }
  });
  
  check(successCount, {
    'database handles load': () => successCount > queries.length * 0.8,
    'connection pool stable': () => connectionPoolErrors < queries.length * 0.1,
  });
  
  // Transaction stress test
  const transactionRes = makeStressRequest(
    `${BASE_URL}/api/projects/bulk-update`,
    token,
    'POST',
    {
      projectIds: Array.from({ length: 100 }, (_, i) => i + 1),
      updates: {
        status: 'IN_PROGRESS',
        assigneeId: Math.floor(Math.random() * 10) + 1,
      },
    }
  );
  
  check(transactionRes, {
    'bulk transaction completed': (r) => r && (r.status === 200 || r.status === 202),
  });
}

// Network stress with concurrent connections
function testNetworkStress(token) {
  const concurrentRequests = 100;
  const requests = [];
  
  // Create many concurrent connections
  for (let i = 0; i < concurrentRequests; i++) {
    const endpoint = [
      '/api/dashboard/stats',
      '/api/projects',
      '/api/leads',
      '/api/estimates',
      '/api/documents',
    ][Math.floor(Math.random() * 5)];
    
    requests.push(
      http.get(`${BASE_URL}${endpoint}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Connection': 'keep-alive',
        },
        timeout: '5s',
        tags: { name: 'network_stress' },
      })
    );
  }
  
  let networkErrors = 0;
  let successfulRequests = 0;
  
  requests.forEach(res => {
    if (res && res.status === 200) {
      successfulRequests++;
    } else if (res && (res.status === 0 || res.error)) {
      networkErrors++;
    }
  });
  
  check(successfulRequests, {
    'network handles concurrent load': () => successfulRequests > concurrentRequests * 0.7,
    'network errors acceptable': () => networkErrors < concurrentRequests * 0.2,
  });
}

// Cache stress test
function testCacheStress(token) {
  const cacheKeys = [];
  
  // Generate many unique cache keys
  for (let i = 0; i < 100; i++) {
    cacheKeys.push(`cache_test_${exec.vu.idInTest}_${i}`);
  }
  
  // Rapid cache writes
  cacheKeys.forEach(key => {
    makeStressRequest(
      `${BASE_URL}/api/cache/set`,
      token,
      'POST',
      {
        key: key,
        value: 'x'.repeat(1024), // 1KB per entry
        ttl: 300,
      }
    );
  });
  
  // Rapid cache reads
  let cacheHits = 0;
  cacheKeys.forEach(key => {
    const res = makeStressRequest(
      `${BASE_URL}/api/cache/get?key=${key}`,
      token
    );
    if (res && res.status === 200) {
      cacheHits++;
    }
  });
  
  check(cacheHits, {
    'cache under stress': () => cacheHits > cacheKeys.length * 0.5,
  });
  
  // Cache invalidation storm
  const invalidationRes = makeStressRequest(
    `${BASE_URL}/api/cache/flush`,
    token,
    'POST',
    { pattern: 'cache_test_*' }
  );
  
  check(invalidationRes, {
    'cache invalidation handled': (r) => r && r.status === 200,
  });
}

// Recovery test
function testSystemRecovery(token) {
  const startTime = new Date();
  let recovered = false;
  let attempts = 0;
  const maxAttempts = 20;
  
  while (!recovered && attempts < maxAttempts) {
    const healthRes = makeStressRequest(`${BASE_URL}/api/health`, token);
    
    if (healthRes && healthRes.status === 200) {
      const health = healthRes.json();
      if (health.status === 'healthy' && health.database === 'connected') {
        recovered = true;
      }
    }
    
    attempts++;
    sleep(1);
  }
  
  const recoveryDuration = new Date() - startTime;
  recoveryTime.add(recoveryDuration);
  
  check(recovered, {
    'system recovered': () => recovered,
    'recovery time acceptable': () => recoveryDuration < 20000,
  });
}

// Main test execution
export default function () {
  // Simple auth for stress testing
  const loginRes = http.post(`${BASE_URL}/api/auth/login`, 
    JSON.stringify({
      email: 'admin@olgulve.dk',
      password: 'Admin123!',
    }),
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: '10s',
    }
  );
  
  if (!loginRes || loginRes.status !== 200) {
    errorRate.add(1);
    return;
  }
  
  const token = loginRes.json('token');
  const currentVUs = exec.vu.idInTest;
  
  // Track last successful VU count
  if (token) {
    lastSuccessfulVUs = currentVUs;
  }
  
  // Execute different stress scenarios based on VU count
  if (currentVUs < 500) {
    // Normal operations
    testDatabaseStress(token);
  } else if (currentVUs < 1000) {
    // Increased stress
    testMemoryStress(token);
    testCPUStress(token);
  } else if (currentVUs < 1500) {
    // High stress
    testNetworkStress(token);
    testCacheStress(token);
    testDatabaseStress(token);
  } else if (currentVUs < 2000) {
    // Extreme stress - find breaking point
    testMemoryStress(token);
    testCPUStress(token);
    testNetworkStress(token);
    testDatabaseStress(token);
  } else {
    // Recovery phase
    testSystemRecovery(token);
  }
  
  // Minimal think time during stress test
  sleep(Math.random() * 0.5);
}

// Setup function
export function setup() {
  console.log('Starting stress test - pushing system to breaking point...');
  
  // Check initial system health
  const healthRes = http.get(`${BASE_URL}/api/health`);
  if (!healthRes || healthRes.status !== 200) {
    fail('System not healthy at test start');
  }
  
  return { startTime: new Date() };
}

// Teardown function
export function teardown(data) {
  const duration = new Date() - data.startTime;
  
  console.log('='.repeat(50));
  console.log('STRESS TEST RESULTS');
  console.log('='.repeat(50));
  console.log(`Test Duration: ${duration}ms`);
  console.log(`Breaking Point VUs: ${systemBreakingPoint.value || 'Not reached'}`);
  console.log(`Last Successful VUs: ${lastSuccessfulVUs}`);
  console.log('='.repeat(50));
  
  // Final health check
  const finalHealthRes = http.get(`${BASE_URL}/api/health`);
  if (finalHealthRes && finalHealthRes.status === 200) {
    console.log('System recovered successfully after stress test');
  } else {
    console.log('WARNING: System may still be recovering');
  }
}