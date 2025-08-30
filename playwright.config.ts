import { defineConfig, devices } from '@playwright/test';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI 
    ? [['github'], ['junit', { outputFile: 'test-results/e2e-results.xml' }], ['html']]
    : [['html'], ['list']],

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15 * 1000,
    navigationTimeout: 30 * 1000,
  },

  projects: [
    {
      name: 'chromium-smoke',
      testMatch: ['**/smoke.spec.ts'],
      use: { 
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--disable-web-security',
            '--disable-features=VizDisplayCompositor',
            '--no-sandbox',
          ],
        },
      },
      // Disable global setup for smoke tests
      metadata: {
        skipGlobalSetup: true
      }
    },
    {
      name: 'chromium',
      use: { 
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--disable-web-security',
            '--disable-features=VizDisplayCompositor',
            '--no-sandbox',
          ],
        },
      },
      dependencies: ['setup'],
    },
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
      teardown: 'cleanup',
    },
    {
      name: 'cleanup',
      testMatch: /.*\.cleanup\.ts/,
    },
  ],

  // globalSetup: './apps/web/e2e/global-setup.ts',
  // globalTeardown: './apps/web/e2e/global-teardown.ts',

  // Disable webServer for now - assume services are running externally
  // webServer: process.env.CI ? undefined : {
  //   command: 'npm run dev',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: true,
  //   timeout: 60 * 1000,
  //   stdout: 'ignore',
  //   stderr: 'pipe',
  // },

  outputDir: 'test-results/',
  timeout: 60 * 1000,
  expect: {
    timeout: 10 * 1000,
  },

  testMatch: [
    '**/e2e/**/*.spec.ts',
    '**/*.e2e.ts',
  ],

  testIgnore: [
    '**/__tests__/**',
    '**/node_modules/**',
    '**/src/**/*.test.ts',
    '**/src/**/*.spec.ts',
    '**/*.unit.test.ts',
    '**/*.integration.test.ts',
    '**/apps/api/**',
  ],

  metadata: {
    'test-runner': 'playwright',
    'project': 'OLGulve Manager',
    'version': process.env.npm_package_version || '1.0.0',
  },
});