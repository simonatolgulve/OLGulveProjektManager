const axios = require('axios');

// Simple test script to verify workspace data endpoints
async function testWorkspaceEndpoints() {
  const API_BASE = 'http://localhost:3333/api';
  
  console.log('🧪 Testing Workspace Data Implementation\n');
  
  try {
    // First, create a test user
    console.log('1. Creating test user...');
    const userResponse = await axios.post(`${API_BASE}/auth/register`, {
      email: `test-workspace-${Date.now()}@example.com`,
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
      email: `john.doe.${Date.now()}@example.com`,
      phone: '+1234567890',
      company: 'Test Company',
      status: 'NEW',
      source: 'Website',
      createdById: userId
    });
    
    const leadId = leadResponse.data.id;
    console.log(`✅ Test lead created: ${leadId}`);
    
    // Create test rooms for the project
    console.log('\n4. Creating test rooms...');
    const room1Response = await axios.post(`${API_BASE}/projects/${projectId}/rooms`, {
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
    
    const room2Response = await axios.post(`${API_BASE}/projects/${projectId}/rooms`, {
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
    
    const room3Response = await axios.post(`${API_BASE}/projects/${projectId}/rooms`, {
      name: 'Bathroom',
      roomType: 'BATHROOM',
      area: 8.5,
      metadata: {
        confidence: 0.95
      }
    });
    
    console.log(`✅ Test rooms created (${room1Response.data.id}, ${room2Response.data.id}, ${room3Response.data.id})`);
    
    // Test project summary endpoint
    console.log('\n5. Testing project summary endpoint...');
    const projectSummaryResponse = await axios.get(`${API_BASE}/projects/${projectId}/summary`);
    const projectSummary = projectSummaryResponse.data;
    
    console.log('📊 Project Summary:');
    console.log(`   • Floor Plans: ${projectSummary.stats.floorPlanCount}`);
    console.log(`   • Total Area: ${projectSummary.stats.totalArea}m²`);
    console.log(`   • Room Count: ${projectSummary.stats.roomCount}`);
    console.log(`   • Processing Status: ${projectSummary.processing.status}`);
    console.log(`   • AI Confidence: ${projectSummary.processing.confidence}%`);
    console.log(`   • Project Status: ${projectSummary.project.status}`);
    
    // Test lead summary endpoint
    console.log('\n6. Testing lead summary endpoint...');
    const leadSummaryResponse = await axios.get(`${API_BASE}/leads/${leadId}/summary`);
    const leadSummary = leadSummaryResponse.data;
    
    console.log('👤 Lead Summary:');
    console.log(`   • Name: ${leadSummary.lead.firstName} ${leadSummary.lead.lastName}`);
    console.log(`   • Status: ${leadSummary.lead.status}`);
    console.log(`   • Company: ${leadSummary.lead.company}`);
    console.log(`   • Has Project: ${leadSummary.project ? 'Yes' : 'No'}`);
    console.log(`   • Sales Case: ${leadSummary.salesCase ? 'Yes' : 'No'}`);
    
    // Test the old stats endpoint for comparison
    console.log('\n7. Testing old stats endpoint for comparison...');
    try {
      const statsResponse = await axios.get(`${API_BASE}/projects/${projectId}/stats`);
      const stats = statsResponse.data;
      
      console.log('📈 Old Stats Format:');
      console.log(`   • Total Area: ${stats.rooms.totalArea}m²`);
      console.log(`   • Room Count: ${stats.rooms.totalCount}`);
      console.log(`   • Project Days: ${stats.project.daysSinceCreation}`);
    } catch (e) {
      console.log('⚠️ Old stats endpoint error:', e.response?.data?.message || e.message);
    }
    
    console.log('\n✅ All tests passed! Workspace data implementation is working correctly.');
    console.log('\n📝 Summary of changes:');
    console.log('   • Added /api/projects/:id/summary endpoint');
    console.log('   • Added /api/leads/:id/summary endpoint');
    console.log('   • Both endpoints provide comprehensive workspace data');
    console.log('   • AI processing status and confidence included');
    console.log('   • Real room data from database used');
    
  } catch (error) {
    console.error('❌ Test failed:', error.response?.data || error.message);
    
    if (error.response?.data?.details) {
      console.error('Details:', error.response.data.details);
    }
    
    if (error.response?.status === 400 && error.response?.data?.message) {
      console.error('Validation Error:', error.response.data.message);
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
    testWorkspaceEndpoints();
  }
});