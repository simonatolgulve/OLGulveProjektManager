"""
Deployment Manager for A/B Testing and Model Rollouts

Production-ready deployment system with A/B testing, gradual rollouts,
automatic rollback procedures, and comprehensive monitoring.
"""

import os
import logging
import json
import time
from typing import Dict, Any, Optional, List, Union, Tuple
from pathlib import Path
from datetime import datetime, timedelta
from enum import Enum
from dataclasses import dataclass, asdict
import threading
import requests
import yaml

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score

import mlflow
from mlflow.tracking import MlflowClient

from ..config import DEPLOYMENT_CONFIG, MLFLOW_CONFIG
from ..mlflow_manager import MLflowManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class DeploymentStatus(Enum):
    """Deployment status enum"""
    PENDING = "pending"
    STAGING = "staging"
    CANARY = "canary"
    PRODUCTION = "production"
    ROLLBACK = "rollback"
    FAILED = "failed"
    RETIRED = "retired"


class RolloutStrategy(Enum):
    """Rollout strategy enum"""
    BLUE_GREEN = "blue_green"
    CANARY = "canary"
    GRADUAL = "gradual"
    IMMEDIATE = "immediate"


@dataclass
class ModelDeployment:
    """Model deployment specification"""
    deployment_id: str
    model_name: str
    model_version: str
    model_stage: str
    deployment_status: DeploymentStatus
    rollout_strategy: RolloutStrategy
    traffic_percentage: float
    created_at: datetime
    deployed_at: Optional[datetime] = None
    target_environment: str = "production"
    health_check_url: Optional[str] = None
    rollback_deployment_id: Optional[str] = None
    performance_metrics: Optional[Dict[str, float]] = None
    error_rate: float = 0.0
    latency_p95: float = 0.0
    throughput: float = 0.0
    tags: Optional[Dict[str, str]] = None


@dataclass
class ABTest:
    """A/B test specification"""
    test_id: str
    test_name: str
    champion_deployment_id: str
    challenger_deployment_id: str
    traffic_split: float  # Fraction of traffic to challenger
    start_time: datetime
    end_time: Optional[datetime] = None
    status: str = "running"
    sample_size: int = 0
    champion_metrics: Optional[Dict[str, float]] = None
    challenger_metrics: Optional[Dict[str, float]] = None
    statistical_significance: Optional[bool] = None
    confidence_level: float = 0.95
    min_sample_size: int = 1000
    winner: Optional[str] = None
    tags: Optional[Dict[str, str]] = None


