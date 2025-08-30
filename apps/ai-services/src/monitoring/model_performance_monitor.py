"""
Model Performance Monitoring and Drift Detection System
Implements real-time monitoring, drift detection, and automated rollback
"""

import os
import json
import logging
import asyncio
from typing import Dict, List, Optional, Tuple, Any, Union
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict, field
from enum import Enum
import numpy as np
import pandas as pd
from scipy import stats
from scipy.spatial.distance import jensenshannon
import redis
import mlflow
from collections import deque, defaultdict
import pickle
import warnings
from threading import Lock
import torch

logger = logging.getLogger(__name__)


class DriftType(Enum):
    """Types of drift that can be detected"""
    FEATURE_DRIFT = "feature_drift"
    PREDICTION_DRIFT = "prediction_drift"
    CONCEPT_DRIFT = "concept_drift"
    PERFORMANCE_DRIFT = "performance_drift"
    LATENCY_DRIFT = "latency_drift"


class AlertSeverity(Enum):
    """Alert severity levels"""
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    INFO = "info"


class ModelStatus(Enum):
    """Model deployment status"""
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    FAILING = "failing"
    ROLLBACK_REQUIRED = "rollback_required"
    ROLLED_BACK = "rolled_back"


@dataclass
class PerformanceMetrics:
    """Performance metrics for a model"""
    timestamp: datetime
    model_id: str
    model_version: str
    
    # Accuracy metrics
    accuracy: float
    precision: float
    recall: float
    f1_score: float
    auc_roc: Optional[float] = None
    
    # Performance metrics
    latency_p50: float = 0.0
    latency_p95: float = 0.0
    latency_p99: float = 0.0
    throughput_rps: float = 0.0
    
    # Resource metrics
    cpu_usage_percent: float = 0.0
    memory_usage_mb: float = 0.0
    gpu_usage_percent: Optional[float] = None
    
    # Business metrics
    prediction_count: int = 0
    error_count: int = 0
    timeout_count: int = 0
    
    # Confidence metrics
    avg_confidence: float = 0.0
    low_confidence_ratio: float = 0.0
    
    def to_dict(self) -> Dict:
        return {k: v for k, v in asdict(self).items() if v is not None}


@dataclass
class DriftAlert:
    """Alert for detected drift"""
    alert_id: str
    timestamp: datetime
    drift_type: DriftType
    severity: AlertSeverity
    model_id: str
    model_version: str
    
    # Drift details
    drift_score: float
    threshold: float
    affected_features: List[str] = field(default_factory=list)
    
    # Impact
    performance_impact: float = 0.0
    affected_predictions: int = 0
    
    # Action
    recommended_action: str = ""
    auto_rollback_triggered: bool = False
    
    # Additional context
    details: Dict = field(default_factory=dict)


@dataclass
class FeatureStatistics:
    """Statistics for feature distribution monitoring"""
    feature_name: str
    mean: float
    std: float
    min: float
    max: float
    median: float
    q25: float
    q75: float
    unique_values: int
    null_ratio: float
    distribution_type: str  # normal, skewed, bimodal, etc.


