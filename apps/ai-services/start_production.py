#!/usr/bin/env python3
"""
Production Startup Script for AI Services
Starts the consumer with enhanced worker management by default
"""

import os
import sys
import logging
import signal
import time
from pathlib import Path

# Add src directory to path
sys.path.insert(0, str(Path(__file__).parent / 'src'))

from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='[PRODUCTION] %(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler('/tmp/ai-services-production.log')
    ]
)
logger = logging.getLogger(__name__)

def check_environment():
    """Verify environment configuration"""
    required_vars = [
        'RABBITMQ_HOST', 'RABBITMQ_USER', 'RABBITMQ_PASSWORD',
        'MINIO_ENDPOINT', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY'
    ]
    
    missing = []
    for var in required_vars:
        if not os.getenv(var):
            missing.append(var)
    
    if missing:
        logger.error(f"Missing required environment variables: {', '.join(missing)}")
        return False
    
    logger.info("Environment configuration verified")
    return True

def check_services():
    """Check if required services are available"""
    try:
        import pika
        credentials = pika.PlainCredentials(
            os.getenv('RABBITMQ_USER'),
            os.getenv('RABBITMQ_PASSWORD')
        )
        
        parameters = pika.ConnectionParameters(
            host=os.getenv('RABBITMQ_HOST'),
            port=int(os.getenv('RABBITMQ_PORT', '5672')),
            virtual_host=os.getenv('RABBITMQ_VHOST', 'olgulve'),
            credentials=credentials
        )
        
        connection = pika.BlockingConnection(parameters)
        connection.close()
        logger.info("RabbitMQ service verified")
        
    except Exception as e:
        logger.error(f"RabbitMQ service not available: {e}")
        return False
    
    try:
        from minio import Minio
        client = Minio(
            os.getenv('MINIO_ENDPOINT'),
            access_key=os.getenv('MINIO_ACCESS_KEY'),
            secret_key=os.getenv('MINIO_SECRET_KEY'),
            secure=False
        )
        list(client.list_buckets())
        logger.info("MinIO service verified")
        
    except Exception as e:
        logger.error(f"MinIO service not available: {e}")
        return False
    
    return True

def setup_queue_infrastructure():
    """Setup RabbitMQ queues and exchanges"""
    try:
        from queue_manager import QueueMonitor
        
        monitor = QueueMonitor()
        
        # Create all required queues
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
                logger.info(f"Queue {queue_name} ready")
            else:
                logger.warning(f"Could not setup queue {queue_name}")
        
        monitor.close()
        logger.info("Queue infrastructure ready")
        return True
        
    except Exception as e:
        logger.error(f"Queue setup failed: {e}")
        return False

def start_enhanced_consumer():
    """Start the enhanced consumer with worker management"""
    try:
        from consumer import ConsumerManager
        
        logger.info("Starting Enhanced Consumer Manager for Production")
        
        # Ensure consumer is enabled
        os.environ['ENABLE_CONSUMER'] = 'true'
        os.environ['USE_ENHANCED_CONSUMER'] = 'true'
        os.environ['USE_RABBITMQ'] = 'true'
        
        consumer_manager = ConsumerManager()
        
        # Setup signal handlers for graceful shutdown
        def signal_handler(signum, frame):
            logger.info(f"Received signal {signum}, shutting down gracefully")
            consumer_manager.shutdown_requested = True
            consumer_manager.stop()
            sys.exit(0)
        
        signal.signal(signal.SIGINT, signal_handler)
        signal.signal(signal.SIGTERM, signal_handler)
        
        # Start consumer manager (this will block)
        consumer_manager.start()
        
    except KeyboardInterrupt:
        logger.info("Consumer stopped by user")
    except Exception as e:
        logger.error(f"Consumer error: {e}")
        sys.exit(1)

def start_fastapi_with_consumer():
    """Start FastAPI server with embedded consumer"""
    try:
        import uvicorn
        from main import app
        
        # Ensure consumer is enabled
        os.environ['ENABLE_CONSUMER'] = 'true'
        os.environ['USE_ENHANCED_CONSUMER'] = 'true'
        
        logger.info("Starting FastAPI server with embedded consumer")
        
        uvicorn.run(
            app,
            host="0.0.0.0",
            port=int(os.getenv('AI_SERVICES_PORT', '8000')),
            log_level="info",
            access_log=True
        )
        
    except Exception as e:
        logger.error(f"FastAPI server error: {e}")
        sys.exit(1)

def main():
    """Main production startup"""
    import argparse
    
    parser = argparse.ArgumentParser(description='AI Services Production Startup')
    parser.add_argument('--mode', choices=['consumer', 'server', 'hybrid'], 
                       default='hybrid', help='Startup mode')
    parser.add_argument('--skip-checks', action='store_true', 
                       help='Skip service availability checks')
    
    args = parser.parse_args()
    
    logger.info("Starting AI Services in Production Mode")
    
    # Environment checks
    if not check_environment():
        sys.exit(1)
    
    # Service checks
    if not args.skip_checks and not check_services():
        logger.error("Service availability check failed")
        sys.exit(1)
    
    # Queue infrastructure setup
    if not setup_queue_infrastructure():
        logger.warning("Queue setup had issues, continuing anyway")
    
    # Start based on mode
    if args.mode == 'consumer':
        start_enhanced_consumer()
    elif args.mode == 'server':
        start_fastapi_with_consumer()
    elif args.mode == 'hybrid':
        # Default: Start FastAPI with embedded consumer
        start_fastapi_with_consumer()

if __name__ == '__main__':
    main()