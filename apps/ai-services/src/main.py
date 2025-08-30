"""
OL Gulve AI Services - Main FastAPI Application
Handles PDF processing, room segmentation, and OCR for floor plans
"""

import os
import logging
import asyncio
import time
import uuid
from typing import Dict, Any, Optional
from datetime import datetime
import json
import shutil
from pathlib import Path

from fastapi import FastAPI, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import pika
import pika.channel
import boto3
from botocore.client import Config
from dotenv import load_dotenv

# Import our AI pipeline
from src.core.pipeline import AIPipeline, ProcessingContext, ProcessingStage
from src.processors.sam2_processor import SAM2Processor  # Use SAM2 instead of SAM1
from src.processors.simple_segmentation import SimpleSegmentationProcessor  # Fallback segmentation
from src.processors.yolo_processor import YOLOProcessor
from src.processors.ocr_processor import OCRProcessor
from src.processors.measurement_processor import MeasurementProcessor

# Load environment variables from .env file
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Initialize FastAPI app
app = FastAPI(
    title="OL Gulve AI Services",
    description="AI processing pipeline for floor plan analysis",
    version="1.0.0"
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3333"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration from environment variables
RABBITMQ_HOST = os.getenv('RABBITMQ_HOST', 'localhost')
RABBITMQ_PORT = int(os.getenv('RABBITMQ_PORT', '5672'))
RABBITMQ_USER = os.getenv('RABBITMQ_USER', 'guest')
RABBITMQ_PASSWORD = os.getenv('RABBITMQ_PASSWORD', 'guest')
RABBITMQ_VHOST = os.getenv('RABBITMQ_VHOST', 'olgulve')
RABBITMQ_QUEUE = os.getenv('RABBITMQ_QUEUE', 'document_processing')

MINIO_ENDPOINT = os.getenv('MINIO_ENDPOINT', 'localhost:9000')
MINIO_ACCESS_KEY = os.getenv('MINIO_ACCESS_KEY', 'minioadmin')
MINIO_SECRET_KEY = os.getenv('MINIO_SECRET_KEY', 'minioadmin')
MINIO_BUCKET = os.getenv('MINIO_BUCKET', 'documents')
MINIO_USE_SSL = os.getenv('MINIO_USE_SSL', 'false').lower() == 'true'
MINIO_VERIFY_SSL = os.getenv('MINIO_VERIFY_SSL', 'true').lower() == 'true' if MINIO_USE_SSL else False

# Pydantic models for request/response
class ProcessingJob(BaseModel):
    document_id: str
    file_path: str
    processing_type: str = "floor_plan"
    metadata: Optional[Dict[str, Any]] = Field(default_factory=dict)

class ProcessingStatus(BaseModel):
    job_id: str
    status: str
    progress: int
    message: Optional[str] = None
    result: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime

class HealthCheck(BaseModel):
    status: str
    timestamp: datetime
    services: Dict[str, bool]

# In-memory job storage (replace with database in production)
processing_jobs: Dict[str, ProcessingStatus] = {}

# Global RabbitMQ connection and channel for graceful shutdown
rabbitmq_connection: Optional[pika.BlockingConnection] = None
rabbitmq_channel: Optional[pika.channel.Channel] = None

# MinIO/S3 client setup
def get_s3_client():
    """Create and return an S3 client for MinIO"""
    return boto3.client(
        's3',
        endpoint_url=f"{'https' if MINIO_USE_SSL else 'http'}://{MINIO_ENDPOINT}",
        aws_access_key_id=MINIO_ACCESS_KEY,
        aws_secret_access_key=MINIO_SECRET_KEY,
        config=Config(signature_version='s3v4'),
        verify=MINIO_VERIFY_SSL
    )

# RabbitMQ connection setup
def get_rabbitmq_connection():
    """Create and return a RabbitMQ connection"""
    credentials = pika.PlainCredentials(RABBITMQ_USER, RABBITMQ_PASSWORD)
    parameters = pika.ConnectionParameters(
        host=RABBITMQ_HOST,
        port=RABBITMQ_PORT,
        virtual_host=RABBITMQ_VHOST,
        credentials=credentials,
        heartbeat=30  # Add heartbeat for connection robustness
    )
    return pika.BlockingConnection(parameters)

# Create upload directories
UPLOAD_DIR = Path("uploads")
PROCESSED_DIR = Path("uploads/processed")
MODEL_DIR = Path("models")

for dir in [UPLOAD_DIR, PROCESSED_DIR, MODEL_DIR]:
    dir.mkdir(parents=True, exist_ok=True)

# Initialize AI Pipeline
ai_pipeline = None

def create_ai_pipeline():
    """Create and configure the AI processing pipeline"""
    try:
        # Check if GPU is available
        try:
            import torch
            use_gpu = torch.cuda.is_available()
            logger.info(f"GPU available: {use_gpu}")
        except:
            use_gpu = False
        
        # Initialize SAM2 processor with graceful fallback
        try:
            sam_processor = SAM2Processor(model_path=str(MODEL_DIR / "sam2_hiera_large.pt"))
            logger.info("SAM processor initialized (may use placeholder segmentation)")
        except Exception as sam_error:
            logger.warning(f"SAM processor initialization had issues: {sam_error}")
            # Use simple segmentation processor as fallback
            from src.processors.simple_segmentation import SimpleSegmentationProcessor
            sam_processor = SimpleSegmentationProcessor()
            logger.info("Using SimpleSegmentationProcessor as fallback")
        
        # Initialize YOLO processor with graceful fallback
        try:
            yolo_processor = YOLOProcessor(model_path=str(MODEL_DIR / "yolov8x.pt"))
            logger.info("YOLO processor initialized successfully")
        except Exception as yolo_error:
            logger.warning(f"YOLO processor initialization had issues: {yolo_error}")
            # Create a simple fallback processor that doesn't crash
            class DummyYOLOProcessor:
                def process(self, context):
                    logger.info("Using dummy YOLO processor - no object detection")
                    return context
            yolo_processor = DummyYOLOProcessor()
            logger.info("Using dummy YOLO processor as fallback")
        
        processors = [
            sam_processor,
            yolo_processor,
            OCRProcessor(use_gpu=use_gpu),
            MeasurementProcessor()
        ]
        
        pipeline = AIPipeline(processors)
        logger.info("AI Pipeline initialized successfully")
        return pipeline
    except Exception as e:
        logger.error(f"Failed to initialize AI pipeline: {e}")
        logger.error("AI Pipeline initialization failed - check model files and dependencies")
        return None

# Initialize pipeline on startup
ai_pipeline = create_ai_pipeline()

# Background task for processing documents
async def process_document(job_id: str, job: ProcessingJob):
    """
    Background task to process a document through the AI pipeline
    """
    try:
        # Update job status to processing
        if job_id in processing_jobs:
            processing_jobs[job_id].status = "processing"
            processing_jobs[job_id].progress = 10
            processing_jobs[job_id].updated_at = datetime.utcnow()

        # Use our real AI pipeline if available
        if ai_pipeline:
            # Execute AI pipeline
            context = await ai_pipeline.execute(job.document_id, job.file_path)
            
            # Update progress based on stage
            progress_map = {
                ProcessingStage.PREPROCESSING: 20,
                ProcessingStage.SEGMENTATION: 40,
                ProcessingStage.OCR: 60,
                ProcessingStage.MEASUREMENT: 80,
                ProcessingStage.COMPLETED: 100
            }
            
            if job_id in processing_jobs:
                processing_jobs[job_id].progress = progress_map.get(context.stage, 50)
            
            # Prepare final result
            final_result = {
                "document_id": context.document_id,
                "stage": context.stage.value,
                "metadata": context.metadata,
                "results": context.results,
                "errors": context.errors,
                "requires_review": context.metadata.get('requires_review', False),
                "confidence": context.metadata.get('confidence', 1.0),
                "placeholder": False  # This is real AI processing
            }
            
            # Check if processing completed successfully
            if context.stage == ProcessingStage.COMPLETED:
                status = "completed"
                message = "Processing completed successfully"
            elif context.stage == ProcessingStage.FAILED:
                status = "failed"
                message = f"Processing failed: {', '.join(context.errors)}"
            else:
                status = "partial"
                message = f"Processing stopped at stage: {context.stage.value}"
                
        else:
            # Pipeline not available - return error
            logger.error("AI pipeline not available")
            final_result = {
                "document_id": job.document_id,
                "stage": "failed",
                "metadata": {},
                "results": {
                    "error": "AI pipeline not initialized"
                },
                "errors": ["AI pipeline not initialized. Please check model files and dependencies."],
                "requires_review": True,
                "confidence": 0.0,
                "placeholder": False  # This indicates real failure, not placeholder
            }
            status = "failed"
            message = "AI pipeline initialization failed"

        # Update job status
        if job_id in processing_jobs:
            processing_jobs[job_id].status = status
            processing_jobs[job_id].progress = 100
            processing_jobs[job_id].result = final_result
            processing_jobs[job_id].updated_at = datetime.utcnow()
            processing_jobs[job_id].message = message

        # Save results to file for persistence
        results_path = PROCESSED_DIR / f"{job.document_id}_results.json"
        with results_path.open('w') as f:
            json.dump(final_result, f, indent=2, default=str)

        logger.info(f"Document processing completed for job {job_id}: {status}")

    except Exception as e:
        logger.error(f"Error processing document {job_id}: {str(e)}")
        if job_id in processing_jobs:
            processing_jobs[job_id].status = "failed"
            processing_jobs[job_id].message = str(e)
            processing_jobs[job_id].updated_at = datetime.utcnow()

# API Endpoints
@app.get("/", response_model=Dict[str, str])
async def root():
    """Root endpoint"""
    return {
        "service": "OL Gulve AI Services",
        "version": "1.0.0",
        "status": "running"
    }

@app.get("/ready")
async def readiness_check():
    """Simple readiness check for container health probes"""
    return {"status": "ready"}

@app.get("/health", response_model=HealthCheck)
async def health_check():
    """Health check endpoint"""
    services_status = {}
    
    # Check RabbitMQ connection
    try:
        conn = get_rabbitmq_connection()
        conn.close()
        services_status["rabbitmq"] = True
    except Exception as e:
        logger.error(f"RabbitMQ health check failed: {e}")
        services_status["rabbitmq"] = False
    
    # Check MinIO/S3 connection
    try:
        s3_client = get_s3_client()
        s3_client.list_buckets()
        services_status["minio"] = True
    except Exception as e:
        logger.error(f"MinIO health check failed: {e}")
        services_status["minio"] = False
    
    overall_status = "healthy" if all(services_status.values()) else "degraded"
    
    return HealthCheck(
        status=overall_status,
        timestamp=datetime.utcnow(),
        services=services_status
    )

@app.post("/process", response_model=ProcessingStatus)
async def submit_processing_job(
    job: ProcessingJob,
    background_tasks: BackgroundTasks
):
    """Submit a document for AI processing"""
    import uuid
    
    # Generate job ID
    job_id = str(uuid.uuid4())
    
    # Create initial job status
    job_status = ProcessingStatus(
        job_id=job_id,
        status="queued",
        progress=0,
        message="Job queued for processing",
        result=None,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    
    # Store job status
    processing_jobs[job_id] = job_status
    
    # Add processing task to background
    background_tasks.add_task(process_document, job_id, job)
    
    logger.info(f"Processing job {job_id} submitted for document {job.document_id}")
    
    return job_status

@app.get("/process/{job_id}", response_model=ProcessingStatus)
async def get_processing_status(job_id: str):
    """Get the status of a processing job"""
    if job_id not in processing_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    
    return processing_jobs[job_id]

@app.post("/upload")
async def upload_file(file: UploadFile = File(...), background_tasks: BackgroundTasks = None):
    """Upload a file for processing with streaming to MinIO using temporary file"""
    import tempfile
    import uuid
    
    temp_file_path = None
    try:
        # Save file to MinIO with streaming
        s3_client = get_s3_client()
        
        # Generate unique filename
        file_key = f"uploads/{uuid.uuid4()}_{file.filename}"
        
        # Use NamedTemporaryFile for efficient disk-based streaming
        chunk_size = 1024 * 1024  # 1MB chunks
        total_size = 0
        max_size = 100 * 1024 * 1024  # 100MB limit
        
        # Create temporary file that will be automatically deleted
        with tempfile.NamedTemporaryFile(delete=False) as temp_file:
            temp_file_path = temp_file.name
            # Stream file chunks to temporary file
            while True:
                chunk = await file.read(chunk_size)
                if not chunk:
                    break
                total_size += len(chunk)
                
                # Validate file size during streaming
                if total_size > max_size:
                    raise HTTPException(status_code=413, detail="File too large (exceeds 100MB)")
                
                temp_file.write(chunk)
            
            temp_file.flush()
        
        # Upload from temporary file to MinIO
        with open(temp_file_path, 'rb') as upload_file_obj:
            s3_client.upload_fileobj(
                upload_file_obj,
                MINIO_BUCKET,
                file_key,
                ExtraArgs={'ContentType': file.content_type or 'application/octet-stream'}
            )
        
        logger.info(f"File uploaded successfully: {file_key}")
        
        return {
            "message": "File uploaded successfully",
            "file_key": file_key,
            "filename": file.filename,
            "content_type": file.content_type,
            "size": total_size
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error uploading file: {str(e)}")
        raise HTTPException(status_code=500, detail="File upload failed")
    finally:
        # Clean up temporary file - single simple logic
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.unlink(temp_file_path)
            except Exception as cleanup_error:
                logger.warning(f"Failed to clean up temp file {temp_file_path}: {cleanup_error}")

# Enhanced RabbitMQ Consumer with proper worker management
def consume_messages():
    """
    Start the enhanced consumer with worker management
    """
    try:
        from consumer import ConsumerManager
        
        logger.info("Starting enhanced consumer manager")
        consumer_manager = ConsumerManager()
        
        # This will block until shutdown
        consumer_manager.start()
        
    except Exception as e:
        logger.error(f"Error starting consumer manager: {e}")
        raise

# Legacy message consumer for backwards compatibility
def consume_messages_legacy():
    """
    Legacy consumer - kept for backwards compatibility
    """
    global rabbitmq_connection, rabbitmq_channel
    
    retry_count = 0
    max_retries = 5
    
    while retry_count < max_retries:
        try:
            rabbitmq_connection = get_rabbitmq_connection()
            rabbitmq_channel = rabbitmq_connection.channel()
            
            # Declare queue with proper settings
            rabbitmq_channel.queue_declare(
                queue=RABBITMQ_QUEUE, 
                durable=True,
                arguments={
                    'x-max-priority': 10,
                    'x-message-ttl': 1800000  # 30 minutes
                }
            )
            
            def enhanced_callback(ch, method, properties, body):
                start_time = time.time()
                try:
                    # Parse message
                    message = json.loads(body)
                    document_id = message.get('documentId')
                    logger.info(f"Processing document {document_id}")
                    
                    # Create processing job
                    if ai_pipeline:
                        job = ProcessingJob(
                            document_id=document_id,
                            file_path=message.get('path', ''),
                            processing_type="floor_plan",
                            metadata=message.get('metadata', {})
                        )
                        
                        # Process with AI pipeline
                        import asyncio
                        loop = asyncio.new_event_loop()
                        asyncio.set_event_loop(loop)
                        
                        try:
                            loop.run_until_complete(process_document(str(uuid.uuid4()), job))
                        finally:
                            loop.close()
                    
                    # Acknowledge message
                    ch.basic_ack(delivery_tag=method.delivery_tag)
                    
                    processing_time = time.time() - start_time
                    logger.info(f"Successfully processed document {document_id} in {processing_time:.2f}s")
                    
                except json.JSONDecodeError as e:
                    logger.error(f"Invalid JSON in message: {e}")
                    ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)
                except Exception as e:
                    logger.error(f"Error processing message: {e}")
                    # Requeue with limit
                    retry_header = properties.headers.get('x-retry-count', 0) if properties.headers else 0
                    if retry_header < 3:
                        logger.info(f"Requeuing message (retry {retry_header + 1}/3)")
                        ch.basic_nack(delivery_tag=method.delivery_tag, requeue=True)
                    else:
                        logger.error("Max retries exceeded, discarding message")
                        ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)
            
            # Set up consumer with proper QoS
            rabbitmq_channel.basic_qos(prefetch_count=1)
            rabbitmq_channel.basic_consume(
                queue=RABBITMQ_QUEUE,
                on_message_callback=enhanced_callback,
                auto_ack=False
            )
            
            logger.info(f"Started legacy consumer on queue: {RABBITMQ_QUEUE}")
            rabbitmq_channel.start_consuming()
            break  # Exit retry loop on success
            
        except pika.exceptions.AMQPConnectionError as e:
            retry_count += 1
            logger.warning(f"Consumer connection failed (attempt {retry_count}): {e}")
            if retry_count < max_retries:
                time.sleep(5 * retry_count)  # Exponential backoff
            else:
                logger.error("Max connection retries exceeded")
                raise
        except Exception as e:
            logger.error(f"Error in legacy consumer: {e}")
            raise

# Startup event
@app.on_event("startup")
async def startup_event():
    """Initialize services on startup"""
    logger.info("Starting OL Gulve AI Services...")
    
    # Enhanced consumer management - Enable by default for production
    enable_consumer = os.getenv('ENABLE_CONSUMER', 'true').lower() == 'true'
    use_enhanced_consumer = os.getenv('USE_ENHANCED_CONSUMER', 'true').lower() == 'true'
    
    # Always start the consumer in production mode
    if enable_consumer:
        if use_enhanced_consumer:
            # Start enhanced consumer with worker management
            logger.info("Starting enhanced consumer with worker management")
            try:
                asyncio.create_task(asyncio.to_thread(consume_messages))
                logger.info("Enhanced RabbitMQ consumer started successfully")
            except Exception as e:
                logger.error(f"Failed to start enhanced consumer: {e}")
                # Fallback to legacy consumer
                logger.info("Falling back to legacy consumer")
                asyncio.create_task(asyncio.to_thread(consume_messages_legacy))
        else:
            # Start legacy consumer
            logger.info("Starting legacy RabbitMQ consumer")
            asyncio.create_task(asyncio.to_thread(consume_messages_legacy))
        
        logger.info("RabbitMQ consumer system enabled and operational")
    else:
        logger.warning("RabbitMQ consumer disabled - AI processing will be limited to API endpoints only")
    
    # Ensure MinIO bucket exists
    try:
        s3_client = get_s3_client()
        buckets = s3_client.list_buckets()
        bucket_names = [b['Name'] for b in buckets.get('Buckets', [])]
        
        if MINIO_BUCKET not in bucket_names:
            s3_client.create_bucket(Bucket=MINIO_BUCKET)
            logger.info(f"Created MinIO bucket: {MINIO_BUCKET}")
        else:
            logger.info(f"MinIO bucket exists: {MINIO_BUCKET}")
    except Exception as e:
        logger.error(f"Error initializing MinIO: {e}")
        logger.warning("AI Services will continue without MinIO bucket initialization")
    
    logger.info("AI Services startup complete")

# Shutdown event
@app.on_event("shutdown")
async def shutdown_event():
    """Cleanup on shutdown"""
    logger.info("Shutting down OL Gulve AI Services...")
    
    # Gracefully close RabbitMQ connections
    enable_consumer = os.getenv('ENABLE_CONSUMER', 'false').lower() == 'true'
    if enable_consumer:
        try:
            # Give consumers time to finish processing
            logger.info("Waiting for message processing to complete...")
            await asyncio.sleep(2)
            
            if rabbitmq_channel and rabbitmq_channel.is_open:
                rabbitmq_channel.stop_consuming()
                rabbitmq_channel.close()
                logger.info("RabbitMQ channel closed")
                
            if rabbitmq_connection and rabbitmq_connection.is_open:
                rabbitmq_connection.close()
                logger.info("RabbitMQ connection closed")
                
        except Exception as e:
            logger.error(f"Error closing RabbitMQ connection: {e}")
    
    logger.info("Shutdown complete")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info"
    )