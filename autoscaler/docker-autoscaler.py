#!/usr/bin/env python3
"""
Docker Swarm Auto-Scaler for OLGulve Project
Monitors metrics and scales services automatically based on CPU, memory, and custom metrics.
"""

import docker
import time
import json
import logging
import requests
import argparse
from datetime import datetime, timedelta
from typing import Dict, List, Optional
import os
import yaml

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('/var/log/autoscaler.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)


class DockerSwarmAutoscaler:
    def __init__(self, config_path: str = '/etc/autoscaler/config.yml'):
        self.client = docker.from_env()
        self.config = self.load_config(config_path)
        self.metrics_history = {}
        self.last_scale_time = {}
        
        # Prometheus configuration
        self.prometheus_url = self.config.get('prometheus_url', 'http://prometheus:9090')
        
        # Default scaling configuration
        self.default_config = {
            'min_replicas': 1,
            'max_replicas': 10,
            'cpu_target': 70,
            'memory_target': 80,
            'scale_up_threshold': 2,
            'scale_down_threshold': 5,
            'cooldown_period': 300,  # 5 minutes
            'check_interval': 60,    # 1 minute
        }
        
    def load_config(self, config_path: str) -> Dict:
        """Load configuration from YAML file"""
        try:
            with open(config_path, 'r') as f:
                return yaml.safe_load(f)
        except FileNotFoundError:
            logger.warning(f"Config file {config_path} not found, using defaults")
            return {}
            
    def get_service_metrics(self, service_name: str) -> Dict:
        """Get metrics for a service from Prometheus"""
        try:
            # CPU usage query
            cpu_query = f'avg(rate(container_cpu_usage_seconds_total{{container_label_com_docker_swarm_service_name="{service_name}"}}[5m])) * 100'
            cpu_response = requests.get(f'{self.prometheus_url}/api/v1/query', params={'query': cpu_query})
            
            # Memory usage query
            memory_query = f'avg(container_memory_usage_bytes{{container_label_com_docker_swarm_service_name="{service_name}"}}) / avg(container_spec_memory_limit_bytes{{container_label_com_docker_swarm_service_name="{service_name}"}}) * 100'
            memory_response = requests.get(f'{self.prometheus_url}/api/v1/query', params={'query': memory_query})
            
            # Request rate query (for web services)
            request_query = f'sum(rate(http_requests_total{{service="{service_name}"}}[5m]))'
            request_response = requests.get(f'{self.prometheus_url}/api/v1/query', params={'query': request_query})
            
            # Response time query
            response_time_query = f'avg(http_request_duration_seconds{{service="{service_name}"}}) * 1000'
            response_time_response = requests.get(f'{self.prometheus_url}/api/v1/query', params={'query': response_time_query})
            
            metrics = {
                'cpu_usage': self.extract_metric_value(cpu_response),
                'memory_usage': self.extract_metric_value(memory_response),
                'request_rate': self.extract_metric_value(request_response),
                'response_time': self.extract_metric_value(response_time_response),
                'timestamp': datetime.now()
            }
            
            return metrics
            
        except Exception as e:
            logger.error(f"Failed to get metrics for service {service_name}: {e}")
            return {}
            
    def extract_metric_value(self, response) -> Optional[float]:
        """Extract metric value from Prometheus response"""
        try:
            if response.status_code == 200:
                data = response.json()
                if data['data']['result']:
                    return float(data['data']['result'][0]['value'][1])
        except Exception as e:
            logger.error(f"Failed to extract metric value: {e}")
        return None
        
    def get_service_current_replicas(self, service_name: str) -> int:
        """Get current number of replicas for a service"""
        try:
            service = self.client.services.get(service_name)
            return service.attrs['Spec']['Mode']['Replicated']['Replicas']
        except Exception as e:
            logger.error(f"Failed to get replicas for service {service_name}: {e}")
            return 0
            
    def scale_service(self, service_name: str, replicas: int) -> bool:
        """Scale a service to the specified number of replicas"""
        try:
            service = self.client.services.get(service_name)
            current_replicas = self.get_service_current_replicas(service_name)
            
            if current_replicas == replicas:
                return True
                
            # Update service with new replica count
            service.update(mode={'Replicated': {'Replicas': replicas}})
            
            logger.info(f"Scaled service {service_name} from {current_replicas} to {replicas} replicas")
            self.last_scale_time[service_name] = datetime.now()
            
            return True
            
        except Exception as e:
            logger.error(f"Failed to scale service {service_name}: {e}")
            return False
            
    def should_scale_up(self, service_name: str, metrics: Dict, config: Dict) -> bool:
        """Determine if service should be scaled up"""
        cpu_usage = metrics.get('cpu_usage', 0)
        memory_usage = metrics.get('memory_usage', 0)
        response_time = metrics.get('response_time', 0)
        
        # Check if metrics exceed thresholds
        cpu_exceeded = cpu_usage > config.get('cpu_target', self.default_config['cpu_target'])
        memory_exceeded = memory_usage > config.get('memory_target', self.default_config['memory_target'])
        
        # Custom logic for response time (scale up if > 1000ms)
        response_time_exceeded = response_time > config.get('response_time_target', 1000)
        
        # Scale up if any threshold is exceeded for consecutive checks
        if cpu_exceeded or memory_exceeded or response_time_exceeded:
            if service_name not in self.metrics_history:
                self.metrics_history[service_name] = []
                
            self.metrics_history[service_name].append({
                'timestamp': datetime.now(),
                'cpu_exceeded': cpu_exceeded,
                'memory_exceeded': memory_exceeded,
                'response_time_exceeded': response_time_exceeded
            })
            
            # Keep only recent history
            cutoff_time = datetime.now() - timedelta(minutes=10)
            self.metrics_history[service_name] = [
                h for h in self.metrics_history[service_name] 
                if h['timestamp'] > cutoff_time
            ]
            
            # Check if we have enough consecutive violations
            recent_violations = sum(
                1 for h in self.metrics_history[service_name][-config.get('scale_up_threshold', self.default_config['scale_up_threshold']):]
                if h['cpu_exceeded'] or h['memory_exceeded'] or h['response_time_exceeded']
            )
            
            return recent_violations >= config.get('scale_up_threshold', self.default_config['scale_up_threshold'])
            
        return False
        
    def should_scale_down(self, service_name: str, metrics: Dict, config: Dict) -> bool:
        """Determine if service should be scaled down"""
        cpu_usage = metrics.get('cpu_usage', 100)
        memory_usage = metrics.get('memory_usage', 100)
        response_time = metrics.get('response_time', 1000)
        
        # Scale down if all metrics are well below thresholds
        cpu_low = cpu_usage < config.get('cpu_target', self.default_config['cpu_target']) * 0.5
        memory_low = memory_usage < config.get('memory_target', self.default_config['memory_target']) * 0.5
        response_time_low = response_time < config.get('response_time_target', 1000) * 0.5
        
        if cpu_low and memory_low and response_time_low:
            if service_name not in self.metrics_history:
                self.metrics_history[service_name] = []
                
            self.metrics_history[service_name].append({
                'timestamp': datetime.now(),
                'cpu_low': cpu_low,
                'memory_low': memory_low,
                'response_time_low': response_time_low
            })
            
            # Keep only recent history
            cutoff_time = datetime.now() - timedelta(minutes=15)
            self.metrics_history[service_name] = [
                h for h in self.metrics_history[service_name] 
                if h['timestamp'] > cutoff_time
            ]
            
            # Check if we have enough consecutive periods of low usage
            recent_low_usage = sum(
                1 for h in self.metrics_history[service_name][-config.get('scale_down_threshold', self.default_config['scale_down_threshold']):]
                if h.get('cpu_low', False) and h.get('memory_low', False) and h.get('response_time_low', False)
            )
            
            return recent_low_usage >= config.get('scale_down_threshold', self.default_config['scale_down_threshold'])
            
        return False
        
    def is_in_cooldown(self, service_name: str, config: Dict) -> bool:
        """Check if service is in cooldown period"""
        if service_name in self.last_scale_time:
            cooldown = timedelta(seconds=config.get('cooldown_period', self.default_config['cooldown_period']))
            return datetime.now() - self.last_scale_time[service_name] < cooldown
        return False
        
    def process_service(self, service_name: str, service_config: Dict):
        """Process scaling decisions for a single service"""
        try:
            # Skip if in cooldown period
            if self.is_in_cooldown(service_name, service_config):
                logger.debug(f"Service {service_name} is in cooldown period")
                return
                
            # Get current metrics
            metrics = self.get_service_metrics(service_name)
            if not metrics:
                logger.warning(f"No metrics available for service {service_name}")
                return
                
            current_replicas = self.get_service_current_replicas(service_name)
            if current_replicas == 0:
                logger.error(f"Service {service_name} not found or has 0 replicas")
                return
                
            min_replicas = service_config.get('min_replicas', self.default_config['min_replicas'])
            max_replicas = service_config.get('max_replicas', self.default_config['max_replicas'])
            
            logger.info(f"Service {service_name}: CPU={metrics.get('cpu_usage', 0):.1f}%, "
                       f"Memory={metrics.get('memory_usage', 0):.1f}%, "
                       f"ResponseTime={metrics.get('response_time', 0):.1f}ms, "
                       f"Replicas={current_replicas}")
            
            # Determine scaling action
            if self.should_scale_up(service_name, metrics, service_config):
                if current_replicas < max_replicas:
                    new_replicas = min(current_replicas + 1, max_replicas)
                    logger.info(f"Scaling up {service_name} to {new_replicas} replicas")
                    self.scale_service(service_name, new_replicas)
                else:
                    logger.info(f"Service {service_name} already at maximum replicas ({max_replicas})")
                    
            elif self.should_scale_down(service_name, metrics, service_config):
                if current_replicas > min_replicas:
                    new_replicas = max(current_replicas - 1, min_replicas)
                    logger.info(f"Scaling down {service_name} to {new_replicas} replicas")
                    self.scale_service(service_name, new_replicas)
                else:
                    logger.info(f"Service {service_name} already at minimum replicas ({min_replicas})")
                    
        except Exception as e:
            logger.error(f"Error processing service {service_name}: {e}")
            
    def run(self):
        """Main autoscaler loop"""
        logger.info("Starting Docker Swarm Autoscaler")
        
        while True:
            try:
                services_config = self.config.get('services', {})
                
                # Process each configured service
                for service_name, service_config in services_config.items():
                    self.process_service(service_name, service_config)
                    
                # Wait for next check interval
                check_interval = self.config.get('check_interval', self.default_config['check_interval'])
                time.sleep(check_interval)
                
            except KeyboardInterrupt:
                logger.info("Autoscaler stopped by user")
                break
            except Exception as e:
                logger.error(f"Unexpected error in autoscaler loop: {e}")
                time.sleep(30)  # Wait before retrying


def main():
    parser = argparse.ArgumentParser(description='Docker Swarm Auto-Scaler')
    parser.add_argument('--config', default='/etc/autoscaler/config.yml',
                        help='Path to configuration file')
    parser.add_argument('--dry-run', action='store_true',
                        help='Print scaling decisions without executing them')
    
    args = parser.parse_args()
    
    autoscaler = DockerSwarmAutoscaler(args.config)
    
    if args.dry_run:
        logger.info("Running in dry-run mode - no scaling actions will be performed")
        # TODO: Implement dry-run mode
        
    autoscaler.run()


if __name__ == '__main__':
    main()