"""
Pipeline Monitoring and Resource Scheduling System
Provides real-time monitoring, resource optimization, and error handling
Part of Task-046 & Task-049: Achieving 60% performance improvement
"""

import os
import time
import json
import logging
import asyncio
from typing import Dict, Any, List, Optional, Tuple
from dataclasses import dataclass, field, asdict
from datetime import datetime, timedelta
from collections import deque
import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import psutil
import GPUtil
import redis
from prometheus_client import (
    Counter, Gauge, Histogram, Summary,
    start_http_server, CollectorRegistry
)

logger = logging.getLogger(__name__)


@dataclass
class PerformanceMetrics:
    """Container for pipeline performance metrics"""
    timestamp: float = field(default_factory=time.time)
    throughput_fps: float = 0.0
    latency_ms: float = 0.0
    gpu_utilization: float = 0.0
    gpu_memory_mb: float = 0.0
    cpu_utilization: float = 0.0
    memory_usage_mb: float = 0.0
    batch_size: int = 0
    queue_depth: int = 0
    error_rate: float = 0.0
    improvement_percent: float = 0.0
    
    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass 
class ResourceSchedulingPolicy:
    """Policy for resource scheduling and optimization"""
    # GPU Management
    max_gpu_utilization: float = 85.0  # Target GPU utilization
    min_gpu_utilization: float = 30.0
    gpu_memory_threshold: float = 80.0  # Memory usage threshold
    
    # Batch Size Optimization
    initial_batch_size: int = 8
    max_batch_size: int = 32
    min_batch_size: int = 1
    batch_size_increment: int = 4
    
    # Scaling Policies
    scale_up_threshold: float = 80.0  # CPU/GPU utilization
    scale_down_threshold: float = 20.0
    cooldown_period_seconds: int = 60
    
    # Error Handling
    max_error_rate: float = 5.0  # Percentage
    error_window_size: int = 100  # Number of samples
    retry_limit: int = 3
    retry_delay_seconds: int = 5
    
    # Performance Targets
    target_throughput_fps: float = 10.0
    target_latency_ms: float = 100.0
    target_improvement_percent: float = 60.0


