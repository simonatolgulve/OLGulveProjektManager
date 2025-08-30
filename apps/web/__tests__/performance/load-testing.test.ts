/**
 * Performance and Load Testing Suite
 * Tests application performance under various load conditions
 */

import { test, expect } from '@playwright/test';
import { performanceScenarios } from '../fixtures/test-data';

// Performance metrics tracking
interface PerformanceMetrics {
  loadTime: number;
  firstContentfulPaint: number;
  largestContentfulPaint: number;
  firstInputDelay: number;
  cumulativeLayoutShift: number;
  memoryUsage: number;
  bundleSize: number;
}

class PerformanceTestHelper {
  static async measurePageLoad(page: any): Promise<PerformanceMetrics> {
    return await page.evaluate(() => {
      return new Promise<PerformanceMetrics>((resolve) => {
        new PerformanceObserver((list) => {
          const perfData = list.getEntries();
          const paintEntries = performance.getEntriesByType('paint');
          const layoutShiftEntries = performance.getEntriesByType('layout-shift');
          
          const fcp = paintEntries.find(entry => entry.name === 'first-contentful-paint')?.startTime || 0;
          
          // Calculate CLS
          let cls = 0;
          layoutShiftEntries.forEach((entry: any) => {
            if (!entry.hadRecentInput) {
              cls += entry.value;
            }
          });

          const metrics: PerformanceMetrics = {
            loadTime: performance.timing.loadEventEnd - performance.timing.navigationStart,
            firstContentfulPaint: fcp,
            largestContentfulPaint: 0, // Will be populated by LCP observer
            firstInputDelay: 0, // Will be populated by FID observer
            cumulativeLayoutShift: cls,
            memoryUsage: (performance as any).memory?.usedJSHeapSize || 0,
            bundleSize: 0 // Will be calculated separately
          };

          resolve(metrics);
        }).observe({ entryTypes: ['navigation', 'paint', 'layout-shift'] });
      });
    });
  }

  static async measureLCP(page: any): Promise<number> {
    return await page.evaluate(() => {
      return new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const lastEntry = entries[entries.length - 1];
          resolve(lastEntry.startTime);
        }).observe({ entryTypes: ['largest-contentful-paint'] });
      });
    });
  }

  static async measureFID(page: any): Promise<number> {
    return await page.evaluate(() => {
      return new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          if (entries.length > 0) {
            resolve(entries[0].processingStart - entries[0].startTime);
          }
        }).observe({ entryTypes: ['first-input'] });

        // Simulate user interaction
        setTimeout(() => {
          document.body.click();
        }, 100);
      });
    });
  }

  static async getBundleSize(page: any): Promise<number> {
    return await page.evaluate(() => {
      const resourceEntries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      let totalSize = 0;
      
      resourceEntries.forEach((entry) => {
        if (entry.name.includes('.js') || entry.name.includes('.css')) {
          totalSize += entry.transferSize || 0;
        }
      });
      
      return totalSize;
    });
  }

  static validateWebVitals(metrics: PerformanceMetrics): { passed: boolean; failures: string[] } {
    const failures: string[] = [];
    
    // Core Web Vitals thresholds
    if (metrics.largestContentfulPaint > 2500) {
      failures.push(`LCP too slow: ${metrics.largestContentfulPaint}ms (should be < 2500ms)`);
    }
    
    if (metrics.firstInputDelay > 100) {
      failures.push(`FID too slow: ${metrics.firstInputDelay}ms (should be < 100ms)`);
    }
    
    if (metrics.cumulativeLayoutShift > 0.1) {
      failures.push(`CLS too high: ${metrics.cumulativeLayoutShift} (should be < 0.1)`);
    }

    // Additional performance thresholds
    if (metrics.firstContentfulPaint > 1800) {
      failures.push(`FCP too slow: ${metrics.firstContentfulPaint}ms (should be < 1800ms)`);
    }

    if (metrics.loadTime > 3000) {
      failures.push(`Load time too slow: ${metrics.loadTime}ms (should be < 3000ms)`);
    }

    if (metrics.bundleSize > 500000) { // 500KB
      failures.push(`Bundle too large: ${metrics.bundleSize} bytes (should be < 500KB)`);
    }

    return {
      passed: failures.length === 0,
      failures
    };
  }
}

