import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');

// Test configuration
export const options = {
  stages: [
    { duration: '30s', target: 10 },  // Ramp up to 10 users
    { duration: '1m', target: 50 },   // Ramp up to 50 users  
    { duration: '2m', target: 100 },  // Ramp up to 100 users
    { duration: '2m', target: 100 },  // Stay at 100 users
    { duration: '1m', target: 50 },   // Ramp down to 50
    { duration: '30s', target: 0 },   // Ramp down to 0
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% of requests must complete below 500ms
    errors: ['rate<0.05'],             // Error rate must be below 5%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3001';

export default function () {
  // Test different endpoints
  const endpoints = [
    { url: '/api/health', weight: 0.3 },
    { url: '/api/projects', weight: 0.2 },
    { url: '/api/leads', weight: 0.2 },
    { url: '/api/estimates/project/1', weight: 0.15 },
    { url: '/api/documents', weight: 0.15 },
  ];

  // Randomly select endpoint based on weight
  const random = Math.random();
  let cumulative = 0;
  let selectedEndpoint = endpoints[0];
  
  for (const endpoint of endpoints) {
    cumulative += endpoint.weight;
    if (random <= cumulative) {
      selectedEndpoint = endpoint;
      break;
    }
  }

  // Make request
  const res = http.get(`${BASE_URL}${selectedEndpoint.url}`, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer test-token', // Use actual token in production
    },
  });

  // Check response
  const success = check(res, {
    'status is 200 or 401': (r) => r.status === 200 || r.status === 401,
    'response time < 500ms': (r) => r.timings.duration < 500,
  });

  errorRate.add(!success);

  // Simulate user think time
  sleep(Math.random() * 3 + 1); // 1-4 seconds
}

export function handleSummary(data) {
  return {
    'stdout': textSummary(data, { indent: ' ', enableColors: true }),
    'summary.json': JSON.stringify(data),
  };
}

function textSummary(data, options) {
  const { checks, http_reqs, http_req_duration, errors } = data.metrics;
  
  return `
  ========== Performance Test Summary ==========
  
  Checks........................: ${checks?.values?.passes || 0}/${checks?.values?.passes + checks?.values?.fails || 0} (${((checks?.values?.rate || 0) * 100).toFixed(2)}%)
  Data received.................: ${formatBytes(data.metrics.data_received?.values?.count || 0)}
  Data sent.....................: ${formatBytes(data.metrics.data_sent?.values?.count || 0)}
  HTTP requests.................: ${http_reqs?.values?.count || 0} (${http_reqs?.values?.rate?.toFixed(2) || 0}/s)
  HTTP request duration.........: avg=${http_req_duration?.values?.avg?.toFixed(2) || 0}ms, p95=${http_req_duration?.values?.['p(95)']?.toFixed(2) || 0}ms
  Error rate....................: ${((errors?.values?.rate || 0) * 100).toFixed(2)}%
  
  ===============================================
  `;
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}