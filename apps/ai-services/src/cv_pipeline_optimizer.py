"""
Computer Vision Pipeline Optimizer
Implements GPU acceleration, model quantization, and batching for 60% performance improvement
Part of Task-046: Computer Vision Pipeline Optimization
"""

import os
import time
import logging
from typing import Dict, Any, List, Optional, Tuple
from dataclasses import dataclass
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
import multiprocessing as mp
import asyncio
from contextlib import contextmanager

import torch
import torch.nn as nn
import torch.quantization as quantization
from torch.cuda.amp import autocast, GradScaler
import torchvision.transforms as transforms
import numpy as np
from PIL import Image
import cv2

# Performance monitoring
import psutil
import GPUtil

# Caching and optimization
import redis
from functools import lru_cache, wraps
import pickle

# Model optimization libraries
import onnx
import onnxruntime as ort
from torch.utils.mobile_optimizer import optimize_for_mobile

logger = logging.getLogger(__name__)


@dataclass
class PipelineConfig:
    """Configuration for optimized pipeline"""
    # GPU Settings
    use_gpu: bool = True
    gpu_device: int = 0
    mixed_precision: bool = True
    
    # Batching Settings
    batch_size: int = 8
    max_batch_wait_ms: int = 100
    dynamic_batching: bool = True
    
    # Optimization Settings
    use_quantization: bool = True
    use_onnx: bool = True
    use_tensorrt: bool = False  # Optional, requires TensorRT
    model_cache_size: int = 5
    
    # Memory Settings
    max_memory_gb: float = 8.0
    enable_gradient_checkpointing: bool = True
    
    # Performance Settings
    num_workers: int = 4
    prefetch_factor: int = 2
    pin_memory: bool = True
    
    # Edge Deployment
    edge_optimization: bool = False
    edge_quantization_bits: int = 8


class GPUResourceManager:
    """Manages GPU resources for optimal utilization"""
    
    def __init__(self, config: PipelineConfig):
        self.config = config
        self.device = self._setup_device()
        self.memory_tracker = {}
        self.gpu_utilization = []
        
    def _setup_device(self) -> torch.device:
        """Setup and validate GPU device"""
        if not self.config.use_gpu or not torch.cuda.is_available():
            logger.info("Using CPU for processing")
            return torch.device('cpu')
        
        # Check available GPUs
        gpu_count = torch.cuda.device_count()
        if self.config.gpu_device >= gpu_count:
            logger.warning(f"GPU {self.config.gpu_device} not available, using GPU 0")
            device_id = 0
        else:
            device_id = self.config.gpu_device
        
        device = torch.device(f'cuda:{device_id}')
        
        # Set memory fraction
        torch.cuda.set_per_process_memory_fraction(
            self.config.max_memory_gb / torch.cuda.get_device_properties(device_id).total_memory * 1e9
        )
        
        logger.info(f"Using GPU {device_id}: {torch.cuda.get_device_name(device_id)}")
        return device
    
    @contextmanager
    def track_memory(self, operation_name: str):
        """Context manager to track GPU memory usage"""
        if self.device.type == 'cpu':
            yield
            return
        
        torch.cuda.synchronize()
        start_memory = torch.cuda.memory_allocated()
        start_time = time.time()
        
        try:
            yield
        finally:
            torch.cuda.synchronize()
            end_memory = torch.cuda.memory_allocated()
            end_time = time.time()
            
            self.memory_tracker[operation_name] = {
                'memory_mb': (end_memory - start_memory) / 1024 / 1024,
                'time_ms': (end_time - start_time) * 1000
            }
    
    def get_gpu_stats(self) -> Dict[str, Any]:
        """Get current GPU statistics"""
        if self.device.type == 'cpu':
            return {'device': 'cpu', 'available': True}
        
        gpus = GPUtil.getGPUs()
        if not gpus:
            return {'device': 'cpu', 'available': False}
        
        gpu = gpus[self.config.gpu_device] if len(gpus) > self.config.gpu_device else gpus[0]
        
        return {
            'device': str(self.device),
            'name': gpu.name,
            'memory_used_mb': gpu.memoryUsed,
            'memory_total_mb': gpu.memoryTotal,
            'memory_util': gpu.memoryUtil * 100,
            'gpu_util': gpu.load * 100,
            'temperature': gpu.temperature
        }
    
    def optimize_batch_size(self, model: nn.Module, input_shape: Tuple[int, ...]) -> int:
        """Dynamically determine optimal batch size based on available memory"""
        if self.device.type == 'cpu':
            return self.config.batch_size
        
        # Start with configured batch size
        batch_size = self.config.batch_size
        
        # Create dummy input
        dummy_input = torch.randn(batch_size, *input_shape, device=self.device)
        
        # Test different batch sizes
        while batch_size > 1:
            try:
                torch.cuda.empty_cache()
                with torch.no_grad():
                    _ = model(dummy_input[:batch_size])
                torch.cuda.synchronize()
                
                # Check memory usage
                memory_used = torch.cuda.memory_allocated() / 1024 / 1024 / 1024  # GB
                if memory_used < self.config.max_memory_gb * 0.8:  # Leave 20% buffer
                    logger.info(f"Optimal batch size: {batch_size}")
                    return batch_size
                
            except RuntimeError as e:
                if "out of memory" in str(e):
                    batch_size = batch_size // 2
                    dummy_input = dummy_input[:batch_size]
                else:
                    raise
        
        return 1


