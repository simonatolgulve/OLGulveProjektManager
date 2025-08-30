#!/usr/bin/env node

/**
 * Comprehensive Test Suite for Lead Management API
 * Tests all CRUD operations and business logic
 */

const API_BASE_URL = 'http://localhost:3333/api';

// Test data
const testLead = {
  firstName: 'John',
  lastName: 'Doe',
  email: `john.doe.test.${Date.now()}@example.com`,
  phone: '+45 12 34 56 78',
  company: 'Test Company',
  source: 'website',
  notes: 'Test lead for API validation'
};

const updateData = {
  firstName: 'Jane',
  company: 'Updated Company',
  notes: 'Updated notes'
};

// Test counter
let tests = 0;
let passed = 0;

function test(name, condition, message = '') {
  tests++;
  if (condition) {
    console.log(`✅ ${name}: PASS`);
    passed++;
  } else {
    console.log(`❌ ${name}: FAIL${message ? ' - ' + message : ''}`);
  }
}

function log(message) {
  console.log(`📝 ${message}`);
}

async function makeRequest(url, options = {}) {
  try {
    const response = await fetch(`${API_BASE_URL}${url}`, {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    });

    const data = response.ok ? await response.json() : null;
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      data
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      statusText: error.message,
      data: null
    };
  }
}

