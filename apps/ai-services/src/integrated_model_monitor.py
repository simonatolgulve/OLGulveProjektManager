"""
Integrated Model Performance Monitoring and A/B Testing System
Combines monitoring, drift detection, and A/B testing for production ML systems
"""

import os
import json
import asyncio
import logging
from typing import Dict, List, Optional, Any, Union
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import numpy as np
import pandas as pd
import redis
import mlflow
from prometheus_client import Counter, Histogram, Gauge, start_http_server
import threading
import time
from contextlib import contextmanager

# Import our existing frameworks
from monitoring.model_performance_monitor import (
    ModelPerformanceMonitor, PerformanceMetrics, DriftAlert, 
    DriftType, AlertSeverity, ModelStatus
)
from ml.ab_testing import (
    ABTestingFramework, ABTestConfig, ModelVariant, 
    ModelPerformance as ABModelPerformance
)

logger = logging.getLogger(__name__)


class MonitoringLevel(Enum):
    """Monitoring intensity levels"""
    LIGHT = "light"        # Basic metrics only
    STANDARD = "standard"  # Normal monitoring
    INTENSIVE = "intensive" # Full monitoring with all drift detection


@dataclass
class ModelDeployment:
    """Model deployment information"""
    model_id: str
    model_version: str
    deployment_time: datetime
    model_type: str  # "yolo", "sam", "ocr", etc.
    status: ModelStatus
    a_b_test_id: Optional[str] = None
    monitoring_level: MonitoringLevel = MonitoringLevel.STANDARD
    champion: bool = False


# Prometheus metrics
PREDICTION_COUNTER = Counter('model_predictions_total', 'Total predictions', ['model_id', 'model_version', 'status'])
LATENCY_HISTOGRAM = Histogram('model_prediction_latency_seconds', 'Prediction latency', ['model_id', 'model_version'])
ACCURACY_GAUGE = Gauge('model_accuracy', 'Model accuracy', ['model_id', 'model_version'])
DRIFT_SCORE_GAUGE = Gauge('model_drift_score', 'Model drift score', ['model_id', 'model_version', 'drift_type'])
CONFIDENCE_HISTOGRAM = Histogram('model_confidence_score', 'Model confidence distribution', ['model_id', 'model_version'])
ERROR_COUNTER = Counter('model_errors_total', 'Total model errors', ['model_id', 'model_version', 'error_type'])
ROLLBACK_COUNTER = Counter('model_rollbacks_total', 'Total rollbacks', ['model_id', 'reason'])


