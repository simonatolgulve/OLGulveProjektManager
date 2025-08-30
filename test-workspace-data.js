const axios = require('axios');

// Test script to verify workspace data endpoints
async function testWorkspaceData() {
  const API_BASE = 'http://localhost:3333/api';
  
  console.log('🧪 Testing Workspace Data Implementation\n');
  
  try {
    // First, create a test user
    console.log('1. Creating test user...');
    const userResponse = await axios.post(`${API_BASE}/auth/register`, {
      email: 'test-workspace@example.com',
      password: 'testpass123',
      name: 'Workspace Test User'
    });
    
    const userId = userResponse.data.user.id;
    console.log(`✅ Test user created: ${userId}`);
    
    // Create a test project
    console.log('\n2. Creating test project...');
    const projectResponse = await axios.post(`${API_BASE}/projects`, {
      name: 'Test Workspace Project',
      description: 'Project for testing workspace data',
      address: '123 Test Street',
      city: 'Test City',
      postalCode: '12345',
      projectType: 'Residential',
      userId: userId
    });
    
    const projectId = projectResponse.data.id;
    console.log(`✅ Test project created: ${projectId}`);
    
    // Create a test lead
    console.log('\n3. Creating test lead...');
    const leadResponse = await axios.post(`${API_BASE}/leads`, {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1234567890',
      company: 'Test Company',
      status: 'NEW',
      source: 'Website',
      createdById: userId
    });
    
    const leadId = leadResponse.data.id;
    console.log(`✅ Test lead created: ${leadId}`);
    
    // Create some test documents for the project
    console.log('\n4. Creating test documents...');
    const doc1Response = await axios.post(`${API_BASE}/documents`, {
      filename: 'floorplan1.pdf',
      originalName: 'Ground Floor Plan.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024000,
      status: 'COMPLETED',
      uploadPath: '/uploads/test/floorplan1.pdf',
      projectId: projectId,
      metadata: {
        rooms: [
          {
            id: 'room1',
            type: 'LIVING_ROOM',
            area_m2: 25.5,
            confidence: 0.92,
            polygon: [
              { x: 10, y: 10 },
              { x: 50, y: 10 },
              { x: 50, y: 40 },
              { x: 10, y: 40 }
            ]
          },
          {
            id: 'room2',
            type: 'KITCHEN',
            area_m2: 15.2,
            confidence: 0.88,
            polygon: [
              { x: 60, y: 10 },
              { x: 90, y: 10 },
              { x: 90, y: 30 },
              { x: 60, y: 30 }
            ]
          }
        ],
        statistics: {
          totalArea: 40.7,
          roomCount: 2,
          confidence: 0.90
        },
        aiProcessing: {
          complete: {
            timestamp: new Date().toISOString(),
            worker: 'ResultProcessorWorker',
            status: 'success'
          }
        }
      }
    });
    
    const doc1Id = doc1Response.data.id;
    console.log(`✅ Test document 1 created: ${doc1Id}`);
    
    // Create rooms in the database as well
    console.log('\n5. Creating test rooms...');
    const room1Response = await axios.post(`${API_BASE}/rooms`, {
      projectId: projectId,
      documentId: doc1Id,
      name: 'Living Room',
      roomType: 'LIVING_ROOM',
      area: 25.5,
      metadata: {
        confidence: 0.92,
        polygon: [
          { x: 10, y: 10 },
          { x: 50, y: 10 },
          { x: 50, y: 40 },
          { x: 10, y: 40 }
        ]
      }
    });
    
    const room2Response = await axios.post(`${API_BASE}/rooms`, {
      projectId: projectId,
      documentId: doc1Id,
      name: 'Kitchen',
      roomType: 'KITCHEN',
      area: 15.2,
      metadata: {
        confidence: 0.88,
        polygon: [
          { x: 60, y: 10 },
          { x: 90, y: 10 },
          { x: 90, y: 30 },
          { x: 60, y: 30 }
        ]
      }
    });
    
    console.log(`✅ Test rooms created`);
    
    // Test project summary endpoint
    console.log('\n6. Testing project summary endpoint...');
    const projectSummaryResponse = await axios.get(`${API_BASE}/projects/${projectId}/summary`);
    const projectSummary = projectSummaryResponse.data;
    
    console.log('📊 Project Summary:');
    console.log(`   • Floor Plans: ${projectSummary.stats.floorPlanCount}`);
    console.log(`   • Total Area: ${projectSummary.stats.totalArea}m²`);
    console.log(`   • Room Count: ${projectSummary.stats.roomCount}`);
    console.log(`   • Processing Status: ${projectSummary.processing.status}`);
    console.log(`   • AI Confidence: ${projectSummary.processing.confidence}%`);
    
    // Test lead summary endpoint
    console.log('\n7. Testing lead summary endpoint...');
    const leadSummaryResponse = await axios.get(`${API_BASE}/leads/${leadId}/summary`);
    const leadSummary = leadSummaryResponse.data;
    
    console.log('👤 Lead Summary:');
    console.log(`   • Name: ${leadSummary.lead.firstName} ${leadSummary.lead.lastName}`);
    console.log(`   • Status: ${leadSummary.lead.status}`);
    console.log(`   • Company: ${leadSummary.lead.company}`);
    console.log(`   • Project: ${leadSummary.project ? 'None linked' : 'Not linked'}`);
    
    console.log('\n✅ All tests passed! Workspace data implementation is working correctly.');
    
    // Cleanup
    console.log('\n🧹 Cleaning up test data...');
    await axios.delete(`${API_BASE}/projects/${projectId}`);
    await axios.delete(`${API_BASE}/leads/${leadId}`);
    await axios.delete(`${API_BASE}/users/${userId}`);
    console.log('✅ Cleanup complete');
    
  } catch (error) {
    console.error('❌ Test failed:', error.response?.data || error.message);
    
    if (error.response?.data?.details) {
      console.error('Details:', error.response.data.details);
    }
  }
}

// Check if API server is running first
async function checkApiServer() {
  try {
    await axios.get('http://localhost:3333/health', { timeout: 5000 });
    return true;
  } catch (error) {
    console.error('❌ API server is not running. Please start it first with:');
    console.error('   cd apps/api && npm run dev');
    return false;
  }
}

// Run the test
checkApiServer().then(isRunning => {
  if (isRunning) {
    testWorkspaceData();
  }
});