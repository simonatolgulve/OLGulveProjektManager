#!/usr/bin/env python3
"""
Performance Profiling for Python AI Services
Provides CPU profiling, memory tracking, and performance metrics
"""

import os
import time
import psutil
import tracemalloc
import cProfile
import pstats
import io
import json
import functools
import threading
from datetime import datetime
from typing import Any, Dict, List, Optional, Callable
from contextlib import contextmanager
from dataclasses import dataclass, asdict
import logging
import numpy as np

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@dataclass
class PerformanceMetrics:
    """Data class for storing performance metrics"""
    function_name: str
    execution_time: float
    cpu_percent: float
    memory_usage_mb: float
    memory_delta_mb: float
    timestamp: str
    additional_metrics: Dict[str, Any] = None


class PerformanceProfiler:
    """Main performance profiling class for AI services"""
    
    def __init__(self, enabled: bool = True, sample_rate: float = 0.1):
        self.enabled = enabled or os.environ.get('PERFORMANCE_PROFILING', 'false').lower() == 'true'
        self.sample_rate = sample_rate
        self.metrics_history: List[PerformanceMetrics] = []
        self.memory_snapshots: List[Any] = []
        self.cpu_profiles: Dict[str, pstats.Stats] = {}
        self.process = psutil.Process()
        
        # Start memory tracing if enabled
        if self.enabled:
            tracemalloc.start()
    
    def profile_function(self, sample_rate: Optional[float] = None):
        """Decorator for profiling function performance"""
        def decorator(func: Callable) -> Callable:
            @functools.wraps(func)
            def wrapper(*args, **kwargs):
                if not self.enabled:
                    return func(*args, **kwargs)
                
                # Sample based on rate
                rate = sample_rate or self.sample_rate
                if np.random.random() > rate:
                    return func(*args, **kwargs)
                
                # Start profiling
                start_time = time.perf_counter()
                start_memory = self.get_memory_usage()
                cpu_before = self.process.cpu_percent(interval=None)
                
                # Profile CPU if needed
                profiler = cProfile.Profile()
                profiler.enable()
                
                try:
                    result = func(*args, **kwargs)
                    
                    # Stop profiling
                    profiler.disable()
                    end_time = time.perf_counter()
                    end_memory = self.get_memory_usage()
                    cpu_after = self.process.cpu_percent(interval=None)
                    
                    # Calculate metrics
                    execution_time = end_time - start_time
                    memory_delta = end_memory - start_memory
                    cpu_usage = cpu_after - cpu_before
                    
                    # Store metrics
                    metrics = PerformanceMetrics(
                        function_name=func.__name__,
                        execution_time=execution_time,
                        cpu_percent=cpu_usage,
                        memory_usage_mb=end_memory,
                        memory_delta_mb=memory_delta,
                        timestamp=datetime.utcnow().isoformat(),
                        additional_metrics={
                            'args_size': self._get_object_size(args),
                            'kwargs_size': self._get_object_size(kwargs),
                            'result_size': self._get_object_size(result),
                        }
                    )
                    
                    self.metrics_history.append(metrics)
                    
                    # Store CPU profile
                    self._store_cpu_profile(func.__name__, profiler)
                    
                    # Log slow operations
                    if execution_time > 1.0:  # More than 1 second
                        logger.warning(f"Slow operation detected: {func.__name__} took {execution_time:.2f}s")
                    
                    return result
                    
                except Exception as e:
                    profiler.disable()
                    logger.error(f"Error in {func.__name__}: {e}")
                    raise
                    
            return wrapper
        return decorator
    
    @contextmanager
    def profile_block(self, block_name: str):
        """Context manager for profiling code blocks"""
        if not self.enabled:
            yield
            return
        
        start_time = time.perf_counter()
        start_memory = self.get_memory_usage()
        snapshot_before = tracemalloc.take_snapshot()
        
        try:
            yield
        finally:
            end_time = time.perf_counter()
            end_memory = self.get_memory_usage()
            snapshot_after = tracemalloc.take_snapshot()
            
            # Calculate memory allocation
            top_stats = snapshot_after.compare_to(snapshot_before, 'lineno')
            
            metrics = PerformanceMetrics(
                function_name=block_name,
                execution_time=end_time - start_time,
                cpu_percent=self.process.cpu_percent(interval=None),
                memory_usage_mb=end_memory,
                memory_delta_mb=end_memory - start_memory,
                timestamp=datetime.utcnow().isoformat(),
                additional_metrics={
                    'top_memory_allocations': self._format_top_stats(top_stats[:10])
                }
            )
            
            self.metrics_history.append(metrics)
    
    def get_memory_usage(self) -> float:
        """Get current memory usage in MB"""
        return self.process.memory_info().rss / 1024 / 1024
    
    def get_system_metrics(self) -> Dict[str, Any]:
        """Get comprehensive system metrics"""
        return {
            'cpu': {
                'percent': psutil.cpu_percent(interval=1),
                'count': psutil.cpu_count(),
                'freq': psutil.cpu_freq()._asdict() if psutil.cpu_freq() else None,
                'load_avg': os.getloadavg(),
            },
            'memory': {
                'total_mb': psutil.virtual_memory().total / 1024 / 1024,
                'available_mb': psutil.virtual_memory().available / 1024 / 1024,
                'used_mb': psutil.virtual_memory().used / 1024 / 1024,
                'percent': psutil.virtual_memory().percent,
                'process_rss_mb': self.process.memory_info().rss / 1024 / 1024,
                'process_vms_mb': self.process.memory_info().vms / 1024 / 1024,
            },
            'disk': {
                'usage_percent': psutil.disk_usage('/').percent,
                'free_gb': psutil.disk_usage('/').free / 1024 / 1024 / 1024,
            },
            'network': psutil.net_io_counters()._asdict() if psutil.net_io_counters() else None,
            'process': {
                'pid': self.process.pid,
                'threads': self.process.num_threads(),
                'open_files': len(self.process.open_files()),
                'connections': len(self.process.connections()),
            }
        }
    
    def detect_memory_leak(self, threshold_mb: float = 100, check_interval: int = 60):
        """Background thread to detect memory leaks"""
        def monitor():
            last_memory = self.get_memory_usage()
            consecutive_increases = 0
            
            while True:
                time.sleep(check_interval)
                current_memory = self.get_memory_usage()
                
                if current_memory > last_memory + threshold_mb:
                    consecutive_increases += 1
                    
                    if consecutive_increases >= 3:
                        logger.error(f"Potential memory leak detected! Memory increased by {current_memory - last_memory:.2f} MB")
                        self.capture_memory_snapshot()
                        consecutive_increases = 0
                else:
                    consecutive_increases = 0
                
                last_memory = current_memory
        
        thread = threading.Thread(target=monitor, daemon=True)
        thread.start()
    
    def capture_memory_snapshot(self):
        """Capture detailed memory snapshot for analysis"""
        snapshot = tracemalloc.take_snapshot()
        top_stats = snapshot.statistics('lineno')
        
        snapshot_data = {
            'timestamp': datetime.utcnow().isoformat(),
            'total_memory_mb': self.get_memory_usage(),
            'top_allocations': self._format_top_stats(top_stats[:50]),
        }
        
        self.memory_snapshots.append(snapshot_data)
        
        # Save to file for analysis
        filename = f"memory_snapshot_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(f"performance/reports/{filename}", 'w') as f:
            json.dump(snapshot_data, f, indent=2)
    
    def _format_top_stats(self, stats) -> List[Dict[str, Any]]:
        """Format memory statistics for storage"""
        formatted = []
        for stat in stats:
            formatted.append({
                'file': stat.filename,
                'line': stat.lineno,
                'size_mb': stat.size / 1024 / 1024,
                'count': stat.count,
            })
        return formatted
    
    def _store_cpu_profile(self, name: str, profiler: cProfile.Profile):
        """Store CPU profiling statistics"""
        s = io.StringIO()
        ps = pstats.Stats(profiler, stream=s).sort_stats('cumulative')
        ps.print_stats(20)  # Top 20 functions
        
        self.cpu_profiles[name] = s.getvalue()
    
    def _get_object_size(self, obj: Any) -> int:
        """Estimate object size in bytes"""
        try:
            import sys
            return sys.getsizeof(obj)
        except:
            return 0
    
    def generate_report(self) -> Dict[str, Any]:
        """Generate comprehensive performance report"""
        if not self.metrics_history:
            return {'message': 'No metrics collected yet'}
        
        # Aggregate metrics
        total_time = sum(m.execution_time for m in self.metrics_history)
        avg_time = total_time / len(self.metrics_history)
        max_memory = max(m.memory_usage_mb for m in self.metrics_history)
        total_memory_delta = sum(m.memory_delta_mb for m in self.metrics_history)
        
        # Find slowest operations
        slowest_ops = sorted(self.metrics_history, key=lambda x: x.execution_time, reverse=True)[:10]
        
        # Find memory-intensive operations
        memory_ops = sorted(self.metrics_history, key=lambda x: x.memory_delta_mb, reverse=True)[:10]
        
        return {
            'summary': {
                'total_operations': len(self.metrics_history),
                'total_execution_time': total_time,
                'average_execution_time': avg_time,
                'max_memory_usage_mb': max_memory,
                'total_memory_allocated_mb': total_memory_delta,
                'timestamp': datetime.utcnow().isoformat(),
            },
            'slowest_operations': [asdict(op) for op in slowest_ops],
            'memory_intensive_operations': [asdict(op) for op in memory_ops],
            'system_metrics': self.get_system_metrics(),
            'cpu_profiles': self.cpu_profiles,
        }
    
    def save_report(self, filepath: Optional[str] = None):
        """Save performance report to file"""
        report = self.generate_report()
        
        if not filepath:
            filepath = f"performance/reports/profile_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        
        with open(filepath, 'w') as f:
            json.dump(report, f, indent=2)
        
        logger.info(f"Performance report saved to {filepath}")
        return filepath


