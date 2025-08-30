#!/usr/bin/env python3
"""
Enterprise Auto-scaling Controller for OLGulve Infrastructure
Monitors CPU, memory, and request metrics to automatically scale services
"""

import os
import time
import logging
import json
import subprocess
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
from dataclasses import dataclass, asdict
from concurrent.futures import ThreadPoolExecutor

import docker
import requests
import redis
import psutil
from prometheus_client import CollectorRegistry, Gauge, push_to_gateway

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@dataclass
class ScalingMetrics:
    """Container metrics for scaling decisions"""
    cpu_percent: float
    memory_percent: float
    request_rate: float
    response_time: float
    error_rate: float
    instance_count: int
    timestamp: datetime

@dataclass  
class ScalingDecision:
    """Scaling decision with reasoning"""
    action: str  # 'scale_up', 'scale_down', 'no_action'
    service: str
    current_instances: int
    target_instances: int
    reason: str
    metrics: ScalingMetrics

class MetricsCollector:
    """Collects metrics from various sources"""
    
    def __init__(self, docker_client: docker.DockerClient, redis_client: redis.Redis):
        self.docker = docker_client
        self.redis = redis_client
        
    def get_container_metrics(self, container_name_pattern: str) -> List[Dict]:
        """Get CPU and memory metrics for containers matching pattern"""
        containers = []
        
        for container in self.docker.containers.list():
            if container_name_pattern in container.name:
                try:
                    stats = container.stats(stream=False)
                    
                    # Calculate CPU percentage
                    cpu_delta = stats['cpu_stats']['cpu_usage']['total_usage'] - \
                               stats['precpu_stats']['cpu_usage']['total_usage']
                    system_delta = stats['cpu_stats']['system_cpu_usage'] - \
                                  stats['precpu_stats']['system_cpu_usage']
                    
                    cpu_percent = 0.0
                    if system_delta > 0:
                        cpu_percent = (cpu_delta / system_delta) * \
                                     len(stats['cpu_stats']['cpu_usage']['percpu_usage']) * 100.0
                    
                    # Calculate memory percentage
                    memory_usage = stats['memory_stats']['usage']
                    memory_limit = stats['memory_stats']['limit']
                    memory_percent = (memory_usage / memory_limit) * 100.0
                    
                    containers.append({
                        'name': container.name,
                        'id': container.id[:12],
                        'cpu_percent': cpu_percent,
                        'memory_percent': memory_percent,
                        'status': container.status
                    })
                    
                except Exception as e:
                    logger.error(f"Error getting stats for {container.name}: {e}")
                    
        return containers
    
    def get_haproxy_metrics(self) -> Dict:
        """Get HAProxy metrics from stats endpoint"""
        try:
            response = requests.get(
                'http://haproxy:8404/stats;csv',
                auth=('admin', os.getenv('HAPROXY_STATS_PASSWORD', 'changeme')),
                timeout=5
            )
            
            if response.status_code == 200:
                lines = response.text.strip().split('\n')
                headers = lines[0].split(',')
                
                metrics = {'backends': {}}
                
                for line in lines[1:]:
                    if line.startswith('#'):
                        continue
                        
                    values = line.split(',')
                    if len(values) != len(headers):
                        continue
                        
                    row = dict(zip(headers, values))
                    
                    if row['svname'] != 'BACKEND':
                        continue
                        
                    backend_name = row['# pxname']
                    metrics['backends'][backend_name] = {
                        'current_sessions': int(row['scur'] or 0),
                        'max_sessions': int(row['smax'] or 0),
                        'total_sessions': int(row['stot'] or 0),
                        'bytes_in': int(row['bin'] or 0),
                        'bytes_out': int(row['bout'] or 0),
                        'denied_requests': int(row['dreq'] or 0),
                        'denied_responses': int(row['dresp'] or 0),
                        'errors_requests': int(row['ereq'] or 0),
                        'errors_connections': int(row['econ'] or 0),
                        'errors_responses': int(row['eresp'] or 0),
                        'retries': int(row['wretr'] or 0),
                        'redispatches': int(row['wredis'] or 0),
                        'status': row['status'],
                        'weight': int(row['weight'] or 0),
                        'active_servers': int(row['act'] or 0),
                        'backup_servers': int(row['bck'] or 0),
                        'response_time': int(row['rtime'] or 0)
                    }
                
                return metrics
                
        except Exception as e:
            logger.error(f"Error getting HAProxy metrics: {e}")
            
        return {'backends': {}}
    
    def get_prometheus_metrics(self) -> Dict:
        """Get metrics from Prometheus"""
        try:
            # Query for container CPU usage
            cpu_query = 'avg by (container_name) (rate(container_cpu_usage_seconds_total[5m]) * 100)'
            memory_query = 'avg by (container_name) (container_memory_usage_bytes / container_spec_memory_limit_bytes * 100)'
            
            metrics = {}
            
            for query_name, query in [('cpu', cpu_query), ('memory', memory_query)]:
                response = requests.get(
                    'http://prometheus:9090/api/v1/query',
                    params={'query': query},
                    timeout=10
                )
                
                if response.status_code == 200:
                    data = response.json()
                    if data['status'] == 'success':
                        for result in data['data']['result']:
                            container = result['metric']['container_name']
                            value = float(result['value'][1])
                            
                            if container not in metrics:
                                metrics[container] = {}
                            metrics[container][query_name] = value
            
            return metrics
            
        except Exception as e:
            logger.error(f"Error getting Prometheus metrics: {e}")
            
        return {}

