"""
Enhanced RabbitMQ Consumer with Worker Management
Manages multiple worker processes with health monitoring and graceful shutdown
"""

import os
import sys
import signal
import logging
import threading
import time
import json
from typing import Dict, Any, List, Optional
from datetime import datetime
from multiprocessing import Process, Queue as MPQueue, Event
from concurrent.futures import ThreadPoolExecutor
import subprocess

from dotenv import load_dotenv
import pika
import requests

from config import RABBITMQ_CONFIG, QUEUES, HEALTH_CHECK_CONFIG, MONITORING_CONFIG
from queue_manager import QueueMonitor, QueueHealthChecker

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='[CONSUMER] %(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler('/tmp/ai-consumer.log')
    ]
)
logger = logging.getLogger(__name__)


class WorkerProcess:
    """Represents a worker process with monitoring"""
    
    def __init__(self, module_name: str, class_name: str):
        self.module_name = module_name
        self.class_name = class_name
        self.worker_name = f"{class_name}"
        self.process = None
        self.start_time = None
        self.restart_count = 0
        self.last_health_check = None
        self.is_healthy = True
        self.shutdown_event = Event()
        
    def start(self):
        """Start the worker process"""
        try:
            # For debugging, run the worker directly in a simpler way
            import subprocess
            import sys
            
            # Create a simple Python script to run the worker
            src_dir = os.path.dirname(os.path.abspath(__file__))
            worker_code = f"""
import sys
import os
sys.path.insert(0, '{src_dir}')

try:
    from {self.module_name} import {self.class_name}
    print(f"Successfully imported {self.class_name} from {self.module_name}", flush=True)
    worker = {self.class_name}()
    print(f"Worker instance created", flush=True)
    worker.start()
except Exception as e:
    print(f"Worker failed: {{str(e)}}", flush=True)
    import traceback
    traceback.print_exc()
    sys.exit(1)
"""
            
            # Start the worker as a subprocess to see output
            self.process = subprocess.Popen(
                [sys.executable, '-c', worker_code],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1
            )
            
            self.start_time = datetime.utcnow()
            logger.info(f"Started worker process: {self.worker_name} (PID: {self.process.pid})")
            
            # Start a thread to read output
            import threading
            def read_output():
                try:
                    for line in self.process.stdout:
                        print(f"[Worker {self.worker_name}] {line.strip()}", flush=True)
                except:
                    pass
            threading.Thread(target=read_output, daemon=True).start()
        except Exception as e:
            logger.error(f"Failed to start worker {self.worker_name}: {e}")
            
    def _run_worker(self):
        """Run worker in separate process"""
        import sys
        import traceback
        
        try:
            # Set process title for monitoring
            import setproctitle
            setproctitle.setproctitle(f"ai-worker-{self.worker_name}")
        except ImportError:
            pass
        
        try:
            # Import the worker module dynamically
            import importlib
            print(f"[Worker {self.worker_name}] Importing module: {self.module_name}", flush=True)
            module = importlib.import_module(self.module_name)
            print(f"[Worker {self.worker_name}] Getting class: {self.class_name}", flush=True)
            worker_class = getattr(module, self.class_name)
            print(f"[Worker {self.worker_name}] Creating worker instance", flush=True)
            worker = worker_class()
            print(f"[Worker {self.worker_name}] Starting worker", flush=True)
            worker.start()
        except Exception as e:
            print(f"[Worker {self.worker_name}] CRASHED: {e}", flush=True)
            print(f"[Worker {self.worker_name}] Traceback:", flush=True)
            traceback.print_exc()
            sys.exit(1)
            
    def stop(self, timeout: int = 30):
        """Stop the worker process gracefully"""
        if not self.process or self.process.poll() is not None:
            return True
            
        logger.info(f"Stopping worker {self.worker_name}...")
        self.shutdown_event.set()
        
        try:
            # Send SIGTERM for graceful shutdown
            self.process.terminate()
            
            # Wait for process to terminate
            try:
                self.process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                logger.warning(f"Worker {self.worker_name} did not stop gracefully, forcing...")
                self.process.kill()
                try:
                    self.process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    logger.error(f"Worker {self.worker_name} could not be killed")
                    return False
            
            # Check if process is terminated
            return self.process.poll() is not None
            
        except Exception as e:
            logger.error(f"Error stopping worker {self.worker_name}: {e}")
            return False
    
    def restart(self):
        """Restart the worker process"""
        logger.info(f"Restarting worker {self.worker_name}")
        
        if self.stop():
            self.restart_count += 1
            time.sleep(2)  # Brief delay before restart
            self.start()
            return True
        
        return False
    
    def is_running(self) -> bool:
        """Check if worker process is running"""
        if not self.process:
            return False
        # For subprocess.Popen, use poll() to check if process is still running
        return self.process.poll() is None
    
    def get_status(self) -> Dict[str, Any]:
        """Get worker status information"""
        return {
            'name': self.worker_name,
            'running': self.is_running(),
            'pid': self.process.pid if self.process else None,
            'start_time': self.start_time.isoformat() if self.start_time else None,
            'restart_count': self.restart_count,
            'is_healthy': self.is_healthy,
            'last_health_check': self.last_health_check.isoformat() if self.last_health_check else None
        }


