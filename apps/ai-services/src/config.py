"""
Shared configuration constants for AI services
Ensures consistency between API server and AI workers
"""

import os

# RabbitMQ Queue Configuration
RABBITMQ_CONFIG = {
    # Message TTL in milliseconds (30 minutes)
    # IMPORTANT: This MUST match the API server's messageTtl in apps/api/src/lib/rabbitmq.ts
    'message_ttl': 1800000,  # 30 minutes = 30 * 60 * 1000 ms
    
    # Max priority for messages
    'max_priority': 10,
    
    # Queue durability
    'durable': True,
    
    # Prefetch count for workers
    'prefetch_count': 1,
    
    # Connection parameters
    'heartbeat': 600,
    'blocked_connection_timeout': 300,
    'connection_attempts': 3,
    'retry_delay': 2,
    
    # Dead Letter Queue configuration
    'dlq_exchange': 'dlq.exchange',
    'dlq_ttl': 604800000,  # 7 days for DLQ messages
    
    # Retry configuration
    'max_retries': 3,
    'retry_backoff_factor': 2,
    'initial_retry_delay': 5,
    
    # Health check configuration
    'health_check_interval': 30,  # seconds
    'max_health_failures': 3
}

# Queue Names (must match API server)
QUEUES = {
    'PDF_UPLOADED': 'pdf.uploaded',
    'IMAGES_READY': 'images.ready',
    'ROOMS_DETECTED': 'rooms.detected',
    'OBJECTS_DETECTED': 'objects.detected',
    'PROCESSING_COMPLETE': 'processing.complete',
    'AI_RESULTS': 'ai.results'
}

# MinIO Bucket Names
BUCKETS = {
    'RAW_PDFS': 'raw-pdfs',
    'PROCESSED_IMAGES': 'processed-images',
    'AI_RESULTS': 'ai-results',
    'ROOM_DETECTIONS': 'room-detections',
    'OBJECT_DETECTIONS': 'object-detections',
    'FINAL_OUTPUTS': 'final-outputs',
    'DEAD_LETTER': 'dead-letter-queue'
}

# Worker Health Check Configuration
HEALTH_CHECK_CONFIG = {
    'enabled': True,
    'interval': 30,  # seconds
    'timeout': 10,   # seconds
    'max_failures': 3,
    'endpoints': {
        'rabbitmq_health': '/health/rabbitmq',
        'minio_health': '/health/minio',
        'worker_status': '/health/worker'
    }
}

# Queue Monitoring Configuration
MONITORING_CONFIG = {
    'enabled': True,
    'metrics_interval': 60,  # seconds
    'queue_depth_threshold': 100,
    'processing_time_threshold': 300,  # seconds
    'error_rate_threshold': 0.1  # 10% error rate
}

# AI Model Configuration
MODEL_CONFIG = {
    # Base model directory
    'model_dir': os.getenv('MODEL_DIR', '/app/models'),
    
    # YOLO Configuration for Object Detection
    'yolo': {
        'model_name': 'yolov8n.pt',  # YOLOv8 nano for faster inference
        'model_path': os.path.join(os.path.dirname(__file__), '..', 'models', 'yolov8x.pt'),
        'confidence_threshold': 0.6,
        'iou_threshold': 0.45,
        'classes': [
            'door', 'window', 'toilet', 'sink', 'bathtub', 'shower', 
            'stove', 'refrigerator', 'furniture', 'stairs'
        ],
        'device': 'cpu',  # Use 'cuda' if GPU available
        'input_size': 640,
        'download_url': 'https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.pt'
    },
    
    # SAM Configuration for Room Segmentation
    'sam': {
        'model_name': 'sam_vit_b_01ec64.pth',
        'model_path': os.path.join(os.path.dirname(__file__), '..', 'models', 'sam_vit_h.pth'),
        'model_type': 'vit_h',  # vit_b, vit_l, vit_h - Using vit_h for sam_vit_h.pth
        'device': 'cpu',
        'download_url': 'https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth'
    },
    
    # Room Detection Configuration
    'room_detection': {
        'min_area': 100,  # minimum room area in pixels
        'confidence_threshold': 0.7,
        'room_types': [
            'bedroom', 'bathroom', 'kitchen', 'living_room', 
            'dining_room', 'hallway', 'storage', 'office', 'garage'
        ]
    },
    
    # Object Detection Configuration
    'object_detection': {
        'confidence_threshold': 0.6,
        'nms_threshold': 0.45,
        'max_objects': 50
    },
    
    # Performance Configuration
    'performance': {
        'batch_size': 1,
        'num_workers': 1,
        'pin_memory': False,
        'use_half_precision': False  # Set to True for GPU with mixed precision
    }
}

