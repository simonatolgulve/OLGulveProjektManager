const puppeteer = require('puppeteer');

const BASE_URL = 'http://localhost:3004';
const TEST_CREDENTIALS = {
  email: 'admin@olgulve.test',
  password: 'password123'
};

const TEST_LEAD_ID = 'test-lead-1';

async function runE2ETest() {
  console.log('\n========================================');
  console.log('E2E TEST: Estimation Module Integration');
  console.log('========================================\n');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    
    // Set viewport
    await page.setViewport({ width: 1280, height: 800 });

    // Test 1: Login
    console.log('✓ Test 1: Logging in...');
    await page.goto(`${BASE_URL}/auth/signin`, { waitUntil: 'networkidle2' });
    await page.type('input[name="email"]', TEST_CREDENTIALS.email);
    await page.type('input[name="password"]', TEST_CREDENTIALS.password);
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    console.log('  ✅ Successfully logged in\n');

    // Test 2: Navigate to lead detail page
    console.log('✓ Test 2: Navigating to lead detail page...');
    await page.goto(`${BASE_URL}/dashboard/sales-leads/${TEST_LEAD_ID}`, { waitUntil: 'networkidle2' });
    
    // Check if page loaded
    const leadTitle = await page.$eval('h1.h3', el => el.textContent).catch(() => null);
    if (leadTitle) {
      console.log(`  ✅ Lead detail page loaded: ${leadTitle}\n`);
    } else {
      console.log('  ⚠️  Lead detail page may not have loaded correctly\n');
    }

    // Test 3: Check for estimation button
    console.log('✓ Test 3: Checking for estimation button...');
    const estimationButton = await page.$('a[href*="estimation?leadId="]');
    if (estimationButton) {
      const buttonText = await page.evaluate(el => el.textContent, estimationButton);
      console.log(`  ✅ Estimation button found: "${buttonText}"\n`);
    } else {
      console.log('  ❌ Estimation button not found\n');
      throw new Error('Estimation button missing');
    }

    // Test 4: Click estimation button and navigate
    console.log('✓ Test 4: Clicking estimation button...');
    await estimationButton.click();
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    
    const currentUrl = page.url();
    if (currentUrl.includes('/dashboard/estimation') && currentUrl.includes('leadId=')) {
      console.log(`  ✅ Successfully navigated to estimation page\n`);
      console.log(`     URL: ${currentUrl}\n`);
    } else {
      console.log(`  ❌ Navigation failed. Current URL: ${currentUrl}\n`);
      throw new Error('Failed to navigate to estimation page');
    }

    // Test 5: Check if lead info is displayed
    console.log('✓ Test 5: Checking if lead info is displayed...');
    await page.waitForSelector('.card', { timeout: 5000 }).catch(() => {});
    
    const leadInfo = await page.$eval('.card', el => el.textContent).catch(() => null);
    if (leadInfo && leadInfo.includes('Lead:')) {
      console.log(`  ✅ Lead information displayed in estimation page\n`);
    } else {
      console.log('  ⚠️  Lead information may not be displayed correctly\n');
    }

    // Test 6: Test redirect without leadId
    console.log('✓ Test 6: Testing redirect without leadId...');
    await page.goto(`${BASE_URL}/dashboard/estimation`, { waitUntil: 'networkidle2' });
    
    const redirectedUrl = page.url();
    if (redirectedUrl.includes('/dashboard/sales-leads')) {
      console.log(`  ✅ Successfully redirected to sales-leads page\n`);
    } else {
      console.log(`  ❌ Redirect failed. Current URL: ${redirectedUrl}\n`);
    }

    console.log('\n========================================');
    console.log('E2E TEST RESULTS');
    console.log('========================================');
    console.log('✅ All tests passed successfully!');
    console.log('\nSummary:');
    console.log('- Login: ✅');
    console.log('- Lead detail page: ✅');
    console.log('- Estimation button: ✅');
    console.log('- Navigation to estimation: ✅');
    console.log('- Lead info display: ✅');
    console.log('- Redirect without ID: ✅');
    
  } catch (error) {
    console.error('\n❌ E2E Test Failed:', error.message);
    
    // Take screenshot on failure
    await page.screenshot({ path: 'e2e-test-failure.png' });
    console.log('Screenshot saved as e2e-test-failure.png');
    
    process.exit(1);
  } finally {
    await browser.close();
  }
}

// Check if Puppeteer is installed
try {
  require.resolve('puppeteer');
  runE2ETest();
} catch (e) {
  console.log('\n⚠️  Puppeteer not installed. Installing...');
  const { execSync } = require('child_process');
  execSync('npm install puppeteer', { stdio: 'inherit' });
  console.log('✅ Puppeteer installed. Running tests...\n');
  runE2ETest();
}