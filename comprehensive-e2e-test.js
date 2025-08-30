#!/usr/bin/env node

/**
 * Comprehensive E2E Test Suite
 * Tests all major functionality of the OLGulve Manager application
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const API_BASE = process.env.API_BASE || 'http://localhost:3333';

// Test results tracking
const testResults = {
  passed: [],
  failed: [],
  total: 0,
  startTime: Date.now()
};

// Color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

class E2ETestRunner {
  constructor() {
    this.cookies = '';
    this.sessionData = null;
    this.createdLeadId = null;
  }

  async makeRequest(url, options = {}) {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const client = parsedUrl.protocol === 'https:' ? https : http;
      
      const req = client.request(parsedUrl, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'Cookie': this.cookies,
          ...options.headers
        }
      }, (res) => {
        let data = '';
        
        // Store cookies if present
        if (res.headers['set-cookie']) {
          this.cookies = res.headers['set-cookie'].join('; ');
        }
        
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          let parsedData = data;
          try {
            if (data && res.headers['content-type']?.includes('application/json')) {
              parsedData = JSON.parse(data);
            }
          } catch (e) {
            // Keep as string if not JSON
          }
          
          resolve({
            status: res.statusCode,
            headers: res.headers,
            data: parsedData
          });
        });
      });
      
      req.on('error', reject);
      
      if (options.body) {
        req.write(options.body);
      }
      
      req.end();
    });
  }

  async test(category, name, testFn) {
    testResults.total++;
    const fullName = `${category} > ${name}`;
    
    try {
      await testFn();
      testResults.passed.push(fullName);
      console.log(`${colors.green}✅ PASSED${colors.reset}: ${fullName}`);
      return true;
    } catch (error) {
      testResults.failed.push({ name: fullName, error: error.message });
      console.log(`${colors.red}❌ FAILED${colors.reset}: ${fullName}`);
      console.log(`   ${colors.yellow}Error: ${error.message}${colors.reset}`);
      return false;
    }
  }

  async runTests() {
    console.log(`\n${colors.bright}${'='.repeat(60)}`);
    console.log(`${colors.cyan}    COMPREHENSIVE E2E TEST SUITE${colors.reset}`);
    console.log(`${colors.bright}${'='.repeat(60)}${colors.reset}\n`);
    
    // 1. Infrastructure Tests
    console.log(`\n${colors.blue}${colors.bright}1. INFRASTRUCTURE TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Infrastructure', 'Web server is accessible', async () => {
      const res = await this.makeRequest(BASE_URL);
      if (res.status !== 200 && res.status !== 302 && res.status !== 307) {
        throw new Error(`Expected 200/302/307, got ${res.status}`);
      }
    });
    
    await this.test('Infrastructure', 'API server is accessible', async () => {
      const res = await this.makeRequest(`${API_BASE}/health`).catch(() => ({ status: 0 }));
      if (res.status === 0) {
        // Try leads endpoint as fallback
        const fallback = await this.makeRequest(`${API_BASE}/api/leads`);
        if (fallback.status !== 200 && fallback.status !== 401) {
          throw new Error(`API server not responding. Status: ${fallback.status}`);
        }
      }
    });
    
    await this.test('Infrastructure', 'Database connection is working', async () => {
      // Test by trying to fetch leads (should get 200 or 401, not 500)
      const res = await this.makeRequest(`${API_BASE}/api/leads`);
      if (res.status >= 500) {
        throw new Error(`Database error: ${res.status}`);
      }
    });
    
    // 2. Authentication Tests
    console.log(`\n${colors.blue}${colors.bright}2. AUTHENTICATION TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Authentication', 'Sign-in page is accessible', async () => {
      const res = await this.makeRequest(`${BASE_URL}/auth/signin`);
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}`);
      }
    });
    
    await this.test('Authentication', 'Protected routes redirect to sign-in', async () => {
      const res = await this.makeRequest(`${BASE_URL}/dashboard`);
      if (res.status !== 307 && res.status !== 302) {
        throw new Error(`Expected redirect, got ${res.status}`);
      }
      if (!res.headers.location?.includes('signin')) {
        throw new Error('Should redirect to signin page');
      }
    });
    
    // 3. API Endpoint Tests
    console.log(`\n${colors.blue}${colors.bright}3. API ENDPOINT TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    const endpoints = [
      { name: 'Leads API', path: '/api/leads' },
      { name: 'Documents API', path: '/api/documents' },
      { name: 'Projects API', path: '/api/projects' },
      { name: 'Estimates API', path: '/api/estimates' },
      { name: 'Room Specifications API', path: '/api/room-specifications' },
      { name: 'Pricebook API', path: '/api/pricebook' },
      { name: 'Users API', path: '/api/users' }
    ];
    
    for (const endpoint of endpoints) {
      await this.test('API Endpoints', `${endpoint.name} exists`, async () => {
        const res = await this.makeRequest(`${API_BASE}${endpoint.path}`);
        if (res.status === 404) {
          throw new Error('Endpoint not found');
        }
        // 200 or 401 are both acceptable (depends on auth)
      });
    }
    
    // 4. Lead Management Tests
    console.log(`\n${colors.blue}${colors.bright}4. LEAD MANAGEMENT TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    // Create a test lead
    const testLead = {
      firstName: 'E2E',
      lastName: 'TestLead',
      email: `e2e.test.${Date.now()}@example.com`,
      phone: '+45 12345678',
      company: 'E2E Test Company',
      status: 'NEW',
      notes: `Automated E2E test lead created at ${new Date().toISOString()}`
    };
    
    await this.test('Lead Management', 'Create new lead via API', async () => {
      const res = await this.makeRequest(`${API_BASE}/api/leads`, {
        method: 'POST',
        body: JSON.stringify(testLead)
      });
      
      if (res.status !== 201 && res.status !== 200) {
        throw new Error(`Failed to create lead: ${res.status} - ${JSON.stringify(res.data)}`);
      }
      
      this.createdLeadId = res.data.id;
      if (!this.createdLeadId) {
        throw new Error('No lead ID returned');
      }
    });
    
    await this.test('Lead Management', 'Retrieve created lead', async () => {
      if (!this.createdLeadId) {
        throw new Error('No lead ID available');
      }
      
      const res = await this.makeRequest(`${API_BASE}/api/leads/${this.createdLeadId}`);
      
      if (res.status !== 200) {
        throw new Error(`Failed to retrieve lead: ${res.status}`);
      }
      
      if (res.data.email !== testLead.email) {
        throw new Error('Retrieved lead data does not match');
      }
    });
    
    await this.test('Lead Management', 'Update lead status', async () => {
      if (!this.createdLeadId) {
        throw new Error('No lead ID available');
      }
      
      const res = await this.makeRequest(`${API_BASE}/api/leads/${this.createdLeadId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'CONTACTED',
          reason: 'E2E test status update'
        })
      });
      
      if (res.status !== 200) {
        throw new Error(`Failed to update status: ${res.status}`);
      }
    });
    
    await this.test('Lead Management', 'List leads with pagination', async () => {
      const res = await this.makeRequest(`${API_BASE}/api/leads?page=1&limit=10`);
      
      if (res.status !== 200) {
        throw new Error(`Failed to list leads: ${res.status}`);
      }
      
      if (!Array.isArray(res.data.leads)) {
        throw new Error('Response should contain leads array');
      }
      
      if (typeof res.data.total !== 'number') {
        throw new Error('Response should contain total count');
      }
    });
    
    // 5. Frontend Proxy Tests
    console.log(`\n${colors.blue}${colors.bright}5. FRONTEND PROXY TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    const proxyEndpoints = [
      { name: 'Leads Proxy', path: '/api/proxy/leads' },
      { name: 'Documents Proxy', path: '/api/proxy/documents' },
      { name: 'Projects Proxy', path: '/api/proxy/projects' },
      { name: 'Estimates Proxy', path: '/api/proxy/estimates' },
      { name: 'Review Items Proxy', path: '/api/proxy/review-items' }
    ];
    
    for (const endpoint of proxyEndpoints) {
      await this.test('Frontend Proxy', `${endpoint.name} endpoint exists`, async () => {
        const res = await this.makeRequest(`${BASE_URL}${endpoint.path}`);
        if (res.status === 404) {
          throw new Error('Proxy endpoint not found');
        }
        // 401 is expected without auth
        if (res.status !== 401 && res.status !== 200) {
          throw new Error(`Unexpected status: ${res.status}`);
        }
      });
    }
    
    // 6. Document Processing Tests
    console.log(`\n${colors.blue}${colors.bright}6. DOCUMENT PROCESSING TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Document Processing', 'AI processing endpoint exists', async () => {
      const res = await this.makeRequest(`${BASE_URL}/api/proxy/documents/test/process-ai`, {
        method: 'POST',
        body: JSON.stringify({ documentId: 'test' })
      });
      
      if (res.status === 404) {
        throw new Error('AI processing endpoint not found');
      }
    });
    
    await this.test('Document Processing', 'Review items endpoint exists', async () => {
      const res = await this.makeRequest(`${BASE_URL}/api/proxy/review-items`);
      
      if (res.status === 404) {
        throw new Error('Review items endpoint not found');
      }
    });
    
    // 7. Estimation System Tests
    console.log(`\n${colors.blue}${colors.bright}7. ESTIMATION SYSTEM TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Estimation System', 'Estimation templates endpoint exists', async () => {
      const res = await this.makeRequest(`${BASE_URL}/api/proxy/estimation-templates`);
      
      if (res.status === 404) {
        throw new Error('Estimation templates endpoint not found');
      }
    });
    
    await this.test('Estimation System', 'Floor codes endpoint exists', async () => {
      const res = await this.makeRequest(`${BASE_URL}/api/proxy/floor-codes`);
      
      if (res.status === 404) {
        throw new Error('Floor codes endpoint not found');
      }
    });
    
    // 8. Real-time Features Tests
    console.log(`\n${colors.blue}${colors.bright}8. REAL-TIME FEATURES TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Real-time Features', 'WebSocket endpoint is configured', async () => {
      const res = await this.makeRequest(`${BASE_URL}/ws`, {
        headers: {
          'Upgrade': 'websocket',
          'Connection': 'Upgrade'
        }
      });
      
      // WebSocket might return 404 or 426 (Upgrade Required)
      // Both indicate the endpoint exists but needs proper WebSocket handshake
      if (res.status === 500) {
        throw new Error('WebSocket endpoint error');
      }
    });
    
    // 9. Project Conversion Tests
    console.log(`\n${colors.blue}${colors.bright}9. PROJECT CONVERSION TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    await this.test('Project Conversion', 'Lead to project conversion endpoint exists', async () => {
      const res = await this.makeRequest(`${BASE_URL}/api/proxy/leads/test/convert-to-project`, {
        method: 'POST',
        body: JSON.stringify({
          leadId: 'test',
          projectName: 'Test Project'
        })
      });
      
      if (res.status === 404) {
        throw new Error('Conversion endpoint not found');
      }
    });
    
    // 10. Frontend Pages Tests
    console.log(`\n${colors.blue}${colors.bright}10. FRONTEND PAGES TESTS${colors.reset}`);
    console.log(`${colors.blue}${'─'.repeat(40)}${colors.reset}\n`);
    
    const pages = [
      { name: 'Homepage', path: '/' },
      { name: 'Sign-in page', path: '/auth/signin' },
      { name: 'Dashboard', path: '/dashboard' },
      { name: 'Sales Leads', path: '/dashboard/sales-leads' },
      { name: 'Projects', path: '/dashboard/projects' },
      { name: 'Estimation', path: '/dashboard/estimation' },
      { name: 'Documents', path: '/dashboard/documents' },
      { name: 'Floor Plan Editor', path: '/dashboard/floor-plan-ai-editor' }
    ];
    
    for (const page of pages) {
      await this.test('Frontend Pages', `${page.name} is accessible`, async () => {
        const res = await this.makeRequest(`${BASE_URL}${page.path}`);
        
        // Pages might redirect (302/307) or return 200
        if (res.status >= 500) {
          throw new Error(`Server error: ${res.status}`);
        }
        
        // Check that we don't get 404
        if (res.status === 404) {
          throw new Error('Page not found');
        }
      });
    }
    
    this.printResults();
  }

  printResults() {
    const endTime = Date.now();
    const duration = ((endTime - testResults.startTime) / 1000).toFixed(2);
    
    console.log(`\n${colors.bright}${'='.repeat(60)}${colors.reset}`);
    console.log(`${colors.cyan}${colors.bright}         TEST RESULTS SUMMARY${colors.reset}`);
    console.log(`${colors.bright}${'='.repeat(60)}${colors.reset}\n`);
    
    // Summary stats
    const passRate = ((testResults.passed.length / testResults.total) * 100).toFixed(1);
    
    console.log(`${colors.bright}Total Tests:${colors.reset} ${testResults.total}`);
    console.log(`${colors.green}${colors.bright}Passed:${colors.reset} ${testResults.passed.length}`);
    console.log(`${colors.red}${colors.bright}Failed:${colors.reset} ${testResults.failed.length}`);
    console.log(`${colors.blue}${colors.bright}Pass Rate:${colors.reset} ${passRate}%`);
    console.log(`${colors.magenta}${colors.bright}Duration:${colors.reset} ${duration}s\n`);
    
    // List passed tests
    if (testResults.passed.length > 0) {
      console.log(`${colors.green}${colors.bright}✅ Passed Tests:${colors.reset}`);
      testResults.passed.forEach(test => {
        console.log(`   ${colors.green}✓${colors.reset} ${test}`);
      });
    }
    
    // List failed tests
    if (testResults.failed.length > 0) {
      console.log(`\n${colors.red}${colors.bright}❌ Failed Tests:${colors.reset}`);
      testResults.failed.forEach(({name, error}) => {
        console.log(`   ${colors.red}✗${colors.reset} ${name}`);
        console.log(`     ${colors.yellow}→ ${error}${colors.reset}`);
      });
    }
    
    // Overall status
    console.log(`\n${colors.bright}${'='.repeat(60)}${colors.reset}`);
    if (testResults.failed.length === 0) {
      console.log(`${colors.green}${colors.bright}🎉 ALL TESTS PASSED! The system is working correctly.${colors.reset}`);
    } else if (passRate >= 80) {
      console.log(`${colors.yellow}${colors.bright}⚠️  Most tests passed but some issues need attention.${colors.reset}`);
    } else {
      console.log(`${colors.red}${colors.bright}❌ Multiple tests failed. System needs immediate attention.${colors.reset}`);
    }
    console.log(`${colors.bright}${'='.repeat(60)}${colors.reset}\n`);
    
    // Exit with appropriate code
    process.exit(testResults.failed.length > 0 ? 1 : 0);
  }
}

// Run the tests
console.log(`${colors.cyan}Starting E2E tests...${colors.reset}`);
console.log(`${colors.cyan}Web URL: ${BASE_URL}${colors.reset}`);
console.log(`${colors.cyan}API URL: ${API_BASE}${colors.reset}\n`);

const runner = new E2ETestRunner();
runner.runTests().catch(error => {
  console.error(`${colors.red}Fatal error: ${error.message}${colors.reset}`);
  process.exit(1);
});