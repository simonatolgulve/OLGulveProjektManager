import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const requestDuration = new Trend('req_duration');
const apiThroughput = new Counter('api_throughput');

export const options = {
  stages: [
    { duration: '30s', target: 10 },   // Ramp up to 10 users
    { duration: '1m', target: 50 },    // Ramp up to 50 users  
    { duration: '2m', target: 100 },   // Stay at 100 users
    { duration: '1m', target: 50 },    // Ramp down to 50 users
    { duration: '30s', target: 0 },    // Ramp down to 0 users
  ],
  thresholds: {
    'http_req_duration': ['p(95)<500'],
    'http_req_failed': ['rate<0.1'],
    'errors': ['rate<0.1'],
  },
};

const BASE_URL = 'http://localhost:8080';

export default function () {
  // Weighted endpoint distribution
  const rand = Math.random();
  
  let response;
  let endpoint;
  
  if (rand < 0.4) {
    // 40% - Health check
    endpoint = '/health';
    response = http.get(`${BASE_URL}${endpoint}`);
  } else if (rand < 0.6) {
    // 20% - Projects endpoint
    endpoint = '/api/projects';
    response = http.get(`${BASE_URL}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
    });
  } else if (rand < 0.8) {
    // 20% - Dashboard stats
    endpoint = '/api/dashboard/stats';
    response = http.get(`${BASE_URL}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
    });
  } else if (rand < 0.9) {
    // 10% - Financial overview
    endpoint = '/api/financial-overview/dashboard';
    response = http.get(`${BASE_URL}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
    });
  } else {
    // 10% - Leads
    endpoint = '/api/leads';
    response = http.get(`${BASE_URL}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
    });
  }
  
  // Record metrics
  const success = check(response, {
    'status is 200': (r) => r.status === 200,
    'response time < 500ms': (r) => r.timings.duration < 500,
  });
  
  errorRate.add(!success);
  requestDuration.add(response.timings.duration);
  apiThroughput.add(1);
  
  // Think time
  sleep(Math.random() * 2 + 0.5);
}

export function handleSummary(data) {
  const checks = data.metrics.checks;
  const reqs = data.metrics.http_reqs;
  const duration = data.metrics.http_req_duration;
  const failed = data.metrics.http_req_failed;
  
  console.log('\n========== Performance Baseline Report ==========\n');
  console.log('Test Configuration:');
  console.log('  - Peak Load: 100 virtual users');
  console.log('  - Test Duration: 5 minutes');
  console.log('  - Target: HAProxy Load Balancer (port 8080)');
  console.log('  - Backend Instances: 2 active (ports 3001, 3335)\n');
  
  console.log('Key Metrics:');
  console.log(`  ✓ Total Requests: ${reqs ? reqs.values.count : 0}`);
  console.log(`  ✓ Requests/sec: ${reqs ? reqs.values.rate.toFixed(2) : 0}`);
  console.log(`  ✓ Success Rate: ${checks ? (checks.values.rate * 100).toFixed(2) : 0}%`);
  console.log(`  ✓ Error Rate: ${failed ? (failed.values.rate * 100).toFixed(2) : 0}%\n`);
  
  console.log('Response Time Percentiles:');
  if (duration && duration.values) {
    console.log(`  ✓ p50: ${duration.values.med ? duration.values.med.toFixed(2) : 0}ms`);
    console.log(`  ✓ p90: ${duration.values['p(90)'] ? duration.values['p(90)'].toFixed(2) : 0}ms`);
    console.log(`  ✓ p95: ${duration.values['p(95)'] ? duration.values['p(95)'].toFixed(2) : 0}ms`);
    console.log(`  ✓ p99: ${duration.values['p(99)'] ? duration.values['p(99)'].toFixed(2) : 0}ms\n`);
  }
  
  console.log('Threshold Results:');
  console.log(`  ${duration && duration.values && duration.values['p(95)'] < 500 ? '✅' : '❌'} p95 response time < 500ms`);
  console.log(`  ${failed && failed.values.rate < 0.1 ? '✅' : '❌'} Error rate < 10%`);
  
  console.log('\n=================================================\n');
  
  return {
    'stdout': JSON.stringify(data, null, 2),
  };
}