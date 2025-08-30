#!/usr/bin/env python3
"""
Startup script for AI Services Consumer
Provides multiple options for running the consumer with proper configuration
"""

import os
import sys
import argparse
import logging
import subprocess
from pathlib import Path

# Add src directory to path
sys.path.insert(0, str(Path(__file__).parent.parent / 'src'))

from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='[STARTUP] %(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


def check_dependencies():
    """Check if all required dependencies are available"""
    try:
        import pika
        import minio
        import requests
        logger.info("All required dependencies are available")
        return True
    except ImportError as e:
        logger.error(f"Missing dependency: {e}")
        return False


def check_services():
    """Check if required services (RabbitMQ, MinIO) are available"""
    # Check RabbitMQ
    try:
        import pika
        credentials = pika.PlainCredentials(
            os.getenv('RABBITMQ_USER', 'guest'),
            os.getenv('RABBITMQ_PASSWORD', 'guest')
        )
        
        parameters = pika.ConnectionParameters(
            host=os.getenv('RABBITMQ_HOST', 'localhost'),
            port=int(os.getenv('RABBITMQ_PORT', '5672')),
            virtual_host=os.getenv('RABBITMQ_VHOST', 'olgulve'),
            credentials=credentials
        )
        
        connection = pika.BlockingConnection(parameters)
        connection.close()
        logger.info("RabbitMQ connection verified")
        
    except Exception as e:
        logger.error(f"RabbitMQ connection failed: {e}")
        return False
    
    # Check MinIO
    try:
        from minio import Minio
        client = Minio(
            os.getenv('MINIO_ENDPOINT', 'localhost:9000'),
            access_key=os.getenv('MINIO_ACCESS_KEY', 'minioadmin'),
            secret_key=os.getenv('MINIO_SECRET_KEY', 'minioadmin'),
            secure=False
        )
        # Try to list buckets (this will work even if no buckets exist)
        list(client.list_buckets())
        logger.info("MinIO connection verified")
        
    except Exception as e:
        logger.error(f"MinIO connection failed: {e}")
        return False
    
    return True


def start_enhanced_consumer(args):
    """Start the enhanced consumer manager"""
    logger.info("Starting enhanced consumer manager")
    
    try:
        from consumer import ConsumerManager
        
        # Set environment variables
        os.environ['ENABLE_CONSUMER'] = 'true'
        os.environ['USE_ENHANCED_CONSUMER'] = 'true'
        
        consumer_manager = ConsumerManager()
        consumer_manager.start()
        
    except KeyboardInterrupt:
        logger.info("Consumer stopped by user")
    except Exception as e:
        logger.error(f"Consumer error: {e}")
        sys.exit(1)


def start_single_worker(worker_type: str):
    """Start a single worker process"""
    worker_classes = {
        'preprocessor': 'PreprocessorWorker',
        'room_detector': 'RoomDetectorWorker',
        'object_detector': 'ObjectDetectorWorker',
        'result_processor': 'ResultProcessorWorker'
    }
    
    if worker_type not in worker_classes:
        logger.error(f"Unknown worker type: {worker_type}")
        sys.exit(1)
    
    logger.info(f"Starting single worker: {worker_type}")
    
    try:
        if worker_type == 'preprocessor':
            from preprocessor import main
        elif worker_type == 'room_detector':
            from room_detector import main
        elif worker_type == 'object_detector':
            from object_detector import main
        elif worker_type == 'result_processor':
            from result_processor import main
        
        main()
        
    except KeyboardInterrupt:
        logger.info(f"Worker {worker_type} stopped by user")
    except Exception as e:
        logger.error(f"Worker {worker_type} error: {e}")
        sys.exit(1)


def start_fastapi_server(args):
    """Start the FastAPI server with consumer enabled"""
    logger.info("Starting FastAPI server with consumer")
    
    # Set environment variables
    os.environ['ENABLE_CONSUMER'] = 'true'
    os.environ['USE_ENHANCED_CONSUMER'] = str(not args.legacy_consumer).lower()
    
    try:
        import uvicorn
        from main import app
        
        uvicorn.run(
            app,
            host=args.host,
            port=args.port,
            reload=args.reload,
            log_level="info"
        )
        
    except Exception as e:
        logger.error(f"FastAPI server error: {e}")
        sys.exit(1)


