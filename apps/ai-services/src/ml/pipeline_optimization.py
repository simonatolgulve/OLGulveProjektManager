"""
Computer Vision Pipeline Optimization
Implements GPU acceleration, model ensemble, and performance optimization
"""

import os
import time
import json
import logging
import asyncio
from typing import Dict, List, Optional, Tuple, Any, Union
from datetime import datetime
from dataclasses import dataclass
import numpy as np
import torch
import torch.nn as nn
import torch.cuda.amp as amp
from torch.nn.parallel import DataParallel, DistributedDataParallel
import torchvision.transforms as transforms
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
import multiprocessing as mp
from queue import Queue
import threading
import psutil
import GPUtil
from collections import deque
import onnxruntime as ort
import tensorrt as trt

logger = logging.getLogger(__name__)


@dataclass
class OptimizationMetrics:
    """Metrics for pipeline optimization"""
    inference_time_ms: float
    preprocessing_time_ms: float
    postprocessing_time_ms: float
    total_time_ms: float
    throughput_fps: float
    gpu_utilization: float
    memory_usage_mb: float
    batch_size: int
    model_name: str
    optimization_technique: str


class GPUAccelerator:
    """GPU acceleration for computer vision models"""
    
    def __init__(self, device_id: int = 0):
        self.device_id = device_id
        self.device = torch.device(f'cuda:{device_id}' if torch.cuda.is_available() else 'cpu')
        
        # Check GPU availability
        self.gpu_available = torch.cuda.is_available()
        if self.gpu_available:
            self.gpu_properties = torch.cuda.get_device_properties(device_id)
            logger.info(f"GPU detected: {self.gpu_properties.name}")
            logger.info(f"GPU Memory: {self.gpu_properties.total_memory / 1e9:.2f} GB")
        else:
            logger.warning("No GPU detected, falling back to CPU")
        
        # Mixed precision training
        self.scaler = amp.GradScaler() if self.gpu_available else None
        
        # CUDA streams for parallel execution
        self.streams = []
        if self.gpu_available:
            for _ in range(4):  # Create 4 CUDA streams
                self.streams.append(torch.cuda.Stream())
    
    def optimize_model(self, model: nn.Module, 
                      optimization: str = "all") -> nn.Module:
        """
        Apply various optimization techniques to the model
        
        Args:
            model: PyTorch model to optimize
            optimization: Type of optimization ('fp16', 'int8', 'tensorrt', 'all')
        
        Returns:
            Optimized model
        """
        
        model = model.to(self.device)
        
        if optimization in ["fp16", "all"]:
            model = self._apply_mixed_precision(model)
        
        if optimization in ["int8", "all"]:
            model = self._apply_quantization(model)
        
        if optimization in ["tensorrt", "all"] and self.gpu_available:
            model = self._convert_to_tensorrt(model)
        
        if self.gpu_available:
            # Enable cuDNN autotuner for optimal convolution algorithms
            torch.backends.cudnn.benchmark = True
            torch.backends.cudnn.deterministic = False
        
        return model
    
    def _apply_mixed_precision(self, model: nn.Module) -> nn.Module:
        """Apply FP16 mixed precision for faster inference"""
        
        if not self.gpu_available:
            return model
        
        # Convert model to half precision
        model = model.half()
        
        # Keep batch norm in FP32 for stability
        for module in model.modules():
            if isinstance(module, (nn.BatchNorm1d, nn.BatchNorm2d, nn.BatchNorm3d)):
                module.float()
        
        logger.info("Applied FP16 mixed precision")
        return model
    
    def _apply_quantization(self, model: nn.Module) -> nn.Module:
        """Apply INT8 quantization for faster inference"""
        
        # Dynamic quantization
        quantized_model = torch.quantization.quantize_dynamic(
            model,
            {nn.Linear, nn.Conv2d},
            dtype=torch.qint8
        )
        
        logger.info("Applied INT8 quantization")
        return quantized_model
    
    def _convert_to_tensorrt(self, model: nn.Module) -> Any:
        """Convert model to TensorRT for maximum performance"""
        
        try:
            import torch2trt
            
            # Create example input
            x = torch.randn(1, 3, 224, 224).to(self.device)
            
            # Convert to TensorRT
            model_trt = torch2trt.torch2trt(
                model,
                [x],
                fp16_mode=True,
                max_batch_size=32
            )
            
            logger.info("Converted model to TensorRT")
            return model_trt
        
        except ImportError:
            logger.warning("TensorRT not available, skipping conversion")
            return model
    
    def parallel_inference(self, model: nn.Module, 
                          batches: List[torch.Tensor]) -> List[torch.Tensor]:
        """
        Perform parallel inference using CUDA streams
        
        Args:
            model: Optimized model
            batches: List of input batches
        
        Returns:
            List of predictions
        """
        
        if not self.gpu_available or not self.streams:
            # Fallback to sequential processing
            return [model(batch) for batch in batches]
        
        results = []
        
        # Distribute batches across streams
        for i, batch in enumerate(batches):
            stream = self.streams[i % len(self.streams)]
            
            with torch.cuda.stream(stream):
                batch = batch.to(self.device, non_blocking=True)
                with torch.no_grad():
                    output = model(batch)
                results.append(output)
        
        # Synchronize all streams
        for stream in self.streams:
            stream.synchronize()
        
        return results
    
    def profile_performance(self, model: nn.Module, 
                          input_shape: Tuple[int, ...],
                          num_iterations: int = 100) -> OptimizationMetrics:
        """Profile model performance"""
        
        model.eval()
        
        # Warmup
        dummy_input = torch.randn(1, *input_shape[1:]).to(self.device)
        for _ in range(10):
            with torch.no_grad():
                _ = model(dummy_input)
        
        # Timing
        if self.gpu_available:
            torch.cuda.synchronize()
        
        times = []
        memory_usage = []
        
        for _ in range(num_iterations):
            # Create batch
            batch = torch.randn(*input_shape).to(self.device)
            
            # Measure GPU utilization
            if self.gpu_available:
                gpu_util = GPUtil.getGPUs()[self.device_id].load * 100
                mem_used = torch.cuda.memory_allocated(self.device) / 1e6
            else:
                gpu_util = 0
                mem_used = psutil.Process().memory_info().rss / 1e6
            
            start = time.perf_counter()
            
            with torch.no_grad():
                if self.gpu_available:
                    with amp.autocast():
                        output = model(batch)
                else:
                    output = model(batch)
            
            if self.gpu_available:
                torch.cuda.synchronize()
            
            end = time.perf_counter()
            
            times.append((end - start) * 1000)  # Convert to ms
            memory_usage.append(mem_used)
        
        # Calculate metrics
        avg_time = np.mean(times)
        throughput = input_shape[0] / (avg_time / 1000)  # FPS
        
        return OptimizationMetrics(
            inference_time_ms=avg_time,
            preprocessing_time_ms=0,  # Would be measured separately
            postprocessing_time_ms=0,  # Would be measured separately
            total_time_ms=avg_time,
            throughput_fps=throughput,
            gpu_utilization=gpu_util if self.gpu_available else 0,
            memory_usage_mb=np.mean(memory_usage),
            batch_size=input_shape[0],
            model_name=model.__class__.__name__,
            optimization_technique="gpu_accelerated"
        )