# AI-specific profiling decorators
class AIModelProfiler:
    """Specialized profiler for AI/ML model operations"""
    
    def __init__(self, profiler: PerformanceProfiler):
        self.profiler = profiler
    
    def profile_inference(self, model_name: str):
        """Profile model inference operations"""
        def decorator(func: Callable) -> Callable:
            @functools.wraps(func)
            def wrapper(*args, **kwargs):
                with self.profiler.profile_block(f"{model_name}_inference"):
                    # Track GPU memory if available
                    gpu_metrics = self._get_gpu_metrics()
                    
                    start_time = time.perf_counter()
                    result = func(*args, **kwargs)
                    inference_time = time.perf_counter() - start_time
                    
                    # Calculate throughput
                    batch_size = self._get_batch_size(args, kwargs)
                    throughput = batch_size / inference_time if inference_time > 0 else 0
                    
                    # Log metrics
                    logger.info(f"{model_name} inference: {inference_time:.3f}s, throughput: {throughput:.1f} items/s")
                    
                    # Store additional metrics
                    metrics = PerformanceMetrics(
                        function_name=f"{model_name}_inference",
                        execution_time=inference_time,
                        cpu_percent=self.profiler.process.cpu_percent(),
                        memory_usage_mb=self.profiler.get_memory_usage(),
                        memory_delta_mb=0,
                        timestamp=datetime.utcnow().isoformat(),
                        additional_metrics={
                            'throughput': throughput,
                            'batch_size': batch_size,
                            'gpu_metrics': gpu_metrics,
                        }
                    )
                    
                    self.profiler.metrics_history.append(metrics)
                    return result
                    
            return wrapper
        return decorator
    
    def _get_gpu_metrics(self) -> Optional[Dict[str, Any]]:
        """Get GPU metrics if available"""
        try:
            import GPUtil
            gpus = GPUtil.getGPUs()
            if gpus:
                gpu = gpus[0]
                return {
                    'gpu_name': gpu.name,
                    'gpu_memory_used': gpu.memoryUsed,
                    'gpu_memory_total': gpu.memoryTotal,
                    'gpu_utilization': gpu.load * 100,
                    'gpu_temperature': gpu.temperature,
                }
        except:
            pass
        return None
    
    def _get_batch_size(self, args, kwargs) -> int:
        """Extract batch size from function arguments"""
        # Try to find batch size in common places
        if args and hasattr(args[0], 'shape'):
            return args[0].shape[0]
        if 'batch_size' in kwargs:
            return kwargs['batch_size']
        if 'data' in kwargs and hasattr(kwargs['data'], 'shape'):
            return kwargs['data'].shape[0]
        return 1


# Global profiler instance
performance_profiler = PerformanceProfiler()
ai_profiler = AIModelProfiler(performance_profiler)


# Export convenience functions
def profile_function(sample_rate: Optional[float] = None):
    """Convenience decorator for function profiling"""
    return performance_profiler.profile_function(sample_rate)


def profile_inference(model_name: str):
    """Convenience decorator for AI model inference profiling"""
    return ai_profiler.profile_inference(model_name)


def get_performance_report() -> Dict[str, Any]:
    """Get current performance report"""
    return performance_profiler.generate_report()


def save_performance_report(filepath: Optional[str] = None) -> str:
    """Save performance report to file"""
    return performance_profiler.save_report(filepath)


# Start memory leak detection if enabled
if os.environ.get('MEMORY_LEAK_DETECTION', 'false').lower() == 'true':
    performance_profiler.detect_memory_leak()