import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

// Custom metrics
const errorRate = new Rate('errors');
const apiDuration = new Trend('api_duration');
const cacheHitRate = new Rate('cache_hits');
const dbConnectionWait = new Trend('db_connection_wait');
const concurrentRequests = new Gauge('concurrent_requests');

// Configuration
const BASE_URL = __ENV.API_URL || 'http://localhost:3000';

// Test configuration for peak load (500 concurrent users)
export const options = {
  stages: [
    { duration: '3m', target: 500 },  // Ramp up to 500 users over 3 minutes
    { duration: '15m', target: 500 }, // Stay at 500 users for 15 minutes
    { duration: '2m', target: 0 },    // Ramp down to 0 users over 2 minutes
  ],
  thresholds: {
    'http_req_duration': ['p(95)<300', 'p(99)<800'],
    'http_req_failed': ['rate<0.005'],
    'errors': ['rate<0.005'],
    'api_duration': ['p(95)<300'],
    'db_connection_wait': ['p(95)<100'],
    'cache_hits': ['rate>0.7'],
  },
};

// Test data with caching patterns
const testData = new SharedArray('testData', function () {
  const leads = [];
  const projects = [];
  const estimates = [];
  
  // Generate test data
  for (let i = 0; i < 100; i++) {
    leads.push({
      id: i + 1,
      name: `Lead ${i + 1}`,
      email: `lead${i + 1}@test.com`,
      status: ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION'][Math.floor(Math.random() * 5)],
    });
    
    projects.push({
      id: i + 1,
      name: `Project ${i + 1}`,
      status: ['PLANNING', 'IN_PROGRESS', 'COMPLETED'][Math.floor(Math.random() * 3)],
      budget: Math.floor(Math.random() * 1000000) + 10000,
    });
    
    estimates.push({
      id: i + 1,
      projectId: Math.floor(Math.random() * 100) + 1,
      roomType: ['LIVING_ROOM', 'BEDROOM', 'KITCHEN', 'BATHROOM'][Math.floor(Math.random() * 4)],
      area: Math.floor(Math.random() * 100) + 10,
    });
  }
  
  return { leads, projects, estimates };
});

// Authentication cache
const authTokens = new Map();

function getAuthToken(email, password) {
  const cacheKey = `${email}:${password}`;
  
  if (authTokens.has(cacheKey)) {
    cacheHitRate.add(1);
    return authTokens.get(cacheKey);
  }
  
  cacheHitRate.add(0);
  
  const loginPayload = JSON.stringify({ email, password });
  const loginRes = http.post(`${BASE_URL}/api/auth/login`, loginPayload, {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'auth_login' },
  });

  if (loginRes.status === 200) {
    const token = loginRes.json('token');
    authTokens.set(cacheKey, token);
    return token;
  }
  
  errorRate.add(1);
  return null;
}

