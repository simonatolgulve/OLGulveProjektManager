import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import exec from 'k6/execution';

// Custom metrics for endurance testing
const errorRate = new Rate('errors');
const memoryLeakIndicator = new Trend('memory_usage_trend');
const performanceDegradation = new Trend('performance_degradation');
const resourceExhaustion = new Counter('resource_exhaustion_events');
const connectionPoolUtilization = new Gauge('connection_pool_usage');
const cacheEfficiency = new Rate('cache_efficiency');
const gcPressure = new Counter('gc_pressure_events');

// Configuration
const BASE_URL = __ENV.API_URL || 'http://localhost:3000';

// Endurance test configuration - sustained load over extended period
export const options = {
  stages: [
    { duration: '5m', target: 200 },   // Ramp up
    { duration: '2h', target: 200 },   // Sustained load for 2 hours
    { duration: '5m', target: 0 },     // Ramp down
  ],
  thresholds: {
    'http_req_duration': ['p(95)<500', 'p(99)<1000'],
    'http_req_failed': ['rate<0.001'],
    'errors': ['rate<0.001'],
    'performance_degradation': ['p(95)<100'], // Max 100ms degradation
    'resource_exhaustion_events': ['count<10'],
    'cache_efficiency': ['rate>0.8'],
  },
};

// Baseline metrics for degradation detection
let baselineMetrics = null;
let checkpointMetrics = [];
const CHECKPOINT_INTERVAL = 5 * 60 * 1000; // 5 minutes
let lastCheckpoint = Date.now();

// Helper to track performance over time
function trackPerformanceDegradation(currentMetric, baselineMetric) {
  if (baselineMetric && baselineMetric > 0) {
    const degradation = currentMetric - baselineMetric;
    performanceDegradation.add(degradation);
    return degradation;
  }
  return 0;
}

// Authenticated request with performance tracking
function makeEnduranceRequest(url, token, method = 'GET', payload = null) {
  const params = {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    timeout: '30s',
    tags: { name: 'endurance_request' },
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
    errorRate.add(1);
    resourceExhaustion.add(1);
    return null;
  }
  
  const responseTime = new Date() - startTime;
  
  // Track degradation from baseline
  if (baselineMetrics && baselineMetrics.avgResponseTime) {
    trackPerformanceDegradation(responseTime, baselineMetrics.avgResponseTime);
  }
  
  // Check for resource exhaustion indicators
  if (response) {
    if (response.headers['X-Connection-Pool-Usage']) {
      const poolUsage = parseFloat(response.headers['X-Connection-Pool-Usage']);
      connectionPoolUtilization.add(poolUsage);
      
      if (poolUsage > 0.9) {
        resourceExhaustion.add(1);
      }
    }
    
    if (response.headers['X-Cache-Hit']) {
      cacheEfficiency.add(response.headers['X-Cache-Hit'] === 'true' ? 1 : 0);
    }
    
    if (response.body && response.body.includes('out of memory')) {
      gcPressure.add(1);
      resourceExhaustion.add(1);
    }
  }
  
  return response;
}

// Simulate realistic user session over time
function simulateUserSession(token) {
  const sessionDuration = 15 * 60 * 1000; // 15 minute sessions
  const sessionStart = Date.now();
  const actions = [];
  
  while (Date.now() - sessionStart < sessionDuration) {
    // Dashboard view
    const dashboardRes = makeEnduranceRequest(`${BASE_URL}/api/dashboard/stats`, token);
    actions.push({
      action: 'dashboard',
      success: dashboardRes && dashboardRes.status === 200,
      time: dashboardRes ? dashboardRes.timings.duration : null,
    });
    
    sleep(Math.random() * 5 + 2);
    
    // List projects
    const projectsRes = makeEnduranceRequest(`${BASE_URL}/api/projects?limit=20`, token);
    actions.push({
      action: 'projects_list',
      success: projectsRes && projectsRes.status === 200,
      time: projectsRes ? projectsRes.timings.duration : null,
    });
    
    sleep(Math.random() * 3 + 1);
    
    // View specific project
    const projectId = Math.floor(Math.random() * 100) + 1;
    const projectRes = makeEnduranceRequest(`${BASE_URL}/api/projects/${projectId}`, token);
    actions.push({
      action: 'project_detail',
      success: projectRes && (projectRes.status === 200 || projectRes.status === 404),
      time: projectRes ? projectRes.timings.duration : null,
    });
    
    sleep(Math.random() * 10 + 5);
    
    // Occasional write operation
    if (Math.random() > 0.8) {
      const createLeadRes = makeEnduranceRequest(
        `${BASE_URL}/api/leads`,
        token,
        'POST',
        {
          name: `Endurance Test Lead ${Date.now()}`,
          email: `endurance${Date.now()}@test.com`,
          phone: '+4512345678',
          status: 'NEW',
        }
      );
      
      actions.push({
        action: 'create_lead',
        success: createLeadRes && createLeadRes.status === 201,
        time: createLeadRes ? createLeadRes.timings.duration : null,
      });
      
      // Clean up created lead
      if (createLeadRes && createLeadRes.status === 201) {
        const leadId = createLeadRes.json('id');
        sleep(2);
        makeEnduranceRequest(`${BASE_URL}/api/leads/${leadId}`, token, 'DELETE');
      }
    }
    
    sleep(Math.random() * 20 + 10);
  }
  
  return actions;
}

