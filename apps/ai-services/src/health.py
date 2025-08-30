"""
Health check endpoints for OLGulve AI Services
Comprehensive monitoring of AI models, queue status, and system resources
"""

import asyncio
import time
import psutil
import torch
import json
from datetime import datetime
from typing import Dict, Any, List
from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse
import pika
import redis
from pathlib import Path

from .config import settings
from .model_manager import ModelManager
from .queue_manager import QueueManager

router = APIRouter()

# Health check configuration
HEALTH_CHECK_TIMEOUT = 5.0
CRITICAL_MEMORY_THRESHOLD = 90.0
CRITICAL_DISK_THRESHOLD = 95.0
CRITICAL_GPU_MEMORY_THRESHOLD = 95.0

class HealthChecker:
    """Centralized health checking for AI services"""
    
    def __init__(self):
        self.model_manager = None
        self.queue_manager = None
        self.redis_client = None
        self.start_time = time.time()
        
    async def initialize(self):
        """Initialize health check dependencies"""
        try:
            # Initialize model manager
            self.model_manager = ModelManager()
            
            # Initialize queue manager
            self.queue_manager = QueueManager()
            
            # Initialize Redis client
            if hasattr(settings, 'REDIS_HOST'):
                self.redis_client = redis.Redis(
                    host=settings.REDIS_HOST,
                    port=settings.REDIS_PORT,
                    password=getattr(settings, 'REDIS_PASSWORD', None),
                    decode_responses=True,
                    socket_connect_timeout=HEALTH_CHECK_TIMEOUT,
                    socket_timeout=HEALTH_CHECK_TIMEOUT
                )
                
        except Exception as e:
            print(f"Health checker initialization warning: {e}")
    
    def get_system_metrics(self) -> Dict[str, Any]:
        """Get system resource metrics"""
        try:
            # CPU metrics
            cpu_percent = psutil.cpu_percent(interval=1)
            cpu_count = psutil.cpu_count()
            
            # Memory metrics
            memory = psutil.virtual_memory()
            memory_percent = memory.percent
            memory_used = memory.used
            memory_total = memory.total
            
            # Disk metrics
            disk = psutil.disk_usage('/')
            disk_percent = disk.percent
            disk_free = disk.free
            disk_total = disk.total
            
            # GPU metrics (if available)
            gpu_metrics = {}
            if torch.cuda.is_available():
                gpu_count = torch.cuda.device_count()
                gpu_metrics = {
                    'gpu_count': gpu_count,
                    'gpu_devices': []
                }
                
                for i in range(gpu_count):
                    gpu_memory = torch.cuda.get_device_properties(i)
                    memory_allocated = torch.cuda.memory_allocated(i)
                    memory_reserved = torch.cuda.memory_reserved(i)
                    memory_total = gpu_memory.total_memory
                    
                    gpu_metrics['gpu_devices'].append({
                        'device_id': i,
                        'name': gpu_memory.name,
                        'memory_allocated': memory_allocated,
                        'memory_reserved': memory_reserved,
                        'memory_total': memory_total,
                        'memory_usage_percent': (memory_allocated / memory_total) * 100
                    })
            
            return {
                'cpu': {
                    'usage_percent': cpu_percent,
                    'count': cpu_count
                },
                'memory': {
                    'usage_percent': memory_percent,
                    'used_bytes': memory_used,
                    'total_bytes': memory_total,
                    'available_bytes': memory.available
                },
                'disk': {
                    'usage_percent': disk_percent,
                    'free_bytes': disk_free,
                    'total_bytes': disk_total
                },
                'gpu': gpu_metrics
            }
            
        except Exception as e:
            return {'error': f'Failed to collect system metrics: {str(e)}'}
    
    async def check_models(self) -> Dict[str, Any]:
        """Check AI model health"""
        try:
            if not self.model_manager:
                return {
                    'status': 'unhealthy',
                    'message': 'Model manager not initialized',
                    'models': {}
                }
            
            models_status = {}
            overall_status = 'healthy'
            
            # Check each model type
            model_types = ['yolo', 'sam', 'sam2']
            
            for model_type in model_types:
                try:
                    start_time = time.time()
                    
                    # Try to load or verify model
                    model_info = await self.model_manager.get_model_info(model_type)
                    load_time = (time.time() - start_time) * 1000  # Convert to milliseconds
                    
                    if model_info and model_info.get('loaded', False):
                        models_status[model_type] = {
                            'status': 'healthy',
                            'loaded': True,
                            'load_time_ms': load_time,
                            'model_path': model_info.get('path', 'unknown'),
                            'model_size_mb': model_info.get('size_mb', 0),
                            'last_used': model_info.get('last_used', 'never')
                        }
                    else:
                        models_status[model_type] = {
                            'status': 'degraded',
                            'loaded': False,
                            'message': 'Model not loaded',
                            'load_time_ms': load_time
                        }
                        overall_status = 'degraded'
                        
                except Exception as model_error:
                    models_status[model_type] = {
                        'status': 'unhealthy',
                        'loaded': False,
                        'error': str(model_error)
                    }
                    overall_status = 'unhealthy'
            
            return {
                'status': overall_status,
                'models': models_status,
                'total_models': len(model_types),
                'healthy_models': len([m for m in models_status.values() if m['status'] == 'healthy'])
            }
            
        except Exception as e:
            return {
                'status': 'unhealthy',
                'message': f'Model health check failed: {str(e)}',
                'models': {}
            }
    
    async def check_queue(self) -> Dict[str, Any]:
        """Check message queue health"""
        try:
            if not self.queue_manager:
                return {
                    'status': 'unhealthy',
                    'message': 'Queue manager not initialized'
                }
            
            start_time = time.time()
            
            # Test queue connectivity
            connection = pika.BlockingConnection(
                pika.URLParameters(settings.RABBITMQ_URL)
            )
            channel = connection.channel()
            
            # Check queue status
            queue_info = {}
            test_queues = ['document.processing', 'model.inference', 'results.processing']
            
            for queue_name in test_queues:
                try:
                    method = channel.queue_declare(queue=queue_name, passive=True)
                    queue_info[queue_name] = {
                        'exists': True,
                        'message_count': method.method.message_count,
                        'consumer_count': method.method.consumer_count
                    }
                except Exception:
                    queue_info[queue_name] = {
                        'exists': False,
                        'message_count': 0,
                        'consumer_count': 0
                    }
            
            connection.close()
            response_time = (time.time() - start_time) * 1000
            
            # Determine status based on queue metrics
            total_messages = sum(q['message_count'] for q in queue_info.values())
            status = 'healthy'
            
            if total_messages > 10000:  # High backlog
                status = 'degraded'
            elif total_messages > 50000:  # Critical backlog
                status = 'unhealthy'
            
            return {
                'status': status,
                'response_time_ms': response_time,
                'queues': queue_info,
                'total_pending_messages': total_messages,
                'message': f'Queue system operational with {total_messages} pending messages'
            }
            
        except Exception as e:
            return {
                'status': 'unhealthy',
                'message': f'Queue health check failed: {str(e)}',
                'response_time_ms': 0
            }
    
    async def check_redis(self) -> Dict[str, Any]:
        """Check Redis cache health"""
        try:
            if not self.redis_client:
                return {
                    'status': 'degraded',
                    'message': 'Redis client not configured'
                }
            
            start_time = time.time()
            
            # Test Redis connectivity
            await asyncio.to_thread(self.redis_client.ping)
            
            # Get Redis info
            info = await asyncio.to_thread(self.redis_client.info)
            response_time = (time.time() - start_time) * 1000
            
            # Extract key metrics
            used_memory = info.get('used_memory', 0)
            max_memory = info.get('maxmemory', 0)
            connected_clients = info.get('connected_clients', 0)
            
            memory_usage_percent = (used_memory / max_memory * 100) if max_memory > 0 else 0
            
            # Determine status
            status = 'healthy'
            if memory_usage_percent > 90:
                status = 'degraded'
            elif connected_clients > 1000:
                status = 'degraded'
            
            return {
                'status': status,
                'response_time_ms': response_time,
                'memory_used_bytes': used_memory,
                'memory_max_bytes': max_memory,
                'memory_usage_percent': memory_usage_percent,
                'connected_clients': connected_clients,
                'redis_version': info.get('redis_version', 'unknown'),
                'message': 'Redis cache operational'
            }
            
        except Exception as e:
            return {
                'status': 'unhealthy',
                'message': f'Redis health check failed: {str(e)}',
                'response_time_ms': 0
            }
    
    async def check_disk_space(self) -> Dict[str, Any]:
        """Check disk space for model storage and processing"""
        try:
            # Check models directory
            models_path = Path(settings.MODELS_DIR)
            if models_path.exists():
                models_disk = psutil.disk_usage(str(models_path))
                models_free_percent = (models_disk.free / models_disk.total) * 100
            else:
                models_free_percent = 0
            
            # Check uploads/processing directory
            uploads_path = Path('uploads')
            if uploads_path.exists():
                uploads_disk = psutil.disk_usage(str(uploads_path))
                uploads_free_percent = (uploads_disk.free / uploads_disk.total) * 100
            else:
                uploads_free_percent = 100
            
            # Determine status
            min_free_percent = min(models_free_percent, uploads_free_percent)
            status = 'healthy'
            
            if min_free_percent < 10:  # Less than 10% free
                status = 'unhealthy'
            elif min_free_percent < 20:  # Less than 20% free
                status = 'degraded'
            
            return {
                'status': status,
                'models_directory': {
                    'path': str(models_path),
                    'free_percent': models_free_percent,
                    'exists': models_path.exists()
                },
                'uploads_directory': {
                    'path': str(uploads_path),
                    'free_percent': uploads_free_percent,
                    'exists': uploads_path.exists()
                },
                'minimum_free_percent': min_free_percent,
                'message': f'Minimum {min_free_percent:.1f}% disk space available'
            }
            
        except Exception as e:
            return {
                'status': 'unhealthy',
                'message': f'Disk space check failed: {str(e)}'
            }

