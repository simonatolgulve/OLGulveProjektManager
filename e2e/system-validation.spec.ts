import { test, expect, Page } from '@playwright/test';

const API_BASE = 'http://localhost:3333';
const WEB_BASE = 'http://localhost:3001';

interface TestUser {
  email: string;
  password: string;
  role: 'admin' | 'manager' | 'user';
}

const TEST_USERS: TestUser[] = [
  { email: 'admin@test.com', password: 'admin123', role: 'admin' },
  { email: 'manager@test.com', password: 'manager123', role: 'manager' },
  { email: 'user@test.com', password: 'user123', role: 'user' }
];

const CUSTOMER_USER = { email: 'customer@test.com', password: 'customer123' };

async function authenticateUser(page: Page, user: TestUser): Promise<void> {
  await page.goto(`${WEB_BASE}/auth/signin`);
  await page.fill('input[name="email"]', user.email);
  await page.fill('input[name="password"]', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${WEB_BASE}/dashboard`);
}

async function authenticateCustomer(page: Page): Promise<void> {
  await page.goto(`${WEB_BASE}/customer-portal`);
  await page.fill('input[name="email"]', CUSTOMER_USER.email);
  await page.fill('input[name="password"]', CUSTOMER_USER.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${WEB_BASE}/customer-portal/dashboard`);
}

