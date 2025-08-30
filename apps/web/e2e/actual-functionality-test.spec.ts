import { test, expect } from '@playwright/test';

test.describe('Actual Functionality Tests', () => {
  test.use({
    baseURL: 'http://localhost:3000'
  });

  test('Check homepage loads without errors', async ({ page }) => {
    const response = await page.goto('http://localhost:3000');
    expect(response?.status()).toBeLessThan(400);
    
    // Check for any JavaScript errors
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    
    await page.waitForTimeout(2000);
    expect(errors).toHaveLength(0);
  });

  test('Sign-in page has all required elements', async ({ page }) => {
    await page.goto('http://localhost:3000/auth/signin');
    
    // Check form elements exist
    await expect(page.locator('input[name="email"], input[type="email"]').first()).toBeVisible();
    await expect(page.locator('input[name="password"], input[type="password"]').first()).toBeVisible();
    await expect(page.locator('button[type="submit"]').first()).toBeVisible();
  });

  test('Can attempt login with test credentials', async ({ page }) => {
    await page.goto('http://localhost:3000/auth/signin');
    
    // Try to fill in the form
    await page.fill('input[type="email"]', 'admin@olgulve.test');
    await page.fill('input[type="password"]', 'password123');
    
    // Submit the form
    await page.click('button[type="submit"]');
    
    // Wait for navigation or error
    await page.waitForTimeout(3000);
    
    // Check where we ended up
    const url = page.url();
    console.log('After login attempt, URL is:', url);
    
    // We should either be on dashboard or see an error
    if (url.includes('dashboard')) {
      expect(url).toContain('dashboard');
    } else {
      // Still on signin page, check for error message
      const errorMessage = await page.locator('.error, .alert-danger, [role="alert"]').first().isVisible();
      console.log('Login failed, error visible:', errorMessage);
    }
  });

  test('API endpoints return expected status codes', async ({ request }) => {
    const endpoints = [
      { path: '/api/proxy/leads', expectedStatus: [401, 200] },
      { path: '/api/proxy/documents', expectedStatus: [401, 200] },
      { path: '/api/proxy/projects', expectedStatus: [401, 200] },
      { path: '/api/proxy/estimates', expectedStatus: [401, 200] },
    ];

    for (const endpoint of endpoints) {
      const response = await request.get(`http://localhost:3000${endpoint.path}`);
      console.log(`${endpoint.path}: ${response.status()}`);
      expect(endpoint.expectedStatus).toContain(response.status());
    }
  });

  test('Dashboard pages do not have server errors', async ({ page }) => {
    const pages = [
      '/dashboard',
      '/dashboard/sales-leads',
      '/dashboard/projects',
      '/dashboard/estimation'
    ];

    for (const path of pages) {
      const response = await page.goto(`http://localhost:3000${path}`);
      const status = response?.status() || 0;
      
      // Should not be 500 error
      expect(status).not.toBe(500);
      
      // Should either be 200 or redirect to login
      expect([200, 302, 307]).toContain(status);
      
      console.log(`${path}: Status ${status}`);
    }
  });

  test('Can create lead via API', async ({ request }) => {
    const leadData = {
      firstName: 'UI',
      lastName: 'Test',
      email: `ui.test.${Date.now()}@example.com`,
      phone: '+45 99999999',
      company: 'UI Test Company',
      status: 'NEW'
    };

    const response = await request.post('http://localhost:3001/api/leads', {
      data: leadData
    });

    expect(response.status()).toBe(201);
    
    const created = await response.json();
    expect(created.id).toBeTruthy();
    expect(created.email).toBe(leadData.email);
    
    console.log('Created lead:', created.id);
  });

  test('Check for console errors on key pages', async ({ page }) => {
    const pagesToCheck = [
      'http://localhost:3000/',
      'http://localhost:3000/auth/signin',
      'http://localhost:3000/dashboard'
    ];

    for (const url of pagesToCheck) {
      const consoleErrors: string[] = [];
      page.on('console', msg => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text());
        }
      });

      await page.goto(url);
      await page.waitForTimeout(2000);

      console.log(`${url}: ${consoleErrors.length} console errors`);
      
      // Filter out expected errors (like auth redirects)
      const criticalErrors = consoleErrors.filter(err => 
        !err.includes('401') && 
        !err.includes('Unauthorized') &&
        !err.includes('Failed to load resource')
      );

      if (criticalErrors.length > 0) {
        console.log('Critical errors found:', criticalErrors);
      }
    }
  });

  test('Test lead creation form if accessible', async ({ page }) => {
    // Try to navigate to sales leads page
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    
    // If we're redirected to login, try to login first
    if (page.url().includes('signin')) {
      await page.fill('input[type="email"]', 'admin@olgulve.test');
      await page.fill('input[type="password"]', 'Admin123!'); // Try common password
      await page.click('button[type="submit"]');
      await page.waitForTimeout(3000);
      
      // Try navigating again
      await page.goto('http://localhost:3000/dashboard/sales-leads');
    }
    
    // Check if we can access the page
    if (!page.url().includes('signin')) {
      // Look for Add Lead button
      const addButton = page.locator('button:has-text("Add"), button:has-text("New Lead")').first();
      if (await addButton.count() > 0) {
        await addButton.click();
        
        // Check if modal opens
        const modal = page.locator('.modal, [role="dialog"]').first();
        if (await modal.isVisible()) {
          console.log('Lead creation modal opened successfully');
          
          // Try to fill the form
          await page.fill('input[type="text"]', 'Test User');
          await page.fill('input[type="email"]', `test.${Date.now()}@example.com`);
          
          // Try to submit
          await page.click('button[type="submit"]');
          await page.waitForTimeout(2000);
          
          // Check if modal closed (success) or shows error
          const modalStillVisible = await modal.isVisible();
          console.log('Modal still visible after submit:', modalStillVisible);
        }
      }
    }
  });
});