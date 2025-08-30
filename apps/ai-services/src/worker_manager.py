"""
Enhanced Worker Management System
Provides robust worker lifecycle management, retry logic, and monitoring
"""

import os
import json
import logging
import sys
import time
import signal
import threading
from abc import ABC, abstractmethod
from typing import Dict, Any, Optional, Callable, List
from datetime import datetime, timedelta
from dataclasses import dataclass
from enum import Enum

import pika
import pika.exceptions
from minio import Minio
from minio.error import S3Error
import requests
from dotenv import load_dotenv

from config import RABBITMQ_CONFIG, BUCKETS, HEALTH_CHECK_CONFIG, MONITORING_CONFIG

# Load environment variables
import pathlib
env_path = pathlib.Path(__file__).parent.parent / '.env'
load_dotenv(dotenv_path=env_path)


class WorkerStatus(Enum):
    """Worker status enumeration"""
    INITIALIZING = "initializing"
    RUNNING = "running"
    STOPPING = "stopping"
    STOPPED = "stopped"
    ERROR = "error"
    UNHEALTHY = "unhealthy"


@dataclass
class ProcessingMetrics:
    """Metrics for worker processing"""
    messages_processed: int = 0
    messages_failed: int = 0
    messages_retried: int = 0
    processing_time_total: float = 0.0
    last_processed_at: Optional[datetime] = None
    error_rate: float = 0.0
    
    def update_success(self, processing_time: float):
        """Update metrics for successful processing"""
        self.messages_processed += 1
        self.processing_time_total += processing_time
        self.last_processed_at = datetime.utcnow()
        self._calculate_error_rate()
    
    def update_failure(self):
        """Update metrics for failed processing"""
        self.messages_failed += 1
        self._calculate_error_rate()
    
    def update_retry(self):
        """Update metrics for retry"""
        self.messages_retried += 1
    
    def _calculate_error_rate(self):
        """Calculate current error rate"""
        total = self.messages_processed + self.messages_failed
        if total > 0:
            self.error_rate = self.messages_failed / total
    
    @property
    def average_processing_time(self) -> float:
        """Calculate average processing time"""
        if self.messages_processed > 0:
            return self.processing_time_total / self.messages_processed
        return 0.0


class RetryManager:
    """Manages retry logic with exponential backoff"""
    
    def __init__(self, max_retries: int = None, backoff_factor: float = None, 
                 initial_delay: int = None):
        self.max_retries = max_retries or RABBITMQ_CONFIG['max_retries']
        self.backoff_factor = backoff_factor or RABBITMQ_CONFIG['retry_backoff_factor']
        self.initial_delay = initial_delay or RABBITMQ_CONFIG['initial_retry_delay']
        
    def calculate_delay(self, attempt: int) -> float:
        """Calculate retry delay with exponential backoff"""
        return self.initial_delay * (self.backoff_factor ** attempt)
    
    def should_retry(self, attempt: int, error: Exception) -> bool:
        """Determine if we should retry based on attempt count and error type"""
        if attempt >= self.max_retries:
            return False
        
        # Don't retry certain types of errors
        non_retryable_errors = (
            ValueError,
            KeyError,
            TypeError,
            json.JSONDecodeError
        )
        
        if isinstance(error, non_retryable_errors):
            return False
        
        return True


