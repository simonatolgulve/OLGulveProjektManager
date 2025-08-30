"""
MLOps Integration Module - Ties together monitoring, interpretability, and orchestration
Provides unified interface for production ML systems
"""

import os
import json
import logging
from typing import Dict, List, Optional, Any, Union
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
import torch
import mlflow
from dataclasses import dataclass
import asyncio
import redis

# Import our modules
from monitoring import (
    ModelPerformanceMonitor,
    ChampionChallengerSystem,
    PerformanceMetrics,
    ModelStatus
)
from interpretability import (
    ModelExplainer,
    ExplanationResult
)
from orchestration import (
    PipelineOrchestrator,
    MLPipelineBuilder,
    PipelineTask,
    ResourceType
)
from ml.ab_testing import ABTestingFramework, ABTestConfig, ModelVariant
from ml.confidence_scoring import ConfidenceScoringSystem

logger = logging.getLogger(__name__)


@dataclass
class MLOpsConfig:
    """Configuration for MLOps system"""
    model_id: str
    model_version: str
    
    # Monitoring
    enable_monitoring: bool = True
    enable_drift_detection: bool = True
    auto_rollback: bool = True
    monitoring_interval_seconds: int = 60
    
    # Interpretability
    enable_explanations: bool = True
    explanation_methods: List[str] = None
    explanation_sample_rate: float = 0.1  # Explain 10% of predictions
    
    # Orchestration
    enable_orchestration: bool = True
    pipeline_schedule: Optional[str] = None
    resource_limits: Dict[str, float] = None
    
    # A/B Testing
    enable_ab_testing: bool = False
    ab_test_config: Optional[ABTestConfig] = None
    
    # MLflow
    mlflow_tracking_uri: str = "http://localhost:5000"
    mlflow_experiment_name: str = "mlops_production"