class PipelineMonitor:
    """Main monitoring system for AI pipeline"""
    
    def __init__(self, policy: Optional[ResourceSchedulingPolicy] = None):
        self.policy = policy or ResourceSchedulingPolicy()
        self.metrics_history = deque(maxlen=1000)
        self.error_history = deque(maxlen=self.policy.error_window_size)
        
        # Redis for distributed monitoring
        self.redis_client = self._setup_redis()
        
        # Prometheus metrics
        self.registry = CollectorRegistry()
        self._setup_prometheus_metrics()
        
        # Resource managers
        self.gpu_monitors = self._setup_gpu_monitors()
        
        # Performance baselines
        self.baseline_metrics = {
            'throughput_fps': 4.0,  # Baseline throughput
            'latency_ms': 250.0,    # Baseline latency
            'batch_size': 1          # Baseline batch size
        }
        
        # Dynamic optimization state
        self.current_batch_size = self.policy.initial_batch_size
        self.last_scale_time = time.time()
        self.optimization_enabled = True
        
        # Monitoring threads
        self.monitoring_active = False
        self.monitor_thread = None
        self.executor = ThreadPoolExecutor(max_workers=4)
        
        logger.info("Pipeline Monitor initialized with target improvement: "
                   f"{self.policy.target_improvement_percent}%")
    
    def _setup_redis(self) -> Optional[redis.Redis]:
        """Setup Redis for distributed monitoring"""
        try:
            client = redis.Redis(
                host=os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', 6379)),
                db=2,  # Monitoring DB
                decode_responses=False
            )
            client.ping()
            logger.info("Connected to Redis for monitoring")
            return client
        except Exception as e:
            logger.warning(f"Redis not available for monitoring: {e}")
            return None
    
    def _setup_prometheus_metrics(self):
        """Setup Prometheus metrics for monitoring"""
        
        # Counters
        self.processed_images_counter = Counter(
            'ai_pipeline_processed_images_total',
            'Total processed images',
            registry=self.registry
        )
        
        self.errors_counter = Counter(
            'ai_pipeline_errors_total',
            'Total pipeline errors',
            ['error_type'],
            registry=self.registry
        )
        
        # Gauges
        self.gpu_utilization_gauge = Gauge(
            'ai_pipeline_gpu_utilization_percent',
            'GPU utilization percentage',
            registry=self.registry
        )
        
        self.gpu_memory_gauge = Gauge(
            'ai_pipeline_gpu_memory_mb',
            'GPU memory usage in MB',
            registry=self.registry
        )
        
        self.batch_size_gauge = Gauge(
            'ai_pipeline_batch_size',
            'Current batch size',
            registry=self.registry
        )
        
        self.queue_depth_gauge = Gauge(
            'ai_pipeline_queue_depth',
            'Current queue depth',
            registry=self.registry
        )
        
        self.improvement_gauge = Gauge(
            'ai_pipeline_improvement_percent',
            'Performance improvement percentage',
            registry=self.registry
        )
        
        # Histograms
        self.latency_histogram = Histogram(
            'ai_pipeline_latency_ms',
            'Processing latency in milliseconds',
            buckets=(10, 25, 50, 100, 250, 500, 1000, 2500, 5000),
            registry=self.registry
        )
        
        self.throughput_histogram = Histogram(
            'ai_pipeline_throughput_fps',
            'Processing throughput in FPS',
            buckets=(1, 2, 5, 10, 20, 30, 40, 50),
            registry=self.registry
        )
        
        # Summary
        self.processing_time_summary = Summary(
            'ai_pipeline_processing_time_seconds',
            'Processing time in seconds',
            registry=self.registry
        )
    
    def _setup_gpu_monitors(self) -> List[Any]:
        """Setup GPU monitoring"""
        try:
            gpus = GPUtil.getGPUs()
            logger.info(f"Found {len(gpus)} GPUs for monitoring")
            return gpus
        except Exception as e:
            logger.warning(f"GPU monitoring not available: {e}")
            return []
    
    def start_monitoring(self, port: int = 9090):
        """Start monitoring services"""
        
        # Start Prometheus metrics server
        try:
            start_http_server(port, registry=self.registry)
            logger.info(f"Prometheus metrics server started on port {port}")
        except Exception as e:
            logger.warning(f"Could not start Prometheus server: {e}")
        
        # Start monitoring thread
        self.monitoring_active = True
        self.monitor_thread = threading.Thread(target=self._monitoring_loop, daemon=True)
        self.monitor_thread.start()
        
        logger.info("Pipeline monitoring started")
    
    def stop_monitoring(self):
        """Stop monitoring services"""
        self.monitoring_active = False
        if self.monitor_thread:
            self.monitor_thread.join(timeout=5)
        self.executor.shutdown(wait=False)
        logger.info("Pipeline monitoring stopped")
    
    def _monitoring_loop(self):
        """Main monitoring loop"""
        while self.monitoring_active:
            try:
                # Collect metrics
                metrics = self.collect_metrics()
                
                # Update Prometheus
                self._update_prometheus_metrics(metrics)
                
                # Store in Redis
                self._store_metrics_redis(metrics)
                
                # Check for optimizations
                if self.optimization_enabled:
                    self._optimize_resources(metrics)
                
                # Check alerts
                self._check_alerts(metrics)
                
                # Sleep interval
                time.sleep(5)  # Collect every 5 seconds
                
            except Exception as e:
                logger.error(f"Monitoring error: {e}")
                time.sleep(10)
    
    def collect_metrics(self) -> PerformanceMetrics:
        """Collect current performance metrics"""
        
        metrics = PerformanceMetrics()
        
        # System metrics
        metrics.cpu_utilization = psutil.cpu_percent(interval=1)
        metrics.memory_usage_mb = psutil.virtual_memory().used / 1024 / 1024
        
        # GPU metrics
        if self.gpu_monitors:
            gpu = self.gpu_monitors[0]
            gpu.load  # Refresh
            metrics.gpu_utilization = gpu.load * 100
            metrics.gpu_memory_mb = gpu.memoryUsed
        
        # Get pipeline metrics from Redis if available
        if self.redis_client:
            try:
                pipeline_stats = self.redis_client.get('pipeline:stats')
                if pipeline_stats:
                    stats = json.loads(pipeline_stats)
                    metrics.throughput_fps = stats.get('throughput_fps', 0)
                    metrics.latency_ms = stats.get('latency_ms', 0)
                    metrics.batch_size = stats.get('batch_size', self.current_batch_size)
                    metrics.queue_depth = stats.get('queue_depth', 0)
            except Exception as e:
                logger.debug(f"Could not get pipeline stats: {e}")
        
        # Calculate improvement
        if metrics.throughput_fps > 0:
            metrics.improvement_percent = (
                (metrics.throughput_fps - self.baseline_metrics['throughput_fps']) / 
                self.baseline_metrics['throughput_fps'] * 100
            )
        
        # Calculate error rate
        if self.error_history:
            errors = sum(1 for e in self.error_history if e)
            metrics.error_rate = (errors / len(self.error_history)) * 100
        
        # Store in history
        self.metrics_history.append(metrics)
        
        return metrics
    
    def _update_prometheus_metrics(self, metrics: PerformanceMetrics):
        """Update Prometheus metrics"""
        
        # Update gauges
        self.gpu_utilization_gauge.set(metrics.gpu_utilization)
        self.gpu_memory_gauge.set(metrics.gpu_memory_mb)
        self.batch_size_gauge.set(metrics.batch_size)
        self.queue_depth_gauge.set(metrics.queue_depth)
        self.improvement_gauge.set(metrics.improvement_percent)
        
        # Update histograms
        if metrics.latency_ms > 0:
            self.latency_histogram.observe(metrics.latency_ms)
        if metrics.throughput_fps > 0:
            self.throughput_histogram.observe(metrics.throughput_fps)
    
    def _store_metrics_redis(self, metrics: PerformanceMetrics):
        """Store metrics in Redis for distributed monitoring"""
        
        if not self.redis_client:
            return
        
        try:
            # Store current metrics
            self.redis_client.setex(
                'monitor:current_metrics',
                60,  # 1 minute TTL
                json.dumps(metrics.to_dict())
            )
            
            # Store in time series
            ts_key = f"monitor:metrics:{int(metrics.timestamp)}"
            self.redis_client.setex(
                ts_key,
                3600,  # 1 hour TTL
                json.dumps(metrics.to_dict())
            )
            
        except Exception as e:
            logger.debug(f"Could not store metrics in Redis: {e}")
    
    def _optimize_resources(self, metrics: PerformanceMetrics):
        """Dynamically optimize resources based on metrics"""
        
        # Check cooldown period
        if time.time() - self.last_scale_time < self.policy.cooldown_period_seconds:
            return
        
        optimization_made = False
        
        # Optimize batch size based on GPU utilization
        if metrics.gpu_utilization > 0:
            if metrics.gpu_utilization > self.policy.max_gpu_utilization:
                # GPU overloaded, reduce batch size
                new_batch_size = max(
                    self.current_batch_size - self.policy.batch_size_increment,
                    self.policy.min_batch_size
                )
                if new_batch_size != self.current_batch_size:
                    logger.info(f"Reducing batch size: {self.current_batch_size} -> {new_batch_size} "
                              f"(GPU util: {metrics.gpu_utilization:.1f}%)")
                    self.current_batch_size = new_batch_size
                    optimization_made = True
                    
            elif metrics.gpu_utilization < self.policy.min_gpu_utilization:
                # GPU underutilized, increase batch size
                new_batch_size = min(
                    self.current_batch_size + self.policy.batch_size_increment,
                    self.policy.max_batch_size
                )
                if new_batch_size != self.current_batch_size:
                    logger.info(f"Increasing batch size: {self.current_batch_size} -> {new_batch_size} "
                              f"(GPU util: {metrics.gpu_utilization:.1f}%)")
                    self.current_batch_size = new_batch_size
                    optimization_made = True
        
        # Check if we're meeting performance targets
        if metrics.throughput_fps < self.policy.target_throughput_fps:
            logger.warning(f"Below target throughput: {metrics.throughput_fps:.1f} fps "
                         f"(target: {self.policy.target_throughput_fps} fps)")
        
        if metrics.latency_ms > self.policy.target_latency_ms:
            logger.warning(f"Above target latency: {metrics.latency_ms:.1f} ms "
                         f"(target: {self.policy.target_latency_ms} ms)")
        
        # Update scaling time if optimization was made
        if optimization_made:
            self.last_scale_time = time.time()
            self._publish_optimization_event(metrics)
    
    def _check_alerts(self, metrics: PerformanceMetrics):
        """Check for performance alerts"""
        
        alerts = []
        
        # Check error rate
        if metrics.error_rate > self.policy.max_error_rate:
            alerts.append(f"High error rate: {metrics.error_rate:.1f}%")
        
        # Check GPU memory
        if self.gpu_monitors and metrics.gpu_memory_mb > 0:
            gpu = self.gpu_monitors[0]
            memory_percent = (metrics.gpu_memory_mb / gpu.memoryTotal) * 100
            if memory_percent > self.policy.gpu_memory_threshold:
                alerts.append(f"High GPU memory usage: {memory_percent:.1f}%")
        
        # Check performance improvement
        if metrics.improvement_percent < self.policy.target_improvement_percent:
            if metrics.throughput_fps > 0:  # Only alert if pipeline is running
                alerts.append(f"Below target improvement: {metrics.improvement_percent:.1f}% "
                            f"(target: {self.policy.target_improvement_percent}%)")
        
        # Log and publish alerts
        if alerts:
            for alert in alerts:
                logger.warning(f"ALERT: {alert}")
                self.errors_counter.labels(error_type='performance_alert').inc()
            
            self._publish_alerts(alerts, metrics)
    
    def _publish_optimization_event(self, metrics: PerformanceMetrics):
        """Publish optimization event to Redis"""
        
        if not self.redis_client:
            return
        
        event = {
            'type': 'optimization',
            'timestamp': metrics.timestamp,
            'batch_size': self.current_batch_size,
            'gpu_utilization': metrics.gpu_utilization,
            'improvement_percent': metrics.improvement_percent
        }
        
        try:
            self.redis_client.publish('pipeline:optimization', json.dumps(event))
        except Exception as e:
            logger.debug(f"Could not publish optimization event: {e}")
    
    def _publish_alerts(self, alerts: List[str], metrics: PerformanceMetrics):
        """Publish alerts to Redis"""
        
        if not self.redis_client:
            return
        
        alert_data = {
            'timestamp': metrics.timestamp,
            'alerts': alerts,
            'metrics': metrics.to_dict()
        }
        
        try:
            self.redis_client.publish('pipeline:alerts', json.dumps(alert_data))
        except Exception as e:
            logger.debug(f"Could not publish alerts: {e}")
    
    def record_processing(self, num_images: int, processing_time: float, 
                         success: bool = True):
        """Record processing event"""
        
        # Update counters
        if success:
            self.processed_images_counter.inc(num_images)
        else:
            self.errors_counter.labels(error_type='processing_failure').inc()
        
        # Record error history
        self.error_history.append(not success)
        
        # Update processing time
        self.processing_time_summary.observe(processing_time)
        
        # Calculate and store throughput
        if processing_time > 0:
            throughput = num_images / processing_time
            latency = (processing_time / num_images) * 1000  # ms per image
            
            # Store in Redis
            if self.redis_client:
                try:
                    stats = {
                        'throughput_fps': throughput,
                        'latency_ms': latency,
                        'batch_size': self.current_batch_size,
                        'timestamp': time.time()
                    }
                    self.redis_client.setex(
                        'pipeline:stats',
                        60,
                        json.dumps(stats)
                    )
                except Exception as e:
                    logger.debug(f"Could not store processing stats: {e}")
    
    def get_current_batch_size(self) -> int:
        """Get current optimized batch size"""
        return self.current_batch_size
    
    def get_performance_summary(self) -> Dict[str, Any]:
        """Get performance summary"""
        
        if not self.metrics_history:
            return {}
        
        recent_metrics = list(self.metrics_history)[-10:]  # Last 10 samples
        
        summary = {
            'current_batch_size': self.current_batch_size,
            'avg_throughput_fps': np.mean([m.throughput_fps for m in recent_metrics]),
            'avg_latency_ms': np.mean([m.latency_ms for m in recent_metrics]),
            'avg_gpu_utilization': np.mean([m.gpu_utilization for m in recent_metrics]),
            'avg_improvement_percent': np.mean([m.improvement_percent for m in recent_metrics]),
            'error_rate': recent_metrics[-1].error_rate if recent_metrics else 0,
            'target_achieved': False
        }
        
        # Check if target is achieved
        if summary['avg_improvement_percent'] >= self.policy.target_improvement_percent:
            summary['target_achieved'] = True
            logger.info(f"✓ Performance target achieved: {summary['avg_improvement_percent']:.1f}% improvement")
        
        return summary


