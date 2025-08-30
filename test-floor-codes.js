#!/usr/bin/env node

/**
 * Test script for floor codes API endpoints
 * Tests Danish-specific estimation system with VAT calculations
 */

const API_BASE = 'http://localhost:3333/api';

// Test data
const testProject = {
  id: 'test-project-id',
  name: 'Test Projekt København',
  address: 'Nørregade 123',
  city: 'København',
  postalCode: '1165'
};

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

async function testFloorCodesAPI() {
  console.log('🧪 Testing Floor Codes API with Danish VAT (25%)');
  console.log('================================================\n');

  try {
    // Test 1: Create floor code
    console.log('1️⃣ Testing: Create Floor Code');
    const createResponse = await fetch(`${API_BASE}/floor-codes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...testFloorCode,
        projectId: testProject.id
      })
    });

    if (createResponse.ok) {
      const created = await createResponse.json();
      console.log('✅ Floor code created:', created.code);
      console.log('   ID:', created.id);
      
      // Test 2: Add components
      console.log('\n2️⃣ Testing: Add Components to Floor Code');
      const componentsResponse = await fetch(`${API_BASE}/floor-codes/${created.id}/components`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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
      }

      // Test 3: Calculate with labor
      console.log('\n3️⃣ Testing: Calculate with Labor Cost');
      const calcResponse = await fetch(`${API_BASE}/floor-codes/${created.id}/calculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          includeLabor: true,
          laborRate: 450 // DKK per hour
        })
      });

      if (calcResponse.ok) {
        const calculation = await calcResponse.json();
        console.log('✅ Calculation completed:');
        console.log('   Material Cost: DKK', calculation.calculation?.materialCost?.toFixed(2));
        console.log('   Labor Cost: DKK', calculation.calculation?.laborCost?.toFixed(2));
        console.log('   Overhead (15%): DKK', calculation.calculation?.overheadCost?.toFixed(2));
        console.log('   Profit Margin (20%): DKK', calculation.calculation?.profitMargin?.toFixed(2));
        console.log('   Subtotal: DKK', calculation.calculation?.subtotal?.toFixed(2));
        console.log('   VAT (25%): DKK', calculation.calculation?.taxAmount?.toFixed(2));
        console.log('   Total Amount: DKK', calculation.calculation?.totalAmount?.toFixed(2));
      } else {
        console.log('❌ Calculation failed:', calcResponse.status);
      }

      // Test 4: Bulk operations
      console.log('\n4️⃣ Testing: Bulk Create Floor Codes');
      const bulkFloorCodes = [
        {
          code: 'FC002',
          name: 'Gulvafslibning - Soveværelse',
          area: 25,
          roomType: 'Soveværelse'
        },
        {
          code: 'FC003',
          name: 'Gulvafslibning - Kontor',
          area: 18,
          roomType: 'Kontor'
        }
      ];

      const bulkResponse = await fetch(`${API_BASE}/floor-codes/bulk-create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId: testProject.id,
          floorCodes: bulkFloorCodes
        })
      });

      if (bulkResponse.ok) {
        const bulkCreated = await bulkResponse.json();
        console.log('✅ Bulk creation successful:');
        console.log('   Created floor codes:', bulkCreated.floorCodes?.length || 0);
      } else {
        console.log('❌ Bulk creation failed:', bulkResponse.status);
      }

      // Test 5: Get all floor codes for project
      console.log('\n5️⃣ Testing: Get All Floor Codes for Project');
      const listResponse = await fetch(`${API_BASE}/floor-codes/project/${testProject.id}`);
      
      if (listResponse.ok) {
        const list = await listResponse.json();
        console.log('✅ Floor codes retrieved:');
        console.log('   Total count:', list.floorCodes?.length || 0);
        if (list.floorCodes?.length > 0) {
          list.floorCodes.forEach(fc => {
            console.log(`   - ${fc.code}: ${fc.name} (${fc.area || 0} m²)`);
          });
        }
      } else {
        console.log('❌ Failed to retrieve floor codes:', listResponse.status);
      }

    } else {
      console.log('❌ Failed to create floor code:', createResponse.status);
      const error = await createResponse.text();
      console.log('   Error:', error);
    }

  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
  }

  console.log('\n================================================');
  console.log('🏁 Floor Codes API Testing Complete');
}

// Run tests
testFloorCodesAPI().catch(console.error);