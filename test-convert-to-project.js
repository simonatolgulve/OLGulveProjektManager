#!/usr/bin/env node

/**
 * Test script for convert to project functionality
 */

const fetch = require('node-fetch');

async function testConvertToProject() {
  console.log('Testing Convert to Project functionality...\n');
  
  // Test backend API directly
  console.log('1. Testing backend API directly at http://localhost:3001');
  try {
    // Test sales case conversion endpoint
    const backendResponse = await fetch('http://localhost:3001/api/sales-cases/1/convert-to-project', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-ID': 'test-user',
        'X-User-Email': 'test@example.com'
      },
      body: JSON.stringify({
        projectName: 'Test Project',
        projectDescription: 'Test conversion',
        preserveSalesCaseData: true
      })
    });
    
    console.log(`Backend response status: ${backendResponse.status}`);
    const backendData = await backendResponse.json();
    console.log('Backend response:', JSON.stringify(backendData, null, 2));
  } catch (error) {
    console.error('Backend test failed:', error.message);
  }
  
  console.log('\n2. Testing Next.js proxy route at http://localhost:3000');
  try {
    // Test Next.js proxy route
    const proxyResponse = await fetch('http://localhost:3000/api/proxy/sales-cases/1/convert-to-project', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        projectName: 'Test Project via Proxy',
        projectDescription: 'Test conversion via proxy',
        preserveSalesCaseData: true
      })
    });
    
    console.log(`Proxy response status: ${proxyResponse.status}`);
    const proxyData = await proxyResponse.json();
    console.log('Proxy response:', JSON.stringify(proxyData, null, 2));
  } catch (error) {
    console.error('Proxy test failed:', error.message);
  }
  
  // Test lead conversion endpoint
  console.log('\n3. Testing lead conversion endpoint');
  try {
    const leadResponse = await fetch('http://localhost:3000/api/proxy/leads/1/convert-to-project', {
      method: 'POST', 
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        createSalesCase: true,
        projectName: 'Lead to Project Test',
        projectDescription: 'Converting lead to project'
      })
    });
    
    console.log(`Lead proxy response status: ${leadResponse.status}`);
    const leadData = await leadResponse.json();
    console.log('Lead proxy response:', JSON.stringify(leadData, null, 2));
  } catch (error) {
    console.error('Lead conversion test failed:', error.message);
  }
  
  console.log('\nTest complete!');
}

testConvertToProject().catch(console.error);