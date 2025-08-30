import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import exec from 'k6/execution';

// Custom metrics for spike testing
const errorRate = new Rate('errors');
const spikeResponseTime = new Trend('spike_response_time');
const systemAdaptationTime = new Trend('adaptation_time');
const queuedRequests = new Gauge('queued_requests');
const droppedRequests = new Counter('dropped_requests');
const circuitBreakerTrips = new Counter('circuit_breaker_trips');

// Configuration
const BASE_URL = __ENV.API_URL || 'http://localhost:3000';

// Spike test configuration - sudden traffic surge
export const options = {
  stages: [
    { duration: '30s', target: 100 },   // Normal load
    { duration: '10s', target: 2000 },  // Sudden spike to 2000 users
    { duration: '3m', target: 2000 },   // Maintain spike
    { duration: '10s', target: 100 },   // Quick drop back
    { duration: '1m', target: 100 },    // Stabilization
    { duration: '10s', target: 1500 },  // Second spike
    { duration: '2m', target: 1500 },   // Maintain second spike
    { duration: '30s', target: 0 },     // Ramp down
  ],
  thresholds: {
    'http_req_duration': ['p(95)<3000'], // Allow higher latency during spikes
    'errors': ['rate<0.1'],
    'dropped_requests': ['count<100'],
    'circuit_breaker_trips': ['count<10'],
  },
};

// Track spike handling
let preSpike Metrics = {};
let spikeStartTime = null;
let adaptationComplete = false;

// Authentication with retry logic
function authenticateWithRetry(email, password, maxRetries = 3) {
  let token = null;
  let attempts = 0;
  
  while (!token && attempts < maxRetries) {
    const loginRes = http.post(`${BASE_URL}/api/auth/login`,
      JSON.stringify({ email, password }),
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: '5s',
        tags: { name: 'spike_auth' },
      }
    );
    
    if (loginRes && loginRes.status === 200) {
      token = loginRes.json('token');
    } else if (loginRes && loginRes.status === 503) {
      // Service temporarily unavailable
      queuedRequests.add(1);
      sleep(Math.random() * 2);
    } else {
      errorRate.add(1);
    }
    
    attempts++;
  }
  
  if (!token) {
    droppedRequests.add(1);
  }
  
  return token;
}

// Make request with circuit breaker pattern
function makeRequestWithCircuitBreaker(url, token, method = 'GET', payload = null) {
  const params = {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    timeout: '8s',
    tags: { name: 'spike_request' },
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
    droppedRequests.add(1);
    return null;
  }
  
  const responseTime = new Date() - startTime;
  spikeResponseTime.add(responseTime);
  
  // Check for circuit breaker responses
  if (response && response.status === 503 && response.body.includes('circuit breaker')) {
    circuitBreakerTrips.add(1);
  }
  
  // Check for rate limiting
  if (response && response.status === 429) {
    queuedRequests.add(1);
    const retryAfter = response.headers['Retry-After'];
    if (retryAfter) {
      sleep(parseInt(retryAfter));
    }
  }
  
  return response;
}

// Simulate typical user behavior during normal load
function normalUserBehavior(token) {
  // Dashboard load
  const dashboardRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/dashboard/stats`, token);
  check(dashboardRes, {
    'dashboard loads': (r) => r && r.status === 200,
  });
  
  sleep(1);
  
  // View leads list
  const leadsRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/leads?limit=20`, token);
  check(leadsRes, {
    'leads list loads': (r) => r && r.status === 200,
  });
  
  sleep(2);
  
  // View a specific lead
  const leadId = Math.floor(Math.random() * 100) + 1;
  const leadRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/leads/${leadId}`, token);
  check(leadRes, {
    'lead details load': (r) => r && (r.status === 200 || r.status === 404),
  });
  
  sleep(1);
}

// Aggressive behavior during spike
function spikeUserBehavior(token) {
  // Rapid-fire requests simulating panic refresh or bot behavior
  const requests = [];
  
  for (let i = 0; i < 5; i++) {
    requests.push(
      makeRequestWithCircuitBreaker(`${BASE_URL}/api/dashboard/stats`, token)
    );
    requests.push(
      makeRequestWithCircuitBreaker(`${BASE_URL}/api/projects?limit=50`, token)
    );
    requests.push(
      makeRequestWithCircuitBreaker(`${BASE_URL}/api/leads?limit=50`, token)
    );
  }
  
  let successCount = 0;
  let throttledCount = 0;
  
  requests.forEach(res => {
    if (res && res.status === 200) {
      successCount++;
    } else if (res && res.status === 429) {
      throttledCount++;
    }
  });
  
  check(successCount, {
    'spike requests handled': () => successCount > 0,
    'rate limiting active': () => throttledCount < requests.length,
  });
  
  // Minimal delay between request bursts
  sleep(0.1);
}

// Test auto-scaling response
function testAutoScaling(token) {
  const metricsRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/system/metrics`, token);
  
  if (metricsRes && metricsRes.status === 200) {
    const metrics = metricsRes.json();
    
    check(metrics, {
      'instances scaled': (m) => m.instances > 1,
      'cpu usage managed': (m) => m.avgCpu < 80,
      'memory usage controlled': (m) => m.avgMemory < 80,
    });
    
    return metrics;
  }
  
  return null;
}