def setup_queues():
    """Setup RabbitMQ queues with proper configuration"""
    logger.info("Setting up RabbitMQ queues")
    
    try:
        from queue_manager import QueueMonitor
        
        monitor = QueueMonitor()
        
        queues = [
            'pdf.uploaded',
            'images.ready',
            'rooms.detected',
            'objects.detected',
            'processing.complete'
        ]
        
        for queue_name in queues:
            success = monitor.create_queue_with_dlq(queue_name)
            if success:
                logger.info(f"Queue {queue_name} setup completed")
            else:
                logger.error(f"Failed to setup queue {queue_name}")
        
        monitor.close()
        logger.info("Queue setup completed")
        
    except Exception as e:
        logger.error(f"Queue setup failed: {e}")
        sys.exit(1)


def show_status():
    """Show system status"""
    try:
        from queue_manager import QueueHealthChecker
        
        checker = QueueHealthChecker()
        health = checker.check_queue_health()
        metrics = checker.get_system_metrics()
        
        print("\n=== QUEUE HEALTH ===")
        print(f"Status: {'HEALTHY' if health['healthy'] else 'UNHEALTHY'}")
        if health['issues']:
            print("Issues:")
            for issue in health['issues']:
                print(f"  - {issue}")
        
        print("\n=== SYSTEM METRICS ===")
        print(f"Total Queues: {metrics['total_queues']}")
        print(f"Total Messages: {metrics['total_messages']}")
        print(f"Total Consumers: {metrics['total_consumers']}")
        print(f"Average Error Rate: {metrics['average_error_rate']:.2%}")
        
        print("\n=== QUEUE DETAILS ===")
        for queue_name, details in metrics['queue_details'].items():
            print(f"{queue_name}:")
            print(f"  Messages: {details['messages']}")
            print(f"  Consumers: {details['consumers']}")
            print(f"  Error Rate: {details['error_rate']:.2%}")
        
    except Exception as e:
        logger.error(f"Status check failed: {e}")
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description='AI Services Consumer Startup')
    subparsers = parser.add_subparsers(dest='command', help='Available commands')
    
    # Enhanced consumer
    consumer_parser = subparsers.add_parser('consumer', help='Start enhanced consumer manager')
    consumer_parser.add_argument('--api-port', type=int, default=8001, help='API server port')
    consumer_parser.add_argument('--enable-api', action='store_true', help='Enable HTTP API')
    
    # Single worker
    worker_parser = subparsers.add_parser('worker', help='Start single worker')
    worker_parser.add_argument('type', choices=[
        'preprocessor', 'room_detector', 'object_detector', 'result_processor'
    ], help='Worker type')
    
    # FastAPI server
    server_parser = subparsers.add_parser('server', help='Start FastAPI server with consumer')
    server_parser.add_argument('--host', default='0.0.0.0', help='Server host')
    server_parser.add_argument('--port', type=int, default=8000, help='Server port')
    server_parser.add_argument('--reload', action='store_true', help='Enable auto-reload')
    server_parser.add_argument('--legacy-consumer', action='store_true', help='Use legacy consumer')
    
    # Queue management
    setup_parser = subparsers.add_parser('setup-queues', help='Setup RabbitMQ queues')
    status_parser = subparsers.add_parser('status', help='Show system status')
    
    args = parser.parse_args()
    
    if not args.command:
        parser.print_help()
        return
    
    # Check dependencies and services
    if not check_dependencies():
        logger.error("Dependency check failed")
        sys.exit(1)
    
    if args.command in ['consumer', 'worker', 'server', 'status']:
        if not check_services():
            logger.error("Service availability check failed")
            sys.exit(1)
    
    # Execute command
    if args.command == 'consumer':
        start_enhanced_consumer(args)
    elif args.command == 'worker':
        start_single_worker(args.type)
    elif args.command == 'server':
        start_fastapi_server(args)
    elif args.command == 'setup-queues':
        setup_queues()
    elif args.command == 'status':
        show_status()


if __name__ == '__main__':
    main()