class DeadLetterQueueManager:
    """Manages dead letter queue operations"""
    
    def __init__(self, channel, logger):
        self.channel = channel
        self.logger = logger
        self.dlq_exchange = RABBITMQ_CONFIG['dlq_exchange']
        self.setup_dlq()
    
    def setup_dlq(self):
        """Setup dead letter queue and exchange"""
        try:
            # Declare DLQ exchange
            self.channel.exchange_declare(
                exchange=self.dlq_exchange,
                exchange_type='direct',
                durable=True
            )
            
            # Declare DLQ queue for each main queue
            for queue_name in ['pdf.uploaded', 'images.ready', 'rooms.detected', 'objects.detected']:
                dlq_name = f"{queue_name}.dlq"
                self.channel.queue_declare(
                    queue=dlq_name,
                    durable=True,
                    arguments={
                        'x-message-ttl': RABBITMQ_CONFIG['dlq_ttl']
                    }
                )
                
                # Bind DLQ to exchange
                self.channel.queue_bind(
                    exchange=self.dlq_exchange,
                    queue=dlq_name,
                    routing_key=queue_name
                )
            
            self.logger.info("Dead letter queue setup completed")
            
        except Exception as e:
            self.logger.error(f"Error setting up DLQ: {e}")
            raise
    
    def send_to_dlq(self, original_queue: str, message: Dict[str, Any], 
                   error: str, retry_count: int):
        """Send message to dead letter queue"""
        try:
            dlq_message = {
                'originalMessage': message,
                'originalQueue': original_queue,
                'errorReason': error,
                'retryCount': retry_count,
                'dlqTimestamp': datetime.utcnow().isoformat(),
                'headers': {
                    'x-death-reason': error,
                    'x-original-queue': original_queue
                }
            }
            
            self.channel.basic_publish(
                exchange=self.dlq_exchange,
                routing_key=original_queue,
                body=json.dumps(dlq_message),
                properties=pika.BasicProperties(
                    delivery_mode=2,
                    headers=dlq_message['headers']
                )
            )
            
            self.logger.info(f"Sent message to DLQ for queue {original_queue}")
            
        except Exception as e:
            self.logger.error(f"Error sending message to DLQ: {e}")


class WorkerHealthChecker:
    """Monitors worker health and provides health check endpoints"""
    
    def __init__(self, worker_manager):
        self.worker_manager = worker_manager
        self.logger = worker_manager.logger
        self.is_running = False
        self.health_thread = None
        self.last_health_check = datetime.utcnow()
        self.consecutive_failures = 0
    
    def start(self):
        """Start health check monitoring"""
        if not HEALTH_CHECK_CONFIG['enabled']:
            return
        
        self.is_running = True
        self.health_thread = threading.Thread(target=self._health_check_loop, daemon=True)
        self.health_thread.start()
        self.logger.info("Health checker started")
    
    def stop(self):
        """Stop health check monitoring"""
        self.is_running = False
        if self.health_thread:
            self.health_thread.join(timeout=5)
    
    def _health_check_loop(self):
        """Main health check loop"""
        while self.is_running:
            try:
                self._perform_health_check()
                self.consecutive_failures = 0
                time.sleep(HEALTH_CHECK_CONFIG['interval'])
            except Exception as e:
                self.consecutive_failures += 1
                self.logger.warning(f"Health check failed: {e}")
                
                if self.consecutive_failures >= HEALTH_CHECK_CONFIG['max_failures']:
                    self.logger.error(f"Worker unhealthy after {self.consecutive_failures} failures")
                    self.worker_manager.status = WorkerStatus.UNHEALTHY
                
                time.sleep(HEALTH_CHECK_CONFIG['interval'])
    
    def _perform_health_check(self):
        """Perform health checks"""
        # Check RabbitMQ connection
        if not self.worker_manager.rabbit_conn or self.worker_manager.rabbit_conn.is_closed:
            raise Exception("RabbitMQ connection not available")
        
        # Check MinIO connection
        try:
            self.worker_manager.minio_client.bucket_exists(BUCKETS['RAW_PDFS'])
        except Exception as e:
            raise Exception(f"MinIO connection failed: {e}")
        
        # Check message processing
        time_since_last_process = datetime.utcnow() - (
            self.worker_manager.metrics.last_processed_at or datetime.utcnow()
        )
        
        if time_since_last_process > timedelta(minutes=30):
            self.logger.warning("No messages processed in the last 30 minutes")
        
        self.last_health_check = datetime.utcnow()
    
    def get_health_status(self) -> Dict[str, Any]:
        """Get current health status"""
        return {
            'status': self.worker_manager.status.value,
            'last_health_check': self.last_health_check.isoformat(),
            'consecutive_failures': self.consecutive_failures,
            'metrics': {
                'messages_processed': self.worker_manager.metrics.messages_processed,
                'messages_failed': self.worker_manager.metrics.messages_failed,
                'error_rate': self.worker_manager.metrics.error_rate,
                'average_processing_time': self.worker_manager.metrics.average_processing_time,
                'last_processed_at': (
                    self.worker_manager.metrics.last_processed_at.isoformat()
                    if self.worker_manager.metrics.last_processed_at else None
                )
            }
        }


