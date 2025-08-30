const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: false, slowMo: 100 });
  const page = await browser.newPage();
  
  // Enable detailed console logging
  page.on('console', msg => console.log('Browser:', msg.text()));
  page.on('pageerror', err => console.log('Page error:', err.message));
  
  try {
    console.log('1. Logging in...');
    await page.goto('http://localhost:3004/auth/signin');
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForNavigation();
    console.log('✓ Logged in\n');
    
    console.log('2. Going to estimation page...');
    await page.goto('http://localhost:3004/dashboard/estimation?leadId=test-lead-1');
    await page.waitForSelector('h1');
    await new Promise(r => setTimeout(r, 2000));
    console.log('✓ Page loaded\n');
    
    // Get initial floor codes count
    const initialCount = await page.evaluate(() => {
      const rows = document.querySelectorAll('table tbody tr');
      return rows.length;
    });
    console.log(`Initial floor codes: ${initialCount}\n`);
    
    console.log('3. Opening create modal...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const createBtn = buttons.find(b => b.textContent.includes('Ny Gulvkode'));
      if (createBtn) createBtn.click();
    });
    await new Promise(r => setTimeout(r, 1000));
    console.log('✓ Modal opened\n');
    
    console.log('4. Filling form using proper input methods...');
    
    // Clear and type code
    const codeInput = await page.$('#code');
    await codeInput.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type('#code', 'TEST-NEW-001');
    
    // Clear and type name
    const nameInput = await page.$('#name');
    await nameInput.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type('#name', 'Test Ny Gulvkode');
    
    // Type description
    await page.type('#description', 'Dette er en test gulvkode oprettet via automation');
    
    // Type area
    await page.type('#area', '35.5');
    
    // Select room type
    await page.select('#roomType', 'Badeværelse');
    
    // Select priority
    await page.select('#priority', 'HIGH');
    
    console.log('✓ Form filled\n');
    
    // Take screenshot of filled form
    await page.screenshot({ path: 'form-filled-react.png', fullPage: true });
    
    console.log('5. Clicking submit button...');
    await page.click('button[type="submit"]');
    console.log('✓ Submit clicked\n');
    
    // Wait for response
    await new Promise(r => setTimeout(r, 3000));
    
    // Check if modal closed and new floor code appeared
    const modalVisible = await page.evaluate(() => {
      const modal = document.querySelector('.modal.show, .modal.d-block');
      return modal !== null;
    });
    
    if (!modalVisible) {
      console.log('✓ Modal closed\n');
      
      // Wait for table to update
      await new Promise(r => setTimeout(r, 1000));
      
      // Check new floor codes count
      const newCount = await page.evaluate(() => {
        const rows = document.querySelectorAll('table tbody tr');
        return rows.length;
      });
      
      console.log(`New floor codes count: ${newCount}`);
      
      if (newCount > initialCount) {
        console.log('✅ SUCCESS: New floor code was added!');
        
        // Check if our new code is visible
        const hasNewCode = await page.evaluate(() => {
          const cells = Array.from(document.querySelectorAll('td'));
          return cells.some(cell => cell.textContent.includes('TEST-NEW-001'));
        });
        
        if (hasNewCode) {
          console.log('✅ New floor code "TEST-NEW-001" is visible in the table');
        } else {
          // Maybe it was added but with different code
          const latestCode = await page.evaluate(() => {
            const rows = document.querySelectorAll('table tbody tr');
            if (rows.length > 0) {
              const lastRow = rows[rows.length - 1];
              const codeCell = lastRow.querySelector('td:first-child');
              return codeCell ? codeCell.textContent : null;
            }
            return null;
          });
          console.log(`Latest floor code in table: ${latestCode}`);
        }
      } else {
        console.log('❌ Floor code was not added to the table');
      }
    } else {
      console.log('⚠️ Modal is still open, checking for errors...');
      
      const errorInfo = await page.evaluate(() => {
        const alert = document.querySelector('.alert-danger');
        const invalidFeedback = Array.from(document.querySelectorAll('.invalid-feedback'));
        const formValues = {
          code: document.querySelector('#code')?.value,
          name: document.querySelector('#name')?.value,
          description: document.querySelector('#description')?.value,
          area: document.querySelector('#area')?.value,
          roomType: document.querySelector('#roomType')?.value,
          priority: document.querySelector('#priority')?.value
        };
        
        return {
          alertError: alert ? alert.textContent : null,
          validationErrors: invalidFeedback.map(el => el.textContent),
          formValues: formValues
        };
      });
      
      console.log('Error info:', JSON.stringify(errorInfo, null, 2));
    }
    
    // Take final screenshot
    await page.screenshot({ path: 'after-submit-react.png', fullPage: true });
    console.log('\n6. Screenshots saved: form-filled-react.png, after-submit-react.png');
    
  } catch (error) {
    console.error('Error:', error.message);
    await page.screenshot({ path: 'error-screenshot-react.png' });
  } finally {
    await browser.close();
    console.log('\nTest complete');
  }
})();