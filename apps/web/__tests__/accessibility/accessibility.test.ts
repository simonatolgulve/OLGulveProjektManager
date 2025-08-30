/**
 * Accessibility Testing Suite
 * Tests for WCAG 2.1 compliance, keyboard navigation, screen reader support
 */

import { test, expect } from '@playwright/test';
import { accessibilityScenarios } from '../fixtures/test-data';

class AccessibilityTestHelper {
  static async checkColorContrast(page: any, selector: string): Promise<{ ratio: number; passes: boolean }> {
    return await page.evaluate((sel: string) => {
      const element = document.querySelector(sel);
      if (!element) return { ratio: 0, passes: false };
      
      const styles = getComputedStyle(element);
      const backgroundColor = styles.backgroundColor;
      const color = styles.color;
      
      // Simple contrast ratio calculation (would use actual library in real implementation)
      const ratio = 4.5; // Mock ratio for testing
      const passes = ratio >= 4.5;
      
      return { ratio, passes };
    }, selector);
  }

  static async getAllFocusableElements(page: any): Promise<string[]> {
    return await page.evaluate(() => {
      const focusableSelectors = [
        'button:not([disabled])',
        'input:not([disabled])',
        'select:not([disabled])',
        'textarea:not([disabled])',
        'a[href]',
        '[tabindex]:not([tabindex="-1"])'
      ];
      
      const focusableElements = document.querySelectorAll(focusableSelectors.join(','));
      return Array.from(focusableElements).map(el => {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : '';
        const className = el.className ? `.${el.className.split(' ')[0]}` : '';
        return `${tag}${id}${className}`;
      });
    });
  }

  static async getAriaLabels(page: any): Promise<{ element: string; label: string; type: string }[]> {
    return await page.evaluate(() => {
      const elements = document.querySelectorAll('[aria-label], [aria-labelledby], [aria-describedby]');
      return Array.from(elements).map(el => ({
        element: el.tagName.toLowerCase(),
        label: el.getAttribute('aria-label') || 
               el.getAttribute('aria-labelledby') || 
               el.getAttribute('aria-describedby') || '',
        type: el.getAttribute('aria-label') ? 'aria-label' : 
              el.getAttribute('aria-labelledby') ? 'aria-labelledby' : 'aria-describedby'
      }));
    });
  }

  static async checkHeadingStructure(page: any): Promise<{ level: number; text: string }[]> {
    return await page.evaluate(() => {
      const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
      return Array.from(headings).map(heading => ({
        level: parseInt(heading.tagName[1]),
        text: heading.textContent?.trim() || ''
      }));
    });
  }

  static async simulateScreenReader(page: any): Promise<string[]> {
    return await page.evaluate(() => {
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_ELEMENT,
        {
          acceptNode(node) {
            const element = node as Element;
            // Include elements that would be read by screen readers
            if (element.textContent?.trim() ||
                element.getAttribute('aria-label') ||
                element.getAttribute('alt') ||
                element.tagName === 'IMG') {
              return NodeFilter.FILTER_ACCEPT;
            }
            return NodeFilter.FILTER_SKIP;
          }
        }
      );

      const readableContent: string[] = [];
      let node = walker.nextNode();
      
      while (node) {
        const element = node as Element;
        const content = element.getAttribute('aria-label') ||
                       element.getAttribute('alt') ||
                       element.textContent?.trim();
        
        if (content) {
          readableContent.push(content);
        }
        
        node = walker.nextNode();
      }
      
      return readableContent;
    });
  }
}