class AutoScaler:
    """Main auto-scaling controller"""
    
    def __init__(self):
        self.docker = docker.from_env()
        self.redis = redis.Redis(
            host=os.getenv('REDIS_HOST', 'redis'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            password=os.getenv('REDIS_PASSWORD', 'changeme'),
            decode_responses=True
        )
        self.metrics_collector = MetricsCollector(self.docker, self.redis)
        
        # Configuration
        self.config = {
            'scale_up_threshold_cpu': float(os.getenv('SCALE_UP_THRESHOLD_CPU', 80)),
            'scale_up_threshold_memory': float(os.getenv('SCALE_UP_THRESHOLD_MEMORY', 85)),
            'scale_down_threshold_cpu': float(os.getenv('SCALE_DOWN_THRESHOLD_CPU', 30)),
            'scale_down_threshold_memory': float(os.getenv('SCALE_DOWN_THRESHOLD_MEMORY', 40)),
            'min_instances': int(os.getenv('MIN_INSTANCES', 1)),
            'max_instances': int(os.getenv('MAX_INSTANCES', 5)),
            'scale_check_interval': int(os.getenv('SCALE_CHECK_INTERVAL', 30)),
            'cooldown_period': int(os.getenv('COOLDOWN_PERIOD', 300))  # 5 minutes
        }
        
        self.services = ['api', 'web']
        self.last_scaling_action = {}
        
        # Prometheus metrics
        self.registry = CollectorRegistry()
        self.scaling_decisions = Gauge(
            'autoscaler_scaling_decisions_total',
            'Total scaling decisions made',
            ['service', 'action'],
            registry=self.registry
        )
        self.current_instances = Gauge(
            'autoscaler_current_instances',
            'Current number of instances per service',
            ['service'],
            registry=self.registry
        )
        
    def get_service_metrics(self, service: str) -> ScalingMetrics:
        """Get comprehensive metrics for a service"""
        containers = self.metrics_collector.get_container_metrics(f'{service}-')
        haproxy_metrics = self.metrics_collector.get_haproxy_metrics()
        
        if not containers:
            return ScalingMetrics(0, 0, 0, 0, 0, 0, datetime.now())
        
        # Calculate average metrics across instances
        avg_cpu = sum(c['cpu_percent'] for c in containers) / len(containers)
        avg_memory = sum(c['memory_percent'] for c in containers) / len(containers)
        
        # Get HAProxy metrics for the service
        backend_name = f'{service}_servers'
        backend_metrics = haproxy_metrics.get('backends', {}).get(backend_name, {})
        
        request_rate = 0
        response_time = backend_metrics.get('response_time', 0)
        error_rate = 0
        
        if backend_metrics:
            total_requests = backend_metrics.get('total_sessions', 0)
            errors = (backend_metrics.get('errors_requests', 0) + 
                     backend_metrics.get('errors_connections', 0) + 
                     backend_metrics.get('errors_responses', 0))
            
            if total_requests > 0:
                error_rate = (errors / total_requests) * 100
                
            # Estimate request rate from Redis cache
            try:
                cache_key = f'metrics:{service}:requests'
                cached_requests = self.redis.get(cache_key)
                if cached_requests:
                    request_rate = float(cached_requests)
            except:
                pass
        
        return ScalingMetrics(
            cpu_percent=avg_cpu,
            memory_percent=avg_memory,
            request_rate=request_rate,
            response_time=response_time,
            error_rate=error_rate,
            instance_count=len(containers),
            timestamp=datetime.now()
        )
    
    def make_scaling_decision(self, service: str, metrics: ScalingMetrics) -> ScalingDecision:
        """Make scaling decision based on metrics"""
        current_instances = metrics.instance_count
        
        # Check cooldown period
        last_action_time = self.last_scaling_action.get(service)
        if last_action_time and (datetime.now() - last_action_time).seconds < self.config['cooldown_period']:
            return ScalingDecision(
                action='no_action',
                service=service,
                current_instances=current_instances,
                target_instances=current_instances,
                reason='Cooldown period active',
                metrics=metrics
            )
        
        # Scale up conditions
        should_scale_up = (
            metrics.cpu_percent > self.config['scale_up_threshold_cpu'] or
            metrics.memory_percent > self.config['scale_up_threshold_memory'] or
            metrics.error_rate > 5.0  # High error rate
        )
        
        if should_scale_up and current_instances < self.config['max_instances']:
            reason_parts = []
            if metrics.cpu_percent > self.config['scale_up_threshold_cpu']:
                reason_parts.append(f"CPU: {metrics.cpu_percent:.1f}%")
            if metrics.memory_percent > self.config['scale_up_threshold_memory']:
                reason_parts.append(f"Memory: {metrics.memory_percent:.1f}%")
            if metrics.error_rate > 5.0:
                reason_parts.append(f"Errors: {metrics.error_rate:.1f}%")
            
            return ScalingDecision(
                action='scale_up',
                service=service,
                current_instances=current_instances,
                target_instances=min(current_instances + 1, self.config['max_instances']),
                reason=f"High usage - {', '.join(reason_parts)}",
                metrics=metrics
            )
        
        # Scale down conditions
        should_scale_down = (
            metrics.cpu_percent < self.config['scale_down_threshold_cpu'] and
            metrics.memory_percent < self.config['scale_down_threshold_memory'] and
            metrics.error_rate < 1.0 and  # Low error rate
            current_instances > self.config['min_instances']
        )
        
        if should_scale_down:
            return ScalingDecision(
                action='scale_down',
                service=service,
                current_instances=current_instances,
                target_instances=max(current_instances - 1, self.config['min_instances']),
                reason=f"Low usage - CPU: {metrics.cpu_percent:.1f}%, Memory: {metrics.memory_percent:.1f}%",
                metrics=metrics
            )
        
        return ScalingDecision(
            action='no_action',
            service=service,
            current_instances=current_instances,
            target_instances=current_instances,
            reason='Metrics within thresholds',
            metrics=metrics
        )
    
    def execute_scaling_action(self, decision: ScalingDecision) -> bool:
        """Execute the scaling action"""
        if decision.action == 'no_action':
            return True
        
        try:
            service = decision.service
            target_instances = decision.target_instances
            
            logger.info(f"Executing {decision.action} for {service}: "
                       f"{decision.current_instances} -> {target_instances} instances")
            
            if decision.action == 'scale_up':
                # Start additional instances using Docker Compose profiles
                cmd = [
                    'docker-compose', '-f', '/app/docker-compose.yml',
                    '--profile', 'scale-up',
                    'up', '-d', '--scale', f'{service}={target_instances}'
                ]
            else:  # scale_down
                # Stop instances
                cmd = [
                    'docker-compose', '-f', '/app/docker-compose.yml',
                    'up', '-d', '--scale', f'{service}={target_instances}'
                ]
            
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            
            if result.returncode == 0:
                logger.info(f"Successfully executed {decision.action} for {service}")
                self.last_scaling_action[service] = datetime.now()
                
                # Update HAProxy configuration if needed
                self.update_haproxy_config(service, target_instances)
                
                # Record metrics
                self.scaling_decisions.labels(service=service, action=decision.action).inc()
                self.current_instances.labels(service=service).set(target_instances)
                
                # Store decision in Redis for monitoring
                self.redis.setex(
                    f'autoscaler:decision:{service}',
                    3600,  # 1 hour TTL
                    json.dumps(asdict(decision), default=str)
                )
                
                return True
            else:
                logger.error(f"Failed to execute {decision.action} for {service}: {result.stderr}")
                return False
                
        except Exception as e:
            logger.error(f"Error executing scaling action: {e}")
            return False
    
    def update_haproxy_config(self, service: str, instances: int):
        """Update HAProxy configuration for new instance count"""
        try:
            # This would typically use HAProxy's stats socket to enable/disable servers
            # For now, we'll log the action
            logger.info(f"HAProxy config update needed for {service} with {instances} instances")
            
            # In production, you would:
            # 1. Connect to HAProxy stats socket
            # 2. Enable/disable server entries dynamically
            # 3. Or reload HAProxy with updated configuration
            
        except Exception as e:
            logger.error(f"Error updating HAProxy config: {e}")
    
    def run_scaling_cycle(self):
        """Run one cycle of scaling decisions"""
        logger.info("Starting scaling cycle")
        
        try:
            decisions = []
            
            for service in self.services:
                metrics = self.get_service_metrics(service)
                decision = self.make_scaling_decision(service, metrics)
                decisions.append(decision)
                
                logger.info(f"{service} metrics - CPU: {metrics.cpu_percent:.1f}%, "
                           f"Memory: {metrics.memory_percent:.1f}%, "
                           f"Instances: {metrics.instance_count}, "
                           f"Decision: {decision.action}")
                
                if decision.action != 'no_action':
                    logger.info(f"Scaling decision for {service}: {decision.reason}")
                    self.execute_scaling_action(decision)
            
            # Push metrics to Prometheus Gateway if available
            try:
                push_to_gateway(
                    'pushgateway:9091',
                    job='autoscaler',
                    registry=self.registry
                )
            except:
                pass  # Prometheus Gateway not required
            
        except Exception as e:
            logger.error(f"Error in scaling cycle: {e}")
    
    def run(self):
        """Main run loop"""
        logger.info("Starting OLGulve Auto-scaler")
        logger.info(f"Configuration: {self.config}")
        
        while True:
            try:
                self.run_scaling_cycle()
                time.sleep(self.config['scale_check_interval'])
                
            except KeyboardInterrupt:
                logger.info("Shutting down auto-scaler")
                break
            except Exception as e:
                logger.error(f"Unexpected error in main loop: {e}")
                time.sleep(10)  # Brief pause before retry

if __name__ == '__main__':
    autoscaler = AutoScaler()
    autoscaler.run()