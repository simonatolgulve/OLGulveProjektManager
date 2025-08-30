// Performance Test Configuration
export const TEST_CONFIG = {
  // API Configuration
  api: {
    baseUrl: process.env.API_BASE_URL || 'http://localhost:3000',
    wsUrl: process.env.WS_URL || 'ws://localhost:3000',
    timeout: 30000,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    }
  },

  // Web Application Configuration
  web: {
    baseUrl: process.env.WEB_BASE_URL || 'http://localhost:3001',
    timeout: 60000
  },

  // Database Configuration
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'olgulve_db',
    user: process.env.DB_USER || 'olgulve',
    password: process.env.DB_PASSWORD || 'changeme',
    poolSize: 25
  },

  // Test User Accounts
  users: {
    admin: {
      email: 'admin@olgulve.dk',
      password: 'Admin123!'
    },
    manager: {
      email: 'manager@olgulve.dk',
      password: 'Manager123!'
    },
    user: {
      email: 'user@olgulve.dk',
      password: 'User123!'
    }
  },

  // Performance Thresholds (SLA Requirements)
  thresholds: {
    api: {
      p95ResponseTime: 200, // 95th percentile response time in ms
      p99ResponseTime: 500, // 99th percentile response time in ms
      errorRate: 0.001,     // 0.1% error rate
      rps: 1000             // Requests per second
    },
    web: {
      fcp: 2000,            // First Contentful Paint in ms
      lcp: 2500,            // Largest Contentful Paint in ms
      tti: 3500,            // Time to Interactive in ms
      cls: 0.1,             // Cumulative Layout Shift
      fid: 100              // First Input Delay in ms
    },
    database: {
      queryTime: 50,        // Query execution time in ms
      connectionTime: 100,  // Connection establishment time in ms
      poolUtilization: 0.8  // Maximum pool utilization
    }
  },

  // Load Testing Scenarios
  scenarios: {
    normal: {
      vus: 100,             // Virtual users
      duration: '10m',      // Test duration
      rampUp: '2m',        // Ramp-up time
      rampDown: '1m'       // Ramp-down time
    },
    peak: {
      vus: 500,
      duration: '15m',
      rampUp: '3m',
      rampDown: '2m'
    },
    stress: {
      vus: 1000,
      duration: '20m',
      rampUp: '5m',
      rampDown: '3m'
    },
    spike: {
      vus: 2000,
      duration: '5m',
      rampUp: '30s',
      rampDown: '30s'
    },
    endurance: {
      vus: 200,
      duration: '2h',
      rampUp: '5m',
      rampDown: '5m'
    }
  },

  // Test Data
  testData: {
    leadCount: 1000,
    projectCount: 500,
    documentCount: 200,
    roomCount: 50,
    fileSize: {
      small: 1024 * 1024,      // 1MB
      medium: 5 * 1024 * 1024,  // 5MB
      large: 20 * 1024 * 1024   // 20MB
    }
  },

  // Monitoring Configuration
  monitoring: {
    interval: 5000,        // Monitoring interval in ms
    metricsPort: 9090,    // Metrics export port
    grafanaUrl: process.env.GRAFANA_URL || 'http://localhost:3002',
    prometheusUrl: process.env.PROMETHEUS_URL || 'http://localhost:9091'
  },

  // Reporting Configuration
  reporting: {
    outputDir: './reports',
    formats: ['html', 'json', 'csv'],
    screenshots: true,
    video: false,
    traces: true
  }
};

// Helper Functions
export function getAuthHeaders(token) {
  return {
    ...TEST_CONFIG.api.headers,
    'Authorization': `Bearer ${token}`
  };
}

export function getRandomUser() {
  const users = Object.values(TEST_CONFIG.users);
  return users[Math.floor(Math.random() * users.length)];
}

export function getRandomTestData(type) {
  const data = TEST_CONFIG.testData;
  switch (type) {
    case 'lead':
      return generateLead();
    case 'project':
      return generateProject();
    case 'document':
      return generateDocument();
    default:
      return null;
  }
}

function generateLead() {
  return {
    name: `Test Lead ${Date.now()}`,
    email: `lead${Date.now()}@test.com`,
    phone: '+4512345678',
    address: 'Test Address 123',
    city: 'Copenhagen',
    postalCode: '2100',
    source: 'Website',
    status: 'NEW',
    notes: 'Performance test lead'
  };
}

function generateProject() {
  return {
    name: `Test Project ${Date.now()}`,
    description: 'Performance test project',
    startDate: new Date().toISOString(),
    endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    budget: 100000,
    status: 'PLANNING',
    clientName: `Client ${Date.now()}`,
    clientEmail: `client${Date.now()}@test.com`
  };
}

function generateDocument() {
  return {
    name: `Document ${Date.now()}.pdf`,
    type: 'application/pdf',
    size: TEST_CONFIG.testData.fileSize.medium,
    content: Buffer.alloc(TEST_CONFIG.testData.fileSize.medium).toString('base64')
  };
}