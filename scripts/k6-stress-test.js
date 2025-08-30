import http from 'k6/http';
import { check, sleep } from 'k6';

// Stress test - gradually increase load until breaking point
export const options = {
  stages: [
    { duration: '2m', target: 100 },   // Below normal load
    { duration: '5m', target: 100 },   // Normal load
    { duration: '2m', target: 200 },   // Around breaking point
    { duration: '5m', target: 200 },   // At breaking point
    { duration: '2m', target: 300 },   // Beyond breaking point
    { duration: '5m', target: 300 },   // Beyond breaking point
    { duration: '10m', target: 0 },    // Recovery stage
  ],
  thresholds: {
    http_req_duration: ['p(99)<2000'], // 99% of requests under 2s
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3001';

export default function () {
  const res = http.post(`${BASE_URL}/api/projects`, 
    JSON.stringify({
      name: `Stress Test Project ${Date.now()}`,
      description: 'Generated during stress testing',
      status: 'ACTIVE',
    }), {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer test-token',
    },
  });

  check(res, {
    'status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'response time < 2000ms': (r) => r.timings.duration < 2000,
  });

  sleep(1);
}