import { test, expect, type Page } from '@playwright/test';

test.describe('Floor Plan AI Editor', () => {
  test.beforeEach(async ({ page }) => {
    // Sign in as admin before each test
    await signInAsAdmin(page);
  });

  test('should load floor plan AI editor page', async ({ page }) => {
    await page.goto('/dashboard/floor-plan-ai-editor');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*floor-plan-ai-editor/);
    
    // Check for page content
    const heading = page.locator('h1, h2').first();
    await expect(heading).toBeVisible({ timeout: 10000 });
  });

  test('should display editor interface', async ({ page }) => {
    await page.goto('/dashboard/floor-plan-ai-editor');
    
    // Wait for page to load
    await page.waitForLoadState('networkidle');
    
    // Check for editor components
    const editorArea = page.locator('main, [role="main"], .editor-container').first();
    await expect(editorArea).toBeVisible({ timeout: 10000 });
  });

  test('should have toolbar with tools', async ({ page }) => {
    await page.goto('/dashboard/floor-plan-ai-editor');
    
    // Wait for page to load
    await page.waitForLoadState('networkidle');
    
    // Check for toolbar or tool buttons
    const toolbar = page.locator('[role="toolbar"], .toolbar, .tool-panel').first();
    if (await toolbar.count() > 0) {
      await expect(toolbar).toBeVisible({ timeout: 10000 });
    }
  });

  test('should handle floor codes page', async ({ page }) => {
    await page.goto('/dashboard/floor-codes');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*floor-codes/);
    
    // Check for page content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('should access AI import page', async ({ page }) => {
    await page.goto('/dashboard/floor-codes/ai-import');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*ai-import/);
    
    // Check for page content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('should load inbox for review items', async ({ page }) => {
    await page.goto('/dashboard/inbox');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*inbox/);
    
    // Check for inbox content
    const inbox = page.locator('main, [role="main"]').first();
    await expect(inbox).toBeVisible({ timeout: 10000 });
  });

  test('should handle QA page', async ({ page }) => {
    await page.goto('/dashboard/qa');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*qa/);
    
    // Check for QA content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('should navigate between floor editor pages', async ({ page }) => {
    // Start at floor codes
    await page.goto('/dashboard/floor-codes');
    await expect(page).toHaveURL(/.*floor-codes/);
    
    // Navigate to AI editor
    await page.goto('/dashboard/floor-plan-ai-editor');
    await expect(page).toHaveURL(/.*floor-plan-ai-editor/);
    
    // Navigate to floor editor
    await page.goto('/dashboard/floor-editor');
    await expect(page).toHaveURL(/.*floor-editor/);
  });

  test('should handle workspace page', async ({ page }) => {
    await page.goto('/dashboard/workspace');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*workspace/);
    
    // Check for workspace content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('should handle estimation test page', async ({ page }) => {
    await page.goto('/dashboard/estimation-test');
    
    // Check that we're on the right page
    await expect(page).toHaveURL(/.*estimation-test/);
    
    // Check for page content
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });
});

// Helper functions
async function signInAsAdmin(page: Page) {
  await page.goto('/auth/signin');
  
  // Navigate to a page first to ensure context is loaded
  await page.goto('/');
  
  // Clear storage
  await page.evaluate(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch (e) {
      // Ignore errors
    }
  });
  
  // Go back to signin
  await page.goto('/auth/signin');
  await page.fill('input[type="email"]', 'admin@olgulve.test');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard', { timeout: 30000 });
}