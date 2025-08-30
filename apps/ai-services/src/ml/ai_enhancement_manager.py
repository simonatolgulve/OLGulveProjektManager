"""
AI Enhancement Manager
Central orchestrator for all advanced AI features
Integrates transfer learning, A/B testing, confidence scoring, and optimization
"""

import os
import json
import logging
import asyncio
from typing import Dict, List, Optional, Any, Tuple
from datetime import datetime
from pathlib import Path
import numpy as np
import torch
import mlflow
from dataclasses import dataclass
import redis
import aioredis

# Import all AI enhancement modules
from .transfer_learning import TransferLearningPipeline, DataAugmentationStrategy
from .ab_testing import ABTestingFramework, ABTestConfig, ModelVariant
from .confidence_scoring import ConfidenceScoringSystem, PredictionResult, ValidationStatus
from .pipeline_optimization import PipelineOptimizer, GPUAccelerator, ModelEnsemble

logger = logging.getLogger(__name__)


@dataclass
class EnhancementConfig:
    """Configuration for AI enhancements"""
    enable_transfer_learning: bool = True
    enable_ab_testing: bool = True
    enable_confidence_scoring: bool = True
    enable_gpu_optimization: bool = True
    enable_model_ensemble: bool = False
    
    # Transfer learning settings
    fine_tune_epochs: int = 30
    fine_tune_batch_size: int = 32
    fine_tune_learning_rate: float = 0.001
    
    # A/B testing settings
    ab_test_duration_days: int = 7
    ab_test_min_samples: int = 1000
    ab_test_confidence_level: float = 0.95
    
    # Confidence settings
    confidence_threshold_review: float = 0.7
    confidence_threshold_reject: float = 0.3
    
    # Optimization settings
    target_fps: int = 30
    target_latency_ms: float = 50
    enable_batching: bool = True
    batch_size: int = 32


