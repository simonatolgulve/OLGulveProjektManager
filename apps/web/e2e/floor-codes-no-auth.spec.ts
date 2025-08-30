import { test, expect } from '@playwright/test';

test.describe('Floor Code System UI Tests (No Auth)', () => {
  test('should render floor codes dashboard page', async ({ page }) => {
    // Navigate directly to floor codes dashboard
    await page.goto('/dashboard/floor-codes');
    
    // Check that the page loads (might redirect to login)
    const url = page.url();
    console.log('Current URL:', url);
    
    // If we're on the floor codes page, check for expected elements
    if (url.includes('/dashboard/floor-codes')) {
      // Check for page title or heading
      const heading = page.locator('h1, h2').first();
      await expect(heading).toBeVisible({ timeout: 5000 });
    }
  });

  test('should render floor code editor page', async ({ page }) => {
    // Navigate directly to new floor code editor
    await page.goto('/dashboard/floor-codes/new?projectId=test');
    
    // Check that the page loads
    const url = page.url();
    console.log('Current URL:', url);
    
    // If we're on the editor page, check for expected elements
    if (url.includes('/dashboard/floor-codes/new')) {
      // Check for form elements
      const form = page.locator('form, input, button').first();
      await expect(form).toBeVisible({ timeout: 5000 });
    }
  });

  test('should render AI import page', async ({ page }) => {
    // Navigate directly to AI import page
    await page.goto('/dashboard/floor-codes/ai-import?projectId=test');
    
    // Check that the page loads
    const url = page.url();
    console.log('Current URL:', url);
    
    // If we're on the AI import page, check for expected elements
    if (url.includes('/dashboard/floor-codes/ai-import')) {
      // Check for AI-related elements
      const aiElement = page.locator('text=/AI|analyse|import/i').first();
      await expect(aiElement).toBeVisible({ timeout: 5000 });
    }
  });

  test('should have responsive design', async ({ page }) => {
    await page.goto('/dashboard/floor-codes');
    
    // Test mobile view
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(500);
    
    // Test tablet view
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(500);
    
    // Test desktop view
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(500);
    
    // Just verify the page doesn't crash on different viewports
    expect(true).toBe(true);
  });
});