// Test for memory leaks
function testMemoryLeaks(token) {
  // Request system metrics
  const metricsRes = makeEnduranceRequest(`${BASE_URL}/api/system/metrics`, token);
  
  if (metricsRes && metricsRes.status === 200) {
    const metrics = metricsRes.json();
    
    if (metrics.memory) {
      memoryLeakIndicator.add(metrics.memory.heapUsed);
      
      // Check for steady memory growth
      if (checkpointMetrics.length > 0) {
        const firstCheckpoint = checkpointMetrics[0];
        const memoryGrowth = metrics.memory.heapUsed - firstCheckpoint.memory;
        const timeElapsed = Date.now() - firstCheckpoint.timestamp;
        const growthRate = memoryGrowth / (timeElapsed / 1000 / 60); // bytes per minute
        
        check(growthRate, {
          'memory growth acceptable': (r) => r < 1024 * 1024, // Less than 1MB per minute
        });
      }
    }
    
    return metrics;
  }
  
  return null;
}

// Test connection pool stability
function testConnectionPoolStability(token) {
  const concurrentQueries = 10;
  const queries = [];
  
  for (let i = 0; i < concurrentQueries; i++) {
    queries.push(
      makeEnduranceRequest(
        `${BASE_URL}/api/projects?page=${i + 1}&limit=10`,
        token
      )
    );
  }
  
  let successCount = 0;
  let poolErrors = 0;
  
  queries.forEach(res => {
    if (res && res.status === 200) {
      successCount++;
    } else if (res && res.body && res.body.includes('connection pool')) {
      poolErrors++;
    }
  });
  
  check(successCount, {
    'connection pool stable': () => successCount === concurrentQueries,
    'no pool exhaustion': () => poolErrors === 0,
  });
}

// Test cache stability over time
function testCacheStability(token) {
  const cacheTestKeys = [
    'dashboard_stats',
    'projects_list',
    'leads_summary',
    'financial_overview',
  ];
  
  const cacheResults = [];
  
  // First pass - populate cache
  cacheTestKeys.forEach(key => {
    const res = makeEnduranceRequest(`${BASE_URL}/api/cache-test/${key}`, token);
    cacheResults.push({
      key,
      firstPass: res && res.status === 200,
      cacheHit: res && res.headers['X-Cache-Hit'] === 'true',
    });
  });
  
  sleep(1);
  
  // Second pass - should hit cache
  cacheTestKeys.forEach((key, index) => {
    const res = makeEnduranceRequest(`${BASE_URL}/api/cache-test/${key}`, token);
    cacheResults[index].secondPass = res && res.status === 200;
    cacheResults[index].secondCacheHit = res && res.headers['X-Cache-Hit'] === 'true';
  });
  
  const cacheHitCount = cacheResults.filter(r => r.secondCacheHit).length;
  
  check(cacheHitCount, {
    'cache functioning properly': () => cacheHitCount >= cacheTestKeys.length * 0.8,
  });
}

