"""
Base Worker Framework for AI Processing Pipeline
Provides abstract base class for all AI workers with RabbitMQ and MinIO integration
"""

import os
import json
import logging
import sys
from abc import ABC, abstractmethod
from typing import Dict, Any, Optional
import time
import traceback

import pika
import pika.exceptions
from minio import Minio
from minio.error import S3Error
import requests
from dotenv import load_dotenv

# Import shared configuration
from config import RABBITMQ_CONFIG, BUCKETS

# Load environment variables from .env file
load_dotenv()


class BaseWorker(ABC):
    """
    Abstract base class for AI processing workers
    Handles RabbitMQ message consumption, MinIO file operations, error handling, and API callbacks
    """
    
    def __init__(self, 
                 queue_name: str, 
                 worker_name: str,
                 next_queue: Optional[str] = None):
        """
        Initialize base worker
        
        Args:
            queue_name: RabbitMQ queue to consume from
            worker_name: Name of this worker for logging
            next_queue: Optional next queue in the pipeline
        """
        self.queue_name = queue_name
        self.worker_name = worker_name
        self.next_queue = next_queue
        
        # Setup logging
        self.setup_logging()
        
        # Setup connections
        self.setup_connections()
        
        # Ensure required buckets exist
        self.ensure_buckets()
        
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
    
    def setup_connections(self):
        """Setup RabbitMQ and MinIO connections"""
        # RabbitMQ configuration
        rabbitmq_host = os.getenv('RABBITMQ_HOST', 'localhost')
        rabbitmq_port = int(os.getenv('RABBITMQ_PORT', '5672'))
        rabbitmq_user = os.getenv('RABBITMQ_USER', 'guest')
        rabbitmq_password = os.getenv('RABBITMQ_PASSWORD', 'guest')
        rabbitmq_vhost = os.getenv('RABBITMQ_VHOST', 'olgulve')
        
        # Setup RabbitMQ connection with retry logic
        max_retries = 5
        retry_delay = 5
        
        for attempt in range(max_retries):
            try:
                credentials = pika.PlainCredentials(rabbitmq_user, rabbitmq_password)
                parameters = pika.ConnectionParameters(
                    host=rabbitmq_host,
                    port=rabbitmq_port,
                    virtual_host=rabbitmq_vhost,
                    credentials=credentials,
                    heartbeat=RABBITMQ_CONFIG['heartbeat'],
                    blocked_connection_timeout=RABBITMQ_CONFIG['blocked_connection_timeout'],
                    connection_attempts=RABBITMQ_CONFIG['connection_attempts'],
                    retry_delay=RABBITMQ_CONFIG['retry_delay']
                )
                
                self.rabbit_conn = pika.BlockingConnection(parameters)
                self.channel = self.rabbit_conn.channel()
                
                # Declare queue with proper settings from shared config
                try:
                    self.channel.queue_declare(
                        queue=self.queue_name, 
                        durable=RABBITMQ_CONFIG['durable'],
                        arguments={
                            'x-max-priority': RABBITMQ_CONFIG['max_priority'],
                            'x-message-ttl': RABBITMQ_CONFIG['message_ttl']  # Uses centralized TTL config
                        }
                    )
                except pika.exceptions.ChannelClosedByBroker as e:
                    if 'PRECONDITION_FAILED' in str(e):
                        self.logger.warning(f"Queue {self.queue_name} exists with different parameters, "
                                          f"attempting to declare without conflicting arguments: {e}")
                        # Recreate channel after it was closed
                        self.rabbit_conn = pika.BlockingConnection(parameters)
                        self.channel = self.rabbit_conn.channel()
                        # Try declaring without arguments to avoid conflicts
                        self.channel.queue_declare(
                            queue=self.queue_name, 
                            durable=RABBITMQ_CONFIG['durable']
                        )
                    else:
                        raise
                
                # Set QoS for fair dispatch
                self.channel.basic_qos(prefetch_count=RABBITMQ_CONFIG['prefetch_count'])
                
                self.logger.info(f"Connected to RabbitMQ at {rabbitmq_host}:{rabbitmq_port}")
                break
                
            except pika.exceptions.AMQPConnectionError as e:
                if attempt < max_retries - 1:
                    self.logger.warning(f"RabbitMQ connection failed, retrying in {retry_delay}s... ({e})")
                    time.sleep(retry_delay)
                else:
                    self.logger.error(f"Failed to connect to RabbitMQ after {max_retries} attempts")
                    raise
        
        # MinIO configuration
        minio_endpoint = os.getenv('MINIO_ENDPOINT', 'localhost:9000')
        minio_access_key = os.getenv('MINIO_ACCESS_KEY', 'minioadmin')
        minio_secret_key = os.getenv('MINIO_SECRET_KEY', 'minioadmin')
        minio_secure = os.getenv('MINIO_SECURE', 'false').lower() == 'true'
        
        # Setup MinIO client
        self.minio_client = Minio(
            minio_endpoint,
            access_key=minio_access_key,
            secret_key=minio_secret_key,
            secure=minio_secure
        )
        
        self.logger.info(f"Connected to MinIO at {minio_endpoint}")
    
    def ensure_buckets(self):
        """Ensure required MinIO buckets exist"""
        required_buckets = list(BUCKETS.values())
        
        for bucket in required_buckets:
            try:
                if not self.minio_client.bucket_exists(bucket):
                    self.minio_client.make_bucket(bucket)
                    self.logger.info(f"Created bucket: {bucket}")
            except S3Error as e:
                self.logger.warning(f"Could not create bucket {bucket}: {e}")
    
    @abstractmethod
    def process(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process the message - must be implemented by subclasses
        
        Args:
            message: Message data from RabbitMQ
            
        Returns:
            Processing results dictionary
        """
        pass
    
    def download_file(self, bucket: str, object_name: str) -> bytes:
        """
        Download file from MinIO
        
        Args:
            bucket: Bucket name
            object_name: Object path in bucket
            
        Returns:
            File contents as bytes
        """
        try:
            response = self.minio_client.get_object(bucket, object_name)
            data = response.read()
            response.close()
            response.release_conn()
            
            self.logger.info(f"Downloaded {object_name} from {bucket} ({len(data)} bytes)")
            return data
            
        except S3Error as e:
            self.logger.error(f"Error downloading {object_name} from {bucket}: {e}")
            raise
    
    def upload_file(self, bucket: str, object_name: str, data: bytes, 
                   content_type: str = 'application/octet-stream',
                   metadata: Optional[Dict[str, str]] = None) -> bool:
        """
        Upload file to MinIO
        
        Args:
            bucket: Bucket name
            object_name: Object path in bucket
            data: File data as bytes
            content_type: MIME type of the file
            metadata: Optional metadata dictionary
            
        Returns:
            True if successful
        """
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
            
        except S3Error as e:
            self.logger.error(f"Error uploading {object_name} to {bucket}: {e}")
            raise
    
    def send_results_to_api(self, result: Dict[str, Any]) -> bool:
        """
        Send processing results back to the API
        
        Args:
            result: Processing results to send
            
        Returns:
            True if successful
        """
        api_url = os.getenv('API_URL', 'http://localhost:3001')
        endpoint = f"{api_url}/api/ai-results"
        
        try:
            headers = {'Content-Type': 'application/json'}
            
            # Add worker info to result
            result['worker'] = self.worker_name
            result['timestamp'] = time.time()
            
            response = requests.post(
                endpoint, 
                json=result,
                headers=headers,
                timeout=30
            )
            
            if response.status_code in [200, 201, 202]:
                self.logger.info(f"Successfully sent results to API: {response.status_code}")
                return True
            else:
                self.logger.error(f"API returned error {response.status_code}: {response.text}")
                return False
                
        except requests.exceptions.RequestException as e:
            self.logger.error(f"Error sending results to API: {e}")
            return False
    
    def publish_to_next_queue(self, message: Dict[str, Any]) -> bool:
        """
        Publish message to the next queue in the pipeline
        
        Args:
            message: Message to publish
            
        Returns:
            True if successful
        """
        if not self.next_queue:
            return True
        
        try:
            # Ensure next queue exists
            self.channel.queue_declare(queue=self.next_queue, durable=True)
            
            # Publish message
            self.channel.basic_publish(
                exchange='',
                routing_key=self.next_queue,
                body=json.dumps(message),
                properties=pika.BasicProperties(
                    delivery_mode=2,  # Make message persistent
                    content_type='application/json',
                    timestamp=int(time.time())
                )
            )
            
            self.logger.info(f"Published message to {self.next_queue}")
            return True
            
        except Exception as e:
            self.logger.error(f"Error publishing to {self.next_queue}: {e}")
            return False
    
    def update_document_status(self, document_id: str, status: str, 
                              metadata: Optional[Dict[str, Any]] = None) -> bool:
        """
        Update document status in the API
        
        Args:
            document_id: Document ID to update
            status: New status (PENDING, PROCESSING, COMPLETED, FAILED)
            metadata: Optional metadata to include
            
        Returns:
            True if successful
        """
        api_url = os.getenv('API_URL', 'http://localhost:3001')
        endpoint = f"{api_url}/api/documents/{document_id}/status"
        
        try:
            payload = {
                'status': status,
                'metadata': metadata or {}
            }
            
            response = requests.put(
                endpoint,
                json=payload,
                timeout=10
            )
            
            if response.status_code == 200:
                self.logger.info(f"Updated document {document_id} status to {status}")
                return True
            else:
                self.logger.error(f"Failed to update document status: {response.status_code}")
                return False
                
        except requests.exceptions.RequestException as e:
            self.logger.error(f"Error updating document status: {e}")
            return False
    
    def callback(self, ch, method, properties, body):
        """
        RabbitMQ message callback handler
        
        Args:
            ch: Channel
            method: Delivery method
            properties: Message properties
            body: Message body
        """
        try:
            # Parse message
            message = json.loads(body)
            document_id = message.get('documentId')
            
            self.logger.info(f"Processing document {document_id}")
            
            # Update status to processing
            if document_id:
                self.update_document_status(document_id, 'PROCESSING', {
                    'worker': self.worker_name,
                    'started_at': time.time()
                })
            
            # Process the message
            result = self.process(message)
            
            # Send results to API
            if result:
                self.send_results_to_api(result)
                
                # Publish to next queue if configured
                if self.next_queue:
                    next_message = {
                        **message,
                        **result,
                        'previous_worker': self.worker_name
                    }
                    self.publish_to_next_queue(next_message)
            
            # Acknowledge message
            ch.basic_ack(delivery_tag=method.delivery_tag)
            self.logger.info(f"Successfully processed document {document_id}")
            
        except Exception as e:
            self.logger.error(f"Error processing message: {e}")
            self.logger.error(traceback.format_exc())
            
            # Update document status to failed
            try:
                document_id = json.loads(body).get('documentId')
                if document_id:
                    self.update_document_status(document_id, 'FAILED', {
                        'error': str(e),
                        'worker': self.worker_name,
                        'failed_at': time.time()
                    })
            except:
                pass
            
            # Reject message and don't requeue (move to DLQ)
            ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)
    
    def start(self):
        """Start consuming messages from the queue"""
        self.logger.info(f"Starting {self.worker_name} on queue {self.queue_name}...")
        
        try:
            # Start consuming
            self.channel.basic_consume(
                queue=self.queue_name,
                on_message_callback=self.callback,
                auto_ack=False
            )
            
            self.logger.info(f"{self.worker_name} is waiting for messages...")
            self.channel.start_consuming()
            
        except KeyboardInterrupt:
            self.logger.info(f"Stopping {self.worker_name}...")
            self.stop()
        except Exception as e:
            self.logger.error(f"Error in worker: {e}")
            self.stop()
            raise
    
    def stop(self):
        """Stop the worker gracefully"""
        try:
            if self.channel and not self.channel.is_closed:
                self.channel.stop_consuming()
                self.channel.close()
            
            if self.rabbit_conn and not self.rabbit_conn.is_closed:
                self.rabbit_conn.close()
            
            self.logger.info(f"{self.worker_name} stopped successfully")
            
        except Exception as e:
            self.logger.error(f"Error stopping worker: {e}")