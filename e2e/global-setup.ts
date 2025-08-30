import { FullConfig, chromium } from '@playwright/test';

const API_BASE = 'http://localhost:3333';
const WEB_BASE = 'http://localhost:3001';

async function globalSetup(config: FullConfig) {
  console.log('🚀 Starting global setup for system validation...');

  // Create browser instance for setup
  const browser = await chromium.launch();
  const page = await browser.newPage();

  try {
    // Wait for services to be ready
    console.log('⏳ Waiting for services to start...');
    
    let apiReady = false;
    let webReady = false;
    const maxAttempts = 30; // 30 attempts with 2-second intervals = 60 seconds max
    
    for (let i = 0; i < maxAttempts; i++) {
      try {
        if (!apiReady) {
          const apiResponse = await page.request.get(`${API_BASE}/api/health`);
          if (apiResponse.ok() || apiResponse.status() === 404) {
            console.log('✅ API server is ready');
            apiReady = true;
          }
        }
        
        if (!webReady) {
          const webResponse = await page.goto(`${WEB_BASE}`, { 
            waitUntil: 'networkidle',
            timeout: 10000 
          });
          if (webResponse && webResponse.ok()) {
            console.log('✅ Web server is ready');
            webReady = true;
          }
        }
        
        if (apiReady && webReady) {
          break;
        }
        
        console.log(`⏳ Services not ready yet (attempt ${i + 1}/${maxAttempts})`);
        await page.waitForTimeout(2000);
        
      } catch (error) {
        if (i === maxAttempts - 1) {
          console.error('❌ Services failed to start within timeout');
          throw error;
        }
        await page.waitForTimeout(2000);
      }
    }

    if (!apiReady || !webReady) {
      throw new Error('Services did not start within the timeout period');
    }

    // Setup test data
    console.log('📝 Setting up test data...');
    await setupTestData(page);

    console.log('✅ Global setup completed successfully');

  } catch (error) {
    console.error('❌ Global setup failed:', error);
    throw error;
  } finally {
    await browser.close();
  }
}

async function setupTestData(page: any) {
  try {
    // Create test users if they don't exist
    const testUsers = [
      { email: 'admin@test.com', password: 'admin123', role: 'admin', name: 'Test Admin' },
      { email: 'manager@test.com', password: 'manager123', role: 'manager', name: 'Test Manager' },
      { email: 'user@test.com', password: 'user123', role: 'user', name: 'Test User' },
      { email: 'customer@test.com', password: 'customer123', role: 'customer', name: 'Test Customer' }
    ];

    for (const user of testUsers) {
      try {
        // Try to create user (may fail if already exists, which is okay)
        await page.request.post(`${API_BASE}/api/users`, {
          data: user,
          failOnStatusCode: false // Don't fail if user already exists
        });
      } catch (error) {
        // Ignore errors - user might already exist
        console.log(`User ${user.email} might already exist - continuing`);
      }
    }

    // Create test leads
    const testLeads = [
      {
        name: 'E2E Test Lead 1',
        email: 'test1@example.com',
        phone: '12345678',
        address: 'Test Address 1',
        status: 'INITIAL_CONTACT'
      },
      {
        name: 'E2E Test Lead 2', 
        email: 'test2@example.com',
        phone: '12345679',
        address: 'Test Address 2',
        status: 'QUALIFIED'
      }
    ];

    for (const lead of testLeads) {
      try {
        await page.request.post(`${API_BASE}/api/leads`, {
          data: lead,
          failOnStatusCode: false
        });
      } catch (error) {
        console.log('Failed to create test lead - continuing');
      }
    }

    // Create test projects
    const testProjects = [
      {
        name: 'E2E Test Project 1',
        description: 'Test project for E2E validation',
        status: 'ACTIVE',
        startDate: new Date().toISOString(),
        budget: 100000
      }
    ];

    for (const project of testProjects) {
      try {
        await page.request.post(`${API_BASE}/api/projects`, {
          data: project,
          failOnStatusCode: false
        });
      } catch (error) {
        console.log('Failed to create test project - continuing');
      }
    }

    // Create test floor codes
    const testFloorCodes = [
      {
        name: 'E2E Test Code',
        description: 'Test floor code for E2E validation',
        basePrice: 100,
        category: 'LAMINATE',
        unit: 'M2'
      }
    ];

    for (const floorCode of testFloorCodes) {
      try {
        await page.request.post(`${API_BASE}/api/floor-codes`, {
          data: floorCode,
          failOnStatusCode: false
        });
      } catch (error) {
        console.log('Failed to create test floor code - continuing');
      }
    }

    console.log('✅ Test data setup completed');

  } catch (error) {
    console.log('⚠️  Test data setup had some issues but continuing:', error.message);
  }
}

export default globalSetup;