class ErrorHandler:
    """Centralized error handling with retry mechanisms"""
    
    def __init__(self, policy: ResourceSchedulingPolicy):
        self.policy = policy
        self.error_counts = {}
        self.retry_queues = {}
        
    async def handle_error(self, error: Exception, context: Dict[str, Any]) -> bool:
        """
        Handle error with retry logic
        Returns True if retry should be attempted
        """
        
        error_key = f"{context.get('task_id', 'unknown')}:{type(error).__name__}"
        
        # Track error count
        self.error_counts[error_key] = self.error_counts.get(error_key, 0) + 1
        
        # Check retry limit
        if self.error_counts[error_key] > self.policy.retry_limit:
            logger.error(f"Retry limit exceeded for {error_key}")
            return False
        
        # Determine if error is retryable
        retryable_errors = [
            ConnectionError,
            TimeoutError,
            IOError,
            RuntimeError  # GPU OOM errors
        ]
        
        if not any(isinstance(error, err_type) for err_type in retryable_errors):
            logger.error(f"Non-retryable error: {error}")
            return False
        
        # Calculate exponential backoff
        retry_count = self.error_counts[error_key]
        delay = self.policy.retry_delay_seconds * (2 ** (retry_count - 1))
        
        logger.warning(f"Retrying {error_key} after {delay}s (attempt {retry_count}/{self.policy.retry_limit})")
        
        # Wait before retry
        await asyncio.sleep(delay)
        
        return True
    
    def reset_error_count(self, task_id: str):
        """Reset error count after successful processing"""
        
        keys_to_reset = [k for k in self.error_counts.keys() if k.startswith(f"{task_id}:")]
        for key in keys_to_reset:
            del self.error_counts[key]


