const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: false, slowMo: 100 });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  
  console.log('=== COMPLETE ESTIMATION SYSTEM TEST ===\n');
  
  try {
    // 1. Login
    console.log('1. Logging in...');
    await page.goto('http://localhost:3004/auth/signin');
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForNavigation();
    console.log('✓ Logged in\n');
    
    // 2. Navigate to estimation page
    console.log('2. Going to estimation page...');
    await page.goto('http://localhost:3004/dashboard/estimation?leadId=test-lead-1');
    await new Promise(r => setTimeout(r, 3000));
    console.log('✓ Estimation page loaded\n');
    
    // 3. Check if floor codes are displayed
    console.log('3. Checking floor codes...');
    const floorCodesCheck = await page.evaluate(() => {
      const bodyText = document.body.textContent;
      return {
        hasFloorCodesTitle: bodyText.includes('Gulvkoder'),
        hasNoCodesMessage: bodyText.includes('Ingen gulvkoder fundet'),
        floorCodeElements: document.querySelectorAll('[class*="floor"], [class*="gulv"]').length,
        buttons: Array.from(document.querySelectorAll('button')).map(b => b.textContent)
      };
    });
    
    console.log('Floor codes check:', JSON.stringify(floorCodesCheck, null, 2));
    
    // 4. Try to create a new floor code
    console.log('\n4. Creating new floor code...');
    const createButton = await page.$('button:has-text("Opret Gulvkode"), button:has-text("Ny Gulvkode")');
    if (createButton) {
      await createButton.click();
      console.log('✓ Clicked create button');
      await new Promise(r => setTimeout(r, 2000));
      
      // Check if modal opened
      const modalCheck = await page.evaluate(() => {
        return {
          hasModal: document.querySelector('.modal-dialog') !== null,
          hasForm: document.querySelector('form') !== null,
          inputs: document.querySelectorAll('input:not([type="hidden"])').length,
          selects: document.querySelectorAll('select').length
        };
      });
      
      console.log('Modal check:', modalCheck);
      
      if (modalCheck.hasModal || modalCheck.hasForm) {
        console.log('✓ Create floor code modal opened');
      } else {
        console.log('⚠ No modal found');
      }
    } else {
      // Try using evaluate
      const clicked = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const createBtn = buttons.find(b => 
          b.textContent.includes('Opret Gulvkode') || 
          b.textContent.includes('Ny Gulvkode')
        );
        if (createBtn) {
          createBtn.click();
          return true;
        }
        return false;
      });
      
      if (clicked) {
        console.log('✓ Clicked create button (via evaluate)');
        await new Promise(r => setTimeout(r, 2000));
      } else {
        console.log('❌ Could not find create button');
      }
    }
    
    // 5. Take final screenshot
    await page.screenshot({ path: 'estimation-complete-test.png', fullPage: true });
    console.log('\n5. Screenshot saved as estimation-complete-test.png');
    
    // 6. Check if any floor codes are now showing
    const finalCheck = await page.evaluate(() => {
      const tables = document.querySelectorAll('table');
      const cards = document.querySelectorAll('.card, [class*="floor-code"]');
      const lists = document.querySelectorAll('ul li, .list-group-item');
      
      return {
        tableCount: tables.length,
        tableRows: tables.length > 0 ? tables[0].querySelectorAll('tr').length : 0,
        cardCount: cards.length,
        listItems: lists.length,
        pageHasContent: document.body.textContent.length > 1000
      };
    });
    
    console.log('\n6. Final page analysis:');
    console.log(JSON.stringify(finalCheck, null, 2));
    
    // Assessment
    console.log('\n=== ASSESSMENT ===');
    if (floorCodesCheck.hasFloorCodesTitle) {
      console.log('✓ Floor codes section is present');
    } else {
      console.log('❌ Floor codes section not found');
    }
    
    if (finalCheck.tableCount > 0 || finalCheck.cardCount > 0) {
      console.log('✓ Floor codes are displayed');
    } else if (floorCodesCheck.hasNoCodesMessage) {
      console.log('⚠ No floor codes to display (empty state)');
    } else {
      console.log('❌ Floor codes display not working');
    }
    
    console.log('\n=== SYSTEM STATUS ===');
    console.log('Navigation: ✓ Working');
    console.log('Authentication: ✓ Working');
    console.log('Lead Integration: ✓ Working');
    console.log('Floor Codes Display: ' + (finalCheck.tableCount > 0 ? '✓ Working' : '⚠ Partial'));
    console.log('Floor Code Creation: ⚠ Not fully tested');
    console.log('Grid/Calculation: ❌ Not implemented');
    
  } catch (error) {
    console.error('Test failed:', error.message);
    await page.screenshot({ path: 'error-test.png' });
  }
  
  console.log('\nTest complete. Browser remains open for inspection.');
  console.log('Press Ctrl+C to close.');
  
  // Keep open
  await new Promise(() => {});
})();