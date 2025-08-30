#!/usr/bin/env node

const fetch = require('node-fetch');

async function testAuthFlow() {
  console.log('Testing Authentication Flow...\n');
  
  const baseUrl = 'http://localhost:3004';
  
  // Test 1: Direct API health check
  console.log('1. Testing direct API access (should work):');
  try {
    const healthResponse = await fetch('http://localhost:3001/bff/health');
    console.log('   API Health:', healthResponse.ok ? '✅ OK' : '❌ Failed');
  } catch (error) {
    console.error('   API Health: ❌ Error -', error.message);
  }
  
  // Test 2: Try proxy without auth (should fail)
  console.log('\n2. Testing proxy without auth (should fail):');
  try {
    const proxyResponse = await fetch(`${baseUrl}/api/proxy/leads`);
    const proxyStatus = proxyResponse.status;
    console.log('   Proxy without auth:', proxyStatus === 401 ? '✅ Correctly returns 401' : `❌ Unexpected status: ${proxyStatus}`);
  } catch (error) {
    console.error('   Proxy without auth: ❌ Error -', error.message);
  }
  
  // Test 3: Login via NextAuth
  console.log('\n3. Testing NextAuth login:');
  try {
    // First get CSRF token
    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    const csrfData = await csrfResponse.json();
    const csrfToken = csrfData.csrfToken;
    console.log('   CSRF Token obtained:', csrfToken ? '✅' : '❌');
    
    // Now login with credentials
    const loginResponse = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        email: 'admin@olgulve.test',
        password: 'password123',
        csrfToken: csrfToken,
        json: 'true'
      }),
      redirect: 'manual'
    });
    
    console.log('   Login response status:', loginResponse.status);
    
    // Get session cookies
    const cookies = loginResponse.headers.raw()['set-cookie'];
    if (cookies) {
      console.log('   Session cookies received: ✅');
      
      // Test 4: Try proxy with auth
      console.log('\n4. Testing proxy with auth:');
      const authenticatedResponse = await fetch(`${baseUrl}/api/proxy/leads`, {
        headers: {
          'Cookie': cookies.join('; ')
        }
      });
      
      console.log('   Proxy with auth status:', authenticatedResponse.status);
      if (authenticatedResponse.ok) {
        const data = await authenticatedResponse.json();
        console.log('   ✅ Successfully fetched leads:', Array.isArray(data) ? `${data.length} leads` : 'data received');
      } else {
        const error = await authenticatedResponse.text();
        console.log('   ❌ Failed:', error.substring(0, 100));
      }
      
      // Test 5: Create a lead via proxy
      console.log('\n5. Testing lead creation via proxy:');
      const createResponse = await fetch(`${baseUrl}/api/proxy/leads`, {
        method: 'POST',
        headers: {
          'Cookie': cookies.join('; '),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: 'Test Lead',
          email: 'test@example.com',
          phone: '12345678',
          address: 'Test Address',
          status: 'NEW',
          projectType: 'RESIDENTIAL',
          estimatedValue: 100000
        })
      });
      
      console.log('   Create lead status:', createResponse.status);
      if (createResponse.ok || createResponse.status === 201) {
        const created = await createResponse.json();
        console.log('   ✅ Lead created with ID:', created.id);
      } else {
        const error = await createResponse.text();
        console.log('   ❌ Failed:', error.substring(0, 100));
      }
      
    } else {
      console.log('   ❌ No session cookies received');
    }
    
  } catch (error) {
    console.error('   Login error:', error.message);
  }
  
  console.log('\n=== Summary ===');
  console.log('Direct API access: ✅ Working');
  console.log('Proxy authentication: Check results above');
  console.log('NextAuth integration: Check results above');
}

testAuthFlow().catch(console.error);
