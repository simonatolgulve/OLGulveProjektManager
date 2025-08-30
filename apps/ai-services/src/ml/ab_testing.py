"""
A/B Testing Framework for Model Comparison
Implements systematic comparison of model variants
"""

import os
import json
import logging
import asyncio
from typing import Dict, List, Optional, Tuple, Any
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import numpy as np
from scipy import stats
import redis
import hashlib
import pickle
import mlflow
from collections import defaultdict

logger = logging.getLogger(__name__)


class ModelVariant(Enum):
    """Model variants for A/B testing"""
    CONTROL = "control"  # Current production model
    VARIANT_A = "variant_a"  # Fine-tuned model
    VARIANT_B = "variant_b"  # Alternative architecture
    VARIANT_C = "variant_c"  # Ensemble model


@dataclass
class ABTestConfig:
    """Configuration for A/B test"""
    test_id: str
    name: str
    description: str
    start_date: datetime
    end_date: Optional[datetime]
    traffic_allocation: Dict[ModelVariant, float]  # Traffic split percentages
    metrics_to_track: List[str]
    minimum_sample_size: int
    confidence_level: float = 0.95
    power: float = 0.8
    effect_size: float = 0.1
    enabled: bool = True


@dataclass
class ModelPerformance:
    """Performance metrics for a model variant"""
    variant: ModelVariant
    request_count: int
    success_count: int
    error_count: int
    avg_latency_ms: float
    p95_latency_ms: float
    p99_latency_ms: float
    accuracy: float
    confidence_scores: List[float]
    user_feedback_positive: int
    user_feedback_negative: int
    
    @property
    def success_rate(self) -> float:
        if self.request_count == 0:
            return 0.0
        return self.success_count / self.request_count
    
    @property
    def error_rate(self) -> float:
        if self.request_count == 0:
            return 0.0
        return self.error_count / self.request_count
    
    @property
    def feedback_score(self) -> float:
        total_feedback = self.user_feedback_positive + self.user_feedback_negative
        if total_feedback == 0:
            return 0.0
        return self.user_feedback_positive / total_feedback


