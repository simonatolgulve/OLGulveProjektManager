// K6 Performance Testing Configuration
// Production-ready load testing scenarios for OLGulve API

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
export const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

// Performance thresholds aligned with SLA requirements
export const thresholds = {
  // API response time thresholds
  http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95% of requests under 500ms, 99% under 1s
  http_req_failed: ['rate<0.01'], // Error rate under 1%
  http_req_waiting: ['p(95)<400'], // 95% of waiting time under 400ms
  
  // Throughput thresholds
  http_reqs: ['rate>100'], // Minimum 100 requests per second
  
  // Custom metrics for business-critical endpoints
  'http_req_duration{endpoint:auth}': ['p(95)<200'],
  'http_req_duration{endpoint:projects}': ['p(95)<300'],
  'http_req_duration{endpoint:estimates}': ['p(95)<400'],
  'http_req_duration{endpoint:documents}': ['p(95)<600'],
};

// Load testing scenarios
export const scenarios = {
  // Smoke test - minimal load to verify system works
  smoke: {
    executor: 'constant-vus',
    vus: 1,
    duration: '1m',
  },
  
  // Load test - normal expected load
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 50 }, // Ramp up to 50 users
      { duration: '5m', target: 50 }, // Stay at 50 users
      { duration: '2m', target: 100 }, // Ramp up to 100 users
      { duration: '5m', target: 100 }, // Stay at 100 users
      { duration: '2m', target: 0 }, // Ramp down to 0 users
    ],
    gracefulRampDown: '30s',
  },
  
  // Stress test - beyond normal load
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 100 },
      { duration: '5m', target: 100 },
      { duration: '2m', target: 200 },
      { duration: '5m', target: 200 },
      { duration: '2m', target: 300 },
      { duration: '5m', target: 300 },
      { duration: '10m', target: 0 },
    ],
    gracefulRampDown: '30s',
  },
  
  // Spike test - sudden load increase
  spike: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '10s', target: 100 },
      { duration: '1m', target: 100 },
      { duration: '10s', target: 500 }, // Spike to 500 users
      { duration: '3m', target: 500 },
      { duration: '10s', target: 100 },
      { duration: '3m', target: 100 },
      { duration: '10s', target: 0 },
    ],
    gracefulRampDown: '30s',
  },
  
  // Soak test - sustained load over time
  soak: {
    executor: 'constant-vus',
    vus: 100,
    duration: '2h',
  },
  
  // Breakpoint test - find system limits
  breakpoint: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    preAllocatedVUs: 100,
    maxVUs: 1000,
    stages: [
      { duration: '5m', target: 100 },
      { duration: '5m', target: 200 },
      { duration: '5m', target: 300 },
      { duration: '5m', target: 400 },
      { duration: '5m', target: 500 },
      { duration: '5m', target: 600 },
      { duration: '5m', target: 700 },
      { duration: '5m', target: 800 },
    ],
  },
};

// Common headers for authenticated requests
export function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${AUTH_TOKEN}`,
  };
}

// Helper function to tag requests for detailed metrics
export function tagRequest(endpoint, operation) {
  return {
    endpoint: endpoint,
    operation: operation,
  };
}

// Response validation helper
export function validateResponse(response, expectedStatus = 200) {
  const success = response.status === expectedStatus;
  if (!success) {
    console.error(`Request failed: ${response.status} - ${response.body}`);
  }
  return success;
}

// Performance budget validation
export const performanceBudget = {
  'homepage': 2000, // 2 seconds
  'api_response': 500, // 500ms
  'database_query': 100, // 100ms
  'cache_hit': 50, // 50ms
  'static_assets': 200, // 200ms
  'bundle_size': 500 * 1024, // 500KB
};