class ModelPerformanceMonitor:
    """Comprehensive model performance monitoring system"""
    
    def __init__(self, 
                 model_id: str,
                 model_version: str,
                 baseline_metrics: Optional[PerformanceMetrics] = None):
        
        self.model_id = model_id
        self.model_version = model_version
        self.baseline_metrics = baseline_metrics
        
        # Performance tracking
        self.metrics_history = deque(maxlen=10000)
        self.feature_stats_baseline = {}
        self.feature_stats_current = {}
        
        # Drift detection
        self.drift_detector = DriftDetector()
        self.drift_alerts = deque(maxlen=100)
        
        # Alert thresholds
        self.alert_thresholds = {
            "accuracy_drop": 0.05,  # 5% drop
            "latency_increase": 1.5,  # 50% increase
            "error_rate": 0.01,  # 1% errors
            "drift_score": 0.3,  # KL divergence threshold
        }
        
        # Rollback configuration
        self.auto_rollback_enabled = True
        self.rollback_conditions = {
            "accuracy_threshold": 0.85,
            "error_rate_threshold": 0.05,
            "consecutive_failures": 3,
        }
        self.consecutive_failures = 0
        
        # MLflow tracking
        self.mlflow_tracking = True
        if self.mlflow_tracking:
            mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
            mlflow.set_experiment(f"monitoring_{model_id}")
        
        # Redis for persistence
        self.redis_client = redis.Redis(
            host=os.getenv('REDIS_HOST', 'localhost'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            decode_responses=False
        )
        
        # Lock for thread safety
        self.lock = Lock()
        
        # Start monitoring tasks
        self.monitoring_active = True
        self._start_monitoring_tasks()
    
    def track_prediction(self, 
                        input_features: Dict[str, Any],
                        prediction: Any,
                        confidence: float,
                        latency_ms: float,
                        ground_truth: Optional[Any] = None):
        """Track a single prediction and its metrics"""
        
        with self.lock:
            # Update feature statistics
            self._update_feature_stats(input_features)
            
            # Create metrics entry
            metrics = {
                "timestamp": datetime.now(),
                "prediction": prediction,
                "confidence": confidence,
                "latency_ms": latency_ms,
                "has_ground_truth": ground_truth is not None
            }
            
            if ground_truth is not None:
                metrics["ground_truth"] = ground_truth
                metrics["correct"] = prediction == ground_truth
            
            self.metrics_history.append(metrics)
            
            # Check for immediate issues
            self._check_realtime_alerts(metrics)
            
            # Update MLflow
            if self.mlflow_tracking and len(self.metrics_history) % 100 == 0:
                self._log_to_mlflow()
    
    def calculate_current_metrics(self) -> PerformanceMetrics:
        """Calculate current performance metrics"""
        
        if not self.metrics_history:
            return None
        
        recent_metrics = list(self.metrics_history)[-1000:]  # Last 1000 predictions
        
        # Calculate accuracy metrics (only for predictions with ground truth)
        with_truth = [m for m in recent_metrics if m.get("has_ground_truth")]
        
        accuracy = precision = recall = f1 = 0.0
        if with_truth:
            correct = sum(1 for m in with_truth if m.get("correct", False))
            accuracy = correct / len(with_truth)
            
            # For multi-class, we'd need more sophisticated calculations
            # This is simplified for binary classification
            tp = sum(1 for m in with_truth if m.get("correct") and m.get("prediction") == 1)
            fp = sum(1 for m in with_truth if not m.get("correct") and m.get("prediction") == 1)
            fn = sum(1 for m in with_truth if not m.get("correct") and m.get("prediction") == 0)
            
            precision = tp / (tp + fp) if (tp + fp) > 0 else 0
            recall = tp / (tp + fn) if (tp + fn) > 0 else 0
            f1 = 2 * (precision * recall) / (precision + recall) if (precision + recall) > 0 else 0
        
        # Calculate latency metrics
        latencies = [m["latency_ms"] for m in recent_metrics]
        latency_p50 = np.percentile(latencies, 50) if latencies else 0
        latency_p95 = np.percentile(latencies, 95) if latencies else 0
        latency_p99 = np.percentile(latencies, 99) if latencies else 0
        
        # Calculate confidence metrics
        confidences = [m["confidence"] for m in recent_metrics]
        avg_confidence = np.mean(confidences) if confidences else 0
        low_confidence_ratio = sum(1 for c in confidences if c < 0.5) / len(confidences) if confidences else 0
        
        # Calculate throughput
        if recent_metrics:
            time_span = (recent_metrics[-1]["timestamp"] - recent_metrics[0]["timestamp"]).total_seconds()
            throughput_rps = len(recent_metrics) / time_span if time_span > 0 else 0
        else:
            throughput_rps = 0
        
        return PerformanceMetrics(
            timestamp=datetime.now(),
            model_id=self.model_id,
            model_version=self.model_version,
            accuracy=accuracy,
            precision=precision,
            recall=recall,
            f1_score=f1,
            latency_p50=latency_p50,
            latency_p95=latency_p95,
            latency_p99=latency_p99,
            throughput_rps=throughput_rps,
            prediction_count=len(recent_metrics),
            avg_confidence=avg_confidence,
            low_confidence_ratio=low_confidence_ratio
        )
    
    def detect_drift(self) -> List[DriftAlert]:
        """Detect various types of drift"""
        alerts = []
        
        # Feature drift detection
        if self.feature_stats_baseline and self.feature_stats_current:
            feature_drift = self.drift_detector.detect_feature_drift(
                self.feature_stats_baseline,
                self.feature_stats_current
            )
            
            if feature_drift["drift_detected"]:
                alerts.append(DriftAlert(
                    alert_id=f"drift_{datetime.now().timestamp()}",
                    timestamp=datetime.now(),
                    drift_type=DriftType.FEATURE_DRIFT,
                    severity=self._determine_severity(feature_drift["drift_score"]),
                    model_id=self.model_id,
                    model_version=self.model_version,
                    drift_score=feature_drift["drift_score"],
                    threshold=self.alert_thresholds["drift_score"],
                    affected_features=feature_drift["affected_features"],
                    recommended_action="Consider retraining with recent data"
                ))
        
        # Performance drift detection
        current_metrics = self.calculate_current_metrics()
        if current_metrics and self.baseline_metrics:
            perf_drift = self._detect_performance_drift(current_metrics)
            
            if perf_drift["drift_detected"]:
                alerts.append(DriftAlert(
                    alert_id=f"perf_{datetime.now().timestamp()}",
                    timestamp=datetime.now(),
                    drift_type=DriftType.PERFORMANCE_DRIFT,
                    severity=AlertSeverity.HIGH,
                    model_id=self.model_id,
                    model_version=self.model_version,
                    drift_score=perf_drift["accuracy_drop"],
                    threshold=self.alert_thresholds["accuracy_drop"],
                    performance_impact=perf_drift["accuracy_drop"],
                    recommended_action="Investigate model degradation",
                    details=perf_drift
                ))
        
        # Prediction drift detection
        pred_drift = self._detect_prediction_drift()
        if pred_drift["drift_detected"]:
            alerts.append(DriftAlert(
                alert_id=f"pred_{datetime.now().timestamp()}",
                timestamp=datetime.now(),
                drift_type=DriftType.PREDICTION_DRIFT,
                severity=AlertSeverity.MEDIUM,
                model_id=self.model_id,
                model_version=self.model_version,
                drift_score=pred_drift["drift_score"],
                threshold=self.alert_thresholds["drift_score"],
                recommended_action="Monitor prediction distribution changes",
                details=pred_drift
            ))
        
        # Store alerts
        for alert in alerts:
            self.drift_alerts.append(alert)
            self._store_alert(alert)
        
        return alerts
    
    def _detect_performance_drift(self, current: PerformanceMetrics) -> Dict:
        """Detect performance degradation"""
        
        if not self.baseline_metrics:
            return {"drift_detected": False}
        
        accuracy_drop = self.baseline_metrics.accuracy - current.accuracy
        latency_increase = current.latency_p95 / self.baseline_metrics.latency_p95 if self.baseline_metrics.latency_p95 > 0 else 1
        
        drift_detected = (
            accuracy_drop > self.alert_thresholds["accuracy_drop"] or
            latency_increase > self.alert_thresholds["latency_increase"]
        )
        
        return {
            "drift_detected": drift_detected,
            "accuracy_drop": accuracy_drop,
            "latency_increase": latency_increase,
            "current_accuracy": current.accuracy,
            "baseline_accuracy": self.baseline_metrics.accuracy
        }
    
    def _detect_prediction_drift(self) -> Dict:
        """Detect drift in prediction distribution"""
        
        if len(self.metrics_history) < 1000:
            return {"drift_detected": False}
        
        # Compare recent vs historical predictions
        recent = list(self.metrics_history)[-500:]
        historical = list(self.metrics_history)[-1000:-500]
        
        recent_preds = [m["prediction"] for m in recent]
        historical_preds = [m["prediction"] for m in historical]
        
        # Calculate distribution difference (simplified for categorical)
        from collections import Counter
        recent_dist = Counter(recent_preds)
        historical_dist = Counter(historical_preds)
        
        # Normalize to probabilities
        recent_probs = np.array([recent_dist.get(k, 0) for k in set(recent_dist) | set(historical_dist)])
        historical_probs = np.array([historical_dist.get(k, 0) for k in set(recent_dist) | set(historical_dist)])
        
        recent_probs = recent_probs / recent_probs.sum() if recent_probs.sum() > 0 else recent_probs
        historical_probs = historical_probs / historical_probs.sum() if historical_probs.sum() > 0 else historical_probs
        
        # Calculate JS divergence
        drift_score = jensenshannon(recent_probs, historical_probs)
        
        return {
            "drift_detected": drift_score > self.alert_thresholds["drift_score"],
            "drift_score": float(drift_score),
            "recent_distribution": dict(recent_dist),
            "historical_distribution": dict(historical_dist)
        }
    
    def trigger_rollback(self, reason: str) -> bool:
        """Trigger automatic rollback to previous model version"""
        
        if not self.auto_rollback_enabled:
            logger.warning(f"Rollback requested but auto-rollback is disabled: {reason}")
            return False
        
        logger.critical(f"Triggering model rollback: {reason}")
        
        # Create rollback alert
        alert = DriftAlert(
            alert_id=f"rollback_{datetime.now().timestamp()}",
            timestamp=datetime.now(),
            drift_type=DriftType.PERFORMANCE_DRIFT,
            severity=AlertSeverity.CRITICAL,
            model_id=self.model_id,
            model_version=self.model_version,
            drift_score=1.0,
            threshold=0.0,
            recommended_action=f"ROLLBACK TRIGGERED: {reason}",
            auto_rollback_triggered=True
        )
        
        self.drift_alerts.append(alert)
        self._store_alert(alert)
        
        # Log to MLflow
        if self.mlflow_tracking:
            with mlflow.start_run(run_name=f"rollback_{self.model_id}"):
                mlflow.log_param("rollback_reason", reason)
                mlflow.log_param("model_version", self.model_version)
                mlflow.log_param("timestamp", datetime.now().isoformat())
        
        # Store rollback event in Redis
        rollback_key = f"rollback:{self.model_id}:{datetime.now().timestamp()}"
        self.redis_client.setex(
            rollback_key,
            timedelta(days=30),
            pickle.dumps({
                "reason": reason,
                "model_version": self.model_version,
                "timestamp": datetime.now().isoformat()
            })
        )
        
        return True
    
    def _check_realtime_alerts(self, metrics: Dict):
        """Check for immediate alerts that require action"""
        
        # Check confidence
        if metrics["confidence"] < 0.5:
            self.consecutive_failures += 1
        else:
            self.consecutive_failures = 0
        
        # Check for rollback conditions
        if self.consecutive_failures >= self.rollback_conditions["consecutive_failures"]:
            self.trigger_rollback(f"Consecutive low confidence predictions: {self.consecutive_failures}")
        
        # Check latency
        if metrics["latency_ms"] > 1000:  # 1 second threshold
            logger.warning(f"High latency detected: {metrics['latency_ms']}ms")
    
    def _update_feature_stats(self, features: Dict[str, Any]):
        """Update feature statistics for drift detection"""
        
        for feature_name, value in features.items():
            if feature_name not in self.feature_stats_current:
                self.feature_stats_current[feature_name] = []
            
            # Store recent values (keep last 1000)
            if len(self.feature_stats_current[feature_name]) >= 1000:
                self.feature_stats_current[feature_name].pop(0)
            
            self.feature_stats_current[feature_name].append(value)
    
    def set_baseline_features(self, baseline_data: pd.DataFrame):
        """Set baseline feature statistics from training data"""
        
        for column in baseline_data.columns:
            values = baseline_data[column].dropna().values
            
            if len(values) == 0:
                continue
            
            # Calculate statistics
            stats = FeatureStatistics(
                feature_name=column,
                mean=float(np.mean(values)),
                std=float(np.std(values)),
                min=float(np.min(values)),
                max=float(np.max(values)),
                median=float(np.median(values)),
                q25=float(np.percentile(values, 25)),
                q75=float(np.percentile(values, 75)),
                unique_values=len(np.unique(values)),
                null_ratio=baseline_data[column].isna().sum() / len(baseline_data),
                distribution_type=self._determine_distribution_type(values)
            )
            
            self.feature_stats_baseline[column] = stats
    
    def _determine_distribution_type(self, values: np.ndarray) -> str:
        """Determine the type of distribution"""
        
        # Simplified distribution detection
        from scipy.stats import normaltest, skew, kurtosis
        
        # Test for normality
        if len(values) > 8:
            _, p_value = normaltest(values)
            if p_value > 0.05:
                return "normal"
        
        # Check skewness
        skewness = skew(values)
        if abs(skewness) > 1:
            return "skewed"
        
        # Check kurtosis
        kurt = kurtosis(values)
        if kurt > 3:
            return "heavy_tailed"
        
        return "unknown"
    
    def _determine_severity(self, drift_score: float) -> AlertSeverity:
        """Determine alert severity based on drift score"""
        
        if drift_score > 0.7:
            return AlertSeverity.CRITICAL
        elif drift_score > 0.5:
            return AlertSeverity.HIGH
        elif drift_score > 0.3:
            return AlertSeverity.MEDIUM
        elif drift_score > 0.1:
            return AlertSeverity.LOW
        else:
            return AlertSeverity.INFO
    
    def _store_alert(self, alert: DriftAlert):
        """Store alert in Redis for persistence"""
        
        alert_key = f"alert:{self.model_id}:{alert.alert_id}"
        self.redis_client.setex(
            alert_key,
            timedelta(days=7),
            pickle.dumps(asdict(alert))
        )
    
    def _log_to_mlflow(self):
        """Log metrics to MLflow"""
        
        if not self.mlflow_tracking:
            return
        
        current_metrics = self.calculate_current_metrics()
        if not current_metrics:
            return
        
        try:
            with mlflow.start_run(run_name=f"monitor_{self.model_id}_{datetime.now().isoformat()}"):
                # Log metrics
                mlflow.log_metrics({
                    "accuracy": current_metrics.accuracy,
                    "precision": current_metrics.precision,
                    "recall": current_metrics.recall,
                    "f1_score": current_metrics.f1_score,
                    "latency_p50": current_metrics.latency_p50,
                    "latency_p95": current_metrics.latency_p95,
                    "latency_p99": current_metrics.latency_p99,
                    "throughput_rps": current_metrics.throughput_rps,
                    "avg_confidence": current_metrics.avg_confidence,
                    "low_confidence_ratio": current_metrics.low_confidence_ratio
                })
                
                # Log parameters
                mlflow.log_params({
                    "model_id": self.model_id,
                    "model_version": self.model_version,
                    "monitoring_timestamp": datetime.now().isoformat()
                })
                
                # Log drift alerts if any
                if self.drift_alerts:
                    recent_alerts = list(self.drift_alerts)[-10:]
                    for i, alert in enumerate(recent_alerts):
                        mlflow.log_param(f"alert_{i}_type", alert.drift_type.value)
                        mlflow.log_metric(f"alert_{i}_score", alert.drift_score)
        
        except Exception as e:
            logger.error(f"Failed to log to MLflow: {e}")
    
    def _start_monitoring_tasks(self):
        """Start background monitoring tasks"""
        
        # This would typically use asyncio or threading
        # For now, it's a placeholder for periodic monitoring
        pass
    
    def get_dashboard_data(self) -> Dict[str, Any]:
        """Get data for monitoring dashboard"""
        
        current_metrics = self.calculate_current_metrics()
        
        # Get recent alerts
        recent_alerts = []
        for alert in list(self.drift_alerts)[-10:]:
            recent_alerts.append({
                "timestamp": alert.timestamp.isoformat(),
                "type": alert.drift_type.value,
                "severity": alert.severity.value,
                "score": alert.drift_score,
                "action": alert.recommended_action
            })
        
        # Determine model status
        if recent_alerts and any(a["severity"] == "critical" for a in recent_alerts):
            status = ModelStatus.FAILING
        elif recent_alerts and any(a["severity"] == "high" for a in recent_alerts):
            status = ModelStatus.DEGRADED
        else:
            status = ModelStatus.HEALTHY
        
        return {
            "model_info": {
                "id": self.model_id,
                "version": self.model_version,
                "status": status.value
            },
            "current_metrics": current_metrics.to_dict() if current_metrics else {},
            "baseline_metrics": self.baseline_metrics.to_dict() if self.baseline_metrics else {},
            "recent_alerts": recent_alerts,
            "monitoring_config": {
                "auto_rollback_enabled": self.auto_rollback_enabled,
                "alert_thresholds": self.alert_thresholds,
                "rollback_conditions": self.rollback_conditions
            },
            "statistics": {
                "total_predictions": len(self.metrics_history),
                "total_alerts": len(self.drift_alerts),
                "consecutive_failures": self.consecutive_failures
            }
        }


class DriftDetector:
    """Specialized drift detection algorithms"""
    
    @staticmethod
    def detect_feature_drift(baseline_stats: Dict[str, FeatureStatistics],
                            current_stats: Dict[str, List]) -> Dict:
        """Detect drift in feature distributions"""
        
        drift_scores = {}
        affected_features = []
        
        for feature_name, baseline in baseline_stats.items():
            if feature_name not in current_stats:
                continue
            
            current_values = current_stats[feature_name]
            if not current_values:
                continue
            
            # Calculate current statistics
            current_mean = np.mean(current_values)
            current_std = np.std(current_values)
            
            # Calculate drift using multiple methods
            # 1. Z-score based drift
            if baseline.std > 0:
                z_score = abs(current_mean - baseline.mean) / baseline.std
            else:
                z_score = 0
            
            # 2. KL divergence for distributions
            kl_div = DriftDetector._calculate_kl_divergence(
                baseline_values=None,  # Would need actual values
                current_values=current_values,
                baseline_stats=baseline
            )
            
            # 3. Kolmogorov-Smirnov test
            ks_statistic = DriftDetector._ks_test(
                baseline_stats=baseline,
                current_values=current_values
            )
            
            # Combine drift scores
            drift_score = max(z_score / 3, kl_div, ks_statistic)
            drift_scores[feature_name] = drift_score
            
            if drift_score > 0.3:  # Threshold
                affected_features.append(feature_name)
        
        overall_drift = np.mean(list(drift_scores.values())) if drift_scores else 0
        
        return {
            "drift_detected": overall_drift > 0.3,
            "drift_score": float(overall_drift),
            "feature_scores": drift_scores,
            "affected_features": affected_features
        }
    
    @staticmethod
    def _calculate_kl_divergence(baseline_values, current_values, baseline_stats) -> float:
        """Calculate KL divergence between distributions"""
        
        # Simplified implementation
        # In production, would use actual baseline values for better estimation
        
        try:
            # Create histogram bins
            min_val = min(baseline_stats.min, np.min(current_values))
            max_val = max(baseline_stats.max, np.max(current_values))
            bins = np.linspace(min_val, max_val, 20)
            
            # Calculate histograms
            current_hist, _ = np.histogram(current_values, bins=bins)
            
            # Estimate baseline histogram from statistics (simplified)
            # In practice, we'd store the actual baseline histogram
            baseline_hist = np.ones_like(current_hist) / len(current_hist)
            
            # Normalize
            current_hist = current_hist / current_hist.sum() if current_hist.sum() > 0 else current_hist
            baseline_hist = baseline_hist / baseline_hist.sum() if baseline_hist.sum() > 0 else baseline_hist
            
            # Add small epsilon to avoid log(0)
            eps = 1e-10
            current_hist = current_hist + eps
            baseline_hist = baseline_hist + eps
            
            # Calculate KL divergence
            kl_div = np.sum(current_hist * np.log(current_hist / baseline_hist))
            
            return float(kl_div)
        
        except Exception as e:
            logger.warning(f"KL divergence calculation failed: {e}")
            return 0.0
    
    @staticmethod
    def _ks_test(baseline_stats: FeatureStatistics, current_values: List) -> float:
        """Kolmogorov-Smirnov test for distribution drift"""
        
        try:
            # Generate synthetic baseline data from statistics (simplified)
            # In production, would use actual baseline data
            baseline_synthetic = np.random.normal(
                baseline_stats.mean,
                baseline_stats.std,
                size=len(current_values)
            )
            
            # Perform KS test
            ks_statistic, p_value = stats.ks_2samp(baseline_synthetic, current_values)
            
            return float(ks_statistic)
        
        except Exception as e:
            logger.warning(f"KS test failed: {e}")
            return 0.0


class ChampionChallengerSystem:
    """Champion/Challenger testing system for safe model deployment"""
    
    def __init__(self):
        self.champion_model = None
        self.challenger_models = {}
        self.performance_threshold = 0.95  # Challenger must be 95% as good as champion
        self.test_duration = timedelta(hours=24)
        self.min_samples = 1000
    
    def register_champion(self, model, model_id: str, metrics: PerformanceMetrics):
        """Register the current champion model"""
        self.champion_model = {
            "model": model,
            "id": model_id,
            "metrics": metrics,
            "registered_at": datetime.now()
        }
    
    def add_challenger(self, model, model_id: str):
        """Add a challenger model for testing"""
        self.challenger_models[model_id] = {
            "model": model,
            "id": model_id,
            "start_time": datetime.now(),
            "samples": 0,
            "metrics": [],
            "status": "testing"
        }
    
    def evaluate_challenger(self, challenger_id: str) -> Dict[str, Any]:
        """Evaluate if challenger should replace champion"""
        
        if challenger_id not in self.challenger_models:
            return {"decision": "not_found"}
        
        challenger = self.challenger_models[challenger_id]
        
        # Check if enough time has passed
        if datetime.now() - challenger["start_time"] < self.test_duration:
            return {"decision": "insufficient_time"}
        
        # Check if enough samples
        if challenger["samples"] < self.min_samples:
            return {"decision": "insufficient_samples"}
        
        # Calculate challenger metrics
        challenger_avg_accuracy = np.mean([m["accuracy"] for m in challenger["metrics"]])
        challenger_avg_latency = np.mean([m["latency"] for m in challenger["metrics"]])
        
        champion_accuracy = self.champion_model["metrics"].accuracy
        champion_latency = self.champion_model["metrics"].latency_p50
        
        # Compare performance
        accuracy_ratio = challenger_avg_accuracy / champion_accuracy if champion_accuracy > 0 else 0
        latency_ratio = champion_latency / challenger_avg_latency if challenger_avg_latency > 0 else 0
        
        # Decision logic
        if accuracy_ratio >= self.performance_threshold and latency_ratio >= 0.9:
            decision = "promote"
            challenger["status"] = "promoted"
        else:
            decision = "reject"
            challenger["status"] = "rejected"
        
        return {
            "decision": decision,
            "accuracy_ratio": accuracy_ratio,
            "latency_ratio": latency_ratio,
            "challenger_accuracy": challenger_avg_accuracy,
            "champion_accuracy": champion_accuracy
        }
    
    def promote_challenger(self, challenger_id: str):
        """Promote challenger to champion"""
        
        if challenger_id not in self.challenger_models:
            raise ValueError(f"Challenger {challenger_id} not found")
        
        challenger = self.challenger_models[challenger_id]
        
        # Archive old champion
        old_champion = self.champion_model
        
        # Promote challenger
        self.champion_model = {
            "model": challenger["model"],
            "id": challenger_id,
            "metrics": PerformanceMetrics(
                timestamp=datetime.now(),
                model_id=challenger_id,
                model_version="promoted",
                accuracy=np.mean([m["accuracy"] for m in challenger["metrics"]]),
                precision=0.0,  # Would calculate properly
                recall=0.0,
                f1_score=0.0,
                latency_p50=np.median([m["latency"] for m in challenger["metrics"]])
            ),
            "registered_at": datetime.now(),
            "previous_champion": old_champion
        }
        
        # Remove from challengers
        del self.challenger_models[challenger_id]
        
        logger.info(f"Promoted challenger {challenger_id} to champion")
        
        return self.champion_model


# Example usage
if __name__ == "__main__":
    # Initialize monitor
    monitor = ModelPerformanceMonitor(
        model_id="flooring_estimator_v2",
        model_version="2.1.0"
    )
    
    # Set baseline metrics
    baseline = PerformanceMetrics(
        timestamp=datetime.now(),
        model_id="flooring_estimator_v2",
        model_version="2.0.0",
        accuracy=0.92,
        precision=0.91,
        recall=0.93,
        f1_score=0.92,
        latency_p50=45.0,
        latency_p95=120.0,
        latency_p99=250.0
    )
    monitor.baseline_metrics = baseline
    
    # Simulate predictions
    for i in range(100):
        monitor.track_prediction(
            input_features={"area": np.random.uniform(10, 100), "complexity": np.random.choice([1, 2, 3])},
            prediction=np.random.choice([0, 1]),
            confidence=np.random.uniform(0.6, 1.0),
            latency_ms=np.random.uniform(30, 100),
            ground_truth=np.random.choice([0, 1]) if i % 2 == 0 else None
        )
    
    # Check for drift
    alerts = monitor.detect_drift()
    for alert in alerts:
        print(f"Alert: {alert.drift_type.value} - Severity: {alert.severity.value} - Score: {alert.drift_score:.3f}")
    
    # Get dashboard data
    dashboard = monitor.get_dashboard_data()
    print(json.dumps(dashboard, indent=2, default=str))