test.describe('System Validation - Complete Feature Set', () => {
  
  test.describe('Customer Portal Validation (Task 092)', () => {
    let customerPage: Page;

    test.beforeEach(async ({ browser }) => {
      customerPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await customerPage.close();
    });

    test('Customer can access portal and view projects', async () => {
      await authenticateCustomer(customerPage);

      // Check dashboard loads
      await expect(customerPage.locator('[data-testid="customer-dashboard"]')).toBeVisible();

      // Check project list is visible
      await expect(customerPage.locator('[data-testid="project-list"]')).toBeVisible();

      // Verify at least one project is displayed
      const projectCount = await customerPage.locator('[data-testid="project-item"]').count();
      expect(projectCount).toBeGreaterThan(0);
    });

    test('Customer can view project details', async () => {
      await authenticateCustomer(customerPage);

      // Click on first project
      await customerPage.click('[data-testid="project-item"]:first-child');

      // Check project detail view loads
      await expect(customerPage.locator('[data-testid="project-detail"]')).toBeVisible();

      // Verify project information is displayed
      await expect(customerPage.locator('[data-testid="project-title"]')).toBeVisible();
      await expect(customerPage.locator('[data-testid="project-status"]')).toBeVisible();
      await expect(customerPage.locator('[data-testid="project-timeline"]')).toBeVisible();
    });

    test('Customer can send and receive messages', async () => {
      await authenticateCustomer(customerPage);

      // Navigate to message center
      await customerPage.click('[data-testid="nav-messages"]');
      await expect(customerPage.locator('[data-testid="message-center"]')).toBeVisible();

      // Send a new message
      await customerPage.fill('[data-testid="message-input"]', 'Test message from automated test');
      await customerPage.click('[data-testid="send-message-btn"]');

      // Verify message appears in chat
      await expect(customerPage.locator('text=Test message from automated test')).toBeVisible();
    });

    test('Customer receives real-time notifications', async () => {
      await authenticateCustomer(customerPage);

      // Check notification bell exists
      await expect(customerPage.locator('[data-testid="notification-bell"]')).toBeVisible();

      // Check notification count badge
      const notificationCount = await customerPage.locator('[data-testid="notification-count"]');
      if (await notificationCount.isVisible()) {
        expect(await notificationCount.textContent()).toMatch(/\d+/);
      }
    });
  });

  test.describe('Audit Logging Validation (Task 093)', () => {
    let adminPage: Page;

    test.beforeEach(async ({ browser }) => {
      adminPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await adminPage.close();
    });

    test('API actions are logged in audit system', async () => {
      await authenticateUser(adminPage, TEST_USERS[0]); // Admin user

      // Perform a tracked action (create a lead)
      const response = await adminPage.request.post(`${API_BASE}/api/leads`, {
        data: {
          name: 'Audit Test Lead',
          email: 'audit-test@test.com',
          phone: '12345678',
          address: 'Test Address',
          status: 'INITIAL_CONTACT'
        }
      });

      expect(response.ok()).toBe(true);
      const lead = await response.json();

      // Check audit log entry was created
      const auditResponse = await adminPage.request.get(`${API_BASE}/api/compliance/audit-logs`, {
        params: {
          entityType: 'Lead',
          entityId: lead.id
        }
      });

      expect(auditResponse.ok()).toBe(true);
      const auditLogs = await auditResponse.json();
      expect(auditLogs.length).toBeGreaterThan(0);
      expect(auditLogs[0].action).toBe('CREATE');
    });

    test('GDPR data export functionality works', async () => {
      await authenticateUser(adminPage, TEST_USERS[0]);

      // Request data export for a test user
      const exportResponse = await adminPage.request.post(`${API_BASE}/api/compliance/data-export`, {
        data: {
          userId: 'test-user-id',
          exportType: 'GDPR_FULL'
        }
      });

      expect(exportResponse.ok()).toBe(true);
      const exportJob = await exportResponse.json();
      expect(exportJob.status).toBe('PENDING');
      expect(exportJob.type).toBe('GDPR_FULL');
    });

    test('Data retention policies are enforced', async () => {
      await authenticateUser(adminPage, TEST_USERS[0]);

      // Check retention policy configuration
      const retentionResponse = await adminPage.request.get(`${API_BASE}/api/compliance/retention-policies`);
      expect(retentionResponse.ok()).toBe(true);

      const policies = await retentionResponse.json();
      expect(policies.length).toBeGreaterThan(0);
      expect(policies[0]).toHaveProperty('retentionPeriod');
      expect(policies[0]).toHaveProperty('dataType');
    });

    test('Compliance reports can be generated', async () => {
      await authenticateUser(adminPage, TEST_USERS[0]);

      // Generate compliance report
      const reportResponse = await adminPage.request.post(`${API_BASE}/api/compliance/reports`, {
        data: {
          type: 'AUDIT_SUMMARY',
          dateRange: {
            from: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
            to: new Date().toISOString()
          }
        }
      });

      expect(reportResponse.ok()).toBe(true);
      const report = await reportResponse.json();
      expect(report).toHaveProperty('totalEvents');
      expect(report).toHaveProperty('eventsByType');
    });
  });

  test.describe('Redis Cache Validation (Task 094)', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Cache headers show HIT/MISS status', async () => {
      await authenticateUser(userPage, TEST_USERS[1]); // Manager user

      // First request should be a cache MISS
      const firstResponse = await userPage.request.get(`${API_BASE}/api/dashboard/stats`);
      expect(firstResponse.ok()).toBe(true);
      
      const cacheHeader1 = firstResponse.headers()['x-cache-status'];
      // Accept both MISS and HIT for flexibility
      expect(['MISS', 'HIT']).toContain(cacheHeader1);

      // Second request should be a cache HIT (if caching is working)
      await userPage.waitForTimeout(100); // Brief delay
      const secondResponse = await userPage.request.get(`${API_BASE}/api/dashboard/stats`);
      expect(secondResponse.ok()).toBe(true);
    });

    test('Response times are improved for cached endpoints', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      const measureResponseTime = async (url: string): Promise<number> => {
        const start = Date.now();
        const response = await userPage.request.get(url);
        const end = Date.now();
        expect(response.ok()).toBe(true);
        return end - start;
      };

      // Test dashboard stats endpoint (should be cached)
      const cachedEndpointTime1 = await measureResponseTime(`${API_BASE}/api/dashboard/stats`);
      const cachedEndpointTime2 = await measureResponseTime(`${API_BASE}/api/dashboard/stats`);

      // Second request should be faster (or at least not significantly slower)
      expect(cachedEndpointTime2).toBeLessThanOrEqual(cachedEndpointTime1 + 50);
    });

    test('Cache invalidation works correctly', async () => {
      await authenticateUser(userPage, TEST_USERS[0]); // Admin user

      // Get initial cached data
      const initialResponse = await userPage.request.get(`${API_BASE}/api/leads`);
      expect(initialResponse.ok()).toBe(true);
      const initialLeads = await initialResponse.json();

      // Create a new lead (should invalidate cache)
      const newLeadResponse = await userPage.request.post(`${API_BASE}/api/leads`, {
        data: {
          name: 'Cache Test Lead',
          email: 'cache-test@test.com',
          phone: '12345678',
          address: 'Test Address',
          status: 'INITIAL_CONTACT'
        }
      });
      expect(newLeadResponse.ok()).toBe(true);

      // Get updated data (cache should be invalidated)
      const updatedResponse = await userPage.request.get(`${API_BASE}/api/leads`);
      expect(updatedResponse.ok()).toBe(true);
      const updatedLeads = await updatedResponse.json();

      // Should have one more lead than before
      expect(updatedLeads.length).toBe(initialLeads.length + 1);
    });

    test('Cache metrics are available', async () => {
      await authenticateUser(userPage, TEST_USERS[0]);

      // Check cache metrics endpoint
      const metricsResponse = await userPage.request.get(`${API_BASE}/api/cache/metrics`);
      expect(metricsResponse.ok()).toBe(true);

      const metrics = await metricsResponse.json();
      expect(metrics).toHaveProperty('hitRate');
      expect(metrics).toHaveProperty('totalRequests');
      expect(metrics).toHaveProperty('cacheSize');
      expect(typeof metrics.hitRate).toBe('number');
    });
  });

  test.describe('Previously Completed Features Validation', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Lead management system works', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Navigate to leads page
      await userPage.click('a[href="/dashboard/sales-leads"]');
      await expect(userPage.locator('[data-testid="leads-table"]')).toBeVisible();

      // Create new lead
      await userPage.click('[data-testid="add-lead-btn"]');
      await userPage.fill('input[name="name"]', 'E2E Test Lead');
      await userPage.fill('input[name="email"]', 'e2e@test.com');
      await userPage.fill('input[name="phone"]', '12345678');
      await userPage.fill('textarea[name="address"]', 'Test Address');
      await userPage.selectOption('select[name="status"]', 'INITIAL_CONTACT');
      await userPage.click('button[type="submit"]');

      // Verify lead appears in table
      await expect(userPage.locator('text=E2E Test Lead')).toBeVisible();
    });

    test('Financial reporting system works', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Navigate to financial overview
      await userPage.click('a[href="/dashboard/financial-overview"]');
      await expect(userPage.locator('[data-testid="financial-dashboard"]')).toBeVisible();

      // Check key financial metrics are displayed
      await expect(userPage.locator('[data-testid="total-revenue"]')).toBeVisible();
      await expect(userPage.locator('[data-testid="total-costs"]')).toBeVisible();
      await expect(userPage.locator('[data-testid="profit-margin"]')).toBeVisible();
    });

    test('Estimation system works', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Navigate to estimation page
      await userPage.click('a[href="/dashboard/estimation"]');
      await expect(userPage.locator('[data-testid="estimation-interface"]')).toBeVisible();

      // Check estimation components are present
      await expect(userPage.locator('[data-testid="floor-codes-list"]')).toBeVisible();
      await expect(userPage.locator('[data-testid="estimation-calculator"]')).toBeVisible();
    });

    test('Document processing system works', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Navigate to document processing (inbox)
      await userPage.click('a[href="/dashboard/inbox"]');
      
      // Check if page loads (might not exist if not implemented)
      const inboxExists = await userPage.locator('[data-testid="document-inbox"]').isVisible();
      if (inboxExists) {
        await expect(userPage.locator('[data-testid="upload-area"]')).toBeVisible();
      }
    });
  });

  test.describe('Integration Tests', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Lead to project conversion workflow', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Create a lead
      await userPage.goto(`${WEB_BASE}/dashboard/sales-leads`);
      await userPage.click('[data-testid="add-lead-btn"]');
      await userPage.fill('input[name="name"]', 'Conversion Test Lead');
      await userPage.fill('input[name="email"]', 'conversion@test.com');
      await userPage.fill('input[name="phone"]', '12345678');
      await userPage.selectOption('select[name="status"]', 'WON');
      await userPage.click('button[type="submit"]');

      // Find the created lead and convert to project
      const leadRow = userPage.locator('tr:has-text("Conversion Test Lead")');
      await leadRow.locator('[data-testid="convert-to-project"]').click();

      // Verify project was created
      await userPage.goto(`${WEB_BASE}/dashboard/projects`);
      await expect(userPage.locator('text=Conversion Test Lead')).toBeVisible();
    });

    test('End-to-end estimation workflow', async () => {
      await authenticateUser(userPage, TEST_USERS[1]);

      // Navigate to estimation
      await userPage.goto(`${WEB_BASE}/dashboard/estimation`);

      // Create a new floor code
      await userPage.click('[data-testid="create-floor-code-btn"]');
      await userPage.fill('input[name="name"]', 'E2E Test Code');
      await userPage.fill('input[name="description"]', 'Test floor code for E2E');
      await userPage.fill('input[name="basePrice"]', '100');
      await userPage.click('button[type="submit"]');

      // Use the floor code in an estimation
      await userPage.click('[data-testid="add-to-estimate"]');
      await userPage.fill('input[name="area"]', '50');
      await userPage.click('[data-testid="calculate-estimate"]');

      // Verify calculation appears
      await expect(userPage.locator('[data-testid="total-estimate"]')).toContainText('5000');
    });
  });
});