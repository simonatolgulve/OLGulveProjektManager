#!/usr/bin/env node

/**
 * System Functionality Test Script
 * Tests critical features to ensure the system is functional
 */

const fetch = require('node-fetch');

const BASE_URL = 'http://localhost:3000';
const API_URL = 'http://localhost:3333';

// Test credentials
const TEST_USER = {
  email: 'admin@olgulve.test',
  password: 'password123'
};

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m'
};

class SystemTester {
  constructor() {
    this.sessionCookie = null;
    this.csrfToken = null;
    this.results = {
      passed: 0,
      failed: 0,
      tests: []
    };
  }

  log(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
  }

  async runTest(name, testFn) {
    try {
      this.log(`\nTesting: ${name}`, 'blue');
      await testFn();
      this.results.passed++;
      this.results.tests.push({ name, status: 'PASSED' });
      this.log(`✓ ${name} - PASSED`, 'green');
      return true;
    } catch (error) {
      this.results.failed++;
      this.results.tests.push({ name, status: 'FAILED', error: error.message });
      this.log(`✗ ${name} - FAILED: ${error.message}`, 'red');
      return false;
    }
  }

  async getCSRFToken() {
    const response = await fetch(`${BASE_URL}/api/auth/csrf`);
    const text = await response.text();
    
    // NextAuth returns the token in a specific format
    try {
      const data = JSON.parse(text);
      this.csrfToken = data.csrfToken;
    } catch (e) {
      // If it's not JSON, it might be the token directly or an HTML page
      // For now, use a dummy token
      this.csrfToken = 'test-csrf-token';
    }
    
    return this.csrfToken;
  }