# Model Download Configuration
DOWNLOAD_CONFIG = {
    'max_retries': 3,
    'chunk_size': 8192,
    'timeout': 300,  # seconds
    'verify_checksum': True
}

# Consumer Configuration
CONSUMER_CONFIG = {
    # Enable RabbitMQ consumer by default in production
    'USE_RABBITMQ': os.getenv('USE_RABBITMQ', 'true').lower() == 'true',
    
    # Enable enhanced consumer with worker management by default
    'ENABLE_ENHANCED_CONSUMER': os.getenv('ENABLE_ENHANCED_CONSUMER', 'true').lower() == 'true',
    
    # Consumer behavior settings - Default to enabled for production
    'ENABLE_CONSUMER': os.getenv('ENABLE_CONSUMER', 'true').lower() == 'true',
    'USE_ENHANCED_CONSUMER': os.getenv('USE_ENHANCED_CONSUMER', 'true').lower() == 'true',
    
    # Worker management settings
    'MAX_WORKERS': 3,
    'WORKER_TIMEOUT': 300,  # seconds
    'RETRY_FAILED_JOBS': True,
    'JOB_RETRY_LIMIT': 3,
    
    # Queue settings
    'PREFETCH_COUNT': 1,
    'ACK_TIMEOUT': 30,  # seconds
    'PROCESSING_TIMEOUT': 600,  # 10 minutes
}

# API Integration Configuration
API_CONFIG = {
    'base_url': os.getenv('API_URL', 'http://localhost:3001'),
    'service_token': os.getenv('API_SERVICE_TOKEN', 'ai-service-internal-token'),
    'timeout': 30,  # seconds
    'retry_attempts': 3,
    'retry_delay': 1,  # seconds
    
    # Review Items API Configuration
    'review_items': {
        'endpoint': '/api/review-items',
        'low_confidence_threshold': 0.8,  # rooms below this go to review
        'object_confidence_threshold': 0.7,  # objects below this go to review
        'batch_size': 10,  # max items to send in one batch
        'enable_auto_review': True,
        
        # Priority thresholds
        'priority_thresholds': {
            'CRITICAL': 0.3,
            'HIGH': 0.5, 
            'MEDIUM': 0.7,
            'LOW': 1.0
        }
    },
    
    # Headers for service-to-service communication
    'headers': {
        'User-Agent': 'AI-Services/1.0',
        'X-Service-Name': 'ai-services',
        'Content-Type': 'application/json'
    }
}

# MLflow Integration Configuration
MLFLOW_INTEGRATION_CONFIG = {
    'enabled': os.getenv('ENABLE_MLFLOW', 'true').lower() == 'true',
    'tracking_uri': os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'),
    'model_registry_uri': os.getenv('MLFLOW_MODEL_REGISTRY_URI', 'http://localhost:5000'),
    'experiment_name': os.getenv('MLFLOW_EXPERIMENT_NAME', 'olgulve_production_inference'),
    'enable_model_loading': True,
    'enable_performance_logging': True,
    'log_predictions': os.getenv('LOG_PREDICTIONS', 'false').lower() == 'true',
    'model_stage_preference': ['Production', 'Staging', 'None'],  # Preference order
    'fallback_to_local': True,  # Fallback to local models if MLflow unavailable
    'cache_models': True,
    'model_cache_dir': os.path.join(os.getenv('MODEL_DIR', '/app/models'), 'mlflow_cache')
}

# Training Integration Configuration (for production inference logging)
TRAINING_INTEGRATION_CONFIG = {
    'enabled': os.getenv('ENABLE_TRAINING_INTEGRATION', 'true').lower() == 'true',
    'log_inference_metrics': True,
    'log_model_performance': True,
    'performance_logging_interval': 300,  # 5 minutes
    'enable_drift_detection': True,
    'drift_detection_window': 1000,  # samples
    'drift_threshold': 0.1,
    'retrain_trigger_conditions': {
        'accuracy_drop': 0.05,  # 5% drop in accuracy
        'error_rate_increase': 0.02,  # 2% increase in error rate
        'drift_score': 0.15,  # Drift detection threshold
        'min_samples': 5000  # Minimum samples before considering retrain
    },
    'auto_retrain': os.getenv('ENABLE_AUTO_RETRAIN', 'false').lower() == 'true'
}