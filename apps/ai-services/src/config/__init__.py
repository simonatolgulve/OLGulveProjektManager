# Import and export configuration from config.py
import sys
import os

# Add parent directory to path to import config.py
parent_dir = os.path.dirname(os.path.dirname(__file__))
sys.path.insert(0, parent_dir)

try:
    from config import (
        RABBITMQ_CONFIG,
        QUEUES,
        BUCKETS,
        HEALTH_CHECK_CONFIG,
        MONITORING_CONFIG,
        MODEL_CONFIG,
        DOWNLOAD_CONFIG
    )
except ImportError:
    # Fallback configuration if config.py is not available
    RABBITMQ_CONFIG = {
        'message_ttl': 1800000,
        'max_priority': 10,
        'durable': True,
        'prefetch_count': 1,
        'heartbeat': 600,
        'blocked_connection_timeout': 300,
        'connection_attempts': 3,
        'retry_delay': 2,
        'dlq_exchange': 'dlq.exchange',
        'dlq_ttl': 604800000,
        'max_retries': 3,
        'retry_backoff_factor': 2,
        'initial_retry_delay': 5,
        'health_check_interval': 30,
        'max_health_failures': 3
    }
    
    QUEUES = {
        'PDF_UPLOADED': 'pdf.uploaded',
        'IMAGES_READY': 'images.ready',
        'ROOMS_DETECTED': 'rooms.detected',
        'OBJECTS_DETECTED': 'objects.detected',
        'PROCESSING_COMPLETE': 'processing.complete',
        'AI_RESULTS': 'ai.results'
    }
    
    BUCKETS = {
        'RAW_PDFS': 'raw-pdfs',
        'PROCESSED_IMAGES': 'processed-images',
        'AI_RESULTS': 'ai-results',
        'ROOM_DETECTIONS': 'room-detections',
        'OBJECT_DETECTIONS': 'object-detections',
        'FINAL_OUTPUTS': 'final-outputs',
        'DEAD_LETTER': 'dead-letter-queue'
    }
    
    HEALTH_CHECK_CONFIG = {
        'enabled': True,
        'interval': 30,
        'timeout': 10,
        'max_failures': 3,
        'endpoints': {
            'rabbitmq_health': '/health/rabbitmq',
            'minio_health': '/health/minio',
            'worker_status': '/health/worker'
        }
    }
    
    MONITORING_CONFIG = {
        'enabled': True,
        'metrics_interval': 60,
        'queue_depth_threshold': 100,
        'processing_time_threshold': 300,
        'error_rate_threshold': 0.1
    }
    
    # AI Model Configuration - Fallback
    MODEL_DIR = os.getenv('MODEL_DIR', '/app/models')
    MODEL_CONFIG = {
        'model_dir': MODEL_DIR,
        'yolo': {
            'model_name': 'yolov8n.pt',
            'model_path': os.path.join(MODEL_DIR, 'yolo', 'yolov8n.pt'),
            'confidence_threshold': 0.6,
            'iou_threshold': 0.45,
            'device': 'cpu',
            'input_size': 640,
            'download_url': 'https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.pt'
        },
        'sam': {
            'model_name': 'sam_vit_b_01ec64.pth',
            'model_path': os.path.join(MODEL_DIR, 'sam', 'sam_vit_b_01ec64.pth'),
            'model_type': 'vit_b',
            'device': 'cpu',
            'download_url': 'https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth'
        },
        'room_detection': {
            'min_area': 100,
            'confidence_threshold': 0.7,
            'room_types': ['bedroom', 'bathroom', 'kitchen', 'living_room', 'dining_room', 'hallway', 'storage', 'office', 'garage']
        },
        'object_detection': {
            'confidence_threshold': 0.6,
            'nms_threshold': 0.45,
            'max_objects': 50
        },
        'performance': {
            'batch_size': 1,
            'num_workers': 1,
            'pin_memory': False,
            'use_half_precision': False
        }
    }
    
    DOWNLOAD_CONFIG = {
        'max_retries': 3,
        'chunk_size': 8192,
        'timeout': 300,
        'verify_checksum': True
    }