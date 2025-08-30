"""
Distributed Training Infrastructure with PyTorch DDP

Provides distributed training capabilities with proper GPU resource management,
fault tolerance, and MLflow integration.
"""

import os
import sys
import logging
import signal
import time
from typing import Dict, Any, Optional, Callable, List, Tuple
from pathlib import Path
import json
import subprocess
import socket
from contextlib import contextmanager

import torch
import torch.nn as nn
import torch.distributed as dist
from torch.nn.parallel import DistributedDataParallel as DDP
from torch.utils.data import DataLoader, DistributedSampler
from torch.cuda.amp import GradScaler, autocast
import torch.multiprocessing as mp

import psutil
import GPUtil
import mlflow

from .config import DISTRIBUTED_CONFIG, TRAINING_CONFIG, MLFLOW_CONFIG
from .mlflow_manager import MLflowManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class GPUResourceManager:
    """
    GPU resource management and monitoring
    
    Features:
    - GPU discovery and allocation
    - Memory monitoring
    - Temperature and utilization tracking
    - Multi-GPU coordination
    """
    
    def __init__(self):
        self.gpu_count = torch.cuda.device_count() if torch.cuda.is_available() else 0
        self.gpu_info = self._get_gpu_info()
        
    def _get_gpu_info(self) -> List[Dict[str, Any]]:
        """Get detailed GPU information"""
        gpu_info = []
        
        if self.gpu_count == 0:
            logger.warning("No CUDA GPUs available")
            return gpu_info
        
        try:
            gpus = GPUtil.getGPUs()
            for i, gpu in enumerate(gpus):
                info = {
                    'id': gpu.id,
                    'name': gpu.name,
                    'memory_total': gpu.memoryTotal,
                    'memory_used': gpu.memoryUsed,
                    'memory_free': gpu.memoryFree,
                    'memory_util': gpu.memoryUtil,
                    'load': gpu.load,
                    'temperature': gpu.temperature,
                    'uuid': gpu.uuid
                }
                gpu_info.append(info)
                
        except Exception as e:
            logger.error(f"Failed to get GPU info: {e}")
            # Fallback to basic PyTorch info
            for i in range(self.gpu_count):
                gpu_info.append({
                    'id': i,
                    'name': torch.cuda.get_device_name(i),
                    'memory_total': torch.cuda.get_device_properties(i).total_memory // 1024**2,
                    'memory_used': 0,
                    'memory_free': 0,
                    'memory_util': 0,
                    'load': 0,
                    'temperature': 0,
                    'uuid': f'cuda:{i}'
                })
        
        return gpu_info
    
    def get_available_gpus(self, memory_threshold: float = 0.8) -> List[int]:
        """
        Get list of available GPUs with sufficient memory
        
        Args:
            memory_threshold: Maximum memory utilization threshold
            
        Returns:
            List of available GPU IDs
        """
        available = []
        
        try:
            gpus = GPUtil.getGPUs()
            for gpu in gpus:
                if gpu.memoryUtil < memory_threshold:
                    available.append(gpu.id)
                    
        except Exception as e:
            logger.error(f"Failed to check GPU availability: {e}")
            # Fallback: assume all GPUs are available
            available = list(range(self.gpu_count))
        
        logger.info(f"Available GPUs: {available}")
        return available
    
    def allocate_gpus(self, 
                      requested_gpus: int,
                      memory_threshold: float = 0.8) -> List[int]:
        """
        Allocate GPUs for training
        
        Args:
            requested_gpus: Number of GPUs requested
            memory_threshold: Maximum memory utilization threshold
            
        Returns:
            List of allocated GPU IDs
        """
        available = self.get_available_gpus(memory_threshold)
        
        if len(available) < requested_gpus:
            logger.warning(f"Only {len(available)} GPUs available, requested {requested_gpus}")
        
        allocated = available[:requested_gpus]
        logger.info(f"Allocated GPUs: {allocated}")
        return allocated
    
    def monitor_gpu_usage(self) -> Dict[str, Any]:
        """Monitor current GPU usage"""
        usage = {
            'timestamp': time.time(),
            'gpu_count': self.gpu_count,
            'gpus': []
        }
        
        try:
            gpus = GPUtil.getGPUs()
            for gpu in gpus:
                gpu_usage = {
                    'id': gpu.id,
                    'memory_used': gpu.memoryUsed,
                    'memory_util': gpu.memoryUtil,
                    'load': gpu.load,
                    'temperature': gpu.temperature
                }
                usage['gpus'].append(gpu_usage)
                
        except Exception as e:
            logger.error(f"Failed to monitor GPU usage: {e}")
        
        return usage
    
    def clear_gpu_cache(self):
        """Clear GPU memory cache"""
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            logger.info("Cleared GPU memory cache")


