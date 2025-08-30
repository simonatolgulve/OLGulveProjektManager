"""
Training Job Scheduler

Automated training job submission, scheduling, and management with
support for distributed training, resource allocation, and failure recovery.
"""

import os
import sys
import logging
import json
import yaml
import time
import subprocess
from typing import Dict, Any, Optional, List, Union, Callable
from pathlib import Path
from datetime import datetime, timedelta
from enum import Enum
from dataclasses import dataclass, asdict
import schedule
import threading
import queue
import tempfile

import torch
import psutil
import redis
import requests

from ..config import TRAINING_CONFIG, DISTRIBUTED_CONFIG, MLFLOW_CONFIG
from ..mlflow_manager import MLflowManager
from ..distributed_training import GPUResourceManager, TrainingJobSubmitter
from ..hyperparameter_tuning import OptunaManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class JobStatus(Enum):
    """Training job status enum"""
    PENDING = "pending"
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
    TIMEOUT = "timeout"


class JobPriority(Enum):
    """Training job priority enum"""
    LOW = 1
    NORMAL = 2
    HIGH = 3
    CRITICAL = 4


@dataclass
class TrainingJob:
    """Training job specification"""
    job_id: str
    job_name: str
    workflow_type: str  # 'floor_plan', 'room_detection', 'text_extraction', 'danish_nlp'
    config: Dict[str, Any]
    priority: JobPriority
    status: JobStatus
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    gpu_requirements: int = 1
    memory_requirements: int = 8  # GB
    timeout_minutes: int = 480  # 8 hours
    max_retries: int = 3
    retry_count: int = 0
    tags: Optional[Dict[str, str]] = None
    dependencies: Optional[List[str]] = None
    output_dir: Optional[str] = None
    log_file: Optional[str] = None
    error_message: Optional[str] = None
    metrics: Optional[Dict[str, Any]] = None


