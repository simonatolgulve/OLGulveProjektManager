const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false, slowMo: 500 });
  const page = await browser.newPage();
  
  console.log('Testing direct access to pages...\n');
  
  // Test 1: Login
  console.log('1. Login to application');
  await page.goto('http://localhost:3004/auth/signin');
  await page.fill('input[name="email"]', 'admin@olgulve.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard/**', { timeout: 10000 });
  console.log('✅ Logged in successfully\n');
  
  // Test 2: Projects Page
  console.log('2. Testing Projects Page');
  await page.goto('http://localhost:3004/dashboard/projects');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
  
  // Take screenshot
  await page.screenshot({ path: 'projects-page.png', fullPage: true });
  console.log('📸 Screenshot saved: projects-page.png');
  
  // Check what's on the page
  const pageContent = await page.evaluate(() => {
    const h1 = document.querySelector('h1, h2');
    const cards = document.querySelectorAll('[class*="card"]').length;
    const table = document.querySelector('table');
    const errorMsg = document.querySelector('[class*="error"], [class*="alert"]');
    
    return {
      title: h1?.textContent || 'No title found',
      cardCount: cards,
      hasTable: !!table,
      error: errorMsg?.textContent || null,
      bodyText: document.body.innerText.substring(0, 500)
    };
  });
  
  console.log('Page content:', pageContent);
  
  // Test 3: Floor Codes Page
  console.log('\n3. Testing Floor Codes Page');
  await page.goto('http://localhost:3004/dashboard/floor-codes');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
  
  // Take screenshot
  await page.screenshot({ path: 'floor-codes-page.png', fullPage: true });
  console.log('📸 Screenshot saved: floor-codes-page.png');
  
  // Check what's on the page
  const floorCodesContent = await page.evaluate(() => {
    const h1 = document.querySelector('h1, h2');
    const table = document.querySelector('table');
    const rows = document.querySelectorAll('tbody tr').length;
    const errorMsg = document.querySelector('[class*="error"], [class*="alert"]');
    
    return {
      title: h1?.textContent || 'No title found',
      hasTable: !!table,
      rowCount: rows,
      error: errorMsg?.textContent || null,
      bodyText: document.body.innerText.substring(0, 500)
    };
  });
  
  console.log('Page content:', floorCodesContent);
  
  // Test 4: Check API responses
  console.log('\n4. Testing API Responses');
  const apiTests = await page.evaluate(async () => {
    const results = {};
    
    // Test projects API
    try {
      const projectsRes = await fetch('/api/proxy/projects');
      const projectsData = await projectsRes.json();
      results.projects = {
        status: projectsRes.status,
        ok: projectsRes.ok,
        data: projectsData
      };
    } catch (e) {
      results.projects = { error: e.message };
    }
    
    // Test floor codes API
    try {
      const floorCodesRes = await fetch('/api/proxy/floor-codes/projects/test-project-1');
      const floorCodesData = await floorCodesRes.json();
      results.floorCodes = {
        status: floorCodesRes.status,
        ok: floorCodesRes.ok,
        dataLength: Array.isArray(floorCodesData) ? floorCodesData.length : 0
      };
    } catch (e) {
      results.floorCodes = { error: e.message };
    }
    
    return results;
  });
  
  console.log('API Test Results:', JSON.stringify(apiTests, null, 2));
  
  await page.waitForTimeout(5000); // Keep browser open for 5 seconds
  await browser.close();
  
  console.log('\n✅ Test completed');
})();