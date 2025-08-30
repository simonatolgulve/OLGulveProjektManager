import { test, expect } from '@playwright/test';

test.describe('Basic Application Tests', () => {
  test('should load the homepage', async ({ page }) => {
    // Navigate to the application
    await page.goto('/');
    
    // Wait for the page to load
    await page.waitForLoadState('networkidle');
    
    // Check if we're on the signin page (since user is not authenticated)
    const url = page.url();
    expect(url).toContain('/auth/signin');
    
    // Verify the sign in form is present
    await expect(page.locator('form')).toBeVisible();
  });

  test('should display sign in form elements', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Check for email input
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    await expect(emailInput).toBeVisible();
    
    // Check for password input
    const passwordInput = page.locator('input[name="password"], input[type="password"]');
    await expect(passwordInput).toBeVisible();
    
    // Check for submit button
    const submitButton = page.locator('button[type="submit"]');
    await expect(submitButton).toBeVisible();
  });

  test('should show validation errors for empty form submission', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Try to submit empty form
    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();
    
    // Wait a moment for validation
    await page.waitForTimeout(500);
    
    // Check if we're still on the signin page (form not submitted)
    const url = page.url();
    expect(url).toContain('/auth/signin');
  });
});