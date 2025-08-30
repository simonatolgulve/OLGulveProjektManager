const fetch = require('node-fetch');

async function createTestUser() {
  const API_URL = 'http://localhost:3333';
  
  // Try to register a test user
  console.log('Creating test user...');
  const registerResponse = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: 'test@example.com',
      password: 'test12345',
      name: 'Test User',
      role: 'ADMIN'
    })
  });
  
  if (registerResponse.ok) {
    const data = await registerResponse.json();
    console.log('✓ Test user created successfully:', data.user);
  } else {
    const status = registerResponse.status;
    const errorText = await registerResponse.text();
    
    if (status === 409) {
      console.log('✓ Test user already exists');
    } else {
      console.error('Failed to create test user:', status, errorText);
    }
  }
  
  // Now try to login
  console.log('\nTesting login...');
  const loginResponse = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: 'test@example.com',
      password: 'test12345'
    })
  });
  
  if (loginResponse.ok) {
    const loginData = await loginResponse.json();
    console.log('✓ Login successful!');
    console.log('  Token:', loginData.token.substring(0, 50) + '...');
    console.log('  User:', loginData.user);
  } else {
    console.error('Login failed:', loginResponse.status);
    const errorText = await loginResponse.text();
    console.error('Error:', errorText);
  }
}

createTestUser().catch(error => {
  console.error('Test failed with error:', error);
  process.exit(1);
});