class TrainingJobScheduler:
    """
    Comprehensive training job scheduler
    
    Features:
    - Job queuing and prioritization
    - Resource management and allocation
    - Distributed training support
    - Automatic retry and failure recovery
    - Job monitoring and logging
    - Schedule-based training
    - Integration with MLflow and monitoring systems
    """
    
    def __init__(self,
                 redis_host: str = "localhost",
                 redis_port: int = 6379,
                 redis_db: int = 0,
                 max_concurrent_jobs: int = 4,
                 resource_check_interval: int = 30):
        """
        Initialize training job scheduler
        
        Args:
            redis_host: Redis host for job queue
            redis_port: Redis port
            redis_db: Redis database number
            max_concurrent_jobs: Maximum concurrent training jobs
            resource_check_interval: Resource check interval in seconds
        """
        self.max_concurrent_jobs = max_concurrent_jobs
        self.resource_check_interval = resource_check_interval
        
        # Initialize components
        self.gpu_manager = GPUResourceManager()
        self.job_submitter = TrainingJobSubmitter()
        self.mlflow_manager = MLflowManager(experiment_name="training_scheduler")
        
        # Job storage
        try:
            self.redis_client = redis.Redis(
                host=redis_host,
                port=redis_port,
                db=redis_db,
                decode_responses=True
            )
            # Test Redis connection
            self.redis_client.ping()
            logger.info("Connected to Redis job queue")
        except Exception as e:
            logger.warning(f"Redis connection failed: {e}. Using in-memory queue.")
            self.redis_client = None
            self._job_queue = queue.PriorityQueue()
            self._jobs = {}
        
        # Running jobs tracking
        self.running_jobs: Dict[str, subprocess.Popen] = {}
        self.job_threads: Dict[str, threading.Thread] = {}
        
        # Scheduler components
        self.scheduler_thread = None
        self.resource_monitor_thread = None
        self.running = False
        
        # Job templates
        self.job_templates = self._load_job_templates()
        
        logger.info(f"Initialized TrainingJobScheduler with max {max_concurrent_jobs} concurrent jobs")
    
    def _load_job_templates(self) -> Dict[str, Dict]:
        """Load job templates for different training workflows"""
        templates = {
            'floor_plan_classification': {
                'workflow_type': 'floor_plan',
                'script_path': 'src/training/scripts/train_floor_plan.py',
                'default_config': {
                    'task': 'classification',
                    'batch_size': 16,
                    'learning_rate': 1e-4,
                    'epochs': 50
                },
                'gpu_requirements': 1,
                'memory_requirements': 8,
                'timeout_minutes': 240
            },
            'floor_plan_segmentation': {
                'workflow_type': 'floor_plan',
                'script_path': 'src/training/scripts/train_floor_plan.py',
                'default_config': {
                    'task': 'segmentation',
                    'batch_size': 8,
                    'learning_rate': 1e-4,
                    'epochs': 100
                },
                'gpu_requirements': 1,
                'memory_requirements': 12,
                'timeout_minutes': 480
            },
            'room_detection': {
                'workflow_type': 'room_detection',
                'script_path': 'src/training/scripts/train_yolo.py',
                'default_config': {
                    'model_size': 'x',
                    'batch_size': 16,
                    'epochs': 300
                },
                'gpu_requirements': 1,
                'memory_requirements': 16,
                'timeout_minutes': 720
            },
            'text_detection': {
                'workflow_type': 'text_extraction',
                'script_path': 'src/training/scripts/train_text_extraction.py',
                'default_config': {
                    'task': 'detection',
                    'batch_size': 8,
                    'epochs': 100
                },
                'gpu_requirements': 1,
                'memory_requirements': 10,
                'timeout_minutes': 360
            },
            'text_recognition': {
                'workflow_type': 'text_extraction',
                'script_path': 'src/training/scripts/train_text_extraction.py',
                'default_config': {
                    'task': 'recognition',
                    'batch_size': 16,
                    'epochs': 50
                },
                'gpu_requirements': 1,
                'memory_requirements': 8,
                'timeout_minutes': 240
            },
            'danish_classification': {
                'workflow_type': 'danish_nlp',
                'script_path': 'src/training/scripts/train_danish_nlp.py',
                'default_config': {
                    'task_type': 'classification',
                    'batch_size': 32,
                    'epochs': 10
                },
                'gpu_requirements': 1,
                'memory_requirements': 6,
                'timeout_minutes': 120
            },
            'danish_ner': {
                'workflow_type': 'danish_nlp',
                'script_path': 'src/training/scripts/train_danish_nlp.py',
                'default_config': {
                    'task_type': 'ner',
                    'batch_size': 16,
                    'epochs': 20
                },
                'gpu_requirements': 1,
                'memory_requirements': 8,
                'timeout_minutes': 180
            }
        }
        
        return templates
    
    def create_job(self,
                   job_name: str,
                   template_name: str,
                   config_overrides: Optional[Dict[str, Any]] = None,
                   priority: JobPriority = JobPriority.NORMAL,
                   tags: Optional[Dict[str, str]] = None,
                   dependencies: Optional[List[str]] = None) -> str:
        """
        Create a new training job
        
        Args:
            job_name: Name for the job
            template_name: Template to use
            config_overrides: Configuration overrides
            priority: Job priority
            tags: Job tags
            dependencies: Job dependencies
            
        Returns:
            Job ID
        """
        if template_name not in self.job_templates:
            raise ValueError(f"Unknown template: {template_name}")
        
        template = self.job_templates[template_name].copy()
        
        # Generate job ID
        job_id = f"{template_name}_{int(time.time())}_{hash(job_name) % 10000:04d}"
        
        # Merge configuration
        config = template['default_config'].copy()
        if config_overrides:
            config.update(config_overrides)
        
        # Create job
        job = TrainingJob(
            job_id=job_id,
            job_name=job_name,
            workflow_type=template['workflow_type'],
            config=config,
            priority=priority,
            status=JobStatus.PENDING,
            created_at=datetime.now(),
            gpu_requirements=template.get('gpu_requirements', 1),
            memory_requirements=template.get('memory_requirements', 8),
            timeout_minutes=template.get('timeout_minutes', 480),
            tags=tags or {},
            dependencies=dependencies or [],
            output_dir=f"./training_outputs/{job_id}",
            log_file=f"./training_logs/{job_id}.log"
        )
        
        # Add script path to config
        config['script_path'] = template['script_path']
        
        # Store job
        self._store_job(job)
        
        logger.info(f"Created training job: {job_id} ({job_name})")
        
        return job_id
    
    def submit_job(self, job_id: str) -> bool:
        """
        Submit job to queue
        
        Args:
            job_id: Job ID to submit
            
        Returns:
            Success status
        """
        job = self._get_job(job_id)
        if job is None:
            logger.error(f"Job not found: {job_id}")
            return False
        
        # Check dependencies
        if not self._check_dependencies(job):
            logger.info(f"Job {job_id} waiting for dependencies")
            return False
        
        # Update status
        job.status = JobStatus.QUEUED
        self._store_job(job)
        
        # Add to queue
        self._add_to_queue(job)
        
        logger.info(f"Submitted job to queue: {job_id}")
        
        return True
    
    def start_scheduler(self):
        """Start the job scheduler"""
        if self.running:
            logger.warning("Scheduler already running")
            return
        
        self.running = True
        
        # Start scheduler thread
        self.scheduler_thread = threading.Thread(target=self._scheduler_loop, daemon=True)
        self.scheduler_thread.start()
        
        # Start resource monitor
        self.resource_monitor_thread = threading.Thread(target=self._resource_monitor_loop, daemon=True)
        self.resource_monitor_thread.start()
        
        logger.info("Training job scheduler started")
    
    def stop_scheduler(self):
        """Stop the job scheduler"""
        self.running = False
        
        # Cancel all running jobs
        for job_id in list(self.running_jobs.keys()):
            self.cancel_job(job_id)
        
        # Wait for threads to finish
        if self.scheduler_thread:
            self.scheduler_thread.join(timeout=5)
        if self.resource_monitor_thread:
            self.resource_monitor_thread.join(timeout=5)
        
        logger.info("Training job scheduler stopped")
    
    def _scheduler_loop(self):
        """Main scheduler loop"""
        while self.running:
            try:
                # Check for available resources
                if len(self.running_jobs) < self.max_concurrent_jobs:
                    # Get next job from queue
                    job = self._get_next_job()
                    
                    if job and self._has_sufficient_resources(job):
                        # Start job
                        self._start_job(job)
                    
                # Check running jobs
                self._check_running_jobs()
                
                # Sleep
                time.sleep(5)
                
            except Exception as e:
                logger.error(f"Error in scheduler loop: {e}")
                time.sleep(10)
    
    def _resource_monitor_loop(self):
        """Resource monitoring loop"""
        while self.running:
            try:
                # Monitor system resources
                gpu_usage = self.gpu_manager.monitor_gpu_usage()
                cpu_usage = psutil.cpu_percent(interval=1)
                memory_usage = psutil.virtual_memory().percent
                
                # Log resource usage
                with self.mlflow_manager.start_run(run_name="resource_monitoring", nested=True):
                    self.mlflow_manager.log_metrics({
                        'cpu_usage': cpu_usage,
                        'memory_usage': memory_usage,
                        'active_jobs': len(self.running_jobs),
                        'gpu_count': gpu_usage['gpu_count']
                    })
                    
                    # Log per-GPU metrics
                    for i, gpu in enumerate(gpu_usage.get('gpus', [])):
                        self.mlflow_manager.log_metrics({
                            f'gpu_{i}_memory_util': gpu['memory_util'],
                            f'gpu_{i}_load': gpu['load'],
                            f'gpu_{i}_temperature': gpu['temperature']
                        })
                
                time.sleep(self.resource_check_interval)
                
            except Exception as e:
                logger.error(f"Error in resource monitor loop: {e}")
                time.sleep(30)
    
    def _start_job(self, job: TrainingJob):
        """Start a training job"""
        try:
            # Update job status
            job.status = JobStatus.RUNNING
            job.started_at = datetime.now()
            self._store_job(job)
            
            # Create output directory
            os.makedirs(job.output_dir, exist_ok=True)
            os.makedirs(os.path.dirname(job.log_file), exist_ok=True)
            
            # Prepare job script
            script_path = self._prepare_job_script(job)
            
            # Submit job
            process = self.job_submitter.submit_single_node_job(
                script_path=script_path,
                gpus_per_node=job.gpu_requirements,
                **job.config
            )
            
            # Store process
            self.running_jobs[job.job_id] = process
            
            # Start monitoring thread
            monitor_thread = threading.Thread(
                target=self._monitor_job,
                args=(job, process),
                daemon=True
            )
            monitor_thread.start()
            self.job_threads[job.job_id] = monitor_thread
            
            logger.info(f"Started training job: {job.job_id}")
            
        except Exception as e:
            logger.error(f"Failed to start job {job.job_id}: {e}")
            
            # Update job status
            job.status = JobStatus.FAILED
            job.error_message = str(e)
            job.completed_at = datetime.now()
            self._store_job(job)
    
    def _monitor_job(self, job: TrainingJob, process: subprocess.Popen):
        """Monitor a running job"""
        try:
            # Monitor process output
            self.job_submitter.monitor_job(process, job.log_file)
            
            # Job completed
            return_code = process.returncode
            
            if return_code == 0:
                job.status = JobStatus.COMPLETED
                logger.info(f"Job completed successfully: {job.job_id}")
            else:
                job.status = JobStatus.FAILED
                job.error_message = f"Process exited with code {return_code}"
                logger.error(f"Job failed: {job.job_id} (exit code: {return_code})")
            
        except Exception as e:
            job.status = JobStatus.FAILED
            job.error_message = str(e)
            logger.error(f"Error monitoring job {job.job_id}: {e}")
        
        finally:
            # Cleanup
            job.completed_at = datetime.now()
            self._store_job(job)
            
            # Remove from running jobs
            if job.job_id in self.running_jobs:
                del self.running_jobs[job.job_id]
            if job.job_id in self.job_threads:
                del self.job_threads[job.job_id]
    
    def _prepare_job_script(self, job: TrainingJob) -> str:
        """Prepare job execution script"""
        # Create temporary script
        script_content = f"""#!/usr/bin/env python
import sys
import os
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

# Set environment variables
os.environ['MLFLOW_TRACKING_URI'] = '{MLFLOW_CONFIG.tracking_uri}'
os.environ['JOB_ID'] = '{job.job_id}'
os.environ['JOB_NAME'] = '{job.job_name}'
os.environ['OUTPUT_DIR'] = '{job.output_dir}'

# Import and run training workflow
"""
        
        if job.workflow_type == 'floor_plan':
            script_content += f"""
from training.workflows.floor_plan_training import FloorPlanTrainingWorkflow

workflow = FloorPlanTrainingWorkflow(
    data_dir='{job.config.get("data_dir", "./data/floor_plans")}',
    annotations_file='{job.config.get("annotations_file", "./data/floor_plans/annotations.json")}',
    task='{job.config.get("task", "classification")}',
    experiment_name='floor_plan_training'
)

# Run training
results = workflow.train(**{job.config})
"""
        
        elif job.workflow_type == 'room_detection':
            script_content += f"""
from training.workflows.room_detection_training import RoomDetectionTrainingWorkflow

workflow = RoomDetectionTrainingWorkflow(
    dataset_path='{job.config.get("dataset_path", "./data/room_detection/dataset.yaml")}',
    model_size='{job.config.get("model_size", "x")}',
    experiment_name='room_detection_training'
)

# Run training
results = workflow.train(**{job.config})
"""
        
        elif job.workflow_type == 'text_extraction':
            script_content += f"""
from training.workflows.text_extraction_training import TextExtractionTrainingWorkflow

workflow = TextExtractionTrainingWorkflow(
    data_dir='{job.config.get("data_dir", "./data/text_extraction")}',
    task='{job.config.get("task", "detection")}',
    experiment_name='text_extraction_training'
)

if workflow.task == 'detection':
    results = workflow.train_detection_model(
        annotations_file='{job.config.get("annotations_file", "./data/text_extraction/detection_annotations.json")}'
    )
elif workflow.task == 'recognition':
    results = workflow.train_recognition_model(
        annotations_file='{job.config.get("annotations_file", "./data/text_extraction/recognition_annotations.json")}'
    )
"""
        
        elif job.workflow_type == 'danish_nlp':
            script_content += f"""
from training.workflows.danish_nlp_training import DanishNLPTrainingWorkflow

workflow = DanishNLPTrainingWorkflow(
    base_model='{job.config.get("base_model", "vesteinn/DanskBERT")}',
    task_type='{job.config.get("task_type", "classification")}',
    experiment_name='danish_nlp_training'
)

# Prepare data
if workflow.task_type == 'classification':
    dataset_dict = workflow.prepare_classification_data(
        train_data_path='{job.config.get("train_data_path", "./data/danish_nlp/classification_train.json")}',
        val_data_path='{job.config.get("val_data_path", None)}'
    )
    results = workflow.train_classification_model(dataset_dict, **{job.config})
elif workflow.task_type == 'ner':
    dataset_dict = workflow.prepare_ner_data(
        train_data_path='{job.config.get("train_data_path", "./data/danish_nlp/ner_train.json")}',
        val_data_path='{job.config.get("val_data_path", None)}'
    )
    results = workflow.train_ner_model(dataset_dict, **{job.config})
"""
        
        script_content += """
print(f"Training completed. Results: {results}")
"""
        
        # Write to temporary file
        with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False) as f:
            f.write(script_content)
            script_path = f.name
        
        return script_path
    
    def cancel_job(self, job_id: str) -> bool:
        """
        Cancel a running job
        
        Args:
            job_id: Job ID to cancel
            
        Returns:
            Success status
        """
        job = self._get_job(job_id)
        if job is None:
            return False
        
        # Cancel running job
        if job_id in self.running_jobs:
            try:
                process = self.running_jobs[job_id]
                process.terminate()
                
                # Wait for termination
                try:
                    process.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    process.kill()
                
                # Remove from running jobs
                del self.running_jobs[job_id]
                
                logger.info(f"Cancelled running job: {job_id}")
                
            except Exception as e:
                logger.error(f"Error cancelling job {job_id}: {e}")
                return False
        
        # Update job status
        job.status = JobStatus.CANCELLED
        job.completed_at = datetime.now()
        self._store_job(job)
        
        return True
    
    def retry_job(self, job_id: str) -> bool:
        """
        Retry a failed job
        
        Args:
            job_id: Job ID to retry
            
        Returns:
            Success status
        """
        job = self._get_job(job_id)
        if job is None:
            return False
        
        if job.status not in [JobStatus.FAILED, JobStatus.TIMEOUT]:
            logger.warning(f"Cannot retry job {job_id} with status {job.status.value}")
            return False
        
        if job.retry_count >= job.max_retries:
            logger.warning(f"Job {job_id} has reached maximum retries ({job.max_retries})")
            return False
        
        # Reset job for retry
        job.status = JobStatus.PENDING
        job.retry_count += 1
        job.started_at = None
        job.completed_at = None
        job.error_message = None
        
        self._store_job(job)
        
        # Submit job
        return self.submit_job(job_id)
    
    def get_job_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """Get job status information"""
        job = self._get_job(job_id)
        if job is None:
            return None
        
        status_info = asdict(job)
        
        # Add runtime information
        if job.started_at:
            if job.completed_at:
                runtime = job.completed_at - job.started_at
            else:
                runtime = datetime.now() - job.started_at
            
            status_info['runtime_seconds'] = runtime.total_seconds()
        
        # Add process information for running jobs
        if job_id in self.running_jobs:
            process = self.running_jobs[job_id]
            status_info['process_id'] = process.pid
            status_info['process_status'] = process.poll()
        
        return status_info
    
    def list_jobs(self, 
                  status_filter: Optional[JobStatus] = None,
                  workflow_filter: Optional[str] = None,
                  limit: int = 100) -> List[Dict[str, Any]]:
        """
        List jobs with optional filtering
        
        Args:
            status_filter: Filter by job status
            workflow_filter: Filter by workflow type
            limit: Maximum number of jobs to return
            
        Returns:
            List of job information
        """
        jobs = []
        
        if self.redis_client:
            # Get jobs from Redis
            job_keys = self.redis_client.keys('job:*')
            for key in job_keys:
                job_data = self.redis_client.hgetall(key)
                if job_data:
                    job = self._deserialize_job(job_data)
                    jobs.append(job)
        else:
            # Get jobs from memory
            jobs = list(self._jobs.values())
        
        # Apply filters
        if status_filter:
            jobs = [job for job in jobs if job.status == status_filter]
        
        if workflow_filter:
            jobs = [job for job in jobs if job.workflow_type == workflow_filter]
        
        # Sort by created time (newest first)
        jobs.sort(key=lambda x: x.created_at, reverse=True)
        
        # Limit results
        jobs = jobs[:limit]
        
        # Convert to dict format
        return [asdict(job) for job in jobs]
    
    def schedule_periodic_job(self,
                             job_name: str,
                             template_name: str,
                             schedule_expression: str,
                             config_overrides: Optional[Dict[str, Any]] = None) -> str:
        """
        Schedule a periodic training job
        
        Args:
            job_name: Base name for the job
            template_name: Template to use
            schedule_expression: Schedule expression (e.g., "daily", "weekly", "0 2 * * *")
            config_overrides: Configuration overrides
            
        Returns:
            Schedule ID
        """
        schedule_id = f"schedule_{template_name}_{int(time.time())}"
        
        def job_function():
            # Create unique job name with timestamp
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            unique_job_name = f"{job_name}_{timestamp}"
            
            # Create and submit job
            job_id = self.create_job(
                job_name=unique_job_name,
                template_name=template_name,
                config_overrides=config_overrides,
                tags={'schedule_id': schedule_id, 'scheduled': 'true'}
            )
            
            self.submit_job(job_id)
            
            logger.info(f"Scheduled job created: {job_id} (schedule: {schedule_id})")
        
        # Parse schedule expression and create schedule
        if schedule_expression == "daily":
            schedule.every().day.at("02:00").do(job_function)
        elif schedule_expression == "weekly":
            schedule.every().week.do(job_function)
        elif schedule_expression.startswith("every"):
            # Parse "every X hours/minutes"
            parts = schedule_expression.split()
            if len(parts) >= 3:
                interval = int(parts[1])
                unit = parts[2]
                
                if unit.startswith("hour"):
                    schedule.every(interval).hours.do(job_function)
                elif unit.startswith("minute"):
                    schedule.every(interval).minutes.do(job_function)
        else:
            # Assume cron-like expression (simplified)
            logger.warning(f"Cron expressions not fully supported: {schedule_expression}")
            schedule.every().day.at("02:00").do(job_function)
        
        logger.info(f"Scheduled periodic job: {schedule_id} ({schedule_expression})")
        
        return schedule_id
    
    def get_scheduler_stats(self) -> Dict[str, Any]:
        """Get scheduler statistics"""
        job_counts = {}
        for status in JobStatus:
            job_counts[status.value] = len(self.list_jobs(status_filter=status))
        
        stats = {
            'running_jobs': len(self.running_jobs),
            'max_concurrent_jobs': self.max_concurrent_jobs,
            'job_counts': job_counts,
            'gpu_info': self.gpu_manager.gpu_info,
            'system_resources': {
                'cpu_percent': psutil.cpu_percent(),
                'memory_percent': psutil.virtual_memory().percent,
                'disk_percent': psutil.disk_usage('/').percent
            }
        }
        
        return stats
    
    # Helper methods for job storage and queue management
    def _store_job(self, job: TrainingJob):
        """Store job in Redis or memory"""
        if self.redis_client:
            job_key = f"job:{job.job_id}"
            job_data = self._serialize_job(job)
            self.redis_client.hset(job_key, mapping=job_data)
        else:
            self._jobs[job.job_id] = job
    
    def _get_job(self, job_id: str) -> Optional[TrainingJob]:
        """Get job from storage"""
        if self.redis_client:
            job_key = f"job:{job_id}"
            job_data = self.redis_client.hgetall(job_key)
            if job_data:
                return self._deserialize_job(job_data)
        else:
            return self._jobs.get(job_id)
        
        return None
    
    def _serialize_job(self, job: TrainingJob) -> Dict[str, str]:
        """Serialize job for Redis storage"""
        job_dict = asdict(job)
        
        # Convert datetime objects to ISO strings
        for key, value in job_dict.items():
            if isinstance(value, datetime):
                job_dict[key] = value.isoformat() if value else None
            elif isinstance(value, (dict, list)):
                job_dict[key] = json.dumps(value)
            elif isinstance(value, Enum):
                job_dict[key] = value.value
            elif value is None:
                job_dict[key] = ""
        
        return {k: str(v) for k, v in job_dict.items()}
    
    def _deserialize_job(self, job_data: Dict[str, str]) -> TrainingJob:
        """Deserialize job from Redis storage"""
        # Convert string values back to appropriate types
        for key, value in job_data.items():
            if key in ['created_at', 'started_at', 'completed_at'] and value:
                job_data[key] = datetime.fromisoformat(value)
            elif key in ['config', 'tags', 'dependencies', 'metrics'] and value:
                job_data[key] = json.loads(value)
            elif key == 'priority':
                job_data[key] = JobPriority(value)
            elif key == 'status':
                job_data[key] = JobStatus(value)
            elif key in ['gpu_requirements', 'memory_requirements', 'timeout_minutes', 'max_retries', 'retry_count']:
                job_data[key] = int(value) if value else 0
            elif not value:
                job_data[key] = None
        
        return TrainingJob(**job_data)
    
    def _add_to_queue(self, job: TrainingJob):
        """Add job to priority queue"""
        if self.redis_client:
            # Use Redis sorted set for priority queue
            priority_score = (5 - job.priority.value) * 1000000 + int(job.created_at.timestamp())
            self.redis_client.zadd("job_queue", {job.job_id: priority_score})
        else:
            # Use Python priority queue
            priority_score = (5 - job.priority.value, job.created_at.timestamp())
            self._job_queue.put((priority_score, job.job_id))
    
    def _get_next_job(self) -> Optional[TrainingJob]:
        """Get next job from queue"""
        if self.redis_client:
            # Get highest priority job from Redis
            job_ids = self.redis_client.zrange("job_queue", 0, 0)
            if job_ids:
                job_id = job_ids[0]
                self.redis_client.zrem("job_queue", job_id)
                return self._get_job(job_id)
        else:
            # Get from Python queue
            try:
                _, job_id = self._job_queue.get_nowait()
                return self._get_job(job_id)
            except queue.Empty:
                pass
        
        return None
    
    def _check_dependencies(self, job: TrainingJob) -> bool:
        """Check if job dependencies are satisfied"""
        for dep_job_id in job.dependencies:
            dep_job = self._get_job(dep_job_id)
            if dep_job is None or dep_job.status != JobStatus.COMPLETED:
                return False
        
        return True
    
    def _has_sufficient_resources(self, job: TrainingJob) -> bool:
        """Check if system has sufficient resources for job"""
        # Check GPU availability
        available_gpus = self.gpu_manager.get_available_gpus(memory_threshold=0.9)
        if len(available_gpus) < job.gpu_requirements:
            return False
        
        # Check memory availability
        available_memory = psutil.virtual_memory().available / (1024**3)  # GB
        if available_memory < job.memory_requirements:
            return False
        
        return True
    
    def _check_running_jobs(self):
        """Check status of running jobs"""
        for job_id in list(self.running_jobs.keys()):
            job = self._get_job(job_id)
            if job is None:
                continue
            
            process = self.running_jobs[job_id]
            
            # Check if process is still running
            if process.poll() is not None:
                # Process has finished - will be handled by monitor thread
                continue
            
            # Check for timeout
            if job.started_at:
                runtime = datetime.now() - job.started_at
                if runtime.total_seconds() > job.timeout_minutes * 60:
                    logger.warning(f"Job {job_id} timed out after {runtime}")
                    
                    # Kill process
                    try:
                        process.terminate()
                        process.wait(timeout=30)
                    except subprocess.TimeoutExpired:
                        process.kill()
                    
                    # Update job status
                    job.status = JobStatus.TIMEOUT
                    job.completed_at = datetime.now()
                    self._store_job(job)
                    
                    # Remove from running jobs
                    del self.running_jobs[job_id]


