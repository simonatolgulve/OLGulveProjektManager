const fetch = require('node-fetch');

async function testAPIs() {
  console.log('Testing API endpoints directly...\n');
  
  // Test 1: Backend API directly
  console.log('1. Testing backend API on port 3001:');
  try {
    const res = await fetch('http://localhost:3001/api/projects');
    const data = await res.json();
    console.log('   Status:', res.status);
    console.log('   Projects count:', data.items ? data.items.length : 'No items field');
    if (data.items && data.items.length > 0) {
      console.log('   First project:', data.items[0].name);
    }
  } catch (e) {
    console.log('   Error:', e.message);
  }
  
  // Test 2: Frontend proxy
  console.log('\n2. Testing frontend proxy on port 3004:');
  try {
    const res = await fetch('http://localhost:3004/api/proxy/projects');
    const data = await res.json();
    console.log('   Status:', res.status);
    console.log('   Response:', JSON.stringify(data, null, 2).substring(0, 200));
  } catch (e) {
    console.log('   Error:', e.message);
  }
  
  // Test 3: Floor codes for known project
  console.log('\n3. Testing floor codes for test-project-1:');
  try {
    const res = await fetch('http://localhost:3001/api/floor-codes/projects/test-project-1');
    const data = await res.json();
    console.log('   Status:', res.status);
    console.log('   Floor codes count:', Array.isArray(data) ? data.length : 'Not an array');
    if (Array.isArray(data) && data.length > 0) {
      console.log('   First floor code:', data[0].name);
    }
  } catch (e) {
    console.log('   Error:', e.message);
  }
  
  // Test 4: Leads API
  console.log('\n4. Testing leads API:');
  try {
    const res = await fetch('http://localhost:3001/api/leads');
    const data = await res.json();
    console.log('   Status:', res.status);
    console.log('   Leads count:', data.items ? data.items.length : (Array.isArray(data) ? data.length : 'Unknown'));
  } catch (e) {
    console.log('   Error:', e.message);
  }
}

testAPIs().then(() => console.log('\n✅ Test complete'));
