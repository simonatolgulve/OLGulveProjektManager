import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Rate, Trend, Gauge } from 'k6/metrics';
import { randomString, randomItem, randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.2.0/index.js';

// Custom metrics
const apiResponseTime = new Trend('api_response_time', true);
const webResponseTime = new Trend('web_response_time', true);
const aiResponseTime = new Trend('ai_response_time', true);
const errorRate = new Rate('error_rate');
const successRate = new Rate('success_rate');
const concurrentUsers = new Gauge('concurrent_users');

// Test configuration based on environment
const config = {
  development: {
    apiBaseUrl: 'http://localhost:3001',
    webBaseUrl: 'http://localhost:3000',
    aiBaseUrl: 'http://localhost:8000',
    stages: [
      { duration: '30s', target: 5 },   // Ramp-up to 5 users
      { duration: '2m', target: 5 },    // Stay at 5 users
      { duration: '30s', target: 0 },   // Ramp-down
    ],
  },
  production: {
    apiBaseUrl: 'https://api.olgulve.no',
    webBaseUrl: 'https://app.olgulve.no',
    aiBaseUrl: 'https://ai.olgulve.no',
    stages: [
      { duration: '5m', target: 50 },   // Ramp-up to 50 users
      { duration: '10m', target: 50 },  // Stay at 50 users
      { duration: '2m', target: 100 },  // Spike to 100 users
      { duration: '1m', target: 100 },  // Stay at 100 users
      { duration: '5m', target: 0 },    // Ramp-down
    ],
  },
  stress: {
    apiBaseUrl: 'http://localhost:3001',
    webBaseUrl: 'http://localhost:3000',
    aiBaseUrl: 'http://localhost:8000',
    stages: [
      { duration: '2m', target: 100 },  // Ramp-up to 100 users
      { duration: '5m', target: 100 },  // Stay at 100 users
      { duration: '2m', target: 200 },  // Spike to 200 users
      { duration: '5m', target: 200 },  // Stay at 200 users
      { duration: '2m', target: 400 },  // Spike to 400 users
      { duration: '5m', target: 400 },  // Stay at 400 users
      { duration: '5m', target: 0 },    // Ramp-down
    ],
  }
};

// Get environment from K6_ENV or default to development
const testEnv = __ENV.K6_ENV || 'development';
const testConfig = config[testEnv];

export const options = {
  stages: testConfig.stages,
  thresholds: {
    http_req_duration: ['p(95)<2000', 'p(99)<5000'], // 95% of requests should be below 2s, 99% below 5s
    http_req_failed: ['rate<0.05'], // Error rate should be less than 5%
    api_response_time: ['p(95)<1000'], // API should respond within 1s for 95% of requests
    web_response_time: ['p(95)<3000'], // Web should load within 3s for 95% of requests
    ai_response_time: ['p(95)<10000'], // AI processing within 10s for 95% of requests
    error_rate: ['rate<0.05'],
    success_rate: ['rate>0.95'],
  },
  ext: {
    loadimpact: {
      projectID: 3596068,
      name: `OLGulve Load Test - ${testEnv}`
    }
  }
};

// Test data
const testUsers = [
  { email: 'test1@olgulve.no', password: 'testpass123' },
  { email: 'test2@olgulve.no', password: 'testpass123' },
  { email: 'test3@olgulve.no', password: 'testpass123' },
];

const apiEndpoints = [
  '/health',
  '/api/projects',
  '/api/leads',
  '/api/users/me',
  '/api/dashboard/stats',
  '/api/financial-overview/dashboard',
];

const webPages = [
  '/',
  '/dashboard',
  '/dashboard/projects',
  '/dashboard/sales-leads',
  '/dashboard/estimation',
  '/dashboard/financial-overview',
];

// Authentication helper
function authenticate(baseUrl) {
  const user = randomItem(testUsers);
  const loginResponse = http.post(`${baseUrl}/api/auth/signin`, 
    JSON.stringify({
      email: user.email,
      password: user.password
    }),
    {
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );

  const loginSuccess = check(loginResponse, {
    'login successful': (r) => r.status === 200,
    'got auth token': (r) => r.json('token') !== '',
  });

  if (loginSuccess) {
    return loginResponse.json('token');
  }
  return null;
}

// API load testing scenario
export function apiLoadTest() {
  group('API Load Test', function () {
    concurrentUsers.add(1);

    // Authenticate
    const token = authenticate(testConfig.apiBaseUrl);
    if (!token) {
      errorRate.add(1);
      return;
    }

    const headers = {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // Test various API endpoints
    for (let endpoint of apiEndpoints) {
      const startTime = Date.now();
      
      const response = http.get(`${testConfig.apiBaseUrl}${endpoint}`, {
        headers,
        timeout: '30s',
      });

      const responseTime = Date.now() - startTime;
      apiResponseTime.add(responseTime);

      const success = check(response, {
        [`${endpoint} status is 200`]: (r) => r.status === 200,
        [`${endpoint} response time < 2s`]: (r) => r.timings.duration < 2000,
        [`${endpoint} has body`]: (r) => r.body.length > 0,
      });

      if (success) {
        successRate.add(1);
      } else {
        errorRate.add(1);
      }

      sleep(randomIntBetween(1, 3));
    }

    concurrentUsers.add(-1);
  });
}

// Web application load testing scenario
export function webLoadTest() {
  group('Web Load Test', function () {
    concurrentUsers.add(1);

    for (let page of webPages) {
      const startTime = Date.now();
      
      const response = http.get(`${testConfig.webBaseUrl}${page}`, {
        timeout: '30s',
      });

      const responseTime = Date.now() - startTime;
      webResponseTime.add(responseTime);

      const success = check(response, {
        [`${page} status is 200`]: (r) => r.status === 200,
        [`${page} load time < 5s`]: (r) => r.timings.duration < 5000,
        [`${page} has content`]: (r) => r.body.includes('<html') || r.body.includes('<!DOCTYPE html>'),
      });

      if (success) {
        successRate.add(1);
      } else {
        errorRate.add(1);
      }

      sleep(randomIntBetween(2, 5));
    }

    concurrentUsers.add(-1);
  });
}

// AI services load testing scenario
export function aiLoadTest() {
  group('AI Services Load Test', function () {
    concurrentUsers.add(1);

    // Health check
    let startTime = Date.now();
    let response = http.get(`${testConfig.aiBaseUrl}/health`, {
      timeout: '30s',
    });
    let responseTime = Date.now() - startTime;
    aiResponseTime.add(responseTime);

    check(response, {
      'AI health check successful': (r) => r.status === 200,
    });

    // Simulate document processing request
    const mockDocument = {
      content: randomString(1000, 'abcdefghijklmnopqrstuvwxyz '),
      type: 'text/plain',
      metadata: {
        filename: `test_document_${randomString(8)}.txt`,
        size: 1000
      }
    };

    startTime = Date.now();
    response = http.post(`${testConfig.aiBaseUrl}/process`, 
      JSON.stringify(mockDocument),
      {
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: '60s', // AI processing can take longer
      }
    );
    responseTime = Date.now() - startTime;
    aiResponseTime.add(responseTime);

    const success = check(response, {
      'AI processing successful': (r) => r.status === 200 || r.status === 202,
      'AI response time < 30s': (r) => r.timings.duration < 30000,
    });

    if (success) {
      successRate.add(1);
    } else {
      errorRate.add(1);
    }

    sleep(randomIntBetween(5, 10));
    concurrentUsers.add(-1);
  });
}

// Database stress test scenario
export function databaseStressTest() {
  group('Database Stress Test', function () {
    const token = authenticate(testConfig.apiBaseUrl);
    if (!token) return;

    const headers = {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // Heavy database operations
    const operations = [
      '/api/projects?limit=100&sort=createdAt',
      '/api/leads?limit=50&filter=active',
      '/api/financial-overview/dashboard',
      '/api/dashboard/stats',
      '/api/users?limit=20',
    ];

    for (let operation of operations) {
      const response = http.get(`${testConfig.apiBaseUrl}${operation}`, {
        headers,
        timeout: '30s',
      });

      check(response, {
        [`DB operation ${operation} successful`]: (r) => r.status === 200,
        [`DB operation ${operation} fast enough`]: (r) => r.timings.duration < 3000,
      });

      sleep(1);
    }
  });
}

// Main test scenario
export default function () {
  const scenario = randomItem(['api', 'web', 'ai', 'database']);
  
  switch (scenario) {
    case 'api':
      apiLoadTest();
      break;
    case 'web':
      webLoadTest();
      break;
    case 'ai':
      aiLoadTest();
      break;
    case 'database':
      databaseStressTest();
      break;
    default:
      apiLoadTest();
  }
}

// Setup function - runs once at the beginning
export function setup() {
  console.log(`Starting load test for environment: ${testEnv}`);
  console.log(`Configuration: ${JSON.stringify(testConfig, null, 2)}`);
  
  // Verify services are accessible
  const services = [
    { name: 'API', url: `${testConfig.apiBaseUrl}/health` },
    { name: 'Web', url: testConfig.webBaseUrl },
    { name: 'AI', url: `${testConfig.aiBaseUrl}/health` },
  ];

  for (let service of services) {
    const response = http.get(service.url, { timeout: '10s' });
    if (response.status !== 200) {
      console.error(`Service ${service.name} is not accessible at ${service.url}`);
    } else {
      console.log(`Service ${service.name} is accessible`);
    }
  }
}

// Teardown function - runs once at the end
export function teardown(data) {
  console.log('Load test completed');
  console.log(`Total requests made: ${__VU * __ITER}`);
  
  // Generate summary report
  const summary = {
    environment: testEnv,
    config: testConfig,
    timestamp: new Date().toISOString(),
    metrics: {
      total_requests: __VU * __ITER,
      // Note: Detailed metrics are handled by K6's built-in reporting
    }
  };
  
  console.log(`Test Summary: ${JSON.stringify(summary, null, 2)}`);
}