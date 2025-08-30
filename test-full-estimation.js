const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();
  
  // Enable console logging
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log('Browser error:', msg.text());
    }
  });
  
  page.on('pageerror', err => {
    console.log('Page error:', err.message);
  });
  
  try {
    console.log('1. Testing login...');
    await page.goto('http://localhost:3004/auth/signin');
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ timeout: 10000 });
    console.log('✓ Login successful');
    
    console.log('2. Navigating to sales leads...');
    await page.goto('http://localhost:3004/dashboard/sales-leads');
    await page.waitForSelector('[data-testid="leads-table"]', { timeout: 10000 });
    console.log('✓ Sales leads loaded');
    
    console.log('3. Navigating to lead detail...');
    await page.click('[data-testid="view-lead-test-lead-1"]');
    await page.waitForNavigation({ timeout: 10000 });
    console.log('✓ Lead detail page loaded');
    
    console.log('4. Clicking estimation button...');
    // Use XPath or evaluate to find the button
    await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a'));
      const btn = links.find(a => a.textContent.includes('Start Prisberegning'));
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    });
    await page.waitForNavigation({ timeout: 10000 });
    console.log('✓ Navigated to estimation page');
    
    console.log('5. Checking estimation page content...');
    
    // Wait a bit for page to fully load
    await page.waitForTimeout(2000);
    
    // Take screenshot of estimation page
    await page.screenshot({ path: 'estimation-page.png', fullPage: true });
    console.log('Screenshot saved as estimation-page.png');
    
    // Check for errors
    const errorElements = await page.$$('.alert-danger');
    if (errorElements.length > 0) {
      const errorText = await page.evaluate(() => {
        const alerts = document.querySelectorAll('.alert-danger');
        return Array.from(alerts).map(a => a.textContent).join('\n');
      });
      console.log('❌ ERROR ALERTS FOUND:', errorText);
    } else {
      console.log('✓ No error alerts');
    }
    
    // Check for specific error messages in console or page
    const pageText = await page.evaluate(() => document.body.textContent);
    if (pageText.includes('Failed to fetch floor codes')) {
      console.log('❌ ERROR: Failed to fetch floor codes');
    }
    if (pageText.includes('Failed to load')) {
      console.log('❌ ERROR: Failed to load some component');
    }
    
    // Check what's actually on the page
    const pageContent = await page.evaluate(() => {
      // Look for key elements
      const elements = {
        title: document.querySelector('h1')?.textContent || 'No H1 found',
        hasTables: document.querySelectorAll('table').length,
        hasGrids: document.querySelectorAll('.estimation-grid, .grid, [class*="grid"]').length,
        hasInputs: document.querySelectorAll('input').length,
        hasSelects: document.querySelectorAll('select').length,
        hasButtons: document.querySelectorAll('button').length,
        leadInfo: document.querySelector('[class*="lead"], [id*="lead"]')?.textContent?.substring(0, 100),
        alerts: Array.from(document.querySelectorAll('.alert')).map(a => ({
          type: a.className,
          text: a.textContent.substring(0, 100)
        }))
      };
      
      // Check for floor code related elements
      const floorCodeElements = Array.from(document.querySelectorAll('*')).filter(el => 
        el.textContent.toLowerCase().includes('floor') || 
        el.textContent.toLowerCase().includes('gulv')
      );
      
      elements.floorCodeMentions = floorCodeElements.length;
      
      return elements;
    });
    
    console.log('\n=== ESTIMATION PAGE CONTENT ===');
    console.log(JSON.stringify(pageContent, null, 2));
    
    // Try to interact with the estimation interface
    console.log('\n6. Testing estimation interface...');
    
    // Check if there's a grid or table for estimation
    const hasEstimationGrid = await page.evaluate(() => {
      return document.querySelector('.estimation-grid, .ag-grid, table') !== null;
    });
    
    if (hasEstimationGrid) {
      console.log('✓ Estimation grid/table found');
      
      // Try to find and click on a cell
      const cellClicked = await page.evaluate(() => {
        const cell = document.querySelector('td, .ag-cell');
        if (cell) {
          cell.click();
          return true;
        }
        return false;
      });
      
      if (cellClicked) {
        console.log('✓ Able to interact with grid cells');
      } else {
        console.log('⚠ No interactive cells found');
      }
    } else {
      console.log('❌ No estimation grid/table found');
    }
    
    // Check for floor code dropdown or input
    const floorCodeInput = await page.$('select[name*="floor"], input[name*="floor"], select[id*="floor"], input[id*="floor"]');
    if (floorCodeInput) {
      console.log('✓ Floor code input/select found');
    } else {
      console.log('❌ No floor code input/select found');
    }
    
    console.log('\n=== TEST COMPLETE ===');
    
  } catch (error) {
    console.error('Test failed:', error);
    await page.screenshot({ path: 'error-screenshot.png', fullPage: true });
    console.log('Error screenshot saved');
  } finally {
    await browser.close();
  }
})();