class MLOpsSystem:
    """Unified MLOps system for production ML"""
    
    def __init__(self, config: MLOpsConfig):
        self.config = config
        
        # Initialize components
        self.monitor = None
        self.explainer = None
        self.orchestrator = None
        self.ab_tester = None
        self.confidence_scorer = None
        self.champion_challenger = None
        
        # Redis for coordination
        self.redis_client = redis.Redis(
            host=os.getenv('REDIS_HOST', 'localhost'),
            port=int(os.getenv('REDIS_PORT', 6379)),
            decode_responses=False
        )
        
        # MLflow setup
        mlflow.set_tracking_uri(config.mlflow_tracking_uri)
        mlflow.set_experiment(config.mlflow_experiment_name)
        
        # Initialize components based on config
        self._initialize_components()
        
        # Start background tasks
        self._start_background_tasks()
    
    def _initialize_components(self):
        """Initialize MLOps components based on configuration"""
        
        # Monitoring
        if self.config.enable_monitoring:
            self.monitor = ModelPerformanceMonitor(
                model_id=self.config.model_id,
                model_version=self.config.model_version
            )
            self.monitor.auto_rollback_enabled = self.config.auto_rollback
            
            logger.info("Monitoring system initialized")
        
        # Champion/Challenger
        self.champion_challenger = ChampionChallengerSystem()
        
        # Confidence Scoring
        self.confidence_scorer = ConfidenceScoringSystem()
        
        # Orchestration
        if self.config.enable_orchestration:
            self.orchestrator = PipelineOrchestrator()
            logger.info("Orchestration system initialized")
        
        # A/B Testing
        if self.config.enable_ab_testing and self.config.ab_test_config:
            self.ab_tester = ABTestingFramework()
            self.ab_tester.create_test(self.config.ab_test_config)
            logger.info(f"A/B test created: {self.config.ab_test_config.test_id}")
    
    def _start_background_tasks(self):
        """Start background monitoring and maintenance tasks"""
        
        if self.config.enable_monitoring:
            # Would typically use asyncio or threading
            # This is a placeholder for periodic monitoring
            pass
    
    async def predict_with_monitoring(self, 
                                     model,
                                     input_data: Union[np.ndarray, torch.Tensor],
                                     user_id: Optional[str] = None) -> Dict[str, Any]:
        """Make prediction with full MLOps features"""
        
        start_time = datetime.now()
        result = {
            "prediction_id": f"pred_{datetime.now().timestamp()}",
            "timestamp": datetime.now().isoformat()
        }
        
        try:
            # A/B Testing - select model variant
            if self.config.enable_ab_testing and user_id:
                variant = self.ab_tester.assign_variant(
                    self.config.ab_test_config.test_id,
                    user_id
                )
                result["model_variant"] = variant.value
                # Would select appropriate model based on variant
            
            # Make prediction
            if isinstance(model, torch.nn.Module):
                with torch.no_grad():
                    if isinstance(input_data, np.ndarray):
                        input_tensor = torch.tensor(input_data, dtype=torch.float32)
                    else:
                        input_tensor = input_data
                    
                    prediction_output = model(input_tensor.unsqueeze(0) if input_tensor.dim() == 1 else input_tensor)
                    prediction = prediction_output.numpy()
            else:
                if isinstance(input_data, torch.Tensor):
                    input_data = input_data.numpy()
                prediction = model.predict(input_data.reshape(1, -1))
            
            result["prediction"] = prediction.tolist() if isinstance(prediction, np.ndarray) else prediction
            
            # Confidence scoring
            confidence_result = self.confidence_scorer.calculate_confidence(
                prediction_output if 'prediction_output' in locals() else prediction
            )
            result["confidence_score"] = confidence_result.confidence_score
            result["confidence_level"] = confidence_result.confidence_level.value
            result["uncertainty"] = {
                "epistemic": confidence_result.epistemic_uncertainty,
                "aleatoric": confidence_result.aleatoric_uncertainty
            }
            
            # Calculate latency
            latency_ms = (datetime.now() - start_time).total_seconds() * 1000
            result["latency_ms"] = latency_ms
            
            # Monitoring
            if self.config.enable_monitoring:
                # Extract features for monitoring
                features = {}
                if isinstance(input_data, np.ndarray):
                    for i, val in enumerate(input_data.flatten()[:10]):  # Limit to first 10 features
                        features[f"feature_{i}"] = float(val)
                
                self.monitor.track_prediction(
                    input_features=features,
                    prediction=np.argmax(prediction) if len(prediction.shape) > 1 else prediction[0],
                    confidence=result["confidence_score"],
                    latency_ms=latency_ms
                )
                
                # Check for drift
                if self.config.enable_drift_detection:
                    drift_alerts = self.monitor.detect_drift()
                    if drift_alerts:
                        result["drift_alerts"] = [
                            {
                                "type": alert.drift_type.value,
                                "severity": alert.severity.value,
                                "score": alert.drift_score
                            }
                            for alert in drift_alerts
                        ]
            
            # Interpretability
            if self.config.enable_explanations:
                # Sample for explanation (not every prediction)
                if np.random.random() < self.config.explanation_sample_rate:
                    if self.explainer is None:
                        self.explainer = ModelExplainer(model)
                    
                    explanation = self.explainer.explain(
                        input_data,
                        methods=self.config.explanation_methods or ["shap", "lime"]
                    )
                    
                    result["explanation"] = {
                        "feature_importance": explanation.feature_importance,
                        "top_features": sorted(
                            explanation.feature_importance.items(),
                            key=lambda x: abs(x[1]),
                            reverse=True
                        )[:5],
                        "fidelity_score": explanation.fidelity_score,
                        "complexity_score": explanation.complexity_score
                    }
            
            # Track in MLflow
            with mlflow.start_run(run_name=f"inference_{result['prediction_id']}"):
                mlflow.log_params({
                    "model_id": self.config.model_id,
                    "model_version": self.config.model_version,
                    "confidence_level": result["confidence_level"]
                })
                mlflow.log_metrics({
                    "confidence_score": result["confidence_score"],
                    "latency_ms": latency_ms,
                    "epistemic_uncertainty": result["uncertainty"]["epistemic"],
                    "aleatoric_uncertainty": result["uncertainty"]["aleatoric"]
                })
            
            # A/B Test tracking
            if self.config.enable_ab_testing and user_id:
                self.ab_tester.track_request(
                    test_id=self.config.ab_test_config.test_id,
                    variant=variant if 'variant' in locals() else ModelVariant.CONTROL,
                    latency_ms=latency_ms,
                    success=True,
                    confidence_score=result["confidence_score"]
                )
            
            result["status"] = "success"
            
        except Exception as e:
            logger.error(f"Prediction failed: {e}")
            result["status"] = "error"
            result["error"] = str(e)
            
            # Track error in monitoring
            if self.config.enable_monitoring:
                self.monitor.track_prediction(
                    input_features={},
                    prediction=None,
                    confidence=0.0,
                    latency_ms=(datetime.now() - start_time).total_seconds() * 1000
                )
        
        return result
    
    def create_training_pipeline(self, 
                                training_config: Dict[str, Any]) -> str:
        """Create and register a training pipeline"""
        
        if not self.config.enable_orchestration:
            raise ValueError("Orchestration is not enabled")
        
        # Build pipeline tasks
        tasks = []
        
        # Data loading task
        tasks.append(PipelineTask(
            task_id="load_data",
            name="Load Training Data",
            function=self._load_training_data,
            inputs={"path": training_config.get("data_path")},
            outputs=["training_data", "validation_data"],
            resource_requirements={
                ResourceType.MEMORY: training_config.get("memory_gb", 16)
            }
        ))
        
        # Preprocessing task
        tasks.append(PipelineTask(
            task_id="preprocess",
            name="Preprocess Data",
            function=self._preprocess_data,
            inputs={"training_data": "$training_data"},
            outputs=["processed_data"],
            dependencies=["load_data"],
            resource_requirements={
                ResourceType.CPU: training_config.get("cpu_cores", 4)
            }
        ))
        
        # Training task
        tasks.append(PipelineTask(
            task_id="train",
            name="Train Model",
            function=self._train_model,
            inputs={
                "data": "$processed_data",
                "config": training_config
            },
            outputs=["model", "metrics"],
            dependencies=["preprocess"],
            resource_requirements={
                ResourceType.GPU: training_config.get("gpu_count", 1),
                ResourceType.MEMORY: training_config.get("training_memory_gb", 32)
            }
        ))
        
        # Evaluation task
        tasks.append(PipelineTask(
            task_id="evaluate",
            name="Evaluate Model",
            function=self._evaluate_model,
            inputs={
                "model": "$model",
                "validation_data": "$validation_data"
            },
            outputs=["evaluation_metrics"],
            dependencies=["train", "load_data"],
            resource_requirements={
                ResourceType.GPU: 0.5
            }
        ))
        
        # Interpretability analysis
        if self.config.enable_explanations:
            tasks.append(PipelineTask(
                task_id="interpret",
                name="Generate Interpretability Report",
                function=self._generate_interpretability_report,
                inputs={
                    "model": "$model",
                    "data": "$validation_data"
                },
                outputs=["interpretability_report"],
                dependencies=["train", "load_data"],
                resource_requirements={
                    ResourceType.CPU: 2
                }
            ))
        
        # Champion/Challenger evaluation
        tasks.append(PipelineTask(
            task_id="champion_challenger",
            name="Champion/Challenger Evaluation",
            function=self._evaluate_champion_challenger,
            inputs={
                "model": "$model",
                "metrics": "$evaluation_metrics"
            },
            outputs=["deployment_decision"],
            dependencies=["evaluate"],
            resource_requirements={
                ResourceType.CPU: 1
            }
        ))
        
        # Create pipeline
        pipeline_id = f"training_{self.config.model_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        self.orchestrator.create_pipeline(pipeline_id, tasks)
        
        logger.info(f"Created training pipeline: {pipeline_id}")
        return pipeline_id
    
    def execute_training_pipeline(self, pipeline_id: str, 
                                 inputs: Dict[str, Any] = None) -> Dict[str, Any]:
        """Execute a training pipeline"""
        
        if not self.config.enable_orchestration:
            raise ValueError("Orchestration is not enabled")
        
        # Execute pipeline
        run = self.orchestrator.execute_pipeline(pipeline_id, inputs)
        
        # Wait for completion (in production, this would be async)
        while run.status.value in ["pending", "running"]:
            time.sleep(5)
            status = self.orchestrator.get_pipeline_status(run.run_id)
            logger.info(f"Pipeline status: {status['status']} - Progress: {status['progress']}")
        
        return {
            "run_id": run.run_id,
            "status": run.status.value,
            "duration": run.metrics.get("duration_seconds"),
            "artifacts": run.artifacts,
            "metrics": run.metrics
        }
    
    def get_system_health(self) -> Dict[str, Any]:
        """Get overall MLOps system health status"""
        
        health = {
            "timestamp": datetime.now().isoformat(),
            "model_id": self.config.model_id,
            "model_version": self.config.model_version,
            "components": {}
        }
        
        # Monitoring health
        if self.config.enable_monitoring and self.monitor:
            dashboard_data = self.monitor.get_dashboard_data()
            health["components"]["monitoring"] = {
                "status": dashboard_data["model_info"]["status"],
                "total_predictions": dashboard_data["statistics"]["total_predictions"],
                "total_alerts": dashboard_data["statistics"]["total_alerts"],
                "current_metrics": dashboard_data.get("current_metrics", {})
            }
        
        # Orchestration health
        if self.config.enable_orchestration and self.orchestrator:
            resource_util = self.orchestrator.resource_scheduler.get_resource_utilization()
            health["components"]["orchestration"] = {
                "status": "healthy",
                "resource_utilization": resource_util,
                "active_pipelines": len(self.orchestrator.pipelines),
                "active_runs": len(self.orchestrator.pipeline_runs)
            }
        
        # A/B Testing status
        if self.config.enable_ab_testing and self.ab_tester:
            ab_data = self.ab_tester.get_dashboard_data(self.config.ab_test_config.test_id)
            health["components"]["ab_testing"] = {
                "status": "active" if ab_data.get("test_info", {}).get("enabled") else "inactive",
                "test_id": self.config.ab_test_config.test_id,
                "winner": ab_data.get("winner"),
                "recommendation": ab_data.get("recommendation")
            }
        
        # Overall health determination
        component_statuses = []
        for component, data in health["components"].items():
            status = data.get("status", "unknown")
            if status in ["failing", "failed", "error"]:
                component_statuses.append("unhealthy")
            elif status in ["degraded", "warning"]:
                component_statuses.append("degraded")
            else:
                component_statuses.append("healthy")
        
        if "unhealthy" in component_statuses:
            health["overall_status"] = "unhealthy"
        elif "degraded" in component_statuses:
            health["overall_status"] = "degraded"
        else:
            health["overall_status"] = "healthy"
        
        return health
    
    # Pipeline task implementations (placeholders)
    def _load_training_data(self, path: str) -> tuple:
        """Load training data"""
        # Placeholder implementation
        logger.info(f"Loading data from {path}")
        return np.random.randn(1000, 10), np.random.randn(200, 10)
    
    def _preprocess_data(self, training_data: np.ndarray) -> np.ndarray:
        """Preprocess training data"""
        # Placeholder implementation
        logger.info("Preprocessing data")
        return training_data
    
    def _train_model(self, data: np.ndarray, config: Dict) -> tuple:
        """Train model"""
        # Placeholder implementation
        logger.info(f"Training model with config: {config}")
        return "trained_model", {"accuracy": 0.95, "loss": 0.05}
    
    def _evaluate_model(self, model: Any, validation_data: np.ndarray) -> Dict:
        """Evaluate model"""
        # Placeholder implementation
        logger.info("Evaluating model")
        return {"accuracy": 0.94, "precision": 0.93, "recall": 0.95}
    
    def _generate_interpretability_report(self, model: Any, data: np.ndarray) -> Dict:
        """Generate interpretability report"""
        # Placeholder implementation
        logger.info("Generating interpretability report")
        return {"top_features": ["feature_1", "feature_2"], "avg_confidence": 0.92}
    
    def _evaluate_champion_challenger(self, model: Any, metrics: Dict) -> str:
        """Evaluate champion/challenger decision"""
        # Placeholder implementation
        logger.info(f"Evaluating model with metrics: {metrics}")
        if metrics.get("accuracy", 0) > 0.9:
            return "promote_to_champion"
        return "keep_as_challenger"


