import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import ws from 'k6/ws';
import { randomItem } from 'https://jslib.k6.io/k6-utils/1.2.0/index.js';

// Custom metrics
const errorRate = new Rate('errors');
const apiDuration = new Trend('api_duration');
const dbDuration = new Trend('db_duration');
const wsConnections = new Gauge('ws_connections');
const requestsPerEndpoint = new Counter('requests_per_endpoint');

// Configuration
const BASE_URL = __ENV.API_URL || 'http://localhost:3000';
const WS_URL = __ENV.WS_URL || 'ws://localhost:3000';

// Test configuration for normal load (100 concurrent users)
export const options = {
  stages: [
    { duration: '2m', target: 100 },  // Ramp up to 100 users over 2 minutes
    { duration: '10m', target: 100 }, // Stay at 100 users for 10 minutes
    { duration: '1m', target: 0 },    // Ramp down to 0 users over 1 minute
  ],
  thresholds: {
    'http_req_duration': ['p(95)<200', 'p(99)<500'],
    'http_req_failed': ['rate<0.001'],
    'errors': ['rate<0.001'],
    'api_duration': ['p(95)<200'],
    'db_duration': ['p(95)<50'],
    'http_reqs': ['rate>1000'],
  },
};

// Test data
const testUsers = new SharedArray('users', function () {
  return [
    { email: 'admin@olgulve.dk', password: 'Admin123!', role: 'admin' },
    { email: 'manager@olgulve.dk', password: 'Manager123!', role: 'manager' },
    { email: 'user@olgulve.dk', password: 'User123!', role: 'user' },
  ];
});

// Helper functions
function authenticateUser(user) {
  const loginPayload = JSON.stringify({
    email: user.email,
    password: user.password,
  });

  const loginRes = http.post(`${BASE_URL}/api/auth/login`, loginPayload, {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'auth_login' },
  });

  check(loginRes, {
    'login successful': (r) => r.status === 200,
    'token received': (r) => r.json('token') !== undefined,
  });

  if (loginRes.status !== 200) {
    errorRate.add(1);
    return null;
  }

  errorRate.add(0);
  return loginRes.json('token');
}

function makeAuthRequest(url, token, method = 'GET', payload = null) {
  const params = {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };

  let response;
  const startTime = new Date();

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
  requestsPerEndpoint.add(1, { endpoint: url });

  return response;
}

// Test scenarios
function testLeadsCRUD(token) {
  // Create a lead
  const createLeadPayload = {
    name: `Test Lead ${__VU}_${__ITER}`,
    email: `lead${__VU}_${__ITER}@test.com`,
    phone: '+4512345678',
    address: 'Test Address 123',
    city: 'Copenhagen',
    postalCode: '2100',
    source: 'Website',
    status: 'NEW',
  };

  const createRes = makeAuthRequest(`${BASE_URL}/api/leads`, token, 'POST', createLeadPayload);
  check(createRes, {
    'lead created': (r) => r.status === 201,
    'lead has id': (r) => r.json('id') !== undefined,
  });

  if (createRes.status === 201) {
    const leadId = createRes.json('id');

    // Get the lead
    const getRes = makeAuthRequest(`${BASE_URL}/api/leads/${leadId}`, token);
    check(getRes, {
      'lead retrieved': (r) => r.status === 200,
      'lead data correct': (r) => r.json('name') === createLeadPayload.name,
    });

    // Update the lead
    const updatePayload = { status: 'CONTACTED' };
    const updateRes = makeAuthRequest(`${BASE_URL}/api/leads/${leadId}`, token, 'PUT', updatePayload);
    check(updateRes, {
      'lead updated': (r) => r.status === 200,
      'status changed': (r) => r.json('status') === 'CONTACTED',
    });

    // Delete the lead
    const deleteRes = makeAuthRequest(`${BASE_URL}/api/leads/${leadId}`, token, 'DELETE');
    check(deleteRes, {
      'lead deleted': (r) => r.status === 204 || r.status === 200,
    });
  }
}

function testProjectsOperations(token) {
  // Create a project
  const createProjectPayload = {
    name: `Test Project ${__VU}_${__ITER}`,
    description: 'Performance test project',
    startDate: new Date().toISOString(),
    endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    budget: 100000,
    status: 'PLANNING',
    clientName: `Client ${__VU}`,
    clientEmail: `client${__VU}@test.com`,
  };

  const createRes = makeAuthRequest(`${BASE_URL}/api/projects`, token, 'POST', createProjectPayload);
  check(createRes, {
    'project created': (r) => r.status === 201,
    'project has id': (r) => r.json('id') !== undefined,
  });

  if (createRes.status === 201) {
    const projectId = createRes.json('id');

    // Get project details
    const getRes = makeAuthRequest(`${BASE_URL}/api/projects/${projectId}`, token);
    check(getRes, {
      'project retrieved': (r) => r.status === 200,
    });

    // Get project statistics
    const statsRes = makeAuthRequest(`${BASE_URL}/api/projects/${projectId}/stats`, token);
    check(statsRes, {
      'stats retrieved': (r) => r.status === 200,
    });

    // Update project
    const updatePayload = { status: 'IN_PROGRESS' };
    const updateRes = makeAuthRequest(`${BASE_URL}/api/projects/${projectId}`, token, 'PUT', updatePayload);
    check(updateRes, {
      'project updated': (r) => r.status === 200,
    });
  }
}

