#!/usr/bin/env python3
"""
Test script to verify the AI pipeline integration with review-items API
Tests the send_low_confidence_items functionality
"""

import os
import sys
import json
import logging
from datetime import datetime

# Add the src directory to Python path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'src'))

from result_processor import ResultProcessorWorker

# Set up logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)

def create_test_data():
    """Create sample low-confidence detection data for testing"""
    return [
        {
            'type': 'room',
            'id': 'room_001',
            'confidence': 0.65,
            'roomType': 'bedroom',
            'page': 1,
            'area_m2': 15.5,
            'bbox': {'x': 100, 'y': 150, 'width': 200, 'height': 180},
            'dimensions': {'width': 4.2, 'height': 3.7}
        },
        {
            'type': 'room',
            'id': 'room_002', 
            'confidence': 0.45,
            'roomType': 'bathroom',
            'page': 1,
            'area_m2': 6.8,
            'bbox': {'x': 320, 'y': 50, 'width': 120, 'height': 100},
            'dimensions': {'width': 2.8, 'height': 2.4}
        },
        {
            'type': 'object',
            'id': 'obj_001',
            'confidence': 0.55,
            'objectType': 'door',
            'subtype': 'interior',
            'page': 1,
            'room_id': 'room_001',
            'bbox': {'x': 150, 'y': 280, 'width': 30, 'height': 80}
        },
        {
            'type': 'object',
            'id': 'obj_002',
            'confidence': 0.35,
            'objectType': 'window',
            'subtype': 'standard',
            'page': 1,
            'room_id': 'room_001', 
            'bbox': {'x': 200, 'y': 150, 'width': 60, 'height': 40}
        }
    ]

def test_send_low_confidence_items():
    """Test the send_low_confidence_items functionality"""
    print("🧪 Testing AI Pipeline Integration with Review Items API")
    print("=" * 60)
    
    # Create test worker instance
    try:
        worker = ResultProcessorWorker()
        print("✅ Successfully created ResultProcessorWorker instance")
    except Exception as e:
        print(f"❌ Failed to create worker: {e}")
        return False
    
    # Test data
    document_id = f"test_doc_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
    project_id = f"test_proj_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
    test_items = create_test_data()
    
    print(f"📄 Test Document ID: {document_id}")
    print(f"📁 Test Project ID: {project_id}")
    print(f"🔍 Test Items: {len(test_items)} low-confidence detections")
    
    # Display test items
    for i, item in enumerate(test_items, 1):
        confidence_pct = int(item['confidence'] * 100)
        item_type = item.get('roomType', item.get('objectType', 'unknown'))
        print(f"  {i}. {item['type']}: {item_type} ({confidence_pct}% confidence)")
    
    print("\n🚀 Sending items to review API...")
    
    try:
        # Test the integration
        worker.send_low_confidence_items(document_id, project_id, test_items)
        print("✅ Integration test completed successfully!")
        return True
        
    except Exception as e:
        print(f"❌ Integration test failed: {e}")
        import traceback
        traceback.print_exc()
        return False

def test_api_connection():
    """Test basic API connection"""
    print("\n🌐 Testing API Connection...")
    
    import requests
    from config import API_CONFIG
    
    try:
        api_url = API_CONFIG['base_url']
        response = requests.get(f"{api_url}/api/health", timeout=5)
        
        if response.status_code == 200:
            print(f"✅ API is reachable at {api_url}")
            return True
        else:
            print(f"⚠️  API returned status {response.status_code}")
            return False
            
    except requests.exceptions.ConnectionError:
        print(f"❌ Cannot connect to API at {API_CONFIG['base_url']}")
        print("   Make sure the API service is running on port 3001")
        return False
    except Exception as e:
        print(f"❌ API connection test failed: {e}")
        return False

if __name__ == '__main__':
    print("🔬 AI Pipeline Review Integration Test")
    print("=" * 50)
    
    # Test API connection first
    api_ok = test_api_connection()
    
    if not api_ok:
        print("\n💡 To run the full test:")
        print("   1. Start the API service: cd apps/api && npm run dev")
        print("   2. Run this test again")
        sys.exit(1)
    
    # Run integration test
    success = test_send_low_confidence_items()
    
    if success:
        print("\n🎉 All tests passed! Integration is working correctly.")
        print("\n📋 Next steps:")
        print("   1. Check the review items inbox in the web UI")
        print("   2. Verify the items appear with correct metadata")
        print("   3. Test the review workflow")
    else:
        print("\n💥 Tests failed. Check the logs above for details.")
        sys.exit(1)