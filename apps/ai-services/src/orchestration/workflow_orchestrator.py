"""
AI Workflow Orchestration and Pipeline Automation
Implements Apache Airflow DAGs, pipeline management, and resource scheduling
"""

import os
import json
import logging
from typing import Dict, List, Optional, Tuple, Any, Union, Callable
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict, field
from enum import Enum
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np
import pandas as pd
import redis
import mlflow
from collections import defaultdict, deque
import pickle
import yaml
import psutil
import GPUtil
from queue import Queue, PriorityQueue
import time

# Airflow imports (these would be available in Airflow environment)
try:
    from airflow import DAG
    from airflow.operators.python import PythonOperator
    from airflow.operators.bash import BashOperator
    from airflow.sensors.filesystem import FileSensor
    from airflow.models import Variable
    from airflow.utils.dates import days_ago
    from airflow.utils.task_group import TaskGroup
    AIRFLOW_AVAILABLE = True
except ImportError:
    AIRFLOW_AVAILABLE = False
    logger = logging.getLogger(__name__)
    logger.warning("Airflow not installed. Using standalone orchestration mode.")

logger = logging.getLogger(__name__)


class PipelineStatus(Enum):
    """Pipeline execution status"""
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    PAUSED = "paused"
    CANCELLED = "cancelled"
    RETRYING = "retrying"


class ResourceType(Enum):
    """Types of compute resources"""
    CPU = "cpu"
    GPU = "gpu"
    MEMORY = "memory"
    DISK = "disk"


@dataclass
class PipelineTask:
    """Individual task in a pipeline"""
    task_id: str
    name: str
    function: Callable
    inputs: Dict[str, Any]
    outputs: List[str]
    dependencies: List[str] = field(default_factory=list)
    resource_requirements: Dict[ResourceType, float] = field(default_factory=dict)
    max_retries: int = 3
    timeout_seconds: int = 3600
    priority: int = 0  # Higher priority = run first


@dataclass
class PipelineRun:
    """Pipeline execution instance"""
    run_id: str
    pipeline_id: str
    status: PipelineStatus
    start_time: datetime
    end_time: Optional[datetime]
    tasks_completed: int
    total_tasks: int
    error_message: Optional[str] = None
    artifacts: Dict[str, Any] = field(default_factory=dict)
    metrics: Dict[str, float] = field(default_factory=dict)
    resource_usage: Dict[str, float] = field(default_factory=dict)


@dataclass
class DataLineage:
    """Data lineage tracking for reproducibility"""
    dataset_id: str
    source_path: str
    version: str
    created_at: datetime
    modified_at: datetime
    checksum: str
    transformations: List[Dict[str, Any]]
    parent_datasets: List[str]
    child_datasets: List[str]
    metadata: Dict[str, Any]