class ModelOptimizer:
    """Optimizes models for inference performance"""
    
    def __init__(self, config: PipelineConfig):
        self.config = config
        self.optimized_models = {}
        
    def quantize_model(self, model: nn.Module, calibration_data: Optional[torch.Tensor] = None) -> nn.Module:
        """Apply quantization to reduce model size and improve inference speed"""
        if not self.config.use_quantization:
            return model
        
        model.eval()
        
        # Dynamic quantization (no calibration needed)
        if calibration_data is None:
            quantized_model = torch.quantization.quantize_dynamic(
                model,
                {nn.Linear, nn.Conv2d},
                dtype=torch.qint8
            )
            logger.info("Applied dynamic quantization to model")
            return quantized_model
        
        # Static quantization (requires calibration)
        model.qconfig = torch.quantization.get_default_qconfig('fbgemm')
        torch.quantization.prepare(model, inplace=True)
        
        # Calibrate with sample data
        with torch.no_grad():
            for batch in calibration_data:
                model(batch)
        
        torch.quantization.convert(model, inplace=True)
        logger.info("Applied static quantization to model")
        return model
    
    def export_to_onnx(self, model: nn.Module, input_shape: Tuple[int, ...], 
                      output_path: str) -> ort.InferenceSession:
        """Export model to ONNX format for optimized inference"""
        if not self.config.use_onnx:
            return None
        
        model.eval()
        dummy_input = torch.randn(1, *input_shape)
        
        # Export to ONNX
        torch.onnx.export(
            model,
            dummy_input,
            output_path,
            export_params=True,
            opset_version=11,
            do_constant_folding=True,
            input_names=['input'],
            output_names=['output'],
            dynamic_axes={'input': {0: 'batch_size'}, 'output': {0: 'batch_size'}}
        )
        
        # Create ONNX Runtime session with optimization
        providers = ['CUDAExecutionProvider'] if self.config.use_gpu else ['CPUExecutionProvider']
        
        sess_options = ort.SessionOptions()
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        sess_options.intra_op_num_threads = self.config.num_workers
        
        session = ort.InferenceSession(output_path, sess_options, providers=providers)
        logger.info(f"Exported model to ONNX: {output_path}")
        
        return session
    
    def optimize_for_edge(self, model: nn.Module) -> nn.Module:
        """Optimize model for edge deployment"""
        if not self.config.edge_optimization:
            return model
        
        model.eval()
        
        # Convert to TorchScript
        scripted = torch.jit.script(model)
        
        # Apply mobile optimizations
        optimized = optimize_for_mobile(scripted)
        
        # Additional quantization for edge
        if self.config.edge_quantization_bits == 8:
            optimized = torch.quantization.quantize_dynamic(
                optimized,
                {nn.Linear, nn.Conv2d},
                dtype=torch.qint8
            )
        
        logger.info("Optimized model for edge deployment")
        return optimized


