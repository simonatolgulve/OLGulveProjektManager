const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: false, slowMo: 100 });
  const page = await browser.newPage();
  
  // Enable console logging
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log('Browser error:', msg.text());
    }
  });
  
  try {
    console.log('=== FULL ESTIMATION SYSTEM TEST ===\n');
    
    console.log('1. Login...');
    await page.goto('http://localhost:3004/auth/signin');
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.navbar', { timeout: 10000 });
    console.log('✓ Logged in successfully\n');
    
    console.log('2. Navigate to lead detail page directly...');
    await page.goto('http://localhost:3004/dashboard/sales-leads/test-lead-1');
    await page.waitForSelector('h1', { timeout: 10000 });
    const leadName = await page.$eval('h1', el => el.textContent);
    console.log(`✓ Lead detail page loaded: ${leadName}\n`);
    
    console.log('3. Click estimation button...');
    // Click the first green "Start Prisberegning" button
    const clicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('a'));
      const estimationBtn = buttons.find(btn => 
        btn.textContent.includes('Start Prisberegning') && 
        (btn.className.includes('btn-success') || btn.className.includes('btn-primary'))
      );
      if (estimationBtn) {
        console.log('Found button:', estimationBtn.href);
        estimationBtn.click();
        return true;
      }
      return false;
    });
    
    if (!clicked) {
      throw new Error('Could not find estimation button');
    }
    
    // Wait for navigation or page change
    await page.waitForTimeout(3000);
    const currentUrl = page.url();
    console.log(`✓ Navigated to: ${currentUrl}\n`);
    
    console.log('4. Analyzing estimation page...');
    
    // Take screenshot
    await page.screenshot({ path: 'estimation-page-full.png', fullPage: true });
    console.log('Screenshot saved as estimation-page-full.png\n');
    
    // Check for errors
    const errors = await page.evaluate(() => {
      const errorAlerts = document.querySelectorAll('.alert-danger, .alert-warning');
      return Array.from(errorAlerts).map(alert => alert.textContent.trim());
    });
    
    if (errors.length > 0) {
      console.log('⚠️  ERRORS/WARNINGS FOUND:');
      errors.forEach(err => console.log(`   - ${err}`));
      console.log('');
    }
    
    // Analyze page content
    const pageAnalysis = await page.evaluate(() => {
      const analysis = {
        url: window.location.href,
        title: document.querySelector('h1')?.textContent || 'No title',
        leadInfo: null,
        floorCodes: {
          mentioned: false,
          errorMessage: null,
          dropdowns: 0,
          inputs: 0
        },
        grid: {
          hasTable: false,
          hasAgGrid: false,
          rows: 0,
          cols: 0
        },
        forms: {
          inputs: document.querySelectorAll('input').length,
          selects: document.querySelectorAll('select').length,
          textareas: document.querySelectorAll('textarea').length
        }
      };
      
      // Check for lead info
      const leadInfoEl = document.querySelector('[class*="lead"], [id*="lead"], small');
      if (leadInfoEl) {
        analysis.leadInfo = leadInfoEl.textContent.substring(0, 100);
      }
      
      // Check for floor codes
      const bodyText = document.body.textContent.toLowerCase();
      analysis.floorCodes.mentioned = bodyText.includes('floor code') || bodyText.includes('gulvkode');
      
      // Look for floor code error
      const floorCodeError = Array.from(document.querySelectorAll('*')).find(el => 
        el.textContent.includes('Failed to fetch floor codes') || 
        el.textContent.includes('Failed to load floor codes')
      );
      if (floorCodeError) {
        analysis.floorCodes.errorMessage = floorCodeError.textContent.trim();
      }
      
      // Count floor code related inputs
      analysis.floorCodes.dropdowns = document.querySelectorAll('select[name*="floor"], select[id*="floor"]').length;
      analysis.floorCodes.inputs = document.querySelectorAll('input[name*="floor"], input[id*="floor"]').length;
      
      // Check for grid/table
      const table = document.querySelector('table');
      if (table) {
        analysis.grid.hasTable = true;
        analysis.grid.rows = table.querySelectorAll('tr').length;
        analysis.grid.cols = table.querySelector('tr')?.querySelectorAll('th, td').length || 0;
      }
      
      const agGrid = document.querySelector('.ag-root, .ag-grid');
      if (agGrid) {
        analysis.grid.hasAgGrid = true;
      }
      
      return analysis;
    });
    
    console.log('PAGE ANALYSIS:');
    console.log(JSON.stringify(pageAnalysis, null, 2));
    console.log('');
    
    // Test interaction with estimation interface
    console.log('5. Testing estimation interface interaction...');
    
    // Check if we can interact with the grid
    if (pageAnalysis.grid.hasTable || pageAnalysis.grid.hasAgGrid) {
      const cellInteraction = await page.evaluate(() => {
        const cell = document.querySelector('td:not(:first-child), .ag-cell');
        if (cell) {
          cell.click();
          // Check if any input appears
          const input = document.querySelector('input[type="text"], input[type="number"]');
          return {
            cellFound: true,
            inputAppeared: !!input,
            cellContent: cell.textContent.substring(0, 50)
          };
        }
        return { cellFound: false };
      });
      
      console.log('Grid interaction:', cellInteraction);
    } else {
      console.log('❌ No estimation grid found!');
    }
    
    // Check for floor code functionality
    if (pageAnalysis.floorCodes.errorMessage) {
      console.log(`\n❌ CRITICAL ERROR: ${pageAnalysis.floorCodes.errorMessage}`);
      console.log('The floor codes are not loading, which means the estimation system is broken!');
    }
    
    // Final verdict
    console.log('\n=== TEST RESULTS ===');
    if (pageAnalysis.floorCodes.errorMessage || (!pageAnalysis.grid.hasTable && !pageAnalysis.grid.hasAgGrid)) {
      console.log('❌ ESTIMATION SYSTEM IS NOT WORKING PROPERLY');
      console.log('Issues found:');
      if (pageAnalysis.floorCodes.errorMessage) {
        console.log('  - Floor codes are not loading');
      }
      if (!pageAnalysis.grid.hasTable && !pageAnalysis.grid.hasAgGrid) {
        console.log('  - No estimation grid/table found');
      }
    } else {
      console.log('✓ Estimation page loads');
      console.log('✓ Grid/table is present');
      if (pageAnalysis.leadInfo) {
        console.log('✓ Lead information is displayed');
      }
    }
    
  } catch (error) {
    console.error('\n❌ TEST FAILED:', error.message);
    await page.screenshot({ path: 'error-screenshot.png', fullPage: true });
    console.log('Error screenshot saved');
  } finally {
    console.log('\nPress Ctrl+C to close browser...');
    // Keep browser open for manual inspection
    await new Promise(() => {});
  }
})();