class ResourceScheduler:
    """Dynamic resource scheduling for optimal utilization"""
    
    def __init__(self):
        self.available_resources = self._detect_resources()
        self.allocated_resources = defaultdict(float)
        self.task_queue = PriorityQueue()
        self.running_tasks = {}
        self.lock = threading.Lock()
    
    def _detect_resources(self) -> Dict[ResourceType, float]:
        """Detect available system resources"""
        resources = {}
        
        # CPU
        resources[ResourceType.CPU] = psutil.cpu_count()
        
        # Memory (in GB)
        resources[ResourceType.MEMORY] = psutil.virtual_memory().total / (1024**3)
        
        # GPU
        try:
            gpus = GPUtil.getGPUs()
            resources[ResourceType.GPU] = len(gpus)
        except:
            resources[ResourceType.GPU] = 0
        
        # Disk (in GB)
        resources[ResourceType.DISK] = psutil.disk_usage('/').total / (1024**3)
        
        return resources
    
    def can_schedule(self, task: PipelineTask) -> bool:
        """Check if task can be scheduled with current resources"""
        with self.lock:
            for resource_type, required in task.resource_requirements.items():
                available = self.available_resources.get(resource_type, 0)
                allocated = self.allocated_resources.get(resource_type, 0)
                
                if available - allocated < required:
                    return False
            
            return True
    
    def allocate_resources(self, task: PipelineTask) -> bool:
        """Allocate resources for task"""
        with self.lock:
            if not self.can_schedule(task):
                return False
            
            for resource_type, required in task.resource_requirements.items():
                self.allocated_resources[resource_type] += required
            
            self.running_tasks[task.task_id] = task
            return True
    
    def release_resources(self, task_id: str):
        """Release resources after task completion"""
        with self.lock:
            if task_id in self.running_tasks:
                task = self.running_tasks[task_id]
                
                for resource_type, required in task.resource_requirements.items():
                    self.allocated_resources[resource_type] -= required
                
                del self.running_tasks[task_id]
    
    def get_resource_utilization(self) -> Dict[str, float]:
        """Get current resource utilization percentage"""
        utilization = {}
        
        with self.lock:
            for resource_type, available in self.available_resources.items():
                if available > 0:
                    allocated = self.allocated_resources.get(resource_type, 0)
                    utilization[resource_type.value] = (allocated / available) * 100
                else:
                    utilization[resource_type.value] = 0
        
        return utilization
    
    def optimize_scheduling(self, tasks: List[PipelineTask]) -> List[PipelineTask]:
        """Optimize task scheduling order for resource utilization"""
        
        # Sort by priority and resource requirements
        def scheduling_score(task):
            # Higher priority = lower score (runs first)
            priority_score = -task.priority
            
            # Prefer tasks with lower resource requirements
            resource_score = sum(task.resource_requirements.values())
            
            return (priority_score, resource_score)
        
        return sorted(tasks, key=scheduling_score)


