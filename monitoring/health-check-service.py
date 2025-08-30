#!/usr/bin/env python3
"""
Comprehensive Health Check Service for OLGulve Project
Monitors service health and provides detailed health reports for load balancers.
"""

import asyncio
import aiohttp
import logging
import json
import time
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Any
import psutil
import redis
import psycopg2
import yaml
import os
from dataclasses import dataclass, asdict
from enum import Enum

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class HealthStatus(Enum):
    HEALTHY = "healthy"
    DEGRADED = "degraded"  
    UNHEALTHY = "unhealthy"
    CRITICAL = "critical"


@dataclass
class HealthCheckResult:
    service_name: str
    status: HealthStatus
    response_time: float
    timestamp: datetime
    details: Dict[str, Any]
    error_message: Optional[str] = None
    
    def to_dict(self) -> Dict:
        result = asdict(self)
        result['status'] = self.status.value
        result['timestamp'] = self.timestamp.isoformat()
        return result


class BaseHealthChecker:
    """Base class for health checkers"""
    
    def __init__(self, name: str, config: Dict):
        self.name = name
        self.config = config
        self.timeout = config.get('timeout', 10)
        self.retries = config.get('retries', 3)
        
    async def check_health(self) -> HealthCheckResult:
        """Override in subclasses"""
        raise NotImplementedError


class HttpHealthChecker(BaseHealthChecker):
    """HTTP-based health checker"""
    
    async def check_health(self) -> HealthCheckResult:
        start_time = time.time()
        error_message = None
        details = {}
        
        try:
            url = self.config['url']
            expected_status = self.config.get('expected_status', 200)
            expected_response = self.config.get('expected_response')
            
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self.timeout)) as session:
                async with session.get(url) as response:
                    response_time = time.time() - start_time
                    response_body = await response.text()
                    
                    details = {
                        'url': url,
                        'status_code': response.status,
                        'response_size': len(response_body),
                        'headers': dict(response.headers)
                    }
                    
                    # Check status code
                    if response.status != expected_status:
                        return HealthCheckResult(
                            service_name=self.name,
                            status=HealthStatus.UNHEALTHY,
                            response_time=response_time,
                            timestamp=datetime.now(),
                            details=details,
                            error_message=f"Unexpected status code: {response.status}"
                        )
                    
                    # Check response content if specified
                    if expected_response and expected_response not in response_body:
                        return HealthCheckResult(
                            service_name=self.name,
                            status=HealthStatus.DEGRADED,
                            response_time=response_time,
                            timestamp=datetime.now(),
                            details=details,
                            error_message=f"Expected response not found: {expected_response}"
                        )
                    
                    # Determine status based on response time
                    if response_time > self.config.get('critical_threshold', 5.0):
                        status = HealthStatus.CRITICAL
                    elif response_time > self.config.get('degraded_threshold', 2.0):
                        status = HealthStatus.DEGRADED
                    else:
                        status = HealthStatus.HEALTHY
                    
                    return HealthCheckResult(
                        service_name=self.name,
                        status=status,
                        response_time=response_time,
                        timestamp=datetime.now(),
                        details=details
                    )
                    
        except Exception as e:
            response_time = time.time() - start_time
            error_message = str(e)
            logger.error(f"Health check failed for {self.name}: {error_message}")
            
            return HealthCheckResult(
                service_name=self.name,
                status=HealthStatus.UNHEALTHY,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details,
                error_message=error_message
            )


class DatabaseHealthChecker(BaseHealthChecker):
    """Database health checker"""
    
    async def check_health(self) -> HealthCheckResult:
        start_time = time.time()
        details = {}
        
        try:
            connection_string = self.config['connection_string']
            test_query = self.config.get('test_query', 'SELECT 1')
            
            # Connect to database
            conn = psycopg2.connect(connection_string)
            cursor = conn.cursor()
            
            # Execute test query
            cursor.execute(test_query)
            result = cursor.fetchone()
            
            # Get database stats
            cursor.execute("""
                SELECT 
                    (SELECT count(*) FROM pg_stat_activity WHERE state = 'active') as active_connections,
                    (SELECT setting FROM pg_settings WHERE name = 'max_connections') as max_connections,
                    (SELECT count(*) FROM pg_locks WHERE granted = false) as waiting_locks
            """)
            stats = cursor.fetchone()
            
            response_time = time.time() - start_time
            
            details = {
                'query_result': result,
                'active_connections': stats[0] if stats else 0,
                'max_connections': stats[1] if stats else 0,
                'waiting_locks': stats[2] if stats else 0,
                'response_time_ms': response_time * 1000
            }
            
            cursor.close()
            conn.close()
            
            # Determine status based on connection usage
            if stats:
                connection_usage = (stats[0] / int(stats[1])) * 100
                if connection_usage > 90:
                    status = HealthStatus.CRITICAL
                elif connection_usage > 75:
                    status = HealthStatus.DEGRADED
                else:
                    status = HealthStatus.HEALTHY
            else:
                status = HealthStatus.HEALTHY
                
            return HealthCheckResult(
                service_name=self.name,
                status=status,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details
            )
            
        except Exception as e:
            response_time = time.time() - start_time
            error_message = str(e)
            
            return HealthCheckResult(
                service_name=self.name,
                status=HealthStatus.UNHEALTHY,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details,
                error_message=error_message
            )