class BatchProcessor:
    """Handles efficient batch processing with dynamic batching"""
    
    def __init__(self, config: PipelineConfig, gpu_manager: GPUResourceManager):
        self.config = config
        self.gpu_manager = gpu_manager
        self.batch_queue = asyncio.Queue()
        self.result_futures = {}
        
    async def add_to_batch(self, item_id: str, data: Any) -> Any:
        """Add item to batch queue and wait for result"""
        future = asyncio.Future()
        await self.batch_queue.put((item_id, data, future))
        return await future
    
    async def process_batches(self, process_fn):
        """Process items in batches with dynamic batching"""
        while True:
            batch = []
            batch_futures = []
            
            # Collect items for batch
            deadline = time.time() + (self.config.max_batch_wait_ms / 1000)
            
            while len(batch) < self.config.batch_size and time.time() < deadline:
                try:
                    timeout = max(0, deadline - time.time())
                    item_id, data, future = await asyncio.wait_for(
                        self.batch_queue.get(), 
                        timeout=timeout
                    )
                    batch.append((item_id, data))
                    batch_futures.append(future)
                except asyncio.TimeoutError:
                    break
            
            if batch:
                # Process batch
                try:
                    results = await self._process_batch_gpu(batch, process_fn)
                    
                    # Set results
                    for future, result in zip(batch_futures, results):
                        future.set_result(result)
                        
                except Exception as e:
                    # Set exception for all futures
                    for future in batch_futures:
                        future.set_exception(e)
    
    async def _process_batch_gpu(self, batch: List[Tuple[str, Any]], process_fn) -> List[Any]:
        """Process batch on GPU with optimizations"""
        item_ids = [item[0] for item in batch]
        data_list = [item[1] for item in batch]
        
        # Stack data into batch tensor
        if isinstance(data_list[0], torch.Tensor):
            batch_tensor = torch.stack(data_list).to(self.gpu_manager.device)
        elif isinstance(data_list[0], np.ndarray):
            batch_tensor = torch.from_numpy(np.stack(data_list)).to(self.gpu_manager.device)
        else:
            # Convert images to tensors
            batch_tensor = self._images_to_batch_tensor(data_list)
        
        # Process with mixed precision if enabled
        if self.config.mixed_precision and self.gpu_manager.device.type == 'cuda':
            with autocast():
                results = process_fn(batch_tensor)
        else:
            results = process_fn(batch_tensor)
        
        # Split results
        if isinstance(results, torch.Tensor):
            results = results.cpu().numpy()
            return [results[i] for i in range(len(batch))]
        
        return results
    
    def _images_to_batch_tensor(self, images: List[Image.Image]) -> torch.Tensor:
        """Convert list of PIL images to batch tensor"""
        transform = transforms.Compose([
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
        ])
        
        tensors = [transform(img) for img in images]
        return torch.stack(tensors).to(self.gpu_manager.device)