class DistributedTrainingManager:
    """
    Distributed training manager with PyTorch DDP support
    
    Features:
    - Multi-GPU and multi-node training
    - Fault tolerance and recovery
    - Dynamic scaling
    - MLflow integration
    - Resource monitoring
    """
    
    def __init__(self, 
                 world_size: Optional[int] = None,
                 rank: Optional[int] = None,
                 local_rank: Optional[int] = None,
                 backend: str = 'nccl',
                 init_method: str = 'env://'):
        """
        Initialize distributed training manager
        
        Args:
            world_size: Total number of processes
            rank: Global rank of current process
            local_rank: Local rank within node
            backend: Communication backend
            init_method: Initialization method
        """
        self.world_size = world_size or DISTRIBUTED_CONFIG.world_size or 1
        self.rank = rank or DISTRIBUTED_CONFIG.rank or 0
        self.local_rank = local_rank or DISTRIBUTED_CONFIG.local_rank or 0
        self.backend = backend or DISTRIBUTED_CONFIG.backend
        self.init_method = init_method or DISTRIBUTED_CONFIG.init_method
        
        self.gpu_manager = GPUResourceManager()
        self.mlflow_manager = None
        self.is_distributed = self.world_size > 1
        self.is_master = self.rank == 0
        
        # Setup device
        self.device = self._setup_device()
        
        # Initialize process group if distributed
        if self.is_distributed:
            self._init_distributed()
    
    def _setup_device(self) -> torch.device:
        """Setup compute device"""
        if torch.cuda.is_available() and self.gpu_manager.gpu_count > 0:
            device_id = self.local_rank % self.gpu_manager.gpu_count
            device = torch.device(f'cuda:{device_id}')
            torch.cuda.set_device(device)
            logger.info(f"Using GPU device: {device}")
        else:
            device = torch.device('cpu')
            logger.info("Using CPU device")
        
        return device
    
    def _init_distributed(self):
        """Initialize distributed training"""
        try:
            # Set environment variables
            os.environ['RANK'] = str(self.rank)
            os.environ['LOCAL_RANK'] = str(self.local_rank)
            os.environ['WORLD_SIZE'] = str(self.world_size)
            
            if 'MASTER_ADDR' not in os.environ:
                os.environ['MASTER_ADDR'] = DISTRIBUTED_CONFIG.master_addr
            if 'MASTER_PORT' not in os.environ:
                os.environ['MASTER_PORT'] = DISTRIBUTED_CONFIG.master_port
            
            # Initialize process group
            dist.init_process_group(
                backend=self.backend,
                init_method=self.init_method,
                world_size=self.world_size,
                rank=self.rank
            )
            
            logger.info(f"Initialized distributed training: rank {self.rank}/{self.world_size}")
            
        except Exception as e:
            logger.error(f"Failed to initialize distributed training: {e}")
            raise
    
    def setup_model(self, 
                    model: nn.Module,
                    find_unused_parameters: bool = False) -> nn.Module:
        """
        Setup model for distributed training
        
        Args:
            model: Model to setup
            find_unused_parameters: Whether to find unused parameters
            
        Returns:
            DDP-wrapped model or original model
        """
        # Move model to device
        model = model.to(self.device)
        
        if self.is_distributed:
            # Synchronize batch normalization
            if DISTRIBUTED_CONFIG.sync_batchnorm:
                model = nn.SyncBatchNorm.convert_sync_batchnorm(model)
            
            # Wrap with DDP
            model = DDP(
                model,
                device_ids=[self.local_rank] if self.device.type == 'cuda' else None,
                find_unused_parameters=find_unused_parameters or DISTRIBUTED_CONFIG.find_unused_parameters
            )
            
            logger.info("Model wrapped with DistributedDataParallel")
        
        return model
    
    def setup_dataloader(self, 
                        dataset,
                        batch_size: int,
                        shuffle: bool = True,
                        num_workers: int = 4,
                        pin_memory: bool = True,
                        drop_last: bool = True) -> DataLoader:
        """
        Setup DataLoader for distributed training
        
        Args:
            dataset: Dataset to use
            batch_size: Batch size per process
            shuffle: Whether to shuffle data
            num_workers: Number of worker processes
            pin_memory: Whether to pin memory
            drop_last: Whether to drop last incomplete batch
            
        Returns:
            Configured DataLoader
        """
        sampler = None
        
        if self.is_distributed:
            sampler = DistributedSampler(
                dataset,
                num_replicas=self.world_size,
                rank=self.rank,
                shuffle=shuffle,
                drop_last=drop_last
            )
            shuffle = False  # Sampler handles shuffling
        
        dataloader = DataLoader(
            dataset,
            batch_size=batch_size,
            shuffle=shuffle,
            sampler=sampler,
            num_workers=num_workers,
            pin_memory=pin_memory and self.device.type == 'cuda',
            drop_last=drop_last
        )
        
        return dataloader
    
    @contextmanager
    def training_context(self, 
                        experiment_name: str,
                        run_name: Optional[str] = None):
        """
        Context manager for distributed training with MLflow
        
        Args:
            experiment_name: MLflow experiment name
            run_name: MLflow run name
        """
        # Only master process logs to MLflow
        if self.is_master:
            self.mlflow_manager = MLflowManager(experiment_name=experiment_name)
            
        try:
            # Setup signal handlers for graceful shutdown
            self._setup_signal_handlers()
            
            # Start MLflow run on master process
            if self.is_master:
                run_tags = {
                    'distributed': str(self.is_distributed),
                    'world_size': str(self.world_size),
                    'backend': self.backend,
                    'device': str(self.device)
                }
                
                with self.mlflow_manager.start_run(run_name=run_name, tags=run_tags):
                    # Log system information
                    self._log_system_info()
                    yield
            else:
                yield
                
        except Exception as e:
            logger.error(f"Error in training context: {e}")
            raise
        finally:
            self._cleanup()
    
    def _setup_signal_handlers(self):
        """Setup signal handlers for graceful shutdown"""
        def signal_handler(signum, frame):
            logger.info(f"Received signal {signum}, shutting down gracefully...")
            self._cleanup()
            sys.exit(0)
        
        signal.signal(signal.SIGINT, signal_handler)
        signal.signal(signal.SIGTERM, signal_handler)
    
    def _log_system_info(self):
        """Log system and GPU information to MLflow"""
        if not self.mlflow_manager:
            return
        
        try:
            # System info
            system_info = {
                'python_version': sys.version,
                'pytorch_version': torch.__version__,
                'cuda_available': torch.cuda.is_available(),
                'cuda_version': torch.version.cuda if torch.cuda.is_available() else None,
                'cpu_count': psutil.cpu_count(),
                'memory_gb': psutil.virtual_memory().total / (1024**3)
            }
            
            # GPU info
            gpu_info = {
                'gpu_count': self.gpu_manager.gpu_count,
                'gpu_names': [info['name'] for info in self.gpu_manager.gpu_info]
            }
            
            # Distributed info
            distributed_info = {
                'world_size': self.world_size,
                'backend': self.backend,
                'is_distributed': self.is_distributed
            }
            
            # Log all info
            self.mlflow_manager.log_params({
                **system_info,
                **gpu_info,
                **distributed_info
            })
            
        except Exception as e:
            logger.error(f"Failed to log system info: {e}")
    
    def all_reduce(self, tensor: torch.Tensor, op=dist.ReduceOp.SUM) -> torch.Tensor:
        """
        All-reduce operation across all processes
        
        Args:
            tensor: Tensor to reduce
            op: Reduction operation
            
        Returns:
            Reduced tensor
        """
        if self.is_distributed:
            dist.all_reduce(tensor, op=op)
        return tensor
    
    def all_gather(self, tensor: torch.Tensor) -> List[torch.Tensor]:
        """
        All-gather operation across all processes
        
        Args:
            tensor: Tensor to gather
            
        Returns:
            List of tensors from all processes
        """
        if not self.is_distributed:
            return [tensor]
        
        tensor_list = [torch.zeros_like(tensor) for _ in range(self.world_size)]
        dist.all_gather(tensor_list, tensor)
        return tensor_list
    
    def broadcast(self, tensor: torch.Tensor, src: int = 0) -> torch.Tensor:
        """
        Broadcast tensor from source process to all processes
        
        Args:
            tensor: Tensor to broadcast
            src: Source process rank
            
        Returns:
            Broadcasted tensor
        """
        if self.is_distributed:
            dist.broadcast(tensor, src=src)
        return tensor
    
    def barrier(self):
        """Synchronization barrier"""
        if self.is_distributed:
            dist.barrier()
    
    def log_metrics(self, metrics: Dict[str, float], step: Optional[int] = None):
        """Log metrics (only on master process)"""
        if self.is_master and self.mlflow_manager:
            self.mlflow_manager.log_metrics(metrics, step)
    
    def log_model(self, model: nn.Module, model_name: str, **kwargs):
        """Log model (only on master process)"""
        if self.is_master and self.mlflow_manager:
            # Unwrap DDP model
            if isinstance(model, DDP):
                model = model.module
            
            self.mlflow_manager.log_model(model, model_name, **kwargs)
    
    def _cleanup(self):
        """Cleanup distributed training resources"""
        try:
            if self.is_distributed and dist.is_initialized():
                dist.destroy_process_group()
                logger.info("Destroyed distributed process group")
        except Exception as e:
            logger.error(f"Error during cleanup: {e}")


