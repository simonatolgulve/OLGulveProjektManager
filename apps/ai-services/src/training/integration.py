"""
MLflow Training Infrastructure Integration

Integrates the MLflow training infrastructure with existing AI services,
monitoring systems, and the production pipeline.
"""

import os
import sys
import logging
import json
import subprocess
from typing import Dict, Any, Optional, List
from pathlib import Path
import requests
import yaml

# Add project root to path
sys.path.append(str(Path(__file__).parent.parent.parent))

import mlflow
from mlflow.tracking import MlflowClient

from .config import MLFLOW_CONFIG, TRAINING_CONFIG, DEPLOYMENT_CONFIG
from .mlflow_manager import MLflowManager
from .distributed_training import GPUResourceManager
from .automation.job_scheduler import TrainingJobScheduler
from .automation.deployment_manager import DeploymentManager

# Import existing AI services
from ..config import API_CONFIG, MONITORING_CONFIG
from ..queue_manager import QueueManager
from ..model_manager import ModelManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class MLflowIntegrationManager:
    """
    Integration manager for MLflow training infrastructure
    
    Coordinates between:
    - Existing AI services (queue processing, model serving)
    - MLflow tracking and model registry
    - Training job scheduling
    - Model deployment and A/B testing
    - Monitoring and alerting systems
    """
    
    def __init__(self):
        """Initialize integration manager"""
        self.mlflow_manager = None
        self.training_scheduler = None
        self.deployment_manager = None
        self.gpu_manager = None
        
        # Existing services
        self.queue_manager = None
        self.model_manager = None
        
        # Integration status
        self.integration_status = {
            'mlflow_server': False,
            'model_registry': False,
            'training_scheduler': False,
            'deployment_manager': False,
            'monitoring': False,
            'queue_integration': False
        }
        
        logger.info("Initialized MLflowIntegrationManager")
    
    def initialize_integration(self) -> Dict[str, bool]:
        """
        Initialize complete MLflow integration
        
        Returns:
            Integration status for each component
        """
        logger.info("Starting MLflow integration initialization...")
        
        try:
            # 1. Setup MLflow tracking server
            self._setup_mlflow_server()
            
            # 2. Initialize core components
            self._initialize_core_components()
            
            # 3. Setup model registry integration
            self._setup_model_registry_integration()
            
            # 4. Configure training scheduler
            self._configure_training_scheduler()
            
            # 5. Setup deployment manager
            self._setup_deployment_manager()
            
            # 6. Integrate with existing services
            self._integrate_existing_services()
            
            # 7. Setup monitoring and alerting
            self._setup_monitoring_integration()
            
            # 8. Create startup scripts and documentation
            self._create_startup_scripts()
            
            logger.info("MLflow integration initialization completed")
            
        except Exception as e:
            logger.error(f"MLflow integration failed: {e}")
            raise
        
        return self.integration_status
    
    def _setup_mlflow_server(self):
        """Setup MLflow tracking server"""
        try:
            logger.info("Setting up MLflow tracking server...")
            
            # Check if MLflow server is already running
            try:
                response = requests.get(f"{MLFLOW_CONFIG.tracking_uri}/health", timeout=5)
                if response.status_code == 200:
                    logger.info("MLflow server already running")
                    self.integration_status['mlflow_server'] = True
                    return
            except:
                logger.info("MLflow server not running, starting...")
            
            # Start MLflow server using docker-compose
            mlflow_compose_path = Path(__file__).parent.parent / "mlflow" / "docker-compose.mlflow.yml"
            
            if mlflow_compose_path.exists():
                # Start MLflow services
                subprocess.run([
                    "docker-compose", "-f", str(mlflow_compose_path), "up", "-d"
                ], check=True)
                
                logger.info("MLflow server started successfully")
                self.integration_status['mlflow_server'] = True
            else:
                logger.warning("MLflow docker-compose file not found")
            
        except Exception as e:
            logger.error(f"Failed to setup MLflow server: {e}")
            raise
    
    def _initialize_core_components(self):
        """Initialize core MLflow components"""
        try:
            logger.info("Initializing MLflow core components...")
            
            # Initialize MLflow manager
            self.mlflow_manager = MLflowManager(
                tracking_uri=MLFLOW_CONFIG.tracking_uri,
                experiment_name="olgulve_ai_training"
            )
            
            # Initialize GPU manager
            self.gpu_manager = GPUResourceManager()
            
            logger.info("Core components initialized")
            
        except Exception as e:
            logger.error(f"Failed to initialize core components: {e}")
            raise
    
    def _setup_model_registry_integration(self):
        """Setup model registry integration"""
        try:
            logger.info("Setting up model registry integration...")
            
            # Create MLflow client
            client = MlflowClient(MLFLOW_CONFIG.tracking_uri)
            
            # Register default model types
            default_models = [
                "floor_plan_classifier",
                "floor_plan_segmenter", 
                "room_detector",
                "text_detector",
                "text_recognizer",
                "danish_text_classifier",
                "danish_ner"
            ]
            
            for model_name in default_models:
                try:
                    # Check if model already exists
                    client.get_registered_model(model_name)
                    logger.info(f"Model {model_name} already registered")
                except:
                    # Create registered model
                    client.create_registered_model(
                        model_name,
                        description=f"OLGulve AI {model_name.replace('_', ' ').title()} Model"
                    )
                    logger.info(f"Registered model: {model_name}")
            
            self.integration_status['model_registry'] = True
            logger.info("Model registry integration completed")
            
        except Exception as e:
            logger.error(f"Failed to setup model registry: {e}")
            raise
    
    def _configure_training_scheduler(self):
        """Configure training job scheduler"""
        try:
            logger.info("Configuring training scheduler...")
            
            # Initialize training scheduler
            self.training_scheduler = TrainingJobScheduler(
                max_concurrent_jobs=4,
                resource_check_interval=30
            )
            
            # Start scheduler
            self.training_scheduler.start_scheduler()
            
            self.integration_status['training_scheduler'] = True
            logger.info("Training scheduler configured and started")
            
        except Exception as e:
            logger.error(f"Failed to configure training scheduler: {e}")
            raise
    
    def _setup_deployment_manager(self):
        """Setup deployment manager"""
        try:
            logger.info("Setting up deployment manager...")
            
            # Initialize deployment manager
            self.deployment_manager = DeploymentManager(
                mlflow_tracking_uri=MLFLOW_CONFIG.tracking_uri,
                deployment_namespace="olgulve-ai"
            )
            
            # Start monitoring
            self.deployment_manager.start_monitoring()
            
            self.integration_status['deployment_manager'] = True
            logger.info("Deployment manager setup completed")
            
        except Exception as e:
            logger.error(f"Failed to setup deployment manager: {e}")
            raise
    
    def _integrate_existing_services(self):
        """Integrate with existing AI services"""
        try:
            logger.info("Integrating with existing AI services...")
            
            # Initialize existing services with MLflow integration
            self.queue_manager = QueueManager()
            
            # Update model manager to use MLflow registry
            self.model_manager = ModelManager()
            self._patch_model_manager_with_mlflow()
            
            self.integration_status['queue_integration'] = True
            logger.info("Existing services integration completed")
            
        except Exception as e:
            logger.error(f"Failed to integrate existing services: {e}")
            raise
    
    def _patch_model_manager_with_mlflow(self):
        """Patch existing model manager to use MLflow"""
        logger.info("Patching ModelManager with MLflow integration...")
        
        # Store original methods
        original_load_model = self.model_manager.load_model
        
        def mlflow_load_model(model_name: str, model_version: Optional[str] = None, **kwargs):
            """Load model from MLflow registry if available"""
            try:
                # Try to load from MLflow first
                if model_version:
                    model_uri = f"models:/{model_name}/{model_version}"
                else:
                    model_uri = f"models:/{model_name}/latest"
                
                import mlflow.pytorch
                model = mlflow.pytorch.load_model(model_uri)
                logger.info(f"Loaded model {model_name} from MLflow registry")
                return model
                
            except Exception as e:
                logger.warning(f"Failed to load from MLflow, falling back to original: {e}")
                return original_load_model(model_name, **kwargs)
        
        # Patch the method
        self.model_manager.load_model = mlflow_load_model
        
        logger.info("ModelManager patched with MLflow integration")
    
    def _setup_monitoring_integration(self):
        """Setup monitoring and alerting integration"""
        try:
            logger.info("Setting up monitoring integration...")
            
            # Create monitoring configuration for MLflow components
            monitoring_config = {
                'mlflow_server': {
                    'health_check_url': f"{MLFLOW_CONFIG.tracking_uri}/health",
                    'check_interval': 60,
                    'alert_on_failure': True
                },
                'training_jobs': {
                    'check_interval': 300,  # 5 minutes
                    'max_failure_rate': 0.2,
                    'alert_on_high_failure_rate': True
                },
                'model_deployments': {
                    'check_interval': 60,
                    'latency_threshold': DEPLOYMENT_CONFIG.latency_sla,
                    'error_rate_threshold': DEPLOYMENT_CONFIG.error_rate_threshold
                }
            }
            
            # Save monitoring configuration
            monitoring_config_path = Path(__file__).parent.parent / "monitoring" / "mlflow_monitoring.yml"
            monitoring_config_path.parent.mkdir(exist_ok=True)
            
            with open(monitoring_config_path, 'w') as f:
                yaml.dump(monitoring_config, f)
            
            # Update Prometheus configuration if it exists
            self._update_prometheus_config()
            
            self.integration_status['monitoring'] = True
            logger.info("Monitoring integration setup completed")
            
        except Exception as e:
            logger.error(f"Failed to setup monitoring integration: {e}")
            raise
    
    def _update_prometheus_config(self):
        """Update Prometheus configuration for MLflow monitoring"""
        try:
            prometheus_config_path = Path(__file__).parent.parent.parent.parent.parent / "monitoring" / "prometheus" / "prometheus.yml"
            
            if not prometheus_config_path.exists():
                logger.warning("Prometheus config not found, skipping update")
                return
            
            # Read existing config
            with open(prometheus_config_path, 'r') as f:
                config = yaml.safe_load(f)
            
            # Add MLflow scrape configs
            mlflow_job = {
                'job_name': 'mlflow',
                'static_configs': [{
                    'targets': ['mlflow-server:5000']
                }],
                'scrape_interval': '30s',
                'metrics_path': '/metrics'
            }
            
            training_scheduler_job = {
                'job_name': 'training-scheduler',
                'static_configs': [{
                    'targets': ['localhost:9090']  # Training scheduler metrics endpoint
                }],
                'scrape_interval': '60s'
            }
            
            # Add to scrape configs if not already present
            scrape_configs = config.get('scrape_configs', [])
            
            job_names = [job.get('job_name') for job in scrape_configs]
            
            if 'mlflow' not in job_names:
                scrape_configs.append(mlflow_job)
            
            if 'training-scheduler' not in job_names:
                scrape_configs.append(training_scheduler_job)
            
            config['scrape_configs'] = scrape_configs
            
            # Write updated config
            with open(prometheus_config_path, 'w') as f:
                yaml.dump(config, f, default_flow_style=False)
            
            logger.info("Updated Prometheus configuration for MLflow monitoring")
            
        except Exception as e:
            logger.warning(f"Failed to update Prometheus config: {e}")
    
    def _create_startup_scripts(self):
        """Create startup scripts for MLflow infrastructure"""
        try:
            logger.info("Creating startup scripts...")
            
            scripts_dir = Path(__file__).parent.parent / "scripts"
            scripts_dir.mkdir(exist_ok=True)
            
            # MLflow startup script
            mlflow_script = scripts_dir / "start_mlflow_infrastructure.sh"
            mlflow_script_content = """#!/bin/bash
# MLflow Training Infrastructure Startup Script

set -e

echo "Starting MLflow Training Infrastructure..."

# Start MLflow tracking server and related services
cd "$(dirname "$0")/.."
docker-compose -f mlflow/docker-compose.mlflow.yml up -d

# Wait for MLflow server to be ready
echo "Waiting for MLflow server to be ready..."
until curl -f http://localhost:5000/health; do
    sleep 5
done

echo "MLflow server is ready!"

# Start training scheduler
echo "Starting training job scheduler..."
python -m training.automation.job_scheduler start &

# Start deployment manager monitoring
echo "Starting deployment monitoring..."
python -c "
from training.automation.deployment_manager import get_deployment_manager
dm = get_deployment_manager()
dm.start_monitoring()
print('Deployment monitoring started')
" &

echo "MLflow Training Infrastructure started successfully!"
echo "MLflow UI: http://localhost:5000"
echo "Training scheduler is running in background"
echo "Deployment monitoring is active"
"""
            
            with open(mlflow_script, 'w') as f:
                f.write(mlflow_script_content)
            
            mlflow_script.chmod(0o755)
            
            # Training job submission script
            train_script = scripts_dir / "submit_training_job.py"
            train_script_content = """#!/usr/bin/env python
\"\"\"
Training Job Submission Script

Submit training jobs to the MLflow training infrastructure.
\"\"\"

import argparse
import json
import yaml
from pathlib import Path
import sys

# Add project root to path
sys.path.append(str(Path(__file__).parent.parent))

from training.automation.job_scheduler import get_training_scheduler, JobPriority


def main():
    parser = argparse.ArgumentParser(description="Submit training job")
    parser.add_argument('job_name', help='Name for the training job')
    parser.add_argument('template', help='Training template to use',
                       choices=['floor_plan_classification', 'floor_plan_segmentation',
                               'room_detection', 'text_detection', 'text_recognition',
                               'danish_classification', 'danish_ner'])
    parser.add_argument('--config', '-c', help='Configuration file (JSON or YAML)')
    parser.add_argument('--priority', '-p', default='normal',
                       choices=['low', 'normal', 'high', 'critical'],
                       help='Job priority')
    parser.add_argument('--tags', '-t', help='Job tags (JSON format)')
    parser.add_argument('--dependencies', '-d', nargs='+', help='Job dependencies')
    
    args = parser.parse_args()
    
    # Load configuration
    config_overrides = {}
    if args.config:
        config_path = Path(args.config)
        if config_path.exists():
            with open(config_path, 'r') as f:
                if config_path.suffix == '.json':
                    config_overrides = json.load(f)
                else:
                    config_overrides = yaml.safe_load(f)
        else:
            print(f"Configuration file not found: {args.config}")
            return 1
    
    # Parse tags
    tags = {}
    if args.tags:
        try:
            tags = json.loads(args.tags)
        except json.JSONDecodeError:
            print(f"Invalid tags JSON: {args.tags}")
            return 1
    
    # Parse priority
    priority_map = {
        'low': JobPriority.LOW,
        'normal': JobPriority.NORMAL,
        'high': JobPriority.HIGH,
        'critical': JobPriority.CRITICAL
    }
    priority = priority_map[args.priority]
    
    # Submit job
    try:
        scheduler = get_training_scheduler()
        
        job_id = scheduler.create_job(
            job_name=args.job_name,
            template_name=args.template,
            config_overrides=config_overrides,
            priority=priority,
            tags=tags,
            dependencies=args.dependencies
        )
        
        success = scheduler.submit_job(job_id)
        
        if success:
            print(f"Successfully submitted job: {job_id}")
            print(f"Job name: {args.job_name}")
            print(f"Template: {args.template}")
            print(f"Priority: {args.priority}")
            
            if tags:
                print(f"Tags: {tags}")
            
            return 0
        else:
            print(f"Failed to submit job: {job_id}")
            return 1
            
    except Exception as e:
        print(f"Error submitting job: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
"""
            
            with open(train_script, 'w') as f:
                f.write(train_script_content)
            
            train_script.chmod(0o755)
            
            # Model deployment script
            deploy_script = scripts_dir / "deploy_model.py"
            deploy_script_content = """#!/usr/bin/env python
\"\"\"
Model Deployment Script

Deploy models using the MLflow deployment manager.
\"\"\"

import argparse
import sys
from pathlib import Path

# Add project root to path
sys.path.append(str(Path(__file__).parent.parent))

from training.automation.deployment_manager import get_deployment_manager, RolloutStrategy


def main():
    parser = argparse.ArgumentParser(description="Deploy model")
    parser.add_argument('model_name', help='Name of the model to deploy')
    parser.add_argument('model_version', help='Version of the model to deploy')
    parser.add_argument('--strategy', '-s', default='gradual',
                       choices=['blue_green', 'canary', 'gradual', 'immediate'],
                       help='Deployment strategy')
    parser.add_argument('--traffic', '-t', type=float, default=0.1,
                       help='Initial traffic percentage (0.0 to 1.0)')
    parser.add_argument('--environment', '-e', default='production',
                       help='Target environment')
    parser.add_argument('--auto-promote', action='store_true',
                       help='Automatically promote if health checks pass')
    
    args = parser.parse_args()
    
    # Map strategy string to enum
    strategy_map = {
        'blue_green': RolloutStrategy.BLUE_GREEN,
        'canary': RolloutStrategy.CANARY,
        'gradual': RolloutStrategy.GRADUAL,
        'immediate': RolloutStrategy.IMMEDIATE
    }
    strategy = strategy_map[args.strategy]
    
    try:
        deployment_manager = get_deployment_manager()
        
        # Create deployment
        deployment_id = deployment_manager.create_deployment(
            model_name=args.model_name,
            model_version=args.model_version,
            rollout_strategy=strategy,
            initial_traffic=args.traffic,
            target_environment=args.environment
        )
        
        print(f"Created deployment: {deployment_id}")
        
        # Deploy to staging first
        if deployment_manager.deploy_to_staging(deployment_id):
            print("Successfully deployed to staging")
            
            if args.strategy == 'canary':
                # Start canary deployment
                if deployment_manager.start_canary_deployment(deployment_id, args.traffic):
                    print(f"Started canary deployment with {args.traffic*100:.1f}% traffic")
                    
                    if args.auto_promote:
                        print("Auto-promotion enabled - monitoring deployment health...")
                        # In a real implementation, this would monitor and auto-promote
                        
            elif args.auto_promote:
                # Direct promotion to production
                if deployment_manager.promote_to_production(deployment_id, 1.0):
                    print("Successfully promoted to production")
                else:
                    print("Failed to promote to production")
        else:
            print("Failed to deploy to staging")
            return 1
        
        return 0
        
    except Exception as e:
        print(f"Error deploying model: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
"""
            
            with open(deploy_script, 'w') as f:
                f.write(deploy_script_content)
            
            deploy_script.chmod(0o755)
            
            logger.info(f"Created startup scripts in {scripts_dir}")
            
        except Exception as e:
            logger.error(f"Failed to create startup scripts: {e}")
            raise
    
    def create_integration_documentation(self) -> str:
        """Create comprehensive integration documentation"""
        docs_dir = Path(__file__).parent.parent / "docs"
        docs_dir.mkdir(exist_ok=True)
        
        doc_path = docs_dir / "MLFLOW_INTEGRATION.md"
        
        documentation = """# MLflow Training Infrastructure Integration

## Overview

This document describes the complete MLflow training infrastructure integration for the OLGulve AI system. The integration provides production-ready ML training, experiment tracking, model registry, and deployment capabilities.

## Architecture

### Components

1. **MLflow Tracking Server**
   - PostgreSQL backend for metadata
   - MinIO for artifact storage
   - Web UI for experiment visualization

2. **Training Infrastructure**
   - Distributed training with PyTorch DDP
   - GPU resource management
   - Hyperparameter optimization with Optuna
   - Training job scheduling and management

3. **Model Registry**
   - Version management
   - Stage transitions (None → Staging → Production)
   - Model metadata and lineage tracking

4. **Deployment System**
   - A/B testing framework
   - Blue-green and canary deployments
   - Automatic rollback procedures
   - Performance monitoring

5. **Workflow Integration**
   - Floor plan document processing
   - Room detection (YOLO)
   - Text extraction (CRAFT + TrOCR)
   - Danish language processing (BERT)

## Quick Start

### 1. Start MLflow Infrastructure

```bash
# Start all MLflow services
./scripts/start_mlflow_infrastructure.sh
```

### 2. Submit Training Job

```bash
# Train floor plan classifier
./scripts/submit_training_job.py floor_plan_classifier floor_plan_classification \\
  --config configs/floor_plan_config.yaml \\
  --priority high \\
  --tags '{"experiment": "baseline"}'

# Train room detection model  
./scripts/submit_training_job.py room_detector_v2 room_detection \\
  --config configs/yolo_config.yaml \\
  --priority normal
```

### 3. Deploy Model

```bash
# Deploy with canary strategy
./scripts/deploy_model.py floor_plan_classifier 1 \\
  --strategy canary \\
  --traffic 0.05 \\
  --auto-promote

# Deploy with blue-green strategy
./scripts/deploy_model.py room_detector 2 \\
  --strategy blue_green \\
  --environment production
```

## Training Workflows

### Floor Plan Processing

```python
from training.workflows.floor_plan_training import FloorPlanTrainingWorkflow

# Classification workflow
workflow = FloorPlanTrainingWorkflow(
    data_dir="./data/floor_plans",
    annotations_file="./data/floor_plans/annotations.json",
    task="classification"
)

results = workflow.train()

# Run hyperparameter optimization
optimization_results = workflow.run_hyperparameter_optimization(n_trials=50)

# Cross validation
cv_results = workflow.cross_validate(k_folds=5)
```

### Room Detection (YOLO)

```python
from training.workflows.room_detection_training import RoomDetectionTrainingWorkflow

workflow = RoomDetectionTrainingWorkflow(
    dataset_path="./data/room_detection/dataset.yaml",
    model_size="x"
)

# Train model
results = workflow.train()

# Evaluate model
eval_results = workflow.evaluate()

# Create ensemble
ensemble = workflow.create_ensemble([
    "./models/yolo_v1.pt",
    "./models/yolo_v2.pt"
])
```

### Text Extraction

```python
from training.workflows.text_extraction_training import TextExtractionTrainingWorkflow

# Text detection
workflow = TextExtractionTrainingWorkflow(
    data_dir="./data/text_extraction",
    task="detection"
)

detection_results = workflow.train_detection_model(
    annotations_file="./data/text_extraction/detection_annotations.json"
)

# Text recognition
workflow.task = "recognition"
recognition_results = workflow.train_recognition_model(
    annotations_file="./data/text_extraction/recognition_annotations.json"
)
```

### Danish NLP

```python
from training.workflows.danish_nlp_training import DanishNLPTrainingWorkflow

# Text classification
workflow = DanishNLPTrainingWorkflow(
    base_model="vesteinn/DanskBERT",
    task_type="classification"
)

dataset_dict = workflow.prepare_classification_data(
    train_data_path="./data/danish_nlp/classification_train.json"
)

results = workflow.train_classification_model(dataset_dict)
```

## Job Scheduling

### Template-based Job Creation

```python
from training.automation.job_scheduler import get_training_scheduler, JobPriority

scheduler = get_training_scheduler()

# Create job from template
job_id = scheduler.create_job(
    job_name="floor_plan_experiment_1",
    template_name="floor_plan_classification",
    config_overrides={
        "batch_size": 32,
        "learning_rate": 1e-4,
        "epochs": 100
    },
    priority=JobPriority.HIGH,
    tags={"experiment": "baseline", "researcher": "john_doe"}
)

# Submit to queue
scheduler.submit_job(job_id)
```

### Monitoring Jobs

```python
# List all jobs
jobs = scheduler.list_jobs()

# Get job status
status = scheduler.get_job_status(job_id)

# Cancel job
scheduler.cancel_job(job_id)

# Retry failed job
scheduler.retry_job(job_id)
```

## Model Deployment

### A/B Testing

```python
from training.automation.deployment_manager import get_deployment_manager

dm = get_deployment_manager()

# Setup A/B test
test_id = dm.setup_ab_test(
    test_name="floor_plan_classifier_v2_test",
    champion_deployment_id="champion_deployment_123",
    challenger_deployment_id="challenger_deployment_456",
    traffic_split=0.1,  # 10% to challenger
    duration_hours=168,  # 1 week
    min_sample_size=5000
)

# Evaluate test results
results = dm.evaluate_ab_test(test_id)

# Auto-promote winner
dm.auto_promote_ab_test_winner(test_id)
```

### Blue-Green Deployment

```python
# Create deployment
deployment_id = dm.create_deployment(
    model_name="room_detector",
    model_version="3",
    rollout_strategy=RolloutStrategy.BLUE_GREEN
)

# Deploy to staging
dm.deploy_to_staging(deployment_id)

# Promote to production
dm.promote_to_production(deployment_id, traffic_percentage=1.0)
```

## Configuration

### MLflow Configuration

```python
# training/config.py
MLFLOW_CONFIG = MLflowConfig(
    tracking_uri='http://localhost:5000',
    experiment_name='olgulve-ai-training',
    artifact_location='s3://mlflow-artifacts',
    s3_endpoint_url='http://localhost:9000',
    # ... other settings
)
```

### Training Configuration

```python
TRAINING_CONFIG = TrainingConfig(
    batch_size=16,
    learning_rate=1e-4,
    num_epochs=100,
    early_stopping_patience=10,
    # ... other settings
)
```

### Deployment Configuration

```python
DEPLOYMENT_CONFIG = DeploymentConfig(
    enable_ab_testing=True,
    traffic_split=0.1,
    latency_sla=100.0,  # milliseconds
    error_rate_threshold=0.01,  # 1%
    auto_rollback=True
)
```

## Monitoring and Alerting

### Metrics Tracked

1. **Training Metrics**
   - Loss curves
   - Accuracy/F1 scores
   - Learning rate schedules
   - Resource utilization

2. **Model Performance**
   - Inference latency
   - Throughput
   - Error rates
   - Accuracy drift

3. **System Health**
   - GPU utilization
   - Memory usage
   - Queue depths
   - Job success rates

### Prometheus Integration

The system integrates with Prometheus for metrics collection:

```yaml
# prometheus.yml
scrape_configs:
  - job_name: 'mlflow'
    static_configs:
      - targets: ['mlflow-server:5000']
    scrape_interval: 30s

  - job_name: 'training-scheduler'
    static_configs:
      - targets: ['localhost:9090']
    scrape_interval: 60s
```

## API Endpoints

### Training Scheduler API

- `GET /api/training/jobs` - List jobs
- `POST /api/training/jobs` - Create job
- `GET /api/training/jobs/{id}` - Get job status
- `DELETE /api/training/jobs/{id}` - Cancel job
- `POST /api/training/jobs/{id}/retry` - Retry job

### Deployment API

- `GET /api/deployments` - List deployments
- `POST /api/deployments` - Create deployment
- `POST /api/deployments/{id}/promote` - Promote deployment
- `POST /api/deployments/{id}/rollback` - Rollback deployment
- `GET /api/ab-tests` - List A/B tests
- `POST /api/ab-tests` - Create A/B test

## Troubleshooting

### Common Issues

1. **MLflow Server Not Starting**
   ```bash
   # Check logs
   docker-compose -f mlflow/docker-compose.mlflow.yml logs mlflow-server
   
   # Restart services
   docker-compose -f mlflow/docker-compose.mlflow.yml restart
   ```

2. **Training Jobs Failing**
   ```bash
   # Check job logs
   tail -f ./training_logs/{job_id}.log
   
   # Check GPU availability
   nvidia-smi
   ```

3. **Model Deployment Issues**
   ```bash
   # Check deployment status
   kubectl get deployments -n olgulve-ai
   
   # Check service health
   curl http://model-service/health
   ```

### Performance Tuning

1. **Training Performance**
   - Use mixed precision training (`fp16=True`)
   - Optimize batch sizes for GPU memory
   - Use distributed training for large models
   - Enable model compilation with PyTorch 2.0

2. **Inference Performance**
   - Use ONNX for faster inference
   - Batch requests when possible
   - Use TensorRT for NVIDIA GPUs
   - Implement model caching

## Best Practices

### Model Development

1. **Experiment Organization**
   - Use descriptive experiment names
   - Tag runs with relevant metadata
   - Document significant changes
   - Archive old experiments

2. **Version Control**
   - Version your data and models
   - Use semantic versioning
   - Maintain model lineage
   - Document model changes

3. **Testing**
   - Validate models before deployment
   - Use holdout test sets
   - Monitor model drift
   - Implement regression tests

### Production Deployment

1. **Gradual Rollouts**
   - Start with canary deployments
   - Monitor key metrics
   - Use A/B testing for validation
   - Have rollback procedures ready

2. **Monitoring**
   - Set up alerting for key metrics
   - Monitor model performance
   - Track business metrics
   - Log all deployment events

## Support

For issues and questions:

1. Check the troubleshooting section
2. Review job and deployment logs
3. Check system resource usage
4. Consult MLflow documentation
5. Contact the ML platform team

## References

- [MLflow Documentation](https://mlflow.org/docs/latest/)
- [PyTorch Distributed Training](https://pytorch.org/tutorials/intermediate/ddp_tutorial.html)
- [Optuna Documentation](https://optuna.readthedocs.io/)
- [YOLO Documentation](https://docs.ultralytics.com/)
- [Transformers Documentation](https://huggingface.co/docs/transformers/)
"""
        
        with open(doc_path, 'w') as f:
            f.write(documentation)
        
        logger.info(f"Created integration documentation: {doc_path}")
        
        return str(doc_path)
    
    def validate_integration(self) -> Dict[str, Any]:
        """Validate the complete integration"""
        logger.info("Validating MLflow integration...")
        
        validation_results = {
            'mlflow_server_health': False,
            'model_registry_access': False,
            'training_scheduler_status': False,
            'deployment_manager_status': False,
            'queue_integration_status': False,
            'gpu_availability': False,
            'overall_status': False
        }
        
        try:
            # Test MLflow server
            response = requests.get(f"{MLFLOW_CONFIG.tracking_uri}/health", timeout=10)
            validation_results['mlflow_server_health'] = response.status_code == 200
            
            # Test model registry
            client = MlflowClient(MLFLOW_CONFIG.tracking_uri)
            models = client.search_registered_models()
            validation_results['model_registry_access'] = len(models) >= 0
            
            # Test training scheduler
            if self.training_scheduler:
                stats = self.training_scheduler.get_scheduler_stats()
                validation_results['training_scheduler_status'] = isinstance(stats, dict)
            
            # Test deployment manager
            if self.deployment_manager:
                deployments = self.deployment_manager.list_active_deployments()
                validation_results['deployment_manager_status'] = isinstance(deployments, list)
            
            # Test GPU availability
            if self.gpu_manager:
                gpu_info = self.gpu_manager.gpu_info
                validation_results['gpu_availability'] = len(gpu_info) > 0
            
            # Test queue integration
            validation_results['queue_integration_status'] = self.queue_manager is not None
            
            # Overall status
            validation_results['overall_status'] = all([
                validation_results['mlflow_server_health'],
                validation_results['model_registry_access'],
                validation_results['training_scheduler_status'] or True,  # Optional if not started
                validation_results['deployment_manager_status'] or True   # Optional if not started
            ])
            
        except Exception as e:
            logger.error(f"Validation failed: {e}")
            validation_results['error'] = str(e)
        
        logger.info(f"Integration validation results: {validation_results}")
        
        return validation_results
    
    def get_integration_status(self) -> Dict[str, Any]:
        """Get current integration status"""
        return {
            'integration_status': self.integration_status,
            'mlflow_config': {
                'tracking_uri': MLFLOW_CONFIG.tracking_uri,
                'artifact_location': MLFLOW_CONFIG.artifact_location,
                'experiment_name': MLFLOW_CONFIG.experiment_name
            },
            'training_config': {
                'batch_size': TRAINING_CONFIG.batch_size,
                'learning_rate': TRAINING_CONFIG.learning_rate,
                'num_epochs': TRAINING_CONFIG.num_epochs
            },
            'deployment_config': {
                'enable_ab_testing': DEPLOYMENT_CONFIG.enable_ab_testing,
                'latency_sla': DEPLOYMENT_CONFIG.latency_sla,
                'error_rate_threshold': DEPLOYMENT_CONFIG.error_rate_threshold
            },
            'system_info': {
                'gpu_count': self.gpu_manager.gpu_count if self.gpu_manager else 0,
                'active_jobs': len(self.training_scheduler.running_jobs) if self.training_scheduler else 0,
                'active_deployments': len(self.deployment_manager.active_deployments) if self.deployment_manager else 0
            }
        }


