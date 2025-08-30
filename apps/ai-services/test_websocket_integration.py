#!/usr/bin/env python3
"""
Test script for WebSocket integration
Verifies that all components are working together
"""

import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone

# Test WebSocket connection
async def test_websocket_connection():
    """Test basic WebSocket connection"""
    try:
        import websockets
        
        uri = "ws://localhost:8765"
        print(f"Testing WebSocket connection to {uri}...")
        
        async with websockets.connect(uri, timeout=5) as websocket:
            print("✓ WebSocket connection established")
            
            # Send subscription message
            subscribe_msg = {
                "type": "subscribe",
                "documentId": "test-document-123",
                "projectId": "test-project-456"
            }
            
            await websocket.send(json.dumps(subscribe_msg))
            print("✓ Subscription message sent")
            
            # Wait for confirmation
            try:
                response = await asyncio.wait_for(websocket.recv(), timeout=5)
                response_data = json.loads(response)
                print(f"✓ Received response: {response_data['type']}")
                
                if response_data.get('type') == 'connection_established':
                    print(f"✓ Client ID: {response_data.get('clientId')}")
                    
                    # Wait for subscription confirmation
                    confirmation = await asyncio.wait_for(websocket.recv(), timeout=5)
                    conf_data = json.loads(confirmation)
                    
                    if conf_data.get('type') == 'subscription_confirmed':
                        print("✓ Subscription confirmed")
                        return True
                
            except asyncio.TimeoutError:
                print("⚠ No response received within timeout")
                return False
                
    except ConnectionRefusedError:
        print("✗ WebSocket server is not running")
        print("  Start it with: python start_websocket_server.py")
        return False
    except ImportError:
        print("✗ websockets library not installed")
        print("  Install it with: pip install websockets")
        return False
    except Exception as e:
        print(f"✗ WebSocket test failed: {e}")
        return False

async def test_room_boundary_edit():
    """Test room boundary edit message"""
    try:
        import websockets
        
        uri = "ws://localhost:8765"
        
        async with websockets.connect(uri) as websocket:
            # Subscribe first
            await websocket.send(json.dumps({
                "type": "subscribe",
                "documentId": "test-document-123"
            }))
            
            # Skip connection messages
            await websocket.recv()  # connection_established
            await websocket.recv()  # subscription_confirmed
            
            # Send room boundary edit
            edit_msg = {
                "type": "room_boundary_edit",
                "documentId": "test-document-123",
                "roomId": "room-456",
                "boundaries": [
                    {"x": 100, "y": 100},
                    {"x": 200, "y": 100},
                    {"x": 200, "y": 200},
                    {"x": 100, "y": 200}
                ]
            }
            
            await websocket.send(json.dumps(edit_msg))
            print("✓ Room boundary edit message sent")
            return True
            
    except Exception as e:
        print(f"✗ Room boundary edit test failed: {e}")
        return False

def test_dependencies():
    """Test that all required dependencies are available"""
    print("Testing dependencies...")
    
    dependencies = [
        'websockets',
        'pika',
        'asyncio',
        'json',
        'logging'
    ]
    
    missing = []
    
    for dep in dependencies:
        try:
            __import__(dep)
            print(f"✓ {dep}")
        except ImportError:
            print(f"✗ {dep} - missing")
            missing.append(dep)
    
    if missing:
        print(f"\nMissing dependencies: {', '.join(missing)}")
        print("Install with: pip install -r requirements.txt")
        return False
    
    return True

def test_environment_config():
    """Test environment configuration"""
    print("Testing environment configuration...")
    
    required_vars = [
        'RABBITMQ_HOST',
        'RABBITMQ_PORT', 
        'RABBITMQ_USER',
        'RABBITMQ_PASSWORD',
        'WEBSOCKET_HOST',
        'WEBSOCKET_PORT'
    ]
    
    missing = []
    
    for var in required_vars:
        value = os.getenv(var)
        if value:
            # Don't print password
            display_value = "***" if 'PASSWORD' in var else value
            print(f"✓ {var}={display_value}")
        else:
            print(f"✗ {var} - not set")
            missing.append(var)
    
    if missing:
        print(f"\nMissing environment variables: {', '.join(missing)}")
        print("Check .env file or set environment variables")
        return False
    
    return True

def test_file_structure():
    """Test that all required files exist"""
    print("Testing file structure...")
    
    required_files = [
        'websocket_server.py',
        'start_websocket_server.py',
        'src/result_processor.py',
        'src/config.py',
        'requirements.txt'
    ]
    
    missing = []
    
    for file in required_files:
        if os.path.exists(file):
            print(f"✓ {file}")
        else:
            print(f"✗ {file} - missing")
            missing.append(file)
    
    if missing:
        print(f"\nMissing files: {', '.join(missing)}")
        return False
    
    return True

async def simulate_ai_processing():
    """Simulate AI processing results being sent to WebSocket"""
    try:
        import websockets
        
        # Mock AI processing result
        mock_result = {
            "type": "room_detection",
            "documentId": "test-document-123",
            "projectId": "test-project-456",
            "rooms": [
                {
                    "id": "room-1",
                    "type": "living_room",
                    "area_m2": 25.5,
                    "confidence": 0.85,
                    "boundaries": [
                        {"x": 50, "y": 50},
                        {"x": 200, "y": 50},
                        {"x": 200, "y": 150},
                        {"x": 50, "y": 150}
                    ],
                    "bbox": {"x": 50, "y": 50, "width": 150, "height": 100},
                    "objectCounts": {"doors": 1, "windows": 2, "fixtures": 0, "total": 3},
                    "page": 1,
                    "requiresReview": False,
                    "confidenceLevel": "high"
                }
            ],
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        uri = "ws://localhost:8765"
        
        async with websockets.connect(uri) as websocket:
            await websocket.send(json.dumps(mock_result))
            print("✓ Mock AI processing result sent")
            return True
            
    except Exception as e:
        print(f"✗ AI processing simulation failed: {e}")
        return False

async def run_integration_test():
    """Run complete integration test"""
    print("=" * 50)
    print("WebSocket Integration Test")
    print("=" * 50)
    
    # Test 1: Dependencies
    if not test_dependencies():
        return False
    print()
    
    # Test 2: Environment
    if not test_environment_config():
        return False
    print()
    
    # Test 3: File structure
    if not test_file_structure():
        return False
    print()
    
    # Test 4: WebSocket connection
    if not await test_websocket_connection():
        return False
    print()
    
    # Test 5: Room boundary edit
    if not await test_room_boundary_edit():
        return False
    print()
    
    # Test 6: Simulate AI processing
    if not await simulate_ai_processing():
        return False
    print()
    
    print("=" * 50)
    print("✓ All tests passed! WebSocket integration is ready.")
    print("=" * 50)
    print()
    print("Next steps:")
    print("1. Start the WebSocket server: python start_websocket_server.py")
    print("2. Start the API server")
    print("3. Open the floor plan editor in your browser")
    print("4. Test real-time updates with AI processing")
    
    return True

if __name__ == "__main__":
    try:
        result = asyncio.run(run_integration_test())
        sys.exit(0 if result else 1)
    except KeyboardInterrupt:
        print("\nTest interrupted by user")
        sys.exit(1)
    except Exception as e:
        print(f"\nTest failed with error: {e}")
        sys.exit(1)