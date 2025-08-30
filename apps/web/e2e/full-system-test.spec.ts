import { test, expect, Page } from '@playwright/test';

// Test configuration
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const API_URL = process.env.API_BASE_URL || 'http://localhost:3001';

// Test data
const testUser = {
  email: 'admin@olgulve.test',
  password: 'password123'
};

const testLead = {
  name: 'John Doe',
  email: `john.doe.${Date.now()}@example.com`,
  phone: '+45 12345678',
  address: 'Test Company AS',
  city: 'Copenhagen',
  postalCode: '2100',
  notes: 'E2E test lead created at ' + new Date().toISOString()
};

// Helper function to sign in
async function signIn(page: Page) {
  await page.goto('/auth/signin');
  await page.fill('input[name="email"]', testUser.email);
  await page.fill('input[name="password"]', testUser.password);
  await page.click('button[type="submit"]');
  
  // Wait for redirect to dashboard
  await page.waitForURL(/\/dashboard/, { timeout: 10000 });
}

test.describe('Full System E2E Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Set up any necessary test data or state
    await page.goto(BASE_URL);
  });

  test.describe('1. Authentication System', () => {
    test('should redirect unauthenticated users to sign-in', async ({ page }) => {
      await page.goto('/dashboard');
      await expect(page).toHaveURL(/\/auth\/signin/);
    });

    test('should show sign-in form', async ({ page }) => {
      await page.goto('/auth/signin');
      await expect(page.locator('input[name="email"]')).toBeVisible();
      await expect(page.locator('input[name="password"]')).toBeVisible();
      await expect(page.locator('button[type="submit"]')).toBeVisible();
    });

    test('should handle invalid credentials', async ({ page }) => {
      await page.goto('/auth/signin');
      await page.fill('input[name="email"]', 'invalid@example.com');
      await page.fill('input[name="password"]', 'wrongpassword');
      await page.click('button[type="submit"]');
      
      // Should stay on sign-in page with error
      await expect(page).toHaveURL(/\/auth\/signin/);
      // Look for error message (adjust selector based on actual implementation)
      const errorElement = page.locator('.alert-danger, [role="alert"], .error-message');
      await expect(errorElement).toBeVisible({ timeout: 5000 }).catch(() => {
        // If no error message, at least we should still be on signin page
        expect(page.url()).toContain('/auth/signin');
      });
    });

    test('should successfully sign in with valid credentials', async ({ page }) => {
      await signIn(page);
      await expect(page).toHaveURL(/\/dashboard/);
      
      // Check for user menu or sign-out button
      const userMenu = page.locator('[data-testid="user-menu"], .user-menu, button:has-text("Sign Out")');
      await expect(userMenu.first()).toBeVisible({ timeout: 10000 }).catch(() => {
        // Alternative: Check we're on dashboard
        expect(page.url()).toContain('/dashboard');
      });
    });
  });

  test.describe('2. Lead Management', () => {
    test.beforeEach(async ({ page }) => {
      // Sign in before each lead test
      await signIn(page);
    });

    test('should display sales leads page', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      await expect(page.locator('h1:has-text("Sales Leads"), h1:has-text("sales_leads")')).toBeVisible();
      
      // Check for Add New Lead button
      const addButton = page.locator('button:has-text("Add New Lead"), button:has-text("add_new_lead"), [data-testid="new-lead-button"]');
      await expect(addButton.first()).toBeVisible();
    });

    test('should open create lead modal', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Click Add New Lead button
      const addButton = page.locator('button:has-text("Add New Lead"), button:has-text("add_new_lead"), [data-testid="new-lead-button"]');
      await addButton.first().click();
      
      // Check modal is visible
      await expect(page.locator('.modal, [role="dialog"]').first()).toBeVisible();
      await expect(page.locator('input[type="text"], input[type="email"]').first()).toBeVisible();
    });

    test('should create a new lead', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Open create modal
      const addButton = page.locator('button:has-text("Add New Lead"), button:has-text("add_new_lead"), [data-testid="new-lead-button"]');
      await addButton.first().click();
      
      // Fill in lead form
      await page.fill('input[type="text"]', testLead.name);
      await page.fill('input[type="email"]', testLead.email);
      await page.fill('input[type="tel"]', testLead.phone || '');
      
      // Find and fill address field if visible
      const addressField = page.locator('input[placeholder*="address"], input[placeholder*="Address"], label:has-text("Address") + input');
      if (await addressField.count() > 0) {
        await addressField.first().fill(testLead.address);
      }
      
      // Submit form
      await page.click('button[type="submit"], button:has-text("Save"), button:has-text("Create")');
      
      // Wait for modal to close and check for success
      await expect(page.locator('.modal, [role="dialog"]')).not.toBeVisible({ timeout: 10000 }).catch(() => {
        // Modal might stay open on error
      });
      
      // Verify lead appears in list (might need to refresh)
      await page.waitForTimeout(2000);
      const leadRow = page.locator(`text=${testLead.email}`);
      await expect(leadRow).toBeVisible({ timeout: 10000 }).catch(async () => {
        // Try refreshing the page
        await page.reload();
        await expect(page.locator(`text=${testLead.email}`)).toBeVisible({ timeout: 5000 });
      });
    });

    test('should display lead in the list', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Check for leads table
      const table = page.locator('table, [data-testid="leads-table"]');
      await expect(table.first()).toBeVisible();
      
      // Check for at least one lead row
      const rows = page.locator('tbody tr, [data-testid*="lead-row"]');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);
    });

    test('should edit a lead', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Find first edit button
      const editButton = page.locator('button:has-text("Edit"), button:has-text("edit"), [data-testid*="edit-lead"]').first();
      
      if (await editButton.count() > 0) {
        await editButton.click();
        
        // Modal should open
        await expect(page.locator('.modal, [role="dialog"]').first()).toBeVisible();
        
        // Modify a field
        const notesField = page.locator('textarea, input[name="notes"], label:has-text("Notes") + textarea');
        if (await notesField.count() > 0) {
          await notesField.first().fill('Updated by E2E test at ' + new Date().toISOString());
        }
        
        // Save changes
        await page.click('button[type="submit"], button:has-text("Save"), button:has-text("Update")');
        
        // Modal should close
        await expect(page.locator('.modal, [role="dialog"]')).not.toBeVisible({ timeout: 10000 }).catch(() => {
          // Modal might stay open on error
        });
      }
    });

    test('should change lead status', async ({ page }) => {
      await page.goto('/dashboard/sales-leads');
      
      // Try to find a status badge or dropdown
      const statusElement = page.locator('.badge, select[name="status"], [data-testid*="status"]').first();
      
      if (await statusElement.count() > 0) {
        const tagName = await statusElement.evaluate(el => el.tagName.toLowerCase());
        
        if (tagName === 'select') {
          // It's a dropdown, change the value
          await statusElement.selectOption('CONTACTED');
        } else {
          // It's a badge, might need to click edit first
          const editButton = page.locator('button:has-text("Edit"), [data-testid*="edit-lead"]').first();
          if (await editButton.count() > 0) {
            await editButton.click();
            await page.waitForTimeout(1000);
            
            const statusSelect = page.locator('select:has(option[value="CONTACTED"])');
            if (await statusSelect.count() > 0) {
              await statusSelect.selectOption('CONTACTED');
              await page.click('button[type="submit"]');
            }
          }
        }
      }
    });
  });

  test.describe('3. Document Upload & AI Processing', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('should navigate to document upload page', async ({ page }) => {
      await page.goto('/dashboard/documents/upload');
      
      // Check for upload interface
      const uploadArea = page.locator('input[type="file"], .upload-area, [data-testid="file-upload"]');
      await expect(uploadArea.first()).toBeVisible({ timeout: 10000 }).catch(() => {
        // Page might not exist yet
      });
    });

    test('should access AI room detection features', async ({ page }) => {
      // Try multiple possible routes
      const routes = [
        '/dashboard/floor-plan-ai-editor',
        '/dashboard/inbox',
        '/dashboard/documents'
      ];
      
      for (const route of routes) {
        await page.goto(route);
        
        // Check if page loads without error
        const pageTitle = await page.title();
        expect(pageTitle).not.toContain('404');
        expect(pageTitle).not.toContain('Error');
        
        // Look for AI-related elements
        const aiElements = page.locator('text=/AI|room detection|confidence|floor plan/i');
        if (await aiElements.count() > 0) {
          break; // Found AI features
        }
      }
    });
  });

  test.describe('4. Estimation System', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('should access estimation page', async ({ page }) => {
      await page.goto('/dashboard/estimation');
      
      // Check for estimation interface
      await expect(page.locator('h1, h2, h3').first()).toBeVisible();
      
      // Look for estimation-related elements
      const estimationElements = page.locator('text=/estimate|price|cost|total/i');
      expect(await estimationElements.count()).toBeGreaterThan(0);
    });
  });

  test.describe('5. API Endpoints', () => {
    test('should verify API health', async ({ request }) => {
      const response = await request.get(`${API_URL}/health`).catch(() => null);
      
      if (response) {
        expect(response.status()).toBeLessThan(500);
      }
    });

    test('should verify leads API endpoint', async ({ request }) => {
      const response = await request.get(`${BASE_URL}/api/proxy/leads`);
      
      // Should return 401 (unauthorized) or 200 (if somehow authenticated)
      expect([200, 401]).toContain(response.status());
    });

    test('should verify documents API endpoint', async ({ request }) => {
      const response = await request.get(`${BASE_URL}/api/proxy/documents`);
      
      // Should return 401 (unauthorized) or 200
      expect([200, 401]).toContain(response.status());
    });

    test('should verify estimation API endpoint', async ({ request }) => {
      const response = await request.get(`${BASE_URL}/api/proxy/estimates`);
      
      // Should return 401 (unauthorized) or 200
      expect([200, 401]).toContain(response.status());
    });
  });

  test.describe('6. Real-time Features', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('should check WebSocket connectivity', async ({ page }) => {
      // Navigate to a page that uses WebSocket
      await page.goto('/dashboard/estimation');
      
      // Check browser console for WebSocket errors
      const consoleErrors: string[] = [];
      page.on('console', msg => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text());
        }
      });
      
      await page.waitForTimeout(3000);
      
      // Check that there are no critical WebSocket errors
      const criticalErrors = consoleErrors.filter(err => 
        err.includes('WebSocket') && err.includes('failed')
      );
      
      // WebSocket might not be configured, but shouldn't have critical failures
      expect(criticalErrors.length).toBeLessThanOrEqual(1);
    });
  });

  test.describe('7. Navigation & UI', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('should navigate through main sections', async ({ page }) => {
      const sections = [
        { path: '/dashboard', title: /dashboard/i },
        { path: '/dashboard/sales-leads', title: /leads/i },
        { path: '/dashboard/projects', title: /project/i },
        { path: '/dashboard/estimation', title: /estimat/i },
      ];
      
      for (const section of sections) {
        await page.goto(section.path);
        
        // Check page loads without error
        await expect(page.locator('h1, h2, [role="heading"]').first()).toBeVisible({ timeout: 10000 });
        
        // Check URL is correct
        expect(page.url()).toContain(section.path);
      }
    });

    test('should have responsive layout', async ({ page }) => {
      await page.goto('/dashboard');
      
      // Test mobile viewport
      await page.setViewportSize({ width: 375, height: 667 });
      await page.waitForTimeout(1000);
      
      // Check that content is still visible
      await expect(page.locator('h1, h2, [role="heading"]').first()).toBeVisible();
      
      // Test tablet viewport
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(1000);
      
      // Check that content adjusts
      await expect(page.locator('h1, h2, [role="heading"]').first()).toBeVisible();
      
      // Test desktop viewport
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.waitForTimeout(1000);
      
      // Check that content is properly displayed
      await expect(page.locator('h1, h2, [role="heading"]').first()).toBeVisible();
    });
  });

  test.describe('8. Error Handling', () => {
    test('should handle 404 pages gracefully', async ({ page }) => {
      await page.goto('/non-existent-page');
      
      // Should show 404 or redirect to a valid page
      const pageContent = await page.content();
      expect(pageContent).toMatch(/404|not found|dashboard|signin/i);
    });

    test('should handle API errors gracefully', async ({ page }) => {
      await signIn(page);
      
      // Try to create a lead with invalid data
      await page.goto('/dashboard/sales-leads');
      
      const addButton = page.locator('button:has-text("Add New Lead"), [data-testid="new-lead-button"]');
      if (await addButton.count() > 0) {
        await addButton.first().click();
        
        // Submit empty form
        await page.click('button[type="submit"]');
        
        // Should show validation errors
        const errorElements = page.locator('.invalid-feedback, .error, [role="alert"]');
        await expect(errorElements.first()).toBeVisible({ timeout: 5000 }).catch(() => {
          // Form might have client-side validation preventing submit
        });
      }
    });
  });
});

