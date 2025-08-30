import { test, expect } from '@playwright/test';

test.describe('Full Estimation System', () => {
  test.beforeEach(async ({ page }) => {
    // Login
    await page.goto('/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
  });

  test('complete estimation workflow', async ({ page }) => {
    // 1. Navigate to sales leads
    await page.goto('/dashboard/sales-leads');
    await page.waitForSelector('[data-testid="leads-table"]');
    
    // Verify test lead is present
    await expect(page.locator('text=Anders Nielsen')).toBeVisible();
    
    // 2. Open lead detail
    await page.click('[data-testid="view-lead-test-lead-1"]');
    await page.waitForURL('**/sales-leads/test-lead-1');
    
    // Verify lead detail page
    await expect(page.locator('h1:has-text("Anders Nielsen")')).toBeVisible();
    await expect(page.locator('text=anders.nielsen@example.dk')).toBeVisible();
    
    // 3. Navigate to estimation
    await page.locator('a:has-text("Start Prisberegning")').first().click();
    await page.waitForURL('**/estimation?leadId=test-lead-1');
    
    // 4. Verify estimation page loads with content
    await expect(page.locator('h1:has-text("Prisberegning")')).toBeVisible();
    
    // Wait for loading to complete
    await page.waitForFunction(() => !document.body.textContent?.includes('Indlæser'), { timeout: 10000 });
    
    // Check if lead info is present (could be in different formats)
    const hasLeadInfo = await page.locator('text=/Anders Nielsen/').count() > 0 ||
                       await page.locator('text=/Lead:/').count() > 0 ||
                       await page.locator('text=/test-lead-1/').count() > 0;
    expect(hasLeadInfo).toBeTruthy();
    
    // 5. Check for floor codes section
    const hasFloorCodesSection = await page.locator('text=/Gulvkoder|Floor/i').count() > 0 || 
                                 await page.locator('table').count() > 0;
    expect(hasFloorCodesSection).toBeTruthy();
    
    // 6. Check for floor codes data
    await page.waitForTimeout(2000); // Wait for data to load
    
    // Check if floor codes are displayed
    const floorCodeElements = await page.locator('[class*="floor"], [class*="gulv"], .card, table').count();
    console.log(`Found ${floorCodeElements} floor code related elements`);
    
    // 7. Test create floor code button
    const createButton = page.locator('button:has-text("Ny Gulvkode"), button:has-text("Opret Gulvkode")').first();
    const hasCreateButton = await createButton.count() > 0;
    expect(hasCreateButton).toBeTruthy();
    
    // 8. Verify statistics cards
    const statsCards = await page.locator('.card, [class*="stat"], [class*="total"]').count();
    expect(statsCards).toBeGreaterThan(0);
    
    // 9. Check filter controls
    const hasFilters = await page.locator('select, input[type="search"], input[placeholder*="Søg"]').count() > 0;
    expect(hasFilters).toBeTruthy();
    
    // 10. Take screenshot for documentation
    await page.screenshot({ path: 'test-results/estimation-workflow.png', fullPage: true });
  });

  test('floor codes are displayed', async ({ page }) => {
    // Navigate directly to estimation page
    await page.goto('/dashboard/estimation?leadId=test-lead-1');
    
    // Wait for page to load
    await page.waitForSelector('h1:has-text("Prisberegning")');
    await page.waitForTimeout(3000); // Wait for data
    
    // Check page content
    const pageContent = await page.evaluate(() => {
      return {
        hasFloorCodesTitle: document.body.textContent?.includes('Gulvkoder') || false,
        hasTable: document.querySelector('table') !== null,
        hasCards: document.querySelectorAll('.card').length,
        hasButtons: document.querySelectorAll('button').length,
        bodyLength: document.body.textContent?.length || 0
      };
    });
    
    console.log('Page content analysis:', pageContent);
    
    // Verify floor codes section exists
    expect(pageContent.hasFloorCodesTitle).toBeTruthy();
    expect(pageContent.hasButtons).toBeGreaterThan(0);
    
    // Check for floor code data or empty state
    const hasFloorCodeData = pageContent.hasTable || pageContent.hasCards > 2;
    const hasEmptyState = await page.locator('text=Ingen gulvkoder fundet').count() > 0;
    
    // Either we have data or empty state
    expect(hasFloorCodeData || hasEmptyState).toBeTruthy();
  });

  test('can interact with floor code creation', async ({ page }) => {
    await page.goto('/dashboard/estimation?leadId=test-lead-1');
    await page.waitForSelector('h1:has-text("Prisberegning")');
    
    // Find and click create button
    const createButton = page.locator('button').filter({ hasText: /Ny Gulvkode|Opret Gulvkode/i }).first();
    
    if (await createButton.count() > 0) {
      await createButton.click();
      await page.waitForTimeout(1000);
      
      // Check if modal or form appears
      const hasModal = await page.locator('.modal, [role="dialog"], form').count() > 0;
      const hasInputs = await page.locator('input:not([type="hidden"]), select, textarea').count() > 0;
      
      // Verify form elements appear
      expect(hasModal || hasInputs).toBeTruthy();
    }
  });

  test('estimation page has required components', async ({ page }) => {
    await page.goto('/dashboard/estimation?leadId=test-lead-1');
    await page.waitForSelector('h1:has-text("Prisberegning")');
    
    // Wait for loading to complete
    await page.waitForFunction(() => !document.body.textContent?.includes('Indlæser'), { timeout: 10000 });
    
    // Check all required components
    const components = {
      title: await page.locator('h1:has-text("Prisberegning")').count(),
      leadInfo: await page.locator('text=/Anders Nielsen|test-lead-1/').count(),
      statsCards: await page.locator('[class*="card"], [class*="stat"]').count(),
      actionButtons: await page.locator('button').count(),
      filters: await page.locator('select, input[type="search"]').count()
    };
    
    console.log('Components found:', components);
    
    // Verify minimum components
    expect(components.title).toBe(1);
    expect(components.actionButtons).toBeGreaterThan(2);
    // Check that we have floor codes or table
    const hasTable = await page.locator('table').count() > 0;
    expect(hasTable).toBeTruthy();
  });
});

test.describe('Estimation System Status', () => {
  test('verify system components', async ({ page }) => {
    // Login
    await page.goto('/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard');
    
    // Test each component
    const results = {
      authentication: false,
      navigation: false,
      leadData: false,
      estimationPage: false,
      floorCodes: false
    };
    
    // Check authentication
    results.authentication = page.url().includes('/dashboard');
    
    // Check navigation
    await page.goto('/dashboard/sales-leads');
    results.navigation = await page.waitForSelector('[data-testid="leads-table"]', { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    
    // Check lead data
    results.leadData = await page.locator('text=Anders Nielsen').count() > 0;
    
    // Check estimation page
    await page.goto('/dashboard/estimation?leadId=test-lead-1');
    results.estimationPage = await page.waitForSelector('h1:has-text("Prisberegning")', { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    
    // Check floor codes
    await page.waitForTimeout(2000);
    results.floorCodes = await page.locator('text=/Gulvkoder|Floor.*Code/i').count() > 0;
    
    // Report results
    console.log('=== SYSTEM STATUS ===');
    console.log('Authentication:', results.authentication ? '✓' : '✗');
    console.log('Navigation:', results.navigation ? '✓' : '✗');
    console.log('Lead Data:', results.leadData ? '✓' : '✗');
    console.log('Estimation Page:', results.estimationPage ? '✓' : '✗');
    console.log('Floor Codes:', results.floorCodes ? '✓' : '✗');
    
    // All should pass
    Object.values(results).forEach(result => {
      expect(result).toBeTruthy();
    });
  });
});