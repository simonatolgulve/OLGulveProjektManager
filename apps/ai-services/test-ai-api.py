#!/usr/bin/env python3
"""
Test script for OL Gulve AI Services API
Tests all endpoints and verifies the AI pipeline is working
"""

import requests
import json
import time
import sys
from pathlib import Path

# API base URL
BASE_URL = "http://localhost:8000"

def test_health_check():
    """Test the health check endpoint"""
    print("🔍 Testing health check...")
    try:
        response = requests.get(f"{BASE_URL}/health")
        if response.status_code == 200:
            data = response.json()
            print(f"✅ Health check passed: {data['status']}")
            print(f"   Services: {data['services']}")
            return True
        else:
            print(f"❌ Health check failed: {response.status_code}")
            return False
    except Exception as e:
        print(f"❌ Health check error: {e}")
        return False

def test_root_endpoint():
    """Test the root endpoint"""
    print("\n🔍 Testing root endpoint...")
    try:
        response = requests.get(f"{BASE_URL}/")
        if response.status_code == 200:
            data = response.json()
            print(f"✅ Root endpoint: {data['service']} v{data['version']}")
            return True
        else:
            print(f"❌ Root endpoint failed: {response.status_code}")
            return False
    except Exception as e:
        print(f"❌ Root endpoint error: {e}")
        return False

def test_document_processing():
    """Test document processing endpoint"""
    print("\n🔍 Testing document processing...")
    
    # Create a test job
    job_data = {
        "document_id": "test-doc-001",
        "file_path": "test-floor-plan.pdf",
        "processing_type": "floor_plan",
        "metadata": {
            "project_id": "test-project",
            "user_id": "test-user"
        }
    }
    
    try:
        # Submit processing job
        print("   📤 Submitting processing job...")
        response = requests.post(f"{BASE_URL}/process", json=job_data)
        
        if response.status_code == 200:
            job = response.json()
            job_id = job['job_id']
            print(f"   ✅ Job submitted: {job_id}")
            print(f"      Status: {job['status']}")
            
            # Poll for job completion
            print("   ⏳ Waiting for processing...")
            max_attempts = 10
            for i in range(max_attempts):
                time.sleep(2)
                
                # Check job status
                status_response = requests.get(f"{BASE_URL}/process/{job_id}")
                if status_response.status_code == 200:
                    status = status_response.json()
                    print(f"      Progress: {status['progress']}% - {status['status']}")
                    
                    if status['status'] in ['completed', 'failed']:
                        if status['status'] == 'completed':
                            print(f"   ✅ Processing completed!")
                            if status.get('result'):
                                print(f"      Stage: {status['result'].get('stage')}")
                                print(f"      Confidence: {status['result'].get('confidence', 'N/A')}")
                        else:
                            print(f"   ❌ Processing failed: {status.get('message')}")
                        return status['status'] == 'completed'
                else:
                    print(f"   ❌ Failed to get job status: {status_response.status_code}")
                    return False
            
            print("   ⏱️  Processing timeout")
            return False
            
        else:
            print(f"   ❌ Failed to submit job: {response.status_code}")
            print(f"      Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"   ❌ Processing test error: {e}")
        return False

def test_file_upload():
    """Test file upload endpoint"""
    print("\n🔍 Testing file upload...")
    
    # Create a dummy test file
    test_file_path = Path("test_floor_plan.txt")
    test_file_path.write_text("This is a test floor plan file for upload testing.")
    
    try:
        with open(test_file_path, 'rb') as f:
            files = {'file': ('test_floor_plan.txt', f, 'text/plain')}
            response = requests.post(f"{BASE_URL}/upload", files=files)
            
        if response.status_code == 200:
            data = response.json()
            print(f"✅ File upload successful!")
            print(f"   File key: {data.get('file_key')}")
            print(f"   Size: {data.get('size')} bytes")
            return True
        else:
            print(f"❌ File upload failed: {response.status_code}")
            print(f"   Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ File upload error: {e}")
        return False
    finally:
        # Clean up test file
        if test_file_path.exists():
            test_file_path.unlink()

def main():
    """Run all tests"""
    print("=" * 50)
    print("🧪 OL Gulve AI Services API Test Suite")
    print("=" * 50)
    
    # Check if server is running
    try:
        response = requests.get(f"{BASE_URL}/", timeout=2)
    except requests.exceptions.ConnectionError:
        print("❌ Cannot connect to API server!")
        print("   Please ensure the AI service is running:")
        print("   cd apps/ai-services && ./start-ai-services.sh")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Connection error: {e}")
        sys.exit(1)
    
    # Run tests
    tests = [
        ("Root Endpoint", test_root_endpoint),
        ("Health Check", test_health_check),
        ("Document Processing", test_document_processing),
        ("File Upload", test_file_upload),
    ]
    
    results = []
    for test_name, test_func in tests:
        try:
            success = test_func()
            results.append((test_name, success))
        except Exception as e:
            print(f"❌ Test '{test_name}' crashed: {e}")
            results.append((test_name, False))
    
    # Print summary
    print("\n" + "=" * 50)
    print("📊 Test Summary")
    print("=" * 50)
    
    passed = sum(1 for _, success in results if success)
    total = len(results)
    
    for test_name, success in results:
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status}: {test_name}")
    
    print("-" * 50)
    print(f"Total: {passed}/{total} tests passed")
    
    if passed == total:
        print("\n🎉 All tests passed! AI Services are working correctly.")
        return 0
    else:
        print(f"\n⚠️  {total - passed} test(s) failed. Please check the logs.")
        return 1

if __name__ == "__main__":
    sys.exit(main())