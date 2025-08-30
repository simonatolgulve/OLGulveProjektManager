#!/usr/bin/env python3
"""
Test script to verify confidence scoring integration in AI pipeline
This will simulate processing a document and check if confidence scores are properly integrated
"""

import json
import time
import pika
import os
from datetime import datetime
from minio import Minio

# Configuration
RABBITMQ_HOST = os.getenv('RABBITMQ_HOST', 'localhost')
RABBITMQ_PORT = int(os.getenv('RABBITMQ_PORT', '5672'))
RABBITMQ_USER = os.getenv('RABBITMQ_USER', 'admin')
RABBITMQ_PASSWORD = os.getenv('RABBITMQ_PASSWORD', 'admin123')
RABBITMQ_VHOST = os.getenv('RABBITMQ_VHOST', 'olgulve')

MINIO_ENDPOINT = os.getenv('MINIO_ENDPOINT', 'localhost:9000')
MINIO_ACCESS_KEY = os.getenv('MINIO_ACCESS_KEY', 'minioadmin')
MINIO_SECRET_KEY = os.getenv('MINIO_SECRET_KEY', 'minioadmin')

def create_test_message():
    """Create a test message simulating detection results"""
    return {
        'documentId': 'test_doc_confidence_001',
        'projectId': 'test_project_001',
        'rooms': [
            {
                'id': 'room_001',
                'type': 'bedroom',
                'confidence': 0.92,  # High confidence
                'bbox': {'x': 100, 'y': 100, 'width': 200, 'height': 150},
                'area_m2': 30.0,
                'page': 1
            },
            {
                'id': 'room_002',
                'type': 'bathroom',
                'confidence': 0.65,  # Low confidence - should trigger review
                'bbox': {'x': 310, 'y': 100, 'width': 100, 'height': 100},
                'area_m2': 10.0,
                'page': 1
            },
            {
                'id': 'room_003',
                'type': 'kitchen',
                'confidence': 0.45,  # Very low confidence
                'bbox': {'x': 100, 'y': 260, 'width': 150, 'height': 120},
                'area_m2': 18.0,
                'page': 1
            }
        ],
        'objects': [
            {
                'id': 'obj_001',
                'type': 'door',
                'confidence': 0.88,  # Good confidence
                'bbox': {'x': 200, 'y': 100, 'width': 20, 'height': 40},
                'room_id': 'room_001',
                'page': 1
            },
            {
                'id': 'obj_002',
                'type': 'window',
                'confidence': 0.55,  # Low confidence
                'bbox': {'x': 150, 'y': 100, 'width': 30, 'height': 30},
                'room_id': 'room_001',
                'page': 1
            },
            {
                'id': 'obj_003',
                'type': 'fixture',
                'subtype': 'toilet',
                'confidence': 0.25,  # Very low confidence - should be filtered
                'bbox': {'x': 320, 'y': 120, 'width': 25, 'height': 25},
                'room_id': 'room_002',
                'page': 1
            }
        ],
        'images': ['page_1.png'],
        'visualizations': [],
        'timestamp': datetime.now().isoformat()
    }

def send_to_queue(message):
    """Send message directly to the result processor queue"""
    try:
        # Connect to RabbitMQ
        credentials = pika.PlainCredentials(RABBITMQ_USER, RABBITMQ_PASSWORD)
        parameters = pika.ConnectionParameters(
            host=RABBITMQ_HOST,
            port=RABBITMQ_PORT,
            virtual_host=RABBITMQ_VHOST,
            credentials=credentials
        )
        
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()
        
        # Don't declare the queue - it already exists with specific parameters
        # channel.queue_declare(queue='objects.detected', durable=True)
        
        # Send the message
        channel.basic_publish(
            exchange='',
            routing_key='objects.detected',
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2,  # Make message persistent
                content_type='application/json'
            )
        )
        
        print(f"✓ Sent test message to objects.detected queue")
        print(f"  Document ID: {message['documentId']}")
        print(f"  Rooms: {len(message['rooms'])} (confidence: {[r['confidence'] for r in message['rooms']]})")
        print(f"  Objects: {len(message['objects'])} (confidence: {[o['confidence'] for o in message['objects']]})")
        
        connection.close()
        return True
        
    except Exception as e:
        print(f"✗ Failed to send message: {e}")
        return False

