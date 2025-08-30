#!/usr/bin/env python3
"""
Simple test for the review-items API integration
Tests just the HTTP client functionality without AI dependencies
"""

import os
import json
import requests
from datetime import datetime

def test_api_connection():
    """Test basic API connection"""
    print("🌐 Testing API Connection...")
    
    api_url = 'http://localhost:3333'
    
    try:
        response = requests.get(f"{api_url}/api/health", timeout=5)
        
        if response.status_code == 200:
            print(f"✅ API is reachable at {api_url}")
            return True
        else:
            print(f"⚠️  API returned status {response.status_code}")
            return False
            
    except requests.exceptions.ConnectionError:
        print(f"❌ Cannot connect to API at {api_url}")
        print("   Make sure the API service is running on port 3001")
        return False
    except Exception as e:
        print(f"❌ API connection test failed: {e}")
        return False

def create_test_review_item():
    """Test creating a review item through the API"""
    print("\n🧪 Testing Review Item Creation...")
    
    api_url = 'http://localhost:3333'
    
    # Create test data matching the API schema
    test_payload = {
        'type': 'ROOM_DETECTION',
        'title': 'Test Low-Confidence Room Detection',
        'description': 'AI detected a room with low confidence (65%) - requires manual verification of room type and boundaries',
        'confidence': 65.0,
        'aiSuggestion': 'Suggested classification: bedroom. Confirm room type and adjust boundaries if necessary.',
        'source': 'AI_DETECTION',
        'priority': 'HIGH',
        'metadata': {
            'processingDetails': {
                'documentId': f'test_doc_{datetime.now().strftime("%Y%m%d_%H%M%S")}',
                'projectId': f'test_proj_{datetime.now().strftime("%Y%m%d_%H%M%S")}',
                'processingStage': 'result_processor',
                'detectionType': 'room',
                'createdByWorker': 'ResultProcessorWorker',
                'processedAt': datetime.utcnow().isoformat(),
                'confidenceScore': 0.65
            },
            'detectionData': {
                'bbox': {'x': 100, 'y': 150, 'width': 200, 'height': 180},
                'page': 1,
                'area': 15.5
            },
            'roomDetails': {
                'suggestedType': 'bedroom',
                'area_m2': 15.5,
                'dimensions': {'width': 4.2, 'height': 3.7}
            }
        },
        # Remove documentId and projectId for now - they're optional according to the schema
    }
    
    headers = {
        'Content-Type': 'application/json',
        'User-Agent': 'AI-Service/Test',
        'X-Service-Name': 'ai-services-test',
        'X-Processing-Stage': 'result_processor'
    }
    
    try:
        response = requests.post(
            f'{api_url}/api/review-items',
            json=test_payload,
            headers=headers,
            timeout=30
        )
        
        print(f"📤 Sent request to {api_url}/api/review-items")
        print(f"📊 Response status: {response.status_code}")
        
        if response.status_code == 201:
            review_item = response.json()
            print(f"✅ Successfully created review item: {review_item.get('id', 'unknown')}")
            print(f"   Type: {review_item.get('type', 'unknown')}")
            print(f"   Title: {review_item.get('title', 'unknown')}")
            print(f"   Confidence: {review_item.get('confidence', 0)}%")
            return True
        elif response.status_code == 400:
            error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
            print(f"❌ Validation error: {error_data.get('message', 'Unknown error')}")
            if error_data.get('details'):
                print(f"   Details: {json.dumps(error_data['details'], indent=2)}")
            return False
        else:
            print(f"❌ Failed to create review item: HTTP {response.status_code}")
            print(f"   Response: {response.text}")
            return False
            
    except requests.exceptions.Timeout:
        print("❌ Request timed out")
        return False
    except requests.exceptions.ConnectionError:
        print("❌ Connection error - is the API service running?")
        return False
    except Exception as e:
        print(f"❌ Unexpected error: {str(e)}")
        return False

def test_get_review_items():
    """Test getting review items from the API"""
    print("\n📋 Testing Review Items Retrieval...")
    
    api_url = 'http://localhost:3333'
    
    try:
        response = requests.get(
            f'{api_url}/api/review-items',
            timeout=10
        )
        
        print(f"📤 GET {api_url}/api/review-items")
        print(f"📊 Response status: {response.status_code}")
        
        if response.status_code == 200:
            data = response.json()
            items = data.get('data', []) if isinstance(data, dict) else data
            print(f"✅ Retrieved {len(items)} review items")
            
            # Show recent items
            if items:
                print("   Recent items:")
                for item in items[:3]:  # Show first 3
                    created = item.get('createdAt', 'unknown')
                    print(f"     - {item.get('type', 'unknown')}: {item.get('title', 'unknown')[:50]}... ({created})")
            
            return True
        else:
            print(f"❌ Failed to retrieve review items: HTTP {response.status_code}")
            return False
            
    except Exception as e:
        print(f"❌ Error retrieving review items: {str(e)}")
        return False

if __name__ == '__main__':
    print("🔬 Review Items API Integration Test")
    print("=" * 50)
    
    # Test API connection
    api_ok = test_api_connection()
    
    if not api_ok:
        print("\n💡 To run the full test:")
        print("   1. Start the API service: cd apps/api && npm run dev")
        print("   2. Run this test again")
        exit(1)
    
    # Test creating review item
    create_ok = create_test_review_item()
    
    # Test retrieving review items
    retrieve_ok = test_get_review_items()
    
    if create_ok and retrieve_ok:
        print("\n🎉 All API tests passed! Integration is working correctly.")
        print("\n📋 Next steps:")
        print("   1. Check the review items inbox in the web UI")
        print("   2. Verify the test item appears with correct metadata")
        print("   3. The AI pipeline should now automatically create review items")
    else:
        print("\n💥 Some tests failed. Check the API service and logs.")