const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: false, slowMo: 50 });
  const page = await browser.newPage();
  
  // Set viewport
  await page.setViewport({ width: 1280, height: 800 });
  
  // Enable console logging
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log('Browser error:', msg.text());
    }
  });
  
  try {
    console.log('=== COMPLETE ESTIMATION SYSTEM TEST ===\n');
    
    // 1. Login
    console.log('1. Logging in...');
    await page.goto('http://localhost:3004/auth/signin', { waitUntil: 'networkidle2' });
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Wait for navigation to dashboard
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    console.log('✓ Logged in successfully\n');
    
    // 2. Go to sales leads
    console.log('2. Navigating to sales leads...');
    await page.goto('http://localhost:3004/dashboard/sales-leads', { waitUntil: 'networkidle2' });
    
    // Wait for table to load
    await page.waitForSelector('[data-testid="leads-table"]', { timeout: 10000 });
    console.log('✓ Sales leads loaded\n');
    
    // 3. Click on test lead
    console.log('3. Opening lead detail...');
    const viewButton = await page.$('[data-testid="view-lead-test-lead-1"]');
    if (viewButton) {
      await viewButton.click();
      await page.waitForNavigation({ waitUntil: 'networkidle2' });
    } else {
      // Navigate directly
      await page.goto('http://localhost:3004/dashboard/sales-leads/test-lead-1', { waitUntil: 'networkidle2' });
    }
    console.log('✓ Lead detail page loaded\n');
    
    // 4. Click estimation button
    console.log('4. Starting estimation...');
    await page.waitForSelector('a.btn', { timeout: 5000 });
    
    // Find and click the estimation button
    const estimationClicked = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a.btn'));
      const estimationBtn = links.find(link => 
        link.textContent.includes('Start Prisberegning')
      );
      if (estimationBtn) {
        estimationBtn.click();
        return true;
      }
      return false;
    });
    
    if (!estimationClicked) {
      console.log('❌ Could not find estimation button');
      await page.screenshot({ path: 'no-estimation-button.png' });
    } else {
      // Wait for navigation
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 });
      console.log('✓ Navigated to estimation page\n');
    }
    
    // 5. Analyze estimation page
    console.log('5. Analyzing estimation page...');
    const currentUrl = page.url();
    console.log(`Current URL: ${currentUrl}\n`);
    
    // Take screenshot
    await page.screenshot({ path: 'estimation-page-test.png', fullPage: true });
    console.log('Screenshot saved as estimation-page-test.png\n');
    
    // Check page content
    const pageAnalysis = await page.evaluate(() => {
      return {
        title: document.querySelector('h1')?.textContent || 'No title',
        hasTable: document.querySelector('table') !== null,
        hasGrid: document.querySelector('.ag-grid, .estimation-grid, [class*="grid"]') !== null,
        alerts: Array.from(document.querySelectorAll('.alert')).map(a => ({
          type: a.className,
          text: a.textContent.substring(0, 200)
        })),
        forms: {
          inputs: document.querySelectorAll('input:not([type="hidden"])').length,
          selects: document.querySelectorAll('select').length,
          buttons: document.querySelectorAll('button').length
        },
        bodySnippet: document.body.textContent.substring(0, 500).replace(/\s+/g, ' ')
      };
    });
    
    console.log('PAGE CONTENT:');
    console.log(JSON.stringify(pageAnalysis, null, 2));
    
    // Check for specific errors
    const hasFloorCodeError = await page.evaluate(() => {
      const bodyText = document.body.textContent;
      return bodyText.includes('Failed to fetch floor codes') || 
             bodyText.includes('Failed to load floor codes') ||
             bodyText.includes('Error loading floor codes');
    });
    
    if (hasFloorCodeError) {
      console.log('\n❌ CRITICAL: Floor codes are not loading!');
    }
    
    // Try to interact with the estimation grid
    console.log('\n6. Testing grid interaction...');
    const gridCell = await page.$('td, .ag-cell');
    if (gridCell) {
      await gridCell.click();
      console.log('✓ Clicked on grid cell');
      
      // Check if input appears
      await page.waitForTimeout(500);
      const hasInput = await page.$('input[type="text"]:not([readonly]), input[type="number"]:not([readonly])');
      if (hasInput) {
        console.log('✓ Input field appeared - grid is interactive');
      } else {
        console.log('⚠ No input field - grid might not be interactive');
      }
    } else {
      console.log('❌ No grid cells found');
    }
    
    // Final assessment
    console.log('\n=== FINAL ASSESSMENT ===');
    if (currentUrl.includes('/estimation') && pageAnalysis.hasTable) {
      console.log('✓ Estimation page loads with table/grid');
    } else if (currentUrl.includes('/estimation')) {
      console.log('⚠ Estimation page loads but no table/grid found');
    } else {
      console.log('❌ Failed to reach estimation page');
    }
    
    if (hasFloorCodeError) {
      console.log('❌ Floor codes system is broken');
    }
    
    if (pageAnalysis.alerts.length > 0) {
      console.log(`⚠ ${pageAnalysis.alerts.length} alerts found on page`);
    }
    
  } catch (error) {
    console.error('Test failed:', error.message);
    await page.screenshot({ path: 'error-screenshot.png' });
  }
  
  console.log('\nTest complete. Browser will remain open for inspection.');
  console.log('Press Ctrl+C to close.');
  
  // Keep browser open
  await new Promise(() => {});
})();