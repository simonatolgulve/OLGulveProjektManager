import { test, expect } from '@playwright/test';

test.describe('Debug Workflow - Find What Actually Works', () => {
  test('Debug each page to see what renders', async ({ page }) => {
    console.log('\n🔍 DEBUG TEST - Finding what actually works\n');
    
    // ============================================
    // STEP 1: LOGIN
    // ============================================
    console.log('📍 Step 1: Login');
    await page.goto('http://localhost:3000/auth/signin');
    
    // Take screenshot of login page
    await page.screenshot({ path: 'debug-1-login-page.png' });
    console.log('  📸 Screenshot: debug-1-login-page.png');
    
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Wait for navigation
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    console.log('✅ Logged in successfully');
    
    // ============================================
    // STEP 2: DASHBOARD
    // ============================================
    console.log('\n📍 Step 2: Dashboard');
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'debug-2-dashboard.png' });
    console.log('  📸 Screenshot: debug-2-dashboard.png');
    
    // Check what's visible on dashboard
    const dashboardTitle = await page.$('h1, h2, h3');
    if (dashboardTitle) {
      const text = await dashboardTitle.textContent();
      console.log('  Dashboard title:', text);
    }
    
    // Count visible elements
    const buttons = await page.$$('button');
    const links = await page.$$('a');
    const tables = await page.$$('table');
    console.log(`  Elements found: ${buttons.length} buttons, ${links.length} links, ${tables.length} tables`);
    
    // ============================================
    // STEP 3: SALES LEADS PAGE
    // ============================================
    console.log('\n📍 Step 3: Sales Leads');
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'debug-3-sales-leads.png' });
    console.log('  📸 Screenshot: debug-3-sales-leads.png');
    
    // Check for any content
    const pageContent = await page.content();
    console.log('  Page content length:', pageContent.length);
    
    // Check for specific elements
    const hasTable = await page.$('table') !== null;
    const hasSpinner = await page.$('.spinner-border') !== null;
    const hasError = await page.$('.alert-danger') !== null;
    const hasLeadRows = await page.$$('tbody tr');
    
    console.log('  Has table:', hasTable);
    console.log('  Has spinner:', hasSpinner);
    console.log('  Has error:', hasError);
    console.log('  Lead rows found:', hasLeadRows.length);
    
    // Try to get any text content
    const bodyText = await page.$eval('body', el => el.innerText);
    if (bodyText) {
      console.log('  Body text preview:', bodyText.substring(0, 200));
    }
    
    // ============================================
    // STEP 4: FLOOR CODES PAGE
    // ============================================
    console.log('\n📍 Step 4: Floor Codes');
    await page.goto('http://localhost:3000/dashboard/floor-codes');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'debug-4-floor-codes.png' });
    console.log('  📸 Screenshot: debug-4-floor-codes.png');
    
    // Check what renders
    const floorCodesContent = await page.content();
    console.log('  Page content length:', floorCodesContent.length);
    
    // Look for specific floor code elements
    const hasFloorCodeTable = await page.$('table') !== null;
    const floorCodeRows = await page.$$('tbody tr');
    const hasAIButton = await page.$('button:has-text("AI Import")') !== null;
    const hasNewButton = await page.$('button:has-text("Ny Gulvkode")') !== null;
    
    console.log('  Has table:', hasFloorCodeTable);
    console.log('  Floor code rows:', floorCodeRows.length);
    console.log('  Has AI Import button:', hasAIButton);
    console.log('  Has New Floor Code button:', hasNewButton);
    
    // ============================================
    // STEP 5: CHECK CONSOLE ERRORS
    // ============================================
    console.log('\n📍 Step 5: Console Errors');
    
    // Listen for console messages
    page.on('console', msg => {
      if (msg.type() === 'error') {
        console.log('  ❌ Console error:', msg.text());
      }
    });
    
    // Navigate to trigger any errors
    await page.goto('http://localhost:3000/dashboard');
    await page.waitForTimeout(2000);
    
    // ============================================
    // STEP 6: CHECK API CALLS
    // ============================================
    console.log('\n📍 Step 6: API Calls');
    
    // Monitor network requests
    const apiCalls: string[] = [];
    page.on('response', response => {
      if (response.url().includes('/api/')) {
        apiCalls.push(`${response.status()} ${response.url()}`);
      }
    });
    
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForTimeout(2000);
    
    console.log('  API calls made:');
    apiCalls.forEach(call => console.log('    -', call));
    
    // ============================================
    // FINAL ANALYSIS
    // ============================================
    console.log('\n' + '='.repeat(50));
    console.log('📊 DEBUG SUMMARY');
    console.log('='.repeat(50));
    console.log('Check the debug-*.png screenshots to see what\'s actually rendering');
  });
});