class IntegratedModelMonitor:
    """Integrated monitoring system combining all ML monitoring needs"""
    
    def __init__(self, 
                 redis_host: str = None,
                 prometheus_port: int = 9090,
                 enable_mlflow: bool = True):
        
        # Core components
        self.redis_client = redis.Redis(
            host=redis_host or os.getenv('REDIS_HOST', 'localhost'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            decode_responses=False
        )
        
        self.ab_framework = ABTestingFramework(self.redis_client)
        self.model_monitors: Dict[str, ModelPerformanceMonitor] = {}
        self.deployments: Dict[str, ModelDeployment] = {}
        
        # Configuration
        self.enable_mlflow = enable_mlflow
        if enable_mlflow:
            mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
            mlflow.set_experiment('integrated_monitoring')
        
        # Prometheus setup
        self.prometheus_port = prometheus_port
        self._start_prometheus_server()
        
        # Alerting configuration
        self.alert_thresholds = {
            'critical_accuracy_drop': 0.1,      # 10% drop triggers critical alert
            'warning_accuracy_drop': 0.05,      # 5% drop triggers warning
            'critical_latency_increase': 2.0,   # 100% increase
            'warning_latency_increase': 1.5,    # 50% increase  
            'error_rate_threshold': 0.05,       # 5% error rate
            'drift_score_threshold': 0.3,       # Drift detection threshold
            'consecutive_failures': 5           # Consecutive failures before rollback
        }
        
        # Background monitoring
        self.monitoring_active = True
        self.monitoring_thread = threading.Thread(target=self._monitoring_loop, daemon=True)
        self.monitoring_thread.start()
        
        logger.info("Integrated Model Monitor initialized")
    
    def register_model(self, 
                      model_id: str,
                      model_version: str,
                      model_type: str,
                      baseline_metrics: Optional[PerformanceMetrics] = None,
                      monitoring_level: MonitoringLevel = MonitoringLevel.STANDARD,
                      champion: bool = False) -> str:
        """Register a new model for monitoring"""
        
        deployment = ModelDeployment(
            model_id=model_id,
            model_version=model_version,
            deployment_time=datetime.now(),
            model_type=model_type,
            status=ModelStatus.HEALTHY,
            monitoring_level=monitoring_level,
            champion=champion
        )
        
        # Create performance monitor
        monitor = ModelPerformanceMonitor(
            model_id=model_id,
            model_version=model_version,
            baseline_metrics=baseline_metrics
        )
        
        self.deployments[model_id] = deployment
        self.model_monitors[model_id] = monitor
        
        # Store in Redis
        self._store_deployment(deployment)
        
        # Log to MLflow
        if self.enable_mlflow:
            with mlflow.start_run(run_name=f"register_{model_id}"):
                mlflow.log_params({
                    "model_id": model_id,
                    "model_version": model_version,
                    "model_type": model_type,
                    "monitoring_level": monitoring_level.value,
                    "champion": champion
                })
        
        logger.info(f"Registered model {model_id} v{model_version}")
        return model_id
    
    def track_prediction(self,
                        model_id: str,
                        input_features: Dict[str, Any],
                        prediction: Any,
                        confidence: float,
                        latency_ms: float,
                        ground_truth: Optional[Any] = None,
                        user_id: Optional[str] = None,
                        error_type: Optional[str] = None):
        """Track a prediction with comprehensive monitoring"""
        
        if model_id not in self.model_monitors:
            logger.warning(f"Model {model_id} not registered for monitoring")
            return
        
        deployment = self.deployments[model_id]
        monitor = self.model_monitors[model_id]
        
        # Track with performance monitor
        monitor.track_prediction(
            input_features=input_features,
            prediction=prediction,
            confidence=confidence,
            latency_ms=latency_ms,
            ground_truth=ground_truth
        )
        
        # Update Prometheus metrics
        success = error_type is None
        status = 'success' if success else 'error'
        
        PREDICTION_COUNTER.labels(
            model_id=model_id,
            model_version=deployment.model_version,
            status=status
        ).inc()
        
        LATENCY_HISTOGRAM.labels(
            model_id=model_id,
            model_version=deployment.model_version
        ).observe(latency_ms / 1000.0)  # Convert to seconds
        
        CONFIDENCE_HISTOGRAM.labels(
            model_id=model_id,
            model_version=deployment.model_version
        ).observe(confidence)
        
        if error_type:
            ERROR_COUNTER.labels(
                model_id=model_id,
                model_version=deployment.model_version,
                error_type=error_type
            ).inc()
        
        # Track A/B test if active
        if deployment.a_b_test_id and user_id:
            variant = self.ab_framework.assign_variant(deployment.a_b_test_id, user_id)
            
            self.ab_framework.track_request(
                test_id=deployment.a_b_test_id,
                variant=variant,
                latency_ms=latency_ms,
                success=success,
                confidence_score=confidence,
                accuracy=1.0 if ground_truth and prediction == ground_truth else 0.0
            )
        
        # Check for immediate issues
        self._check_immediate_alerts(model_id, confidence, latency_ms, error_type)
    
    def start_ab_test(self,
                     control_model_id: str,
                     challenger_model_id: str,
                     test_name: str,
                     traffic_split: float = 0.1,  # 10% to challenger
                     duration_days: int = 7,
                     minimum_samples: int = 1000) -> str:
        """Start A/B test between control and challenger models"""
        
        test_config = ABTestConfig(
            test_id=f"ab_test_{int(datetime.now().timestamp())}",
            name=test_name,
            description=f"A/B test: {control_model_id} vs {challenger_model_id}",
            start_date=datetime.now(),
            end_date=datetime.now() + timedelta(days=duration_days),
            traffic_allocation={
                ModelVariant.CONTROL: 1.0 - traffic_split,
                ModelVariant.VARIANT_A: traffic_split
            },
            metrics_to_track=["accuracy", "latency", "confidence", "error_rate"],
            minimum_sample_size=minimum_samples
        )
        
        test_id = self.ab_framework.create_test(test_config)
        
        # Update deployment configurations
        if control_model_id in self.deployments:
            self.deployments[control_model_id].a_b_test_id = test_id
        if challenger_model_id in self.deployments:
            self.deployments[challenger_model_id].a_b_test_id = test_id
        
        logger.info(f"Started A/B test {test_id}: {test_name}")
        return test_id
    
    def check_ab_test_results(self, test_id: str) -> Dict[str, Any]:
        """Check A/B test results and make recommendations"""
        results = self.ab_framework.calculate_statistics(test_id)
        
        # Enhanced decision logic
        winner = results.get('winner')
        if winner and winner != 'control':
            variant_data = results['variants'].get(winner, {})
            lift = variant_data.get('lift_vs_control', {})
            
            # Check if improvement is significant enough
            accuracy_lift = lift.get('accuracy', 0)
            latency_lift = lift.get('latency', 0)
            
            # Decision criteria
            deploy_recommended = (
                accuracy_lift > 2.0 or  # 2% accuracy improvement
                latency_lift > 10.0     # 10% latency improvement
            ) and variant_data.get('statistical_significance', {}).get('overall_significant', False)
            
            results['deploy_recommended'] = deploy_recommended
            results['deployment_ready'] = (
                variant_data.get('sample_size', 0) >= 1000 and
                deploy_recommended
            )
        
        return results
    
    def auto_deploy_winner(self, test_id: str) -> bool:
        """Automatically deploy A/B test winner if criteria are met"""
        results = self.check_ab_test_results(test_id)
        
        if not results.get('deployment_ready', False):
            return False
        
        winner = results.get('winner')
        if not winner or winner == 'control':
            return False
        
        # Find models in test
        challenger_model = None
        for model_id, deployment in self.deployments.items():
            if deployment.a_b_test_id == test_id and not deployment.champion:
                challenger_model = model_id
                break
        
        if challenger_model:
            return self._promote_model(challenger_model, f"A/B test winner: {test_id}")
        
        return False
    
    def detect_drift(self, model_id: str) -> List[DriftAlert]:
        """Detect drift for a specific model"""
        if model_id not in self.model_monitors:
            return []
        
        monitor = self.model_monitors[model_id]
        alerts = monitor.detect_drift()
        
        # Update Prometheus metrics
        for alert in alerts:
            DRIFT_SCORE_GAUGE.labels(
                model_id=model_id,
                model_version=self.deployments[model_id].model_version,
                drift_type=alert.drift_type.value
            ).set(alert.drift_score)
        
        # Handle critical alerts
        for alert in alerts:
            if alert.severity == AlertSeverity.CRITICAL:
                self._handle_critical_alert(model_id, alert)
        
        return alerts
    
    def force_rollback(self, model_id: str, reason: str) -> bool:
        """Force rollback of a model"""
        if model_id not in self.model_monitors:
            return False
        
        monitor = self.model_monitors[model_id]
        deployment = self.deployments[model_id]
        
        # Trigger rollback
        success = monitor.trigger_rollback(reason)
        
        if success:
            deployment.status = ModelStatus.ROLLED_BACK
            self._store_deployment(deployment)
            
            # Update Prometheus
            ROLLBACK_COUNTER.labels(
                model_id=model_id,
                reason=reason
            ).inc()
            
            logger.critical(f"Rolled back model {model_id}: {reason}")
        
        return success
    
    def get_model_status(self, model_id: str) -> Dict[str, Any]:
        """Get comprehensive status for a model"""
        if model_id not in self.deployments:
            return {"error": "Model not found"}
        
        deployment = self.deployments[model_id]
        monitor = self.model_monitors[model_id]
        
        # Get current metrics
        current_metrics = monitor.calculate_current_metrics()
        dashboard_data = monitor.get_dashboard_data()
        
        # Get A/B test data if applicable
        ab_test_data = {}
        if deployment.a_b_test_id:
            ab_test_data = self.ab_framework.get_dashboard_data(deployment.a_b_test_id)
        
        return {
            "deployment": asdict(deployment),
            "current_metrics": current_metrics.to_dict() if current_metrics else {},
            "monitoring": dashboard_data,
            "ab_test": ab_test_data,
            "health_status": self._calculate_health_score(model_id)
        }
    
    def get_system_overview(self) -> Dict[str, Any]:
        """Get system-wide monitoring overview"""
        overview = {
            "timestamp": datetime.now().isoformat(),
            "total_models": len(self.deployments),
            "active_ab_tests": len([d for d in self.deployments.values() if d.a_b_test_id]),
            "models": {}
        }
        
        status_counts = {"healthy": 0, "degraded": 0, "failing": 0, "rolled_back": 0}
        
        for model_id, deployment in self.deployments.items():
            model_status = self.get_model_status(model_id)
            overview["models"][model_id] = {
                "status": deployment.status.value,
                "model_type": deployment.model_type,
                "champion": deployment.champion,
                "health_score": model_status["health_status"]["score"],
                "last_prediction": model_status["current_metrics"].get("timestamp", "N/A")
            }
            status_counts[deployment.status.value] += 1
        
        overview["status_distribution"] = status_counts
        
        return overview
    
    def _check_immediate_alerts(self, model_id: str, confidence: float, 
                               latency_ms: float, error_type: Optional[str]):
        """Check for immediate alerts requiring action"""
        deployment = self.deployments[model_id]
        monitor = self.model_monitors[model_id]
        
        # Check thresholds
        if latency_ms > 1000:  # 1 second
            logger.warning(f"High latency alert for {model_id}: {latency_ms}ms")
        
        if confidence < 0.5:
            logger.warning(f"Low confidence alert for {model_id}: {confidence}")
        
        if error_type:
            logger.error(f"Error in {model_id}: {error_type}")
            
            # Check if we should trigger rollback
            current_metrics = monitor.calculate_current_metrics()
            if current_metrics and current_metrics.error_count > 10:  # Recent errors
                error_rate = current_metrics.error_count / max(current_metrics.prediction_count, 1)
                if error_rate > self.alert_thresholds['error_rate_threshold']:
                    self.force_rollback(model_id, f"High error rate: {error_rate:.2%}")
    
    def _handle_critical_alert(self, model_id: str, alert: DriftAlert):
        """Handle critical alerts"""
        logger.critical(f"Critical alert for {model_id}: {alert.drift_type.value}")
        
        deployment = self.deployments[model_id]
        
        # Auto-rollback for critical performance drift
        if alert.drift_type == DriftType.PERFORMANCE_DRIFT and alert.auto_rollback_triggered:
            self.force_rollback(model_id, f"Critical performance drift: {alert.drift_score:.3f}")
        
        # Mark model as degraded/failing
        if alert.drift_score > 0.7:
            deployment.status = ModelStatus.FAILING
        elif alert.drift_score > 0.5:
            deployment.status = ModelStatus.DEGRADED
        
        self._store_deployment(deployment)
    
    def _promote_model(self, model_id: str, reason: str) -> bool:
        """Promote a model to champion"""
        if model_id not in self.deployments:
            return False
        
        # Demote current champion
        for mid, deployment in self.deployments.items():
            if deployment.champion and deployment.model_type == self.deployments[model_id].model_type:
                deployment.champion = False
                self._store_deployment(deployment)
        
        # Promote new champion
        deployment = self.deployments[model_id]
        deployment.champion = True
        deployment.status = ModelStatus.HEALTHY
        self._store_deployment(deployment)
        
        logger.info(f"Promoted {model_id} to champion: {reason}")
        return True
    
    def _calculate_health_score(self, model_id: str) -> Dict[str, Any]:
        """Calculate overall health score for a model"""
        if model_id not in self.model_monitors:
            return {"score": 0, "factors": {}}
        
        monitor = self.model_monitors[model_id]
        current_metrics = monitor.calculate_current_metrics()
        
        if not current_metrics:
            return {"score": 0, "factors": {"reason": "no_data"}}
        
        factors = {}
        score = 100.0
        
        # Accuracy factor
        if monitor.baseline_metrics and current_metrics.accuracy > 0:
            accuracy_ratio = current_metrics.accuracy / monitor.baseline_metrics.accuracy
            if accuracy_ratio < 0.9:
                score -= 30 * (1 - accuracy_ratio)
            factors["accuracy"] = accuracy_ratio
        
        # Latency factor
        if monitor.baseline_metrics and current_metrics.latency_p95 > 0:
            latency_ratio = current_metrics.latency_p95 / monitor.baseline_metrics.latency_p95
            if latency_ratio > 1.5:
                score -= 20 * (latency_ratio - 1)
            factors["latency"] = latency_ratio
        
        # Error rate factor
        error_rate = (current_metrics.error_count / 
                     max(current_metrics.prediction_count, 1))
        if error_rate > 0.01:
            score -= 40 * error_rate
        factors["error_rate"] = error_rate
        
        # Confidence factor
        if current_metrics.low_confidence_ratio > 0.2:
            score -= 10 * current_metrics.low_confidence_ratio
        factors["low_confidence_ratio"] = current_metrics.low_confidence_ratio
        
        return {
            "score": max(0, min(100, score)),
            "factors": factors,
            "status": "healthy" if score > 80 else "degraded" if score > 50 else "failing"
        }
    
    def _monitoring_loop(self):
        """Background monitoring loop"""
        while self.monitoring_active:
            try:
                # Check all models for drift
                for model_id in list(self.model_monitors.keys()):
                    try:
                        alerts = self.detect_drift(model_id)
                        
                        # Update model status based on health
                        health = self._calculate_health_score(model_id)
                        deployment = self.deployments.get(model_id)
                        
                        if deployment and health["score"] < 50:
                            deployment.status = ModelStatus.FAILING
                            self._store_deployment(deployment)
                        elif deployment and health["score"] < 80:
                            deployment.status = ModelStatus.DEGRADED
                            self._store_deployment(deployment)
                        
                        # Update Prometheus accuracy gauge
                        current_metrics = self.model_monitors[model_id].calculate_current_metrics()
                        if current_metrics and current_metrics.accuracy > 0:
                            ACCURACY_GAUGE.labels(
                                model_id=model_id,
                                model_version=deployment.model_version
                            ).set(current_metrics.accuracy)
                    
                    except Exception as e:
                        logger.error(f"Error monitoring {model_id}: {e}")
                
                # Check A/B tests for completion
                active_tests = {d.a_b_test_id for d in self.deployments.values() if d.a_b_test_id}
                for test_id in active_tests:
                    try:
                        if self.auto_deploy_winner(test_id):
                            logger.info(f"Auto-deployed winner from test {test_id}")
                    except Exception as e:
                        logger.error(f"Error checking A/B test {test_id}: {e}")
                
                time.sleep(60)  # Check every minute
                
            except Exception as e:
                logger.error(f"Error in monitoring loop: {e}")
                time.sleep(60)
    
    def _start_prometheus_server(self):
        """Start Prometheus metrics server"""
        try:
            start_http_server(self.prometheus_port)
            logger.info(f"Started Prometheus server on port {self.prometheus_port}")
        except Exception as e:
            logger.warning(f"Could not start Prometheus server: {e}")
    
    def _store_deployment(self, deployment: ModelDeployment):
        """Store deployment info in Redis"""
        key = f"model_deployment:{deployment.model_id}"
        self.redis_client.setex(
            key,
            timedelta(days=30),
            json.dumps(asdict(deployment), default=str).encode()
        )
    
    @contextmanager
    def track_inference(self, model_id: str, user_id: str = None):
        """Context manager for tracking model inference"""
        start_time = time.time()
        error_type = None
        
        try:
            yield
        except Exception as e:
            error_type = type(e).__name__
            raise
        finally:
            latency_ms = (time.time() - start_time) * 1000
            
            # This would be called by the actual inference code
            # self.track_prediction(..., latency_ms=latency_ms, error_type=error_type)


# Example integration with existing AI services
class MonitoredModelWrapper:
    """Wrapper to add monitoring to existing models"""
    
    def __init__(self, model, model_id: str, monitor: IntegratedModelMonitor):
        self.model = model
        self.model_id = model_id
        self.monitor = monitor
    
    def predict(self, inputs, user_id: str = None, **kwargs):
        """Monitored prediction method"""
        with self.monitor.track_inference(self.model_id, user_id):
            start_time = time.time()
            
            try:
                result = self.model.predict(inputs, **kwargs)
                latency_ms = (time.time() - start_time) * 1000
                
                # Extract confidence if available
                confidence = getattr(result, 'confidence', 0.8)  # Default confidence
                prediction = getattr(result, 'prediction', result)
                
                # Track the prediction
                self.monitor.track_prediction(
                    model_id=self.model_id,
                    input_features={"input_size": len(str(inputs))},  # Simplified
                    prediction=prediction,
                    confidence=confidence,
                    latency_ms=latency_ms,
                    user_id=user_id
                )
                
                return result
                
            except Exception as e:
                latency_ms = (time.time() - start_time) * 1000
                
                self.monitor.track_prediction(
                    model_id=self.model_id,
                    input_features={"input_size": len(str(inputs))},
                    prediction=None,
                    confidence=0.0,
                    latency_ms=latency_ms,
                    error_type=type(e).__name__,
                    user_id=user_id
                )
                raise


def main():
    """Example usage"""
    # Initialize integrated monitor
    monitor = IntegratedModelMonitor(
        prometheus_port=9091,
        enable_mlflow=True
    )
    
    # Register models
    yolo_baseline = PerformanceMetrics(
        timestamp=datetime.now(),
        model_id="yolo_v8_flooring",
        model_version="1.0.0",
        accuracy=0.92,
        precision=0.90,
        recall=0.94,
        f1_score=0.92,
        latency_p50=45.0,
        latency_p95=120.0,
        latency_p99=250.0
    )
    
    monitor.register_model(
        model_id="yolo_v8_flooring",
        model_version="1.0.0",
        model_type="yolo",
        baseline_metrics=yolo_baseline,
        champion=True
    )
    
    monitor.register_model(
        model_id="yolo_v8_flooring_finetuned",
        model_version="1.1.0",
        model_type="yolo",
        monitoring_level=MonitoringLevel.INTENSIVE
    )
    
    # Start A/B test
    test_id = monitor.start_ab_test(
        control_model_id="yolo_v8_flooring",
        challenger_model_id="yolo_v8_flooring_finetuned",
        test_name="Fine-tuned YOLO vs Base Model",
        traffic_split=0.2,
        duration_days=5
    )
    
    # Simulate predictions
    for i in range(1000):
        monitor.track_prediction(
            model_id="yolo_v8_flooring",
            input_features={"area": np.random.uniform(10, 100)},
            prediction=np.random.choice([0, 1]),
            confidence=np.random.uniform(0.7, 1.0),
            latency_ms=np.random.normal(50, 10),
            user_id=f"user_{i % 100}"
        )
    
    # Check system status
    overview = monitor.get_system_overview()
    print("System Overview:")
    print(json.dumps(overview, indent=2, default=str))
    
    # Check A/B test results
    results = monitor.check_ab_test_results(test_id)
    print("\nA/B Test Results:")
    print(json.dumps(results, indent=2, default=str))


if __name__ == "__main__":
    main()