class AIEnhancementManager:
    """Main manager for all AI enhancement features"""
    
    def __init__(self, config: Optional[EnhancementConfig] = None):
        self.config = config or EnhancementConfig()
        
        # Initialize components
        self.transfer_pipeline = None
        self.ab_framework = None
        self.confidence_scorer = None
        self.pipeline_optimizer = None
        
        # Model registry
        self.models = {}
        self.active_model = None
        
        # Redis for coordination
        self.redis_client = None
        self._init_redis()
        
        # MLflow setup
        self._setup_mlflow()
        
        # Initialize components based on config
        self._initialize_components()
        
        logger.info("AI Enhancement Manager initialized")
    
    def _init_redis(self):
        """Initialize Redis connection"""
        try:
            self.redis_client = redis.Redis(
                host=os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', 6379)),
                password=os.getenv('REDIS_PASSWORD'),
                decode_responses=False
            )
            self.redis_client.ping()
        except Exception as e:
            logger.warning(f"Redis initialization failed: {e}")
            self.redis_client = None
    
    def _setup_mlflow(self):
        """Setup MLflow tracking"""
        mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
        mlflow.set_experiment('ai_enhancement_manager')
    
    def _initialize_components(self):
        """Initialize AI enhancement components"""
        
        if self.config.enable_transfer_learning:
            self.transfer_pipeline = TransferLearningPipeline(
                base_model='resnet50',
                num_classes=10,  # Danish flooring categories
                device='cuda' if torch.cuda.is_available() else 'cpu'
            )
            logger.info("Transfer learning pipeline initialized")
        
        if self.config.enable_ab_testing:
            self.ab_framework = ABTestingFramework(self.redis_client)
            logger.info("A/B testing framework initialized")
        
        if self.config.enable_confidence_scoring:
            self.confidence_scorer = ConfidenceScoringSystem(model_type="classification")
            self._setup_validation_rules()
            logger.info("Confidence scoring system initialized")
        
        if self.config.enable_gpu_optimization:
            self.pipeline_optimizer = PipelineOptimizer()
            logger.info("Pipeline optimizer initialized")
    
    def _setup_validation_rules(self):
        """Setup domain-specific validation rules"""
        from .confidence_scoring import RangeValidation, ConsistencyValidation
        
        # Add flooring-specific rules
        self.confidence_scorer.validation_rules.extend([
            RangeValidation("room_area", 1.0, 1000.0),  # Reasonable room sizes
            RangeValidation("material_quantity", 0.0, 10000.0),
            ConsistencyValidation("width", "length", "less_than"),  # Room dimensions
        ])
    
    async def fine_tune_model(self, training_data_path: str,
                             model_name: str = "flooring_classifier") -> Dict[str, Any]:
        """
        Fine-tune model for Danish flooring domain
        
        Args:
            training_data_path: Path to training data
            model_name: Name for the fine-tuned model
        
        Returns:
            Fine-tuning results
        """
        
        if not self.transfer_pipeline:
            raise ValueError("Transfer learning not enabled")
        
        logger.info(f"Starting fine-tuning for {model_name}")
        
        # Create data loaders
        train_loader, val_loader = self.transfer_pipeline.create_data_loaders(
            data_dir=training_data_path,
            batch_size=self.config.fine_tune_batch_size,
            val_split=0.2
        )
        
        # Start MLflow run
        with mlflow.start_run(run_name=f"fine_tune_{model_name}_{datetime.now().isoformat()}"):
            # Log configuration
            mlflow.log_params({
                "model_name": model_name,
                "base_model": self.transfer_pipeline.base_model_name,
                "epochs": self.config.fine_tune_epochs,
                "batch_size": self.config.fine_tune_batch_size,
                "learning_rate": self.config.fine_tune_learning_rate
            })
            
            # Fine-tune
            best_accuracy = self.transfer_pipeline.fine_tune(
                train_loader=train_loader,
                val_loader=val_loader,
                num_epochs=self.config.fine_tune_epochs,
                learning_rate=self.config.fine_tune_learning_rate,
                use_progressive_unfreezing=True
            )
            
            # Export model
            export_path = f"/app/models/{model_name}_fine_tuned.pt"
            self.transfer_pipeline.export_for_deployment(export_path)
            
            # Register model
            self.models[model_name] = {
                "path": export_path,
                "accuracy": best_accuracy,
                "timestamp": datetime.now().isoformat(),
                "status": "ready"
            }
            
            # Log model to MLflow
            mlflow.pytorch.log_model(
                self.transfer_pipeline.model,
                model_name,
                registered_model_name=model_name
            )
            
            results = {
                "model_name": model_name,
                "best_accuracy": best_accuracy,
                "export_path": export_path,
                "training_history": self.transfer_pipeline.training_history
            }
            
            # Save to Redis
            if self.redis_client:
                self.redis_client.setex(
                    f"model:fine_tuned:{model_name}",
                    86400 * 30,  # 30 days
                    json.dumps(results, default=str)
                )
        
        logger.info(f"Fine-tuning complete. Best accuracy: {best_accuracy:.2f}%")
        return results
    
    async def start_ab_test(self, control_model: str, variant_model: str,
                           test_name: str) -> str:
        """
        Start A/B test comparing two models
        
        Args:
            control_model: Name of control model
            variant_model: Name of variant model
            test_name: Name for the test
        
        Returns:
            Test ID
        """
        
        if not self.ab_framework:
            raise ValueError("A/B testing not enabled")
        
        # Create test configuration
        test_config = ABTestConfig(
            test_id=f"test_{datetime.now().strftime('%Y%m%d_%H%M%S')}",
            name=test_name,
            description=f"Comparing {control_model} vs {variant_model}",
            start_date=datetime.now(),
            end_date=None,
            traffic_allocation={
                ModelVariant.CONTROL: 0.5,
                ModelVariant.VARIANT_A: 0.5
            },
            metrics_to_track=["accuracy", "latency", "confidence", "user_feedback"],
            minimum_sample_size=self.config.ab_test_min_samples,
            confidence_level=self.config.ab_test_confidence_level
        )
        
        # Register models with variants
        self.ab_framework.model_registry[ModelVariant.CONTROL] = control_model
        self.ab_framework.model_registry[ModelVariant.VARIANT_A] = variant_model
        
        # Create test
        test_id = self.ab_framework.create_test(test_config)
        
        logger.info(f"Started A/B test {test_id}: {control_model} vs {variant_model}")
        
        return test_id
    
    async def process_with_enhancements(self, input_data: np.ndarray,
                                       user_id: Optional[str] = None,
                                       test_id: Optional[str] = None) -> Dict[str, Any]:
        """
        Process input with all AI enhancements
        
        Args:
            input_data: Input image or data
            user_id: User ID for A/B testing
            test_id: Active A/B test ID
        
        Returns:
            Enhanced prediction with confidence and metadata
        """
        
        start_time = datetime.now()
        
        # Determine which model to use
        model_variant = ModelVariant.CONTROL
        if test_id and user_id and self.ab_framework:
            model_variant = self.ab_framework.assign_variant(test_id, user_id)
        
        # Get model
        model = self._get_model_for_variant(model_variant)
        
        # Optimize if enabled
        if self.config.enable_gpu_optimization and self.pipeline_optimizer:
            if model not in self.pipeline_optimizer.models.values():
                # Optimize model
                input_shape = (1, *input_data.shape)
                optimization_results = self.pipeline_optimizer.optimize_pipeline(
                    model, input_shape
                )
                model = self.pipeline_optimizer.models.get("optimized", model)
        
        # Prepare input
        if isinstance(input_data, np.ndarray):
            input_tensor = torch.from_numpy(input_data).unsqueeze(0)
        else:
            input_tensor = input_data
        
        # Run inference
        with torch.no_grad():
            if self.config.enable_model_ensemble and len(self.models) > 1:
                # Use ensemble
                ensemble = self._create_ensemble()
                output = ensemble.predict(input_tensor, method="weighted")
            else:
                # Single model
                output = model(input_tensor)
        
        # Calculate confidence
        confidence_score = 0.5
        confidence_metrics = {}
        uncertainty = {}
        
        if self.config.enable_confidence_scoring and self.confidence_scorer:
            confidence_score, confidence_metrics = self.confidence_scorer.calculate_confidence(
                output.numpy()[0]
            )
            
            # Calculate uncertainty if using ensemble
            if self.config.enable_model_ensemble:
                # Get predictions from all models for uncertainty
                all_predictions = [m(input_tensor).numpy()[0] for m in self.models.values()]
                uncertainty = self.confidence_scorer.quantify_uncertainty(all_predictions)
        
        # Get prediction class
        prediction_class = torch.argmax(output, dim=-1).item()
        
        # Validate prediction
        validation_status = ValidationStatus.PASSED
        validation_errors = []
        
        if self.confidence_scorer:
            prediction_dict = {
                "class": prediction_class,
                "confidence": confidence_score
            }
            validation_status = self.confidence_scorer.validate_prediction(
                prediction_dict, {"input_shape": input_data.shape}
            )
        
        # Calculate processing time
        processing_time_ms = (datetime.now() - start_time).total_seconds() * 1000
        
        # Track in A/B test
        if test_id and self.ab_framework:
            self.ab_framework.track_request(
                test_id=test_id,
                variant=model_variant,
                latency_ms=processing_time_ms,
                success=validation_status == ValidationStatus.PASSED,
                confidence_score=confidence_score
            )
        
        # Determine if human review needed
        requires_review = (
            confidence_score < self.config.confidence_threshold_review or
            validation_status != ValidationStatus.PASSED
        )
        
        # Create result
        result = {
            "prediction": {
                "class": prediction_class,
                "confidence": confidence_score,
                "confidence_level": self.confidence_scorer.get_confidence_level(confidence_score).value
                if self.confidence_scorer else "unknown"
            },
            "confidence_metrics": confidence_metrics,
            "uncertainty": uncertainty,
            "validation": {
                "status": validation_status.value,
                "errors": validation_errors
            },
            "metadata": {
                "model_variant": model_variant.value,
                "processing_time_ms": processing_time_ms,
                "requires_review": requires_review,
                "timestamp": datetime.now().isoformat()
            }
        }
        
        # Create review item if needed
        if requires_review and self.confidence_scorer:
            prediction_result = PredictionResult(
                prediction_id=f"pred_{datetime.now().strftime('%Y%m%d%H%M%S')}",
                timestamp=datetime.now(),
                model_name=model_variant.value,
                model_version="v1.0",
                prediction=result["prediction"],
                raw_output=output.numpy()[0],
                confidence_score=confidence_score,
                confidence_level=self.confidence_scorer.get_confidence_level(confidence_score),
                uncertainty_score=uncertainty.get("total_uncertainty", 0),
                epistemic_uncertainty=uncertainty.get("epistemic_uncertainty", 0),
                aleatoric_uncertainty=uncertainty.get("aleatoric_uncertainty", 0),
                validation_status=validation_status,
                validation_errors=validation_errors,
                consistency_score=0.9,  # Would be calculated from multiple predictions
                input_features={"shape": input_data.shape},
                processing_time_ms=processing_time_ms,
                requires_human_review=requires_review,
                review_priority=self.confidence_scorer.get_review_priority(
                    confidence_score, validation_status
                )
            )
            
            review_item = self.confidence_scorer.create_review_item(prediction_result)
            result["review_item"] = review_item
            
            # Send to review queue
            await self._send_to_review(review_item)
        
        return result
    
    def _get_model_for_variant(self, variant: ModelVariant):
        """Get model for a specific variant"""
        if variant == ModelVariant.CONTROL:
            # Return current production model
            if self.active_model and self.active_model in self.models:
                model_info = self.models[self.active_model]
                # Load model from path
                model = torch.jit.load(model_info["path"])
                return model
        elif variant == ModelVariant.VARIANT_A:
            # Return variant model (latest fine-tuned)
            if self.models:
                latest_model = max(self.models.items(), 
                                 key=lambda x: x[1].get("timestamp", ""))
                model = torch.jit.load(latest_model[1]["path"])
                return model
        
        # Fallback to transfer pipeline model
        if self.transfer_pipeline:
            return self.transfer_pipeline.model
        
        raise ValueError(f"No model available for variant {variant}")
    
    def _create_ensemble(self) -> ModelEnsemble:
        """Create model ensemble from available models"""
        ensemble_models = []
        weights = []
        
        for model_name, model_info in self.models.items():
            model = torch.jit.load(model_info["path"])
            ensemble_models.append(model)
            # Weight by accuracy
            weights.append(model_info.get("accuracy", 0.5))
        
        # Normalize weights
        total_weight = sum(weights)
        weights = [w / total_weight for w in weights]
        
        return ModelEnsemble(ensemble_models, weights)
    
    async def _send_to_review(self, review_item: Dict[str, Any]):
        """Send item to human review queue"""
        if not self.redis_client:
            return
        
        try:
            # Add to review queue
            self.redis_client.lpush(
                "review_queue:ai_predictions",
                json.dumps(review_item, default=str)
            )
            
            # Publish notification
            self.redis_client.publish(
                "review_notifications",
                json.dumps({
                    "type": "new_review_item",
                    "priority": review_item["priority"],
                    "id": review_item["id"]
                })
            )
            
            logger.info(f"Sent prediction {review_item['id']} to review queue")
        
        except Exception as e:
            logger.error(f"Failed to send to review: {e}")
    
    async def analyze_ab_test(self, test_id: str) -> Dict[str, Any]:
        """
        Analyze A/B test results
        
        Args:
            test_id: Test ID to analyze
        
        Returns:
            Test analysis and recommendations
        """
        
        if not self.ab_framework:
            raise ValueError("A/B testing not enabled")
        
        # Get statistics
        stats = self.ab_framework.calculate_statistics(test_id)
        
        # Get dashboard data
        dashboard = self.ab_framework.get_dashboard_data(test_id)
        
        # Check for auto-deployment
        can_deploy = False
        if stats.get("winner") and stats["winner"] != "control":
            # Check if we have enough data
            min_samples_met = all(
                perf["request_count"] >= self.config.ab_test_min_samples
                for perf in dashboard["performance_metrics"].values()
            )
            
            if min_samples_met:
                can_deploy = True
        
        analysis = {
            "test_id": test_id,
            "statistics": stats,
            "dashboard": dashboard,
            "can_deploy": can_deploy,
            "recommendation": stats.get("recommendation", "Continue testing")
        }
        
        # Log to MLflow
        with mlflow.start_run(run_name=f"ab_analysis_{test_id}"):
            mlflow.log_metrics({
                "control_accuracy": dashboard["performance_metrics"].get(
                    ModelVariant.CONTROL.value, {}
                ).get("accuracy", 0),
                "variant_accuracy": dashboard["performance_metrics"].get(
                    ModelVariant.VARIANT_A.value, {}
                ).get("accuracy", 0)
            })
            mlflow.log_dict(analysis, "analysis.json")
        
        return analysis
    
    async def deploy_winning_model(self, test_id: str) -> bool:
        """
        Deploy winning model from A/B test
        
        Args:
            test_id: Test ID
        
        Returns:
            True if deployment successful
        """
        
        if not self.ab_framework:
            return False
        
        def deployment_callback(variant_name: str):
            """Callback to deploy model"""
            # Get model for variant
            if variant_name == ModelVariant.VARIANT_A.value:
                # Set as active model
                if self.models:
                    latest_model = max(self.models.keys(), 
                                     key=lambda x: self.models[x].get("timestamp", ""))
                    self.active_model = latest_model
                    logger.info(f"Deployed model: {self.active_model}")
        
        # Auto-deploy
        deployed = self.ab_framework.auto_deploy_winner(test_id, deployment_callback)
        
        if deployed:
            # Update Redis
            if self.redis_client:
                self.redis_client.set(
                    "active_model",
                    self.active_model
                )
        
        return deployed
    
    def get_performance_report(self) -> Dict[str, Any]:
        """Get comprehensive performance report"""
        
        report = {
            "models": self.models,
            "active_model": self.active_model,
            "optimization": {}
        }
        
        # Add optimization report
        if self.pipeline_optimizer:
            report["optimization"] = self.pipeline_optimizer.get_optimization_report()
        
        # Add confidence analysis
        if self.confidence_scorer:
            report["confidence_analysis"] = self.confidence_scorer.analyze_patterns()
        
        # Add A/B test summary
        if self.ab_framework:
            active_tests = []
            for test_id, config in self.ab_framework.active_tests.items():
                if config.enabled:
                    active_tests.append({
                        "test_id": test_id,
                        "name": config.name,
                        "start_date": config.start_date.isoformat()
                    })
            report["active_ab_tests"] = active_tests
        
        return report
    
    def cleanup(self):
        """Cleanup resources"""
        
        if self.pipeline_optimizer:
            self.pipeline_optimizer.cleanup()
        
        logger.info("AI Enhancement Manager cleaned up")