class DeploymentManager:
    """
    Production deployment manager with A/B testing capabilities
    
    Features:
    - Blue-green deployments
    - Canary releases
    - Gradual traffic shifting
    - A/B testing framework
    - Automatic rollback procedures
    - Performance monitoring
    - Statistical significance testing
    """
    
    def __init__(self,
                 mlflow_tracking_uri: Optional[str] = None,
                 deployment_namespace: str = "olgulve-ai"):
        """
        Initialize deployment manager
        
        Args:
            mlflow_tracking_uri: MLflow tracking server URI
            deployment_namespace: Kubernetes namespace for deployments
        """
        self.deployment_namespace = deployment_namespace
        
        # Initialize MLflow
        self.mlflow_manager = MLflowManager(
            tracking_uri=mlflow_tracking_uri,
            experiment_name="model_deployments"
        )
        self.mlflow_client = MlflowClient(tracking_uri=mlflow_tracking_uri)
        
        # Deployment tracking
        self.active_deployments: Dict[str, ModelDeployment] = {}
        self.active_ab_tests: Dict[str, ABTest] = {}
        
        # Monitoring
        self.monitoring_thread = None
        self.monitoring_active = False
        
        logger.info(f"Initialized DeploymentManager for namespace: {deployment_namespace}")
    
    def create_deployment(self,
                         model_name: str,
                         model_version: str,
                         rollout_strategy: RolloutStrategy = RolloutStrategy.GRADUAL,
                         initial_traffic: float = 0.1,
                         target_environment: str = "production",
                         tags: Optional[Dict[str, str]] = None) -> str:
        """
        Create a new model deployment
        
        Args:
            model_name: Name of the model to deploy
            model_version: Version of the model
            rollout_strategy: Deployment rollout strategy
            initial_traffic: Initial traffic percentage (0.0 to 1.0)
            target_environment: Target deployment environment
            tags: Deployment tags
            
        Returns:
            Deployment ID
        """
        # Generate deployment ID
        deployment_id = f"{model_name}_v{model_version}_{int(time.time())}"
        
        # Get model from MLflow
        try:
            model_info = self.mlflow_client.get_model_version(model_name, model_version)
            model_stage = model_info.current_stage
        except Exception as e:
            logger.error(f"Failed to get model info: {e}")
            model_stage = "None"
        
        # Create deployment specification
        deployment = ModelDeployment(
            deployment_id=deployment_id,
            model_name=model_name,
            model_version=model_version,
            model_stage=model_stage,
            deployment_status=DeploymentStatus.PENDING,
            rollout_strategy=rollout_strategy,
            traffic_percentage=initial_traffic,
            created_at=datetime.now(),
            target_environment=target_environment,
            tags=tags or {}
        )
        
        # Store deployment
        self.active_deployments[deployment_id] = deployment
        
        with self.mlflow_manager.start_run(run_name=f"deployment_{deployment_id}"):
            # Log deployment parameters
            self.mlflow_manager.log_params({
                'deployment_id': deployment_id,
                'model_name': model_name,
                'model_version': model_version,
                'rollout_strategy': rollout_strategy.value,
                'initial_traffic': initial_traffic,
                'target_environment': target_environment
            })
            
            # Set deployment tags
            for key, value in (tags or {}).items():
                mlflow.set_tag(key, value)
        
        logger.info(f"Created deployment: {deployment_id}")
        
        return deployment_id
    
    def deploy_to_staging(self, deployment_id: str) -> bool:
        """
        Deploy model to staging environment
        
        Args:
            deployment_id: Deployment ID
            
        Returns:
            Success status
        """
        deployment = self.active_deployments.get(deployment_id)
        if not deployment:
            logger.error(f"Deployment not found: {deployment_id}")
            return False
        
        try:
            # Deploy to staging
            success = self._deploy_model_to_environment(deployment, "staging")
            
            if success:
                deployment.deployment_status = DeploymentStatus.STAGING
                deployment.deployed_at = datetime.now()
                
                # Log deployment event
                with self.mlflow_manager.start_run(run_name=f"staging_deployment_{deployment_id}"):
                    self.mlflow_manager.log_metrics({
                        'deployment_timestamp': time.time(),
                        'staging_success': 1.0
                    })
                
                logger.info(f"Successfully deployed to staging: {deployment_id}")
            else:
                deployment.deployment_status = DeploymentStatus.FAILED
                logger.error(f"Failed to deploy to staging: {deployment_id}")
            
            return success
            
        except Exception as e:
            logger.error(f"Error deploying to staging: {e}")
            deployment.deployment_status = DeploymentStatus.FAILED
            return False
    
    def start_canary_deployment(self, deployment_id: str, canary_traffic: float = 0.05) -> bool:
        """
        Start canary deployment
        
        Args:
            deployment_id: Deployment ID
            canary_traffic: Fraction of traffic to route to canary
            
        Returns:
            Success status
        """
        deployment = self.active_deployments.get(deployment_id)
        if not deployment:
            logger.error(f"Deployment not found: {deployment_id}")
            return False
        
        if deployment.deployment_status != DeploymentStatus.STAGING:
            logger.error(f"Deployment must be in staging before canary: {deployment_id}")
            return False
        
        try:
            # Start canary deployment
            success = self._start_canary_release(deployment, canary_traffic)
            
            if success:
                deployment.deployment_status = DeploymentStatus.CANARY
                deployment.traffic_percentage = canary_traffic
                
                # Log canary start
                with self.mlflow_manager.start_run(run_name=f"canary_start_{deployment_id}"):
                    self.mlflow_manager.log_metrics({
                        'canary_start_timestamp': time.time(),
                        'canary_traffic': canary_traffic
                    })
                
                logger.info(f"Started canary deployment: {deployment_id} ({canary_traffic * 100:.1f}% traffic)")
            else:
                logger.error(f"Failed to start canary deployment: {deployment_id}")
            
            return success
            
        except Exception as e:
            logger.error(f"Error starting canary deployment: {e}")
            return False
    
    def promote_to_production(self, deployment_id: str, traffic_percentage: float = 1.0) -> bool:
        """
        Promote deployment to full production
        
        Args:
            deployment_id: Deployment ID
            traffic_percentage: Final traffic percentage
            
        Returns:
            Success status
        """
        deployment = self.active_deployments.get(deployment_id)
        if not deployment:
            logger.error(f"Deployment not found: {deployment_id}")
            return False
        
        # Validate deployment health before promotion
        if not self._validate_deployment_health(deployment):
            logger.error(f"Deployment failed health checks: {deployment_id}")
            return False
        
        try:
            # Promote to production
            success = self._promote_to_production(deployment, traffic_percentage)
            
            if success:
                deployment.deployment_status = DeploymentStatus.PRODUCTION
                deployment.traffic_percentage = traffic_percentage
                
                # Update model stage in MLflow
                self.mlflow_client.transition_model_version_stage(
                    name=deployment.model_name,
                    version=deployment.model_version,
                    stage="Production"
                )
                
                # Log production promotion
                with self.mlflow_manager.start_run(run_name=f"production_promotion_{deployment_id}"):
                    self.mlflow_manager.log_metrics({
                        'promotion_timestamp': time.time(),
                        'production_traffic': traffic_percentage,
                        'promotion_success': 1.0
                    })
                
                logger.info(f"Promoted to production: {deployment_id} ({traffic_percentage * 100:.1f}% traffic)")
            else:
                logger.error(f"Failed to promote to production: {deployment_id}")
            
            return success
            
        except Exception as e:
            logger.error(f"Error promoting to production: {e}")
            return False
    
    def setup_ab_test(self,
                      test_name: str,
                      champion_deployment_id: str,
                      challenger_deployment_id: str,
                      traffic_split: float = 0.5,
                      duration_hours: int = 168,  # 1 week
                      min_sample_size: int = 1000,
                      confidence_level: float = 0.95) -> str:
        """
        Setup A/B test between two deployments
        
        Args:
            test_name: Name of the A/B test
            champion_deployment_id: Current production deployment
            challenger_deployment_id: New deployment to test
            traffic_split: Fraction of traffic to send to challenger
            duration_hours: Maximum duration of test in hours
            min_sample_size: Minimum sample size for statistical significance
            confidence_level: Statistical confidence level
            
        Returns:
            A/B test ID
        """
        # Validate deployments
        champion = self.active_deployments.get(champion_deployment_id)
        challenger = self.active_deployments.get(challenger_deployment_id)
        
        if not champion or not challenger:
            raise ValueError("Both champion and challenger deployments must exist")
        
        # Generate test ID
        test_id = f"ab_test_{int(time.time())}_{hash(test_name) % 10000:04d}"
        
        # Create A/B test
        ab_test = ABTest(
            test_id=test_id,
            test_name=test_name,
            champion_deployment_id=champion_deployment_id,
            challenger_deployment_id=challenger_deployment_id,
            traffic_split=traffic_split,
            start_time=datetime.now(),
            end_time=datetime.now() + timedelta(hours=duration_hours),
            min_sample_size=min_sample_size,
            confidence_level=confidence_level,
            tags={'test_type': 'ab_test', 'automated': 'true'}
        )
        
        # Store A/B test
        self.active_ab_tests[test_id] = ab_test
        
        # Configure traffic routing for A/B test
        success = self._configure_ab_test_routing(ab_test)
        
        if success:
            # Log A/B test start
            with self.mlflow_manager.start_run(run_name=f"ab_test_{test_id}"):
                self.mlflow_manager.log_params({
                    'test_id': test_id,
                    'test_name': test_name,
                    'champion_deployment': champion_deployment_id,
                    'challenger_deployment': challenger_deployment_id,
                    'traffic_split': traffic_split,
                    'duration_hours': duration_hours,
                    'min_sample_size': min_sample_size,
                    'confidence_level': confidence_level
                })
            
            logger.info(f"Started A/B test: {test_id} ({test_name})")
        else:
            # Remove from active tests if setup failed
            del self.active_ab_tests[test_id]
            raise RuntimeError(f"Failed to setup A/B test routing: {test_id}")
        
        return test_id
    
    def evaluate_ab_test(self, test_id: str) -> Dict[str, Any]:
        """
        Evaluate A/B test results
        
        Args:
            test_id: A/B test ID
            
        Returns:
            Evaluation results
        """
        ab_test = self.active_ab_tests.get(test_id)
        if not ab_test:
            raise ValueError(f"A/B test not found: {test_id}")
        
        # Collect metrics from both deployments
        champion_metrics = self._collect_deployment_metrics(ab_test.champion_deployment_id)
        challenger_metrics = self._collect_deployment_metrics(ab_test.challenger_deployment_id)
        
        # Update A/B test with metrics
        ab_test.champion_metrics = champion_metrics
        ab_test.challenger_metrics = challenger_metrics
        ab_test.sample_size = champion_metrics.get('request_count', 0) + challenger_metrics.get('request_count', 0)
        
        # Perform statistical analysis
        results = self._perform_statistical_analysis(ab_test)
        
        # Log evaluation results
        with self.mlflow_manager.start_run(run_name=f"ab_test_evaluation_{test_id}"):
            self.mlflow_manager.log_metrics({
                'sample_size': ab_test.sample_size,
                'champion_accuracy': champion_metrics.get('accuracy', 0),
                'challenger_accuracy': challenger_metrics.get('accuracy', 0),
                'champion_latency': champion_metrics.get('latency_p95', 0),
                'challenger_latency': challenger_metrics.get('latency_p95', 0),
                'statistical_significance': float(results.get('significant', False)),
                'confidence_level': ab_test.confidence_level
            })
            
            if results.get('winner'):
                mlflow.set_tag('winner', results['winner'])
        
        logger.info(f"Evaluated A/B test {test_id}: {results}")
        
        return results
    
    def auto_promote_ab_test_winner(self, test_id: str) -> bool:
        """
        Automatically promote A/B test winner to production
        
        Args:
            test_id: A/B test ID
            
        Returns:
            Success status
        """
        evaluation_results = self.evaluate_ab_test(test_id)
        
        if not evaluation_results.get('significant', False):
            logger.info(f"A/B test {test_id} not statistically significant - no promotion")
            return False
        
        winner = evaluation_results.get('winner')
        if not winner:
            logger.info(f"A/B test {test_id} has no clear winner - no promotion")
            return False
        
        ab_test = self.active_ab_tests[test_id]
        
        if winner == 'challenger':
            # Promote challenger to production
            success = self.promote_to_production(ab_test.challenger_deployment_id, traffic_percentage=1.0)
            
            if success:
                # Retire champion
                self._retire_deployment(ab_test.champion_deployment_id)
                
                # End A/B test
                ab_test.status = "completed"
                ab_test.end_time = datetime.now()
                ab_test.winner = winner
                
                logger.info(f"A/B test {test_id}: Promoted challenger to production")
            
            return success
        
        else:
            # Champion wins - retire challenger
            self._retire_deployment(ab_test.challenger_deployment_id)
            
            # End A/B test
            ab_test.status = "completed"
            ab_test.end_time = datetime.now()
            ab_test.winner = winner
            
            logger.info(f"A/B test {test_id}: Champion remains in production")
            
            return True
    
    def rollback_deployment(self, deployment_id: str, reason: str = "manual_rollback") -> bool:
        """
        Rollback a deployment
        
        Args:
            deployment_id: Deployment ID to rollback
            reason: Reason for rollback
            
        Returns:
            Success status
        """
        deployment = self.active_deployments.get(deployment_id)
        if not deployment:
            logger.error(f"Deployment not found: {deployment_id}")
            return False
        
        try:
            # Find previous stable deployment
            previous_deployment = self._find_previous_stable_deployment(deployment.model_name)
            
            if not previous_deployment:
                logger.error(f"No previous stable deployment found for rollback: {deployment_id}")
                return False
            
            # Perform rollback
            success = self._perform_rollback(deployment, previous_deployment, reason)
            
            if success:
                deployment.deployment_status = DeploymentStatus.ROLLBACK
                
                # Log rollback event
                with self.mlflow_manager.start_run(run_name=f"rollback_{deployment_id}"):
                    self.mlflow_manager.log_params({
                        'rollback_reason': reason,
                        'previous_deployment': previous_deployment.deployment_id,
                        'rollback_timestamp': time.time()
                    })
                    
                    self.mlflow_manager.log_metrics({
                        'rollback_success': 1.0,
                        'rollback_duration_seconds': 0  # Will be updated when complete
                    })
                
                logger.info(f"Rolled back deployment: {deployment_id} -> {previous_deployment.deployment_id}")
            else:
                logger.error(f"Failed to rollback deployment: {deployment_id}")
            
            return success
            
        except Exception as e:
            logger.error(f"Error during rollback: {e}")
            return False
    
    def start_monitoring(self):
        """Start deployment monitoring"""
        if self.monitoring_active:
            logger.warning("Monitoring already active")
            return
        
        self.monitoring_active = True
        self.monitoring_thread = threading.Thread(target=self._monitoring_loop, daemon=True)
        self.monitoring_thread.start()
        
        logger.info("Started deployment monitoring")
    
    def stop_monitoring(self):
        """Stop deployment monitoring"""
        self.monitoring_active = False
        
        if self.monitoring_thread:
            self.monitoring_thread.join(timeout=10)
        
        logger.info("Stopped deployment monitoring")
    
    def _monitoring_loop(self):
        """Main monitoring loop"""
        while self.monitoring_active:
            try:
                # Monitor all active deployments
                for deployment_id, deployment in self.active_deployments.items():
                    if deployment.deployment_status in [DeploymentStatus.CANARY, DeploymentStatus.PRODUCTION]:
                        self._monitor_deployment(deployment)
                
                # Check A/B tests
                for test_id, ab_test in self.active_ab_tests.items():
                    if ab_test.status == "running":
                        self._check_ab_test_completion(ab_test)
                
                # Check for auto-rollback conditions
                self._check_rollback_conditions()
                
                time.sleep(60)  # Check every minute
                
            except Exception as e:
                logger.error(f"Error in monitoring loop: {e}")
                time.sleep(60)
    
    def _monitor_deployment(self, deployment: ModelDeployment):
        """Monitor a single deployment"""
        try:
            # Collect current metrics
            metrics = self._collect_deployment_metrics(deployment.deployment_id)
            
            # Update deployment metrics
            deployment.performance_metrics = metrics
            deployment.error_rate = metrics.get('error_rate', 0)
            deployment.latency_p95 = metrics.get('latency_p95', 0)
            deployment.throughput = metrics.get('throughput', 0)
            
            # Log metrics to MLflow
            with self.mlflow_manager.start_run(
                run_name=f"monitoring_{deployment.deployment_id}",
                nested=True
            ):
                self.mlflow_manager.log_metrics(metrics)
            
            # Check health thresholds
            if self._should_trigger_rollback(deployment):
                logger.warning(f"Deployment {deployment.deployment_id} failed health checks - triggering rollback")
                self.rollback_deployment(deployment.deployment_id, "health_check_failure")
                
        except Exception as e:
            logger.error(f"Error monitoring deployment {deployment.deployment_id}: {e}")
    
    def _should_trigger_rollback(self, deployment: ModelDeployment) -> bool:
        """Check if deployment should be rolled back based on metrics"""
        config = DEPLOYMENT_CONFIG
        
        # Check error rate
        if deployment.error_rate > config.error_rate_threshold:
            logger.warning(f"Error rate too high: {deployment.error_rate:.3f} > {config.error_rate_threshold:.3f}")
            return True
        
        # Check latency
        if deployment.latency_p95 > config.latency_sla:
            logger.warning(f"Latency too high: {deployment.latency_p95:.1f}ms > {config.latency_sla:.1f}ms")
            return True
        
        # Check throughput (if it drops too much)
        if hasattr(deployment, 'baseline_throughput') and deployment.baseline_throughput:
            throughput_drop = (deployment.baseline_throughput - deployment.throughput) / deployment.baseline_throughput
            if throughput_drop > 0.5:  # 50% drop in throughput
                logger.warning(f"Throughput dropped significantly: {throughput_drop:.1%}")
                return True
        
        return False
    
    def _collect_deployment_metrics(self, deployment_id: str) -> Dict[str, float]:
        """Collect metrics for a deployment"""
        # In a real implementation, this would collect metrics from:
        # - Prometheus/Grafana
        # - Application logs
        # - Load balancer metrics
        # - Custom metric endpoints
        
        # Mock implementation
        import random
        
        metrics = {
            'request_count': random.randint(1000, 10000),
            'error_rate': random.uniform(0.001, 0.02),
            'latency_p50': random.uniform(10, 50),
            'latency_p95': random.uniform(50, 150),
            'latency_p99': random.uniform(100, 300),
            'throughput': random.uniform(80, 120),
            'cpu_usage': random.uniform(0.3, 0.8),
            'memory_usage': random.uniform(0.4, 0.7),
            'accuracy': random.uniform(0.85, 0.95),
            'f1_score': random.uniform(0.80, 0.90)
        }
        
        return metrics
    
    def _perform_statistical_analysis(self, ab_test: ABTest) -> Dict[str, Any]:
        """Perform statistical analysis on A/B test results"""
        champion_metrics = ab_test.champion_metrics or {}
        challenger_metrics = ab_test.challenger_metrics or {}
        
        # Check minimum sample size
        if ab_test.sample_size < ab_test.min_sample_size:
            return {
                'significant': False,
                'winner': None,
                'reason': 'insufficient_sample_size',
                'sample_size': ab_test.sample_size,
                'min_sample_size': ab_test.min_sample_size
            }
        
        # Compare key metrics
        champion_accuracy = champion_metrics.get('accuracy', 0)
        challenger_accuracy = challenger_metrics.get('accuracy', 0)
        
        champion_latency = champion_metrics.get('latency_p95', 0)
        challenger_latency = challenger_metrics.get('latency_p95', 0)
        
        champion_error_rate = champion_metrics.get('error_rate', 0)
        challenger_error_rate = challenger_metrics.get('error_rate', 0)
        
        # Simple significance test (in production, use proper statistical tests)
        accuracy_improvement = challenger_accuracy - champion_accuracy
        latency_improvement = champion_latency - challenger_latency  # Lower is better
        error_rate_improvement = champion_error_rate - challenger_error_rate  # Lower is better
        
        # Decision logic
        significant_accuracy = abs(accuracy_improvement) > 0.02  # 2% improvement
        significant_latency = abs(latency_improvement) > 20  # 20ms improvement
        significant_error_rate = abs(error_rate_improvement) > 0.005  # 0.5% improvement
        
        is_significant = significant_accuracy or significant_latency or significant_error_rate
        
        # Determine winner
        winner = None
        if is_significant:
            score_champion = champion_accuracy - champion_latency/1000 - champion_error_rate*100
            score_challenger = challenger_accuracy - challenger_latency/1000 - challenger_error_rate*100
            
            if score_challenger > score_champion:
                winner = 'challenger'
            else:
                winner = 'champion'
        
        results = {
            'significant': is_significant,
            'winner': winner,
            'champion_metrics': champion_metrics,
            'challenger_metrics': challenger_metrics,
            'improvements': {
                'accuracy': accuracy_improvement,
                'latency': latency_improvement,
                'error_rate': error_rate_improvement
            },
            'significance_factors': {
                'accuracy': significant_accuracy,
                'latency': significant_latency,
                'error_rate': significant_error_rate
            }
        }
        
        ab_test.statistical_significance = is_significant
        ab_test.winner = winner
        
        return results
    
    # Infrastructure integration methods (would be implemented for specific platforms)
    def _deploy_model_to_environment(self, deployment: ModelDeployment, environment: str) -> bool:
        """Deploy model to specific environment"""
        logger.info(f"Deploying {deployment.deployment_id} to {environment}")
        
        # In a real implementation, this would:
        # 1. Build and push container image
        # 2. Update Kubernetes deployment
        # 3. Configure service mesh routing
        # 4. Setup monitoring and logging
        
        # Mock implementation
        time.sleep(2)  # Simulate deployment time
        return True
    
    def _start_canary_release(self, deployment: ModelDeployment, traffic_percentage: float) -> bool:
        """Start canary release with traffic routing"""
        logger.info(f"Starting canary for {deployment.deployment_id} with {traffic_percentage*100:.1f}% traffic")
        
        # Configure traffic routing (e.g., Istio, NGINX, etc.)
        return True
    
    def _promote_to_production(self, deployment: ModelDeployment, traffic_percentage: float) -> bool:
        """Promote deployment to full production"""
        logger.info(f"Promoting {deployment.deployment_id} to production with {traffic_percentage*100:.1f}% traffic")
        
        # Update traffic routing to send all traffic to new deployment
        return True
    
    def _configure_ab_test_routing(self, ab_test: ABTest) -> bool:
        """Configure traffic routing for A/B test"""
        logger.info(f"Configuring A/B test routing: {ab_test.test_id}")
        
        # Setup traffic routing based on user ID, session ID, or other criteria
        return True
    
    def _validate_deployment_health(self, deployment: ModelDeployment) -> bool:
        """Validate deployment health before promotion"""
        logger.info(f"Validating health for {deployment.deployment_id}")
        
        # Check health endpoints, error rates, latency, etc.
        return deployment.error_rate < 0.01 and deployment.latency_p95 < 200
    
    def _find_previous_stable_deployment(self, model_name: str) -> Optional[ModelDeployment]:
        """Find previous stable deployment for rollback"""
        stable_deployments = [
            d for d in self.active_deployments.values()
            if d.model_name == model_name and d.deployment_status == DeploymentStatus.PRODUCTION
        ]
        
        if stable_deployments:
            # Return most recent stable deployment
            return max(stable_deployments, key=lambda x: x.deployed_at or x.created_at)
        
        return None
    
    def _perform_rollback(self, 
                         current_deployment: ModelDeployment,
                         previous_deployment: ModelDeployment,
                         reason: str) -> bool:
        """Perform deployment rollback"""
        logger.info(f"Rolling back {current_deployment.deployment_id} to {previous_deployment.deployment_id}")
        
        # Route traffic back to previous deployment
        # This would involve updating load balancer configs, service mesh rules, etc.
        
        return True
    
    def _retire_deployment(self, deployment_id: str):
        """Retire a deployment"""
        deployment = self.active_deployments.get(deployment_id)
        if deployment:
            deployment.deployment_status = DeploymentStatus.RETIRED
            logger.info(f"Retired deployment: {deployment_id}")
    
    def _check_ab_test_completion(self, ab_test: ABTest):
        """Check if A/B test should be completed"""
        now = datetime.now()
        
        # Check if test duration has elapsed
        if ab_test.end_time and now >= ab_test.end_time:
            logger.info(f"A/B test {ab_test.test_id} duration elapsed - evaluating results")
            self.auto_promote_ab_test_winner(ab_test.test_id)
        
        # Check if we have enough samples for early termination
        elif ab_test.sample_size >= ab_test.min_sample_size * 2:  # 2x minimum sample size
            evaluation = self.evaluate_ab_test(ab_test.test_id)
            if evaluation.get('significant', False):
                logger.info(f"A/B test {ab_test.test_id} reached significance - early termination")
                self.auto_promote_ab_test_winner(ab_test.test_id)
    
    def _check_rollback_conditions(self):
        """Check all deployments for automatic rollback conditions"""
        for deployment in self.active_deployments.values():
            if deployment.deployment_status in [DeploymentStatus.CANARY, DeploymentStatus.PRODUCTION]:
                if DEPLOYMENT_CONFIG.auto_rollback and self._should_trigger_rollback(deployment):
                    logger.warning(f"Auto-rollback triggered for {deployment.deployment_id}")
                    self.rollback_deployment(deployment.deployment_id, "auto_rollback")
    
    def get_deployment_status(self, deployment_id: str) -> Optional[Dict[str, Any]]:
        """Get detailed deployment status"""
        deployment = self.active_deployments.get(deployment_id)
        if not deployment:
            return None
        
        return asdict(deployment)
    
    def list_active_deployments(self) -> List[Dict[str, Any]]:
        """List all active deployments"""
        return [asdict(d) for d in self.active_deployments.values()]
    
    def list_active_ab_tests(self) -> List[Dict[str, Any]]:
        """List all active A/B tests"""
        return [asdict(t) for t in self.active_ab_tests.values()]
    
    def get_deployment_metrics_history(self, 
                                     deployment_id: str,
                                     hours: int = 24) -> Dict[str, List]:
        """Get deployment metrics history"""
        # In production, this would query time-series database
        # Mock implementation returns sample data
        
        import random
        from datetime import timedelta
        
        end_time = datetime.now()
        start_time = end_time - timedelta(hours=hours)
        
        # Generate sample time series data
        timestamps = []
        error_rates = []
        latencies = []
        throughputs = []
        
        for i in range(hours):
            timestamp = start_time + timedelta(hours=i)
            timestamps.append(timestamp.isoformat())
            error_rates.append(random.uniform(0.001, 0.02))
            latencies.append(random.uniform(50, 150))
            throughputs.append(random.uniform(80, 120))
        
        return {
            'timestamps': timestamps,
            'error_rate': error_rates,
            'latency_p95': latencies,
            'throughput': throughputs
        }


# Global deployment manager instance
deployment_manager = DeploymentManager()


def get_deployment_manager() -> DeploymentManager:
    """Get the global deployment manager instance"""
    return deployment_manager