class RedisHealthChecker(BaseHealthChecker):
    """Redis health checker"""
    
    async def check_health(self) -> HealthCheckResult:
        start_time = time.time()
        details = {}
        
        try:
            host = self.config.get('host', 'localhost')
            port = self.config.get('port', 6379)
            password = self.config.get('password')
            
            # Connect to Redis
            r = redis.Redis(
                host=host, 
                port=port, 
                password=password,
                socket_connect_timeout=self.timeout,
                socket_timeout=self.timeout
            )
            
            # Test connection
            r.ping()
            
            # Get Redis info
            info = r.info()
            response_time = time.time() - start_time
            
            details = {
                'redis_version': info.get('redis_version'),
                'used_memory': info.get('used_memory'),
                'used_memory_human': info.get('used_memory_human'),
                'connected_clients': info.get('connected_clients'),
                'total_commands_processed': info.get('total_commands_processed'),
                'keyspace_hits': info.get('keyspace_hits'),
                'keyspace_misses': info.get('keyspace_misses'),
                'response_time_ms': response_time * 1000
            }
            
            # Determine status based on memory usage and hit rate
            used_memory_percent = info.get('used_memory_rss', 0) / info.get('maxmemory', 1) * 100 if info.get('maxmemory', 0) > 0 else 0
            hit_rate = info.get('keyspace_hits', 0) / (info.get('keyspace_hits', 0) + info.get('keyspace_misses', 1)) * 100
            
            if used_memory_percent > 95:
                status = HealthStatus.CRITICAL
            elif used_memory_percent > 85 or hit_rate < 80:
                status = HealthStatus.DEGRADED
            else:
                status = HealthStatus.HEALTHY
                
            return HealthCheckResult(
                service_name=self.name,
                status=status,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details
            )
            
        except Exception as e:
            response_time = time.time() - start_time
            error_message = str(e)
            
            return HealthCheckResult(
                service_name=self.name,
                status=HealthStatus.UNHEALTHY,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details,
                error_message=error_message
            )


class SystemHealthChecker(BaseHealthChecker):
    """System resource health checker"""
    
    async def check_health(self) -> HealthCheckResult:
        start_time = time.time()
        
        try:
            # Get system metrics
            cpu_percent = psutil.cpu_percent(interval=1)
            memory = psutil.virtual_memory()
            disk = psutil.disk_usage('/')
            
            response_time = time.time() - start_time
            
            details = {
                'cpu_percent': cpu_percent,
                'memory_percent': memory.percent,
                'memory_available': memory.available,
                'disk_percent': disk.percent,
                'disk_free': disk.free,
                'load_average': os.getloadavg()
            }
            
            # Determine status based on resource usage
            if cpu_percent > 90 or memory.percent > 95 or disk.percent > 95:
                status = HealthStatus.CRITICAL
            elif cpu_percent > 80 or memory.percent > 85 or disk.percent > 85:
                status = HealthStatus.DEGRADED
            else:
                status = HealthStatus.HEALTHY
                
            return HealthCheckResult(
                service_name=self.name,
                status=status,
                response_time=response_time,
                timestamp=datetime.now(),
                details=details
            )
            
        except Exception as e:
            response_time = time.time() - start_time
            error_message = str(e)
            
            return HealthCheckResult(
                service_name=self.name,
                status=HealthStatus.UNHEALTHY,
                response_time=response_time,
                timestamp=datetime.now(),
                details={},
                error_message=error_message
            )