# FastAPI integration for serving
def create_mlops_api(mlops_system: MLOpsSystem):
    """Create FastAPI app with MLOps endpoints"""
    
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel
    
    app = FastAPI(title="MLOps API", version="1.0.0")
    
    class PredictionRequest(BaseModel):
        input_data: List[float]
        user_id: Optional[str] = None
    
    class PredictionResponse(BaseModel):
        prediction_id: str
        prediction: Any
        confidence_score: float
        confidence_level: str
        latency_ms: float
        status: str
    
    @app.post("/predict", response_model=PredictionResponse)
    async def predict(request: PredictionRequest):
        """Make prediction with MLOps features"""
        
        # Load model (placeholder)
        model = None  # Would load actual model
        
        result = await mlops_system.predict_with_monitoring(
            model=model,
            input_data=np.array(request.input_data),
            user_id=request.user_id
        )
        
        if result["status"] == "error":
            raise HTTPException(status_code=500, detail=result.get("error"))
        
        return PredictionResponse(**result)
    
    @app.get("/health")
    async def health():
        """Get system health status"""
        return mlops_system.get_system_health()
    
    @app.post("/pipeline/train")
    async def create_training_pipeline(config: Dict[str, Any]):
        """Create and execute training pipeline"""
        
        pipeline_id = mlops_system.create_training_pipeline(config)
        result = mlops_system.execute_training_pipeline(pipeline_id)
        
        return result
    
    @app.get("/monitoring/drift")
    async def get_drift_alerts():
        """Get recent drift alerts"""
        
        if not mlops_system.monitor:
            raise HTTPException(status_code=400, detail="Monitoring not enabled")
        
        alerts = list(mlops_system.monitor.drift_alerts)
        return [
            {
                "timestamp": alert.timestamp.isoformat(),
                "type": alert.drift_type.value,
                "severity": alert.severity.value,
                "score": alert.drift_score,
                "action": alert.recommended_action
            }
            for alert in alerts[-10:]
        ]
    
    @app.get("/ab-test/results")
    async def get_ab_test_results():
        """Get A/B test results"""
        
        if not mlops_system.ab_tester:
            raise HTTPException(status_code=400, detail="A/B testing not enabled")
        
        return mlops_system.ab_tester.get_dashboard_data(
            mlops_system.config.ab_test_config.test_id
        )
    
    return app


