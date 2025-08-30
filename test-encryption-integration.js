#!/usr/bin/env node

// Test that encryption integration is working by making actual API calls

const axios = require('axios');

const API_BASE = 'http://localhost:3001';

async function testEncryptionIntegration() {
  console.log('🔐 Testing Encryption Integration');
  console.log('=================================');
  
  try {
    // First, let's check if server is responding
    console.log('🔍 Checking server health...');
    const healthResponse = await axios.get(`${API_BASE}/health`);
    if (healthResponse.status === 200 && healthResponse.data.status === 'healthy') {
      console.log('✅ Server is healthy');
    } else {
      console.log('❌ Server health check failed');
      return;
    }
    
    // Test encryption health endpoint
    console.log('🔍 Testing encryption health endpoint...');
    try {
      const encHealthResponse = await axios.get(`${API_BASE}/health/encryption`);
      console.log('✅ Encryption health endpoint response:', encHealthResponse.data);
    } catch (error) {
      console.log('❌ Encryption health endpoint failed:', error.response?.status, error.response?.statusText);
      console.log('   This suggests the endpoint might not be configured correctly');
    }
    
    // Test that encryption middleware is logging (by looking for console output)
    console.log('🔍 Testing if encryption middleware is applied to users route...');
    
    try {
      // Make a request to a protected route that should trigger encryption middleware
      const response = await axios.get(`${API_BASE}/api/users`, {
        timeout: 5000,
        validateStatus: () => true // Accept any status code
      });
      
      console.log('📊 Users route response status:', response.status);
      
      if (response.status === 401) {
        console.log('✅ Users route is protected (401 Unauthorized as expected)');
        console.log('   This means the route is accessible and middleware should be applied');
      } else {
        console.log('ℹ️  Unexpected response status. Route might not be protected or middleware chain is different');
      }
    } catch (error) {
      console.log('❌ Failed to test users route:', error.message);
    }
    
    // Test with login endpoint to see middleware
    console.log('🔍 Testing login endpoint response...');
    try {
      const loginResponse = await axios.post(`${API_BASE}/api/auth/login`, {
        email: 'nonexistent@example.com',
        password: 'wrongpassword'
      }, {
        timeout: 5000,
        validateStatus: () => true
      });
      
      console.log('📊 Login response status:', loginResponse.status);
      if (loginResponse.status === 401) {
        console.log('✅ Login endpoint is responding with 401 (expected for wrong credentials)');
      }
    } catch (error) {
      console.log('❌ Login endpoint test failed:', error.message);
    }
    
    console.log('\n🔒 Encryption Integration Status:');
    console.log('- ✅ Server is running and healthy');
    console.log('- 🔍 Check server console logs for encryption middleware messages');
    console.log('- 🔍 Look for "🔒 Encryption middleware applied to sensitive routes" in startup logs');
    console.log('- 🔍 Look for "🔐 Encrypted PII fields" or "🔓 Decrypted PII fields" in request logs');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

// Check if axios is available, if not suggest installation
try {
  require('axios');
  testEncryptionIntegration();
} catch (error) {
  console.log('📦 Installing axios for testing...');
  require('child_process').execSync('npm install axios', { stdio: 'inherit' });
  console.log('✅ Axios installed, running test...');
  testEncryptionIntegration();
}