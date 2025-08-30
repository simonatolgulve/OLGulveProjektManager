const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: false, slowMo: 200 });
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
    await new Promise(r => setTimeout(r, 3000));
    console.log('✓ Page loaded\n');
    
    console.log('3. Looking for create button...');
    const buttons = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button')).map(btn => ({
        text: btn.textContent.trim(),
        className: btn.className,
        id: btn.id
      }));
    });
    console.log('Buttons found:', buttons);
    
    console.log('\n4. Clicking "Ny Gulvkode" button...');
    const clicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const createBtn = buttons.find(b => 
        b.textContent.includes('Ny Gulvkode') || 
        b.textContent.includes('Opret Gulvkode')
      );
      if (createBtn) {
        console.log('Found button:', createBtn.textContent);
        createBtn.click();
        return true;
      }
      return false;
    });
    
    if (clicked) {
      console.log('✓ Clicked create button\n');
      await new Promise(r => setTimeout(r, 2000));
      
      console.log('5. Checking for modal...');
      const modalCheck = await page.evaluate(() => {
        const modal = document.querySelector('.modal, .modal-dialog, [role="dialog"]');
        const overlay = document.querySelector('.modal-backdrop');
        const form = document.querySelector('form');
        const inputs = document.querySelectorAll('input:not([type="hidden"]), select, textarea');
        
        // Check if React portal rendered anywhere
        const portalContainer = document.getElementById('__next') || document.body;
        const allModals = portalContainer.querySelectorAll('.modal, [role="dialog"]');
        
        return {
          hasModal: modal !== null,
          hasOverlay: overlay !== null,
          hasForm: form !== null,
          inputCount: inputs.length,
          modalCount: allModals.length,
          bodyClasses: document.body.className,
          // Check for any visible modal-like elements
          visibleDialogs: Array.from(document.querySelectorAll('*')).filter(el => {
            const style = window.getComputedStyle(el);
            return el.className.includes('modal') && style.display !== 'none';
          }).length
        };
      });
      
      console.log('Modal check:', modalCheck);
      
      if (modalCheck.hasModal || modalCheck.hasForm) {
        console.log('✓ Modal opened!\n');
        
        // Try to fill form
        console.log('6. Trying to fill form...');
        const formFilled = await page.evaluate(() => {
          const codeInput = document.querySelector('input[name="code"], input[id*="code"]');
          const nameInput = document.querySelector('input[name="name"], input[id*="name"]');
          
          if (codeInput && nameInput) {
            codeInput.value = 'TEST-001';
            nameInput.value = 'Test Gulvkode';
            return true;
          }
          return false;
        });
        
        if (formFilled) {
          console.log('✓ Form filled');
        }
      } else {
        console.log('❌ No modal appeared');
        
        // Check console for errors
        const errors = await page.evaluate(() => {
          return window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.rendererInterfaces?.size > 0 
            ? 'React DevTools detected' 
            : 'No React DevTools';
        });
        console.log('React status:', errors);
      }
      
      await page.screenshot({ path: 'modal-test.png', fullPage: true });
      console.log('\n7. Screenshot saved as modal-test.png');
    } else {
      console.log('❌ Could not find create button');
    }
    
  } catch (error) {
    console.error('Error:', error.message);
    await page.screenshot({ path: 'error-modal.png' });
  }
  
  console.log('\nKeeping browser open for inspection...');
  await new Promise(() => {});
})();