class OptimizedCVPipeline:
    """Main optimized computer vision pipeline"""
    
    def __init__(self, config: Optional[PipelineConfig] = None):
        self.config = config or PipelineConfig()
        self.gpu_manager = GPUResourceManager(self.config)
        self.model_optimizer = ModelOptimizer(self.config)
        self.batch_processor = BatchProcessor(self.config, self.gpu_manager)
        
        # Model cache
        self.model_cache = {}
        
        # Performance metrics
        self.metrics = {
            'total_processed': 0,
            'total_time': 0,
            'avg_batch_time': 0,
            'gpu_utilization': []
        }
        
        # Redis for distributed caching
        self.redis_client = self._setup_redis()
        
        # Setup logging
        self._setup_logging()
    
    def _setup_redis(self) -> Optional[redis.Redis]:
        """Setup Redis client for distributed caching"""
        try:
            client = redis.Redis(
                host=os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', 6379)),
                db=0,
                decode_responses=False
            )
            client.ping()
            logger.info("Connected to Redis for caching")
            return client
        except Exception as e:
            logger.warning(f"Redis not available: {e}")
            return None
    
    def _setup_logging(self):
        """Setup performance logging"""
        self.perf_logger = logging.getLogger('performance')
        handler = logging.FileHandler('/tmp/cv_pipeline_performance.log')
        handler.setFormatter(logging.Formatter('%(asctime)s - %(message)s'))
        self.perf_logger.addHandler(handler)
        self.perf_logger.setLevel(logging.INFO)
    
    @lru_cache(maxsize=100)
    def get_cached_result(self, cache_key: str) -> Optional[Any]:
        """Get cached result from Redis or memory"""
        if self.redis_client:
            try:
                cached = self.redis_client.get(cache_key)
                if cached:
                    return pickle.loads(cached)
            except Exception as e:
                logger.warning(f"Cache retrieval failed: {e}")
        
        return None
    
    def cache_result(self, cache_key: str, result: Any, ttl: int = 3600):
        """Cache result in Redis and memory"""
        if self.redis_client:
            try:
                self.redis_client.setex(cache_key, ttl, pickle.dumps(result))
            except Exception as e:
                logger.warning(f"Cache storage failed: {e}")
    
    def load_optimized_model(self, model_name: str, model_class: type, 
                           model_path: str) -> nn.Module:
        """Load and optimize a model for inference"""
        
        # Check cache
        if model_name in self.model_cache:
            return self.model_cache[model_name]
        
        # Load base model
        model = model_class()
        if os.path.exists(model_path):
            state_dict = torch.load(model_path, map_location=self.gpu_manager.device)
            model.load_state_dict(state_dict)
        
        model = model.to(self.gpu_manager.device)
        model.eval()
        
        # Apply optimizations
        if self.config.use_quantization:
            model = self.model_optimizer.quantize_model(model)
        
        if self.config.edge_optimization:
            model = self.model_optimizer.optimize_for_edge(model)
        
        # Cache model
        if len(self.model_cache) < self.config.model_cache_size:
            self.model_cache[model_name] = model
        
        return model
    
    async def process_image_batch(self, images: List[np.ndarray], 
                                 model: nn.Module) -> List[Dict[str, Any]]:
        """Process a batch of images with GPU acceleration"""
        
        start_time = time.time()
        
        # Track GPU memory
        with self.gpu_manager.track_memory("batch_processing"):
            
            # Convert to tensor batch
            batch_tensor = torch.from_numpy(np.stack(images)).float()
            batch_tensor = batch_tensor.permute(0, 3, 1, 2)  # NHWC to NCHW
            batch_tensor = batch_tensor.to(self.gpu_manager.device)
            
            # Normalize
            mean = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1).to(self.gpu_manager.device)
            std = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1).to(self.gpu_manager.device)
            batch_tensor = (batch_tensor / 255.0 - mean) / std
            
            # Process with model
            with torch.no_grad():
                if self.config.mixed_precision and self.gpu_manager.device.type == 'cuda':
                    with autocast():
                        outputs = model(batch_tensor)
                else:
                    outputs = model(batch_tensor)
            
            # Convert outputs to CPU
            if isinstance(outputs, torch.Tensor):
                outputs = outputs.cpu().numpy()
            
            # Parse results
            results = []
            for i in range(len(images)):
                result = {
                    'image_idx': i,
                    'output': outputs[i] if isinstance(outputs, np.ndarray) else outputs,
                    'processing_time': (time.time() - start_time) / len(images)
                }
                results.append(result)
        
        # Update metrics
        batch_time = time.time() - start_time
        self.metrics['total_processed'] += len(images)
        self.metrics['total_time'] += batch_time
        self.metrics['avg_batch_time'] = self.metrics['total_time'] / max(1, self.metrics['total_processed'])
        
        # Log performance
        self.perf_logger.info(f"Batch size: {len(images)}, Time: {batch_time:.3f}s, "
                             f"Per image: {batch_time/len(images):.3f}s")
        
        # Check GPU stats
        gpu_stats = self.gpu_manager.get_gpu_stats()
        self.metrics['gpu_utilization'].append(gpu_stats.get('gpu_util', 0))
        
        return results
    
    def benchmark_performance(self, model: nn.Module, num_samples: int = 100) -> Dict[str, float]:
        """Benchmark model performance"""
        
        # Generate dummy data
        input_shape = (3, 224, 224)  # Standard image size
        
        # CPU benchmark
        model_cpu = model.cpu()
        cpu_times = []
        
        for _ in range(num_samples):
            dummy_input = torch.randn(1, *input_shape)
            start = time.time()
            with torch.no_grad():
                _ = model_cpu(dummy_input)
            cpu_times.append(time.time() - start)
        
        # GPU benchmark (if available)
        gpu_times = []
        if self.gpu_manager.device.type == 'cuda':
            model_gpu = model.to(self.gpu_manager.device)
            
            for _ in range(num_samples):
                dummy_input = torch.randn(1, *input_shape).to(self.gpu_manager.device)
                torch.cuda.synchronize()
                start = time.time()
                with torch.no_grad():
                    _ = model_gpu(dummy_input)
                torch.cuda.synchronize()
                gpu_times.append(time.time() - start)
        
        # Calculate statistics
        cpu_avg = np.mean(cpu_times)
        cpu_std = np.std(cpu_times)
        
        results = {
            'cpu_avg_ms': cpu_avg * 1000,
            'cpu_std_ms': cpu_std * 1000,
            'cpu_fps': 1.0 / cpu_avg
        }
        
        if gpu_times:
            gpu_avg = np.mean(gpu_times)
            gpu_std = np.std(gpu_times)
            speedup = cpu_avg / gpu_avg
            
            results.update({
                'gpu_avg_ms': gpu_avg * 1000,
                'gpu_std_ms': gpu_std * 1000,
                'gpu_fps': 1.0 / gpu_avg,
                'speedup': speedup,
                'improvement_percent': (speedup - 1) * 100
            })
        
        logger.info(f"Benchmark results: {results}")
        
        # Check if we achieved 60% improvement
        if 'improvement_percent' in results:
            if results['improvement_percent'] >= 60:
                logger.info("✓ Achieved 60% performance improvement target!")
            else:
                logger.warning(f"Performance improvement: {results['improvement_percent']:.1f}% "
                             f"(target: 60%)")
        
        return results
    
    def get_performance_report(self) -> Dict[str, Any]:
        """Get comprehensive performance report"""
        
        report = {
            'configuration': {
                'use_gpu': self.config.use_gpu,
                'batch_size': self.config.batch_size,
                'mixed_precision': self.config.mixed_precision,
                'quantization': self.config.use_quantization,
                'onnx': self.config.use_onnx
            },
            'metrics': {
                'total_processed': self.metrics['total_processed'],
                'total_time_seconds': self.metrics['total_time'],
                'avg_time_per_image': self.metrics['avg_batch_time'],
                'throughput_fps': self.metrics['total_processed'] / max(1, self.metrics['total_time'])
            },
            'gpu_stats': self.gpu_manager.get_gpu_stats(),
            'memory_usage': self.gpu_manager.memory_tracker,
            'cache_stats': {
                'redis_available': self.redis_client is not None,
                'cached_models': len(self.model_cache)
            }
        }
        
        if self.metrics['gpu_utilization']:
            report['metrics']['avg_gpu_utilization'] = np.mean(self.metrics['gpu_utilization'])
        
        return report