class ModelEnsemble:
    """Ensemble of models for improved accuracy"""
    
    def __init__(self, models: List[nn.Module], weights: Optional[List[float]] = None):
        self.models = models
        self.weights = weights or [1.0 / len(models)] * len(models)
        
        # Ensure weights sum to 1
        self.weights = [w / sum(self.weights) for w in self.weights]
        
        logger.info(f"Created ensemble with {len(models)} models")
    
    def predict(self, input_data: torch.Tensor, 
               method: str = "average") -> torch.Tensor:
        """
        Make ensemble prediction
        
        Args:
            input_data: Input tensor
            method: Ensemble method ('average', 'weighted', 'voting', 'stacking')
        
        Returns:
            Ensemble prediction
        """
        
        predictions = []
        
        # Get predictions from all models
        with torch.no_grad():
            for model in self.models:
                model.eval()
                pred = model(input_data)
                predictions.append(pred)
        
        if method == "average":
            return self._average_ensemble(predictions)
        elif method == "weighted":
            return self._weighted_ensemble(predictions)
        elif method == "voting":
            return self._voting_ensemble(predictions)
        elif method == "stacking":
            return self._stacking_ensemble(predictions, input_data)
        else:
            raise ValueError(f"Unknown ensemble method: {method}")
    
    def _average_ensemble(self, predictions: List[torch.Tensor]) -> torch.Tensor:
        """Simple average of predictions"""
        return torch.stack(predictions).mean(dim=0)
    
    def _weighted_ensemble(self, predictions: List[torch.Tensor]) -> torch.Tensor:
        """Weighted average of predictions"""
        weighted_preds = [p * w for p, w in zip(predictions, self.weights)]
        return torch.stack(weighted_preds).sum(dim=0)
    
    def _voting_ensemble(self, predictions: List[torch.Tensor]) -> torch.Tensor:
        """Majority voting for classification"""
        # Get class predictions
        class_preds = [torch.argmax(p, dim=-1) for p in predictions]
        stacked = torch.stack(class_preds)
        
        # Mode (most common prediction)
        mode, _ = torch.mode(stacked, dim=0)
        
        # Convert back to one-hot or probabilities
        num_classes = predictions[0].shape[-1]
        result = torch.zeros_like(predictions[0])
        result.scatter_(-1, mode.unsqueeze(-1), 1)
        
        return result
    
    def _stacking_ensemble(self, predictions: List[torch.Tensor],
                          input_data: torch.Tensor) -> torch.Tensor:
        """Stacking ensemble with meta-learner"""
        # Concatenate predictions as features for meta-learner
        features = torch.cat(predictions, dim=-1)
        
        # Simple linear meta-learner (would be trained separately)
        # For now, return weighted average
        return self._weighted_ensemble(predictions)
    
    def parallel_predict(self, input_data: torch.Tensor,
                        executor: ThreadPoolExecutor) -> torch.Tensor:
        """Parallel prediction across ensemble models"""
        
        futures = []
        
        for model in self.models:
            future = executor.submit(self._single_model_predict, model, input_data)
            futures.append(future)
        
        predictions = [f.result() for f in futures]
        
        return self._weighted_ensemble(predictions)
    
    def _single_model_predict(self, model: nn.Module,
                            input_data: torch.Tensor) -> torch.Tensor:
        """Prediction from single model"""
        model.eval()
        with torch.no_grad():
            return model(input_data)