# Global health checker instance
health_checker = HealthChecker()

@router.on_event("startup")
async def startup_health_checker():
    """Initialize health checker on startup"""
    await health_checker.initialize()

# Main health check endpoint
@router.get("/health")
async def get_health():
    """Comprehensive health check for AI services"""
    try:
        start_time = time.time()
        
        # Run all health checks concurrently
        results = await asyncio.gather(
            health_checker.check_models(),
            health_checker.check_queue(),
            health_checker.check_redis(),
            health_checker.check_disk_space(),
            return_exceptions=True
        )
        
        model_check, queue_check, redis_check, disk_check = results
        
        # Get system metrics
        system_metrics = health_checker.get_system_metrics()
        
        # Determine overall status
        checks = {
            'models': model_check if not isinstance(model_check, Exception) else {'status': 'unhealthy', 'error': str(model_check)},
            'queue': queue_check if not isinstance(queue_check, Exception) else {'status': 'unhealthy', 'error': str(queue_check)},
            'redis': redis_check if not isinstance(redis_check, Exception) else {'status': 'unhealthy', 'error': str(redis_check)},
            'disk_space': disk_check if not isinstance(disk_check, Exception) else {'status': 'unhealthy', 'error': str(disk_check)}
        }
        
        # Determine overall status
        statuses = [check.get('status', 'unhealthy') for check in checks.values()]
        
        if 'unhealthy' in statuses:
            overall_status = 'unhealthy'
            http_status = 503
        elif 'degraded' in statuses:
            overall_status = 'degraded'
            http_status = 200
        else:
            overall_status = 'healthy'
            http_status = 200
        
        total_response_time = (time.time() - start_time) * 1000
        
        health_response = {
            'status': overall_status,
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'service': 'OLGulve AI Services',
            'version': getattr(settings, 'VERSION', '1.0.0'),
            'environment': getattr(settings, 'ENVIRONMENT', 'development'),
            'uptime_seconds': time.time() - health_checker.start_time,
            'response_time_ms': total_response_time,
            'checks': checks,
            'system_metrics': system_metrics
        }
        
        return health_response
        
    except Exception as e:
        return {
            'status': 'unhealthy',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'service': 'OLGulve AI Services',
            'error': f'Health check failed: {str(e)}',
            'uptime_seconds': time.time() - health_checker.start_time
        }

