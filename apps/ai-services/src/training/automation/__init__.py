"""
Training Automation Package

Provides automation scripts and tools for:
- Training job submission and management
- Model evaluation pipelines
- Continuous training workflows
- A/B testing and deployment
- Model monitoring and maintenance
"""

from .job_scheduler import TrainingJobScheduler
from .model_evaluator import ModelEvaluator
from .deployment_manager import DeploymentManager
from .monitoring import ModelMonitor

__all__ = [
    'TrainingJobScheduler',
    'ModelEvaluator',
    'DeploymentManager',
    'ModelMonitor'
]