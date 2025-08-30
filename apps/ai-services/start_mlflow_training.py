#!/usr/bin/env python
"""
MLflow Training Infrastructure Startup Script

Complete startup script for the MLflow training infrastructure with
comprehensive initialization, validation, and monitoring.
"""

import os
import sys
import time
import logging
from pathlib import Path
import subprocess
import signal
import atexit

# Add project root to path
project_root = Path(__file__).parent
sys.path.append(str(project_root))

from src.training.integration import MLflowIntegrationManager

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler('mlflow_startup.log')
    ]
)
logger = logging.getLogger(__name__)


class MLflowStartupManager:
    """Manages the complete MLflow training infrastructure startup"""
    
    def __init__(self):
        self.integration_manager = MLflowIntegrationManager()
        self.processes = []
        self.shutdown_handlers_registered = False
    
    def startup(self, skip_docker=False, validate_only=False):
        """
        Start the complete MLflow training infrastructure
        
        Args:
            skip_docker: Skip Docker service startup
            validate_only: Only validate existing setup
        """
        try:
            logger.info("=" * 60)
            logger.info("STARTING OLGULVE MLFLOW TRAINING INFRASTRUCTURE")
            logger.info("=" * 60)
            
            if validate_only:
                logger.info("Running validation only...")
                self._validate_setup()
                return
            
            # Register shutdown handlers
            if not self.shutdown_handlers_registered:
                self._register_shutdown_handlers()
                self.shutdown_handlers_registered = True
            
            # Step 1: Pre-startup validation
            logger.info("Step 1: Pre-startup validation")
            self._validate_prerequisites()
            
            # Step 2: Start Docker services (if not skipped)
            if not skip_docker:
                logger.info("Step 2: Starting Docker services")
                self._start_docker_services()
            else:
                logger.info("Step 2: Skipping Docker services startup")
            
            # Step 3: Wait for services to be ready
            logger.info("Step 3: Waiting for services to be ready")
            self._wait_for_services()
            
            # Step 4: Initialize MLflow integration
            logger.info("Step 4: Initializing MLflow integration")
            self._initialize_integration()
            
            # Step 5: Start training scheduler
            logger.info("Step 5: Starting training job scheduler")
            self._start_training_scheduler()
            
            # Step 6: Start deployment manager
            logger.info("Step 6: Starting deployment manager")
            self._start_deployment_manager()
            
            # Step 7: Validate complete setup
            logger.info("Step 7: Validating complete setup")
            self._validate_setup()
            
            # Step 8: Display status and URLs
            logger.info("Step 8: Startup complete")
            self._display_status()
            
            logger.info("=" * 60)
            logger.info("MLFLOW TRAINING INFRASTRUCTURE STARTUP COMPLETE")
            logger.info("=" * 60)
            
            return True
            
        except Exception as e:
            logger.error(f"Startup failed: {e}")
            self._cleanup()
            raise
    
    def _validate_prerequisites(self):
        """Validate system prerequisites"""
        logger.info("Validating system prerequisites...")
        
        # Check Python version
        if sys.version_info < (3, 8):
            raise RuntimeError("Python 3.8 or higher required")
        
        # Check Docker availability
        try:
            result = subprocess.run(['docker', '--version'], capture_output=True, text=True)
            if result.returncode != 0:
                raise RuntimeError("Docker not available")
            logger.info(f"Docker version: {result.stdout.strip()}")
        except FileNotFoundError:
            raise RuntimeError("Docker not installed")
        
        # Check Docker Compose availability
        try:
            result = subprocess.run(['docker-compose', '--version'], capture_output=True, text=True)
            if result.returncode != 0:
                raise RuntimeError("Docker Compose not available")
            logger.info(f"Docker Compose version: {result.stdout.strip()}")
        except FileNotFoundError:
            raise RuntimeError("Docker Compose not installed")
        
        # Check GPU availability (optional)
        try:
            import torch
            if torch.cuda.is_available():
                gpu_count = torch.cuda.device_count()
                logger.info(f"Found {gpu_count} CUDA GPUs")
                for i in range(gpu_count):
                    gpu_name = torch.cuda.get_device_name(i)
                    gpu_memory = torch.cuda.get_device_properties(i).total_memory / 1024**3
                    logger.info(f"  GPU {i}: {gpu_name} ({gpu_memory:.1f} GB)")
            else:
                logger.warning("No CUDA GPUs available - training will use CPU")
        except ImportError:
            logger.warning("PyTorch not available - some features may not work")
        
        logger.info("Prerequisites validation completed")
    
    def _start_docker_services(self):
        """Start Docker services for MLflow infrastructure"""
        logger.info("Starting Docker services...")
        
        # Start main infrastructure services
        main_compose_file = project_root / "docker-compose.yml"
        if main_compose_file.exists():
            logger.info("Starting main infrastructure services...")
            subprocess.run([
                "docker-compose", "-f", str(main_compose_file), "up", "-d",
                "postgres", "redis", "minio", "rabbitmq"
            ], check=True)
        
        # Start MLflow services
        mlflow_compose_file = project_root / "src" / "training" / "mlflow" / "docker-compose.mlflow.yml"
        if mlflow_compose_file.exists():
            logger.info("Starting MLflow services...")
            subprocess.run([
                "docker-compose", "-f", str(mlflow_compose_file), "up", "-d"
            ], check=True)
        else:
            logger.warning("MLflow docker-compose file not found")
        
        logger.info("Docker services started")
    
    def _wait_for_services(self):
        """Wait for all services to be ready"""
        logger.info("Waiting for services to be ready...")
        
        # Service health check configurations
        services = {
            'PostgreSQL': ('localhost', 5432, 60),
            'Redis': ('localhost', 6379, 30),
            'MinIO': ('localhost', 9000, 30),
            'RabbitMQ': ('localhost', 5672, 30),
            'MLflow': ('localhost', 5000, 90)
        }
        
        for service_name, (host, port, timeout) in services.items():
            logger.info(f"Waiting for {service_name} ({host}:{port})...")
            
            if service_name == 'MLflow':
                # Use HTTP health check for MLflow
                self._wait_for_http_service(f"http://{host}:{port}/health", timeout)
            else:
                # Use TCP port check for other services
                self._wait_for_tcp_service(host, port, timeout)
            
            logger.info(f"{service_name} is ready")
        
        logger.info("All services are ready")
    
    def _wait_for_tcp_service(self, host, port, timeout):
        """Wait for TCP service to be available"""
        import socket
        
        start_time = time.time()
        while time.time() - start_time < timeout:
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                    sock.settimeout(5)
                    result = sock.connect_ex((host, port))
                    if result == 0:
                        return
            except Exception:
                pass
            
            time.sleep(2)
        
        raise RuntimeError(f"Service {host}:{port} not ready after {timeout} seconds")
    
    def _wait_for_http_service(self, url, timeout):
        """Wait for HTTP service to be available"""
        import requests
        
        start_time = time.time()
        while time.time() - start_time < timeout:
            try:
                response = requests.get(url, timeout=5)
                if response.status_code == 200:
                    return
            except Exception:
                pass
            
            time.sleep(5)
        
        raise RuntimeError(f"HTTP service {url} not ready after {timeout} seconds")
    
    def _initialize_integration(self):
        """Initialize the MLflow integration"""
        logger.info("Initializing MLflow integration...")
        
        results = self.integration_manager.initialize_integration()
        
        for component, status in results.items():
            if status:
                logger.info(f"  ✓ {component}")
            else:
                logger.error(f"  ✗ {component}")
                if component in ['mlflow_server', 'model_registry']:
                    raise RuntimeError(f"Critical component failed: {component}")
        
        logger.info("MLflow integration initialized")
    
    def _start_training_scheduler(self):
        """Start the training job scheduler"""
        logger.info("Starting training job scheduler...")
        
        try:
            # Start scheduler in background
            scheduler_script = project_root / "src" / "training" / "automation" / "job_scheduler.py"
            
            if scheduler_script.exists():
                process = subprocess.Popen([
                    sys.executable, str(scheduler_script), "start"
                ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                
                self.processes.append(('training_scheduler', process))
                logger.info(f"Training scheduler started (PID: {process.pid})")
            else:
                logger.warning("Training scheduler script not found")
                
        except Exception as e:
            logger.error(f"Failed to start training scheduler: {e}")
            raise
    
    def _start_deployment_manager(self):
        """Start the deployment manager"""
        logger.info("Starting deployment manager...")
        
        try:
            # Start deployment manager monitoring
            if self.integration_manager.deployment_manager:
                self.integration_manager.deployment_manager.start_monitoring()
                logger.info("Deployment manager monitoring started")
            else:
                logger.warning("Deployment manager not available")
                
        except Exception as e:
            logger.error(f"Failed to start deployment manager: {e}")
            raise
    
    def _validate_setup(self):
        """Validate the complete setup"""
        logger.info("Validating complete setup...")
        
        validation_results = self.integration_manager.validate_integration()
        
        all_passed = True
        for check, status in validation_results.items():
            if isinstance(status, bool):
                if status:
                    logger.info(f"  ✓ {check}")
                else:
                    logger.error(f"  ✗ {check}")
                    if check in ['mlflow_server_health', 'model_registry_access']:
                        all_passed = False
        
        if not all_passed:
            raise RuntimeError("Critical validation checks failed")
        
        logger.info("Setup validation completed successfully")
    
    def _display_status(self):
        """Display startup status and important URLs"""
        logger.info("")
        logger.info("🚀 MLFLOW TRAINING INFRASTRUCTURE READY!")
        logger.info("")
        logger.info("📊 Web Interfaces:")
        logger.info(f"   MLflow UI:      http://localhost:5000")
        logger.info(f"   MinIO Console:  http://localhost:9001")
        logger.info(f"   RabbitMQ Mgmt:  http://localhost:15672")
        logger.info("")
        logger.info("🔧 Management Commands:")
        logger.info(f"   Submit Job:     ./src/training/scripts/submit_training_job.py")
        logger.info(f"   Deploy Model:   ./src/training/scripts/deploy_model.py")
        logger.info(f"   Monitor Jobs:   python -c \"from training.automation.job_scheduler import get_training_scheduler; print(get_training_scheduler().get_scheduler_stats())\"")
        logger.info("")
        logger.info("📚 Documentation:")
        logger.info(f"   Integration:    ./src/training/docs/MLFLOW_INTEGRATION.md")
        logger.info("")
        logger.info("🏃 Example Usage:")
        logger.info("   # Train floor plan classifier")
        logger.info("   ./src/training/scripts/submit_training_job.py my_classifier floor_plan_classification")
        logger.info("")
        logger.info("   # Deploy trained model")
        logger.info("   ./src/training/scripts/deploy_model.py floor_plan_classifier 1 --strategy canary")
        logger.info("")
        logger.info("🛑 To stop: docker-compose down")
        logger.info("")
    
    def _register_shutdown_handlers(self):
        """Register shutdown handlers for clean exit"""
        def signal_handler(signum, frame):
            logger.info(f"Received signal {signum}, shutting down...")
            self._cleanup()
            sys.exit(0)
        
        def cleanup_atexit():
            self._cleanup()
        
        signal.signal(signal.SIGINT, signal_handler)
        signal.signal(signal.SIGTERM, signal_handler)
        atexit.register(cleanup_atexit)
    
    def _cleanup(self):
        """Cleanup resources on shutdown"""
        logger.info("Cleaning up resources...")
        
        # Stop background processes
        for name, process in self.processes:
            try:
                logger.info(f"Stopping {name} (PID: {process.pid})...")
                process.terminate()
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                logger.warning(f"Force killing {name}...")
                process.kill()
            except Exception as e:
                logger.error(f"Error stopping {name}: {e}")
        
        # Stop integration components
        try:
            if self.integration_manager.training_scheduler:
                self.integration_manager.training_scheduler.stop_scheduler()
            
            if self.integration_manager.deployment_manager:
                self.integration_manager.deployment_manager.stop_monitoring()
                
        except Exception as e:
            logger.error(f"Error stopping integration components: {e}")
        
        logger.info("Cleanup completed")


def main():
    """Main entry point"""
    import argparse
    
    parser = argparse.ArgumentParser(description="MLflow Training Infrastructure Startup")
    parser.add_argument('--skip-docker', action='store_true',
                       help='Skip Docker services startup')
    parser.add_argument('--validate-only', action='store_true',
                       help='Only validate existing setup')
    parser.add_argument('--log-level', default='INFO',
                       choices=['DEBUG', 'INFO', 'WARNING', 'ERROR'],
                       help='Log level')
    
    args = parser.parse_args()
    
    # Set log level
    logging.getLogger().setLevel(getattr(logging, args.log_level))
    
    try:
        startup_manager = MLflowStartupManager()
        startup_manager.startup(
            skip_docker=args.skip_docker,
            validate_only=args.validate_only
        )
        
        if not args.validate_only:
            logger.info("MLflow Training Infrastructure is running...")
            logger.info("Press Ctrl+C to stop")
            
            # Keep the script running
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                logger.info("Shutdown requested")
    
    except Exception as e:
        logger.error(f"Startup failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()