# Example usage
if __name__ == "__main__":
    import time
    
    # Configure MLOps system
    config = MLOpsConfig(
        model_id="flooring_estimator",
        model_version="2.0.0",
        enable_monitoring=True,
        enable_drift_detection=True,
        auto_rollback=True,
        enable_explanations=True,
        explanation_methods=["shap", "lime"],
        enable_orchestration=True,
        enable_ab_testing=True,
        ab_test_config=ABTestConfig(
            test_id="flooring_v2_test",
            name="Flooring Model V2 Test",
            description="Testing improved flooring estimation model",
            start_date=datetime.now(),
            end_date=None,
            traffic_allocation={
                ModelVariant.CONTROL: 0.5,
                ModelVariant.VARIANT_A: 0.5
            },
            metrics_to_track=["accuracy", "latency", "confidence"],
            minimum_sample_size=1000
        )
    )
    
    # Initialize system
    mlops_system = MLOpsSystem(config)
    
    # Create training pipeline
    training_config = {
        "data_path": "/data/flooring_dataset.csv",
        "epochs": 100,
        "batch_size": 32,
        "learning_rate": 0.001,
        "gpu_count": 1,
        "memory_gb": 16
    }
    
    pipeline_id = mlops_system.create_training_pipeline(training_config)
    print(f"Created pipeline: {pipeline_id}")
    
    # Simulate predictions
    print("\nSimulating predictions...")
    for i in range(10):
        # Create dummy model
        from sklearn.ensemble import RandomForestClassifier
        model = RandomForestClassifier(n_estimators=10)
        model.fit(np.random.randn(100, 10), np.random.randint(0, 2, 100))
        
        # Make prediction
        result = asyncio.run(mlops_system.predict_with_monitoring(
            model=model,
            input_data=np.random.randn(10),
            user_id=f"user_{i}"
        ))
        
        print(f"Prediction {i+1}:")
        print(f"  - Confidence: {result.get('confidence_score', 0):.3f}")
        print(f"  - Level: {result.get('confidence_level', 'unknown')}")
        print(f"  - Latency: {result.get('latency_ms', 0):.1f}ms")
        
        time.sleep(0.5)
    
    # Get system health
    health = mlops_system.get_system_health()
    print(f"\nSystem Health: {json.dumps(health, indent=2, default=str)}")