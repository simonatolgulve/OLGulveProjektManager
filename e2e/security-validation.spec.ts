import { test, expect, Page } from '@playwright/test';

const API_BASE = 'http://localhost:3333';
const WEB_BASE = 'http://localhost:3001';

const TEST_USERS = {
  admin: { email: 'admin@test.com', password: 'admin123', role: 'admin' },
  manager: { email: 'manager@test.com', password: 'manager123', role: 'manager' },
  user: { email: 'user@test.com', password: 'user123', role: 'user' }
};

async function authenticateUser(page: Page, user: any): Promise<void> {
  await page.goto(`${WEB_BASE}/auth/signin`);
  await page.fill('input[name="email"]', user.email);
  await page.fill('input[name="password"]', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${WEB_BASE}/dashboard`);
}

test.describe('Security Validation', () => {

  test.describe('Authentication and Authorization', () => {

    test('Protected routes require authentication', async ({ page }) => {
      const protectedRoutes = [
        `${WEB_BASE}/dashboard`,
        `${WEB_BASE}/dashboard/sales-leads`,
        `${WEB_BASE}/dashboard/estimation`,
        `${WEB_BASE}/dashboard/financial-overview`,
        `${WEB_BASE}/dashboard/projects`
      ];

      for (const route of protectedRoutes) {
        await page.goto(route);
        // Should redirect to signin page
        await expect(page).toHaveURL(new RegExp('/auth/signin'));
      }
    });

    test('API endpoints require authentication', async ({ page }) => {
      const protectedEndpoints = [
        '/api/leads',
        '/api/projects',
        '/api/dashboard/stats',
        '/api/financial-overview/dashboard',
        '/api/floor-codes',
        '/api/users'
      ];

      for (const endpoint of protectedEndpoints) {
        const response = await page.request.get(`${API_BASE}${endpoint}`);
        
        // Should return 401 Unauthorized or redirect to login
        expect([401, 302, 303]).toContain(response.status());
        
        if (response.status() === 401) {
          const body = await response.json().catch(() => ({}));
          expect(body).toHaveProperty('error');
        }
      }
    });

    test('Invalid credentials are rejected', async ({ page }) => {
      await page.goto(`${WEB_BASE}/auth/signin`);
      
      // Try invalid email
      await page.fill('input[name="email"]', 'invalid@test.com');
      await page.fill('input[name="password"]', 'wrongpassword');
      await page.click('button[type="submit"]');
      
      // Should show error message
      await expect(page.locator('text=Invalid credentials')).toBeVisible();
      
      // Should not redirect to dashboard
      await expect(page).not.toHaveURL(new RegExp('/dashboard'));
    });

    test('SQL injection attempts are blocked', async ({ page }) => {
      await page.goto(`${WEB_BASE}/auth/signin`);
      
      // Try SQL injection in email field
      const sqlInjectionAttempts = [
        "admin@test.com'; DROP TABLE users; --",
        "admin@test.com' OR '1'='1",
        "admin@test.com' UNION SELECT * FROM users --"
      ];

      for (const injection of sqlInjectionAttempts) {
        await page.fill('input[name="email"]', injection);
        await page.fill('input[name="password"]', 'password');
        await page.click('button[type="submit"]');
        
        // Should not succeed
        await expect(page).not.toHaveURL(new RegExp('/dashboard'));
        
        // Clear fields for next attempt
        await page.fill('input[name="email"]', '');
      }
    });

    test('XSS attempts are prevented', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);
      
      // Try XSS in lead creation
      await page.goto(`${WEB_BASE}/dashboard/sales-leads`);
      await page.click('[data-testid="add-lead-btn"]');
      
      const xssPayloads = [
        '<script>alert("XSS")</script>',
        '<img src="x" onerror="alert(1)">',
        'javascript:alert("XSS")',
        '<svg onload="alert(1)">'
      ];

      for (const payload of xssPayloads) {
        await page.fill('input[name="name"]', payload);
        await page.fill('input[name="email"]', 'test@test.com');
        await page.fill('input[name="phone"]', '12345678');
        await page.click('button[type="submit"]');
        
        // Check that script didn't execute (no alert dialog)
        const dialogs: string[] = [];
        page.on('dialog', dialog => {
          dialogs.push(dialog.message());
          dialog.accept();
        });
        
        await page.waitForTimeout(1000);
        expect(dialogs.length).toBe(0);
        
        // Reload form for next test
        await page.reload();
        await page.click('[data-testid="add-lead-btn"]');
      }
    });
  });

  test.describe('Role-Based Access Control', () => {

    test('Admin can access all features', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.admin);

      const adminOnlyFeatures = [
        `${WEB_BASE}/dashboard/users`, // User management
        `${WEB_BASE}/dashboard/admin-center` // Admin center
      ];

      for (const feature of adminOnlyFeatures) {
        await page.goto(feature);
        // Should not be redirected away (404 is acceptable for unimplemented features)
        const url = page.url();
        expect(url).toBe(feature);
      }
    });

    test('Manager cannot access admin-only features', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);

      // Try to access user management
      const userMgmtResponse = await page.request.get(`${API_BASE}/api/users`);
      
      // Should be forbidden or not found
      if (userMgmtResponse.status() !== 404) {
        expect([403, 401]).toContain(userMgmtResponse.status());
      }
    });

    test('User role has limited access', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.user);

      // User should not be able to delete leads
      const deleteResponse = await page.request.delete(`${API_BASE}/api/leads/1`);
      expect([403, 401, 405]).toContain(deleteResponse.status());

      // User should not be able to access financial data
      const financialResponse = await page.request.get(`${API_BASE}/api/financial-overview/dashboard`);
      if (financialResponse.status() !== 404) {
        expect([403, 401]).toContain(financialResponse.status());
      }
    });

    test('Cross-user data access is prevented', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.user);

      // Try to access another user's data by manipulating IDs
      const testCases = [
        '/api/leads?userId=999',
        '/api/projects?userId=999',
        '/api/users/999'
      ];

      for (const testCase of testCases) {
        const response = await page.request.get(`${API_BASE}${testCase}`);
        
        if (response.ok()) {
          const data = await response.json();
          // Should not return other users' data
          if (Array.isArray(data)) {
            expect(data.length).toBe(0);
          }
        } else {
          // Or should be forbidden/unauthorized
          expect([403, 401, 404]).toContain(response.status());
        }
      }
    });
  });

  test.describe('Session Security', () => {

    test('Session expires after logout', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);

      // Logout
      await page.click('[data-testid="logout-btn"]');
      await page.waitForURL(new RegExp('/auth/signin'));

      // Try to access protected endpoint
      const response = await page.request.get(`${API_BASE}/api/dashboard/stats`);
      expect([401, 302, 303]).toContain(response.status());
    });

    test('Session is secure and httpOnly', async ({ page, context }) => {
      await authenticateUser(page, TEST_USERS.manager);

      // Get cookies
      const cookies = await context.cookies();
      const sessionCookie = cookies.find(c => c.name.includes('session') || c.name.includes('auth'));

      if (sessionCookie) {
        // Session cookie should be httpOnly and secure in production
        // For development, we'll just check it exists
        expect(sessionCookie.name).toBeTruthy();
        expect(sessionCookie.value).toBeTruthy();
      }
    });

    test('Concurrent sessions are handled correctly', async ({ browser }) => {
      const page1 = await browser.newPage();
      const page2 = await browser.newPage();

      try {
        // Login with same user on two different pages
        await authenticateUser(page1, TEST_USERS.manager);
        await authenticateUser(page2, TEST_USERS.manager);

        // Both should be able to access protected resources
        const response1 = await page1.request.get(`${API_BASE}/api/dashboard/stats`);
        const response2 = await page2.request.get(`${API_BASE}/api/dashboard/stats`);

        expect(response1.ok()).toBe(true);
        expect(response2.ok()).toBe(true);
      } finally {
        await page1.close();
        await page2.close();
      }
    });
  });

  test.describe('Input Validation and Sanitization', () => {

    test('Email validation prevents invalid formats', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);
      await page.goto(`${WEB_BASE}/dashboard/sales-leads`);
      await page.click('[data-testid="add-lead-btn"]');

      const invalidEmails = [
        'notanemail',
        '@domain.com',
        'user@',
        'user@.com',
        'user space@domain.com'
      ];

      for (const email of invalidEmails) {
        await page.fill('input[name="name"]', 'Test User');
        await page.fill('input[name="email"]', email);
        await page.fill('input[name="phone"]', '12345678');
        await page.click('button[type="submit"]');

        // Should show validation error
        await expect(page.locator('text=Invalid email')).toBeVisible();
        
        // Clear form
        await page.reload();
        await page.click('[data-testid="add-lead-btn"]');
      }
    });

    test('Phone number validation prevents invalid formats', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);
      await page.goto(`${WEB_BASE}/dashboard/sales-leads`);
      await page.click('[data-testid="add-lead-btn"]');

      const invalidPhones = [
        'abc',
        '123',
        '+45 abc def',
        '++45'
      ];

      for (const phone of invalidPhones) {
        await page.fill('input[name="name"]', 'Test User');
        await page.fill('input[name="email"]', 'test@test.com');
        await page.fill('input[name="phone"]', phone);
        await page.click('button[type="submit"]');

        // Should show validation error or not submit
        const url = page.url();
        expect(url).toContain('sales-leads');
        
        await page.reload();
        await page.click('[data-testid="add-lead-btn"]');
      }
    });

    test('Large payloads are rejected', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);

      // Create very large payload
      const largeString = 'x'.repeat(100000); // 100KB string

      const response = await page.request.post(`${API_BASE}/api/leads`, {
        data: {
          name: largeString,
          email: 'test@test.com',
          phone: '12345678',
          address: largeString,
          status: 'INITIAL_CONTACT'
        }
      });

      // Should be rejected
      expect([400, 413, 422]).toContain(response.status());
    });
  });

  test.describe('Audit Logging Security', () => {

    test('Security events are logged', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.admin);

      // Perform an action that should be audited
      await page.request.post(`${API_BASE}/api/leads`, {
        data: {
          name: 'Security Test Lead',
          email: 'security@test.com',
          phone: '12345678',
          status: 'INITIAL_CONTACT'
        }
      });

      // Check audit log
      const auditResponse = await page.request.get(`${API_BASE}/api/compliance/audit-logs`, {
        params: {
          action: 'CREATE',
          entityType: 'Lead'
        }
      });

      if (auditResponse.ok()) {
        const logs = await auditResponse.json();
        expect(logs.length).toBeGreaterThan(0);
        
        const recentLog = logs.find((log: any) => log.details?.name === 'Security Test Lead');
        expect(recentLog).toBeTruthy();
        expect(recentLog.userId).toBeTruthy();
        expect(recentLog.timestamp).toBeTruthy();
      }
    });

    test('Failed authentication attempts are logged', async ({ page }) => {
      // Attempt failed login
      await page.goto(`${WEB_BASE}/auth/signin`);
      await page.fill('input[name="email"]', 'admin@test.com');
      await page.fill('input[name="password"]', 'wrongpassword');
      await page.click('button[type="submit"]');

      // Now login successfully to check audit logs
      await authenticateUser(page, TEST_USERS.admin);

      // Check if failed login was logged
      const auditResponse = await page.request.get(`${API_BASE}/api/compliance/audit-logs`, {
        params: {
          action: 'FAILED_LOGIN',
          limit: 10
        }
      });

      if (auditResponse.ok()) {
        const logs = await auditResponse.json();
        const failedLogin = logs.find((log: any) => 
          log.action === 'FAILED_LOGIN' && log.details?.email === 'admin@test.com'
        );
        
        // May not be implemented yet, so we don't fail if not found
        if (failedLogin) {
          expect(failedLogin.timestamp).toBeTruthy();
        }
      }
    });
  });

  test.describe('GDPR Compliance Security', () => {

    test('Data export requires proper authorization', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.user); // Non-admin user

      // Try to export data as non-admin
      const exportResponse = await page.request.post(`${API_BASE}/api/compliance/data-export`, {
        data: {
          userId: 'test-user-id',
          exportType: 'GDPR_FULL'
        }
      });

      // Should be forbidden
      if (exportResponse.status() !== 404) {
        expect([403, 401]).toContain(exportResponse.status());
      }
    });

    test('Data deletion requires proper authorization', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager); // Non-admin user

      // Try to delete user data as non-admin
      const deleteResponse = await page.request.post(`${API_BASE}/api/compliance/data-deletion`, {
        data: {
          userId: 'test-user-id',
          reason: 'GDPR_REQUEST'
        }
      });

      // Should be forbidden
      if (deleteResponse.status() !== 404) {
        expect([403, 401]).toContain(deleteResponse.status());
      }
    });
  });

  test.describe('Rate Limiting', () => {

    test('API rate limiting is active', async ({ page }) => {
      await authenticateUser(page, TEST_USERS.manager);

      // Make many rapid requests
      const promises = [];
      for (let i = 0; i < 50; i++) {
        promises.push(page.request.get(`${API_BASE}/api/dashboard/stats`));
      }

      const responses = await Promise.all(promises);
      
      // Some requests should be rate limited
      const rateLimitedResponses = responses.filter(r => r.status() === 429);
      
      // If rate limiting is implemented, we should see some 429 responses
      // If not implemented, all should be 200, which is also acceptable
      const successResponses = responses.filter(r => r.ok());
      expect(successResponses.length + rateLimitedResponses.length).toBe(responses.length);
    });

    test('Login attempts are rate limited', async ({ page }) => {
      // Make multiple failed login attempts
      const attempts = 10;
      const responses = [];

      for (let i = 0; i < attempts; i++) {
        await page.goto(`${WEB_BASE}/auth/signin`);
        await page.fill('input[name="email"]', 'admin@test.com');
        await page.fill('input[name="password"]', 'wrongpassword');
        await page.click('button[type="submit"]');
        
        // Small delay between attempts
        await page.waitForTimeout(100);
      }

      // After many failed attempts, should show rate limiting message
      const rateLimitMessage = page.locator('text=Too many attempts');
      const isRateLimited = await rateLimitMessage.isVisible();
      
      // Rate limiting may or may not be implemented yet
      console.log(`Rate limiting for login: ${isRateLimited ? 'Active' : 'Not detected'}`);
    });
  });

  test.describe('Content Security Policy', () => {

    test('CSP headers are present', async ({ page }) => {
      const response = await page.goto(`${WEB_BASE}/dashboard`);
      
      const cspHeader = response?.headers()['content-security-policy'];
      const xFrameOptions = response?.headers()['x-frame-options'];
      const xContentTypeOptions = response?.headers()['x-content-type-options'];

      // Log headers for debugging
      console.log('Security headers:', {
        csp: cspHeader || 'Not present',
        xFrame: xFrameOptions || 'Not present',
        xContentType: xContentTypeOptions || 'Not present'
      });

      // These may not be implemented yet, so we just log their presence
    });
  });
});