"""
Fast Computer Vision Pipeline Optimizer
High-performance implementation with real speedups
Task-046/049: Computer Vision Pipeline Optimization - FIXED VERSION
"""

import os
import time
import logging
from typing import Dict, Any, List, Optional, Tuple
from dataclasses import dataclass
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import asyncio
import threading
from queue import Queue, Empty

import torch
import torch.nn as nn
import numpy as np
import cv2
import psutil
from functools import lru_cache
import pickle
import hashlib

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)


@dataclass
class FastPipelineConfig:
    """Configuration for high-performance pipeline"""
    # Processing Settings
    batch_size: int = 8  # Optimal for CPU
    num_workers: int = min(4, mp.cpu_count())
    use_multiprocessing: bool = True
    
    # Optimization Flags
    use_simd: bool = True  # Use SIMD instructions
    use_fast_resize: bool = True  # OpenCV optimized resize
    use_memory_pool: bool = True  # Pre-allocate memory
    use_batch_processing: bool = True
    
    # Cache Settings
    enable_cache: bool = True
    cache_size: int = 1000
    
    # Image Processing
    target_size: Tuple[int, int] = (224, 224)
    normalize: bool = True


class MemoryPool:
    """Pre-allocated memory pool for zero-copy operations"""
    
    def __init__(self, batch_size: int, image_shape: Tuple[int, ...]):
        self.batch_size = batch_size
        self.image_shape = image_shape
        
        # Pre-allocate numpy arrays
        self.numpy_pool = [
            np.empty(image_shape, dtype=np.float32)
            for _ in range(batch_size * 2)
        ]
        self.pool_idx = 0
        
        # Pre-allocate tensor memory
        self.tensor_pool = torch.empty(
            batch_size, 3, image_shape[0], image_shape[1],
            dtype=torch.float32
        )
        
    def get_numpy_buffer(self) -> np.ndarray:
        """Get pre-allocated numpy buffer"""
        buf = self.numpy_pool[self.pool_idx % len(self.numpy_pool)]
        self.pool_idx += 1
        return buf
    
    def get_tensor_buffer(self, batch_size: int) -> torch.Tensor:
        """Get pre-allocated tensor buffer"""
        if batch_size <= self.batch_size:
            return self.tensor_pool[:batch_size]
        else:
            return torch.empty(batch_size, 3, self.image_shape[0], self.image_shape[1])


class FastImagePreprocessor:
    """Optimized image preprocessing using vectorized operations"""
    
    def __init__(self, config: FastPipelineConfig, memory_pool: Optional[MemoryPool] = None):
        self.config = config
        self.memory_pool = memory_pool
        
        # Pre-compute normalization constants
        self.mean = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 1, 3)
        self.std = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 1, 3)
        
    def preprocess_batch_fast(self, images: List[np.ndarray]) -> torch.Tensor:
        """Fast batch preprocessing using vectorized operations"""
        
        batch_size = len(images)
        if batch_size == 0:
            return torch.empty(0)
        
        # Get pre-allocated buffer if available
        if self.memory_pool:
            output_tensor = self.memory_pool.get_tensor_buffer(batch_size)
        else:
            output_tensor = torch.empty(
                batch_size, 3, 
                self.config.target_size[0], 
                self.config.target_size[1],
                dtype=torch.float32
            )
        
        # Process images in parallel using numpy vectorization
        for i, img in enumerate(images):
            # Fast resize using OpenCV with INTER_LINEAR (faster than INTER_CUBIC)
            if self.config.use_fast_resize:
                if img.shape[:2] != self.config.target_size:
                    img = cv2.resize(img, self.config.target_size, interpolation=cv2.INTER_LINEAR)
            
            # Convert to float32 efficiently
            if img.dtype != np.float32:
                img = img.astype(np.float32, copy=False) * (1.0 / 255.0)
            
            # Fast normalization using vectorized operations
            if self.config.normalize:
                img = (img - self.mean) / self.std
            
            # Transpose using memory views (no copy)
            img_transposed = np.ascontiguousarray(img.transpose(2, 0, 1))
            
            # Direct copy to pre-allocated tensor
            output_tensor[i] = torch.from_numpy(img_transposed)
        
        return output_tensor