class PipelineOrchestrator:
    """Main orchestration system for ML pipelines"""
    
    def __init__(self, redis_host: str = None):
        self.pipelines = {}
        self.pipeline_runs = {}
        self.resource_scheduler = ResourceScheduler()
        self.executor = ThreadPoolExecutor(max_workers=10)
        self.data_lineage = {}
        
        # Redis for distributed coordination
        self.redis_client = redis.Redis(
            host=redis_host or os.getenv('REDIS_HOST', 'localhost'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            decode_responses=False
        )
        
        # MLflow tracking
        mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
        mlflow.set_experiment('pipeline_orchestration')
    
    def create_pipeline(self, pipeline_id: str, tasks: List[PipelineTask]) -> Dict:
        """Create a new pipeline"""
        
        # Validate DAG (no cycles)
        if not self._validate_dag(tasks):
            raise ValueError("Pipeline contains cycles")
        
        # Store pipeline
        self.pipelines[pipeline_id] = {
            "id": pipeline_id,
            "tasks": tasks,
            "created_at": datetime.now(),
            "task_graph": self._build_task_graph(tasks)
        }
        
        # Save to Redis
        self._save_pipeline(pipeline_id)
        
        return {"pipeline_id": pipeline_id, "num_tasks": len(tasks)}
    
    def execute_pipeline(self, pipeline_id: str, 
                        inputs: Dict[str, Any] = None) -> PipelineRun:
        """Execute a pipeline with dependency management"""
        
        if pipeline_id not in self.pipelines:
            raise ValueError(f"Pipeline {pipeline_id} not found")
        
        pipeline = self.pipelines[pipeline_id]
        run_id = f"{pipeline_id}_{datetime.now().timestamp()}"
        
        # Initialize run
        run = PipelineRun(
            run_id=run_id,
            pipeline_id=pipeline_id,
            status=PipelineStatus.RUNNING,
            start_time=datetime.now(),
            end_time=None,
            tasks_completed=0,
            total_tasks=len(pipeline["tasks"])
        )
        
        self.pipeline_runs[run_id] = run
        
        # Start MLflow run
        with mlflow.start_run(run_name=run_id) as mlflow_run:
            mlflow.log_param("pipeline_id", pipeline_id)
            mlflow.log_param("num_tasks", len(pipeline["tasks"]))
            
            try:
                # Execute pipeline
                results = self._execute_dag(
                    tasks=pipeline["tasks"],
                    task_graph=pipeline["task_graph"],
                    inputs=inputs or {},
                    run=run
                )
                
                # Update run status
                run.status = PipelineStatus.SUCCESS
                run.artifacts = results
                
                # Log metrics
                for key, value in run.metrics.items():
                    if isinstance(value, (int, float)):
                        mlflow.log_metric(key, value)
                
            except Exception as e:
                logger.error(f"Pipeline {pipeline_id} failed: {e}")
                run.status = PipelineStatus.FAILED
                run.error_message = str(e)
                mlflow.log_param("error", str(e))
            
            finally:
                run.end_time = datetime.now()
                duration = (run.end_time - run.start_time).total_seconds()
                run.metrics["duration_seconds"] = duration
                mlflow.log_metric("duration_seconds", duration)
        
        # Save run to Redis
        self._save_run(run)
        
        return run
    
    def _execute_dag(self, tasks: List[PipelineTask], 
                    task_graph: Dict[str, List[str]],
                    inputs: Dict[str, Any],
                    run: PipelineRun) -> Dict[str, Any]:
        """Execute tasks following DAG dependencies"""
        
        completed_tasks = set()
        task_results = inputs.copy()
        task_futures = {}
        
        # Get tasks in topological order
        execution_order = self._topological_sort(task_graph)
        
        # Optimize scheduling
        optimized_tasks = self.resource_scheduler.optimize_scheduling(
            [t for t in tasks if t.task_id in execution_order]
        )
        
        while len(completed_tasks) < len(tasks):
            # Find tasks ready to execute
            ready_tasks = []
            for task in optimized_tasks:
                if task.task_id in completed_tasks:
                    continue
                
                # Check dependencies
                deps_satisfied = all(dep in completed_tasks for dep in task.dependencies)
                
                # Check resources
                can_schedule = self.resource_scheduler.can_schedule(task)
                
                if deps_satisfied and can_schedule:
                    ready_tasks.append(task)
            
            # Submit ready tasks
            for task in ready_tasks:
                if task.task_id not in task_futures:
                    # Allocate resources
                    if self.resource_scheduler.allocate_resources(task):
                        # Submit task
                        future = self.executor.submit(
                            self._execute_task,
                            task,
                            task_results,
                            run
                        )
                        task_futures[task.task_id] = (future, task)
                        logger.info(f"Started task {task.task_id}")
            
            # Wait for any task to complete
            if task_futures:
                done_futures = []
                for task_id, (future, task) in task_futures.items():
                    if future.done():
                        done_futures.append((task_id, future, task))
                
                for task_id, future, task in done_futures:
                    try:
                        result = future.result(timeout=1)
                        task_results.update(result)
                        completed_tasks.add(task_id)
                        run.tasks_completed += 1
                        logger.info(f"Completed task {task_id}")
                    
                    except Exception as e:
                        logger.error(f"Task {task_id} failed: {e}")
                        if task.max_retries > 0:
                            # Retry logic
                            task.max_retries -= 1
                            del task_futures[task_id]
                        else:
                            raise
                    
                    finally:
                        # Release resources
                        self.resource_scheduler.release_resources(task_id)
                        if task_id in task_futures:
                            del task_futures[task_id]
            
            # Small delay to prevent busy waiting
            time.sleep(0.1)
        
        return task_results
    
    def _execute_task(self, task: PipelineTask, 
                     context: Dict[str, Any],
                     run: PipelineRun) -> Dict[str, Any]:
        """Execute a single task with error handling"""
        
        start_time = time.time()
        
        try:
            # Prepare inputs
            task_inputs = {}
            for key, value in task.inputs.items():
                if isinstance(value, str) and value.startswith("$"):
                    # Reference to previous task output
                    ref_key = value[1:]
                    if ref_key in context:
                        task_inputs[key] = context[ref_key]
                    else:
                        raise ValueError(f"Missing input {ref_key} for task {task.task_id}")
                else:
                    task_inputs[key] = value
            
            # Execute function
            result = task.function(**task_inputs)
            
            # Package outputs
            if task.outputs:
                if isinstance(result, tuple):
                    output_dict = dict(zip(task.outputs, result))
                else:
                    output_dict = {task.outputs[0]: result}
            else:
                output_dict = {}
            
            # Track metrics
            duration = time.time() - start_time
            run.metrics[f"task_{task.task_id}_duration"] = duration
            
            # Track resource usage
            resource_usage = self._get_task_resource_usage()
            run.resource_usage[task.task_id] = resource_usage
            
            return output_dict
        
        except Exception as e:
            logger.error(f"Task {task.task_id} failed: {e}")
            raise
    
    def _get_task_resource_usage(self) -> Dict[str, float]:
        """Get current resource usage for task"""
        return {
            "cpu_percent": psutil.cpu_percent(),
            "memory_mb": psutil.Process().memory_info().rss / (1024**2),
            "gpu_percent": self._get_gpu_usage()
        }
    
    def _get_gpu_usage(self) -> float:
        """Get GPU usage percentage"""
        try:
            gpus = GPUtil.getGPUs()
            if gpus:
                return gpus[0].load * 100
        except:
            pass
        return 0.0
    
    def _validate_dag(self, tasks: List[PipelineTask]) -> bool:
        """Validate that tasks form a valid DAG (no cycles)"""
        
        # Build adjacency list
        graph = defaultdict(list)
        for task in tasks:
            for dep in task.dependencies:
                graph[dep].append(task.task_id)
        
        # Check for cycles using DFS
        visited = set()
        rec_stack = set()
        
        def has_cycle(node):
            visited.add(node)
            rec_stack.add(node)
            
            for neighbor in graph[node]:
                if neighbor not in visited:
                    if has_cycle(neighbor):
                        return True
                elif neighbor in rec_stack:
                    return True
            
            rec_stack.remove(node)
            return False
        
        for task in tasks:
            if task.task_id not in visited:
                if has_cycle(task.task_id):
                    return False
        
        return True
    
    def _build_task_graph(self, tasks: List[PipelineTask]) -> Dict[str, List[str]]:
        """Build task dependency graph"""
        graph = {}
        
        for task in tasks:
            graph[task.task_id] = task.dependencies
        
        return graph
    
    def _topological_sort(self, graph: Dict[str, List[str]]) -> List[str]:
        """Topological sort for task execution order"""
        
        # Calculate in-degree
        in_degree = defaultdict(int)
        all_nodes = set(graph.keys())
        
        for node in graph:
            for dep in graph[node]:
                all_nodes.add(dep)
        
        for node in all_nodes:
            in_degree[node] = 0
        
        for node in graph:
            for dep in graph[node]:
                in_degree[node] += 1
        
        # Find nodes with no dependencies
        queue = deque([node for node in all_nodes if in_degree[node] == 0])
        result = []
        
        while queue:
            node = queue.popleft()
            result.append(node)
            
            # Reduce in-degree for dependent nodes
            for other_node in graph:
                if node in graph[other_node]:
                    in_degree[other_node] -= 1
                    if in_degree[other_node] == 0:
                        queue.append(other_node)
        
        return result
    
    def track_data_lineage(self, dataset_id: str, 
                          source_path: str,
                          transformations: List[Dict],
                          parent_datasets: List[str] = None) -> DataLineage:
        """Track data lineage for reproducibility"""
        
        import hashlib
        
        # Calculate checksum
        if os.path.exists(source_path):
            with open(source_path, 'rb') as f:
                checksum = hashlib.sha256(f.read()).hexdigest()
        else:
            checksum = "unknown"
        
        lineage = DataLineage(
            dataset_id=dataset_id,
            source_path=source_path,
            version=f"v{datetime.now().strftime('%Y%m%d_%H%M%S')}",
            created_at=datetime.now(),
            modified_at=datetime.now(),
            checksum=checksum,
            transformations=transformations,
            parent_datasets=parent_datasets or [],
            child_datasets=[],
            metadata={}
        )
        
        # Update parent datasets
        for parent_id in lineage.parent_datasets:
            if parent_id in self.data_lineage:
                self.data_lineage[parent_id].child_datasets.append(dataset_id)
        
        # Store lineage
        self.data_lineage[dataset_id] = lineage
        self._save_lineage(lineage)
        
        return lineage
    
    def get_lineage_graph(self, dataset_id: str) -> Dict[str, Any]:
        """Get complete lineage graph for dataset"""
        
        if dataset_id not in self.data_lineage:
            return {}
        
        lineage = self.data_lineage[dataset_id]
        
        # Build graph recursively
        def build_graph(ds_id, visited=None):
            if visited is None:
                visited = set()
            
            if ds_id in visited:
                return None
            
            visited.add(ds_id)
            
            if ds_id not in self.data_lineage:
                return {"id": ds_id, "error": "not found"}
            
            ds_lineage = self.data_lineage[ds_id]
            
            return {
                "id": ds_id,
                "version": ds_lineage.version,
                "checksum": ds_lineage.checksum,
                "created_at": ds_lineage.created_at.isoformat(),
                "parents": [build_graph(p, visited) for p in ds_lineage.parent_datasets],
                "children": [build_graph(c, visited) for c in ds_lineage.child_datasets],
                "transformations": ds_lineage.transformations
            }
        
        return build_graph(dataset_id)
    
    def _save_pipeline(self, pipeline_id: str):
        """Save pipeline to Redis"""
        key = f"pipeline:{pipeline_id}"
        self.redis_client.set(key, pickle.dumps(self.pipelines[pipeline_id]))
    
    def _save_run(self, run: PipelineRun):
        """Save pipeline run to Redis"""
        key = f"run:{run.run_id}"
        self.redis_client.setex(
            key,
            timedelta(days=7),
            pickle.dumps(asdict(run))
        )
    
    def _save_lineage(self, lineage: DataLineage):
        """Save data lineage to Redis"""
        key = f"lineage:{lineage.dataset_id}"
        self.redis_client.set(key, pickle.dumps(asdict(lineage)))
    
    def get_pipeline_status(self, run_id: str) -> Dict[str, Any]:
        """Get real-time pipeline status"""
        
        if run_id not in self.pipeline_runs:
            # Try to load from Redis
            key = f"run:{run_id}"
            data = self.redis_client.get(key)
            if data:
                run_data = pickle.loads(data)
                return run_data
            return {"error": "Run not found"}
        
        run = self.pipeline_runs[run_id]
        
        return {
            "run_id": run.run_id,
            "pipeline_id": run.pipeline_id,
            "status": run.status.value,
            "progress": f"{run.tasks_completed}/{run.total_tasks}",
            "start_time": run.start_time.isoformat(),
            "end_time": run.end_time.isoformat() if run.end_time else None,
            "duration": (run.end_time - run.start_time).total_seconds() if run.end_time else None,
            "error": run.error_message,
            "resource_usage": run.resource_usage,
            "metrics": run.metrics
        }


def create_airflow_dag(pipeline_id: str, 
                      tasks: List[PipelineTask],
                      schedule_interval: str = None) -> Any:
    """Create Airflow DAG from pipeline definition"""
    
    if not AIRFLOW_AVAILABLE:
        logger.warning("Airflow not available")
        return None
    
    default_args = {
        'owner': 'ml_pipeline',
        'depends_on_past': False,
        'start_date': days_ago(1),
        'email_on_failure': True,
        'email_on_retry': False,
        'retries': 2,
        'retry_delay': timedelta(minutes=5)
    }
    
    dag = DAG(
        dag_id=pipeline_id,
        default_args=default_args,
        description=f'ML Pipeline: {pipeline_id}',
        schedule_interval=schedule_interval,
        catchup=False,
        tags=['ml', 'pipeline']
    )
    
    # Create Airflow tasks
    airflow_tasks = {}
    
    for task in tasks:
        # Create Python operator for each task
        airflow_task = PythonOperator(
            task_id=task.task_id,
            python_callable=task.function,
            op_kwargs=task.inputs,
            dag=dag
        )
        
        airflow_tasks[task.task_id] = airflow_task
    
    # Set dependencies
    for task in tasks:
        for dep in task.dependencies:
            if dep in airflow_tasks:
                airflow_tasks[dep] >> airflow_tasks[task.task_id]
    
    return dag


class MLPipelineBuilder:
    """Helper class to build ML pipelines"""
    
    @staticmethod
    def create_training_pipeline(model_name: str) -> List[PipelineTask]:
        """Create standard ML training pipeline"""
        
        tasks = [
            PipelineTask(
                task_id="load_data",
                name="Load Training Data",
                function=lambda: "data_loaded",  # Placeholder
                inputs={},
                outputs=["raw_data"],
                dependencies=[],
                resource_requirements={ResourceType.MEMORY: 8}
            ),
            PipelineTask(
                task_id="preprocess",
                name="Preprocess Data",
                function=lambda data: "preprocessed",  # Placeholder
                inputs={"data": "$raw_data"},
                outputs=["processed_data"],
                dependencies=["load_data"],
                resource_requirements={ResourceType.CPU: 4}
            ),
            PipelineTask(
                task_id="train_model",
                name="Train Model",
                function=lambda data: "model_trained",  # Placeholder
                inputs={"data": "$processed_data"},
                outputs=["model"],
                dependencies=["preprocess"],
                resource_requirements={ResourceType.GPU: 1, ResourceType.MEMORY: 16}
            ),
            PipelineTask(
                task_id="evaluate",
                name="Evaluate Model",
                function=lambda model: {"accuracy": 0.95},  # Placeholder
                inputs={"model": "$model"},
                outputs=["metrics"],
                dependencies=["train_model"],
                resource_requirements={ResourceType.CPU: 2}
            ),
            PipelineTask(
                task_id="deploy",
                name="Deploy Model",
                function=lambda model, metrics: "deployed",  # Placeholder
                inputs={"model": "$model", "metrics": "$metrics"},
                outputs=["deployment_status"],
                dependencies=["train_model", "evaluate"],
                resource_requirements={ResourceType.CPU: 1}
            )
        ]
        
        return tasks
    
    @staticmethod
    def create_inference_pipeline(model_name: str) -> List[PipelineTask]:
        """Create inference pipeline"""
        
        tasks = [
            PipelineTask(
                task_id="load_model",
                name="Load Model",
                function=lambda: "model_loaded",
                inputs={"model_name": model_name},
                outputs=["model"],
                dependencies=[],
                resource_requirements={ResourceType.MEMORY: 4}
            ),
            PipelineTask(
                task_id="preprocess_input",
                name="Preprocess Input",
                function=lambda input_data: "preprocessed",
                inputs={"input_data": "$input_data"},
                outputs=["processed_input"],
                dependencies=[],
                resource_requirements={ResourceType.CPU: 1}
            ),
            PipelineTask(
                task_id="predict",
                name="Run Prediction",
                function=lambda model, data: "prediction",
                inputs={"model": "$model", "data": "$processed_input"},
                outputs=["prediction"],
                dependencies=["load_model", "preprocess_input"],
                resource_requirements={ResourceType.GPU: 0.5}
            ),
            PipelineTask(
                task_id="postprocess",
                name="Postprocess Output",
                function=lambda pred: "final_output",
                inputs={"prediction": "$prediction"},
                outputs=["output"],
                dependencies=["predict"],
                resource_requirements={ResourceType.CPU: 1}
            )
        ]
        
        return tasks


# Example usage
if __name__ == "__main__":
    # Initialize orchestrator
    orchestrator = PipelineOrchestrator()
    
    # Create training pipeline
    training_tasks = MLPipelineBuilder.create_training_pipeline("flooring_estimator")
    
    # Register pipeline
    pipeline_info = orchestrator.create_pipeline(
        pipeline_id="flooring_training_v1",
        tasks=training_tasks
    )
    print(f"Created pipeline: {pipeline_info}")
    
    # Execute pipeline
    run = orchestrator.execute_pipeline(
        pipeline_id="flooring_training_v1",
        inputs={"data_path": "/data/flooring_dataset.csv"}
    )
    
    print(f"Pipeline run: {run.run_id}")
    print(f"Status: {run.status.value}")
    print(f"Duration: {run.metrics.get('duration_seconds', 0):.2f} seconds")
    
    # Check resource utilization
    utilization = orchestrator.resource_scheduler.get_resource_utilization()
    print(f"Resource utilization: {utilization}")
    
    # Track data lineage
    lineage = orchestrator.track_data_lineage(
        dataset_id="flooring_dataset_v2",
        source_path="/data/flooring_dataset.csv",
        transformations=[
            {"type": "normalize", "params": {"method": "minmax"}},
            {"type": "augment", "params": {"factor": 2}}
        ],
        parent_datasets=["flooring_dataset_v1"]
    )
    
    print(f"Data lineage tracked: {lineage.dataset_id}")
    
    # Get lineage graph
    graph = orchestrator.get_lineage_graph("flooring_dataset_v2")
    print(f"Lineage graph: {json.dumps(graph, indent=2, default=str)}")