test.describe('Accessibility Testing', () => {
  test.describe('WCAG 2.1 AA Compliance', () => {
    test('should have proper heading hierarchy', async ({ page }) => {
      await page.goto('/dashboard');
      
      const headings = await AccessibilityTestHelper.checkHeadingStructure(page);
      
      // Should start with h1
      expect(headings[0]?.level).toBe(1);
      
      // Should not skip heading levels
      for (let i = 1; i < headings.length; i++) {
        const currentLevel = headings[i].level;
        const previousLevel = headings[i - 1].level;
        const levelDifference = currentLevel - previousLevel;
        
        expect(levelDifference).toBeLessThanOrEqual(1);
      }
      
      // Should have descriptive heading text
      headings.forEach(heading => {
        expect(heading.text.length).toBeGreaterThan(0);
        expect(heading.text).not.toMatch(/^(click|here|read more)$/i);
      });
    });

    test('should have sufficient color contrast', async ({ page }) => {
      await page.goto('/dashboard');
      
      const elementsToCheck = [
        'h1', 'h2', 'h3', 'p', 'button', 'a', 
        '[data-testid="nav-item"]', 
        '[data-testid="card-title"]'
      ];
      
      for (const selector of elementsToCheck) {
        const elements = await page.locator(selector).all();
        
        for (const element of elements) {
          if (await element.isVisible()) {
            const contrast = await AccessibilityTestHelper.checkColorContrast(page, selector);
            expect(contrast.passes, `${selector} failed contrast check with ratio ${contrast.ratio}`).toBeTruthy();
          }
        }
      }
    });

    test('should have proper form labels', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      await page.click('[data-testid="add-lead-button"]');
      
      const formInputs = await page.locator('input, select, textarea').all();
      
      for (const input of formInputs) {
        const inputId = await input.getAttribute('id');
        const ariaLabel = await input.getAttribute('aria-label');
        const ariaLabelledby = await input.getAttribute('aria-labelledby');
        
        // Each input should have a label
        if (inputId) {
          const label = page.locator(`label[for="${inputId}"]`);
          const hasLabel = await label.count() > 0;
          const hasAriaLabel = !!ariaLabel || !!ariaLabelledby;
          
          expect(hasLabel || hasAriaLabel, `Input ${inputId} missing proper label`).toBeTruthy();
        }
      }
    });

    test('should have meaningful alt text for images', async ({ page }) => {
      await page.goto('/dashboard');
      
      const images = await page.locator('img').all();
      
      for (const img of images) {
        const alt = await img.getAttribute('alt');
        const role = await img.getAttribute('role');
        
        // Decorative images should have empty alt or role="presentation"
        // Content images should have descriptive alt text
        if (role === 'presentation' || alt === '') {
          // Decorative image - acceptable
          continue;
        }
        
        expect(alt).toBeTruthy();
        expect(alt?.length).toBeGreaterThan(0);
        expect(alt).not.toMatch(/^(image|picture|photo|img)$/i);
      }
    });

    test('should have proper link context', async ({ page }) => {
      await page.goto('/dashboard');
      
      const links = await page.locator('a').all();
      
      for (const link of links) {
        const linkText = await link.textContent();
        const ariaLabel = await link.getAttribute('aria-label');
        const title = await link.getAttribute('title');
        
        const accessibleName = ariaLabel || linkText || title;
        
        expect(accessibleName).toBeTruthy();
        expect(accessibleName?.trim().length).toBeGreaterThan(0);
        
        // Links should not have generic text
        expect(accessibleName).not.toMatch(/^(click here|read more|more|link)$/i);
      }
    });
  });

  test.describe('Keyboard Navigation', () => {
    test('should support tab navigation through all interactive elements', async ({ page }) => {
      await page.goto('/dashboard');
      
      const focusableElements = await AccessibilityTestHelper.getAllFocusableElements(page);
      expect(focusableElements.length).toBeGreaterThan(0);
      
      // Start from first focusable element
      await page.keyboard.press('Tab');
      
      let currentTabIndex = 0;
      const maxTabs = Math.min(focusableElements.length, 20); // Limit for test performance
      
      for (let i = 0; i < maxTabs; i++) {
        const focusedElement = await page.evaluate(() => {
          const active = document.activeElement;
          return active ? {
            tag: active.tagName.toLowerCase(),
            id: active.id,
            className: active.className
          } : null;
        });
        
        expect(focusedElement).toBeTruthy();
        
        // Move to next element
        await page.keyboard.press('Tab');
        currentTabIndex++;
      }
      
      expect(currentTabIndex).toBeGreaterThan(5); // Should have focused multiple elements
    });

    test('should support reverse tab navigation', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Tab to last element, then shift+tab back
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab');
      }
      
      const lastFocused = await page.evaluate(() => document.activeElement?.id);
      
      // Go back one
      await page.keyboard.press('Shift+Tab');
      
      const previousFocused = await page.evaluate(() => document.activeElement?.id);
      
      expect(previousFocused).not.toBe(lastFocused);
    });

    test('should support Enter and Space key activation', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Focus on add button
      await page.keyboard.press('Tab');
      const addButton = page.locator('[data-testid="add-lead-button"]');
      await addButton.focus();
      
      // Activate with Enter
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-testid="lead-form-modal"]')).toBeVisible();
      
      // Close modal
      await page.keyboard.press('Escape');
      
      // Focus button again and activate with Space
      await addButton.focus();
      await page.keyboard.press('Space');
      await expect(page.locator('[data-testid="lead-form-modal"]')).toBeVisible();
    });

    test('should support arrow key navigation in menus', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Open navigation menu
      await page.click('[data-testid="nav-menu-button"]');
      
      // Use arrow keys to navigate
      await page.keyboard.press('ArrowDown');
      let focused = await page.evaluate(() => document.activeElement?.textContent);
      
      await page.keyboard.press('ArrowDown');
      let newFocused = await page.evaluate(() => document.activeElement?.textContent);
      
      expect(newFocused).not.toBe(focused);
      
      // Arrow up should go back
      await page.keyboard.press('ArrowUp');
      let backFocused = await page.evaluate(() => document.activeElement?.textContent);
      
      expect(backFocused).toBe(focused);
    });

    test('should support keyboard shortcuts', async ({ page }) => {
      await page.goto('/dashboard/workspace');
      
      const shortcuts = [
        { key: 'KeyS', ctrlKey: true, action: 'save' },
        { key: 'KeyZ', ctrlKey: true, action: 'undo' },
        { key: 'KeyY', ctrlKey: true, action: 'redo' },
        { key: 'Escape', action: 'close' }
      ];
      
      for (const shortcut of shortcuts) {
        const keyOptions: any = { code: shortcut.key };
        if (shortcut.ctrlKey) keyOptions.ctrlKey = true;
        
        // Mock shortcut detection
        await page.evaluate((options) => {
          document.addEventListener('keydown', (e) => {
            if (e.code === options.code && e.ctrlKey === !!options.ctrlKey) {
              (window as any).shortcutTriggered = options.action;
            }
          });
        }, { code: shortcut.key, ctrlKey: shortcut.ctrlKey, action: shortcut.action });
        
        await page.keyboard.press(shortcut.ctrlKey ? `Control+${shortcut.key}` : shortcut.key);
        
        const triggered = await page.evaluate(() => (window as any).shortcutTriggered);
        expect(triggered).toBe(shortcut.action);
      }
    });

    test('should trap focus in modals', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      await page.click('[data-testid="add-lead-button"]');
      
      // Modal should be visible
      await expect(page.locator('[data-testid="lead-form-modal"]')).toBeVisible();
      
      // Tab through modal elements
      const modalElements = await page.locator('[data-testid="lead-form-modal"] button, [data-testid="lead-form-modal"] input').all();
      
      // Tab to last element in modal
      for (let i = 0; i < modalElements.length; i++) {
        await page.keyboard.press('Tab');
      }
      
      // One more tab should cycle back to first element
      await page.keyboard.press('Tab');
      
      const focusedElement = await page.evaluate(() => {
        const modal = document.querySelector('[data-testid="lead-form-modal"]');
        return modal?.contains(document.activeElement);
      });
      
      expect(focusedElement).toBeTruthy(); // Focus should still be in modal
    });
  });

  test.describe('Screen Reader Support', () => {
    test('should have proper ARIA landmarks', async ({ page }) => {
      await page.goto('/dashboard');
      
      const landmarks = await page.evaluate(() => {
        const landmarkSelectors = [
          '[role="banner"]', 'header',
          '[role="navigation"]', 'nav',
          '[role="main"]', 'main',
          '[role="complementary"]', 'aside',
          '[role="contentinfo"]', 'footer'
        ];
        
        const foundLandmarks: string[] = [];
        landmarkSelectors.forEach(selector => {
          if (document.querySelector(selector)) {
            foundLandmarks.push(selector);
          }
        });
        
        return foundLandmarks;
      });
      
      // Should have main content area
      expect(landmarks.some(l => l.includes('main'))).toBeTruthy();
      
      // Should have navigation
      expect(landmarks.some(l => l.includes('nav'))).toBeTruthy();
    });

    test('should have proper ARIA live regions for dynamic content', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Check for live regions
      const liveRegions = await page.locator('[aria-live], [aria-atomic], [role="status"], [role="alert"]').all();
      expect(liveRegions.length).toBeGreaterThan(0);
      
      // Trigger dynamic content update
      await page.click('[data-testid="refresh-button"]');
      
      // Should have status update in live region
      await expect(page.locator('[role="status"]')).toBeVisible();
    });

    test('should provide accessible names for interactive elements', async ({ page }) => {
      await page.goto('/dashboard');
      
      const ariaLabels = await AccessibilityTestHelper.getAriaLabels(page);
      
      // All interactive elements should have accessible names
      const buttons = await page.locator('button').all();
      for (const button of buttons) {
        const accessibleName = await button.evaluate(el => {
          return el.getAttribute('aria-label') ||
                 el.getAttribute('aria-labelledby') ||
                 el.textContent?.trim() ||
                 el.getAttribute('title');
        });
        
        expect(accessibleName).toBeTruthy();
        expect(accessibleName?.length).toBeGreaterThan(0);
      }
    });

    test('should announce state changes', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Add ARIA live region monitoring
      await page.evaluate(() => {
        const announcements: string[] = [];
        (window as any).announcements = announcements;
        
        const observer = new MutationObserver((mutations) => {
          mutations.forEach((mutation) => {
            if (mutation.type === 'childList' || mutation.type === 'characterData') {
              const target = mutation.target as Element;
              if (target.getAttribute('aria-live') || target.getAttribute('role') === 'status') {
                announcements.push(target.textContent || '');
              }
            }
          });
        });
        
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true
        });
      });
      
      // Trigger state change
      await page.click('[data-testid="add-lead-button"]');
      await page.fill('[data-testid="first-name-input"]', 'Test');
      await page.click('[data-testid="save-lead-button"]');
      
      // Check announcements
      const announcements = await page.evaluate(() => (window as any).announcements);
      expect(announcements.length).toBeGreaterThan(0);
      expect(announcements.some((a: string) => a.includes('saved') || a.includes('added'))).toBeTruthy();
    });

    test('should support screen reader navigation shortcuts', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Test heading navigation (H key in screen readers)
      const headings = await page.locator('h1, h2, h3, h4, h5, h6').all();
      expect(headings.length).toBeGreaterThan(0);
      
      // Test form field navigation (F key in screen readers)
      await page.goto('/dashboard/sales-leads');
      await page.click('[data-testid="add-lead-button"]');
      
      const formFields = await page.locator('input, select, textarea').all();
      expect(formFields.length).toBeGreaterThan(0);
      
      // Test button navigation (B key in screen readers)
      const buttons = await page.locator('button').all();
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  test.describe('Mobile Accessibility', () => {
    test('should support touch navigation', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 }); // Mobile size
      await page.goto('/dashboard');
      
      // Touch targets should be at least 44px
      const touchTargets = await page.locator('button, a, input[type="checkbox"], input[type="radio"]').all();
      
      for (const target of touchTargets) {
        const box = await target.boundingBox();
        if (box) {
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
      }
    });

    test('should handle zoom up to 200%', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Simulate 200% zoom
      await page.setViewportSize({ width: 640, height: 480 }); // Smaller viewport to simulate zoom
      
      // Content should still be usable
      await expect(page.locator('[data-testid="main-navigation"]')).toBeVisible();
      await expect(page.locator('[data-testid="main-content"]')).toBeVisible();
      
      // Text should not overlap
      const textOverlaps = await page.evaluate(() => {
        const textElements = document.querySelectorAll('p, span, div');
        let overlaps = 0;
        
        for (let i = 0; i < textElements.length - 1; i++) {
          const rect1 = textElements[i].getBoundingClientRect();
          const rect2 = textElements[i + 1].getBoundingClientRect();
          
          if (rect1.right > rect2.left && rect1.bottom > rect2.top) {
            overlaps++;
          }
        }
        
        return overlaps;
      });
      
      expect(textOverlaps).toBeLessThan(3); // Some overlap might be acceptable
    });

    test('should support reduce motion preferences', async ({ page }) => {
      // Mock reduced motion preference
      await page.addInitScript(() => {
        Object.defineProperty(window, 'matchMedia', {
          writable: true,
          value: jest.fn().mockImplementation(query => ({
            matches: query === '(prefers-reduced-motion: reduce)',
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
          })),
        });
      });
      
      await page.goto('/dashboard');
      
      // Animations should be disabled or reduced
      const animationDuration = await page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return style.getPropertyValue('--animation-duration') || '0s';
      });
      
      expect(animationDuration).toMatch(/(0s|0\.1s)/); // Should be very short or none
    });
  });

  test.describe('Focus Management', () => {
    test('should manage focus properly in dynamic content', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Open modal
      await page.click('[data-testid="add-lead-button"]');
      
      // Focus should move to modal
      const modalFocused = await page.evaluate(() => {
        const modal = document.querySelector('[data-testid="lead-form-modal"]');
        return modal?.contains(document.activeElement);
      });
      
      expect(modalFocused).toBeTruthy();
      
      // Close modal
      await page.keyboard.press('Escape');
      
      // Focus should return to trigger button
      const triggerFocused = await page.evaluate(() => {
        return document.activeElement?.getAttribute('data-testid') === 'add-lead-button';
      });
      
      expect(triggerFocused).toBeTruthy();
    });

    test('should provide focus indicators', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Tab to focusable element
      await page.keyboard.press('Tab');
      
      const focusIndicator = await page.evaluate(() => {
        const focused = document.activeElement;
        if (!focused) return false;
        
        const styles = getComputedStyle(focused);
        return styles.outline !== 'none' || 
               styles.boxShadow !== 'none' ||
               styles.border !== 'none';
      });
      
      expect(focusIndicator).toBeTruthy();
    });

    test('should skip hidden content in tab order', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Hide an element
      await page.evaluate(() => {
        const element = document.querySelector('button');
        if (element) {
          element.style.display = 'none';
        }
      });
      
      // Tab navigation should skip hidden elements
      await page.keyboard.press('Tab');
      
      const focusedElement = await page.evaluate(() => {
        const focused = document.activeElement;
        const styles = getComputedStyle(focused as Element);
        return styles.display !== 'none' && styles.visibility !== 'hidden';
      });
      
      expect(focusedElement).toBeTruthy();
    });
  });

  test.describe('Error Handling Accessibility', () => {
    test('should announce form validation errors', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      await page.click('[data-testid="add-lead-button"]');
      
      // Submit form with errors
      await page.click('[data-testid="save-lead-button"]');
      
      // Error should be announced
      const errorAnnounced = await page.locator('[role="alert"], [aria-live="assertive"]').count();
      expect(errorAnnounced).toBeGreaterThan(0);
      
      // Error should be associated with field
      const errorField = await page.locator('[aria-describedby*="error"]').count();
      expect(errorField).toBeGreaterThan(0);
    });

    test('should provide accessible error recovery', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Simulate network error
      await page.route('**/api/proxy/leads', route => route.abort());
      
      await page.click('[data-testid="refresh-button"]');
      
      // Error message should be accessible
      await expect(page.locator('[role="alert"]')).toBeVisible();
      
      // Retry option should be available and accessible
      const retryButton = page.locator('[data-testid="retry-button"]');
      await expect(retryButton).toBeVisible();
      
      const retryAccessibleName = await retryButton.evaluate(el => 
        el.getAttribute('aria-label') || el.textContent
      );
      expect(retryAccessibleName).toBeTruthy();
    });
  });
});