class HealthCheckService:
    """Main health check service"""
    
    def __init__(self, config_path: str):
        self.config = self.load_config(config_path)
        self.checkers = self.init_checkers()
        self.results_history = {}
        
    def load_config(self, config_path: str) -> Dict:
        """Load configuration from YAML file"""
        with open(config_path, 'r') as f:
            return yaml.safe_load(f)
            
    def init_checkers(self) -> List[BaseHealthChecker]:
        """Initialize health checkers based on configuration"""
        checkers = []
        
        for service_name, service_config in self.config.get('services', {}).items():
            checker_type = service_config.get('type', 'http')
            
            if checker_type == 'http':
                checkers.append(HttpHealthChecker(service_name, service_config))
            elif checker_type == 'database':
                checkers.append(DatabaseHealthChecker(service_name, service_config))
            elif checker_type == 'redis':
                checkers.append(RedisHealthChecker(service_name, service_config))
            elif checker_type == 'system':
                checkers.append(SystemHealthChecker(service_name, service_config))
                
        return checkers
        
    async def check_all_services(self) -> Dict[str, HealthCheckResult]:
        """Check health of all configured services"""
        results = {}
        
        # Run all health checks concurrently
        tasks = [checker.check_health() for checker in self.checkers]
        check_results = await asyncio.gather(*tasks, return_exceptions=True)
        
        for result in check_results:
            if isinstance(result, Exception):
                logger.error(f"Health check exception: {result}")
                continue
                
            results[result.service_name] = result
            
            # Store in history
            if result.service_name not in self.results_history:
                self.results_history[result.service_name] = []
                
            self.results_history[result.service_name].append(result)
            
            # Keep only last 100 results per service
            if len(self.results_history[result.service_name]) > 100:
                self.results_history[result.service_name] = self.results_history[result.service_name][-100:]
                
        return results
        
    def get_overall_health(self, results: Dict[str, HealthCheckResult]) -> HealthStatus:
        """Determine overall system health"""
        if not results:
            return HealthStatus.UNHEALTHY
            
        statuses = [result.status for result in results.values()]
        
        if HealthStatus.CRITICAL in statuses:
            return HealthStatus.CRITICAL
        elif HealthStatus.UNHEALTHY in statuses:
            return HealthStatus.UNHEALTHY
        elif HealthStatus.DEGRADED in statuses:
            return HealthStatus.DEGRADED
        else:
            return HealthStatus.HEALTHY
            
    def generate_health_report(self, results: Dict[str, HealthCheckResult]) -> Dict:
        """Generate comprehensive health report"""
        overall_status = self.get_overall_health(results)
        
        report = {
            'timestamp': datetime.now().isoformat(),
            'overall_status': overall_status.value,
            'services': {name: result.to_dict() for name, result in results.items()},
            'summary': {
                'total_services': len(results),
                'healthy_services': sum(1 for r in results.values() if r.status == HealthStatus.HEALTHY),
                'degraded_services': sum(1 for r in results.values() if r.status == HealthStatus.DEGRADED),
                'unhealthy_services': sum(1 for r in results.values() if r.status == HealthStatus.UNHEALTHY),
                'critical_services': sum(1 for r in results.values() if r.status == HealthStatus.CRITICAL),
            }
        }
        
        return report
        
    async def run_continuous_monitoring(self):
        """Run continuous health monitoring"""
        logger.info("Starting continuous health monitoring")
        
        while True:
            try:
                results = await self.check_all_services()
                report = self.generate_health_report(results)
                
                # Log summary
                logger.info(f"Health check completed: {report['summary']}")
                
                # Save report to file
                report_path = f"/var/log/health-reports/{datetime.now().strftime('%Y%m%d-%H%M%S')}.json"
                os.makedirs(os.path.dirname(report_path), exist_ok=True)
                
                with open(report_path, 'w') as f:
                    json.dump(report, f, indent=2)
                
                # Wait for next check
                check_interval = self.config.get('check_interval', 60)
                await asyncio.sleep(check_interval)
                
            except Exception as e:
                logger.error(f"Error in continuous monitoring: {e}")
                await asyncio.sleep(30)


async def main():
    """Main entry point"""
    config_path = os.getenv('HEALTH_CHECK_CONFIG', '/etc/health-check/config.yml')
    
    service = HealthCheckService(config_path)
    await service.run_continuous_monitoring()


if __name__ == '__main__':
    asyncio.run(main())