async def main():
    """Example usage of AI Enhancement Manager"""
    
    # Create configuration
    config = EnhancementConfig(
        enable_transfer_learning=True,
        enable_ab_testing=True,
        enable_confidence_scoring=True,
        enable_gpu_optimization=torch.cuda.is_available(),
        enable_model_ensemble=False
    )
    
    # Initialize manager
    manager = AIEnhancementManager(config)
    
    # Example: Fine-tune a model
    # results = await manager.fine_tune_model(
    #     training_data_path="/data/flooring_dataset",
    #     model_name="flooring_v2"
    # )
    
    # Example: Start A/B test
    # test_id = await manager.start_ab_test(
    #     control_model="flooring_v1",
    #     variant_model="flooring_v2",
    #     test_name="V2 Model Test"
    # )
    
    # Example: Process with enhancements
    sample_input = np.random.randn(3, 224, 224).astype(np.float32)
    result = await manager.process_with_enhancements(
        input_data=sample_input,
        user_id="test_user",
        test_id=None
    )
    
    print("Enhanced prediction result:")
    print(json.dumps(result, indent=2, default=str))
    
    # Get performance report
    report = manager.get_performance_report()
    print("\nPerformance report:")
    print(json.dumps(report, indent=2, default=str))
    
    # Cleanup
    manager.cleanup()


if __name__ == "__main__":
    asyncio.run(main())