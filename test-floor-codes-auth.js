#!/usr/bin/env node

/**
 * Test script for floor codes API endpoints with authentication
 * Tests Danish-specific estimation system with VAT calculations
 */

const API_BASE = 'http://localhost:3333/api';

// Test credentials
const testUser = {
  email: 'test@olgulve.dk',
  password: 'Test123456!'
};

// Test data
const testFloorCode = {
  code: 'FC001',
  name: 'Gulvafslibning - Stue',
  description: 'Afslibning og lakering af gulv i stue',
  area: 45.5,
  roomType: 'Stue',
  priority: 'MEDIUM',
  notes: 'Egetræsgulv, 3 lag lak'
};

const testComponents = [
  {
    quantity: 45.5,
    unitPrice: 125,
    discount: 0,
    notes: 'Gulvafslibning per m²',
    isCustom: false,
    customName: 'Afslibning',
    customUnit: 'm²'
  },
  {
    quantity: 45.5,
    unitPrice: 85,
    discount: 0.05, // 5% discount
    notes: 'Lakering 3 lag',
    isCustom: false,
    customName: 'Lakering',
    customUnit: 'm²'
  },
  {
    quantity: 15,
    unitPrice: 250,
    discount: 0,
    notes: 'Kantslibning',
    isCustom: true,
    customName: 'Kantslibning',
    customUnit: 'lm'
  }
];

async function getAuthToken() {
  console.log('🔐 Authenticating...');
  
  try {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(testUser)
    });

    if (response.ok) {
      const data = await response.json();
      console.log('✅ Authentication successful');
      return data.token || data.accessToken;
    } else {
      console.log('⚠️ Authentication failed, continuing without auth');
      return null;
    }
  } catch (error) {
    console.log('⚠️ Auth endpoint not available, testing without authentication');
    return null;
  }
}

async function getOrCreateProject(token) {
  console.log('📁 Getting or creating test project...');
  
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` })
  };

  // First try to get existing projects
  try {
    const listResponse = await fetch(`${API_BASE}/projects`, {
      headers
    });

    if (listResponse.ok) {
      const data = await listResponse.json();
      if (data.projects && data.projects.length > 0) {
        console.log('✅ Using existing project:', data.projects[0].name);
        return data.projects[0].id;
      }
    }
  } catch (error) {
    console.log('⚠️ Could not list projects');
  }

  // Create a new project
  try {
    const createResponse = await fetch(`${API_BASE}/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Test Projekt København',
        address: 'Nørregade 123',
        city: 'København',
        postalCode: '1165',
        status: 'ACTIVE'
      })
    });

    if (createResponse.ok) {
      const project = await createResponse.json();
      console.log('✅ Created new project:', project.name);
      return project.id;
    }
  } catch (error) {
    console.log('⚠️ Could not create project');
  }

  // Use a dummy project ID as fallback
  console.log('⚠️ Using dummy project ID');
  return 'test-project-' + Date.now();
}

