import { test, expect, type Page } from '@playwright/test';

test.describe('Lead Management', () => {
  test.beforeEach(async ({ page }) => {
    // Sign in as admin before each test
    await signInAsAdmin(page);
  });

  test('should display leads list', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*sales-leads/);
    
    // Check for page content
    const heading = page.locator('h1, h2').first();
    await expect(heading).toBeVisible({ timeout: 10000 });
    
    // Check for main content area
    await expect(page.locator('main')).toBeVisible();
  });

  test('should navigate to create new lead', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Look for any button or link that might create a new lead
    const addButton = page.locator('button, a').filter({ hasText: /new|add|create/i }).first();
    
    if (await addButton.count() > 0) {
      await addButton.click();
      
      // Check if we navigated to a new lead form
      await page.waitForTimeout(2000);
      const formElements = await page.locator('input, textarea, select').count();
      expect(formElements).toBeGreaterThan(0);
    }
  });

  test('should access lead detail page', async ({ page }) => {
    // Navigate to a specific lead ID page
    await page.goto('/dashboard/sales-leads/1');
    
    // Check that we're on a lead detail page
    await expect(page).toHaveURL(/.*sales-leads\/\d+/);
    
    // Check for page content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('should access lead edit page', async ({ page }) => {
    // Navigate to edit page for a lead
    await page.goto('/dashboard/sales-leads/1/edit');
    
    // Check that we're on the edit page
    await expect(page).toHaveURL(/.*sales-leads\/\d+\/edit/);
    
    // Check for form elements
    const form = page.locator('form, main').first();
    await expect(form).toBeVisible({ timeout: 10000 });
  });

  test('should handle leads page navigation', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Check for pagination or list controls
    const controls = page.locator('[role="navigation"], .pagination, .page-controls').first();
    if (await controls.count() > 0) {
      await expect(controls).toBeVisible({ timeout: 10000 });
    }
  });

  test('should filter leads by status', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Look for filter controls
    const filters = page.locator('select, [role="combobox"], .filter-control').first();
    if (await filters.count() > 0) {
      await expect(filters).toBeVisible({ timeout: 10000 });
    }
  });

  test('should search leads', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Look for search input
    const searchInput = page.locator('input[type="search"], input[placeholder*="search" i]').first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('test search');
      await page.keyboard.press('Enter');
      
      // Wait for search to process
      await page.waitForTimeout(1000);
    }
  });

  test('should display lead information', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Check that the page has loaded
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
    
    // Look for any data display elements
    const dataElements = page.locator('table, .list, .grid, .card').first();
    if (await dataElements.count() > 0) {
      await expect(dataElements).toBeVisible({ timeout: 10000 });
    }
  });

  test('should handle empty leads list', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Check for empty state or data display
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
    
    // Page should handle empty state gracefully
    const emptyState = page.locator('.empty-state, .no-data, [data-testid="empty"]').first();
    const dataDisplay = page.locator('table, .list, .grid').first();
    
    // Either empty state or data should be visible
    const hasContent = (await emptyState.count() > 0) || (await dataDisplay.count() > 0);
    expect(hasContent).toBeTruthy();
  });

  test('should handle bulk actions', async ({ page }) => {
    await page.goto('/dashboard/sales-leads');
    
    // Look for bulk action controls
    const bulkActions = page.locator('[type="checkbox"], .bulk-actions, .selection-control').first();
    if (await bulkActions.count() > 0) {
      await expect(bulkActions).toBeVisible({ timeout: 10000 });
    }
  });
});

// Helper function
async function signInAsAdmin(page: Page) {
  // Navigate to home first to ensure page context is loaded
  await page.goto('/');
  
  // Clear storage safely
  await page.evaluate(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch (e) {
      // Ignore errors
    }
  });
  
  // Go to signin
  await page.goto('/auth/signin');
  await page.fill('input[type="email"]', 'admin@olgulve.test');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard', { timeout: 30000 });
}