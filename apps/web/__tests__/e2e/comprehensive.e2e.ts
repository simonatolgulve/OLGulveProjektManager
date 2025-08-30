import { test, expect, type Page, type BrowserContext } from '@playwright/test';

// Test configuration for the comprehensive test suite
const TEST_CONFIG = {
  baseUrl: 'http://localhost:3000',
  apiUrl: process.env.API_BASE_URL || 'http://localhost:3001',
  credentials: {
    admin: { email: 'admin@olgulve.com', password: 'admin123' },
    manager: { email: 'manager@olgulve.com', password: 'manager123' },
    user: { email: 'user@olgulve.com', password: 'user123' }
  },
  timeouts: {
    navigation: 30000,
    api: 10000,
    element: 5000
  }
};

// Enhanced error tracking for automatic fixes
interface TestError {
  type: 'api' | 'ui' | 'navigation' | 'auth' | 'component' | 'network';
  error: string;
  context: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  autoFixable: boolean;
  suggestedFix?: string;
}

const testErrors: TestError[] = [];

// Helper function to log errors for automatic fixing
function logTestError(error: TestError) {
  testErrors.push({
    ...error,
    timestamp: new Date().toISOString()
  });
  console.error(`[TEST ERROR] ${error.type}: ${error.error} in ${error.context}`);
}

// Enhanced authentication helpers
async function signInWithCredentials(page: Page, credentials: { email: string; password: string }) {
  try {
    await page.goto('/auth/signin');
    
    // Wait for form to be loaded
    await page.waitForSelector('form', { timeout: TEST_CONFIG.timeouts.element });
    
    // Clear any existing values
    await page.fill('input[type="email"], input[name="email"]', '');
    await page.fill('input[type="password"], input[name="password"]', '');
    
    // Fill credentials
    await page.fill('input[type="email"], input[name="email"]', credentials.email);
    await page.fill('input[type="password"], input[name="password"]', credentials.password);
    
    // Submit form
    const submitButton = page.locator('button[type="submit"], input[type="submit"]');
    await submitButton.click();
    
    // Wait for navigation with timeout
    await page.waitForURL('**/dashboard', { timeout: TEST_CONFIG.timeouts.navigation });
    
    return true;
  } catch (error) {
    logTestError({
      type: 'auth',
      error: `Authentication failed: ${error.message}`,
      context: 'signInWithCredentials',
      severity: 'critical',
      autoFixable: true,
      suggestedFix: 'Check if auth endpoints are working and credentials are correct'
    });
    return false;
  }
}

// API endpoint testing helper
async function testApiEndpoint(page: Page, endpoint: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', data?: any) {
  try {
    const response = await page.request[method.toLowerCase()](endpoint, {
      data: data ? JSON.stringify(data) : undefined,
      headers: data ? { 'Content-Type': 'application/json' } : {}
    });
    
    if (!response.ok()) {
      logTestError({
        type: 'api',
        error: `API endpoint ${method} ${endpoint} failed with status ${response.status()}`,
        context: 'testApiEndpoint',
        severity: response.status() >= 500 ? 'critical' : 'high',
        autoFixable: true,
        suggestedFix: `Check API implementation for ${endpoint}`
      });
      return false;
    }
    
    return await response.json();
  } catch (error) {
    logTestError({
      type: 'api',
      error: `API request failed: ${error.message}`,
      context: `${method} ${endpoint}`,
      severity: 'high',
      autoFixable: true,
      suggestedFix: 'Verify API server is running and endpoint exists'
    });
    return null;
  }
}

