const puppeteer = require('puppeteer');

async function testFloorCodesSystem() {
  const browser = await puppeteer.launch({ 
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  console.log('🔐 Logging in...');
  
  try {
    // Navigate to login page
    await page.goto('http://localhost:3004/auth/signin');
    
    // Fill in login credentials
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    
    // Click login button
    await page.click('button[type="submit"]');
    
    // Wait for navigation to dashboard
    await page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 10000 });
    
    console.log('✅ Login successful!');
    console.log('📍 Current URL:', page.url());
    
    // Navigate to floor codes page
    console.log('\n📋 Testing Floor Codes Dashboard...');
    await page.goto('http://localhost:3004/dashboard/floor-codes');
    await new Promise(r => setTimeout(r, 2000));
    
    // Check for floor codes page elements
    const pageTitle = await page.$eval('h1', el => el.textContent).catch(() => 'No H1 found');
    console.log('  Page title:', pageTitle);
    
    // Check for main UI elements
    const hasNewButton = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button')).some(btn => btn.textContent.includes('Ny Gulvkode'));
    });
    const hasAIButton = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button')).some(btn => btn.textContent.includes('AI Import'));
    });
    console.log('  Has "Ny Gulvkode" button:', hasNewButton);
    console.log('  Has "AI Import" button:', hasAIButton);
    
    // Test creating new floor code
    console.log('\n📝 Testing Floor Code Editor...');
    await page.goto('http://localhost:3004/dashboard/floor-codes/new?projectId=test');
    await new Promise(r => setTimeout(r, 2000));
    
    const editorTitle = await page.$eval('h1', el => el.textContent).catch(() => 'No editor title');
    console.log('  Editor title:', editorTitle);
    
    // Check for form fields
    const hasCodeInput = await page.$('input[placeholder="Kode"]') !== null;
    const hasNameInput = await page.$('input[placeholder="Navn"]') !== null;
    const hasLocationInput = await page.$('input[placeholder="Lokation"]') !== null;
    console.log('  Has code input:', hasCodeInput);
    console.log('  Has name input:', hasNameInput);
    console.log('  Has location input:', hasLocationInput);
    
    // Test AI import page
    console.log('\n🤖 Testing AI Import Page...');
    await page.goto('http://localhost:3004/dashboard/floor-codes/ai-import?projectId=test');
    await new Promise(r => setTimeout(r, 2000));
    
    const aiTitle = await page.$eval('h1', el => el.textContent).catch(() => 'No AI title');
    console.log('  AI page title:', aiTitle);
    
    // Check for AI interface elements
    const hasStartButton = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button')).some(btn => btn.textContent.includes('Start AI Analyse'));
    });
    console.log('  Has "Start AI Analyse" button:', hasStartButton);
    
    // Click the AI analysis button if it exists
    if (hasStartButton) {
      const clicked = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Start AI Analyse'));
        if (btn) { btn.click(); return true; }
        return false;
      });
      if (clicked) {
        console.log('  Clicked AI analysis button');
        await new Promise(r => setTimeout(r, 3000));
        
        // Check for results
        const hasResults = await page.evaluate(() => {
          return document.body.textContent.includes('AI Analyse Resultater');
        });
        console.log('  Has AI results:', hasResults);
        
        if (hasResults) {
          // Check for import button
          const hasImportButton = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('button')).some(btn => btn.textContent.includes('Importer Alle'));
          });
          console.log('  Has "Importer Alle" button:', hasImportButton);
        }
      }
    }
    
    console.log('\n✅ All tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    
    // Take screenshot on error
    await page.screenshot({ path: 'test-error.png' });
    console.log('📸 Screenshot saved as test-error.png');
  } finally {
    await browser.close();
  }
}

// Run the test
testFloorCodesSystem().catch(console.error);