class TrainingJobSubmitter:
    """
    Training job submission and management for distributed training
    
    Features:
    - Multi-node job submission
    - Resource allocation
    - Job monitoring
    - Fault tolerance
    """
    
    def __init__(self):
        self.gpu_manager = GPUResourceManager()
    
    def submit_single_node_job(self, 
                              script_path: str,
                              gpus_per_node: int = 1,
                              **kwargs) -> subprocess.Popen:
        """
        Submit single-node multi-GPU training job
        
        Args:
            script_path: Path to training script
            gpus_per_node: Number of GPUs to use
            **kwargs: Additional arguments for the script
            
        Returns:
            Subprocess handle
        """
        # Allocate GPUs
        allocated_gpus = self.gpu_manager.allocate_gpus(gpus_per_node)
        
        if not allocated_gpus:
            raise RuntimeError("No GPUs available for training")
        
        # Prepare environment
        env = os.environ.copy()
        env.update({
            'CUDA_VISIBLE_DEVICES': ','.join(map(str, allocated_gpus)),
            'WORLD_SIZE': str(len(allocated_gpus)),
            'MASTER_ADDR': 'localhost',
            'MASTER_PORT': str(self._find_free_port())
        })
        
        # Prepare command
        if len(allocated_gpus) > 1:
            # Use torch.distributed.launch
            cmd = [
                sys.executable, '-m', 'torch.distributed.launch',
                '--nproc_per_node', str(len(allocated_gpus)),
                '--use_env',
                script_path
            ]
        else:
            # Single GPU
            cmd = [sys.executable, script_path]
        
        # Add script arguments
        for key, value in kwargs.items():
            cmd.extend([f'--{key}', str(value)])
        
        logger.info(f"Submitting training job: {' '.join(cmd)}")
        
        # Submit job
        process = subprocess.Popen(
            cmd,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            universal_newlines=True,
            bufsize=1
        )
        
        return process
    
    def submit_multi_node_job(self, 
                             script_path: str,
                             nodes: List[str],
                             gpus_per_node: int = 1,
                             **kwargs) -> List[subprocess.Popen]:
        """
        Submit multi-node training job
        
        Args:
            script_path: Path to training script
            nodes: List of node hostnames/IPs
            gpus_per_node: Number of GPUs per node
            **kwargs: Additional arguments for the script
            
        Returns:
            List of subprocess handles
        """
        master_addr = nodes[0]
        master_port = self._find_free_port()
        world_size = len(nodes) * gpus_per_node
        
        processes = []
        
        for node_rank, node in enumerate(nodes):
            for local_rank in range(gpus_per_node):
                rank = node_rank * gpus_per_node + local_rank
                
                # Prepare environment
                env = os.environ.copy()
                env.update({
                    'RANK': str(rank),
                    'LOCAL_RANK': str(local_rank),
                    'WORLD_SIZE': str(world_size),
                    'MASTER_ADDR': master_addr,
                    'MASTER_PORT': str(master_port)
                })
                
                # Prepare command
                if node == master_addr:
                    # Local execution
                    cmd = [sys.executable, script_path]
                else:
                    # Remote execution via SSH
                    cmd = [
                        'ssh', node,
                        f'cd {os.getcwd()} && {sys.executable} {script_path}'
                    ]
                
                # Add script arguments
                for key, value in kwargs.items():
                    cmd.extend([f'--{key}', str(value)])
                
                logger.info(f"Submitting job on {node} rank {rank}: {' '.join(cmd)}")
                
                # Submit job
                process = subprocess.Popen(
                    cmd,
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    universal_newlines=True,
                    bufsize=1
                )
                
                processes.append(process)
        
        return processes
    
    def _find_free_port(self) -> int:
        """Find a free port for distributed training"""
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(('', 0))
            s.listen(1)
            port = s.getsockname()[1]
        return port
    
    def monitor_job(self, process: subprocess.Popen, log_file: Optional[str] = None):
        """
        Monitor training job and log output
        
        Args:
            process: Process to monitor
            log_file: Optional log file path
        """
        log_handle = None
        if log_file:
            log_handle = open(log_file, 'w')
        
        try:
            for line in iter(process.stdout.readline, ''):
                if not line:
                    break
                
                # Log to console
                logger.info(line.strip())
                
                # Log to file
                if log_handle:
                    log_handle.write(line)
                    log_handle.flush()
                
        except Exception as e:
            logger.error(f"Error monitoring job: {e}")
        finally:
            if log_handle:
                log_handle.close()
        
        # Wait for completion
        return_code = process.wait()
        
        if return_code == 0:
            logger.info("Training job completed successfully")
        else:
            logger.error(f"Training job failed with return code {return_code}")
        
        return return_code


# Utility functions for distributed training
def setup_distributed_training(rank: int, world_size: int, backend: str = 'nccl'):
    """Setup distributed training (standalone function)"""
    manager = DistributedTrainingManager(
        world_size=world_size,
        rank=rank,
        backend=backend
    )
    return manager


def cleanup_distributed():
    """Cleanup distributed training (standalone function)"""
    if dist.is_initialized():
        dist.destroy_process_group()


# Global instances
gpu_manager = GPUResourceManager()
job_submitter = TrainingJobSubmitter()


def get_gpu_manager() -> GPUResourceManager:
    """Get the global GPU manager instance"""
    return gpu_manager


def get_job_submitter() -> TrainingJobSubmitter:
    """Get the global job submitter instance"""
    return job_submitter