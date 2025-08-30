#!/usr/bin/env node

/**
 * Test script for the Low-Confidence Inbox system
 * This script creates test review items to verify the inbox is working
 */

const API_BASE_URL = 'http://localhost:3333';

async function testInboxSystem() {
  console.log('Testing Low-Confidence Inbox System...\n');

  try {
    // Test 1: Health check
    console.log('1. Testing API health...');
    const healthResponse = await fetch(`${API_BASE_URL}/api/health`);
    
    if (!healthResponse.ok) {
      throw new Error('API health check failed');
    }
    
    const health = await healthResponse.json();
    console.log('✅ API is healthy:', health.service);

    // Test 2: Create test review items
    console.log('\n2. Creating test review items...');
    
    const testItems = [
      {
        type: 'ROOM_DETECTION',
        title: 'Usikker rumidentifikation',
        description: 'AI detekterede rum med lav tillid - kræver manuel verifikation',
        confidence: 65,
        aiSuggestion: 'Foreslået: Ændre "Andet rum" til "Soveværelse" baseret på størrelse og placering',
        source: 'AI Analyse - Test_Plan.pdf',
        priority: 'HIGH',
        metadata: {
          originalDetection: {
            roomType: 'OTHER',
            suggestedType: 'BEDROOM',
            area: 12.3,
            confidence: 65
          }
        }
      },
      {
        type: 'MEASUREMENT',
        title: 'Unøjagtige målinger detekteret',
        description: 'AI detekterede potentielle målingsfejl der kræver verifikation',
        confidence: 45,
        aiSuggestion: 'Foreslået: Korriger areal fra 120m² til 96m² - mulig skalafejl',
        source: 'AI Analyse - Test_Commercial.pdf',
        priority: 'HIGH',
        metadata: {
          originalArea: 120,
          suggestedArea: 96,
          scaleFactor: 0.8
        }
      },
      {
        type: 'MATERIAL_CLASSIFICATION',
        title: 'Usikker materialeidentifikation',
        description: 'Materiale kunne ikke klassificeres med tilstrækkelig sikkerhed',
        confidence: 58,
        aiSuggestion: 'Foreslået: Klassificer som "Laminat parket" baseret på tekstur og farve',
        source: 'AI Analyse - Test_Apartment.pdf',
        priority: 'MEDIUM',
        metadata: {
          suggestedMaterial: 'Laminat parket',
          alternativeMaterials: ['Engineered wood', 'Vinyl planks']
        }
      }
    ];

    const createdItems = [];
    for (const item of testItems) {
      console.log(`Creating review item: ${item.title}`);
      
      const response = await fetch(`${API_BASE_URL}/api/review-items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(item),
      });

      if (!response.ok) {
        const error = await response.text();
        console.error(`❌ Failed to create item: ${error}`);
        continue;
      }

      const created = await response.json();
      createdItems.push(created);
      console.log(`✅ Created item with ID: ${created.id}`);
    }

    // Test 3: Fetch review items
    console.log('\n3. Fetching review items...');
    
    const fetchResponse = await fetch(`${API_BASE_URL}/api/review-items?status=PENDING`);
    
    if (!fetchResponse.ok) {
      throw new Error('Failed to fetch review items');
    }
    
    const fetchData = await fetchResponse.json();
    console.log(`✅ Found ${fetchData.items.length} pending review items`);

    // Test 4: Get statistics
    console.log('\n4. Getting review statistics...');
    
    const statsResponse = await fetch(`${API_BASE_URL}/api/review-items/stats`);
    
    if (!statsResponse.ok) {
      throw new Error('Failed to get statistics');
    }
    
    const stats = await statsResponse.json();
    console.log('✅ Statistics:', stats);

    // Test 5: Update an item status
    if (createdItems.length > 0) {
      console.log('\n5. Testing item approval...');
      
      const itemToApprove = createdItems[0];
      const updateResponse = await fetch(`${API_BASE_URL}/api/review-items/${itemToApprove.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'APPROVED' }),
      });

      if (!updateResponse.ok) {
        throw new Error('Failed to update item');
      }

      const updated = await updateResponse.json();
      console.log(`✅ Approved item: ${updated.title} (status: ${updated.status})`);
    }

    // Test 6: Test bulk operations
    if (createdItems.length > 1) {
      console.log('\n6. Testing bulk rejection...');
      
      const remainingItemIds = createdItems.slice(1).map(item => item.id);
      const bulkResponse = await fetch(`${API_BASE_URL}/api/review-items/bulk`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          itemIds: remainingItemIds,
          updates: { status: 'REJECTED' }
        }),
      });

      if (!bulkResponse.ok) {
        throw new Error('Failed to bulk update items');
      }

      const bulkResult = await bulkResponse.json();
      console.log(`✅ Bulk rejected ${bulkResult.updated} items`);
    }

    console.log('\n🎉 All tests passed! The Low-Confidence Inbox system is working correctly.');
    console.log('\nYou can now:');
    console.log('1. Open the web app at http://localhost:3000');
    console.log('2. Navigate to a project workspace');
    console.log('3. Click on the "Gennemgang" tab to see the inbox');
    console.log('4. The created test items should appear for review');

  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testInboxSystem();
}

module.exports = { testInboxSystem };