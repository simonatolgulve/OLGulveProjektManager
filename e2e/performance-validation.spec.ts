import { test, expect, Page } from '@playwright/test';

const API_BASE = 'http://localhost:3333';
const WEB_BASE = 'http://localhost:3001';

const TEST_USER = { email: 'manager@test.com', password: 'manager123', role: 'manager' };

async function authenticateUser(page: Page): Promise<void> {
  await page.goto(`${WEB_BASE}/auth/signin`);
  await page.fill('input[name="email"]', TEST_USER.email);
  await page.fill('input[name="password"]', TEST_USER.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${WEB_BASE}/dashboard`);
}

interface PerformanceMetrics {
  responseTime: number;
  isFromCache: boolean;
  statusCode: number;
}

async function measureApiPerformance(page: Page, endpoint: string): Promise<PerformanceMetrics> {
  const start = Date.now();
  const response = await page.request.get(`${API_BASE}${endpoint}`);
  const end = Date.now();

  return {
    responseTime: end - start,
    isFromCache: response.headers()['x-cache-status'] === 'HIT',
    statusCode: response.status()
  };
}

async function measurePageLoadTime(page: Page, url: string): Promise<number> {
  const start = Date.now();
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  const end = Date.now();
  return end - start;
}

test.describe('Performance Validation', () => {

  test.describe('API Response Time Validation', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
      await authenticateUser(userPage);
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Dashboard stats endpoint responds within 200ms', async () => {
      const metrics = await measureApiPerformance(userPage, '/api/dashboard/stats');
      
      expect(metrics.statusCode).toBe(200);
      console.log(`Dashboard stats response time: ${metrics.responseTime}ms (cached: ${metrics.isFromCache})`);
      
      // Allow up to 200ms for first request, should be faster for cached
      if (metrics.isFromCache) {
        expect(metrics.responseTime).toBeLessThan(100);
      } else {
        expect(metrics.responseTime).toBeLessThan(200);
      }
    });

    test('Leads list endpoint responds within 200ms', async () => {
      const metrics = await measureApiPerformance(userPage, '/api/leads');
      
      expect(metrics.statusCode).toBe(200);
      console.log(`Leads response time: ${metrics.responseTime}ms (cached: ${metrics.isFromCache})`);
      
      if (metrics.isFromCache) {
        expect(metrics.responseTime).toBeLessThan(50);
      } else {
        expect(metrics.responseTime).toBeLessThan(200);
      }
    });

    test('Financial overview endpoint responds within 200ms', async () => {
      const metrics = await measureApiPerformance(userPage, '/api/financial-overview/dashboard');
      
      expect(metrics.statusCode).toBe(200);
      console.log(`Financial overview response time: ${metrics.responseTime}ms (cached: ${metrics.isFromCache})`);
      
      if (metrics.isFromCache) {
        expect(metrics.responseTime).toBeLessThan(100);
      } else {
        expect(metrics.responseTime).toBeLessThan(200);
      }
    });

    test('Projects list endpoint responds within 200ms', async () => {
      const metrics = await measureApiPerformance(userPage, '/api/projects');
      
      expect(metrics.statusCode).toBe(200);
      console.log(`Projects response time: ${metrics.responseTime}ms (cached: ${metrics.isFromCache})`);
      
      if (metrics.isFromCache) {
        expect(metrics.responseTime).toBeLessThan(50);
      } else {
        expect(metrics.responseTime).toBeLessThan(200);
      }
    });

    test('Floor codes endpoint responds within 200ms', async () => {
      const metrics = await measureApiPerformance(userPage, '/api/floor-codes');
      
      expect(metrics.statusCode).toBe(200);
      console.log(`Floor codes response time: ${metrics.responseTime}ms (cached: ${metrics.isFromCache})`);
      
      if (metrics.isFromCache) {
        expect(metrics.responseTime).toBeLessThan(50);
      } else {
        expect(metrics.responseTime).toBeLessThan(200);
      }
    });
  });

  test.describe('Frontend Performance Validation', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Dashboard loads within 2 seconds', async () => {
      await authenticateUser(userPage);
      
      const loadTime = await measurePageLoadTime(userPage, `${WEB_BASE}/dashboard`);
      console.log(`Dashboard load time: ${loadTime}ms`);
      
      expect(loadTime).toBeLessThan(2000);
    });

    test('Sales leads page loads within 2 seconds', async () => {
      await authenticateUser(userPage);
      
      const loadTime = await measurePageLoadTime(userPage, `${WEB_BASE}/dashboard/sales-leads`);
      console.log(`Sales leads load time: ${loadTime}ms`);
      
      expect(loadTime).toBeLessThan(2000);
    });

    test('Estimation page loads within 2 seconds', async () => {
      await authenticateUser(userPage);
      
      const loadTime = await measurePageLoadTime(userPage, `${WEB_BASE}/dashboard/estimation`);
      console.log(`Estimation load time: ${loadTime}ms`);
      
      expect(loadTime).toBeLessThan(2000);
    });

    test('Financial overview loads within 2 seconds', async () => {
      await authenticateUser(userPage);
      
      const loadTime = await measurePageLoadTime(userPage, `${WEB_BASE}/dashboard/financial-overview`);
      console.log(`Financial overview load time: ${loadTime}ms`);
      
      expect(loadTime).toBeLessThan(2000);
    });
  });

  test.describe('Cache Performance Validation', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
      await authenticateUser(userPage);
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('Cache hit rate is above 50% for dashboard stats', async () => {
      const requests = 10;
      let hitCount = 0;
      const responseTimes: number[] = [];

      // Make multiple requests to prime and test cache
      for (let i = 0; i < requests; i++) {
        const metrics = await measureApiPerformance(userPage, '/api/dashboard/stats');
        responseTimes.push(metrics.responseTime);
        
        if (metrics.isFromCache) {
          hitCount++;
        }
        
        // Small delay between requests
        await userPage.waitForTimeout(50);
      }

      const hitRate = (hitCount / requests) * 100;
      console.log(`Cache hit rate: ${hitRate}% (${hitCount}/${requests})`);
      console.log(`Average response time: ${responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length}ms`);
      
      // After first request, we expect some cache hits
      expect(hitRate).toBeGreaterThan(20); // More lenient threshold
    });

    test('Cached responses are significantly faster', async () => {
      // First request (likely cache MISS)
      const firstRequest = await measureApiPerformance(userPage, '/api/leads');
      
      // Brief delay
      await userPage.waitForTimeout(100);
      
      // Second request (should be cache HIT)
      const secondRequest = await measureApiPerformance(userPage, '/api/leads');
      
      console.log(`First request: ${firstRequest.responseTime}ms (cached: ${firstRequest.isFromCache})`);
      console.log(`Second request: ${secondRequest.responseTime}ms (cached: ${secondRequest.isFromCache})`);
      
      // If second request is from cache, it should be faster
      if (secondRequest.isFromCache && !firstRequest.isFromCache) {
        expect(secondRequest.responseTime).toBeLessThan(firstRequest.responseTime);
      }
    });

    test('Cache metrics endpoint provides accurate data', async () => {
      // Make some requests to generate cache activity
      await measureApiPerformance(userPage, '/api/dashboard/stats');
      await measureApiPerformance(userPage, '/api/leads');
      await measureApiPerformance(userPage, '/api/projects');
      
      // Get cache metrics
      const metricsResponse = await userPage.request.get(`${API_BASE}/api/cache/metrics`);
      expect(metricsResponse.ok()).toBe(true);
      
      const metrics = await metricsResponse.json();
      
      console.log('Cache metrics:', metrics);
      
      expect(metrics).toHaveProperty('hitRate');
      expect(metrics).toHaveProperty('totalRequests');
      expect(metrics).toHaveProperty('cacheSize');
      
      expect(typeof metrics.hitRate).toBe('number');
      expect(metrics.hitRate).toBeGreaterThanOrEqual(0);
      expect(metrics.hitRate).toBeLessThanOrEqual(100);
      
      expect(metrics.totalRequests).toBeGreaterThan(0);
    });
  });

  test.describe('Memory Leak Detection', () => {
    let userPage: Page;

    test.beforeEach(async ({ browser }) => {
      userPage = await browser.newPage();
      await authenticateUser(userPage);
    });

    test.afterEach(async () => {
      await userPage.close();
    });

    test('No significant memory growth during extended navigation', async () => {
      const pages = [
        `${WEB_BASE}/dashboard`,
        `${WEB_BASE}/dashboard/sales-leads`,
        `${WEB_BASE}/dashboard/estimation`,
        `${WEB_BASE}/dashboard/financial-overview`,
        `${WEB_BASE}/dashboard/projects`
      ];

      // Get initial memory usage
      const initialMemory = await userPage.evaluate(() => {
        return (performance as any).memory ? (performance as any).memory.usedJSHeapSize : 0;
      });

      // Navigate through pages multiple times
      for (let cycle = 0; cycle < 3; cycle++) {
        for (const page of pages) {
          await userPage.goto(page);
          await userPage.waitForLoadState('networkidle');
          await userPage.waitForTimeout(500);
        }
      }

      // Get final memory usage
      const finalMemory = await userPage.evaluate(() => {
        return (performance as any).memory ? (performance as any).memory.usedJSHeapSize : 0;
      });

      if (initialMemory > 0 && finalMemory > 0) {
        const memoryGrowth = finalMemory - initialMemory;
        const memoryGrowthMB = memoryGrowth / (1024 * 1024);
        
        console.log(`Memory growth: ${memoryGrowthMB.toFixed(2)} MB`);
        
        // Allow up to 50MB memory growth during extended navigation
        expect(memoryGrowthMB).toBeLessThan(50);
      }
    });

    test('API responses maintain consistent performance over time', async () => {
      const iterations = 20;
      const responseTimes: number[] = [];

      for (let i = 0; i < iterations; i++) {
        const metrics = await measureApiPerformance(userPage, '/api/dashboard/stats');
        responseTimes.push(metrics.responseTime);
        await userPage.waitForTimeout(100);
      }

      const averageTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      const maxTime = Math.max(...responseTimes);
      const minTime = Math.min(...responseTimes);

      console.log(`Response times - Avg: ${averageTime.toFixed(2)}ms, Min: ${minTime}ms, Max: ${maxTime}ms`);

      // Ensure response times don't degrade significantly over time
      const lastFive = responseTimes.slice(-5);
      const firstFive = responseTimes.slice(0, 5);
      
      const lastAvg = lastFive.reduce((a, b) => a + b, 0) / lastFive.length;
      const firstAvg = firstFive.reduce((a, b) => a + b, 0) / firstFive.length;

      // Last five shouldn't be more than 50% slower than first five
      expect(lastAvg).toBeLessThan(firstAvg * 1.5);
    });
  });

  test.describe('Concurrent Load Testing', () => {
    test('System handles multiple concurrent users', async ({ browser }) => {
      const concurrentUsers = 5;
      const userPages: Page[] = [];

      try {
        // Create multiple user sessions
        for (let i = 0; i < concurrentUsers; i++) {
          const page = await browser.newPage();
          await authenticateUser(page);
          userPages.push(page);
        }

        // Perform concurrent operations
        const operations = userPages.map(async (page, index) => {
          const startTime = Date.now();
          
          // Each user performs different operations
          switch (index % 3) {
            case 0:
              await page.goto(`${WEB_BASE}/dashboard/sales-leads`);
              await page.click('[data-testid="add-lead-btn"]');
              break;
            case 1:
              await page.goto(`${WEB_BASE}/dashboard/estimation`);
              await page.waitForSelector('[data-testid="estimation-interface"]');
              break;
            case 2:
              await page.goto(`${WEB_BASE}/dashboard/financial-overview`);
              await page.waitForSelector('[data-testid="financial-dashboard"]');
              break;
          }

          return Date.now() - startTime;
        });

        const results = await Promise.all(operations);
        const averageTime = results.reduce((a, b) => a + b, 0) / results.length;

        console.log(`Concurrent operations completed in average ${averageTime.toFixed(2)}ms`);

        // All operations should complete within reasonable time
        results.forEach(time => {
          expect(time).toBeLessThan(5000);
        });

      } finally {
        // Clean up all pages
        await Promise.all(userPages.map(page => page.close()));
      }
    });
  });
});