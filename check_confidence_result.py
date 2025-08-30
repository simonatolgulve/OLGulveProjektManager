#!/usr/bin/env python3
"""
Check the result from processing.complete queue to verify confidence scoring
"""

import json
import pika

# Configuration
RABBITMQ_PASSWORD = 'MGJD1l97jPhN'

credentials = pika.PlainCredentials('admin', RABBITMQ_PASSWORD)
parameters = pika.ConnectionParameters(
    host='localhost',
    port=5672,
    virtual_host='olgulve',
    credentials=credentials
)

connection = pika.BlockingConnection(parameters)
channel = connection.channel()

# Get one message from the queue (don't acknowledge it)
method, properties, body = channel.basic_get('processing.complete', auto_ack=False)

if method:
    result = json.loads(body)
    
    print("=" * 60)
    print("CONFIDENCE SCORING VERIFICATION RESULT")
    print("=" * 60)
    
    # Check for confidence metrics
    if 'confidenceMetrics' in result:
        print("\n✓ CONFIDENCE METRICS FOUND!")
        metrics = result['confidenceMetrics']
        print(json.dumps(metrics, indent=2))
    else:
        print("\n✗ No confidenceMetrics field found")
    
    # Check rooms for enhanced confidence
    print("\n=== ROOM CONFIDENCE DATA ===")
    for room in result.get('rooms', [])[:2]:  # Show first 2 rooms
        print(f"\nRoom {room.get('id', 'unknown')}:")
        print(f"  confidence: {room.get('confidence', 'N/A')}")
        print(f"  originalConfidence: {room.get('originalConfidence', 'N/A')}")
        print(f"  confidenceLevel: {room.get('confidenceLevel', 'N/A')}")
        print(f"  requiresReview: {room.get('requiresReview', 'N/A')}")
        if 'confidenceMetrics' in room:
            print(f"  confidenceMetrics: {room['confidenceMetrics']}")
    
    # Check objects for enhanced confidence
    print("\n=== OBJECT CONFIDENCE DATA ===")
    for obj in result.get('objects', [])[:2]:  # Show first 2 objects
        print(f"\nObject {obj.get('id', 'unknown')}:")
        print(f"  confidence: {obj.get('confidence', 'N/A')}")
        print(f"  originalConfidence: {obj.get('originalConfidence', 'N/A')}")
        print(f"  confidenceLevel: {obj.get('confidenceLevel', 'N/A')}")
        print(f"  requiresReview: {obj.get('requiresReview', 'N/A')}")
    
    # Check low confidence items
    print("\n=== LOW CONFIDENCE ITEMS ===")
    low_conf = result.get('lowConfidenceItems', [])
    print(f"Found {len(low_conf)} low confidence items")
    for item in low_conf[:3]:  # Show first 3
        print(f"  - {item.get('type')} {item.get('id')}: conf={item.get('confidence', 0):.3f}")
    
    # Check statistics
    if 'statistics' in result and 'quality' in result['statistics']:
        print("\n=== QUALITY STATISTICS ===")
        quality = result['statistics']['quality']
        print(f"  Overall confidence: {quality.get('overallConfidence', 'N/A')}")
        print(f"  Requires review: {quality.get('requiresReview', 'N/A')}")
        print(f"  Low confidence count: {quality.get('lowConfidenceCount', 'N/A')}")
    
    # Save full result
    with open('confidence_result_full.json', 'w') as f:
        json.dump(result, f, indent=2)
    print("\n✓ Full result saved to confidence_result_full.json")
    
    # Return message to queue (don't consume it)
    channel.basic_nack(delivery_tag=method.delivery_tag, requeue=True)
    
else:
    print("No message in processing.complete queue")

connection.close()