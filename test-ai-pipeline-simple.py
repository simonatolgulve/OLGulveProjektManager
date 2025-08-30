#!/usr/bin/env python3
"""
Simple test script to verify the AI floor plan processing pipeline
Tests document upload -> AI processing -> results retrieval
"""

import os
import sys
import time
import json
import requests
from PIL import Image, ImageDraw
import io

# Configuration
API_BASE = "http://localhost:3333"
PROJECT_ID = "cltest123456789012345678"  # Valid CUID format

def create_test_floor_plan():
    """Create a simple test floor plan image"""
    width, height = 800, 600
    img = Image.new('RGB', (width, height), 'white')
    draw = ImageDraw.Draw(img)
    
    # Draw room outlines (black lines)
    draw.rectangle([50, 50, 350, 300], outline='black', width=3)  # Living room
    draw.rectangle([350, 50, 550, 300], outline='black', width=3)  # Bedroom
    draw.rectangle([550, 50, 750, 300], outline='black', width=3)  # Kitchen
    draw.rectangle([50, 300, 200, 450], outline='black', width=3)  # Bathroom
    draw.rectangle([200, 300, 550, 450], outline='black', width=3)  # Hallway
    draw.rectangle([550, 300, 750, 450], outline='black', width=3)  # Storage
    
    # Add room labels
    draw.text((175, 175), "Living Room", fill='black')
    draw.text((425, 175), "Bedroom", fill='black')
    draw.text((625, 175), "Kitchen", fill='black')
    draw.text((100, 375), "Bath", fill='black')
    draw.text((350, 375), "Hallway", fill='black')
    draw.text((625, 375), "Storage", fill='black')
    
    # Convert to bytes
    img_bytes = io.BytesIO()
    img.save(img_bytes, format='PNG')
    img_bytes.seek(0)
    
    return img_bytes

def upload_document(image_bytes):
    """Upload document to API"""
    files = {
        'file': ('test-floor-plan.png', image_bytes, 'image/png')
    }
    data = {
        'projectId': PROJECT_ID
    }
    
    print(f"Uploading document to {API_BASE}/api/documents/upload...")
    response = requests.post(f"{API_BASE}/api/documents/upload", files=files, data=data)
    
    if response.status_code != 201:
        print(f"Upload failed: {response.status_code}")
        print(response.text)
        return None
    
    result = response.json()
    print(f"✓ Document uploaded: {result['id']}")
    return result['id']

def check_processing_status(document_id):
    """Check AI processing status"""
    response = requests.get(f"{API_BASE}/api/documents/{document_id}/ai-results")
    
    if response.status_code == 200:
        return response.json()
    elif response.status_code == 202:
        # Still processing
        return {'status': 'PROCESSING'}
    else:
        print(f"Status check failed: {response.status_code}")
        return None

def monitor_processing(document_id, max_wait=60):
    """Monitor AI processing progress"""
    start_time = time.time()
    
    print(f"\n📊 Monitoring AI processing for document {document_id}...")
    print("-" * 50)
    
    last_status = None
    while time.time() - start_time < max_wait:
        result = check_processing_status(document_id)
        
        if not result:
            print("Failed to check status")
            return None
        
        status = result.get('status', 'PROCESSING')
        
        # Only print if status changed
        if status != last_status:
            print(f"Status: {status}")
            last_status = status
        
        # Check for AI processing stages
        if result.get('metadata', {}).get('aiProcessing'):
            stages = list(result['metadata']['aiProcessing'].keys())
            print(f"Completed stages: {', '.join(stages)}")
            
            if 'complete' in stages:
                print("\n✅ AI processing complete!")
                return result
        
        # Check if we have rooms (alternative completion indicator)
        if result.get('rooms'):
            print(f"\n✅ Rooms detected: {len(result['rooms'])}")
            return result
        
        time.sleep(2)
        print(".", end="", flush=True)
    
    print(f"\n⏱️ Timeout after {max_wait} seconds")
    return None

def display_results(result):
    """Display AI processing results"""
    print("\n" + "=" * 50)
    print("🎉 AI PROCESSING RESULTS")
    print("=" * 50)
    
    # Display rooms
    if result.get('rooms'):
        print(f"\n🏠 Detected {len(result['rooms'])} rooms:")
        for room in result['rooms'][:10]:  # Show first 10
            confidence = room.get('confidence', 0) * 100
            print(f"  - {room.get('type', 'unknown')}: {room.get('area_m2', 0):.2f}m² (confidence: {confidence:.1f}%)")
    else:
        print("\n⚠️ No rooms detected")
    
    # Display objects
    if result.get('objects'):
        print(f"\n🔍 Detected {len(result['objects'])} objects:")
        for obj in result['objects'][:10]:  # Show first 10
            confidence = obj.get('confidence', 0) * 100
            print(f"  - {obj.get('type', 'unknown')}: confidence {confidence:.1f}%")
    
    # Display low confidence items
    if result.get('lowConfidenceItems'):
        print(f"\n⚠️ Low confidence items: {len(result['lowConfidenceItems'])}")
        for item in result['lowConfidenceItems'][:5]:
            print(f"  - {item.get('title', 'Unknown')}: {item.get('confidence', 0)}%")
    
    # Display statistics
    if result.get('statistics'):
        print("\n📊 Statistics:")
        stats = result['statistics']
        if isinstance(stats, dict):
            for key, value in stats.items():
                print(f"  - {key}: {value}")

def main():
    print("🚀 Testing AI Floor Plan Processing Pipeline")
    print("=" * 50)
    
    # Step 1: Create test image
    print("\nStep 1: Creating test floor plan...")
    image_bytes = create_test_floor_plan()
    print("✓ Test floor plan created")
    
    # Step 2: Upload document
    print("\nStep 2: Uploading document...")
    document_id = upload_document(image_bytes)
    
    if not document_id:
        print("❌ Failed to upload document")
        sys.exit(1)
    
    # Step 3: Monitor processing
    print("\nStep 3: Monitoring AI processing...")
    result = monitor_processing(document_id)
    
    if not result:
        print("❌ AI processing failed or timed out")
        sys.exit(1)
    
    # Step 4: Display results
    display_results(result)
    
    print("\n" + "=" * 50)
    print("✨ TEST COMPLETED SUCCESSFULLY!")
    print("=" * 50)
    print(f"\nDocument ID: {document_id}")
    print(f"Test Project ID: {PROJECT_ID}")
    print("\nYou can now view the floor plan editor at:")
    print(f"http://localhost:3000/dashboard/floor-plan-test")
    print("(You'll need to sign in first)")

if __name__ == "__main__":
    main()