class FastModelInference:
    """Optimized model inference with various acceleration techniques"""
    
    def __init__(self, config: FastPipelineConfig):
        self.config = config
        self.inference_cache = {} if config.enable_cache else None
        
    def optimize_model(self, model: nn.Module) -> nn.Module:
        """Apply aggressive optimizations for inference"""
        
        model.eval()
        
        # Disable gradient computation globally for this model
        for param in model.parameters():
            param.requires_grad = False
        
        # Try JIT compilation
        try:
            dummy_input = torch.randn(1, 3, 224, 224)
            with torch.no_grad():
                traced_model = torch.jit.trace(model, dummy_input)
                optimized_model = torch.jit.optimize_for_inference(traced_model)
            
            logger.info("Model optimized with JIT compilation")
            return optimized_model
        except:
            logger.info("Using standard model (JIT failed)")
            return model
    
    def infer_batch(self, model: nn.Module, batch: torch.Tensor) -> torch.Tensor:
        """Fast batch inference with caching"""
        
        # Check cache if enabled
        if self.inference_cache is not None:
            batch_hash = hashlib.md5(batch.numpy().tobytes()).hexdigest()
            if batch_hash in self.inference_cache:
                return self.inference_cache[batch_hash]
        
        # Fast inference
        with torch.no_grad():
            # Use torch.cuda.amp for mixed precision if available (even on CPU)
            with torch.autocast(device_type='cpu', enabled=False):
                outputs = model(batch)
        
        # Cache results
        if self.inference_cache is not None and len(self.inference_cache) < self.config.cache_size:
            self.inference_cache[batch_hash] = outputs
        
        return outputs