class BatchProcessor:
    """Efficient batch processing for high-volume workflows"""
    
    def __init__(self, model: nn.Module, batch_size: int = 32,
                max_queue_size: int = 100):
        self.model = model
        self.batch_size = batch_size
        self.max_queue_size = max_queue_size
        
        # Queues for pipeline
        self.input_queue = Queue(maxsize=max_queue_size)
        self.output_queue = Queue(maxsize=max_queue_size)
        
        # Processing statistics
        self.processed_count = 0
        self.processing_times = deque(maxlen=1000)
        
        # Worker thread
        self.processing_thread = None
        self.stop_processing = threading.Event()
    
    def start(self):
        """Start batch processing thread"""
        self.stop_processing.clear()
        self.processing_thread = threading.Thread(target=self._process_batches)
        self.processing_thread.daemon = True
        self.processing_thread.start()
        logger.info("Batch processor started")
    
    def stop(self):
        """Stop batch processing"""
        self.stop_processing.set()
        if self.processing_thread:
            self.processing_thread.join(timeout=5)
        logger.info("Batch processor stopped")
    
    def add_item(self, item_id: str, data: np.ndarray) -> bool:
        """Add item to processing queue"""
        try:
            self.input_queue.put((item_id, data), timeout=1)
            return True
        except:
            return False
    
    def get_result(self, timeout: float = 1.0) -> Optional[Tuple[str, Any]]:
        """Get processed result"""
        try:
            return self.output_queue.get(timeout=timeout)
        except:
            return None
    
    def _process_batches(self):
        """Main batch processing loop"""
        
        batch_items = []
        batch_ids = []
        
        while not self.stop_processing.is_set():
            try:
                # Collect items for batch
                while len(batch_items) < self.batch_size:
                    item = self.input_queue.get(timeout=0.1)
                    if item:
                        item_id, data = item
                        batch_ids.append(item_id)
                        batch_items.append(data)
                
                # Process batch when full or timeout
                if batch_items:
                    start_time = time.perf_counter()
                    
                    # Convert to tensor
                    batch_tensor = torch.stack([
                        torch.from_numpy(item) if isinstance(item, np.ndarray) 
                        else item for item in batch_items
                    ])
                    
                    # Run inference
                    with torch.no_grad():
                        predictions = self.model(batch_tensor)
                    
                    # Measure time
                    process_time = (time.perf_counter() - start_time) * 1000
                    self.processing_times.append(process_time)
                    
                    # Queue results
                    for item_id, pred in zip(batch_ids, predictions):
                        self.output_queue.put((item_id, pred))
                        self.processed_count += 1
                    
                    # Clear batch
                    batch_items.clear()
                    batch_ids.clear()
                    
                    logger.debug(f"Processed batch in {process_time:.2f}ms")
            
            except Exception as e:
                logger.error(f"Batch processing error: {e}")
                batch_items.clear()
                batch_ids.clear()
    
    def get_statistics(self) -> Dict[str, float]:
        """Get processing statistics"""
        
        if not self.processing_times:
            return {}
        
        times = list(self.processing_times)
        
        return {
            "total_processed": self.processed_count,
            "avg_batch_time_ms": np.mean(times),
            "p95_batch_time_ms": np.percentile(times, 95),
            "p99_batch_time_ms": np.percentile(times, 99),
            "throughput_items_per_sec": (
                self.processed_count / sum(times) * 1000 
                if times else 0
            )
        }