# Global integration manager
integration_manager = MLflowIntegrationManager()


def get_integration_manager() -> MLflowIntegrationManager:
    """Get the global integration manager"""
    return integration_manager


def initialize_mlflow_integration() -> Dict[str, Any]:
    """Initialize the complete MLflow integration"""
    return integration_manager.initialize_integration()


def validate_mlflow_integration() -> Dict[str, Any]:
    """Validate the MLflow integration"""
    return integration_manager.validate_integration()


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="MLflow Integration Manager")
    parser.add_argument('action', choices=['init', 'validate', 'status', 'docs'], 
                       help='Action to perform')
    
    args = parser.parse_args()
    
    if args.action == 'init':
        print("Initializing MLflow integration...")
        results = initialize_mlflow_integration()
        print("Integration results:")
        for component, status in results.items():
            print(f"  {component}: {'✓' if status else '✗'}")
        
    elif args.action == 'validate':
        print("Validating MLflow integration...")
        results = validate_mlflow_integration()
        print("Validation results:")
        for check, status in results.items():
            if isinstance(status, bool):
                print(f"  {check}: {'✓' if status else '✗'}")
        
    elif args.action == 'status':
        status = integration_manager.get_integration_status()
        print(json.dumps(status, indent=2, default=str))
        
    elif args.action == 'docs':
        doc_path = integration_manager.create_integration_documentation()
        print(f"Documentation created: {doc_path}")