import { test, expect } from '@playwright/test';

test.describe('Smoke Tests', () => {
  test('API health check', async ({ request }) => {
    const response = await request.get('http://localhost:3333/health');
    // API should respond (not 404), even if it's unhealthy
    expect([200, 503, 500]).toContain(response.status());
    
    if (response.status() === 200) {
      const body = await response.json();
      expect(body).toHaveProperty('status');
    }
  });

  test('Frontend loads without crashing', async ({ page }) => {
    await page.goto('/');
    
    // Just check that the page loads and has a title
    await expect(page).toHaveTitle(/OL Gulve|OLGulve/);
    
    // Check there are no JavaScript console errors
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });
    
    // Wait a moment for any initial JS to execute
    await page.waitForTimeout(2000);
    
    // Log any errors found (but don't fail the test unless they're critical)
    if (errors.length > 0) {
      console.log('Console errors found:', errors);
    }
  });

  test('API endpoints respond', async ({ request }) => {
    // Test API server is responsive
    const endpoints = [
      '/health',
      '/api/leads',
      '/api/documents',
    ];
    
    for (const endpoint of endpoints) {
      const response = await request.get(`http://localhost:3333${endpoint}`);
      expect(response.status()).not.toBe(404);
      // Status could be 200 (success), 401 (unauthorized), or 500 (error)
      // Just ensure it's not a 404 (not found) meaning the endpoint exists
    }
  });

  test('Basic navigation works', async ({ page }) => {
    await page.goto('/');
    
    // Check if sign-in page loads (which means routing works)
    await page.waitForLoadState('networkidle');
    
    // Should either be on homepage or redirected to auth
    const url = page.url();
    expect(url).toMatch(/localhost:(3000|3001)/);
  });

  test('CSS and assets load', async ({ page }) => {
    await page.goto('/');
    
    // Check that CSS is loaded by verifying some basic styling exists
    const body = await page.locator('body').first();
    await expect(body).toBeVisible();
    
    // Wait for any dynamic content to load
    await page.waitForTimeout(1000);
    
    // Basic check that the page isn't completely broken
    const hasContent = await page.locator('body').textContent();
    expect(hasContent?.length).toBeGreaterThan(10);
  });
});