test.describe('Comprehensive OLGulve System Tests', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
    
    // Clear any existing state
    await context.clearCookies();
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  });

  test.afterAll(async () => {
    await context.close();
    
    // Generate error report for auto-fixing
    if (testErrors.length > 0) {
      console.log('\n=== TEST ERRORS SUMMARY ===');
      testErrors.forEach(error => {
        console.log(`${error.severity.toUpperCase()}: ${error.type} - ${error.error}`);
        if (error.suggestedFix) {
          console.log(`  Fix: ${error.suggestedFix}`);
        }
      });
    }
  });

  test.describe('Authentication & Authorization', () => {
    test('should handle login flow with valid credentials', async () => {
      const success = await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
      expect(success).toBeTruthy();
      
      // Verify dashboard is accessible
      await expect(page.locator('h1, [data-testid="dashboard-title"], .dashboard-header')).toBeVisible({ timeout: TEST_CONFIG.timeouts.element });
    });

    test('should redirect unauthenticated users', async () => {
      await page.context().clearCookies();
      await page.goto('/dashboard');
      
      await expect(page).toHaveURL(/.*signin.*|.*login.*/);
    });

    test('should handle logout properly', async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
      
      const signOutButton = page.locator('button:has-text("Sign Out"), a:has-text("Sign Out"), [data-testid="sign-out"], .sign-out');
      if (await signOutButton.isVisible()) {
        await signOutButton.click();
        await expect(page).toHaveURL(/.*signin.*|.*login.*/);
      } else {
        logTestError({
          type: 'ui',
          error: 'Sign out button not found',
          context: 'logout test',
          severity: 'medium',
          autoFixable: true,
          suggestedFix: 'Add sign out button to dashboard layout'
        });
      }
    });

    test('should enforce role-based access control', async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
      
      // Test admin access to user management
      await page.goto('/dashboard/users');
      const isAccessible = await page.locator('h1, [data-testid="page-title"]').isVisible({ timeout: 5000 });
      
      if (!isAccessible) {
        logTestError({
          type: 'auth',
          error: 'Admin cannot access user management page',
          context: 'RBAC test',
          severity: 'high',
          autoFixable: true,
          suggestedFix: 'Check RBAC middleware and user permissions'
        });
      }
    });
  });

  test.describe('Dashboard & Navigation', () => {
    test.beforeEach(async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
    });

    test('should load dashboard with all major sections', async () => {
      await page.goto('/dashboard');
      
      // Check for main dashboard elements
      const dashboardElements = [
        'h1, [data-testid="dashboard-title"]',
        'nav, [role="navigation"]',
        '.dashboard-stats, [data-testid="stats"]',
        '.recent-activity, [data-testid="activity"]'
      ];
      
      for (const selector of dashboardElements) {
        const element = page.locator(selector);
        if (!(await element.isVisible({ timeout: 2000 }))) {
          logTestError({
            type: 'ui',
            error: `Dashboard element not found: ${selector}`,
            context: 'dashboard loading',
            severity: 'medium',
            autoFixable: true,
            suggestedFix: `Add missing dashboard component: ${selector}`
          });
        }
      }
    });

    test('should navigate to all major features', async () => {
      const navigationTests = [
        { path: '/dashboard/sales-leads', name: 'Sales Leads' },
        { path: '/dashboard/projects', name: 'Projects' },
        { path: '/dashboard/estimation', name: 'Estimation' },
        { path: '/dashboard/floor-codes', name: 'Floor Codes' },
        { path: '/dashboard/quotes', name: 'Quotes' },
        { path: '/dashboard/inbox', name: 'Inbox' },
        { path: '/dashboard/financial-overview', name: 'Financial Overview' },
        { path: '/dashboard/users', name: 'Users' }
      ];
      
      for (const nav of navigationTests) {
        try {
          await page.goto(nav.path);
          await page.waitForLoadState('networkidle', { timeout: 5000 });
          
          // Check if page loaded successfully
          const pageTitle = page.locator('h1, [data-testid="page-title"], .page-header h1');
          const isVisible = await pageTitle.isVisible({ timeout: 3000 });
          
          if (!isVisible) {
            logTestError({
              type: 'navigation',
              error: `${nav.name} page failed to load properly`,
              context: `Navigation to ${nav.path}`,
              severity: 'high',
              autoFixable: true,
              suggestedFix: `Check ${nav.path} page component and routing`
            });
          }
        } catch (error) {
          logTestError({
            type: 'navigation',
            error: `Navigation to ${nav.path} failed: ${error.message}`,
            context: 'feature navigation',
            severity: 'high',
            autoFixable: true,
            suggestedFix: `Verify route exists and component is properly implemented for ${nav.path}`
          });
        }
      }
    });
  });

  test.describe('API Endpoints', () => {
    test.beforeEach(async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
    });

    test('should test critical API endpoints', async () => {
      const apiEndpoints = [
        { url: '/api/proxy/users/me', method: 'GET' as const, name: 'User Profile' },
        { url: '/api/proxy/leads', method: 'GET' as const, name: 'Sales Leads' },
        { url: '/api/proxy/projects', method: 'GET' as const, name: 'Projects' },
        { url: '/api/proxy/floor-codes', method: 'GET' as const, name: 'Floor Codes' },
        { url: '/api/proxy/dashboard/stats', method: 'GET' as const, name: 'Dashboard Stats' },
        { url: '/api/proxy/pricebook', method: 'GET' as const, name: 'Pricebook' }
      ];
      
      for (const endpoint of apiEndpoints) {
        const result = await testApiEndpoint(page, endpoint.url, endpoint.method);
        if (result === null || result === false) {
          logTestError({
            type: 'api',
            error: `${endpoint.name} API endpoint not working`,
            context: `API test for ${endpoint.url}`,
            severity: 'high',
            autoFixable: true,
            suggestedFix: `Implement or fix API endpoint: ${endpoint.url}`
          });
        }
      }
    });

    test('should handle API errors gracefully', async () => {
      // Test non-existent endpoint
      const result = await testApiEndpoint(page, '/api/proxy/nonexistent', 'GET');
      expect(result).toBeFalsy();
      
      // Test malformed request
      await page.route('**/api/proxy/leads', route => route.abort('failed'));
      const response = await testApiEndpoint(page, '/api/proxy/leads', 'GET');
      expect(response).toBeFalsy();
    });
  });

  test.describe('Feature-Specific Tests', () => {
    test.beforeEach(async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
    });

    test('should test Sales Leads functionality', async () => {
      await page.goto('/dashboard/sales-leads');
      
      // Check for leads list
      const leadsTable = page.locator('table, .leads-list, [data-testid="leads-table"]');
      if (!(await leadsTable.isVisible({ timeout: 5000 }))) {
        logTestError({
          type: 'component',
          error: 'Sales leads table not visible',
          context: 'Sales leads page',
          severity: 'high',
          autoFixable: true,
          suggestedFix: 'Add leads table component and data loading'
        });
      }
      
      // Test create new lead functionality
      const createButton = page.locator('button:has-text("Create"), button:has-text("New"), [data-testid="create-lead"]');
      if (await createButton.isVisible()) {
        await createButton.click();
        
        // Check if modal or form opens
        const form = page.locator('form, .modal, [data-testid="lead-form"]');
        if (!(await form.isVisible({ timeout: 3000 }))) {
          logTestError({
            type: 'ui',
            error: 'Create lead form not opening',
            context: 'Lead creation',
            severity: 'medium',
            autoFixable: true,
            suggestedFix: 'Fix lead creation modal/form component'
          });
        }
      }
    });

    test('should test Estimation system', async () => {
      await page.goto('/dashboard/estimation');
      
      // Check for estimation interface
      const estimationInterface = page.locator('.estimation-interface, [data-testid="estimation-interface"]');
      if (!(await estimationInterface.isVisible({ timeout: 5000 }))) {
        logTestError({
          type: 'component',
          error: 'Estimation interface not loaded',
          context: 'Estimation page',
          severity: 'high',
          autoFixable: true,
          suggestedFix: 'Implement estimation interface component'
        });
      }
      
      // Test floor code integration
      await page.goto('/dashboard/floor-codes');
      const floorCodesTable = page.locator('table, .floor-codes-list, [data-testid="floor-codes"]');
      if (!(await floorCodesTable.isVisible({ timeout: 5000 }))) {
        logTestError({
          type: 'component',
          error: 'Floor codes table not visible',
          context: 'Floor codes page',
          severity: 'high',
          autoFixable: true,
          suggestedFix: 'Add floor codes table component'
        });
      }
    });

    test('should test Document processing workflow', async () => {
      await page.goto('/dashboard/inbox');
      
      // Check for document inbox
      const inbox = page.locator('.inbox-container, [data-testid="inbox"]');
      if (!(await inbox.isVisible({ timeout: 5000 }))) {
        logTestError({
          type: 'component',
          error: 'Document inbox not visible',
          context: 'Inbox page',
          severity: 'high',
          autoFixable: true,
          suggestedFix: 'Implement document inbox component'
        });
      }
      
      // Test file upload if available
      const uploadButton = page.locator('input[type="file"], [data-testid="upload"]');
      if (await uploadButton.isVisible()) {
        // This would test file upload functionality
        console.log('File upload functionality detected');
      }
    });

    test('should test WebSocket connections', async () => {
      await page.goto('/dashboard/estimation');
      
      // Monitor WebSocket connections
      let wsConnected = false;
      page.on('websocket', ws => {
        wsConnected = true;
        ws.on('close', () => {
          logTestError({
            type: 'network',
            error: 'WebSocket connection closed unexpectedly',
            context: 'Real-time estimation',
            severity: 'medium',
            autoFixable: true,
            suggestedFix: 'Check WebSocket implementation and error handling'
          });
        });
      });
      
      // Wait a bit to see if WebSocket connects
      await page.waitForTimeout(3000);
      
      if (!wsConnected) {
        logTestError({
          type: 'network',
          error: 'WebSocket connection not established',
          context: 'Real-time features',
          severity: 'low',
          autoFixable: true,
          suggestedFix: 'Verify WebSocket server is running and properly configured'
        });
      }
    });
  });

  test.describe('Error Handling & Edge Cases', () => {
    test.beforeEach(async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
    });

    test('should handle API server downtime gracefully', async () => {
      // Intercept all API calls and simulate server down
      await page.route('**/api/proxy/**', route => route.abort('connectionreset'));
      
      await page.goto('/dashboard');
      
      // Check for error handling UI
      const errorMessage = page.locator('.error-message, [data-testid="error"], .alert-danger');
      if (!(await errorMessage.isVisible({ timeout: 5000 }))) {
        logTestError({
          type: 'ui',
          error: 'No error handling UI shown when API is down',
          context: 'API downtime simulation',
          severity: 'medium',
          autoFixable: true,
          suggestedFix: 'Add error boundary and API error handling components'
        });
      }
    });

    test('should handle malformed data responses', async () => {
      // Intercept API and return malformed data
      await page.route('**/api/proxy/leads', route => 
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"invalid": json format'
        })
      );
      
      await page.goto('/dashboard/sales-leads');
      
      // Should handle malformed JSON gracefully
      await page.waitForTimeout(2000);
      
      // Check if error is handled
      const hasError = await page.locator('.error-message, [data-testid="error"]').isVisible();
      if (!hasError) {
        logTestError({
          type: 'api',
          error: 'Malformed JSON response not handled properly',
          context: 'API response parsing',
          severity: 'medium',
          autoFixable: true,
          suggestedFix: 'Add JSON parsing error handling in API requests'
        });
      }
    });

    test('should handle slow network conditions', async () => {
      // Simulate slow network
      await page.route('**/api/proxy/**', async route => {
        await new Promise(resolve => setTimeout(resolve, 5000)); // 5 second delay
        route.continue();
      });
      
      await page.goto('/dashboard/sales-leads');
      
      // Check for loading indicators
      const loadingIndicator = page.locator('.loading, .spinner, [data-testid="loading"]');
      const hasLoading = await loadingIndicator.isVisible({ timeout: 1000 });
      
      if (!hasLoading) {
        logTestError({
          type: 'ui',
          error: 'No loading indicator shown during slow API calls',
          context: 'Slow network simulation',
          severity: 'low',
          autoFixable: true,
          suggestedFix: 'Add loading states to components making API calls'
        });
      }
    });
  });

  test.describe('Performance & Accessibility', () => {
    test.beforeEach(async () => {
      await signInWithCredentials(page, TEST_CONFIG.credentials.admin);
    });

    test('should meet basic accessibility standards', async () => {
      await page.goto('/dashboard');
      
      // Check for basic accessibility attributes
      const mainContent = await page.locator('main, [role="main"]').count();
      if (mainContent === 0) {
        logTestError({
          type: 'ui',
          error: 'No main content area with proper role',
          context: 'Accessibility check',
          severity: 'medium',
          autoFixable: true,
          suggestedFix: 'Add main role to primary content area'
        });
      }
      
      // Check for navigation landmarks
      const navigation = await page.locator('nav, [role="navigation"]').count();
      if (navigation === 0) {
        logTestError({
          type: 'ui',
          error: 'No navigation landmarks found',
          context: 'Accessibility check',
          severity: 'medium',
          autoFixable: true,
          suggestedFix: 'Add proper navigation roles and structure'
        });
      }
    });

    test('should load pages within reasonable time', async () => {
      const pages = ['/dashboard', '/dashboard/sales-leads', '/dashboard/projects'];
      
      for (const pagePath of pages) {
        const startTime = Date.now();
        await page.goto(pagePath);
        await page.waitForLoadState('networkidle');
        const loadTime = Date.now() - startTime;
        
        if (loadTime > 5000) {
          logTestError({
            type: 'ui',
            error: `Page ${pagePath} took ${loadTime}ms to load (>5000ms)`,
            context: 'Performance check',
            severity: 'low',
            autoFixable: true,
            suggestedFix: 'Optimize page loading performance and bundle size'
          });
        }
      }
    });
  });
});

// Export test errors for auto-fixing system
export { testErrors, TestError };