class PipelineOptimizer:
    """Main pipeline optimizer coordinating all optimization techniques"""
    
    def __init__(self):
        self.gpu_accelerator = GPUAccelerator()
        self.models = {}
        self.ensembles = {}
        self.batch_processors = {}
        
        # Optimization configs
        self.optimization_config = {
            "enable_gpu": torch.cuda.is_available(),
            "enable_fp16": True,
            "enable_quantization": False,  # Can affect accuracy
            "enable_tensorrt": False,  # Requires setup
            "enable_batching": True,
            "batch_size": 32,
            "enable_ensemble": False,
            "ensemble_size": 3,
            "enable_caching": True,
            "cache_size": 1000
        }
        
        # Performance targets
        self.performance_targets = {
            "target_fps": 30,
            "target_latency_ms": 50,
            "min_accuracy": 0.90
        }
        
        # Cache for results
        self.result_cache = {}
        self.cache_hits = 0
        self.cache_misses = 0
    
    def optimize_pipeline(self, model: nn.Module, 
                         input_shape: Tuple[int, ...]) -> Dict[str, Any]:
        """
        Optimize complete vision pipeline
        
        Args:
            model: Base model to optimize
            input_shape: Expected input shape
        
        Returns:
            Optimization results and metrics
        """
        
        results = {
            "baseline": {},
            "optimized": {},
            "improvement": {},
            "techniques_applied": []
        }
        
        # Baseline performance
        logger.info("Measuring baseline performance...")
        baseline_metrics = self.gpu_accelerator.profile_performance(
            model, input_shape
        )
        results["baseline"] = baseline_metrics.__dict__
        
        # Apply optimizations
        optimized_model = model
        
        if self.optimization_config["enable_gpu"]:
            optimized_model = self.gpu_accelerator.optimize_model(
                optimized_model, "fp16" if self.optimization_config["enable_fp16"] else "none"
            )
            results["techniques_applied"].append("gpu_acceleration")
            
            if self.optimization_config["enable_fp16"]:
                results["techniques_applied"].append("mixed_precision_fp16")
        
        if self.optimization_config["enable_quantization"]:
            optimized_model = self.gpu_accelerator._apply_quantization(optimized_model)
            results["techniques_applied"].append("int8_quantization")
        
        # Create ensemble if enabled
        if self.optimization_config["enable_ensemble"]:
            ensemble_models = [optimized_model]
            for _ in range(self.optimization_config["ensemble_size"] - 1):
                # In practice, load different model variants
                ensemble_models.append(optimized_model)
            
            self.ensembles["main"] = ModelEnsemble(ensemble_models)
            results["techniques_applied"].append("model_ensemble")
        
        # Setup batch processing
        if self.optimization_config["enable_batching"]:
            self.batch_processors["main"] = BatchProcessor(
                optimized_model,
                batch_size=self.optimization_config["batch_size"]
            )
            self.batch_processors["main"].start()
            results["techniques_applied"].append("batch_processing")
        
        # Measure optimized performance
        logger.info("Measuring optimized performance...")
        optimized_metrics = self.gpu_accelerator.profile_performance(
            optimized_model, input_shape
        )
        results["optimized"] = optimized_metrics.__dict__
        
        # Calculate improvements
        results["improvement"] = {
            "speedup": baseline_metrics.total_time_ms / optimized_metrics.total_time_ms,
            "latency_reduction_pct": (
                (baseline_metrics.total_time_ms - optimized_metrics.total_time_ms) 
                / baseline_metrics.total_time_ms * 100
            ),
            "throughput_increase_pct": (
                (optimized_metrics.throughput_fps - baseline_metrics.throughput_fps)
                / baseline_metrics.throughput_fps * 100
            ),
            "memory_reduction_pct": (
                (baseline_metrics.memory_usage_mb - optimized_metrics.memory_usage_mb)
                / baseline_metrics.memory_usage_mb * 100
                if baseline_metrics.memory_usage_mb > 0 else 0
            )
        }
        
        # Check if targets are met
        results["targets_met"] = {
            "fps": optimized_metrics.throughput_fps >= self.performance_targets["target_fps"],
            "latency": optimized_metrics.total_time_ms <= self.performance_targets["target_latency_ms"]
        }
        
        # Store optimized model
        self.models["optimized"] = optimized_model
        
        logger.info(f"Pipeline optimization complete: {results['improvement']['speedup']:.2f}x speedup")
        
        return results
    
    def process_with_cache(self, item_id: str, data: np.ndarray) -> Any:
        """Process with caching for repeated inputs"""
        
        # Check cache
        cache_key = hashlib.md5(data.tobytes()).hexdigest()
        
        if cache_key in self.result_cache:
            self.cache_hits += 1
            return self.result_cache[cache_key]
        
        self.cache_misses += 1
        
        # Process
        if "main" in self.batch_processors:
            processor = self.batch_processors["main"]
            processor.add_item(item_id, data)
            result = processor.get_result(timeout=5.0)
            
            if result:
                _, prediction = result
                # Cache result
                if len(self.result_cache) < self.optimization_config["cache_size"]:
                    self.result_cache[cache_key] = prediction
                return prediction
        
        return None
    
    def auto_tune(self, validation_data: List[Tuple[np.ndarray, Any]]) -> Dict[str, Any]:
        """
        Automatically tune optimization parameters
        
        Args:
            validation_data: List of (input, expected_output) for validation
        
        Returns:
            Best configuration found
        """
        
        best_config = self.optimization_config.copy()
        best_score = 0
        
        # Grid search over key parameters
        batch_sizes = [16, 32, 64]
        fp16_options = [True, False]
        quantization_options = [True, False]
        
        for batch_size in batch_sizes:
            for use_fp16 in fp16_options:
                for use_quant in quantization_options:
                    # Update config
                    test_config = {
                        "batch_size": batch_size,
                        "enable_fp16": use_fp16,
                        "enable_quantization": use_quant
                    }
                    
                    # Evaluate
                    score = self._evaluate_config(test_config, validation_data)
                    
                    if score > best_score:
                        best_score = score
                        best_config.update(test_config)
                    
                    logger.info(f"Config score: {score:.3f} - {test_config}")
        
        # Update with best config
        self.optimization_config = best_config
        
        return {
            "best_config": best_config,
            "best_score": best_score
        }
    
    def _evaluate_config(self, config: Dict[str, Any],
                        validation_data: List[Tuple[np.ndarray, Any]]) -> float:
        """Evaluate a configuration"""
        
        # Simplified evaluation - in practice would measure accuracy and speed
        score = 1.0
        
        # Prefer larger batch sizes for throughput
        score *= (config["batch_size"] / 64)
        
        # FP16 gives speed boost
        if config["enable_fp16"]:
            score *= 1.2
        
        # Quantization gives speed but may hurt accuracy
        if config["enable_quantization"]:
            score *= 1.1
        
        return score
    
    def get_optimization_report(self) -> Dict[str, Any]:
        """Generate comprehensive optimization report"""
        
        report = {
            "configuration": self.optimization_config,
            "performance_targets": self.performance_targets,
            "models_loaded": list(self.models.keys()),
            "ensembles_created": list(self.ensembles.keys()),
            "batch_processors": {
                name: processor.get_statistics()
                for name, processor in self.batch_processors.items()
            },
            "cache_statistics": {
                "hits": self.cache_hits,
                "misses": self.cache_misses,
                "hit_rate": self.cache_hits / (self.cache_hits + self.cache_misses)
                if (self.cache_hits + self.cache_misses) > 0 else 0
            },
            "gpu_info": {}
        }
        
        # Add GPU info if available
        if torch.cuda.is_available():
            report["gpu_info"] = {
                "device_count": torch.cuda.device_count(),
                "current_device": torch.cuda.current_device(),
                "device_name": torch.cuda.get_device_name(),
                "memory_allocated_mb": torch.cuda.memory_allocated() / 1e6,
                "memory_reserved_mb": torch.cuda.memory_reserved() / 1e6
            }
        
        return report
    
    def cleanup(self):
        """Cleanup resources"""
        
        # Stop batch processors
        for processor in self.batch_processors.values():
            processor.stop()
        
        # Clear cache
        self.result_cache.clear()
        
        # Clear CUDA cache
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        
        logger.info("Pipeline optimizer cleaned up")