class ABTestingFramework:
    """Main A/B testing framework for model comparison"""
    
    def __init__(self, redis_client: Optional[redis.Redis] = None):
        self.redis_client = redis_client or redis.Redis(
            host=os.getenv('REDIS_HOST', 'localhost'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            decode_responses=False
        )
        
        self.active_tests: Dict[str, ABTestConfig] = {}
        self.model_registry: Dict[ModelVariant, Any] = {}
        self.performance_data: Dict[str, Dict[ModelVariant, ModelPerformance]] = defaultdict(dict)
        
        # MLflow setup
        mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
        mlflow.set_experiment('ab_testing')
    
    def create_test(self, config: ABTestConfig) -> str:
        """Create a new A/B test"""
        # Validate traffic allocation
        total_traffic = sum(config.traffic_allocation.values())
        if abs(total_traffic - 1.0) > 0.001:
            raise ValueError(f"Traffic allocation must sum to 1.0, got {total_traffic}")
        
        # Store test configuration
        self.active_tests[config.test_id] = config
        
        # Persist to Redis
        self._save_test_config(config)
        
        # Initialize performance tracking
        for variant in config.traffic_allocation.keys():
            self.performance_data[config.test_id][variant] = ModelPerformance(
                variant=variant,
                request_count=0,
                success_count=0,
                error_count=0,
                avg_latency_ms=0.0,
                p95_latency_ms=0.0,
                p99_latency_ms=0.0,
                accuracy=0.0,
                confidence_scores=[],
                user_feedback_positive=0,
                user_feedback_negative=0
            )
        
        logger.info(f"Created A/B test: {config.test_id}")
        return config.test_id
    
    def assign_variant(self, test_id: str, user_id: str) -> ModelVariant:
        """Assign a user to a model variant based on traffic allocation"""
        config = self.active_tests.get(test_id)
        if not config or not config.enabled:
            return ModelVariant.CONTROL
        
        # Check if user already has an assignment (sticky sessions)
        cached_variant = self._get_cached_assignment(test_id, user_id)
        if cached_variant:
            return cached_variant
        
        # Hash user ID for consistent assignment
        hash_value = int(hashlib.md5(f"{test_id}:{user_id}".encode()).hexdigest(), 16)
        normalized_hash = (hash_value % 10000) / 10000.0
        
        # Assign based on traffic allocation
        cumulative_traffic = 0.0
        assigned_variant = ModelVariant.CONTROL
        
        for variant, allocation in config.traffic_allocation.items():
            cumulative_traffic += allocation
            if normalized_hash <= cumulative_traffic:
                assigned_variant = variant
                break
        
        # Cache assignment
        self._cache_assignment(test_id, user_id, assigned_variant)
        
        return assigned_variant
    
    def track_request(self, test_id: str, variant: ModelVariant, 
                     latency_ms: float, success: bool, 
                     confidence_score: float = None,
                     accuracy: float = None):
        """Track metrics for a request"""
        if test_id not in self.performance_data:
            return
        
        perf = self.performance_data[test_id][variant]
        
        # Update counters
        perf.request_count += 1
        if success:
            perf.success_count += 1
        else:
            perf.error_count += 1
        
        # Update latency (running average)
        perf.avg_latency_ms = (
            (perf.avg_latency_ms * (perf.request_count - 1) + latency_ms) 
            / perf.request_count
        )
        
        # Track confidence scores
        if confidence_score is not None:
            perf.confidence_scores.append(confidence_score)
            # Keep only last 1000 scores to avoid memory issues
            if len(perf.confidence_scores) > 1000:
                perf.confidence_scores = perf.confidence_scores[-1000:]
        
        # Update accuracy if provided
        if accuracy is not None:
            # Running average of accuracy
            perf.accuracy = (
                (perf.accuracy * (perf.request_count - 1) + accuracy) 
                / perf.request_count
            )
        
        # Store in Redis for persistence
        self._save_performance_data(test_id, variant, perf)
    
    def track_user_feedback(self, test_id: str, variant: ModelVariant, 
                           positive: bool):
        """Track user feedback for a variant"""
        if test_id not in self.performance_data:
            return
        
        perf = self.performance_data[test_id][variant]
        
        if positive:
            perf.user_feedback_positive += 1
        else:
            perf.user_feedback_negative += 1
        
        self._save_performance_data(test_id, variant, perf)
    
    def calculate_statistics(self, test_id: str) -> Dict[str, Any]:
        """Calculate statistical significance of test results"""
        config = self.active_tests.get(test_id)
        if not config:
            return {}
        
        performances = self.performance_data[test_id]
        
        # Get control and variant performances
        control_perf = performances.get(ModelVariant.CONTROL)
        if not control_perf:
            return {"error": "No control group data"}
        
        results = {
            "test_id": test_id,
            "test_name": config.name,
            "duration_days": (datetime.now() - config.start_date).days,
            "variants": {}
        }
        
        for variant, perf in performances.items():
            if variant == ModelVariant.CONTROL:
                continue
            
            # Calculate statistical significance vs control
            significance = self._calculate_significance(control_perf, perf, config)
            
            # Calculate lift
            lift = self._calculate_lift(control_perf, perf)
            
            results["variants"][variant.value] = {
                "sample_size": perf.request_count,
                "success_rate": perf.success_rate,
                "error_rate": perf.error_rate,
                "avg_latency_ms": perf.avg_latency_ms,
                "accuracy": perf.accuracy,
                "feedback_score": perf.feedback_score,
                "lift_vs_control": lift,
                "statistical_significance": significance,
                "confidence_interval": self._calculate_confidence_interval(perf, config)
            }
        
        # Add control metrics
        results["control"] = {
            "sample_size": control_perf.request_count,
            "success_rate": control_perf.success_rate,
            "error_rate": control_perf.error_rate,
            "avg_latency_ms": control_perf.avg_latency_ms,
            "accuracy": control_perf.accuracy,
            "feedback_score": control_perf.feedback_score
        }
        
        # Determine winner if test has sufficient data
        results["winner"] = self._determine_winner(performances, config)
        results["recommendation"] = self._generate_recommendation(results)
        
        return results
    
    def _calculate_significance(self, control: ModelPerformance, 
                               variant: ModelPerformance,
                               config: ABTestConfig) -> Dict[str, Any]:
        """Calculate statistical significance using appropriate tests"""
        
        # Success rate comparison (proportions test)
        success_significance = self._proportions_test(
            control.success_count, control.request_count,
            variant.success_count, variant.request_count,
            config.confidence_level
        )
        
        # Latency comparison (t-test)
        # Note: In production, you'd have the raw latency data
        latency_significance = {
            "significant": abs(control.avg_latency_ms - variant.avg_latency_ms) > 10,
            "p_value": 0.05  # Placeholder
        }
        
        # Accuracy comparison
        accuracy_diff = variant.accuracy - control.accuracy
        accuracy_significance = {
            "difference": accuracy_diff,
            "significant": abs(accuracy_diff) > config.effect_size
        }
        
        return {
            "success_rate": success_significance,
            "latency": latency_significance,
            "accuracy": accuracy_significance,
            "overall_significant": (
                success_significance["significant"] or 
                accuracy_significance["significant"]
            )
        }
    
    def _proportions_test(self, success_a: int, total_a: int,
                         success_b: int, total_b: int,
                         confidence_level: float) -> Dict[str, Any]:
        """Two-proportion z-test"""
        if total_a == 0 or total_b == 0:
            return {"significant": False, "p_value": 1.0}
        
        p_a = success_a / total_a
        p_b = success_b / total_b
        
        # Pooled proportion
        p_pool = (success_a + success_b) / (total_a + total_b)
        
        # Standard error
        se = np.sqrt(p_pool * (1 - p_pool) * (1/total_a + 1/total_b))
        
        if se == 0:
            return {"significant": False, "p_value": 1.0}
        
        # Z-score
        z = (p_b - p_a) / se
        
        # P-value (two-tailed)
        p_value = 2 * (1 - stats.norm.cdf(abs(z)))
        
        return {
            "significant": p_value < (1 - confidence_level),
            "p_value": p_value,
            "z_score": z,
            "effect_size": p_b - p_a
        }
    
    def _calculate_lift(self, control: ModelPerformance,
                       variant: ModelPerformance) -> Dict[str, float]:
        """Calculate lift metrics"""
        lift = {}
        
        if control.success_rate > 0:
            lift["success_rate"] = (
                (variant.success_rate - control.success_rate) / control.success_rate * 100
            )
        
        if control.accuracy > 0:
            lift["accuracy"] = (
                (variant.accuracy - control.accuracy) / control.accuracy * 100
            )
        
        if control.avg_latency_ms > 0:
            lift["latency"] = (
                (control.avg_latency_ms - variant.avg_latency_ms) / control.avg_latency_ms * 100
            )
        
        if control.feedback_score > 0:
            lift["feedback"] = (
                (variant.feedback_score - control.feedback_score) / control.feedback_score * 100
            )
        
        return lift
    
    def _calculate_confidence_interval(self, perf: ModelPerformance,
                                      config: ABTestConfig) -> Tuple[float, float]:
        """Calculate confidence interval for success rate"""
        if perf.request_count == 0:
            return (0.0, 0.0)
        
        p = perf.success_rate
        n = perf.request_count
        z = stats.norm.ppf((1 + config.confidence_level) / 2)
        
        # Wilson score interval
        denominator = 1 + z**2 / n
        center = (p + z**2 / (2*n)) / denominator
        margin = z * np.sqrt(p * (1-p) / n + z**2 / (4*n**2)) / denominator
        
        return (max(0, center - margin), min(1, center + margin))
    
    def _determine_winner(self, performances: Dict[ModelVariant, ModelPerformance],
                         config: ABTestConfig) -> Optional[str]:
        """Determine winning variant based on statistical significance"""
        
        control = performances.get(ModelVariant.CONTROL)
        if not control or control.request_count < config.minimum_sample_size:
            return None
        
        best_variant = None
        best_score = control.success_rate
        
        for variant, perf in performances.items():
            if variant == ModelVariant.CONTROL:
                continue
            
            if perf.request_count < config.minimum_sample_size:
                continue
            
            # Check statistical significance
            sig = self._proportions_test(
                control.success_count, control.request_count,
                perf.success_count, perf.request_count,
                config.confidence_level
            )
            
            if sig["significant"] and perf.success_rate > best_score:
                best_variant = variant
                best_score = perf.success_rate
        
        return best_variant.value if best_variant else "control"
    
    def _generate_recommendation(self, results: Dict[str, Any]) -> str:
        """Generate recommendation based on test results"""
        winner = results.get("winner")
        
        if not winner:
            return "Insufficient data to make a recommendation. Continue testing."
        
        if winner == "control":
            return "Keep the current production model. No significant improvement found."
        
        variant_data = results["variants"].get(winner)
        if not variant_data:
            return "Continue testing to gather more data."
        
        lift = variant_data.get("lift_vs_control", {})
        
        recommendation = f"Deploy {winner}. "
        
        if lift.get("accuracy", 0) > 5:
            recommendation += f"Accuracy improved by {lift['accuracy']:.1f}%. "
        
        if lift.get("latency", 0) > 10:
            recommendation += f"Latency improved by {lift['latency']:.1f}%. "
        
        if lift.get("feedback", 0) > 10:
            recommendation += f"User satisfaction improved by {lift['feedback']:.1f}%. "
        
        return recommendation
    
    def auto_deploy_winner(self, test_id: str, deployment_callback=None):
        """Automatically deploy winning variant"""
        results = self.calculate_statistics(test_id)
        winner = results.get("winner")
        
        if not winner or winner == "control":
            logger.info(f"No deployment needed for test {test_id}")
            return False
        
        # Log to MLflow
        with mlflow.start_run(run_name=f"deploy_{winner}_{datetime.now().isoformat()}"):
            mlflow.log_params({
                "test_id": test_id,
                "winner": winner,
                "deployment_time": datetime.now().isoformat()
            })
            
            mlflow.log_metrics({
                "lift_accuracy": results["variants"][winner]["lift_vs_control"].get("accuracy", 0),
                "lift_success_rate": results["variants"][winner]["lift_vs_control"].get("success_rate", 0),
                "final_accuracy": results["variants"][winner]["accuracy"]
            })
        
        # Execute deployment
        if deployment_callback:
            deployment_callback(winner)
            logger.info(f"Deployed {winner} from test {test_id}")
            return True
        
        return False
    
    def _save_test_config(self, config: ABTestConfig):
        """Save test configuration to Redis"""
        key = f"ab_test:config:{config.test_id}"
        self.redis_client.setex(
            key,
            timedelta(days=90),
            pickle.dumps(asdict(config))
        )
    
    def _save_performance_data(self, test_id: str, variant: ModelVariant,
                              perf: ModelPerformance):
        """Save performance data to Redis"""
        key = f"ab_test:perf:{test_id}:{variant.value}"
        self.redis_client.setex(
            key,
            timedelta(days=30),
            pickle.dumps(asdict(perf))
        )
    
    def _get_cached_assignment(self, test_id: str, user_id: str) -> Optional[ModelVariant]:
        """Get cached variant assignment for user"""
        key = f"ab_test:assignment:{test_id}:{user_id}"
        cached = self.redis_client.get(key)
        
        if cached:
            return ModelVariant(cached.decode())
        return None
    
    def _cache_assignment(self, test_id: str, user_id: str, variant: ModelVariant):
        """Cache variant assignment for user"""
        key = f"ab_test:assignment:{test_id}:{user_id}"
        self.redis_client.setex(
            key,
            timedelta(days=30),
            variant.value
        )
    
    def get_dashboard_data(self, test_id: str) -> Dict[str, Any]:
        """Get data for monitoring dashboard"""
        config = self.active_tests.get(test_id)
        if not config:
            return {}
        
        stats = self.calculate_statistics(test_id)
        performances = self.performance_data[test_id]
        
        return {
            "test_info": {
                "id": test_id,
                "name": config.name,
                "description": config.description,
                "start_date": config.start_date.isoformat(),
                "enabled": config.enabled,
                "traffic_allocation": {
                    k.value: v for k, v in config.traffic_allocation.items()
                }
            },
            "statistics": stats,
            "performance_metrics": {
                variant.value: {
                    "request_count": perf.request_count,
                    "success_rate": perf.success_rate,
                    "error_rate": perf.error_rate,
                    "avg_latency_ms": perf.avg_latency_ms,
                    "p95_latency_ms": perf.p95_latency_ms,
                    "accuracy": perf.accuracy,
                    "avg_confidence": np.mean(perf.confidence_scores) if perf.confidence_scores else 0,
                    "feedback_score": perf.feedback_score
                }
                for variant, perf in performances.items()
            },
            "recommendation": stats.get("recommendation", ""),
            "winner": stats.get("winner", None)
        }


class ModelComparator:
    """Utility for comparing multiple models"""
    
    @staticmethod
    def compare_models(models: Dict[str, Any], test_data, 
                       metrics: List[str]) -> Dict[str, Dict[str, float]]:
        """Compare multiple models on same test data"""
        results = {}
        
        for model_name, model in models.items():
            model_results = {}
            
            # Evaluate each metric
            for metric in metrics:
                if metric == "accuracy":
                    model_results[metric] = ModelComparator._evaluate_accuracy(model, test_data)
                elif metric == "latency":
                    model_results[metric] = ModelComparator._evaluate_latency(model, test_data)
                elif metric == "memory":
                    model_results[metric] = ModelComparator._evaluate_memory(model, test_data)
                elif metric == "robustness":
                    model_results[metric] = ModelComparator._evaluate_robustness(model, test_data)
            
            results[model_name] = model_results
        
        return results
    
    @staticmethod
    def _evaluate_accuracy(model, test_data) -> float:
        """Evaluate model accuracy"""
        # Implementation would evaluate model on test data
        return 0.95
    
    @staticmethod
    def _evaluate_latency(model, test_data) -> float:
        """Evaluate model inference latency"""
        import time
        
        latencies = []
        for _ in range(100):  # Sample evaluations
            start = time.time()
            # model.predict(sample)
            latencies.append((time.time() - start) * 1000)
        
        return np.percentile(latencies, 95)  # P95 latency
    
    @staticmethod
    def _evaluate_memory(model, test_data) -> float:
        """Evaluate model memory usage"""
        import tracemalloc
        
        tracemalloc.start()
        # model.predict(test_data)
        current, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        
        return peak / 1024 / 1024  # MB
    
    @staticmethod
    def _evaluate_robustness(model, test_data) -> float:
        """Evaluate model robustness to adversarial examples"""
        # Implementation would test with corrupted/adversarial inputs
        return 0.85


def main():
    """Example usage of A/B testing framework"""
    
    # Initialize framework
    ab_framework = ABTestingFramework()
    
    # Create test configuration
    test_config = ABTestConfig(
        test_id="flooring_model_v2",
        name="Fine-tuned Model vs Production",
        description="Testing fine-tuned model for Danish flooring",
        start_date=datetime.now(),
        end_date=None,
        traffic_allocation={
            ModelVariant.CONTROL: 0.5,
            ModelVariant.VARIANT_A: 0.5
        },
        metrics_to_track=["accuracy", "latency", "user_feedback"],
        minimum_sample_size=1000,
        confidence_level=0.95,
        effect_size=0.05
    )
    
    # Create test
    test_id = ab_framework.create_test(test_config)
    
    # Simulate requests
    for i in range(2000):
        user_id = f"user_{i}"
        
        # Assign variant
        variant = ab_framework.assign_variant(test_id, user_id)
        
        # Simulate request processing
        latency = np.random.normal(50, 10) if variant == ModelVariant.CONTROL else np.random.normal(45, 8)
        success = np.random.random() < (0.9 if variant == ModelVariant.CONTROL else 0.93)
        confidence = np.random.uniform(0.7, 1.0)
        accuracy = 0.9 if variant == ModelVariant.CONTROL else 0.93
        
        # Track metrics
        ab_framework.track_request(
            test_id=test_id,
            variant=variant,
            latency_ms=latency,
            success=success,
            confidence_score=confidence,
            accuracy=accuracy
        )
        
        # Simulate user feedback (10% provide feedback)
        if np.random.random() < 0.1:
            positive = np.random.random() < (0.8 if variant == ModelVariant.CONTROL else 0.85)
            ab_framework.track_user_feedback(test_id, variant, positive)
    
    # Calculate results
    results = ab_framework.calculate_statistics(test_id)
    print(json.dumps(results, indent=2, default=str))
    
    # Check for auto-deployment
    ab_framework.auto_deploy_winner(test_id)


if __name__ == "__main__":
    main()