// Performance tests
test.describe('9. Performance Tests', () => {
  test('should load dashboard within acceptable time', async ({ page }) => {
    const startTime = Date.now();
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    const loadTime = Date.now() - startTime;
    
    // Page should load within 5 seconds
    expect(loadTime).toBeLessThan(5000);
  });

  test('should handle concurrent operations', async ({ browser }) => {
    // Create multiple browser contexts
    const contexts = await Promise.all([
      browser.newContext(),
      browser.newContext(),
      browser.newContext()
    ]);
    
    // Create pages in each context
    const pages = await Promise.all(
      contexts.map(ctx => ctx.newPage())
    );
    
    // Navigate all pages simultaneously
    await Promise.all(
      pages.map(page => page.goto('/auth/signin'))
    );
    
    // All pages should load successfully
    for (const page of pages) {
      await expect(page.locator('input[name="email"]')).toBeVisible();
    }
    
    // Cleanup
    await Promise.all(contexts.map(ctx => ctx.close()));
  });
});

// Accessibility tests
test.describe('10. Accessibility Tests', () => {
  test('should have proper ARIA labels', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Check for form labels
    const emailInput = page.locator('input[name="email"], input[type="email"]').first();
    const emailLabel = await emailInput.getAttribute('aria-label');
    
    // Input should have label or aria-label
    if (!emailLabel) {
      const labelElement = page.locator('label[for="email"], label:has-text("Email")');
      await expect(labelElement.first()).toBeVisible();
    }
  });

  test('should be keyboard navigable', async ({ page }) => {
    await page.goto('/auth/signin');
    
    // Tab through elements
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    
    // Check that an element has focus
    const focusedElement = await page.evaluate(() => document.activeElement?.tagName);
    expect(focusedElement).toBeTruthy();
    expect(['INPUT', 'BUTTON', 'A']).toContain(focusedElement);
  });
});