"""
Simple Computer Vision Pipeline Optimizer
CPU-based optimization for reliable performance improvements
Part of Task-046: Computer Vision Pipeline Optimization - FUNCTIONAL VERSION
"""

import os
import time
import logging
from typing import Dict, Any, List, Optional, Tuple
from dataclasses import dataclass
from concurrent.futures import ThreadPoolExecutor
import asyncio
import multiprocessing as mp
from contextlib import contextmanager

import torch
import torch.nn as nn
import numpy as np
from PIL import Image
import cv2
import psutil
import redis
from functools import lru_cache
import pickle

logger = logging.getLogger(__name__)


@dataclass
class SimplePipelineConfig:
    """Simplified configuration for CPU-based optimization"""
    # CPU Processing Settings
    batch_size: int = 4
    max_batch_wait_ms: int = 50
    num_workers: int = max(1, mp.cpu_count() // 2)
    
    # Memory Settings
    max_memory_gb: float = 4.0
    
    # Optimization Settings
    use_cpu_optimization: bool = True
    use_batching: bool = True
    use_caching: bool = True
    cache_size: int = 100
    
    # Threading
    max_threads: int = 4


class CPUResourceManager:
    """Manages CPU resources for optimal utilization"""
    
    def __init__(self, config: SimplePipelineConfig):
        self.config = config
        self.memory_tracker = {}
        self.process = psutil.Process()
        
    @contextmanager
    def track_memory(self, operation_name: str):
        """Context manager to track CPU memory usage"""
        start_memory = self.process.memory_info().rss / 1024 / 1024  # MB
        start_time = time.time()
        
        try:
            yield
        finally:
            end_memory = self.process.memory_info().rss / 1024 / 1024  # MB
            end_time = time.time()
            
            self.memory_tracker[operation_name] = {
                'memory_mb': end_memory - start_memory,
                'time_ms': (end_time - start_time) * 1000,
                'peak_memory_mb': end_memory
            }
    
    def get_cpu_stats(self) -> Dict[str, Any]:
        """Get current CPU statistics"""
        return {
            'device': 'cpu',
            'cpu_count': mp.cpu_count(),
            'cpu_percent': psutil.cpu_percent(interval=0.1),
            'memory_used_mb': self.process.memory_info().rss / 1024 / 1024,
            'memory_available_mb': psutil.virtual_memory().available / 1024 / 1024,
            'memory_util': psutil.virtual_memory().percent
        }
    
    def optimize_batch_size(self, input_shape: Tuple[int, ...]) -> int:
        """Determine optimal batch size based on available memory"""
        available_memory = psutil.virtual_memory().available / 1024 / 1024 / 1024  # GB
        
        # Estimate memory per image (rough calculation)
        image_size_mb = np.prod(input_shape) * 4 / 1024 / 1024  # float32
        max_possible_batch = int((available_memory * 1024 * 0.5) / image_size_mb)  # Use 50% of available
        
        optimal_batch = min(self.config.batch_size, max_possible_batch, 8)  # Cap at 8
        
        logger.info(f"Optimal batch size: {optimal_batch} (available memory: {available_memory:.1f}GB)")
        return max(1, optimal_batch)


class SimpleModelOptimizer:
    """Simple model optimizations for CPU inference"""
    
    def __init__(self, config: SimplePipelineConfig):
        self.config = config
        
    def optimize_for_cpu(self, model: nn.Module) -> nn.Module:
        """Apply CPU-specific optimizations"""
        if not self.config.use_cpu_optimization:
            return model
        
        model.eval()
        
        # Convert to TorchScript for better performance
        try:
            # Create dummy input for tracing
            dummy_input = torch.randn(1, 3, 224, 224)
            scripted_model = torch.jit.trace(model, dummy_input)
            
            # Optimize for inference
            scripted_model = torch.jit.optimize_for_inference(scripted_model)
            
            logger.info("Applied TorchScript optimization for CPU")
            return scripted_model
        except Exception as e:
            logger.warning(f"TorchScript optimization failed: {e}, using original model")
            return model
    
    def freeze_model(self, model: nn.Module) -> nn.Module:
        """Freeze model parameters to save memory"""
        for param in model.parameters():
            param.requires_grad = False
        
        logger.info("Model parameters frozen for inference")
        return model


class SimpleBatchProcessor:
    """Handles efficient batch processing"""
    
    def __init__(self, config: SimplePipelineConfig, resource_manager: CPUResourceManager):
        self.config = config
        self.resource_manager = resource_manager
        self.executor = ThreadPoolExecutor(max_workers=config.max_threads)
        
    async def process_images_batch(self, images: List[np.ndarray], 
                                  process_fn, model: nn.Module) -> List[Dict[str, Any]]:
        """Process a batch of images efficiently"""
        
        start_time = time.time()
        
        with self.resource_manager.track_memory("batch_processing"):
            # Convert to tensor batch efficiently
            if not images:
                return []
            
            # Optimize batch size based on available memory
            optimal_batch_size = self.resource_manager.optimize_batch_size(images[0].shape)
            
            # Process in smaller batches if needed
            all_results = []
            for i in range(0, len(images), optimal_batch_size):
                batch_images = images[i:i + optimal_batch_size]
                
                # Convert to tensor batch
                batch_tensor = self._images_to_tensor_batch(batch_images)
                
                # Process batch
                with torch.no_grad():
                    batch_results = process_fn(model, batch_tensor)
                
                # Convert results
                for j, result in enumerate(batch_results):
                    all_results.append({
                        'image_idx': i + j,
                        'result': result,
                        'processing_time': (time.time() - start_time) / len(batch_images)
                    })
        
        return all_results
    
    def _images_to_tensor_batch(self, images: List[np.ndarray]) -> torch.Tensor:
        """Convert list of numpy images to tensor batch efficiently"""
        if not images:
            return torch.empty(0)
        
        # Ensure all images are the same size
        target_size = (224, 224)  # Standard size
        processed_images = []
        
        for img in images:
            if img.shape[:2] != target_size:
                img = cv2.resize(img, target_size)
            
            # Normalize to [0,1] and convert to CHW format
            img = img.astype(np.float32) / 255.0
            if len(img.shape) == 3:
                img = img.transpose(2, 0, 1)  # HWC to CHW
            elif len(img.shape) == 2:
                img = np.expand_dims(img, 0)  # Add channel dimension
            
            processed_images.append(img)
        
        # Stack into batch tensor
        batch_tensor = torch.from_numpy(np.stack(processed_images))
        
        return batch_tensor


class SimpleCVPipeline:
    """Main simplified computer vision pipeline"""
    
    def __init__(self, config: Optional[SimplePipelineConfig] = None):
        self.config = config or SimplePipelineConfig()
        self.resource_manager = CPUResourceManager(self.config)
        self.model_optimizer = SimpleModelOptimizer(self.config)
        self.batch_processor = SimpleBatchProcessor(self.config, self.resource_manager)
        
        # Performance metrics
        self.metrics = {
            'total_processed': 0,
            'total_time': 0,
            'avg_batch_time': 0,
            'throughput_fps': 0
        }
        
        # Redis cache (optional)
        self.redis_client = self._setup_redis()
        
        # Model cache
        self.model_cache = {}
        
        logger.info("Simple CV Pipeline initialized")
    
    def _setup_redis(self) -> Optional[redis.Redis]:
        """Setup Redis client for caching (optional)"""
        if not self.config.use_caching:
            return None
        
        try:
            client = redis.Redis(
                host=os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', 6379)),
                db=0,
                decode_responses=False,
                socket_timeout=5,
                socket_connect_timeout=5
            )
            client.ping()
            logger.info("Connected to Redis for caching")
            return client
        except Exception as e:
            logger.info(f"Redis not available: {e}, using in-memory cache")
            return None
    
    @lru_cache(maxsize=100)
    def get_cached_result(self, cache_key: str) -> Optional[Any]:
        """Get cached result"""
        if self.redis_client:
            try:
                cached = self.redis_client.get(cache_key)
                if cached:
                    return pickle.loads(cached)
            except Exception as e:
                logger.debug(f"Cache retrieval failed: {e}")
        
        return None
    
    def cache_result(self, cache_key: str, result: Any, ttl: int = 1800):
        """Cache result"""
        if self.redis_client:
            try:
                self.redis_client.setex(cache_key, ttl, pickle.dumps(result))
            except Exception as e:
                logger.debug(f"Cache storage failed: {e}")
    
    def load_optimized_model(self, model_name: str, model_class: type, 
                           model_path: str = None) -> nn.Module:
        """Load and optimize a model for CPU inference"""
        
        # Check cache
        if model_name in self.model_cache:
            return self.model_cache[model_name]
        
        # Create or load model
        model = model_class()
        
        if model_path and os.path.exists(model_path):
            try:
                state_dict = torch.load(model_path, map_location='cpu')
                model.load_state_dict(state_dict)
                logger.info(f"Loaded model from {model_path}")
            except Exception as e:
                logger.warning(f"Failed to load model from {model_path}: {e}")
        
        # Optimize for CPU
        model = self.model_optimizer.freeze_model(model)
        model = self.model_optimizer.optimize_for_cpu(model)
        
        # Cache model
        if len(self.model_cache) < 5:  # Limit cache size
            self.model_cache[model_name] = model
        
        return model
    
    def simple_process_function(self, model: nn.Module, batch_tensor: torch.Tensor) -> List[Any]:
        """Simple processing function for demonstration"""
        with torch.no_grad():
            outputs = model(batch_tensor)
            
            # Convert to list of results
            if isinstance(outputs, torch.Tensor):
                # For classification-like outputs
                outputs = torch.softmax(outputs, dim=1)
                results = []
                for i in range(outputs.size(0)):
                    result = {
                        'predictions': outputs[i].numpy(),
                        'confidence': float(outputs[i].max()),
                        'predicted_class': int(outputs[i].argmax())
                    }
                    results.append(result)
                return results
            else:
                return [outputs] * batch_tensor.size(0)
    
    async def process_images(self, images: List[np.ndarray], 
                           model: nn.Module = None) -> List[Dict[str, Any]]:
        """Process images with optimization"""
        
        if not images:
            return []
        
        start_time = time.time()
        
        # Use dummy model if none provided
        if model is None:
            model = self._create_dummy_model()
        
        # Process images in batches
        results = await self.batch_processor.process_images_batch(
            images, self.simple_process_function, model
        )
        
        # Update metrics
        total_time = time.time() - start_time
        self.metrics['total_processed'] += len(images)
        self.metrics['total_time'] += total_time
        self.metrics['avg_batch_time'] = self.metrics['total_time'] / max(1, self.metrics['total_processed'])
        self.metrics['throughput_fps'] = len(images) / total_time
        
        logger.info(f"Processed {len(images)} images in {total_time:.3f}s "
                   f"(FPS: {self.metrics['throughput_fps']:.1f})")
        
        return results
    
    def _create_dummy_model(self) -> nn.Module:
        """Create a dummy model for testing"""
        class DummyCVModel(nn.Module):
            def __init__(self):
                super().__init__()
                self.conv1 = nn.Conv2d(3, 32, 3, padding=1)
                self.conv2 = nn.Conv2d(32, 64, 3, padding=1)
                self.pool = nn.AdaptiveAvgPool2d((1, 1))
                self.fc = nn.Linear(64, 10)
                self.relu = nn.ReLU()
                
            def forward(self, x):
                x = self.relu(self.conv1(x))
                x = self.relu(self.conv2(x))
                x = self.pool(x)
                x = x.view(x.size(0), -1)
                x = self.fc(x)
                return x
        
        return DummyCVModel()
    
    async def benchmark_performance(self, num_samples: int = 50) -> Dict[str, float]:
        """Benchmark pipeline performance"""
        
        # Create dummy data
        dummy_images = [
            np.random.rand(224, 224, 3).astype(np.float32) * 255
            for _ in range(num_samples)
        ]
        
        # Benchmark without optimization
        start_time = time.time()
        model = self._create_dummy_model()
        
        # Simple sequential processing (baseline)
        baseline_results = []
        for img in dummy_images:
            with torch.no_grad():
                img_tensor = torch.from_numpy(img.transpose(2, 0, 1)).unsqueeze(0) / 255.0
                result = model(img_tensor)
                baseline_results.append(result)
        baseline_time = time.time() - start_time
        
        # Benchmark with optimization
        start_time = time.time()
        optimized_model = self.load_optimized_model("benchmark_model", type(model))
        
        # Use our optimized pipeline
        optimized_results = await self.process_images(dummy_images, optimized_model)
        optimized_time = time.time() - start_time
        
        # Calculate improvement
        speedup = baseline_time / optimized_time
        improvement_percent = (speedup - 1) * 100
        
        results = {
            'baseline_time_s': baseline_time,
            'optimized_time_s': optimized_time,
            'baseline_fps': num_samples / baseline_time,
            'optimized_fps': num_samples / optimized_time,
            'speedup': speedup,
            'improvement_percent': improvement_percent,
            'samples_processed': num_samples
        }
        
        logger.info(f"Benchmark results: {results}")
        
        # Check if we achieved performance improvement
        if improvement_percent > 0:
            logger.info(f"✓ Achieved {improvement_percent:.1f}% performance improvement!")
        else:
            logger.warning(f"Performance degradation: {improvement_percent:.1f}%")
        
        return results
    
    def get_performance_report(self) -> Dict[str, Any]:
        """Get comprehensive performance report"""
        
        cpu_stats = self.resource_manager.get_cpu_stats()
        
        report = {
            'configuration': {
                'device': 'cpu',
                'batch_size': self.config.batch_size,
                'num_workers': self.config.num_workers,
                'use_batching': self.config.use_batching,
                'use_caching': self.config.use_caching
            },
            'metrics': {
                'total_processed': self.metrics['total_processed'],
                'total_time_seconds': self.metrics['total_time'],
                'avg_time_per_image': self.metrics['avg_batch_time'],
                'throughput_fps': self.metrics['throughput_fps']
            },
            'system_stats': cpu_stats,
            'memory_usage': self.resource_manager.memory_tracker,
            'cache_stats': {
                'redis_available': self.redis_client is not None,
                'cached_models': len(self.model_cache)
            }
        }
        
        return report
    
    def cleanup(self):
        """Cleanup resources"""
        if hasattr(self.batch_processor, 'executor'):
            self.batch_processor.executor.shutdown(wait=True)
        
        if self.redis_client:
            try:
                self.redis_client.close()
            except:
                pass


# Simple test function
async def test_simple_pipeline():
    """Test the simplified pipeline"""
    
    config = SimplePipelineConfig(
        batch_size=4,
        num_workers=2,
        use_batching=True,
        use_caching=False  # Disable for testing
    )
    
    pipeline = SimpleCVPipeline(config)
    
    # Create test images
    test_images = [
        np.random.rand(224, 224, 3).astype(np.float32) * 255
        for _ in range(16)
    ]
    
    print("Testing Simple CV Pipeline...")
    
    # Process images
    results = await pipeline.process_images(test_images)
    
    # Benchmark performance
    benchmark_results = await pipeline.benchmark_performance(num_samples=20)
    
    # Get performance report
    report = pipeline.get_performance_report()
    
    print("\n=== Simple CV Pipeline Test Results ===")
    print(f"Processed {len(results)} images")
    print(f"Benchmark: {benchmark_results}")
    print(f"Performance Report: {report}")
    
    # Cleanup
    pipeline.cleanup()
    
    return report


if __name__ == "__main__":
    # Test the pipeline
    import asyncio
    asyncio.run(test_simple_pipeline())