class EnhancedWorkerManager(ABC):
    """
    Enhanced base worker manager with retry logic, DLQ, and health monitoring
    """
    
    def __init__(self, queue_name: str, worker_name: str, 
                 next_queue: Optional[str] = None):
        self.queue_name = queue_name
        self.worker_name = worker_name
        self.next_queue = next_queue
        
        # Worker state
        self.status = WorkerStatus.INITIALIZING
        self.metrics = ProcessingMetrics()
        self.shutdown_requested = False
        
        # Components
        self.retry_manager = RetryManager()
        self.dlq_manager = None
        self.health_checker = None
        
        # Setup
        self.setup_logging()
        self.setup_signal_handlers()
        self.setup_connections()
        self.setup_components()
        
        self.status = WorkerStatus.RUNNING
        self.logger.info(f"{self.worker_name} initialized successfully")
    
    def setup_logging(self):
        """Configure logging for the worker"""
        logging.basicConfig(
            level=logging.INFO,
            format=f'[{self.worker_name}] %(asctime)s - %(levelname)s - %(message)s',
            handlers=[
                logging.StreamHandler(sys.stdout)
            ]
        )
        self.logger = logging.getLogger(self.worker_name)
    
    def setup_signal_handlers(self):
        """Setup signal handlers for graceful shutdown"""
        signal.signal(signal.SIGINT, self._signal_handler)
        signal.signal(signal.SIGTERM, self._signal_handler)
    
    def _signal_handler(self, signum, frame):
        """Handle shutdown signals"""
        self.logger.info(f"Received signal {signum}, initiating graceful shutdown")
        self.shutdown_requested = True
        self.stop()
    
    def setup_connections(self):
        """Setup RabbitMQ and MinIO connections with retry logic"""
        self._setup_rabbitmq()
        self._setup_minio()
        self._ensure_buckets()
    
    def _setup_rabbitmq(self):
        """Setup RabbitMQ connection with retry logic"""
        max_retries = 10
        retry_delay = 5
        
        for attempt in range(max_retries):
            try:
                user = os.getenv('RABBITMQ_USER', 'guest')
                password = os.getenv('RABBITMQ_PASSWORD', 'guest')
                vhost = os.getenv('RABBITMQ_VHOST', 'olgulve')
                host = os.getenv('RABBITMQ_HOST', 'localhost')
                port = int(os.getenv('RABBITMQ_PORT', '5672'))
                
                self.logger.info(f"Connecting to RabbitMQ: {user}@{host}:{port}/{vhost}")
                
                credentials = pika.PlainCredentials(user, password)
                
                parameters = pika.ConnectionParameters(
                    host=host,
                    port=port,
                    virtual_host=vhost,
                    credentials=credentials,
                    heartbeat=RABBITMQ_CONFIG['heartbeat'],
                    blocked_connection_timeout=RABBITMQ_CONFIG['blocked_connection_timeout'],
                    connection_attempts=RABBITMQ_CONFIG['connection_attempts'],
                    retry_delay=RABBITMQ_CONFIG['retry_delay']
                )
                
                self.rabbit_conn = pika.BlockingConnection(parameters)
                self.channel = self.rabbit_conn.channel()
                
                # Declare main queue with DLQ configuration
                try:
                    self.channel.queue_declare(
                        queue=self.queue_name,
                        durable=RABBITMQ_CONFIG['durable'],
                        arguments={
                            'x-max-priority': RABBITMQ_CONFIG['max_priority'],
                            'x-message-ttl': RABBITMQ_CONFIG['message_ttl'],
                            'x-dead-letter-exchange': RABBITMQ_CONFIG['dlq_exchange'],
                            'x-dead-letter-routing-key': self.queue_name
                        }
                    )
                except pika.exceptions.ChannelClosedByBroker as e:
                    if 'PRECONDITION_FAILED' in str(e):
                        self.logger.warning(f"Queue {self.queue_name} exists with different parameters, "
                                          f"attempting to declare without conflicting arguments: {e}")
                        # Recreate channel after it was closed
                        self.channel = self.rabbit_conn.channel()
                        # Try declaring without TTL to avoid conflicts
                        self.channel.queue_declare(
                            queue=self.queue_name,
                            durable=RABBITMQ_CONFIG['durable']
                        )
                    else:
                        raise
                
                self.channel.basic_qos(prefetch_count=RABBITMQ_CONFIG['prefetch_count'])
                
                self.logger.info(f"Connected to RabbitMQ (attempt {attempt + 1})")
                break
                
            except pika.exceptions.AMQPConnectionError as e:
                if attempt < max_retries - 1:
                    self.logger.warning(f"RabbitMQ connection failed, retrying in {retry_delay}s: {e}")
                    time.sleep(retry_delay)
                    retry_delay = min(retry_delay * 2, 60)  # Exponential backoff
                else:
                    self.logger.error(f"Failed to connect to RabbitMQ after {max_retries} attempts")
                    raise
    
    def _setup_minio(self):
        """Setup MinIO connection"""
        self.minio_client = Minio(
            os.getenv('MINIO_ENDPOINT', 'localhost:9000'),
            access_key=os.getenv('MINIO_ACCESS_KEY', 'minioadmin'),
            secret_key=os.getenv('MINIO_SECRET_KEY', 'minioadmin'),
            secure=os.getenv('MINIO_SECURE', 'false').lower() == 'true'
        )
        
        self.logger.info("Connected to MinIO")
    
    def _ensure_buckets(self):
        """Ensure required MinIO buckets exist"""
        for bucket in BUCKETS.values():
            try:
                if not self.minio_client.bucket_exists(bucket):
                    self.minio_client.make_bucket(bucket)
                    self.logger.info(f"Created bucket: {bucket}")
            except S3Error as e:
                self.logger.warning(f"Could not create bucket {bucket}: {e}")
    
    def setup_components(self):
        """Setup DLQ manager and health checker"""
        self.dlq_manager = DeadLetterQueueManager(self.channel, self.logger)
        self.health_checker = WorkerHealthChecker(self)
        self.health_checker.start()
    
    def download_file(self, bucket: str, object_name: str) -> bytes:
        """Download file from MinIO"""
        try:
            response = self.minio_client.get_object(bucket, object_name)
            data = response.read()
            response.close()
            response.release_conn()
            
            self.logger.info(f"Downloaded {object_name} from {bucket} ({len(data)} bytes)")
            return data
            
        except Exception as e:
            self.logger.error(f"Error downloading {object_name} from {bucket}: {e}")
            raise
    
    def upload_file(self, bucket: str, object_name: str, data: bytes, 
                   content_type: str = 'application/octet-stream',
                   metadata: Optional[Dict[str, str]] = None) -> bool:
        """Upload file to MinIO"""
        try:
            import io
            
            # Prepare metadata
            if metadata is None:
                metadata = {}
            metadata['worker'] = self.worker_name
            metadata['processed_at'] = str(time.time())
            
            # Upload to MinIO
            result = self.minio_client.put_object(
                bucket,
                object_name,
                io.BytesIO(data),
                length=len(data),
                content_type=content_type,
                metadata=metadata
            )
            
            self.logger.info(f"Uploaded {object_name} to {bucket} ({len(data)} bytes)")
            return True
            
        except Exception as e:
            self.logger.error(f"Error uploading {object_name} to {bucket}: {e}")
            raise
    
    @abstractmethod
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Process the message - must be implemented by subclasses"""
        pass
    
    def enhanced_callback(self, ch, method, properties, body):
        """Enhanced message callback with retry logic and error handling"""
        start_time = time.time()
        message = None
        document_id = None
        
        try:
            # Parse message
            message = json.loads(body)
            document_id = message.get('documentId')
            retry_count = int(properties.headers.get('x-retry-count', 0)) if properties.headers else 0
            
            self.logger.info(f"Processing document {document_id} (retry: {retry_count})")
            
            # Update document status
            if document_id:
                self.update_document_status(document_id, 'PROCESSING', {
                    'worker': self.worker_name,
                    'started_at': time.time(),
                    'retry_count': retry_count
                })
            
            # Process the message
            result = self.process_message(message)
            
            # Update metrics
            processing_time = time.time() - start_time
            self.metrics.update_success(processing_time)
            
            # Send results and continue pipeline
            if result:
                self.send_results_to_api(result)
                
                if self.next_queue:
                    next_message = {**message, **result, 'previous_worker': self.worker_name}
                    self.publish_to_next_queue(next_message)
            
            # Acknowledge message
            ch.basic_ack(delivery_tag=method.delivery_tag)
            self.logger.info(f"Successfully processed document {document_id} in {processing_time:.2f}s")
            
        except Exception as e:
            self.metrics.update_failure()
            processing_time = time.time() - start_time
            
            self.logger.error(f"Error processing message: {e}", exc_info=True)
            
            # Determine retry strategy
            retry_count = int(properties.headers.get('x-retry-count', 0)) if properties.headers else 0
            
            if self.retry_manager.should_retry(retry_count, e):
                self.metrics.update_retry()
                self._retry_message(ch, method, properties, body, message, e, retry_count)
            else:
                self._handle_final_failure(ch, method, message, e, retry_count, document_id)
    
    def _retry_message(self, ch, method, properties, body, message, error, retry_count):
        """Retry message with exponential backoff"""
        delay = self.retry_manager.calculate_delay(retry_count)
        new_retry_count = retry_count + 1
        
        self.logger.warning(f"Retrying message (attempt {new_retry_count}) after {delay}s delay")
        
        # Update headers for retry
        headers = dict(properties.headers) if properties.headers else {}
        headers['x-retry-count'] = new_retry_count
        headers['x-retry-reason'] = str(error)
        headers['x-retry-timestamp'] = datetime.utcnow().isoformat()
        
        # Republish with delay (using TTL and DLX pattern)
        retry_queue = f"{self.queue_name}.retry.{int(delay)}"
        
        # Declare temporary retry queue with TTL
        self.channel.queue_declare(
            queue=retry_queue,
            durable=True,
            arguments={
                'x-message-ttl': int(delay * 1000),
                'x-dead-letter-exchange': '',
                'x-dead-letter-routing-key': self.queue_name
            }
        )
        
        # Publish to retry queue
        self.channel.basic_publish(
            exchange='',
            routing_key=retry_queue,
            body=body,
            properties=pika.BasicProperties(
                headers=headers,
                delivery_mode=2
            )
        )
        
        # Acknowledge original message
        ch.basic_ack(delivery_tag=method.delivery_tag)
    
    def _handle_final_failure(self, ch, method, message, error, retry_count, document_id):
        """Handle final failure by sending to DLQ"""
        self.logger.error(f"Message failed after {retry_count} retries, sending to DLQ")
        
        # Send to DLQ
        if self.dlq_manager:
            self.dlq_manager.send_to_dlq(
                self.queue_name, 
                message or {}, 
                str(error), 
                retry_count
            )
        
        # Update document status
        if document_id:
            self.update_document_status(document_id, 'FAILED', {
                'error': str(error),
                'worker': self.worker_name,
                'retry_count': retry_count,
                'failed_at': time.time()
            })
        
        # Acknowledge message (remove from main queue)
        ch.basic_ack(delivery_tag=method.delivery_tag)
    
    def update_document_status(self, document_id: str, status: str, metadata: Dict[str, Any]) -> bool:
        """Update document status in API"""
        api_url = os.getenv('API_URL', 'http://localhost:3001')
        endpoint = f"{api_url}/api/documents/{document_id}/status"
        
        try:
            response = requests.put(
                endpoint,
                json={'status': status, 'metadata': metadata},
                timeout=10
            )
            return response.status_code == 200
        except Exception as e:
            self.logger.error(f"Failed to update document status: {e}")
            return False
    
    def send_results_to_api(self, result: Dict[str, Any]) -> bool:
        """Send processing results to API"""
        api_url = os.getenv('API_URL', 'http://localhost:3001')
        endpoint = f"{api_url}/api/ai-results"
        
        try:
            result['worker'] = self.worker_name
            result['timestamp'] = time.time()
            
            response = requests.post(endpoint, json=result, timeout=30)
            return response.status_code in [200, 201, 202]
        except Exception as e:
            self.logger.error(f"Failed to send results to API: {e}")
            return False
    
    def publish_to_next_queue(self, message: Dict[str, Any]) -> bool:
        """Publish message to next queue"""
        if not self.next_queue:
            return True
        
        try:
            self.channel.basic_publish(
                exchange='',
                routing_key=self.next_queue,
                body=json.dumps(message),
                properties=pika.BasicProperties(
                    delivery_mode=2,
                    content_type='application/json',
                    timestamp=int(time.time())
                )
            )
            return True
        except Exception as e:
            self.logger.error(f"Failed to publish to {self.next_queue}: {e}")
            return False
    
    def start(self):
        """Start consuming messages"""
        self.logger.info(f"Starting {self.worker_name} on queue {self.queue_name}")
        
        try:
            self.channel.basic_consume(
                queue=self.queue_name,
                on_message_callback=self.enhanced_callback,
                auto_ack=False
            )
            
            self.logger.info(f"{self.worker_name} is waiting for messages...")
            
            while not self.shutdown_requested:
                try:
                    self.rabbit_conn.process_data_events(time_limit=1)
                except pika.exceptions.AMQPError as e:
                    if not self.shutdown_requested:
                        self.logger.error(f"AMQP error: {e}")
                        self._reconnect()
                        
        except KeyboardInterrupt:
            self.logger.info("Received interrupt signal")
        except Exception as e:
            self.logger.error(f"Unexpected error in worker: {e}", exc_info=True)
            self.status = WorkerStatus.ERROR
        finally:
            self.stop()
    
    def _reconnect(self):
        """Reconnect to RabbitMQ"""
        self.logger.info("Attempting to reconnect to RabbitMQ...")
        try:
            if self.rabbit_conn and not self.rabbit_conn.is_closed:
                self.rabbit_conn.close()
            
            self._setup_rabbitmq()
            self.dlq_manager = DeadLetterQueueManager(self.channel, self.logger)
            self.logger.info("Reconnected to RabbitMQ")
        except Exception as e:
            self.logger.error(f"Failed to reconnect: {e}")
            time.sleep(5)
    
    def stop(self):
        """Stop worker gracefully"""
        if self.status == WorkerStatus.STOPPED:
            return
        
        self.status = WorkerStatus.STOPPING
        self.logger.info(f"Stopping {self.worker_name}...")
        
        try:
            # Stop health checker
            if self.health_checker:
                self.health_checker.stop()
            
            # Stop consuming
            if self.channel and not self.channel.is_closed:
                self.channel.stop_consuming()
                
                # Wait for any in-flight messages
                time.sleep(1)
                self.channel.close()
            
            # Close connection
            if self.rabbit_conn and not self.rabbit_conn.is_closed:
                self.rabbit_conn.close()
            
            self.status = WorkerStatus.STOPPED
            self.logger.info(f"{self.worker_name} stopped successfully")
            
        except Exception as e:
            self.logger.error(f"Error during shutdown: {e}")
            self.status = WorkerStatus.ERROR
    
    def get_status(self) -> Dict[str, Any]:
        """Get worker status and metrics"""
        health_status = self.health_checker.get_health_status() if self.health_checker else {}
        
        return {
            'worker_name': self.worker_name,
            'queue_name': self.queue_name,
            'status': self.status.value,
            'health': health_status,
            'uptime': time.time() - (self.metrics.last_processed_at.timestamp() if self.metrics.last_processed_at else time.time())
        }