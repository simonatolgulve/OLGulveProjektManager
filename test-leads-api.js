#!/usr/bin/env node

// Simple manual test script for the Leads API
const fetch = require('node-fetch');

const API_BASE = 'http://localhost:3333/api';

async function testLeadsAPI() {
  console.log('🧪 Testing Leads API Implementation\n');
  
  try {
    // Test 1: Health check
    console.log('1. Testing health endpoint...');
    const healthResponse = await fetch(`${API_BASE}/health`);
    const healthData = await healthResponse.json();
    console.log('✅ Health check:', healthData.status);
    
    // Test 2: Create a new lead
    console.log('\n2. Creating a new lead...');
    const newLead = {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
      phone: '+45 12345678',
      company: 'Test Company'
    };
    
    const createResponse = await fetch(`${API_BASE}/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newLead)
    });
    
    if (createResponse.ok) {
      const createdLead = await createResponse.json();
      console.log('✅ Lead created:', { id: createdLead.id, status: createdLead.status });
      
      // Test 3: Get the specific lead
      console.log('\n3. Getting specific lead...');
      const getResponse = await fetch(`${API_BASE}/leads/${createdLead.id}`);
      if (getResponse.ok) {
        const fetchedLead = await getResponse.json();
        console.log('✅ Lead fetched:', { 
          name: `${fetchedLead.firstName} ${fetchedLead.lastName}`,
          status: fetchedLead.status 
        });
      } else {
        console.log('❌ Failed to fetch lead:', getResponse.status);
      }
      
      // Test 4: Update lead status
      console.log('\n4. Updating lead status...');
      const updateResponse = await fetch(`${API_BASE}/leads/${createdLead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'contacted' })
      });
      
      if (updateResponse.ok) {
        const updatedLead = await updateResponse.json();
        console.log('✅ Lead updated:', { status: updatedLead.status });
      } else {
        console.log('❌ Failed to update lead:', updateResponse.status);
      }
      
      // Test 5: Try invalid status transition
      console.log('\n5. Testing invalid status transition...');
      const invalidResponse = await fetch(`${API_BASE}/leads/${createdLead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed-won' })
      });
      
      if (invalidResponse.status === 400) {
        console.log('✅ Invalid transition correctly rejected');
      } else {
        console.log('❌ Invalid transition should have been rejected');
      }
      
    } else {
      console.log('❌ Failed to create lead:', createResponse.status);
      const error = await createResponse.json();
      console.log('Error:', error);
    }
    
    // Test 6: Get status transitions
    console.log('\n6. Getting status transitions...');
    const transitionsResponse = await fetch(`${API_BASE}/leads/status-transitions`);
    if (transitionsResponse.ok) {
      const transitions = await transitionsResponse.json();
      console.log('✅ Status transitions:', Object.keys(transitions.transitions).length, 'states');
    } else {
      console.log('❌ Failed to get transitions:', transitionsResponse.status);
    }
    
    // Test 7: List leads
    console.log('\n7. Listing leads...');
    const listResponse = await fetch(`${API_BASE}/leads?page=1&limit=10`);
    if (listResponse.ok) {
      const listData = await listResponse.json();
      console.log('✅ Leads listed:', { total: listData.total, count: listData.leads.length });
    } else {
      console.log('❌ Failed to list leads:', listResponse.status);
    }
    
    console.log('\n🎉 Epic 1 Implementation Test Complete!');
    
  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
    console.log('\n💡 Make sure the API server is running: npm run api:dev');
  }
}

// Run the test if called directly
if (require.main === module) {
  testLeadsAPI();
}

module.exports = { testLeadsAPI };