"""
MLflow Training Manager

Centralized MLflow management for experiment tracking, model registry,
and artifact storage with production-ready error handling.
"""

import os
import logging
import time
from typing import Dict, Any, Optional, List, Union, Callable
from pathlib import Path
from contextlib import contextmanager
import json
import pickle
from datetime import datetime

import mlflow
import mlflow.pytorch
import mlflow.sklearn
from mlflow.tracking import MlflowClient
from mlflow.entities import Run, Experiment
from mlflow.exceptions import MlflowException

import torch
import torch.nn as nn
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

from .config import MLFLOW_CONFIG, TRAINING_CONFIG, DEPLOYMENT_CONFIG


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class MLflowManager:
    """
    Comprehensive MLflow management for model training, tracking, and deployment
    
    Features:
    - Experiment and run management
    - Model registry operations
    - Artifact logging and retrieval
    - Metric and parameter tracking
    - A/B testing support
    - Model deployment automation
    """
    
    def __init__(self, 
                 tracking_uri: Optional[str] = None,
                 experiment_name: Optional[str] = None,
                 enable_autolog: bool = True):
        """
        Initialize MLflow manager
        
        Args:
            tracking_uri: MLflow tracking server URI
            experiment_name: Default experiment name
            enable_autolog: Enable automatic logging
        """
        self.tracking_uri = tracking_uri or MLFLOW_CONFIG.tracking_uri
        self.experiment_name = experiment_name or MLFLOW_CONFIG.experiment_name
        self.client = None
        self.current_run = None
        self.experiment_id = None
        
        # Initialize MLflow
        self._setup_mlflow()
        
        if enable_autolog:
            self._enable_autologging()
        
        # Setup experiment
        self._setup_experiment()
    
    def _setup_mlflow(self):
        """Setup MLflow tracking and client"""
        try:
            # Set MLflow tracking URI
            mlflow.set_tracking_uri(self.tracking_uri)
            
            # Configure S3 for MinIO
            os.environ['MLFLOW_S3_ENDPOINT_URL'] = MLFLOW_CONFIG.s3_endpoint_url
            os.environ['AWS_ACCESS_KEY_ID'] = MLFLOW_CONFIG.aws_access_key_id
            os.environ['AWS_SECRET_ACCESS_KEY'] = MLFLOW_CONFIG.aws_secret_access_key
            
            if MLFLOW_CONFIG.s3_ignore_tls:
                os.environ['MLFLOW_S3_IGNORE_TLS'] = 'true'
            
            # Initialize client
            self.client = MlflowClient(tracking_uri=self.tracking_uri)
            
            # Test connection
            self._test_connection()
            
            logger.info(f"MLflow initialized successfully with tracking URI: {self.tracking_uri}")
            
        except Exception as e:
            logger.error(f"Failed to setup MLflow: {e}")
            raise MLflowException(f"MLflow setup failed: {e}")
    
    def _test_connection(self):
        """Test MLflow server connection"""
        try:
            # Try to list experiments (this will fail if server is down)
            experiments = self.client.search_experiments()
            logger.info(f"MLflow connection test successful. Found {len(experiments)} experiments.")
        except Exception as e:
            logger.error(f"MLflow connection test failed: {e}")
            raise
    
    def _enable_autologging(self):
        """Enable automatic logging for supported frameworks"""
        try:
            # PyTorch autologging
            mlflow.pytorch.autolog(
                log_models=MLFLOW_CONFIG.auto_log_models,
                log_model_signatures=MLFLOW_CONFIG.log_model_signatures,
                log_input_examples=MLFLOW_CONFIG.log_input_examples
            )
            
            # Sklearn autologging
            mlflow.sklearn.autolog(
                log_models=MLFLOW_CONFIG.auto_log_models,
                log_model_signatures=MLFLOW_CONFIG.log_model_signatures,
                log_input_examples=MLFLOW_CONFIG.log_input_examples
            )
            
            logger.info("MLflow autologging enabled")
            
        except Exception as e:
            logger.warning(f"Failed to enable autologging: {e}")
    
    def _setup_experiment(self):
        """Setup MLflow experiment"""
        try:
            # Check if experiment exists
            try:
                experiment = self.client.get_experiment_by_name(self.experiment_name)
                self.experiment_id = experiment.experiment_id
                logger.info(f"Using existing experiment: {self.experiment_name} (ID: {self.experiment_id})")
            except:
                # Create new experiment
                self.experiment_id = self.client.create_experiment(
                    name=self.experiment_name,
                    artifact_location=MLFLOW_CONFIG.artifact_location,
                    tags=MLFLOW_CONFIG.run_tags
                )
                logger.info(f"Created new experiment: {self.experiment_name} (ID: {self.experiment_id})")
            
            # Set active experiment
            mlflow.set_experiment(self.experiment_name)
            
        except Exception as e:
            logger.error(f"Failed to setup experiment: {e}")
            raise
    
    @contextmanager
    def start_run(self, 
                  run_name: Optional[str] = None,
                  tags: Optional[Dict[str, str]] = None,
                  nested: bool = False):
        """
        Context manager for MLflow runs
        
        Args:
            run_name: Name for the run
            tags: Additional tags for the run
            nested: Whether this is a nested run
        """
        # Prepare run tags
        run_tags = MLFLOW_CONFIG.run_tags.copy()
        if tags:
            run_tags.update(tags)
        
        # Add timestamp and run name
        run_tags['start_time'] = datetime.now().isoformat()
        if run_name:
            run_tags['run_name'] = run_name
        
        try:
            # Start MLflow run
            run = mlflow.start_run(
                run_name=run_name,
                experiment_id=self.experiment_id,
                tags=run_tags,
                nested=nested
            )
            
            self.current_run = run
            logger.info(f"Started MLflow run: {run.info.run_id}")
            
            yield run
            
        except Exception as e:
            logger.error(f"Error in MLflow run: {e}")
            # Log the error as a run parameter
            try:
                mlflow.log_param("error", str(e))
                mlflow.set_tag("status", "failed")
            except:
                pass
            raise
        
        finally:
            # End the run
            try:
                mlflow.set_tag("end_time", datetime.now().isoformat())
                mlflow.set_tag("status", "completed")
                mlflow.end_run()
                logger.info(f"Ended MLflow run: {run.info.run_id}")
            except Exception as e:
                logger.error(f"Error ending MLflow run: {e}")
            
            self.current_run = None
    
    def log_params(self, params: Dict[str, Any]):
        """Log parameters to MLflow"""
        try:
            for key, value in params.items():
                mlflow.log_param(key, value)
        except Exception as e:
            logger.error(f"Failed to log parameters: {e}")
    
    def log_metrics(self, metrics: Dict[str, float], step: Optional[int] = None):
        """Log metrics to MLflow"""
        try:
            for key, value in metrics.items():
                mlflow.log_metric(key, value, step=step)
        except Exception as e:
            logger.error(f"Failed to log metrics: {e}")
    
    def log_artifacts(self, local_dir: str, artifact_path: Optional[str] = None):
        """Log artifacts to MLflow"""
        try:
            mlflow.log_artifacts(local_dir, artifact_path)
            logger.info(f"Logged artifacts from {local_dir}")
        except Exception as e:
            logger.error(f"Failed to log artifacts: {e}")
    
    def log_model(self, 
                  model: nn.Module,
                  model_name: str,
                  signature: Optional[mlflow.types.Schema] = None,
                  input_example: Optional[Any] = None,
                  conda_env: Optional[Dict] = None,
                  **kwargs):
        """
        Log PyTorch model to MLflow
        
        Args:
            model: PyTorch model to log
            model_name: Name for the model artifact
            signature: Model signature
            input_example: Input example for the model
            conda_env: Conda environment for the model
        """
        try:
            mlflow.pytorch.log_model(
                pytorch_model=model,
                artifact_path=model_name,
                signature=signature,
                input_example=input_example,
                conda_env=conda_env,
                **kwargs
            )
            logger.info(f"Logged PyTorch model: {model_name}")
        except Exception as e:
            logger.error(f"Failed to log model: {e}")
    
    def register_model(self, 
                       model_name: str,
                       model_version: Optional[str] = None,
                       stage: str = "None",
                       description: Optional[str] = None,
                       tags: Optional[Dict[str, str]] = None) -> str:
        """
        Register model in MLflow Model Registry
        
        Args:
            model_name: Name of the model
            model_version: Version of the model
            stage: Stage to assign (None, Staging, Production, Archived)
            description: Model description
            tags: Model tags
        
        Returns:
            Model version string
        """
        try:
            if not self.current_run:
                raise ValueError("No active run. Start a run before registering model.")
            
            # Register model
            model_uri = f"runs:/{self.current_run.info.run_id}/{model_name}"
            
            registered_model = mlflow.register_model(
                model_uri=model_uri,
                name=model_name,
                tags=tags
            )
            
            version = registered_model.version
            
            # Update model version details
            if description:
                self.client.update_model_version(
                    name=model_name,
                    version=version,
                    description=description
                )
            
            # Transition to specified stage
            if stage != "None":
                self.client.transition_model_version_stage(
                    name=model_name,
                    version=version,
                    stage=stage
                )
            
            logger.info(f"Registered model {model_name} version {version} in stage {stage}")
            return version
            
        except Exception as e:
            logger.error(f"Failed to register model: {e}")
            raise
    
    def load_model(self, 
                   model_name: str, 
                   version: Optional[str] = None,
                   stage: Optional[str] = None) -> nn.Module:
        """
        Load model from MLflow Model Registry
        
        Args:
            model_name: Name of the model
            version: Specific version to load
            stage: Stage to load from (if version not specified)
        
        Returns:
            Loaded PyTorch model
        """
        try:
            if version:
                model_uri = f"models:/{model_name}/{version}"
            elif stage:
                model_uri = f"models:/{model_name}/{stage}"
            else:
                model_uri = f"models:/{model_name}/latest"
            
            model = mlflow.pytorch.load_model(model_uri)
            logger.info(f"Loaded model {model_name} from {model_uri}")
            return model
            
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise
    
    def compare_models(self, 
                       model_names: List[str],
                       metrics: List[str],
                       stage: str = "Production") -> pd.DataFrame:
        """
        Compare multiple models by metrics
        
        Args:
            model_names: List of model names to compare
            metrics: List of metrics to compare
            stage: Model stage to compare
        
        Returns:
            Comparison DataFrame
        """
        try:
            comparison_data = []
            
            for model_name in model_names:
                try:
                    # Get model version in specified stage
                    model_versions = self.client.get_latest_versions(
                        name=model_name,
                        stages=[stage]
                    )
                    
                    if not model_versions:
                        logger.warning(f"No model found for {model_name} in stage {stage}")
                        continue
                    
                    model_version = model_versions[0]
                    run_id = model_version.run_id
                    
                    # Get run data
                    run = self.client.get_run(run_id)
                    
                    # Extract metrics
                    model_data = {
                        'model_name': model_name,
                        'version': model_version.version,
                        'stage': stage,
                        'run_id': run_id
                    }
                    
                    for metric in metrics:
                        model_data[metric] = run.data.metrics.get(metric, np.nan)
                    
                    comparison_data.append(model_data)
                    
                except Exception as e:
                    logger.error(f"Failed to get data for model {model_name}: {e}")
                    continue
            
            df = pd.DataFrame(comparison_data)
            logger.info(f"Generated model comparison for {len(comparison_data)} models")
            return df
            
        except Exception as e:
            logger.error(f"Failed to compare models: {e}")
            raise
    
    def setup_ab_testing(self, 
                         champion_model: str,
                         challenger_model: str,
                         traffic_split: float = 0.1) -> Dict[str, Any]:
        """
        Setup A/B testing between champion and challenger models
        
        Args:
            champion_model: Name of the champion model
            challenger_model: Name of the challenger model
            traffic_split: Fraction of traffic to send to challenger
        
        Returns:
            A/B testing configuration
        """
        try:
            # Create model aliases for A/B testing
            champion_version = self.client.get_latest_versions(
                name=champion_model,
                stages=["Production"]
            )[0]
            
            challenger_version = self.client.get_latest_versions(
                name=challenger_model,
                stages=["Staging"]
            )[0]
            
            # Set aliases
            self.client.set_registered_model_alias(
                name=champion_model,
                alias=DEPLOYMENT_CONFIG.champion_model_alias,
                version=champion_version.version
            )
            
            self.client.set_registered_model_alias(
                name=challenger_model,
                alias=DEPLOYMENT_CONFIG.challenger_model_alias,
                version=challenger_version.version
            )
            
            ab_config = {
                'champion_model': champion_model,
                'champion_version': champion_version.version,
                'challenger_model': challenger_model,
                'challenger_version': challenger_version.version,
                'traffic_split': traffic_split,
                'start_time': datetime.now().isoformat()
            }
            
            # Log A/B testing configuration
            with self.start_run(run_name=f"ab_test_{champion_model}_vs_{challenger_model}"):
                self.log_params(ab_config)
                mlflow.set_tag("experiment_type", "ab_test")
            
            logger.info(f"A/B testing setup complete: {champion_model} vs {challenger_model}")
            return ab_config
            
        except Exception as e:
            logger.error(f"Failed to setup A/B testing: {e}")
            raise
    
    def evaluate_ab_test(self, 
                         ab_config: Dict[str, Any],
                         champion_metrics: Dict[str, float],
                         challenger_metrics: Dict[str, float]) -> Dict[str, Any]:
        """
        Evaluate A/B test results and determine winner
        
        Args:
            ab_config: A/B testing configuration
            champion_metrics: Champion model metrics
            challenger_metrics: Challenger model metrics
        
        Returns:
            Evaluation results with winner determination
        """
        try:
            # Calculate improvement
            improvements = {}
            for metric in champion_metrics.keys():
                if metric in challenger_metrics:
                    champion_val = champion_metrics[metric]
                    challenger_val = challenger_metrics[metric]
                    
                    if champion_val != 0:
                        improvement = (challenger_val - champion_val) / champion_val * 100
                        improvements[f"{metric}_improvement"] = improvement
            
            # Determine winner based on key metrics
            winner = self._determine_winner(champion_metrics, challenger_metrics)
            
            evaluation = {
                'ab_config': ab_config,
                'champion_metrics': champion_metrics,
                'challenger_metrics': challenger_metrics,
                'improvements': improvements,
                'winner': winner,
                'evaluation_time': datetime.now().isoformat()
            }
            
            # Log evaluation results
            with self.start_run(run_name=f"ab_test_evaluation_{ab_config['champion_model']}_vs_{ab_config['challenger_model']}"):
                self.log_params(evaluation)
                self.log_metrics(champion_metrics)
                self.log_metrics({f"challenger_{k}": v for k, v in challenger_metrics.items()})
                self.log_metrics(improvements)
                mlflow.set_tag("experiment_type", "ab_test_evaluation")
                mlflow.set_tag("winner", winner)
            
            logger.info(f"A/B test evaluation complete. Winner: {winner}")
            return evaluation
            
        except Exception as e:
            logger.error(f"Failed to evaluate A/B test: {e}")
            raise
    
    def _determine_winner(self, 
                         champion_metrics: Dict[str, float],
                         challenger_metrics: Dict[str, float]) -> str:
        """Determine winner based on key metrics"""
        # Define key metrics and their importance (higher is better unless specified)
        key_metrics = {
            'accuracy': {'weight': 0.3, 'higher_is_better': True},
            'f1_score': {'weight': 0.3, 'higher_is_better': True},
            'latency': {'weight': 0.2, 'higher_is_better': False},
            'error_rate': {'weight': 0.2, 'higher_is_better': False}
        }
        
        champion_score = 0
        challenger_score = 0
        
        for metric, config in key_metrics.items():
            if metric in champion_metrics and metric in challenger_metrics:
                champion_val = champion_metrics[metric]
                challenger_val = challenger_metrics[metric]
                
                if config['higher_is_better']:
                    if challenger_val > champion_val:
                        challenger_score += config['weight']
                    else:
                        champion_score += config['weight']
                else:
                    if challenger_val < champion_val:
                        challenger_score += config['weight']
                    else:
                        champion_score += config['weight']
        
        return "challenger" if challenger_score > champion_score else "champion"
    
    def cleanup_old_runs(self, days: int = 30):
        """
        Cleanup old MLflow runs
        
        Args:
            days: Keep runs newer than this many days
        """
        try:
            from datetime import timedelta
            
            cutoff_time = int((datetime.now() - timedelta(days=days)).timestamp() * 1000)
            
            experiments = self.client.search_experiments()
            deleted_count = 0
            
            for experiment in experiments:
                runs = self.client.search_runs(
                    experiment_ids=[experiment.experiment_id],
                    filter_string=f"attribute.start_time < {cutoff_time}"
                )
                
                for run in runs:
                    try:
                        self.client.delete_run(run.info.run_id)
                        deleted_count += 1
                    except Exception as e:
                        logger.warning(f"Failed to delete run {run.info.run_id}: {e}")
            
            logger.info(f"Cleaned up {deleted_count} old runs")
            
        except Exception as e:
            logger.error(f"Failed to cleanup old runs: {e}")
    
    def get_experiment_summary(self, experiment_name: Optional[str] = None) -> Dict[str, Any]:
        """Get summary of experiment runs and metrics"""
        try:
            experiment_name = experiment_name or self.experiment_name
            experiment = self.client.get_experiment_by_name(experiment_name)
            
            runs = self.client.search_runs(
                experiment_ids=[experiment.experiment_id],
                order_by=["attribute.start_time DESC"]
            )
            
            if not runs:
                return {"message": "No runs found in experiment"}
            
            # Calculate summary statistics
            summary = {
                'experiment_name': experiment_name,
                'total_runs': len(runs),
                'successful_runs': len([r for r in runs if r.info.status == 'FINISHED']),
                'failed_runs': len([r for r in runs if r.info.status == 'FAILED']),
                'latest_run': runs[0].info.start_time if runs else None,
                'metrics_summary': self._calculate_metrics_summary(runs)
            }
            
            return summary
            
        except Exception as e:
            logger.error(f"Failed to get experiment summary: {e}")
            return {"error": str(e)}
    
    def _calculate_metrics_summary(self, runs: List[Run]) -> Dict[str, Any]:
        """Calculate summary statistics for metrics across runs"""
        metrics_data = {}
        
        for run in runs:
            if run.info.status == 'FINISHED':
                for metric_name, metric_value in run.data.metrics.items():
                    if metric_name not in metrics_data:
                        metrics_data[metric_name] = []
                    metrics_data[metric_name].append(metric_value)
        
        summary = {}
        for metric_name, values in metrics_data.items():
            if values:
                summary[metric_name] = {
                    'mean': np.mean(values),
                    'std': np.std(values),
                    'min': np.min(values),
                    'max': np.max(values),
                    'count': len(values)
                }
        
        return summary


# Global MLflow manager instance
mlflow_manager = MLflowManager()


def get_mlflow_manager() -> MLflowManager:
    """Get the global MLflow manager instance"""
    return mlflow_manager