class ConsumerManager:
    """Manages multiple worker processes and system health"""
    
    def __init__(self):
        self.workers = {}
        self.running = False
        self.shutdown_requested = False
        
        # Monitoring components
        self.queue_monitor = QueueMonitor()
        self.health_checker = QueueHealthChecker()
        
        # Health check thread
        self.health_thread = None
        self.monitoring_thread = None
        
        # Setup signal handlers only if in main thread
        if threading.current_thread() is threading.main_thread():
            self.setup_signal_handlers()
        else:
            logger.info("Not in main thread, skipping signal handler setup")
        
        # Initialize workers
        self.setup_workers()
    
    def setup_signal_handlers(self):
        """Setup signal handlers for graceful shutdown"""
        try:
            signal.signal(signal.SIGINT, self._signal_handler)
            signal.signal(signal.SIGTERM, self._signal_handler)
            signal.signal(signal.SIGUSR1, self._reload_handler)
        except ValueError as e:
            logger.warning(f"Could not set up signal handlers: {e}")
        
    def _signal_handler(self, signum, frame):
        """Handle shutdown signals"""
        logger.info(f"Received signal {signum}, initiating graceful shutdown")
        self.shutdown_requested = True
        self.stop()
        
    def _reload_handler(self, signum, frame):
        """Handle reload signal"""
        logger.info("Received reload signal, restarting workers")
        self.restart_all_workers()
    
    def setup_workers(self):
        """Initialize worker processes"""
        # Define worker configurations with fallback handling
        worker_configs = [
            ('preprocessor', 'PreprocessorWorker'),
            ('room_detector', 'RoomDetectorWorker'),
            ('object_detector', 'ObjectDetectorWorker'),
            ('result_processor', 'ResultProcessorWorker')
        ]
        
        for module_name, class_name in worker_configs:
            try:
                # Test import the worker before creating the process
                import importlib
                module = importlib.import_module(module_name)
                worker_class = getattr(module, class_name)
                
                # If import successful, create worker process
                self.workers[module_name] = WorkerProcess(module_name, class_name)
                logger.info(f"Worker {module_name} configured successfully")
                
            except ImportError as e:
                logger.error(f"Failed to import worker {module_name}: {e}")
                # Continue with other workers
            except AttributeError as e:
                logger.error(f"Worker class {class_name} not found in {module_name}: {e}")
                # Continue with other workers
            except Exception as e:
                logger.error(f"Error configuring worker {module_name}: {e}")
                # Continue with other workers
    
    def start(self):
        """Start the consumer manager"""
        logger.info("Starting AI Services Consumer Manager")
        
        if not self._check_dependencies():
            logger.error("Dependency check failed, cannot start consumer")
            return False
        
        # Start all workers
        for worker in self.workers.values():
            worker.start()
        
        # Start monitoring threads
        self.start_monitoring()
        
        self.running = True
        logger.info("Consumer manager started successfully")
        
        try:
            # Main loop - keep manager alive
            while not self.shutdown_requested:
                time.sleep(1)
                self._check_worker_health()
                
        except KeyboardInterrupt:
            logger.info("Received keyboard interrupt")
        except Exception as e:
            logger.error(f"Unexpected error in main loop: {e}")
        finally:
            self.stop()
        
        return True
    
    def _check_dependencies(self) -> bool:
        """Check if all dependencies are available"""
        try:
            # Check RabbitMQ
            connection = pika.BlockingConnection(
                pika.ConnectionParameters(
                    host=os.getenv('RABBITMQ_HOST', 'localhost'),
                    port=int(os.getenv('RABBITMQ_PORT', '5672')),
                    virtual_host=os.getenv('RABBITMQ_VHOST', 'olgulve'),
                    credentials=pika.PlainCredentials(
                        os.getenv('RABBITMQ_USER', 'guest'),
                        os.getenv('RABBITMQ_PASSWORD', 'guest')
                    )
                )
            )
            connection.close()
            logger.info("RabbitMQ connection verified")
            
            # Check MinIO
            from minio import Minio
            client = Minio(
                os.getenv('MINIO_ENDPOINT', 'localhost:9000'),
                access_key=os.getenv('MINIO_ACCESS_KEY', 'minioadmin'),
                secret_key=os.getenv('MINIO_SECRET_KEY', 'minioadmin'),
                secure=False
            )
            client.bucket_exists('test')  # This will work even if bucket doesn't exist
            logger.info("MinIO connection verified")
            
            return True
            
        except Exception as e:
            logger.error(f"Dependency check failed: {e}")
            return False
    
    def start_monitoring(self):
        """Start monitoring threads"""
        if HEALTH_CHECK_CONFIG['enabled']:
            self.health_thread = threading.Thread(
                target=self._health_monitoring_loop,
                daemon=True
            )
            self.health_thread.start()
            logger.info("Health monitoring started")
        
        if MONITORING_CONFIG['enabled']:
            self.monitoring_thread = threading.Thread(
                target=self._metrics_monitoring_loop,
                daemon=True
            )
            self.monitoring_thread.start()
            logger.info("Metrics monitoring started")
    
    def _health_monitoring_loop(self):
        """Health monitoring loop"""
        while not self.shutdown_requested:
            try:
                self._perform_health_checks()
                time.sleep(HEALTH_CHECK_CONFIG['interval'])
            except Exception as e:
                logger.error(f"Health monitoring error: {e}")
                time.sleep(30)
    
    def _metrics_monitoring_loop(self):
        """Metrics monitoring loop"""
        while not self.shutdown_requested:
            try:
                self._collect_metrics()
                time.sleep(MONITORING_CONFIG['metrics_interval'])
            except Exception as e:
                logger.error(f"Metrics monitoring error: {e}")
                time.sleep(60)
    
    def _perform_health_checks(self):
        """Perform system health checks"""
        try:
            # Check queue health
            health_status = self.health_checker.check_queue_health()
            
            if not health_status['healthy']:
                logger.warning(f"Queue health issues detected: {health_status['issues']}")
                
                # Take corrective actions if needed
                for issue in health_status['issues']:
                    if 'high message count' in issue:
                        # Could scale up workers or alert administrators
                        pass
                    elif 'no consumers' in issue:
                        # Restart relevant workers
                        self._restart_workers_for_queue_issue(issue)
            
        except Exception as e:
            logger.error(f"Health check failed: {e}")
    
    def _collect_metrics(self):
        """Collect and log system metrics"""
        try:
            metrics = self.health_checker.get_system_metrics()
            
            # Log important metrics
            logger.info(f"System metrics: {metrics['total_messages']} messages, "
                       f"{metrics['total_consumers']} consumers, "
                       f"{metrics['average_error_rate']:.2%} error rate")
            
            # Could send to monitoring system here
            
        except Exception as e:
            logger.error(f"Metrics collection failed: {e}")
    
    def _check_worker_health(self):
        """Check health of all worker processes"""
        for name, worker in self.workers.items():
            if not worker.is_running():
                logger.warning(f"Worker {name} is not running, attempting restart")
                
                if worker.restart_count < 5:  # Limit restart attempts
                    worker.restart()
                else:
                    logger.error(f"Worker {name} has failed too many times, marking as unhealthy")
                    worker.is_healthy = False
    
    def _restart_workers_for_queue_issue(self, issue: str):
        """Restart workers based on queue issues"""
        # Simple mapping - in production, this would be more sophisticated
        if 'pdf.uploaded' in issue:
            self.restart_worker('src.preprocessor')
        elif 'images.ready' in issue:
            self.restart_worker('src.room_detector')
        elif 'rooms.detected' in issue:
            self.restart_worker('src.object_detector')
        elif 'objects.detected' in issue:
            self.restart_worker('src.result_processor')
    
    def restart_worker(self, worker_name: str) -> bool:
        """Restart a specific worker"""
        if worker_name in self.workers:
            return self.workers[worker_name].restart()
        return False
    
    def restart_all_workers(self):
        """Restart all workers"""
        logger.info("Restarting all workers")
        for worker in self.workers.values():
            worker.restart()
    
    def stop(self):
        """Stop all workers and monitoring"""
        if not self.running:
            return
        
        logger.info("Stopping consumer manager...")
        self.running = False
        
        # Stop all workers
        for name, worker in self.workers.items():
            logger.info(f"Stopping worker {name}")
            worker.stop()
        
        # Wait for monitoring threads to finish
        if self.health_thread:
            self.health_thread.join(timeout=5)
        if self.monitoring_thread:
            self.monitoring_thread.join(timeout=5)
        
        # Close monitoring connections
        try:
            self.queue_monitor.close()
        except:
            pass
        
        logger.info("Consumer manager stopped")
    
    def get_status(self) -> Dict[str, Any]:
        """Get overall system status"""
        worker_statuses = {name: worker.get_status() for name, worker in self.workers.items()}
        
        try:
            queue_health = self.health_checker.check_queue_health()
            system_metrics = self.health_checker.get_system_metrics()
        except Exception as e:
            logger.error(f"Error getting status: {e}")
            queue_health = {'healthy': False, 'issues': [str(e)]}
            system_metrics = {}
        
        return {
            'running': self.running,
            'workers': worker_statuses,
            'queue_health': queue_health,
            'system_metrics': system_metrics,
            'timestamp': datetime.utcnow().isoformat()
        }


