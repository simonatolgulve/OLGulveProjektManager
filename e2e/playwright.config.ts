import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  // Test directory
  testDir: '.',
  
  // Global timeout for each test
  timeout: 60 * 1000, // 60 seconds
  
  // Expect timeout
  expect: {
    timeout: 10 * 1000, // 10 seconds
  },

  // Run tests in files in parallel
  fullyParallel: false, // Sequential for system validation
  
  // Fail the build on CI if you accidentally left test.only in the source code
  forbidOnly: !!process.env.CI,
  
  // Retry on CI only
  retries: process.env.CI ? 2 : 1,
  
  // Limit workers in CI
  workers: process.env.CI ? 1 : 2,
  
  // Reporter configuration
  reporter: [
    ['html', { outputFolder: '../validation-reports/playwright-report' }],
    ['json', { outputFile: '../validation-reports/test-results.json' }],
    ['line']
  ],
  
  // Global setup and teardown
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  
  use: {
    // Base URL for web tests
    baseURL: 'http://localhost:3001',
    
    // Collect trace when retrying the failed test
    trace: 'on-first-retry',
    
    // Capture screenshot on failure
    screenshot: 'only-on-failure',
    
    // Record video on failure
    video: 'retain-on-failure',
    
    // Global timeout for actions
    actionTimeout: 15 * 1000,
    
    // Navigation timeout
    navigationTimeout: 30 * 1000,
    
    // Ignore HTTPS errors in development
    ignoreHTTPSErrors: true,
    
    // Browser viewport
    viewport: { width: 1280, height: 720 },
    
    // User agent
    userAgent: 'E2E-Validation-Tests/1.0',
  },

  projects: [
    {
      name: 'chromium-system-validation',
      testMatch: 'system-validation.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    
    {
      name: 'chromium-performance-validation',
      testMatch: 'performance-validation.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    
    {
      name: 'chromium-security-validation',
      testMatch: 'security-validation.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    
    // Mobile testing for responsive validation
    {
      name: 'mobile-system-validation',
      testMatch: 'system-validation.spec.ts',
      use: { ...devices['iPhone 13'] },
    },
    
    // Cross-browser testing
    {
      name: 'firefox-critical-tests',
      testMatch: 'system-validation.spec.ts',
      use: { ...devices['Desktop Firefox'] },
    },
  ],

  // Web server configuration
  webServer: [
    {
      command: 'cd ../apps/web && npm run dev',
      port: 3001,
      timeout: 120 * 1000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'cd ../apps/api && npm run dev',
      port: 3333,
      timeout: 120 * 1000,
      reuseExistingServer: !process.env.CI,
    }
  ],
});