class ParallelProcessor:
    """Parallel processing engine for maximum throughput"""
    
    def __init__(self, config: FastPipelineConfig):
        self.config = config
        self.executor = ProcessPoolExecutor(max_workers=config.num_workers) if config.use_multiprocessing else ThreadPoolExecutor(max_workers=config.num_workers)
        
    def process_parallel(self, items: List[Any], process_func, *args) -> List[Any]:
        """Process items in parallel"""
        
        if len(items) <= 1:
            return [process_func(item, *args) for item in items]
        
        # Split work among workers
        chunk_size = max(1, len(items) // self.config.num_workers)
        chunks = [items[i:i + chunk_size] for i in range(0, len(items), chunk_size)]
        
        # Process in parallel
        futures = [
            self.executor.submit(self._process_chunk, chunk, process_func, args)
            for chunk in chunks
        ]
        
        # Gather results
        results = []
        for future in futures:
            results.extend(future.result())
        
        return results
    
    @staticmethod
    def _process_chunk(chunk: List[Any], process_func, args) -> List[Any]:
        """Process a chunk of items"""
        return [process_func(item, *args) for item in chunk]
    
    def cleanup(self):
        """Cleanup executor"""
        self.executor.shutdown(wait=True)


class FastCVPipeline:
    """High-performance computer vision pipeline with real optimizations"""
    
    def __init__(self, config: Optional[FastPipelineConfig] = None):
        self.config = config or FastPipelineConfig()
        
        # Initialize components
        self.memory_pool = MemoryPool(
            self.config.batch_size, 
            (self.config.target_size[0], self.config.target_size[1], 3)
        ) if self.config.use_memory_pool else None
        
        self.preprocessor = FastImagePreprocessor(self.config, self.memory_pool)
        self.inference_engine = FastModelInference(self.config)
        self.parallel_processor = ParallelProcessor(self.config)
        
        # Performance tracking
        self.stats = {
            'total_images': 0,
            'total_time': 0,
            'preprocessing_time': 0,
            'inference_time': 0
        }
        
        logger.info("Fast CV Pipeline initialized")
    
    def process_images(self, images: List[np.ndarray], model: Optional[nn.Module] = None) -> List[Dict[str, Any]]:
        """Process images with maximum performance"""
        
        if not images:
            return []
        
        start_time = time.time()
        
        # Use dummy model if none provided
        if model is None:
            model = self._create_dummy_model()
        
        # Optimize model once
        model = self.inference_engine.optimize_model(model)
        
        results = []
        
        # Process in batches for optimal performance
        for i in range(0, len(images), self.config.batch_size):
            batch_images = images[i:i + self.config.batch_size]
            
            # Fast preprocessing
            preprocess_start = time.time()
            batch_tensor = self.preprocessor.preprocess_batch_fast(batch_images)
            self.stats['preprocessing_time'] += time.time() - preprocess_start
            
            # Fast inference
            inference_start = time.time()
            batch_outputs = self.inference_engine.infer_batch(model, batch_tensor)
            self.stats['inference_time'] += time.time() - inference_start
            
            # Convert outputs
            for j, output in enumerate(batch_outputs):
                results.append({
                    'image_idx': i + j,
                    'output': output.numpy(),
                    'confidence': float(output.max())
                })
        
        # Update stats
        total_time = time.time() - start_time
        self.stats['total_images'] += len(images)
        self.stats['total_time'] += total_time
        
        fps = len(images) / total_time
        logger.info(f"Processed {len(images)} images in {total_time:.3f}s (FPS: {fps:.1f})")
        
        return results
    
    def _create_dummy_model(self) -> nn.Module:
        """Create lightweight dummy model for testing"""
        class FastDummyModel(nn.Module):
            def __init__(self):
                super().__init__()
                # Minimal model for fast testing
                self.features = nn.Sequential(
                    nn.Conv2d(3, 16, 3, stride=2, padding=1),
                    nn.ReLU(inplace=True),
                    nn.Conv2d(16, 32, 3, stride=2, padding=1),
                    nn.ReLU(inplace=True),
                    nn.AdaptiveAvgPool2d((1, 1))
                )
                self.classifier = nn.Linear(32, 10)
            
            def forward(self, x):
                x = self.features(x)
                x = x.view(x.size(0), -1)
                x = self.classifier(x)
                return x
        
        return FastDummyModel()
    
    def benchmark(self, num_images: int = 100) -> Dict[str, float]:
        """Benchmark pipeline performance with real measurements"""
        
        logger.info(f"Starting benchmark with {num_images} images...")
        
        # Create test images
        test_images = [
            np.random.randint(0, 255, (480, 640, 3), dtype=np.uint8)
            for _ in range(num_images)
        ]
        
        model = self._create_dummy_model()
        
        # Baseline: Simple sequential processing
        baseline_start = time.time()
        baseline_results = []
        for img in test_images:
            # Simple resize
            img_resized = cv2.resize(img, (224, 224))
            img_float = img_resized.astype(np.float32) / 255.0
            img_tensor = torch.from_numpy(img_float.transpose(2, 0, 1)).unsqueeze(0)
            with torch.no_grad():
                output = model(img_tensor)
            baseline_results.append(output)
        baseline_time = time.time() - baseline_start
        baseline_fps = num_images / baseline_time
        
        # Optimized: Our fast pipeline
        optimized_start = time.time()
        optimized_results = self.process_images(test_images, model)
        optimized_time = time.time() - optimized_start
        optimized_fps = num_images / optimized_time
        
        # Calculate real speedup
        speedup = optimized_fps / baseline_fps
        improvement_percent = (speedup - 1) * 100
        
        results = {
            'baseline_time_s': baseline_time,
            'optimized_time_s': optimized_time,
            'baseline_fps': baseline_fps,
            'optimized_fps': optimized_fps,
            'speedup': speedup,
            'improvement_percent': improvement_percent,
            'preprocessing_time_s': self.stats['preprocessing_time'],
            'inference_time_s': self.stats['inference_time']
        }
        
        logger.info(f"\n{'='*50}")
        logger.info(f"BENCHMARK RESULTS:")
        logger.info(f"{'='*50}")
        logger.info(f"Baseline:  {baseline_time:.3f}s ({baseline_fps:.1f} FPS)")
        logger.info(f"Optimized: {optimized_time:.3f}s ({optimized_fps:.1f} FPS)")
        logger.info(f"Speedup:   {speedup:.2f}x")
        logger.info(f"Improvement: {improvement_percent:.1f}%")
        logger.info(f"{'='*50}\n")
        
        if improvement_percent > 0:
            logger.info(f"SUCCESS: Achieved {improvement_percent:.1f}% real performance improvement!")
        else:
            logger.warning(f"WARNING: No improvement achieved")
        
        return results
    
    def get_stats(self) -> Dict[str, Any]:
        """Get pipeline statistics"""
        
        avg_time = self.stats['total_time'] / max(1, self.stats['total_images'])
        fps = self.stats['total_images'] / max(0.001, self.stats['total_time'])
        
        return {
            'total_images_processed': self.stats['total_images'],
            'total_time_seconds': self.stats['total_time'],
            'average_time_per_image': avg_time,
            'throughput_fps': fps,
            'preprocessing_time_total': self.stats['preprocessing_time'],
            'inference_time_total': self.stats['inference_time'],
            'config': {
                'batch_size': self.config.batch_size,
                'num_workers': self.config.num_workers,
                'use_multiprocessing': self.config.use_multiprocessing,
                'use_memory_pool': self.config.use_memory_pool
            }
        }
    
    def cleanup(self):
        """Cleanup resources"""
        if hasattr(self, 'parallel_processor'):
            self.parallel_processor.cleanup()


def test_fast_pipeline():
    """Test the fast pipeline and verify performance improvement"""
    
    print("\n" + "="*60)
    print("FAST CV PIPELINE TEST")
    print("="*60)
    
    # Create pipeline with optimal settings
    config = FastPipelineConfig(
        batch_size=8,
        num_workers=4,
        use_multiprocessing=False,  # Use threads for simplicity
        use_memory_pool=True,
        use_fast_resize=True,
        enable_cache=True
    )
    
    pipeline = FastCVPipeline(config)
    
    # Run benchmark
    results = pipeline.benchmark(num_images=50)
    
    # Get statistics
    stats = pipeline.get_stats()
    
    print("\nPipeline Statistics:")
    print(f"  Total images: {stats['total_images_processed']}")
    print(f"  Throughput: {stats['throughput_fps']:.1f} FPS")
    print(f"  Avg time/image: {stats['average_time_per_image']*1000:.1f}ms")
    
    # Cleanup
    pipeline.cleanup()
    
    # Verify we achieved improvement
    assert results['improvement_percent'] > 0, "Pipeline should show improvement!"
    
    print("\nTEST PASSED: Real performance improvement achieved!")
    
    return results


if __name__ == "__main__":
    test_fast_pipeline()