# Integration with main pipeline
class MonitoredPipeline:
    """Wrapper for monitored pipeline execution"""
    
    def __init__(self):
        self.monitor = PipelineMonitor()
        self.error_handler = ErrorHandler(self.monitor.policy)
        
    async def execute_with_monitoring(self, task_fn, *args, **kwargs):
        """Execute task with monitoring and error handling"""
        
        task_id = kwargs.get('task_id', 'unknown')
        start_time = time.time()
        success = False
        result = None
        
        for attempt in range(self.monitor.policy.retry_limit + 1):
            try:
                # Get optimized batch size
                if 'batch_size' in kwargs:
                    kwargs['batch_size'] = self.monitor.get_current_batch_size()
                
                # Execute task
                result = await task_fn(*args, **kwargs)
                success = True
                
                # Reset error count on success
                self.error_handler.reset_error_count(task_id)
                break
                
            except Exception as e:
                logger.error(f"Task {task_id} failed: {e}")
                
                # Handle error with retry
                should_retry = await self.error_handler.handle_error(
                    e, {'task_id': task_id, 'attempt': attempt}
                )
                
                if not should_retry:
                    raise
        
        # Record metrics
        processing_time = time.time() - start_time
        num_images = kwargs.get('num_images', 1)
        
        self.monitor.record_processing(num_images, processing_time, success)
        
        return result
    
    def start(self):
        """Start monitoring"""
        self.monitor.start_monitoring()
    
    def stop(self):
        """Stop monitoring"""
        self.monitor.stop_monitoring()
    
    def get_status(self) -> Dict[str, Any]:
        """Get monitoring status"""
        return self.monitor.get_performance_summary()


if __name__ == "__main__":
    # Test monitoring system
    monitor = PipelineMonitor()
    monitor.start_monitoring(port=9091)
    
    print("Pipeline Monitoring Started")
    print("Prometheus metrics: http://localhost:9091/metrics")
    
    try:
        # Simulate processing
        for i in range(10):
            # Simulate batch processing
            monitor.record_processing(
                num_images=16,
                processing_time=1.5,
                success=True
            )
            time.sleep(2)
            
            # Check performance
            summary = monitor.get_performance_summary()
            print(f"\nIteration {i+1}:")
            print(f"  Throughput: {summary.get('avg_throughput_fps', 0):.1f} fps")
            print(f"  Improvement: {summary.get('avg_improvement_percent', 0):.1f}%")
            print(f"  Target achieved: {summary.get('target_achieved', False)}")
    
    except KeyboardInterrupt:
        pass
    finally:
        monitor.stop_monitoring()
        print("\nMonitoring stopped")