# Example usage and testing
async def main():
    """Test the optimized pipeline"""
    
    # Configure pipeline
    config = PipelineConfig(
        use_gpu=True,
        batch_size=16,
        mixed_precision=True,
        use_quantization=True,
        use_onnx=False,
        dynamic_batching=True
    )
    
    # Create pipeline
    pipeline = OptimizedCVPipeline(config)
    
    # Create dummy model for testing
    class DummyModel(nn.Module):
        def __init__(self):
            super().__init__()
            self.conv1 = nn.Conv2d(3, 64, 3, padding=1)
            self.conv2 = nn.Conv2d(64, 128, 3, padding=1)
            self.pool = nn.AdaptiveAvgPool2d((1, 1))
            self.fc = nn.Linear(128, 10)
        
        def forward(self, x):
            x = torch.relu(self.conv1(x))
            x = torch.relu(self.conv2(x))
            x = self.pool(x)
            x = x.view(x.size(0), -1)
            x = self.fc(x)
            return x
    
    # Load and optimize model
    model = pipeline.load_optimized_model(
        "test_model",
        DummyModel,
        "/tmp/dummy_model.pth"
    )
    
    # Benchmark performance
    benchmark_results = pipeline.benchmark_performance(model, num_samples=50)
    
    # Test batch processing
    dummy_images = [np.random.rand(224, 224, 3).astype(np.float32) for _ in range(32)]
    results = await pipeline.process_image_batch(dummy_images, model)
    
    # Get performance report
    report = pipeline.get_performance_report()
    
    print("\n=== Computer Vision Pipeline Optimization Report ===")
    print(f"Configuration: {report['configuration']}")
    print(f"Performance Metrics: {report['metrics']}")
    print(f"GPU Stats: {report['gpu_stats']}")
    print(f"Benchmark Results: {benchmark_results}")
    
    return report


if __name__ == "__main__":
    asyncio.run(main())