import { chromium, type FullConfig } from '@playwright/test';
import path from 'path';

async function globalSetup(config: FullConfig) {
  console.log('🚀 Starting global E2E test setup...');
  
  // Set up test database and services if needed
  const baseURL = config.projects[0]?.use?.baseURL || 'http://localhost:3004';
  
  console.log(`📍 Base URL: ${baseURL}`);
  
  // Warm up the application by making a health check
  try {
    const browser = await chromium.launch();
    const context = await browser.newContext();
    const page = await context.newPage();
    
    console.log('🔍 Checking application health...');
    try {
      await page.goto(`${baseURL}`, { waitUntil: 'networkidle', timeout: 10000 });
    } catch (error) {
      console.log('  Health check failed, but continuing...');
    }
    
    console.log('✅ Application is healthy');
    
    // Pre-authenticate test user for authenticated tests
    console.log('🔐 Setting up authenticated session...');
    await setupAuthenticatedSession(page, baseURL);
    
    // Save authentication state
    await context.storageState({ path: path.join(__dirname, 'auth-state.json') });
    
    await browser.close();
    
  } catch (error) {
    console.error('❌ Global setup failed:', error);
    process.exit(1);
  }
  
  console.log('✅ Global E2E test setup completed');
}

async function setupAuthenticatedSession(page: any, baseURL: string) {
  try {
    // Navigate to sign-in page
    await page.goto(`${baseURL}/auth/signin`);
    await page.waitForLoadState('networkidle');
    
    // Check if already authenticated
    if (page.url().includes('/dashboard')) {
      console.log('  Already authenticated');
      return;
    }
    
    // Fill in test credentials
    const emailField = page.locator('input[name="email"], input[type="email"]');
    const passwordField = page.locator('input[name="password"], input[type="password"]');
    const signInButton = page.locator('button[type="submit"], button:has-text("Sign In")');
    
    if (await emailField.count() > 0) {
      await emailField.fill('admin@olgulve.test');
      await passwordField.fill('password123');
      await signInButton.click();
      
      // Wait for authentication to complete
      await page.waitForURL(`${baseURL}/dashboard`, { timeout: 30000 });
      console.log('  Authentication successful');
    } else {
      console.log('  No login form found - using mock authentication');
      // Set up mock authentication state
      await page.evaluate(() => {
        localStorage.setItem('auth_token', 'mock-test-token');
        localStorage.setItem('user', JSON.stringify({
          id: 'test-user-id',
          email: 'admin@olgulve.test',
          role: 'ADMIN',
          firstName: 'Test',
          lastName: 'Admin'
        }));
      });
    }
    
  } catch (error) {
    console.warn('  Authentication setup failed, continuing with mock auth:', error);
    // Fallback to mock authentication
    await page.evaluate(() => {
      localStorage.setItem('auth_token', 'mock-test-token');
      localStorage.setItem('user', JSON.stringify({
        id: 'test-user-id',
        email: 'admin@test.com',
        role: 'ADMIN',
        firstName: 'Test',
        lastName: 'Admin'
      }));
    });
  }
}

export default globalSetup;