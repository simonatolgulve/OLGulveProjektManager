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
    
    console.log('4. Filling form...');
    await page.evaluate(() => {
      const codeInput = document.querySelector('input[name="code"], input[id="code"]');
      const nameInput = document.querySelector('input[name="name"], input[id="name"]');
      const descInput = document.querySelector('textarea[id="description"]');
      const areaInput = document.querySelector('input[id="area"]');
      
      if (codeInput) {
        codeInput.value = '';
        codeInput.value = 'TEST-NEW-001';
        codeInput.dispatchEvent(new Event('input', { bubbles: true }));
        codeInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      
      if (nameInput) {
        nameInput.value = '';
        nameInput.value = 'Test Ny Gulvkode';
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      
      if (descInput) {
        descInput.value = 'Dette er en test gulvkode oprettet via automation';
        descInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      
      if (areaInput) {
        areaInput.value = '35.5';
        areaInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      
      // Select room type
      const roomSelect = document.querySelector('select[id="roomType"]');
      if (roomSelect) {
        roomSelect.value = 'Badeværelse';
        roomSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      
      // Select priority
      const prioritySelect = document.querySelector('select[id="priority"]');
      if (prioritySelect) {
        prioritySelect.value = 'HIGH';
        prioritySelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    console.log('✓ Form filled\n');
    
    // Take screenshot of filled form
    await page.screenshot({ path: 'form-filled.png', fullPage: true });
    
    console.log('5. Submitting form...');
    const submitClicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const submitBtn = buttons.find(b => 
        b.textContent.includes('Opret Gulvkode') && 
        b.type === 'submit'
      );
      
      if (submitBtn) {
        console.log('Found submit button:', submitBtn.textContent);
        submitBtn.click();
        return true;
      }
      return false;
    });
    
    if (submitClicked) {
      console.log('✓ Submit clicked\n');
      
      // Wait for response
      await new Promise(r => setTimeout(r, 3000));
      
      // Check if modal closed and new floor code appeared
      const modalClosed = await page.evaluate(() => {
        const modal = document.querySelector('.modal.show');
        return modal === null;
      });
      
      if (modalClosed) {
        console.log('✓ Modal closed\n');
        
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
            console.log('⚠️ New floor code not found in table');
          }
        } else {
          console.log('❌ Floor code was not added to the table');
        }
      } else {
        console.log('⚠️ Modal is still open, checking for errors...');
        
        const errorMessage = await page.evaluate(() => {
          const alert = document.querySelector('.alert-danger');
          return alert ? alert.textContent : null;
        });
        
        if (errorMessage) {
          console.log('Error:', errorMessage);
        }
      }
      
      // Take final screenshot
      await page.screenshot({ path: 'after-submit.png', fullPage: true });
      console.log('\n6. Screenshots saved: form-filled.png, after-submit.png');
    } else {
      console.log('❌ Could not find submit button');
    }
    
  } catch (error) {
    console.error('Error:', error.message);
    await page.screenshot({ path: 'error-screenshot.png' });
  } finally {
    await browser.close();
    console.log('\nTest complete');
  }
})();