test.describe('Performance Testing', () => {
  test.describe('Core Web Vitals', () => {
    test('should meet LCP requirements on dashboard', async ({ page }) => {
      await page.goto('/dashboard');
      
      const lcp = await PerformanceTestHelper.measureLCP(page);
      expect(lcp).toBeLessThan(2500); // LCP should be < 2.5s
    });

    test('should meet FID requirements on interactive pages', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      const fid = await PerformanceTestHelper.measureFID(page);
      expect(fid).toBeLessThan(100); // FID should be < 100ms
    });

    test('should have minimal layout shift', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Wait for page to stabilize
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(2000);
      
      const metrics = await PerformanceTestHelper.measurePageLoad(page);
      expect(metrics.cumulativeLayoutShift).toBeLessThan(0.1); // CLS should be < 0.1
    });
  });

  test.describe('Page Load Performance', () => {
    test('should load main pages within performance budget', async ({ page }) => {
      const pages = [
        '/dashboard',
        '/dashboard/sales-leads',
        '/dashboard/projects',
        '/dashboard/workspace'
      ];

      for (const pagePath of pages) {
        await page.goto(pagePath);
        
        const metrics = await PerformanceTestHelper.measurePageLoad(page);
        const validation = PerformanceTestHelper.validateWebVitals(metrics);
        
        expect(validation.passed, `${pagePath} failed performance validation: ${validation.failures.join(', ')}`).toBeTruthy();
      }
    });

    test('should load quickly on slow 3G connection', async ({ page, context }) => {
      // Simulate slow 3G
      await context.route('**/*', async route => {
        await new Promise(resolve => setTimeout(resolve, 200)); // Add 200ms delay
        await route.continue();
      });

      await page.goto('/dashboard');
      
      const metrics = await PerformanceTestHelper.measurePageLoad(page);
      expect(metrics.loadTime).toBeLessThan(5000); // Allow more time for slow connection
      expect(metrics.firstContentfulPaint).toBeLessThan(3000);
    });

    test('should handle large datasets efficiently', async ({ page }) => {
      // Mock large dataset
      await page.route('**/api/proxy/leads', async route => {
        const largeDataset = Array.from({ length: 1000 }, (_, i) => ({
          id: `lead_${i}`,
          firstName: `First${i}`,
          lastName: `Last${i}`,
          email: `user${i}@example.com`,
          company: `Company ${i}`,
          status: 'NEW',
          createdAt: new Date().toISOString()
        }));

        await route.fulfill({
          json: { data: largeDataset, total: 1000, page: 1, limit: 50 }
        });
      });

      const startTime = Date.now();
      await page.goto('/dashboard/sales-leads');
      await page.waitForSelector('[data-testid="leads-table"]');
      const loadTime = Date.now() - startTime;

      expect(loadTime).toBeLessThan(2000); // Should load large dataset quickly
    });
  });

  test.describe('Memory Usage', () => {
    test('should not have memory leaks during navigation', async ({ page }) => {
      const memoryUsage: number[] = [];
      
      // Measure memory usage across multiple page navigations
      for (let i = 0; i < 5; i++) {
        await page.goto('/dashboard');
        await page.goto('/dashboard/sales-leads');
        await page.goto('/dashboard/projects');
        await page.goto('/dashboard/workspace');
        
        const memory = await page.evaluate(() => (performance as any).memory?.usedJSHeapSize || 0);
        memoryUsage.push(memory);
      }

      // Memory usage should not continuously increase
      const firstReading = memoryUsage[0];
      const lastReading = memoryUsage[memoryUsage.length - 1];
      const memoryGrowth = (lastReading - firstReading) / firstReading;
      
      expect(memoryGrowth).toBeLessThan(0.5); // Memory growth should be < 50%
    });

    test('should handle floor plan editor memory efficiently', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      const initialMemory = await page.evaluate(() => (performance as any).memory?.usedJSHeapSize || 0);
      
      // Simulate heavy floor plan operations
      await page.evaluate(() => {
        // Create and destroy many canvas elements
        for (let i = 0; i < 100; i++) {
          const canvas = document.createElement('canvas');
          canvas.width = 800;
          canvas.height = 600;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillRect(0, 0, 800, 600);
          }
          document.body.appendChild(canvas);
          document.body.removeChild(canvas);
        }
      });

      const finalMemory = await page.evaluate(() => (performance as any).memory?.usedJSHeapSize || 0);
      const memoryIncrease = finalMemory - initialMemory;
      
      expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024); // Should not increase by more than 50MB
    });
  });

  test.describe('Bundle Size Optimization', () => {
    test('should have optimal bundle sizes', async ({ page }) => {
      await page.goto('/dashboard');
      
      const bundleSize = await PerformanceTestHelper.getBundleSize(page);
      
      expect(bundleSize).toBeLessThan(500 * 1024); // Total bundle should be < 500KB
    });

    test('should implement code splitting effectively', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Check that workspace-specific code is not loaded on dashboard
      const resourceEntries = await page.evaluate(() => {
        return performance.getEntriesByType('resource').map((entry: any) => entry.name);
      });

      const workspaceChunks = resourceEntries.filter((name: string) => 
        name.includes('workspace') || name.includes('floor-plan')
      );
      
      expect(workspaceChunks.length).toBe(0); // Workspace code should not be loaded
    });

    test('should lazy load components on demand', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Initially, floor plan editor should not be loaded
      let hasFloorPlanCode = await page.evaluate(() => {
        return window.performance.getEntriesByType('resource')
          .some((entry: any) => entry.name.includes('floor-plan'));
      });
      expect(hasFloorPlanCode).toBeFalsy();

      // Navigate to workspace
      await page.goto('/dashboard/workspace');
      await page.waitForLoadState('networkidle');

      // Now floor plan code should be loaded
      hasFloorPlanCode = await page.evaluate(() => {
        return window.performance.getEntriesByType('resource')
          .some((entry: any) => entry.name.includes('floor-plan'));
      });
      expect(hasFloorPlanCode).toBeTruthy();
    });
  });

  test.describe('API Performance', () => {
    test('should handle concurrent API requests efficiently', async ({ page }) => {
      const apiCalls = [
        page.request.get('/api/proxy/leads'),
        page.request.get('/api/proxy/projects'),
        page.request.get('/api/proxy/documents'),
        page.request.get('/api/proxy/quotes'),
      ];

      const startTime = Date.now();
      const responses = await Promise.all(apiCalls);
      const totalTime = Date.now() - startTime;

      // All requests should complete within reasonable time
      expect(totalTime).toBeLessThan(2000);
      
      // All requests should be successful
      responses.forEach(response => {
        expect(response.status()).toBeLessThan(400);
      });
    });

    test('should implement proper caching', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // First visit should make API call
      let requestCount = 0;
      page.on('request', (request) => {
        if (request.url().includes('/api/proxy/leads')) {
          requestCount++;
        }
      });

      await page.reload();
      
      // With proper caching, should not make additional request
      expect(requestCount).toBeLessThanOrEqual(1);
    });

    test('should handle API timeouts gracefully', async ({ page }) => {
      // Mock slow API response
      await page.route('**/api/proxy/leads', async route => {
        await new Promise(resolve => setTimeout(resolve, 5000)); // 5s delay
        await route.fulfill({ json: { data: [], total: 0 } });
      });

      const startTime = Date.now();
      await page.goto('/dashboard/sales-leads');
      
      // Should show loading state and not hang
      await expect(page.locator('[data-testid="loading-indicator"]')).toBeVisible();
      
      // Should either complete or show timeout error within reasonable time
      await page.waitForSelector('[data-testid="error-message"],[data-testid="leads-table"]', { timeout: 10000 });
      
      const loadTime = Date.now() - startTime;
      expect(loadTime).toBeLessThan(10000);
    });
  });

  test.describe('Image and Asset Optimization', () => {
    test('should optimize image loading', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      // Check that images use appropriate formats and compression
      const images = await page.evaluate(() => {
        return Array.from(document.images).map(img => ({
          src: img.src,
          loading: img.loading,
          width: img.naturalWidth,
          height: img.naturalHeight
        }));
      });

      images.forEach(img => {
        // Images should use lazy loading for non-critical images
        if (!img.src.includes('logo') && !img.src.includes('hero')) {
          expect(img.loading).toBe('lazy');
        }
        
        // Large images should be properly sized
        if (img.width > 1000 || img.height > 1000) {
          expect(img.src).toMatch(/\.(webp|avif|jpg|jpeg|png)$/); // Should use optimized formats
        }
      });
    });

    test('should implement responsive images', async ({ page }) => {
      // Test different viewport sizes
      const viewports = [
        { width: 375, height: 667 },   // Mobile
        { width: 768, height: 1024 },  // Tablet
        { width: 1920, height: 1080 }  // Desktop
      ];

      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        await page.goto('/dashboard');
        
        const images = await page.evaluate(() => {
          return Array.from(document.images).map(img => ({
            src: img.src,
            displayWidth: img.clientWidth,
            naturalWidth: img.naturalWidth
          }));
        });

        // Images should not be significantly larger than display size
        images.forEach(img => {
          if (img.displayWidth > 0 && img.naturalWidth > 0) {
            const ratio = img.naturalWidth / img.displayWidth;
            expect(ratio).toBeLessThan(3); // Natural width should not be more than 3x display width
          }
        });
      }
    });
  });

  test.describe('Accessibility Performance', () => {
    test('should render accessibility tree efficiently', async ({ page }) => {
      await page.goto('/dashboard');
      
      const startTime = Date.now();
      const snapshot = await page.accessibility.snapshot();
      const accessibilityTime = Date.now() - startTime;
      
      expect(accessibilityTime).toBeLessThan(100); // Accessibility tree should render quickly
      expect(snapshot).toBeTruthy();
    });

    test('should handle keyboard navigation efficiently', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      const startTime = Date.now();
      
      // Tab through multiple elements
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
      }
      
      const navigationTime = Date.now() - startTime;
      expect(navigationTime).toBeLessThan(1000); // Keyboard navigation should be responsive
    });
  });
});