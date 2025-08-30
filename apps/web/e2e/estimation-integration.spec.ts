import { test, expect } from '@playwright/test';

test.describe('Estimation Module Integration', () => {
  const TEST_LEAD_ID = 'test-lead-1';
  
  test.beforeEach(async ({ page }) => {
    // Login before each test
    await page.goto('/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    // Wait for dashboard to load
    await page.waitForURL('**/dashboard', { timeout: 10000 });
  });

  test('should display leads list', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Wait for leads table to load
    await page.waitForSelector('[data-testid="leads-table"]', { timeout: 10000 });
    
    // Check if test leads are displayed
    await expect(page.locator('text=Anders Nielsen')).toBeVisible();
    await expect(page.locator('text=anders.nielsen@example.dk')).toBeVisible();
  });

  test('should navigate to lead detail page', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    await page.waitForSelector('[data-testid="leads-table"]');
    
    // Click the view button for the test lead
    await page.click(`[data-testid="view-lead-${TEST_LEAD_ID}"]`);
    
    // Should navigate to lead detail page
    await page.waitForURL(`**/sales-leads/${TEST_LEAD_ID}`);
    
    // Check if lead details are displayed
    await expect(page.locator('h1:has-text("Anders Nielsen")')).toBeVisible();
    await expect(page.locator('text=anders.nielsen@example.dk')).toBeVisible();
  });

  test('should have estimation button in lead detail page', async ({ page }) => {
    await page.goto(`/dashboard/sales-leads/${TEST_LEAD_ID}`);
    
    // Check for estimation button (use first one if multiple exist)
    const estimationButton = page.locator('a:has-text("Start Prisberegning")').first();
    await expect(estimationButton).toBeVisible();
    
    // Check if button has correct href
    const href = await estimationButton.getAttribute('href');
    expect(href).toContain(`/dashboard/estimation?leadId=${TEST_LEAD_ID}`);
  });

  test('should navigate to estimation page with leadId', async ({ page }) => {
    await page.goto(`/dashboard/sales-leads/${TEST_LEAD_ID}`);
    
    // Click estimation button (use first one if multiple exist)
    await page.locator('a:has-text("Start Prisberegning")').first().click();
    
    // Should navigate to estimation page with leadId
    await page.waitForURL(`**/estimation?leadId=${TEST_LEAD_ID}`);
    
    // Check if lead info is displayed
    await expect(page.locator('text=Lead: Anders Nielsen')).toBeVisible();
    await expect(page.locator('text=anders.nielsen@example.dk').first()).toBeVisible();
  });

  test('should redirect to sales-leads when no leadId provided', async ({ page }) => {
    // Try to access estimation page without leadId
    await page.goto('/dashboard/estimation');
    
    // Should redirect to sales-leads page
    await page.waitForURL('**/sales-leads');
    await expect(page).toHaveURL(/sales-leads/);
  });

  test('complete flow: leads list → lead detail → estimation', async ({ page }) => {
    // Start from leads list
    await page.goto('/dashboard/sales-leads');
    await page.waitForSelector('[data-testid="leads-table"]');
    
    // Navigate to lead detail by clicking the view button
    await page.click(`[data-testid="view-lead-${TEST_LEAD_ID}"]`);
    await page.waitForURL(`**/sales-leads/${TEST_LEAD_ID}`);
    
    // Verify lead detail page
    await expect(page.locator('h1:has-text("Anders Nielsen")')).toBeVisible();
    
    // Navigate to estimation
    await page.locator('a:has-text("Start Prisberegning")').first().click();
    await page.waitForURL(`**/estimation?leadId=${TEST_LEAD_ID}`);
    
    // Verify estimation page with lead context
    await expect(page.locator('text=Lead: Anders Nielsen')).toBeVisible();
    await expect(page.locator('h1:has-text("Prisberegning")').first()).toBeVisible();
  });

  test('should show proper breadcrumbs in estimation page', async ({ page }) => {
    await page.goto(`/dashboard/estimation?leadId=${TEST_LEAD_ID}`);
    
    // Check breadcrumb navigation
    await expect(page.locator('.breadcrumb')).toBeVisible();
    await expect(page.locator('.breadcrumb a:has-text("Dashboard")')).toBeVisible();
    await expect(page.locator('.breadcrumb a:has-text("Salgs Leads")')).toBeVisible();
    await expect(page.locator('.breadcrumb a:has-text("Lead Detaljer")')).toBeVisible();
    await expect(page.locator('.breadcrumb:has-text("Prisberegning")')).toBeVisible();
  });
});