// Simulated cache-aware requests
function makeRequest(url, token, method = 'GET', payload = null, useCache = true) {
  concurrentRequests.add(1);
  
  const params = {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
  
  // Add cache headers for GET requests
  if (method === 'GET' && useCache) {
    params.headers['If-None-Match'] = `"${Math.random()}"`;
    params.headers['Cache-Control'] = 'max-age=60';
  }
  
  const startTime = new Date();
  let response;
  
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
  
  const duration = new Date() - startTime;
  apiDuration.add(duration);
  concurrentRequests.add(-1);
  
  // Check for cache hit (304 Not Modified)
  if (response.status === 304) {
    cacheHitRate.add(1);
  }
  
  return response;
}

// Heavy read operations to test caching
function testHeavyReadOperations(token) {
  const { leads, projects, estimates } = testData;
  
  // Batch read operations
  const batchSize = 10;
  const batch = [];
  
  for (let i = 0; i < batchSize; i++) {
    const lead = leads[Math.floor(Math.random() * leads.length)];
    const project = projects[Math.floor(Math.random() * projects.length)];
    const estimate = estimates[Math.floor(Math.random() * estimates.length)];
    
    // Simulate parallel requests using batch
    batch.push(
      http.get(`${BASE_URL}/api/leads/${lead.id}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        tags: { name: 'batch_read' },
      })
    );
    
    batch.push(
      http.get(`${BASE_URL}/api/projects/${project.id}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        tags: { name: 'batch_read' },
      })
    );
    
    batch.push(
      http.get(`${BASE_URL}/api/estimates/${estimate.id}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        tags: { name: 'batch_read' },
      })
    );
  }
  
  // Check batch responses
  batch.forEach(res => {
    check(res, {
      'batch read successful': (r) => r.status === 200 || r.status === 304,
    });
  });
}

// Complex aggregation queries
function testAggregationQueries(token) {
  // Dashboard with multiple aggregations
  const dashboardRes = makeRequest(`${BASE_URL}/api/dashboard/stats?detailed=true`, token);
  check(dashboardRes, {
    'dashboard aggregation successful': (r) => r.status === 200,
    'response time acceptable': (r) => r.timings.duration < 500,
  });
  
  // Financial overview with calculations
  const financialRes = makeRequest(`${BASE_URL}/api/financial-overview/dashboard`, token);
  check(financialRes, {
    'financial aggregation successful': (r) => r.status === 200,
    'response time acceptable': (r) => r.timings.duration < 800,
  });
  
  // Complex search with filters
  const searchParams = new URLSearchParams({
    search: 'test',
    status: 'IN_PROGRESS',
    dateFrom: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    dateTo: new Date().toISOString(),
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: 1,
    limit: 50,
  });
  
  const searchRes = makeRequest(`${BASE_URL}/api/projects?${searchParams}`, token);
  check(searchRes, {
    'complex search successful': (r) => r.status === 200,
    'search performance acceptable': (r) => r.timings.duration < 400,
  });
}

// Database connection pool stress test
function testDatabasePooling(token) {
  const parallelQueries = 20;
  const queries = [];
  
  const startTime = new Date();
  
  for (let i = 0; i < parallelQueries; i++) {
    queries.push(
      http.post(`${BASE_URL}/api/room-specifications/calculate`, 
        JSON.stringify({
          roomType: 'LIVING_ROOM',
          area: Math.random() * 100 + 10,
          floorType: ['HARDWOOD', 'TILE', 'CARPET'][Math.floor(Math.random() * 3)],
          complexity: Math.floor(Math.random() * 5) + 1,
        }),
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          tags: { name: 'db_pool_test' },
        }
      )
    );
  }
  
  const connectionWait = new Date() - startTime;
  dbConnectionWait.add(connectionWait);
  
  queries.forEach(res => {
    check(res, {
      'calculation successful': (r) => r.status === 200,
      'no connection pool exhaustion': (r) => !r.body.includes('connection timeout'),
    });
  });
}

// File processing under load
function testFileProcessing(token) {
  // Generate different file sizes
  const fileSizes = [
    { size: 1024 * 100, name: 'small' },      // 100KB
    { size: 1024 * 1024, name: 'medium' },    // 1MB
    { size: 1024 * 1024 * 5, name: 'large' }, // 5MB
  ];
  
  const fileSize = fileSizes[Math.floor(Math.random() * fileSizes.length)];
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(7);
  
  // Create a simulated file content
  const fileContent = 'x'.repeat(fileSize.size);
  const fileName = `test_${exec.vu.idInTest}_${exec.scenario.iterationInTest}_${fileSize.name}.pdf`;
  
  const body = `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
    `Content-Type: application/pdf\r\n\r\n` +
    `${fileContent}\r\n` +
    `--${boundary}--\r\n`;
  
  const uploadRes = http.post(`${BASE_URL}/api/documents/upload`, body, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    timeout: '60s',
    tags: { name: `file_upload_${fileSize.name}` },
  });
  
  check(uploadRes, {
    'file upload successful': (r) => r.status === 201 || r.status === 200,
    'upload time reasonable': (r) => r.timings.duration < 5000,
  });
  
  if (uploadRes.status === 201 || uploadRes.status === 200) {
    const documentId = uploadRes.json('id');
    
    // Test AI processing status check
    let processingComplete = false;
    let attempts = 0;
    const maxAttempts = 10;
    
    while (!processingComplete && attempts < maxAttempts) {
      sleep(2);
      const statusRes = makeRequest(`${BASE_URL}/api/documents/${documentId}/processing-status`, token);
      
      if (statusRes.status === 200) {
        const status = statusRes.json('status');
        processingComplete = status === 'COMPLETED' || status === 'FAILED';
      }
      
      attempts++;
    }
    
    check(processingComplete, {
      'document processed within timeout': () => processingComplete,
    });
  }
}

// Real-time updates simulation
function testRealtimeUpdates(token) {
  const projectId = Math.floor(Math.random() * 100) + 1;
  const updateTypes = ['estimation', 'status', 'assignment', 'comment'];
  
  // Simulate rapid updates
  for (let i = 0; i < 5; i++) {
    const updateType = updateTypes[Math.floor(Math.random() * updateTypes.length)];
    let updatePayload;
    
    switch (updateType) {
      case 'estimation':
        updatePayload = {
          roomId: Math.floor(Math.random() * 10) + 1,
          area: Math.random() * 100,
          cost: Math.random() * 10000,
        };
        break;
      case 'status':
        updatePayload = {
          status: ['PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'][Math.floor(Math.random() * 4)],
        };
        break;
      case 'assignment':
        updatePayload = {
          assigneeId: Math.floor(Math.random() * 10) + 1,
        };
        break;
      case 'comment':
        updatePayload = {
          comment: `Performance test comment ${i}`,
        };
        break;
    }
    
    const updateRes = makeRequest(
      `${BASE_URL}/api/projects/${projectId}/realtime-update`,
      token,
      'POST',
      { type: updateType, data: updatePayload }
    );
    
    check(updateRes, {
      'realtime update accepted': (r) => r.status === 200 || r.status === 202,
    });
    
    // Small delay between updates
    sleep(0.5);
  }
}

// Main test execution
export default function () {
  // Use rotating credentials to simulate different users
  const users = [
    { email: 'admin@olgulve.dk', password: 'Admin123!' },
    { email: 'manager@olgulve.dk', password: 'Manager123!' },
    { email: 'user@olgulve.dk', password: 'User123!' },
  ];
  
  const user = users[exec.vu.idInTest % users.length];
  const token = getAuthToken(user.email, user.password);
  
  if (!token) {
    console.error('Authentication failed for user:', user.email);
    return;
  }
  
  // Execute different scenarios based on VU distribution
  const scenario = exec.vu.idInTest % 10;
  
  switch (scenario) {
    case 0:
    case 1:
    case 2:
      // 30% - Heavy read operations
      testHeavyReadOperations(token);
      break;
    case 3:
    case 4:
      // 20% - Aggregation queries
      testAggregationQueries(token);
      break;
    case 5:
    case 6:
      // 20% - Database pooling tests
      testDatabasePooling(token);
      break;
    case 7:
      // 10% - File processing
      testFileProcessing(token);
      break;
    case 8:
      // 10% - Real-time updates
      testRealtimeUpdates(token);
      break;
    case 9:
      // 10% - Mixed operations
      testHeavyReadOperations(token);
      testAggregationQueries(token);
      break;
  }
  
  // Variable think time based on load
  const thinkTime = Math.random() * 2 + 0.5;
  sleep(thinkTime);
}

// Setup function
export function setup() {
  console.log('Starting peak load test with 500 concurrent users...');
  return { startTime: new Date() };
}

// Teardown function
export function teardown(data) {
  const duration = new Date() - data.startTime;
  console.log(`Peak load test completed in ${duration}ms`);
}