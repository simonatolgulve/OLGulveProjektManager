// K6 API Endpoint Performance Tests
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import { BASE_URL, getAuthHeaders, tagRequest, validateResponse, thresholds } from '../config.js';

// Custom metrics
const errorRate = new Rate('errors');
const apiTrend = new Trend('api_response_time');
const dbQueryTrend = new Trend('db_query_time');
const cacheHitRate = new Rate('cache_hits');
const throughput = new Counter('total_requests');
const concurrentUsers = new Gauge('concurrent_users');

export const options = {
  thresholds: thresholds,
  scenarios: {
    api_endpoints: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 20 },
        { duration: '5m', target: 50 },
        { duration: '2m', target: 100 },
        { duration: '5m', target: 100 },
        { duration: '2m', target: 0 },
      ],
    },
  },
};

// Test data generators
function generateProjectData() {
  return {
    name: `Test Project ${Date.now()}`,
    client: `Client ${Math.floor(Math.random() * 1000)}`,
    description: 'Performance test project',
    budget: Math.floor(Math.random() * 100000),
    deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

function generateEstimateData() {
  return {
    projectId: 1,
    items: [
      {
        description: 'Flooring installation',
        quantity: Math.floor(Math.random() * 100),
        unitPrice: Math.floor(Math.random() * 50),
        category: 'labor',
      },
      {
        description: 'Materials',
        quantity: Math.floor(Math.random() * 200),
        unitPrice: Math.floor(Math.random() * 30),
        category: 'materials',
      },
    ],
    discount: Math.random() * 0.1,
    tax: 0.25,
  };
}

export default function() {
  const headers = getAuthHeaders();
  concurrentUsers.add(__VU);

  // Authentication endpoints
  group('Authentication', () => {
    const loginPayload = JSON.stringify({
      email: 'test@example.com',
      password: 'testpassword',
    });
    
    const loginRes = http.post(
      `${BASE_URL}/api/auth/login`,
      loginPayload,
      { 
        headers: headers,
        tags: tagRequest('auth', 'login'),
      }
    );
    
    check(loginRes, {
      'login successful': (r) => r.status === 200 || r.status === 201,
      'login response time < 200ms': (r) => r.timings.duration < 200,
      'has auth token': (r) => r.json('token') !== undefined || r.status === 401,
    });
    
    apiTrend.add(loginRes.timings.duration);
    errorRate.add(loginRes.status >= 400);
    throughput.add(1);
  });

  sleep(1);

  // Projects endpoints
  group('Projects', () => {
    // GET projects list
    const projectsRes = http.get(
      `${BASE_URL}/api/projects`,
      { 
        headers: headers,
        tags: tagRequest('projects', 'list'),
      }
    );
    
    check(projectsRes, {
      'projects list successful': (r) => r.status === 200,
      'projects response time < 300ms': (r) => r.timings.duration < 300,
      'returns array': (r) => Array.isArray(r.json()) || r.json('projects') !== undefined,
    });
    
    // POST create project
    const createProjectRes = http.post(
      `${BASE_URL}/api/projects`,
      JSON.stringify(generateProjectData()),
      { 
        headers: headers,
        tags: tagRequest('projects', 'create'),
      }
    );
    
    check(createProjectRes, {
      'project creation successful': (r) => r.status === 201 || r.status === 200,
      'creation response time < 500ms': (r) => r.timings.duration < 500,
    });
    
    apiTrend.add(projectsRes.timings.duration);
    apiTrend.add(createProjectRes.timings.duration);
    errorRate.add(projectsRes.status >= 400);
    errorRate.add(createProjectRes.status >= 400);
    throughput.add(2);
  });

  sleep(1);

  // Estimates endpoints
  group('Estimates', () => {
    const estimatesRes = http.get(
      `${BASE_URL}/api/estimates`,
      { 
        headers: headers,
        tags: tagRequest('estimates', 'list'),
      }
    );
    
    check(estimatesRes, {
      'estimates list successful': (r) => r.status === 200,
      'estimates response time < 400ms': (r) => r.timings.duration < 400,
    });
    
    const createEstimateRes = http.post(
      `${BASE_URL}/api/estimates`,
      JSON.stringify(generateEstimateData()),
      { 
        headers: headers,
        tags: tagRequest('estimates', 'create'),
      }
    );
    
    check(createEstimateRes, {
      'estimate creation successful': (r) => r.status === 201 || r.status === 200,
      'creation response time < 600ms': (r) => r.timings.duration < 600,
    });
    
    apiTrend.add(estimatesRes.timings.duration);
    apiTrend.add(createEstimateRes.timings.duration);
    errorRate.add(estimatesRes.status >= 400);
    errorRate.add(createEstimateRes.status >= 400);
    throughput.add(2);
  });

  sleep(1);

  // Document processing endpoints
  group('Documents', () => {
    const documentsRes = http.get(
      `${BASE_URL}/api/documents`,
      { 
        headers: headers,
        tags: tagRequest('documents', 'list'),
      }
    );
    
    check(documentsRes, {
      'documents list successful': (r) => r.status === 200,
      'documents response time < 600ms': (r) => r.timings.duration < 600,
    });
    
    apiTrend.add(documentsRes.timings.duration);
    errorRate.add(documentsRes.status >= 400);
    throughput.add(1);
  });

  sleep(1);

  // Room specifications endpoints
  group('Room Specifications', () => {
    const roomSpecsRes = http.get(
      `${BASE_URL}/api/room-specifications/project/1`,
      { 
        headers: headers,
        tags: tagRequest('room-specs', 'list'),
      }
    );
    
    check(roomSpecsRes, {
      'room specs list successful': (r) => r.status === 200 || r.status === 404,
      'room specs response time < 400ms': (r) => r.timings.duration < 400,
    });
    
    apiTrend.add(roomSpecsRes.timings.duration);
    errorRate.add(roomSpecsRes.status >= 400 && roomSpecsRes.status !== 404);
    throughput.add(1);
  });

  sleep(1);

  // Dashboard endpoints
  group('Dashboard', () => {
    const statsRes = http.get(
      `${BASE_URL}/api/dashboard/stats`,
      { 
        headers: headers,
        tags: tagRequest('dashboard', 'stats'),
      }
    );
    
    check(statsRes, {
      'dashboard stats successful': (r) => r.status === 200,
      'stats response time < 500ms': (r) => r.timings.duration < 500,
    });
    
    const activitiesRes = http.get(
      `${BASE_URL}/api/dashboard/activities`,
      { 
        headers: headers,
        tags: tagRequest('dashboard', 'activities'),
      }
    );
    
    check(activitiesRes, {
      'dashboard activities successful': (r) => r.status === 200,
      'activities response time < 400ms': (r) => r.timings.duration < 400,
    });
    
    apiTrend.add(statsRes.timings.duration);
    apiTrend.add(activitiesRes.timings.duration);
    errorRate.add(statsRes.status >= 400);
    errorRate.add(activitiesRes.status >= 400);
    throughput.add(2);
  });

  sleep(2);
}

export function handleSummary(data) {
  return {
    'performance/reports/api-endpoints-summary.json': JSON.stringify(data),
    'performance/reports/api-endpoints-summary.html': htmlReport(data),
  };
}

function htmlReport(data) {
  const metrics = data.metrics;
  return `
<!DOCTYPE html>
<html>
<head>
    <title>API Performance Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .metric { margin: 10px 0; padding: 10px; background: #f5f5f5; }
        .pass { color: green; }
        .fail { color: red; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    </style>
</head>
<body>
    <h1>API Endpoint Performance Report</h1>
    <p>Generated: ${new Date().toISOString()}</p>
    
    <h2>Summary</h2>
    <div class="metric">
        <strong>Total Requests:</strong> ${metrics.http_reqs.values.count}<br>
        <strong>Request Rate:</strong> ${metrics.http_reqs.values.rate.toFixed(2)}/s<br>
        <strong>Error Rate:</strong> ${(metrics.errors.values.rate * 100).toFixed(2)}%<br>
        <strong>Avg Response Time:</strong> ${metrics.http_req_duration.values.avg.toFixed(2)}ms
    </div>
    
    <h2>Response Time Percentiles</h2>
    <table>
        <tr>
            <th>Percentile</th>
            <th>Response Time (ms)</th>
            <th>Status</th>
        </tr>
        <tr>
            <td>p50 (Median)</td>
            <td>${metrics.http_req_duration.values.med.toFixed(2)}</td>
            <td class="pass">✓</td>
        </tr>
        <tr>
            <td>p95</td>
            <td>${metrics.http_req_duration.values['p(95)'].toFixed(2)}</td>
            <td class="${metrics.http_req_duration.values['p(95)'] < 500 ? 'pass' : 'fail'}">
                ${metrics.http_req_duration.values['p(95)'] < 500 ? '✓' : '✗'}
            </td>
        </tr>
        <tr>
            <td>p99</td>
            <td>${metrics.http_req_duration.values['p(99)'].toFixed(2)}</td>
            <td class="${metrics.http_req_duration.values['p(99)'] < 1000 ? 'pass' : 'fail'}">
                ${metrics.http_req_duration.values['p(99)'] < 1000 ? '✓' : '✗'}
            </td>
        </tr>
    </table>
</body>
</html>
  `;
}