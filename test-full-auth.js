/**
 * Test full authentication flow
 * Tests NextAuth signin and API proxy access
 */

async function testFullAuthFlow() {
  console.log('=== Full Authentication Flow Test ===\n');
  
  const webUrl = 'http://localhost:3000';
  const apiUrl = 'http://localhost:3333';
  
  // Test credentials
  const testEmail = 'test@example.com';
  const testPassword = 'password123';
  
  console.log('Prerequisites:');
  console.log('1. Start API server: npm run api:dev');
  console.log('2. Start Web server: npm run web:dev');
  console.log('3. Wait for both servers to be ready\n');
  
  try {
    // 1. Test backend API health
    console.log('1. Testing backend API health...');
    try {
      const apiHealth = await fetch(`${apiUrl}/health`);
      if (apiHealth.ok) {
        const data = await apiHealth.json();
        console.log('✅ Backend API is running:', data.service);
      } else {
        console.log('❌ Backend API returned status:', apiHealth.status);
        return;
      }
    } catch (error) {
      console.log('❌ Cannot reach backend API at', apiUrl);
      console.log('   Please start it with: npm run api:dev');
      return;
    }
    
    // 2. Test frontend health
    console.log('\n2. Testing frontend server...');
    try {
      const webHealth = await fetch(`${webUrl}/api/auth/providers`);
      if (webHealth.ok) {
        const providers = await webHealth.json();
        console.log('✅ Frontend is running with auth providers:', Object.keys(providers));
      } else {
        console.log('❌ Frontend returned status:', webHealth.status);
        return;
      }
    } catch (error) {
      console.log('❌ Cannot reach frontend at', webUrl);
      console.log('   Please start it with: npm run web:dev');
      return;
    }
    
    // 3. Test backend auth verification endpoint
    console.log('\n3. Testing backend auth verification...');
    const verifyResponse = await fetch(`${apiUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword
      })
    });
    
    if (verifyResponse.ok) {
      const user = await verifyResponse.json();
      console.log('✅ Backend auth verification works');
      console.log('   User:', user.email, '- Role:', user.role);
    } else {
      console.log('❌ Backend auth verification failed:', verifyResponse.status);
      const error = await verifyResponse.text();
      console.log('   Error:', error);
      return;
    }
    
    // 4. Test NextAuth signin endpoint
    console.log('\n4. Testing NextAuth signin...');
    console.log('   This requires manual testing in the browser.');
    console.log('   NextAuth uses CSRF tokens that must be obtained from the signin page.\n');
    
    console.log('Manual Test Instructions:');
    console.log('========================');
    console.log('1. Open browser to: http://localhost:3000/auth/signin');
    console.log(`2. Enter email: ${testEmail}`);
    console.log(`3. Enter password: ${testPassword}`);
    console.log('4. Click Sign In');
    console.log('5. You should be redirected to /dashboard\n');
    
    console.log('After successful login, test API proxy:');
    console.log('=======================================');
    console.log('1. In browser console, run:');
    console.log(`   fetch('/api/proxy/leads').then(r => r.json()).then(console.log)`);
    console.log('2. You should see leads data without authentication errors\n');
    
    console.log('Common Issues and Solutions:');
    console.log('===========================');
    console.log('- "Unauthorized" error: Clear cookies and try signing in again');
    console.log('- Redirect loop: Check AUTH_SECRET is set in .env.local');
    console.log('- Cannot connect: Ensure both servers are running');
    console.log('- CSRF error: Clear cookies and refresh the signin page\n');
    
  } catch (error) {
    console.error('Test error:', error);
  }
}

// Run the test
testFullAuthFlow().catch(console.error);