# Global scheduler instance
training_scheduler = TrainingJobScheduler()


def get_training_scheduler() -> TrainingJobScheduler:
    """Get the global training scheduler instance"""
    return training_scheduler


# CLI functions for job management
def cli_create_job(job_name: str, template_name: str, config_file: Optional[str] = None) -> str:
    """CLI function to create a job"""
    config_overrides = {}
    
    if config_file:
        with open(config_file, 'r') as f:
            if config_file.endswith('.json'):
                config_overrides = json.load(f)
            else:
                config_overrides = yaml.safe_load(f)
    
    job_id = training_scheduler.create_job(job_name, template_name, config_overrides)
    training_scheduler.submit_job(job_id)
    
    return job_id


def cli_list_jobs(status: Optional[str] = None) -> List[Dict[str, Any]]:
    """CLI function to list jobs"""
    status_filter = JobStatus(status) if status else None
    return training_scheduler.list_jobs(status_filter=status_filter)


def cli_cancel_job(job_id: str) -> bool:
    """CLI function to cancel a job"""
    return training_scheduler.cancel_job(job_id)


def cli_get_stats() -> Dict[str, Any]:
    """CLI function to get scheduler stats"""
    return training_scheduler.get_scheduler_stats()


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="Training Job Scheduler")
    parser.add_argument('action', choices=['create', 'list', 'cancel', 'stats', 'start'], help='Action to perform')
    parser.add_argument('--job-id', help='Job ID for cancel action')
    parser.add_argument('--job-name', help='Job name for create action')
    parser.add_argument('--template', help='Template name for create action')
    parser.add_argument('--config', help='Config file for create action')
    parser.add_argument('--status', help='Status filter for list action')
    
    args = parser.parse_args()
    
    if args.action == 'start':
        training_scheduler.start_scheduler()
        logger.info("Scheduler started. Press Ctrl+C to stop.")
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            training_scheduler.stop_scheduler()
    elif args.action == 'create':
        job_id = cli_create_job(args.job_name, args.template, args.config)
        print(f"Created job: {job_id}")
    elif args.action == 'list':
        jobs = cli_list_jobs(args.status)
        for job in jobs:
            print(f"{job['job_id']}: {job['job_name']} ({job['status']})")
    elif args.action == 'cancel':
        success = cli_cancel_job(args.job_id)
        print(f"Cancel job {args.job_id}: {'Success' if success else 'Failed'}")
    elif args.action == 'stats':
        stats = cli_get_stats()
        print(json.dumps(stats, indent=2, default=str))