// Test file handle and resource cleanup
function testResourceCleanup(token) {
  // Upload and process multiple files
  for (let i = 0; i < 5; i++) {
    const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(7);
    const fileContent = `Endurance test file ${i} content`;
    const fileName = `endurance_${exec.vu.idInTest}_${i}.txt`;
    
    const body = `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
      `Content-Type: text/plain\r\n\r\n` +
      `${fileContent}\r\n` +
      `--${boundary}--\r\n`;
    
    const uploadRes = http.post(`${BASE_URL}/api/documents/upload`, body, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      timeout: '30s',
      tags: { name: 'endurance_file_upload' },
    });
    
    if (uploadRes && (uploadRes.status === 201 || uploadRes.status === 200)) {
      const documentId = uploadRes.json('id');
      
      // Delete after processing
      sleep(2);
      makeEnduranceRequest(`${BASE_URL}/api/documents/${documentId}`, token, 'DELETE');
    }
  }
  
  // Check for file handle leaks
  const systemRes = makeEnduranceRequest(`${BASE_URL}/api/system/file-handles`, token);
  if (systemRes && systemRes.status === 200) {
    const handles = systemRes.json('openHandles');
    check(handles, {
      'file handles not leaking': () => handles < 1000,
    });
  }
}

// Periodic checkpoint to track degradation
function createCheckpoint(token) {
  const now = Date.now();
  
  if (now - lastCheckpoint >= CHECKPOINT_INTERVAL) {
    const metrics = testMemoryLeaks(token);
    
    if (metrics) {
      checkpointMetrics.push({
        timestamp: now,
        memory: metrics.memory ? metrics.memory.heapUsed : 0,
        cpu: metrics.cpu || 0,
        connections: metrics.connections || 0,
        iteration: exec.scenario.iterationInTest,
      });
      
      lastCheckpoint = now;
      
      console.log(`Checkpoint ${checkpointMetrics.length}: Memory=${metrics.memory?.heapUsed}, CPU=${metrics.cpu}%`);
    }
  }
}

// Main test execution
export default function () {
  // Authenticate
  const users = [
    { email: 'admin@olgulve.dk', password: 'Admin123!' },
    { email: 'manager@olgulve.dk', password: 'Manager123!' },
    { email: 'user@olgulve.dk', password: 'User123!' },
  ];
  
  const user = users[exec.vu.idInTest % users.length];
  
  const loginRes = http.post(`${BASE_URL}/api/auth/login`,
    JSON.stringify(user),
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
  
  // Capture baseline metrics in first iteration
  if (!baselineMetrics && exec.scenario.iterationInTest < 10) {
    const dashboardRes = makeEnduranceRequest(`${BASE_URL}/api/dashboard/stats`, token);
    if (dashboardRes) {
      baselineMetrics = {
        avgResponseTime: dashboardRes.timings.duration,
        timestamp: Date.now(),
      };
    }
  }
  
  // Execute different test patterns
  const testPattern = exec.vu.idInTest % 5;
  
  switch (testPattern) {
    case 0:
      // Regular user session
      simulateUserSession(token);
      break;
    case 1:
      // Connection pool testing
      testConnectionPoolStability(token);
      break;
    case 2:
      // Cache stability testing
      testCacheStability(token);
      break;
    case 3:
      // Resource cleanup testing
      testResourceCleanup(token);
      break;
    case 4:
      // Memory leak detection
      testMemoryLeaks(token);
      break;
  }
  
  // Periodic checkpoint for all VUs
  if (exec.vu.idInTest === 1) {
    createCheckpoint(token);
  }
  
  // Realistic think time
  sleep(Math.random() * 10 + 5);
}

// Setup function
export function setup() {
  console.log('Starting endurance test - 2+ hour sustained load test...');
  console.log('Monitoring for: memory leaks, resource exhaustion, performance degradation');
  
  // Initial health check
  const healthRes = http.get(`${BASE_URL}/api/health`);
  if (!healthRes || healthRes.status !== 200) {
    throw new Error('System not healthy at test start');
  }
  
  return {
    startTime: new Date(),
    initialHealth: healthRes.json(),
  };
}

// Teardown function
export function teardown(data) {
  const duration = new Date() - data.startTime;
  const hours = Math.floor(duration / 1000 / 60 / 60);
  const minutes = Math.floor((duration / 1000 / 60) % 60);
  
  console.log('='.repeat(50));
  console.log('ENDURANCE TEST RESULTS');
  console.log('='.repeat(50));
  console.log(`Test Duration: ${hours}h ${minutes}m`);
  console.log(`Checkpoints Created: ${checkpointMetrics.length}`);
  
  // Analyze degradation
  if (checkpointMetrics.length > 1) {
    const first = checkpointMetrics[0];
    const last = checkpointMetrics[checkpointMetrics.length - 1];
    
    const memoryGrowth = last.memory - first.memory;
    const memoryGrowthPercent = (memoryGrowth / first.memory) * 100;
    
    console.log(`Memory Growth: ${memoryGrowth} bytes (${memoryGrowthPercent.toFixed(2)}%)`);
    
    if (memoryGrowthPercent > 50) {
      console.log('⚠ WARNING: Significant memory growth detected - possible memory leak');
    } else if (memoryGrowthPercent > 20) {
      console.log('⚠ NOTICE: Moderate memory growth detected');
    } else {
      console.log('✓ Memory usage stable');
    }
  }
  
  // Final health check
  const finalHealthRes = http.get(`${BASE_URL}/api/health`);
  if (finalHealthRes && finalHealthRes.status === 200) {
    const finalHealth = finalHealthRes.json();
    console.log('✓ System healthy after endurance test');
    console.log(`  Final Memory: ${finalHealth.memory || 'N/A'}`);
    console.log(`  Final CPU: ${finalHealth.cpu || 'N/A'}`);
  } else {
    console.log('⚠ System health check failed after endurance test');
  }
  
  console.log('='.repeat(50));
}