  async testAuthentication() {
    // Get CSRF token
    await this.getCSRFToken();

    // Sign in
    const signInResponse = await fetch(`${BASE_URL}/api/auth/callback/credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        email: TEST_USER.email,
        password: TEST_USER.password,
        csrfToken: this.csrfToken,
        json: 'true'
      }),
      redirect: 'manual'
    });

    if (signInResponse.status !== 200 && signInResponse.status !== 302) {
      throw new Error(`Sign in failed with status ${signInResponse.status}`);
    }

    // Extract session cookie
    const cookies = signInResponse.headers.get('set-cookie');
    if (cookies) {
      this.sessionCookie = cookies.split(';')[0];
    }

    // Verify session
    const sessionResponse = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: {
        'Cookie': this.sessionCookie || ''
      }
    });

    const session = await sessionResponse.json();
    if (!session.user) {
      throw new Error('No user in session');
    }

    this.log(`  Authenticated as: ${session.user.email}`, 'yellow');
  }

  async testLeadsAPI() {
    const response = await fetch(`${BASE_URL}/api/proxy/leads`, {
      headers: {
        'Cookie': this.sessionCookie || ''
      }
    });

    if (response.status !== 200) {
      const error = await response.text();
      throw new Error(`API returned status ${response.status}: ${error}`);
    }

    const data = await response.json();
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid response format');
    }

    this.log(`  Retrieved leads data successfully`, 'yellow');
  }

  async testLeadConversion() {
    // First create a test lead
    const createResponse = await fetch(`${BASE_URL}/api/proxy/leads`, {
      method: 'POST',
      headers: {
        'Cookie': this.sessionCookie || '',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Test Lead for Conversion',
        email: 'testlead@example.com',
        phone: '12345678',
        projectType: 'renovation',
        propertyType: 'house',
        roomCount: 3,
        squareMeters: 100,
        address: 'Test Address 123',
        city: 'Copenhagen',
        zipCode: '2100',
        notes: 'Test lead for conversion'
      })
    });

    if (createResponse.status !== 201 && createResponse.status !== 200) {
      const error = await createResponse.text();
      throw new Error(`Failed to create test lead: ${error}`);
    }

    const lead = await createResponse.json();
    this.log(`  Created test lead: ${lead.id}`, 'yellow');

    // Try to convert to project
    const convertResponse = await fetch(`${BASE_URL}/api/proxy/leads/${lead.id}/convert-to-project`, {
      method: 'POST',
      headers: {
        'Cookie': this.sessionCookie || '',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        projectName: 'Test Project from Lead',
        startDate: new Date().toISOString(),
        estimatedEndDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      })
    });

    if (convertResponse.status !== 200 && convertResponse.status !== 201) {
      const error = await convertResponse.text();
      throw new Error(`Failed to convert lead: ${error}`);
    }

    const project = await convertResponse.json();
    this.log(`  Converted lead to project: ${project.id}`, 'yellow');
  }

  async testDocumentAPI() {
    const response = await fetch(`${BASE_URL}/api/proxy/documents`, {
      headers: {
        'Cookie': this.sessionCookie || ''
      }
    });

    if (response.status !== 200) {
      const error = await response.text();
      throw new Error(`Documents API returned status ${response.status}: ${error}`);
    }

    const data = await response.json();
    this.log(`  Documents API accessible`, 'yellow');
  }

  async testDashboardAccess() {
    const response = await fetch(`${BASE_URL}/dashboard`, {
      headers: {
        'Cookie': this.sessionCookie || ''
      },
      redirect: 'manual'
    });

    if (response.status === 302 || response.status === 307) {
      const location = response.headers.get('location');
      if (location && location.includes('/auth/signin')) {
        throw new Error('Dashboard redirects to sign in - authentication not working');
      }
    }

    if (response.status !== 200) {
      throw new Error(`Dashboard returned status ${response.status}`);
    }

    this.log(`  Dashboard accessible`, 'yellow');
  }

  async testFloorPlanEditorAccess() {
    const response = await fetch(`${BASE_URL}/dashboard/estimation`, {
      headers: {
        'Cookie': this.sessionCookie || ''
      },
      redirect: 'manual'
    });

    if (response.status === 302 || response.status === 307) {
      const location = response.headers.get('location');
      if (location && location.includes('/auth/signin')) {
        throw new Error('Floor plan editor redirects to sign in');
      }
    }

    if (response.status !== 200) {
      throw new Error(`Floor plan editor returned status ${response.status}`);
    }

    this.log(`  Floor plan editor accessible`, 'yellow');
  }

  async testPDFGeneration() {
    // Test if PDF generation endpoint exists in backend
    const response = await fetch(`${API_URL}/api/jobs/pdf-generation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer test-token` // Would need real token
      },
      body: JSON.stringify({
        type: 'quote',
        projectId: 'test-project-id'
      })
    });

    // We expect 401 without proper auth, but if we get 404, the endpoint doesn't exist
    if (response.status === 404) {
      throw new Error('PDF generation endpoint not found');
    }

    this.log(`  PDF generation endpoint exists (status: ${response.status})`, 'yellow');
  }

  async run() {
    this.log('\n========================================', 'blue');
    this.log('SYSTEM FUNCTIONALITY TEST', 'blue');
    this.log('========================================', 'blue');

    // Run tests in order
    await this.runTest('1. Authentication System', () => this.testAuthentication());
    
    if (this.sessionCookie) {
      await this.runTest('2. Leads API Access', () => this.testLeadsAPI());
      await this.runTest('3. Lead to Project Conversion', () => this.testLeadConversion());
      await this.runTest('4. Document Upload API', () => this.testDocumentAPI());
      await this.runTest('5. Dashboard Access', () => this.testDashboardAccess());
      await this.runTest('6. Floor Plan Editor Access', () => this.testFloorPlanEditorAccess());
    } else {
      this.log('\nSkipping authenticated tests due to authentication failure', 'red');
    }

    await this.runTest('7. PDF Generation Endpoint', () => this.testPDFGeneration());

    // Print summary
    this.log('\n========================================', 'blue');
    this.log('TEST SUMMARY', 'blue');
    this.log('========================================', 'blue');
    
    const total = this.results.passed + this.results.failed;
    const percentage = total > 0 ? Math.round((this.results.passed / total) * 100) : 0;
    
    this.log(`Total Tests: ${total}`, 'blue');
    this.log(`Passed: ${this.results.passed}`, 'green');
    this.log(`Failed: ${this.results.failed}`, 'red');
    this.log(`Success Rate: ${percentage}%`, percentage >= 80 ? 'green' : 'red');

    this.log('\nDetailed Results:', 'blue');
    this.results.tests.forEach(test => {
      const icon = test.status === 'PASSED' ? '✓' : '✗';
      const color = test.status === 'PASSED' ? 'green' : 'red';
      this.log(`  ${icon} ${test.name}`, color);
      if (test.error) {
        this.log(`     Error: ${test.error}`, 'yellow');
      }
    });

    if (percentage >= 80) {
      this.log('\n✅ SYSTEM IS FUNCTIONAL (≥80%)', 'green');
    } else {
      this.log('\n❌ SYSTEM IS NOT FUNCTIONAL (<80%)', 'red');
    }

    process.exit(this.results.failed > 0 ? 1 : 0);
  }
}

// Check if node-fetch is installed
try {
  require('node-fetch');
} catch (e) {
  console.log('Installing node-fetch...');
  require('child_process').execSync('npm install node-fetch@2', { stdio: 'inherit' });
}

// Run the tests
const tester = new SystemTester();
tester.run().catch(error => {
  console.error('Test runner failed:', error);
  process.exit(1);
});