async function runTests() {
  console.log('🚀 Starting Lead API Complete Test Suite\n');
  
  let leadId = null;
  
  // Test 1: Create Lead (POST /api/leads)
  log('Testing CREATE lead...');
  const createResponse = await makeRequest('/leads', {
    method: 'POST',
    body: JSON.stringify(testLead),
  });
  
  test('CREATE lead - Status 201', createResponse.status === 201);
  test('CREATE lead - Returns lead object', createResponse.data && createResponse.data.id);
  test('CREATE lead - Email matches', createResponse.data?.email === testLead.email);
  test('CREATE lead - Default status NEW', createResponse.data?.status === 'NEW');
  
  if (createResponse.data?.id) {
    leadId = createResponse.data.id;
    log(`Created lead with ID: ${leadId}`);
  }
  
  // Test 2: Get Single Lead (GET /api/leads/:id)
  if (leadId) {
    log('Testing GET single lead...');
    const getResponse = await makeRequest(`/leads/${leadId}`);
    
    test('GET lead - Status 200', getResponse.status === 200);
    test('GET lead - Returns correct lead', getResponse.data?.id === leadId);
    test('GET lead - Contains all fields', 
      getResponse.data?.firstName && 
      getResponse.data?.lastName && 
      getResponse.data?.email
    );
  }
  
  // Test 3: Get Leads List (GET /api/leads)
  log('Testing GET leads list...');
  const listResponse = await makeRequest('/leads?limit=5');
  
  test('LIST leads - Status 200', listResponse.status === 200);
  test('LIST leads - Returns array', Array.isArray(listResponse.data?.leads));
  test('LIST leads - Has pagination', 
    typeof listResponse.data?.total === 'number' &&
    typeof listResponse.data?.page === 'number'
  );
  
  // Test 4: Update Lead (PUT /api/leads/:id)
  if (leadId) {
    log('Testing UPDATE lead...');
    const updateResponse = await makeRequest(`/leads/${leadId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData),
    });
    
    test('UPDATE lead - Status 200', updateResponse.status === 200);
    test('UPDATE lead - Returns updated data', 
      updateResponse.data?.firstName === updateData.firstName
    );
    test('UPDATE lead - Preserves unchanged fields', 
      updateResponse.data?.email === testLead.email
    );
  }
  
  // Test 5: Status Transition Validation
  if (leadId) {
    log('Testing status transition validation...');
    
    // Valid transition: NEW -> CONTACTED
    const validTransition = await makeRequest(`/leads/${leadId}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'CONTACTED' }),
    });
    
    test('Valid status transition - Status 200', validTransition.status === 200);
    test('Valid status transition - Status updated', 
      validTransition.data?.status === 'CONTACTED'
    );
    
    // Invalid transition: CONTACTED -> CLOSED_WON (skips steps)
    const invalidTransition = await makeRequest(`/leads/${leadId}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'CLOSED_WON' }),
    });
    
    test('Invalid status transition - Status 400', invalidTransition.status === 400);
  }
  
  // Test 6: Get Status Transitions
  log('Testing status transitions endpoint...');
  const transitionsResponse = await makeRequest('/leads/status-transitions');
  
  test('Status transitions - Status 200', transitionsResponse.status === 200);
  test('Status transitions - Contains transitions', 
    transitionsResponse.data?.transitions && 
    typeof transitionsResponse.data.transitions === 'object'
  );
  
  // Test 7: Get Lead Summary
  if (leadId) {
    log('Testing lead summary endpoint...');
    const summaryResponse = await makeRequest(`/leads/${leadId}/summary`);
    
    test('Lead summary - Status 200', summaryResponse.status === 200);
    test('Lead summary - Contains lead data', summaryResponse.data?.lead);
    test('Lead summary - Contains processing info', 
      summaryResponse.data?.processing !== undefined
    );
  }
  
  // Test 8: Validation Tests
  log('Testing validation...');
  
  // Missing required fields
  const invalidCreate = await makeRequest('/leads', {
    method: 'POST',
    body: JSON.stringify({ firstName: 'Test' }), // Missing lastName and email
  });
  
  test('Validation - Missing required fields', invalidCreate.status === 400);
  
  // Invalid email
  const invalidEmail = await makeRequest('/leads', {
    method: 'POST',
    body: JSON.stringify({
      firstName: 'Test',
      lastName: 'User',
      email: 'invalid-email'
    }),
  });
  
  test('Validation - Invalid email format', invalidEmail.status === 400);
  
  // Test 9: Error Handling
  log('Testing error handling...');
  
  // Non-existent lead
  const notFoundResponse = await makeRequest('/leads/non-existent-id');
  test('Error handling - Lead not found', notFoundResponse.status === 404);
  
  // Test 10: Delete Lead (DELETE /api/leads/:id)
  if (leadId) {
    log('Testing DELETE lead...');
    
    // First test: Try to delete non-existent lead
    const deleteNotFound = await makeRequest('/leads/non-existent-id', {
      method: 'DELETE'
    });
    test('DELETE non-existent lead - Status 404', deleteNotFound.status === 404);
    
    // Create a second lead for deletion testing
    const deleteTestLead = {
      ...testLead,
      email: `delete.test.${Date.now()}@example.com`
    };
    
    const createForDelete = await makeRequest('/leads', {
      method: 'POST',
      body: JSON.stringify(deleteTestLead),
    });
    
    if (createForDelete.data?.id) {
      const deleteId = createForDelete.data.id;
      log(`Created lead for deletion testing: ${deleteId}`);
      
      // Delete the lead
      const deleteResponse = await makeRequest(`/leads/${deleteId}`, {
        method: 'DELETE'
      });
      
      test('DELETE lead - Status 200', deleteResponse.status === 200);
      test('DELETE lead - Success message', 
        deleteResponse.data?.message && 
        deleteResponse.data?.deletedLead
      );
      
      // Verify lead is deleted
      const verifyDeleted = await makeRequest(`/leads/${deleteId}`);
      test('DELETE verification - Lead not found', verifyDeleted.status === 404);
    }
  }
  
  // Cleanup: Delete the main test lead
  if (leadId) {
    log('Cleaning up test lead...');
    await makeRequest(`/leads/${leadId}`, { method: 'DELETE' });
  }
  
  // Summary
  console.log('\n📊 Test Summary');
  console.log('================');
  console.log(`Total tests: ${tests}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${tests - passed}`);
  console.log(`Success rate: ${((passed / tests) * 100).toFixed(1)}%`);
  
  if (passed === tests) {
    console.log('\n🎉 All tests passed! Lead API is working correctly.');
    process.exit(0);
  } else {
    console.log('\n⚠️ Some tests failed. Please check the API implementation.');
    process.exit(1);
  }
}

// Run the tests
if (require.main === module) {
  runTests().catch(error => {
    console.error('❌ Test suite failed:', error);
    process.exit(1);
  });
}

module.exports = { runTests };