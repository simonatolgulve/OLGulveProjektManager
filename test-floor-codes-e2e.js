const axios = require('axios');

const API_URL = 'http://localhost:3001/api';
const TEST_USER = {
  email: 'admin@olgulve.test',
  password: 'Admin123!@#'
};

let authToken = null;
let testProjectId = null;
let testFloorCodeId = null;

// Color codes for output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function log(message, type = 'info') {
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  const prefix = {
    info: `${colors.cyan}[INFO]${colors.reset}`,
    success: `${colors.green}[✓]${colors.reset}`,
    error: `${colors.red}[✗]${colors.reset}`,
    test: `${colors.blue}[TEST]${colors.reset}`,
    warning: `${colors.yellow}[!]${colors.reset}`
  };
  console.log(`${timestamp} ${prefix[type]} ${message}`);
}

async function authenticate() {
  try {
    log('Authenticating...', 'test');
    const response = await axios.post(`${API_URL}/auth/signin`, TEST_USER);
    authToken = response.data.token;
    log('Authentication successful', 'success');
    return true;
  } catch (error) {
    log(`Authentication failed: ${error.message}`, 'error');
    return false;
  }
}

async function getProjects() {
  try {
    log('Fetching projects...', 'test');
    const response = await axios.get(`${API_URL}/projects`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    if (response.data && response.data.length > 0) {
      testProjectId = response.data[0].id;
      log(`Found ${response.data.length} projects, using: ${response.data[0].name}`, 'success');
      return true;
    } else {
      // Create a test project
      log('No projects found, creating test project...', 'warning');
      const createResponse = await axios.post(`${API_URL}/projects`, {
        name: 'Test Flooring Project',
        description: 'E2E test project for floor codes',
        address: 'Test Address 123',
        city: 'Copenhagen',
        postalCode: '2100',
        status: 'PLANNING'
      }, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      testProjectId = createResponse.data.id;
      log('Test project created', 'success');
      return true;
    }
  } catch (error) {
    log(`Failed to get/create project: ${error.message}`, 'error');
    return false;
  }
}

async function testFloorCodeCRUD() {
  log('\n=== Testing Floor Code CRUD Operations ===', 'test');
  
  try {
    // 1. Create floor code
    log('Creating new floor code...', 'test');
    const createResponse = await axios.post(`${API_URL}/floor-codes`, {
      projectId: testProjectId,
      arkNumber: 'Ark 1',
      code: 'TEST001',
      name: 'Test Badeværelse Epoxy',
      location: 'Badeværelse',
      category: 'SMALL_ROOM',
      templateType: 'EPOXY',
      totalSquareMeters: 125.5,
      averageRoomSize: 12.55,
      numberOfRooms: 10,
      squareMetersPerHour: 18
    }, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    testFloorCodeId = createResponse.data.id;
    log(`Floor code created with ID: ${testFloorCodeId}`, 'success');
    
    // Verify components were auto-created from template
    if (createResponse.data.components && createResponse.data.components.length > 0) {
      log(`Template components auto-created: ${createResponse.data.components.length} components`, 'success');
    } else {
      log('Warning: No template components created', 'warning');
    }
    
    // 2. Get floor code details
    log('Fetching floor code details...', 'test');
    const getResponse = await axios.get(`${API_URL}/floor-codes/${testFloorCodeId}`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    if (getResponse.data.id === testFloorCodeId) {
      log('Floor code retrieved successfully', 'success');
      log(`  - Total m²: ${getResponse.data.totalSquareMeters}`, 'info');
      log(`  - Price per m²: ${getResponse.data.pricePerSquareMeter || 0} DKK`, 'info');
      log(`  - Total price: ${getResponse.data.totalPrice || 0} DKK`, 'info');
    }
    
    // 3. Update floor code
    log('Updating floor code...', 'test');
    const updateResponse = await axios.put(`${API_URL}/floor-codes/${testFloorCodeId}`, {
      arkNumber: 'Ark 1',
      code: 'TEST001-UPD',
      name: 'Updated Test Floor',
      location: 'Badeværelse',
      category: 'STANDARD_ROOM',
      templateType: 'EPOXY',
      totalSquareMeters: 150,
      averageRoomSize: 15,
      numberOfRooms: 10,
      squareMetersPerHour: 20,
      status: 'ACTIVE'
    }, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    if (updateResponse.data.code === 'TEST001-UPD') {
      log('Floor code updated successfully', 'success');
    }
    
    // 4. List all floor codes for project
    log('Listing project floor codes...', 'test');
    const listResponse = await axios.get(`${API_URL}/floor-codes/projects/${testProjectId}`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    log(`Found ${listResponse.data.length} floor codes for project`, 'success');
    
    return true;
  } catch (error) {
    log(`Floor code CRUD test failed: ${error.message}`, 'error');
    if (error.response?.data) {
      log(`Server response: ${JSON.stringify(error.response.data)}`, 'error');
    }
    return false;
  }
}

async function testComponentManagement() {
  log('\n=== Testing Component Management ===', 'test');
  
  if (!testFloorCodeId) {
    log('No floor code ID available, skipping component tests', 'warning');
    return false;
  }
  
  try {
    // 1. Add component
    log('Adding new component...', 'test');
    const addResponse = await axios.post(`${API_URL}/floor-codes/${testFloorCodeId}/components`, {
      type: 'FLYDESMORTEL',
      customProduct: 'CM920 Special',
      thickness: 25,
      quantity: 300,
      unit: 'kg',
      unitPrice: 125,
      stackOrder: 10
    }, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    
    const componentId = addResponse.data.id;
    log(`Component added with ID: ${componentId}`, 'success');
    log(`  - Total price: ${addResponse.data.totalPrice} DKK`, 'info');
    
    // 2. Update component
    log('Updating component...', 'test');
    const updateResponse = await axios.put(
      `${API_URL}/floor-codes/${testFloorCodeId}/components/${componentId}`,
      {
        quantity: 350,
        unitPrice: 130
      },
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    
    if (updateResponse.data.quantity === 350) {
      log('Component updated successfully', 'success');
      log(`  - New total price: ${updateResponse.data.totalPrice} DKK`, 'info');
    }
    
    // 3. Delete component
    log('Deleting component...', 'test');
    await axios.delete(
      `${API_URL}/floor-codes/${testFloorCodeId}/components/${componentId}`,
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    log('Component deleted successfully', 'success');
    
    return true;
  } catch (error) {
    log(`Component management test failed: ${error.message}`, 'error');
    return false;
  }
}

async function testAdditionalItems() {
  log('\n=== Testing Additional Items ===', 'test');
  
  if (!testFloorCodeId) {
    log('No floor code ID available, skipping additional items tests', 'warning');
    return false;
  }
  
  try {
    // 1. Add additional item
    log('Adding additional item (pump rental)...', 'test');
    const addResponse = await axios.post(
      `${API_URL}/floor-codes/${testFloorCodeId}/additional-items`,
      {
        name: 'Pumpetillæg 5-8 ton',
        description: 'Pumpe leje for projekt',
        quantity: 1,
        unit: 'stk',
        unitPrice: 5000
      },
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    
    const itemId = addResponse.data.id;
    log(`Additional item added with ID: ${itemId}`, 'success');
    log(`  - Total price: ${addResponse.data.totalPrice} DKK`, 'info');
    
    // 2. Update additional item
    log('Updating additional item...', 'test');
    const updateResponse = await axios.put(
      `${API_URL}/floor-codes/${testFloorCodeId}/additional-items/${itemId}`,
      {
        quantity: 2,
        unitPrice: 4500
      },
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    
    if (updateResponse.data.totalPrice === 9000) {
      log('Additional item updated successfully', 'success');
    }
    
    // 3. Delete additional item
    log('Deleting additional item...', 'test');
    await axios.delete(
      `${API_URL}/floor-codes/${testFloorCodeId}/additional-items/${itemId}`,
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    log('Additional item deleted successfully', 'success');
    
    return true;
  } catch (error) {
    log(`Additional items test failed: ${error.message}`, 'error');
    return false;
  }
}

async function testBulkImportFromAI() {
  log('\n=== Testing Bulk Import from AI Analysis ===', 'test');
  
  try {
    log('Simulating AI analysis results...', 'test');
    const aiResults = [
      {
        floorType: 'Køkken Opretning',
        location: 'Køkken',
        totalSquareMeters: 85.3,
        averageRoomSize: 28.43,
        numberOfRooms: 3,
        roomDetails: [],
        confidence: 0.88,
        arkNumber: 2
      },
      {
        floorType: 'Stue Isolering',
        location: 'Stue/Opholdsstue',
        totalSquareMeters: 245.8,
        averageRoomSize: 35.11,
        numberOfRooms: 7,
        roomDetails: [],
        confidence: 0.85,
        arkNumber: 3
      }
    ];
    
    log('Bulk creating floor codes from AI analysis...', 'test');
    const response = await axios.post(
      `${API_URL}/floor-codes/projects/${testProjectId}/bulk-create`,
      { aiAnalysisResults: aiResults },
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    
    if (response.data && response.data.length === 2) {
      log(`Bulk import successful: ${response.data.length} floor codes created`, 'success');
      response.data.forEach(fc => {
        log(`  - ${fc.name}: ${fc.totalSquareMeters} m², ${fc.components.length} components`, 'info');
      });
    }
    
    return true;
  } catch (error) {
    log(`Bulk import test failed: ${error.message}`, 'error');
    return false;
  }
}

async function testPricingCalculation() {
  log('\n=== Testing Pricing Calculation ===', 'test');
  
  if (!testFloorCodeId) {
    log('No floor code ID available, skipping pricing tests', 'warning');
    return false;
  }
  
  try {
    log('Triggering price calculation...', 'test');
    const response = await axios.post(
      `${API_URL}/floor-codes/${testFloorCodeId}/calculate`,
      {},
      {
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    
    const fc = response.data;
    log('Pricing calculation completed', 'success');
    log(`  - Material cost: ${fc.materialCost} DKK`, 'info');
    log(`  - Labor cost: ${fc.laborCost} DKK`, 'info');
    log(`  - DB amount (${fc.dbPercentage}%): ${fc.dbAmount} DKK`, 'info');
    log(`  - Total price: ${fc.totalPrice} DKK`, 'info');
    log(`  - Price per m²: ${fc.pricePerSquareMeter} DKK`, 'info');
    
    // Verify DB calculation
    const expectedDB = (fc.materialCost + fc.laborCost) * (fc.dbPercentage / 100);
    const dbDiff = Math.abs(fc.dbAmount - expectedDB);
    if (dbDiff < 0.01) {
      log('DB calculation verified correctly', 'success');
    } else {
      log(`DB calculation mismatch: expected ${expectedDB}, got ${fc.dbAmount}`, 'warning');
    }
    
    return true;
  } catch (error) {
    log(`Pricing calculation test failed: ${error.message}`, 'error');
    return false;
  }
}

async function cleanup() {
  log('\n=== Cleaning up test data ===', 'test');
  
  try {
    if (testFloorCodeId) {
      log('Deleting test floor code...', 'test');
      await axios.delete(`${API_URL}/floor-codes/${testFloorCodeId}`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      log('Test floor code deleted', 'success');
    }
    
    // Get all floor codes for the project and clean up test data
    if (testProjectId) {
      const response = await axios.get(`${API_URL}/floor-codes/projects/${testProjectId}`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      
      const testCodes = response.data.filter(fc => 
        fc.code?.startsWith('TEST') || 
        fc.name?.includes('Test') ||
        fc.location?.includes('Test')
      );
      
      for (const fc of testCodes) {
        await axios.delete(`${API_URL}/floor-codes/${fc.id}`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        log(`Cleaned up floor code: ${fc.code}`, 'info');
      }
    }
    
    return true;
  } catch (error) {
    log(`Cleanup failed: ${error.message}`, 'warning');
    return false;
  }
}

async function runTests() {
  console.log(`
${colors.bright}${colors.blue}========================================
   FLOOR CODE SYSTEM E2E TEST SUITE
========================================${colors.reset}
`);
  
  const tests = [
    { name: 'Authentication', fn: authenticate },
    { name: 'Project Setup', fn: getProjects },
    { name: 'Floor Code CRUD', fn: testFloorCodeCRUD },
    { name: 'Component Management', fn: testComponentManagement },
    { name: 'Additional Items', fn: testAdditionalItems },
    { name: 'Bulk Import from AI', fn: testBulkImportFromAI },
    { name: 'Pricing Calculation', fn: testPricingCalculation },
    { name: 'Cleanup', fn: cleanup }
  ];
  
  let passed = 0;
  let failed = 0;
  
  for (const test of tests) {
    try {
      const result = await test.fn();
      if (result) {
        passed++;
      } else {
        failed++;
      }
    } catch (error) {
      log(`Test "${test.name}" threw exception: ${error.message}`, 'error');
      failed++;
    }
  }
  
  console.log(`
${colors.bright}========================================
   TEST RESULTS
========================================${colors.reset}
${colors.green}✓ Passed: ${passed}${colors.reset}
${colors.red}✗ Failed: ${failed}${colors.reset}
${colors.bright}Total: ${passed + failed}${colors.reset}

${failed === 0 ? 
  `${colors.green}${colors.bright}ALL TESTS PASSED! 🎉${colors.reset}` : 
  `${colors.red}${colors.bright}SOME TESTS FAILED${colors.reset}`}
`);
  
  process.exit(failed === 0 ? 0 : 1);
}

// Run the tests
runTests().catch(error => {
  log(`Fatal error: ${error.message}`, 'error');
  process.exit(1);
});