def benchmark_optimizations():
    """Benchmark different optimization techniques"""
    
    # Create dummy model for testing
    class DummyModel(nn.Module):
        def __init__(self):
            super().__init__()
            self.conv1 = nn.Conv2d(3, 64, 3, padding=1)
            self.conv2 = nn.Conv2d(64, 128, 3, padding=1)
            self.pool = nn.MaxPool2d(2)
            self.fc = nn.Linear(128 * 56 * 56, 10)
        
        def forward(self, x):
            x = torch.relu(self.conv1(x))
            x = self.pool(x)
            x = torch.relu(self.conv2(x))
            x = self.pool(x)
            x = x.view(x.size(0), -1)
            x = self.fc(x)
            return x
    
    model = DummyModel()
    input_shape = (8, 3, 224, 224)  # Batch of 8 images
    
    # Initialize optimizer
    optimizer = PipelineOptimizer()
    
    # Run optimization
    results = optimizer.optimize_pipeline(model, input_shape)
    
    # Print results
    print("\n=== Optimization Results ===")
    print(f"Techniques applied: {', '.join(results['techniques_applied'])}")
    print(f"\nBaseline Performance:")
    print(f"  - Inference time: {results['baseline']['inference_time_ms']:.2f} ms")
    print(f"  - Throughput: {results['baseline']['throughput_fps']:.2f} FPS")
    print(f"  - Memory: {results['baseline']['memory_usage_mb']:.2f} MB")
    
    print(f"\nOptimized Performance:")
    print(f"  - Inference time: {results['optimized']['inference_time_ms']:.2f} ms")
    print(f"  - Throughput: {results['optimized']['throughput_fps']:.2f} FPS")
    print(f"  - Memory: {results['optimized']['memory_usage_mb']:.2f} MB")
    
    print(f"\nImprovement:")
    print(f"  - Speedup: {results['improvement']['speedup']:.2f}x")
    print(f"  - Latency reduction: {results['improvement']['latency_reduction_pct']:.1f}%")
    print(f"  - Throughput increase: {results['improvement']['throughput_increase_pct']:.1f}%")
    
    if results['improvement']['memory_reduction_pct'] > 0:
        print(f"  - Memory reduction: {results['improvement']['memory_reduction_pct']:.1f}%")
    
    print(f"\nTargets Met:")
    for target, met in results['targets_met'].items():
        status = "✓" if met else "✗"
        print(f"  - {target}: {status}")
    
    # Get optimization report
    report = optimizer.get_optimization_report()
    print(f"\nOptimization Report:")
    print(json.dumps(report, indent=2, default=str))
    
    # Cleanup
    optimizer.cleanup()


if __name__ == "__main__":
    benchmark_optimizations()