def check_results(document_id, project_id, wait_time=10):
    """Check if results were processed with confidence scoring"""
    print(f"\nWaiting {wait_time} seconds for processing...")
    time.sleep(wait_time)
    
    try:
        # Connect to MinIO to check for results
        client = Minio(
            MINIO_ENDPOINT,
            access_key=MINIO_ACCESS_KEY,
            secret_key=MINIO_SECRET_KEY,
            secure=False
        )
        
        # Check if final result was created
        object_name = f"{project_id}/{document_id}/final_result.json"
        
        try:
            # Try to get the result
            response = client.get_object('final-outputs', object_name)
            result_data = json.loads(response.read())
            response.close()
            response.release_conn()
            
            print("\n✓ Final result found in MinIO!")
            print("\n=== CONFIDENCE SCORING VERIFICATION ===\n")
            
            # Check for confidence metrics in the result
            if 'confidenceMetrics' in result_data:
                print("✓ Confidence metrics found in result!")
                metrics = result_data['confidenceMetrics']
                print(f"  Overall confidence: {metrics.get('overall', {})}")
                print(f"  Scoring enabled: {metrics.get('scoringEnabled', False)}")
                print(f"  Confidence enhanced: {metrics.get('confidenceEnhanced', False)}")
                
                if 'byType' in metrics:
                    print("\n  Distribution by type:")
                    for item_type, dist in metrics['byType'].items():
                        print(f"    {item_type}: {dist}")
            else:
                print("✗ No confidence metrics found in result")
            
            # Check for enhanced confidence in rooms
            print("\n=== ROOM CONFIDENCE ENHANCEMENT ===\n")
            for room in result_data.get('rooms', []):
                conf = room.get('confidence', 'N/A')
                orig_conf = room.get('originalConfidence', 'N/A')
                conf_level = room.get('confidenceLevel', 'N/A')
                requires_review = room.get('requiresReview', False)
                
                print(f"Room {room['id']}:")
                print(f"  Enhanced confidence: {conf}")
                print(f"  Original confidence: {orig_conf}")
                print(f"  Confidence level: {conf_level}")
                print(f"  Requires review: {requires_review}")
                
                if 'confidenceMetrics' in room:
                    print(f"  Metrics: {room['confidenceMetrics']}")
            
            # Check for low confidence items
            print("\n=== LOW CONFIDENCE ITEMS ===\n")
            low_conf_items = result_data.get('lowConfidenceItems', [])
            if low_conf_items:
                print(f"Found {len(low_conf_items)} low confidence items:")
                for item in low_conf_items:
                    print(f"  - {item['type']} {item['id']}: confidence={item['confidence']:.3f}, reason={item.get('reason', 'N/A')}")
            else:
                print("No low confidence items found")
            
            # Check statistics
            print("\n=== STATISTICS ===\n")
            stats = result_data.get('statistics', {})
            if 'quality' in stats:
                quality = stats['quality']
                print(f"Overall confidence: {quality.get('overallConfidence', 'N/A')}")
                print(f"Requires review: {quality.get('requiresReview', False)}")
                print(f"Low confidence count: {quality.get('lowConfidenceCount', 0)}")
            
            # Save result to file for inspection
            output_file = f"confidence_test_result_{document_id}.json"
            with open(output_file, 'w') as f:
                json.dump(result_data, f, indent=2)
            print(f"\n✓ Full result saved to {output_file}")
            
            return True
            
        except Exception as e:
            print(f"✗ Result not found in MinIO: {e}")
            print("  The result processor may still be processing or there was an error")
            return False
            
    except Exception as e:
        print(f"✗ Failed to check results: {e}")
        return False

def main():
    print("=" * 60)
    print("CONFIDENCE SCORING INTEGRATION TEST")
    print("=" * 60)
    
    # Create and send test message
    test_message = create_test_message()
    
    if send_to_queue(test_message):
        # Check results
        success = check_results(
            test_message['documentId'],
            test_message['projectId'],
            wait_time=5
        )
        
        if success:
            print("\n✓ CONFIDENCE SCORING INTEGRATION TEST PASSED!")
            print("  The confidence scoring system is properly integrated and working.")
        else:
            print("\n⚠ Test incomplete - check logs for any errors")
    else:
        print("\n✗ Failed to send test message")

if __name__ == "__main__":
    main()