// Test queue management during spike
function testQueueManagement(token) {
  // Submit a job to the queue
  const jobRes = makeRequestWithCircuitBreaker(
    `${BASE_URL}/api/jobs/submit`,
    token,
    'POST',
    {
      type: 'REPORT_GENERATION',
      priority: Math.floor(Math.random() * 3),
      data: {
        reportType: 'SUMMARY',
        projectId: Math.floor(Math.random() * 100) + 1,
      },
    }
  );
  
  if (jobRes && jobRes.status === 202) {
    const jobId = jobRes.json('jobId');
    
    // Check job status
    const statusRes = makeRequestWithCircuitBreaker(
      `${BASE_URL}/api/jobs/${jobId}/status`,
      token
    );
    
    check(statusRes, {
      'job queued successfully': (r) => r && r.status === 200,
      'queue not overloaded': (r) => r && r.json('queuePosition') < 1000,
    });
  }
}

// Test graceful degradation
function testGracefulDegradation(token) {
  // Try to access non-critical features
  const features = [
    { url: '/api/analytics/detailed', critical: false },
    { url: '/api/reports/generate', critical: false },
    { url: '/api/ai/suggestions', critical: false },
    { url: '/api/exports/excel', critical: false },
  ];
  
  let degradedCount = 0;
  
  features.forEach(feature => {
    const res = makeRequestWithCircuitBreaker(`${BASE_URL}${feature.url}`, token);
    
    if (res && res.status === 503 && res.body.includes('temporarily disabled')) {
      degradedCount++;
    }
  });
  
  check(degradedCount, {
    'graceful degradation active': () => degradedCount > 0,
  });
  
  // Critical features should still work
  const criticalRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/projects`, token);
  check(criticalRes, {
    'critical features available': (r) => r && r.status === 200,
  });
}

// Monitor adaptation time
function measureAdaptation(token) {
  if (!spikeStartTime) {
    spikeStartTime = new Date();
  }
  
  const healthRes = makeRequestWithCircuitBreaker(`${BASE_URL}/api/health/detailed`, token);
  
  if (healthRes && healthRes.status === 200) {
    const health = healthRes.json();
    
    // Check if system has adapted
    if (health.responseTime < 1000 && health.errorRate < 0.05 && !adaptationComplete) {
      const adaptTime = new Date() - spikeStartTime;
      systemAdaptationTime.add(adaptTime);
      adaptationComplete = true;
      
      console.log(`System adapted to spike in ${adaptTime}ms`);
    }
  }
}

// Main test execution
export default function () {
  const currentVUs = exec.instance.vusActive;
  const stage = exec.test.options.stages[exec.scenario.iterationInTest % exec.test.options.stages.length];
  
  // Determine user credentials based on load
  const users = [
    { email: 'admin@olgulve.dk', password: 'Admin123!' },
    { email: 'manager@olgulve.dk', password: 'Manager123!' },
    { email: 'user@olgulve.dk', password: 'User123!' },
  ];
  
  const user = users[exec.vu.idInTest % users.length];
  const token = authenticateWithRetry(user.email, user.password);
  
  if (!token) {
    return; // Skip iteration if auth failed
  }
  
  // Determine behavior based on current stage
  if (currentVUs < 200) {
    // Normal load behavior
    normalUserBehavior(token);
    
    // Capture pre-spike metrics
    if (!preSpikeMetrics.captured) {
      preSpikeMetrics = {
        captured: true,
        timestamp: new Date(),
        vus: currentVUs,
      };
    }
  } else if (currentVUs > 1000) {
    // Spike behavior
    spikeUserBehavior(token);
    
    // Monitor system adaptation
    if (exec.vu.idInTest % 10 === 0) {
      measureAdaptation(token);
    }
    
    // Test auto-scaling (only for some VUs)
    if (exec.vu.idInTest % 50 === 0) {
      testAutoScaling(token);
    }
    
    // Test queue management
    if (exec.vu.idInTest % 20 === 0) {
      testQueueManagement(token);
    }
    
    // Test graceful degradation
    if (exec.vu.idInTest % 30 === 0) {
      testGracefulDegradation(token);
    }
  } else {
    // Recovery phase - mixed behavior
    if (Math.random() > 0.5) {
      normalUserBehavior(token);
    } else {
      spikeUserBehavior(token);
    }
  }
}

// Setup function
export function setup() {
  console.log('Starting spike test - simulating sudden traffic surges...');
  
  // Warm up the system
  const warmupRes = http.post(`${BASE_URL}/api/auth/login`,
    JSON.stringify({
      email: 'admin@olgulve.dk',
      password: 'Admin123!',
    }),
    {
      headers: { 'Content-Type': 'application/json' },
    }
  );
  
  if (!warmupRes || warmupRes.status !== 200) {
    throw new Error('System not ready for spike test');
  }
  
  return {
    startTime: new Date(),
    initialMetrics: {
      timestamp: new Date(),
    },
  };
}

// Teardown function
export function teardown(data) {
  const duration = new Date() - data.startTime;
  
  console.log('='.repeat(50));
  console.log('SPIKE TEST RESULTS');
  console.log('='.repeat(50));
  console.log(`Test Duration: ${duration}ms`);
  console.log(`System Adapted: ${adaptationComplete ? 'Yes' : 'No'}`);
  console.log(`Circuit Breaker Trips: ${circuitBreakerTrips.value || 0}`);
  console.log(`Dropped Requests: ${droppedRequests.value || 0}`);
  console.log('='.repeat(50));
  
  // Verify system recovery
  const healthRes = http.get(`${BASE_URL}/api/health`);
  if (healthRes && healthRes.status === 200) {
    console.log('✓ System healthy after spike test');
  } else {
    console.log('⚠ System still recovering from spike');
  }
}