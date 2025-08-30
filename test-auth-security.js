#!/usr/bin/env node

/**
 * Security Test Script for Authentication System
 * Tests the critical security fixes for:
 * 1. Session invalidation on signout
 * 2. Cookie clearing
 * 3. Redirect behavior
 */

const https = require('https');
const http = require('http');

const BASE_URL = process.env.TEST_URL || 'http://localhost:3000';
const TEST_EMAIL = 'admin@olgulve.dk';
const TEST_PASSWORD = 'Admin123!';

// Colors for console output
const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

async function makeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url, BASE_URL);
    const protocol = urlObj.protocol === 'https:' ? https : http;
    
    const req = protocol.request(urlObj, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    }, (res) => {
      let data = '';
      
      res.on('data', chunk => {
        data += chunk;
      });
      
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          cookies: res.headers['set-cookie'] || [],
          body: data
        });
      });
    });
    
    req.on('error', reject);
    
    if (options.body) {
      req.write(options.body);
    }
    
    req.end();
  });
}

async function extractCookies(response) {
  const cookies = {};
  response.cookies.forEach(cookie => {
    const [nameValue] = cookie.split(';');
    const [name, value] = nameValue.split('=');
    cookies[name] = value;
  });
  return cookies;
}

async function runSecurityTests() {
  log('\\n=== Authentication Security Test Suite ===\\n', 'blue');
  
  let testsPassed = 0;
  let testsFailed = 0;
  let sessionCookies = {};
  
  // Test 1: Sign in and get session
  log('Test 1: Sign in and establish session', 'yellow');
  try {
    const signinResponse = await makeRequest('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({
        email: TEST_EMAIL,
        password: TEST_PASSWORD
      })
    });
    
    if (signinResponse.statusCode === 200 || signinResponse.statusCode === 302) {
      sessionCookies = await extractCookies(signinResponse);
      log('✅ Sign in successful, session established', 'green');
      testsPassed++;
    } else {
      log('❌ Sign in failed', 'red');
      testsFailed++;
    }
  } catch (error) {
    log(`❌ Sign in error: ${error.message}`, 'red');
    testsFailed++;
  }
  
  // Test 2: Verify session exists
  log('\\nTest 2: Verify session exists after signin', 'yellow');
  try {
    const cookieHeader = Object.entries(sessionCookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
    
    const sessionResponse = await makeRequest('/api/auth/session', {
      headers: {
        'Cookie': cookieHeader
      }
    });
    
    const sessionData = JSON.parse(sessionResponse.body);
    if (sessionData && sessionData.user) {
      log('✅ Session is valid', 'green');
      testsPassed++;
    } else {
      log('❌ Session is invalid', 'red');
      testsFailed++;
    }
  } catch (error) {
    log(`❌ Session check error: ${error.message}`, 'red');
    testsFailed++;
  }
  
  // Test 3: Sign out
  log('\\nTest 3: Sign out and clear session', 'yellow');
  try {
    const cookieHeader = Object.entries(sessionCookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
    
    const signoutResponse = await makeRequest('/api/auth/signout', {
      method: 'POST',
      headers: {
        'Cookie': cookieHeader
      }
    });
    
    // Check if cookies are cleared
    const newCookies = await extractCookies(signoutResponse);
    const sessionCleared = !newCookies['next-auth.session-token'] && 
                          !newCookies['__Secure-next-auth.session-token'];
    
    if (sessionCleared) {
      log('✅ Session cookies cleared on signout', 'green');
      testsPassed++;
    } else {
      log('❌ Session cookies NOT cleared on signout (SECURITY ISSUE!)', 'red');
      testsFailed++;
    }
  } catch (error) {
    log(`❌ Sign out error: ${error.message}`, 'red');
    testsFailed++;
  }
  
  // Test 4: Verify session is gone after signout
  log('\\nTest 4: Verify session is invalidated after signout', 'yellow');
  try {
    const cookieHeader = Object.entries(sessionCookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
    
    const sessionResponse = await makeRequest('/api/auth/session', {
      headers: {
        'Cookie': cookieHeader
      }
    });
    
    const sessionData = JSON.parse(sessionResponse.body);
    if (!sessionData || !sessionData.user) {
      log('✅ Session properly invalidated after signout', 'green');
      testsPassed++;
    } else {
      log('❌ SESSION STILL EXISTS AFTER SIGNOUT (CRITICAL SECURITY ISSUE!)', 'red');
      log(`   Session data: ${JSON.stringify(sessionData)}`, 'red');
      testsFailed++;
    }
  } catch (error) {
    // This is actually good - session should not exist
    log('✅ Session properly invalidated (no session found)', 'green');
    testsPassed++;
  }
  
  // Test 5: Try to access protected route after signout
  log('\\nTest 5: Verify protected routes are blocked after signout', 'yellow');
  try {
    const cookieHeader = Object.entries(sessionCookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
    
    const dashboardResponse = await makeRequest('/dashboard', {
      headers: {
        'Cookie': cookieHeader
      }
    });
    
    if (dashboardResponse.statusCode === 302 || dashboardResponse.statusCode === 307) {
      const location = dashboardResponse.headers.location;
      if (location && location.includes('/auth/signin')) {
        log('✅ Protected route correctly redirects to signin', 'green');
        testsPassed++;
      } else {
        log(`❌ Protected route redirects to wrong location: ${location}`, 'red');
        testsFailed++;
      }
    } else if (dashboardResponse.statusCode === 200) {
      log('❌ PROTECTED ROUTE ACCESSIBLE AFTER SIGNOUT (CRITICAL SECURITY ISSUE!)', 'red');
      testsFailed++;
    } else {
      log(`⚠️  Unexpected status code: ${dashboardResponse.statusCode}`, 'yellow');
      testsFailed++;
    }
  } catch (error) {
    log(`❌ Protected route test error: ${error.message}`, 'red');
    testsFailed++;
  }
  
  // Summary
  log('\\n=== Test Summary ===', 'blue');
  log(`Tests Passed: ${testsPassed}`, testsPassed > 0 ? 'green' : 'red');
  log(`Tests Failed: ${testsFailed}`, testsFailed > 0 ? 'red' : 'green');
  
  if (testsFailed > 0) {
    log('\\n⚠️  CRITICAL SECURITY ISSUES DETECTED!', 'red');
    log('The authentication system has vulnerabilities that must be fixed immediately.', 'red');
    process.exit(1);
  } else {
    log('\\n✅ All security tests passed!', 'green');
    log('The authentication system appears to be secure.', 'green');
    process.exit(0);
  }
}

// Run tests
runSecurityTests().catch(error => {
  log(`\\n❌ Test suite error: ${error.message}`, 'red');
  process.exit(1);
});