@router.get("/health/live")
async def liveness_probe():
    """Kubernetes liveness probe endpoint"""
    return {
        'status': 'alive',
        'timestamp': datetime.utcnow().isoformat() + 'Z',
        'service': 'OLGulve AI Services'
    }

@router.get("/health/ready")
async def readiness_probe():
    """Kubernetes readiness probe endpoint"""
    try:
        # Quick check of critical dependencies
        model_status = await health_checker.check_models()
        queue_status = await health_checker.check_queue()
        
        is_ready = (
            model_status.get('status') in ['healthy', 'degraded'] and
            queue_status.get('status') in ['healthy', 'degraded']
        )
        
        if is_ready:
            return {
                'status': 'ready',
                'timestamp': datetime.utcnow().isoformat() + 'Z',
                'service': 'OLGulve AI Services'
            }
        else:
            return {
                'status': 'not_ready',
                'timestamp': datetime.utcnow().isoformat() + 'Z',
                'service': 'OLGulve AI Services',
                'details': {
                    'models': model_status.get('status'),
                    'queue': queue_status.get('status')
                }
            }, 503
            
    except Exception as e:
        return {
            'status': 'not_ready',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'service': 'OLGulve AI Services',
            'error': str(e)
        }, 503

@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics():
    """Prometheus metrics endpoint"""
    try:
        system_metrics = health_checker.get_system_metrics()
        model_check = await health_checker.check_models()
        queue_check = await health_checker.check_queue()
        
        # Generate Prometheus metrics
        metrics = []
        
        # System metrics
        if 'cpu' in system_metrics:
            metrics.append(f"ai_service_cpu_usage_percent {system_metrics['cpu']['usage_percent']}")
            metrics.append(f"ai_service_cpu_count {system_metrics['cpu']['count']}")
        
        if 'memory' in system_metrics:
            metrics.append(f"ai_service_memory_usage_percent {system_metrics['memory']['usage_percent']}")
            metrics.append(f"ai_service_memory_used_bytes {system_metrics['memory']['used_bytes']}")
            metrics.append(f"ai_service_memory_total_bytes {system_metrics['memory']['total_bytes']}")
        
        if 'gpu' in system_metrics and system_metrics['gpu'].get('gpu_count', 0) > 0:
            metrics.append(f"ai_service_gpu_count {system_metrics['gpu']['gpu_count']}")
            for gpu in system_metrics['gpu']['gpu_devices']:
                gpu_id = gpu['device_id']
                metrics.append(f'ai_service_gpu_memory_usage_percent{{device_id="{gpu_id}"}} {gpu["memory_usage_percent"]}')
                metrics.append(f'ai_service_gpu_memory_allocated_bytes{{device_id="{gpu_id}"}} {gpu["memory_allocated"]}')
        
        # Model metrics
        if model_check.get('models'):
            for model_name, model_info in model_check['models'].items():
                status_value = 1 if model_info.get('status') == 'healthy' else 0
                metrics.append(f'ai_service_model_healthy{{model="{model_name}"}} {status_value}')
                
                if 'load_time_ms' in model_info:
                    metrics.append(f'ai_service_model_load_time_ms{{model="{model_name}"}} {model_info["load_time_ms"]}')
        
        # Queue metrics
        if queue_check.get('queues'):
            for queue_name, queue_info in queue_check['queues'].items():
                metrics.append(f'ai_service_queue_messages{{queue="{queue_name}"}} {queue_info["message_count"]}')
                metrics.append(f'ai_service_queue_consumers{{queue="{queue_name}"}} {queue_info["consumer_count"]}')
        
        # Uptime metric
        uptime = time.time() - health_checker.start_time
        metrics.append(f"ai_service_uptime_seconds {uptime}")
        
        # Join all metrics
        return '\n'.join(metrics) + '\n'
        
    except Exception as e:
        return f"# Error generating metrics: {str(e)}\n"