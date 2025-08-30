import { test, expect, type Page } from '@playwright/test';

test.describe('Authentication Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Clear any existing authentication
    await page.context().clearCookies();
    // Navigate to a page first before trying to clear storage
    await page.goto('/');
    await page.evaluate(() => {
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch (e) {
        // Ignore errors if storage is not accessible
      }
    });
  });

  test('should redirect unauthenticated users to sign-in', async ({ page }) => {
    await page.goto('/dashboard');
    
    // Should redirect to sign-in page
    await expect(page).toHaveURL(/.*auth\/signin.*/);
    
    // Should show sign-in form
    await expect(page.locator('form')).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('should sign in with valid credentials', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Fill in credentials
    await page.fill('input[type="email"]', 'admin@olgulve.test');
    await page.fill('input[type="password"]', 'password123');
    
    // Submit form
    await page.click('button[type="submit"]');
    
    // Should redirect to dashboard
    await page.waitForURL('/dashboard', { timeout: 30000 });
    
    // Should show dashboard content
    await expect(page.locator('h1, [data-testid="dashboard-title"]')).toContainText(/dashboard|welcome/i);
  });

  test('should show error with invalid credentials', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Fill in invalid credentials
    await page.fill('input[type="email"]', 'invalid@test.com');
    await page.fill('input[type="password"]', 'wrongpassword');
    
    // Submit form
    await page.click('button[type="submit"]');
    
    // Should show error message
    await expect(page.locator('[role="alert"], .alert-danger, .error-message')).toBeVisible();
    
    // Should stay on sign-in page
    expect(page.url()).toContain('signin');
  });

  test('should sign out successfully', async ({ page }) => {
    // First sign in
    await signInAsAdmin(page);
    
    // Navigate to dashboard to ensure we're signed in
    await page.goto('/dashboard');
    await expect(page.locator('h1, [data-testid="dashboard-title"]')).toBeVisible();
    
    // Find and click sign out button
    const signOutButton = page.locator('button:has-text("Sign Out"), a:has-text("Sign Out"), [data-testid="sign-out"]');
    await signOutButton.click();
    
    // Should redirect to sign-in page
    await page.waitForURL('/auth/signin', { timeout: 10000 });
    
    // Should clear authentication state
    const authToken = await page.evaluate(() => localStorage.getItem('auth_token'));
    expect(authToken).toBeNull();
  });

  test('should persist session across page refreshes', async ({ page }) => {
    // Sign in
    await signInAsAdmin(page);
    await page.goto('/dashboard');
    
    // Refresh the page
    await page.reload();
    
    // Should still be on dashboard (not redirected to sign-in)
    await expect(page.locator('h1, [data-testid="dashboard-title"]')).toBeVisible();
    expect(page.url()).toContain('/dashboard');
  });

  test('should handle session expiration gracefully', async ({ page }) => {
    // Sign in
    await signInAsAdmin(page);
    await page.goto('/dashboard');
    
    // Simulate session expiration by clearing auth token
    await page.evaluate(() => {
      localStorage.removeItem('auth_token');
      sessionStorage.clear();
    });
    
    // Try to navigate to a protected route
    await page.goto('/dashboard/projects');
    
    // Should redirect to sign-in page
    await expect(page).toHaveURL(/.*auth\/signin.*/);
  });

  test('should show appropriate error for network failures', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Intercept the authentication request to simulate network failure
    await page.route('**/api/auth/**', route => route.abort('failed'));
    
    // Fill in credentials
    await page.fill('input[type="email"]', 'admin@olgulve.test');
    await page.fill('input[type="password"]', 'password123');
    
    // Submit form
    await page.click('button[type="submit"]');
    
    // Should show network error message
    await expect(page.locator('[role="alert"], .alert-danger, .error-message')).toBeVisible();
    
    // Should contain appropriate error text
    const errorText = await page.locator('[role="alert"], .alert-danger, .error-message').textContent();
    expect(errorText?.toLowerCase()).toMatch(/network|connection|error/);
  });
});

// Test role-based access control
test.describe('Role-Based Access Control', () => {
  test('admin user can access all features', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/dashboard');
    
    // Should see admin-only features
    await expect(page.locator('a[href="/dashboard/users"], [data-testid="users-nav"]')).toBeVisible();
    
    // Should be able to access user management
    await page.goto('/dashboard/users');
    await expect(page.locator('h1, [data-testid="page-title"]')).toContainText(/user/i);
  });

  test('manager user has limited access', async ({ page }) => {
    await signInAsManager(page);
    await page.goto('/dashboard');
    
    // Should see manager features
    await expect(page.locator('a[href="/dashboard/projects"], [data-testid="projects-nav"]')).toBeVisible();
    
    // Should NOT see admin-only features
    await expect(page.locator('a[href="/dashboard/users"], [data-testid="users-nav"]')).not.toBeVisible();
    
    // Should be blocked from accessing user management
    await page.goto('/dashboard/users');
    await expect(page.locator('[role="alert"], .alert-danger, .error-message')).toBeVisible();
  });

  test('regular user has minimal access', async ({ page }) => {
    await signInAsUser(page);
    await page.goto('/dashboard');
    
    // Should have very limited navigation options
    await expect(page.locator('nav a')).toHaveCount(3); // Dashboard, Profile, Logout only
    
    // Should NOT see admin or manager features
    await expect(page.locator('a[href="/dashboard/users"]')).not.toBeVisible();
    await expect(page.locator('a[href="/dashboard/projects"]')).not.toBeVisible();
  });
});

// Helper functions
async function signInAsAdmin(page: Page) {
  await page.goto('/auth/signin');
  await page.fill('input[type="email"]', 'admin@olgulve.test');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard', { timeout: 30000 });
}

async function signInAsManager(page: Page) {
  await page.goto('/auth/signin');
  await page.fill('input[type="email"]', 'manager@olgulve.test');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard', { timeout: 30000 });
}

async function signInAsUser(page: Page) {
  await page.goto('/auth/signin');
  await page.fill('input[type="email"]', 'user@olgulve.test');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard', { timeout: 30000 });
}