async function testFloorCodesAPI() {
  console.log('🧪 Testing Floor Codes API with Danish VAT (25%)');
  console.log('================================================\n');

  const token = await getAuthToken();
  const projectId = await getOrCreateProject(token);
  
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` })
  };

  let createdFloorCodeId = null;

  try {
    // Test 1: Create floor code
    console.log('\n1️⃣ Testing: Create Floor Code');
    const createResponse = await fetch(`${API_BASE}/floor-codes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...testFloorCode,
        projectId
      })
    });

    if (createResponse.ok) {
      const created = await createResponse.json();
      createdFloorCodeId = created.id;
      console.log('✅ Floor code created:', created.code);
      console.log('   ID:', created.id);
      console.log('   Status:', created.status);
      console.log('   Priority:', created.priority);
      
      // Test 2: Add components
      console.log('\n2️⃣ Testing: Add Components to Floor Code');
      const componentsResponse = await fetch(`${API_BASE}/floor-codes/${created.id}/components`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          components: testComponents
        })
      });

      if (componentsResponse.ok) {
        const updated = await componentsResponse.json();
        console.log('✅ Components added successfully');
        console.log('   Component count:', updated.components?.length || 0);
      } else {
        console.log('❌ Failed to add components:', componentsResponse.status);
        const error = await componentsResponse.text();
        console.log('   Error:', error);
      }

      // Test 3: Calculate with labor
      console.log('\n3️⃣ Testing: Calculate with Labor Cost');
      const calcResponse = await fetch(`${API_BASE}/floor-codes/${created.id}/calculate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          includeLabor: true,
          laborRate: 450 // DKK per hour
        })
      });

      if (calcResponse.ok) {
        const calculation = await calcResponse.json();
        const calc = calculation.calculation;
        console.log('✅ Calculation completed:');
        console.log('   Material Cost: DKK', calc?.materialCost?.toFixed(2) || '0.00');
        console.log('   Labor Cost: DKK', calc?.laborCost?.toFixed(2) || '0.00');
        console.log('   Overhead (15%): DKK', calc?.overheadCost?.toFixed(2) || '0.00');
        console.log('   Profit Margin (20%): DKK', calc?.profitMargin?.toFixed(2) || '0.00');
        console.log('   Subtotal: DKK', calc?.subtotal?.toFixed(2) || '0.00');
        console.log('   VAT (25%): DKK', calc?.taxAmount?.toFixed(2) || '0.00');
        console.log('   Total Amount: DKK', calc?.totalAmount?.toFixed(2) || '0.00');
        
        // Calculate price per m²
        if (calc?.totalAmount && testFloorCode.area) {
          const pricePerM2 = calc.totalAmount / testFloorCode.area;
          console.log('   Price per m²: DKK', pricePerM2.toFixed(2));
        }
      } else {
        console.log('❌ Calculation failed:', calcResponse.status);
        const error = await calcResponse.text();
        console.log('   Error:', error);
      }

    } else {
      console.log('❌ Failed to create floor code:', createResponse.status);
      const error = await createResponse.text();
      console.log('   Error:', error);
    }

    // Test 4: Bulk operations
    console.log('\n4️⃣ Testing: Bulk Create Floor Codes');
    const bulkFloorCodes = [
      {
        code: 'FC002',
        name: 'Gulvafslibning - Soveværelse',
        description: 'Afslibning og lakering af soveværelse',
        area: 25,
        roomType: 'Soveværelse',
        priority: 'MEDIUM'
      },
      {
        code: 'FC003',
        name: 'Gulvafslibning - Kontor',
        description: 'Afslibning og lakering af kontor',
        area: 18,
        roomType: 'Kontor',
        priority: 'LOW'
      }
    ];

    const bulkResponse = await fetch(`${API_BASE}/floor-codes/bulk-create`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId,
        floorCodes: bulkFloorCodes
      })
    });

    if (bulkResponse.ok) {
      const bulkCreated = await bulkResponse.json();
      console.log('✅ Bulk creation successful:');
      console.log('   Created floor codes:', bulkCreated.floorCodes?.length || 0);
      
      if (bulkCreated.floorCodes?.length > 0) {
        const floorCodeIds = bulkCreated.floorCodes.map(fc => fc.id);
        
        // Test bulk calculate
        console.log('\n5️⃣ Testing: Bulk Calculate');
        const bulkCalcResponse = await fetch(`${API_BASE}/floor-codes/bulk-calculate`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            floorCodeIds: [createdFloorCodeId, ...floorCodeIds].filter(Boolean),
            includeLabor: true,
            laborRate: 450
          })
        });

        if (bulkCalcResponse.ok) {
          const bulkCalc = await bulkCalcResponse.json();
          console.log('✅ Bulk calculation successful:');
          console.log('   Calculations completed:', bulkCalc.calculations?.length || 0);
        } else {
          console.log('❌ Bulk calculation failed:', bulkCalcResponse.status);
        }
      }
    } else {
      console.log('❌ Bulk creation failed:', bulkResponse.status);
      const error = await bulkResponse.text();
      console.log('   Error:', error);
    }

    // Test 6: Get all floor codes for project
    console.log('\n6️⃣ Testing: Get All Floor Codes for Project');
    const listResponse = await fetch(`${API_BASE}/floor-codes/project/${projectId}`, {
      headers
    });
    
    if (listResponse.ok) {
      const list = await listResponse.json();
      console.log('✅ Floor codes retrieved:');
      console.log('   Total count:', list.floorCodes?.length || 0);
      if (list.floorCodes?.length > 0) {
        let totalAmount = 0;
        list.floorCodes.forEach(fc => {
          console.log(`   - ${fc.code}: ${fc.name} (${fc.area || 0} m²)`);
          if (fc.calculations && fc.calculations.length > 0) {
            const latestCalc = fc.calculations.find(c => c.isLatest);
            if (latestCalc) {
              totalAmount += latestCalc.totalAmount;
            }
          }
        });
        console.log(`   Total project amount: DKK ${totalAmount.toFixed(2)}`);
      }
    } else {
      console.log('❌ Failed to retrieve floor codes:', listResponse.status);
      const error = await listResponse.text();
      console.log('   Error:', error);
    }

  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
    console.error(error.stack);
  }

  console.log('\n================================================');
  console.log('🏁 Floor Codes API Testing Complete');
  console.log('\n📊 Summary:');
  console.log('   - Danish VAT (25%) calculations');
  console.log('   - Labor cost estimation (0.5 hours/m²)');
  console.log('   - Overhead (15%) and Profit Margin (20%)');
  console.log('   - Bulk operations support');
  console.log('   - Professional pricing structure for Danish market');
}

// Run tests
testFloorCodesAPI().catch(console.error);