class ConsumerAPI:
    """Simple HTTP API for consumer management"""
    
    def __init__(self, consumer_manager: ConsumerManager, port: int = 8001):
        self.consumer_manager = consumer_manager
        self.port = port
        self.server = None
        
    def start_api(self):
        """Start simple HTTP API server"""
        try:
            from http.server import HTTPServer, BaseHTTPRequestHandler
            import json
            
            class APIHandler(BaseHTTPRequestHandler):
                def do_GET(self):
                    if self.path == '/health':
                        self._handle_health()
                    elif self.path == '/status':
                        self._handle_status()
                    elif self.path.startswith('/restart/'):
                        worker_name = self.path.split('/')[-1]
                        self._handle_restart_worker(worker_name)
                    else:
                        self._send_error(404, "Not Found")
                
                def _handle_health(self):
                    try:
                        health = self.server.consumer_manager.health_checker.check_queue_health()
                        self._send_json(health)
                    except Exception as e:
                        self._send_error(500, str(e))
                
                def _handle_status(self):
                    try:
                        status = self.server.consumer_manager.get_status()
                        self._send_json(status)
                    except Exception as e:
                        self._send_error(500, str(e))
                
                def _handle_restart_worker(self, worker_name):
                    try:
                        success = self.server.consumer_manager.restart_worker(worker_name)
                        self._send_json({'success': success, 'worker': worker_name})
                    except Exception as e:
                        self._send_error(500, str(e))
                
                def _send_json(self, data):
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps(data, default=str).encode())
                
                def _send_error(self, code, message):
                    self.send_error(code, message)
                
                def log_message(self, format, *args):
                    pass  # Suppress default logging
            
            self.server = HTTPServer(('0.0.0.0', self.port), APIHandler)
            self.server.consumer_manager = self.consumer_manager
            
            logger.info(f"Starting API server on port {self.port}")
            self.server.serve_forever()
            
        except Exception as e:
            logger.error(f"Failed to start API server: {e}")


def main():
    """Main entry point"""
    import argparse
    
    parser = argparse.ArgumentParser(description='AI Services Consumer Manager')
    parser.add_argument('--api-port', type=int, default=8001, help='API server port')
    parser.add_argument('--enable-api', action='store_true', help='Enable HTTP API')
    
    args = parser.parse_args()
    
    # Create and start consumer manager
    consumer_manager = ConsumerManager()
    
    # Start API server in separate thread if requested
    api_thread = None
    if args.enable_api:
        api = ConsumerAPI(consumer_manager, args.api_port)
        api_thread = threading.Thread(target=api.start_api, daemon=True)
        api_thread.start()
    
    try:
        # Start consumer manager (blocks until shutdown)
        consumer_manager.start()
    except KeyboardInterrupt:
        logger.info("Received interrupt signal")
    except Exception as e:
        logger.error(f"Consumer manager error: {e}")
    finally:
        consumer_manager.stop()
        
        if api_thread:
            logger.info("Stopping API server")
            # API server will stop when main thread exits


if __name__ == '__main__':
    main()