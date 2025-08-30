import { test, expect } from '@playwright/test';

test.describe('Debug Sales Leads Page', () => {
  test('debug what loads on sales-leads page', async ({ page }) => {
    // Enable verbose console logging
    page.on('console', msg => console.log('Browser console:', msg.text()));
    page.on('pageerror', err => console.log('Page error:', err));
    
    // Login first
    await page.goto('/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Wait for dashboard to load
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    console.log('Logged in successfully, navigating to sales-leads');
    
    // Navigate to sales-leads
    await page.goto('/dashboard/sales-leads');
    
    // Wait a bit for page to render
    await page.waitForTimeout(2000);
    
    // Take screenshot
    await page.screenshot({ path: 'sales-leads-debug.png', fullPage: true });
    console.log('Screenshot saved as sales-leads-debug.png');
    
    // Log what's on the page
    const bodyText = await page.textContent('body');
    console.log('Page body text:', bodyText?.substring(0, 500));
    
    // Check for specific elements
    const hasTable = await page.locator('[data-testid="leads-table"]').count();
    console.log('Has leads-table element:', hasTable);
    
    const hasNoLeadsMessage = await page.locator('[data-testid="no-leads-message"]').count();
    console.log('Has no-leads-message element:', hasNoLeadsMessage);
    
    const hasLoadingSpinner = await page.locator('.spinner-border').count();
    console.log('Has loading spinner:', hasLoadingSpinner);
    
    const hasError = await page.locator('.alert-danger').count();
    console.log('Has error alert:', hasError);
    
    if (hasError > 0) {
      const errorText = await page.locator('.alert-danger').textContent();
      console.log('Error text:', errorText);
    }
    
    // Check network requests
    const apiResponse = await page.evaluate(async () => {
      try {
        const res = await fetch('/api/proxy/leads');
        const data = await res.json();
        return { status: res.status, data };
      } catch (err) {
        return { error: String(err) };
      }
    });
    console.log('API response:', JSON.stringify(apiResponse, null, 2));
  });
});