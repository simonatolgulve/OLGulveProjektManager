#!/usr/bin/env node

const puppeteer = require('puppeteer');

async function testAuth() {
  console.log('Testing authentication via browser...');
  
  const browser = await puppeteer.launch({ 
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  try {
    const page = await browser.newPage();
    
    // Go to sign in page
    await page.goto('http://localhost:3000/auth/signin');
    console.log('✓ Loaded sign in page');
    
    // Fill in credentials
    await page.type('input[name="email"]', 'admin@olgulve.test');
    await page.type('input[name="password"]', 'password123');
    console.log('✓ Entered credentials');
    
    // Submit form
    await page.click('button[type="submit"]');
    console.log('✓ Submitted form');
    
    // Wait for navigation
    await page.waitForNavigation({ waitUntil: 'networkidle0' });
    
    // Check if we're on dashboard
    const url = page.url();
    if (url.includes('/dashboard')) {
      console.log('✅ Authentication successful - redirected to dashboard');
      
      // Try to access protected APIs
      const cookies = await page.cookies();
      const sessionCookie = cookies.find(c => c.name.includes('session'));
      
      if (sessionCookie) {
        console.log('✓ Session cookie found:', sessionCookie.name);
        
        // Test API access
        const response = await page.evaluate(async () => {
          const res = await fetch('/api/proxy/leads');
          return { status: res.status, ok: res.ok };
        });
        
        console.log(`✓ Leads API test: ${response.status} (${response.ok ? 'OK' : 'Failed'})`);
      }
      
      return true;
    } else {
      console.log('❌ Authentication failed - still on:', url);
      
      // Check for error message
      const errorText = await page.$eval('.text-red-600', el => el.textContent).catch(() => null);
      if (errorText) {
        console.log('Error message:', errorText);
      }
      
      return false;
    }
  } catch (error) {
    console.error('Test failed:', error.message);
    return false;
  } finally {
    await browser.close();
  }
}

// Check if puppeteer is installed
const { execSync } = require('child_process');
try {
  require.resolve('puppeteer');
} catch(e) {
  console.log('Installing puppeteer...');
  execSync('npm install puppeteer --no-save --legacy-peer-deps', { stdio: 'inherit' });
}

// Run test
testAuth().then(success => {
  process.exit(success ? 0 : 1);
});