function testEstimationOperations(token) {
  // Create an estimate
  const createEstimatePayload = {
    projectId: 1, // Assuming project with ID 1 exists
    roomType: 'LIVING_ROOM',
    area: 50,
    floorType: 'HARDWOOD',
    laborHours: 10,
    materialCost: 5000,
    laborCost: 2000,
    totalCost: 7000,
  };

  const createRes = makeAuthRequest(`${BASE_URL}/api/estimates`, token, 'POST', createEstimatePayload);
  check(createRes, {
    'estimate created': (r) => r.status === 201 || r.status === 200,
  });

  // Get estimation templates
  const templatesRes = makeAuthRequest(`${BASE_URL}/api/estimation-templates`, token);
  check(templatesRes, {
    'templates retrieved': (r) => r.status === 200,
    'templates is array': (r) => Array.isArray(r.json()),
  });

  // Calculate estimation
  const calculatePayload = {
    roomType: 'BEDROOM',
    area: 25,
    floorType: 'CARPET',
  };

  const calculateRes = makeAuthRequest(`${BASE_URL}/api/room-specifications/calculate`, token, 'POST', calculatePayload);
  check(calculateRes, {
    'calculation successful': (r) => r.status === 200,
    'calculation has total': (r) => r.json('totalCost') !== undefined,
  });
}

function testFileUpload(token) {
  // Simulate file upload
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(7);
  const fileContent = 'This is a test file for performance testing';
  const fileName = `test_${__VU}_${__ITER}.pdf`;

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
    tags: { name: 'file_upload' },
  });

  check(uploadRes, {
    'file uploaded': (r) => r.status === 201 || r.status === 200,
  });

  if (uploadRes.status === 201 || uploadRes.status === 200) {
    const documentId = uploadRes.json('id');
    
    // Get document metadata
    const metadataRes = makeAuthRequest(`${BASE_URL}/api/documents/${documentId}/metadata`, token);
    check(metadataRes, {
      'metadata retrieved': (r) => r.status === 200,
    });
  }
}

function testWebSocketConnection(token) {
  const url = `${WS_URL}/socket.io/?token=${token}`;
  
  const res = ws.connect(url, {}, function (socket) {
    socket.on('open', () => {
      wsConnections.add(1);
      
      // Send a message
      socket.send(JSON.stringify({
        type: 'join_room',
        room: `project_${__VU}`,
      }));

      // Simulate real-time updates
      socket.send(JSON.stringify({
        type: 'update_estimation',
        data: {
          projectId: 1,
          roomId: 1,
          area: Math.random() * 100,
        },
      }));
    });

    socket.on('message', (data) => {
      check(data, {
        'ws message received': () => data !== null,
      });
    });

    socket.on('close', () => {
      wsConnections.add(-1);
    });

    socket.on('error', (e) => {
      console.error('WebSocket error:', e);
      errorRate.add(1);
    });

    // Keep connection open for 30 seconds
    socket.setTimeout(function () {
      socket.close();
    }, 30000);
  });

  check(res, {
    'ws connection established': (r) => r.status === 101,
  });
}

function testDashboardQueries(token) {
  // Test dashboard stats endpoint
  const statsRes = makeAuthRequest(`${BASE_URL}/api/dashboard/stats`, token);
  check(statsRes, {
    'dashboard stats retrieved': (r) => r.status === 200,
    'stats has leads count': (r) => r.json('leadsCount') !== undefined,
    'stats has projects count': (r) => r.json('projectsCount') !== undefined,
  });

  // Test activities endpoint
  const activitiesRes = makeAuthRequest(`${BASE_URL}/api/dashboard/activities`, token);
  check(activitiesRes, {
    'activities retrieved': (r) => r.status === 200,
    'activities is array': (r) => Array.isArray(r.json()),
  });

  // Test revenue endpoint
  const revenueRes = makeAuthRequest(`${BASE_URL}/api/dashboard/revenue`, token);
  check(revenueRes, {
    'revenue data retrieved': (r) => r.status === 200,
  });
}

function testSearchAndFilter(token) {
  // Test lead search
  const leadSearchRes = makeAuthRequest(`${BASE_URL}/api/leads?search=test&status=NEW&limit=10`, token);
  check(leadSearchRes, {
    'lead search successful': (r) => r.status === 200,
    'search returns array': (r) => Array.isArray(r.json()),
  });

  // Test project filter
  const projectFilterRes = makeAuthRequest(`${BASE_URL}/api/projects?status=IN_PROGRESS&limit=10`, token);
  check(projectFilterRes, {
    'project filter successful': (r) => r.status === 200,
    'filter returns array': (r) => Array.isArray(r.json()),
  });

  // Test pagination
  const paginationRes = makeAuthRequest(`${BASE_URL}/api/projects?page=1&limit=20`, token);
  check(paginationRes, {
    'pagination successful': (r) => r.status === 200,
    'pagination has metadata': (r) => r.json('total') !== undefined,
  });
}

// Main test execution
export default function () {
  // Select a random user for this VU
  const user = randomItem(testUsers);
  
  // Authenticate
  const token = authenticateUser(user);
  if (!token) {
    console.error('Authentication failed');
    return;
  }

  // Execute different test scenarios based on user role
  switch (user.role) {
    case 'admin':
      testLeadsCRUD(token);
      testProjectsOperations(token);
      testEstimationOperations(token);
      testDashboardQueries(token);
      testSearchAndFilter(token);
      break;
    case 'manager':
      testProjectsOperations(token);
      testEstimationOperations(token);
      testDashboardQueries(token);
      break;
    case 'user':
      testEstimationOperations(token);
      testSearchAndFilter(token);
      break;
  }

  // Common operations for all users
  testFileUpload(token);
  
  // Test WebSocket for 20% of VUs to avoid connection overload
  if (__VU % 5 === 0) {
    testWebSocketConnection(token);
  }

  // Think time between iterations
  sleep(Math.random() * 3 + 1);
}

// Teardown function
export function teardown(data) {
  console.log('Test completed. Generating summary...');
}