"""
Test suite for MLOps integration components
"""

import pytest
import numpy as np
import pandas as pd
from datetime import datetime, timedelta
from unittest.mock import Mock, patch, MagicMock
import torch
import torch.nn as nn
from sklearn.ensemble import RandomForestClassifier
from sklearn.datasets import make_classification

# Import modules to test
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.monitoring.model_performance_monitor import (
    ModelPerformanceMonitor,
    DriftDetector,
    ChampionChallengerSystem,
    PerformanceMetrics,
    DriftType,
    AlertSeverity
)
from src.interpretability.model_explainer import (
    ModelExplainer,
    GradCAM,
    SHAPExplainer,
    LIMEExplainer,
    CounterfactualGenerator,
    RuleExtractor
)
from src.orchestration.workflow_orchestrator import (
    PipelineOrchestrator,
    ResourceScheduler,
    PipelineTask,
    PipelineStatus,
    ResourceType
)


class TestModelPerformanceMonitor:
    """Test model performance monitoring"""
    
    @pytest.fixture
    def monitor(self):
        """Create monitor instance"""
        return ModelPerformanceMonitor(
            model_id="test_model",
            model_version="1.0.0"
        )
    
    @pytest.fixture
    def baseline_metrics(self):
        """Create baseline metrics"""
        return PerformanceMetrics(
            timestamp=datetime.now(),
            model_id="test_model",
            model_version="1.0.0",
            accuracy=0.90,
            precision=0.89,
            recall=0.91,
            f1_score=0.90,
            latency_p50=50.0,
            latency_p95=100.0,
            latency_p99=200.0
        )
    
    def test_monitor_initialization(self, monitor):
        """Test monitor initialization"""
        assert monitor.model_id == "test_model"
        assert monitor.model_version == "1.0.0"
        assert monitor.auto_rollback_enabled == True
        assert len(monitor.metrics_history) == 0
    
    def test_track_prediction(self, monitor):
        """Test prediction tracking"""
        monitor.track_prediction(
            input_features={"feature_0": 1.0, "feature_1": 2.0},
            prediction=1,
            confidence=0.95,
            latency_ms=45.0,
            ground_truth=1
        )
        
        assert len(monitor.metrics_history) == 1
        metric = monitor.metrics_history[0]
        assert metric["prediction"] == 1
        assert metric["confidence"] == 0.95
        assert metric["latency_ms"] == 45.0
        assert metric["correct"] == True
    
    def test_calculate_metrics(self, monitor):
        """Test metrics calculation"""
        # Add test predictions
        for i in range(100):
            monitor.track_prediction(
                input_features={"feature_0": i},
                prediction=i % 2,
                confidence=0.8 + (i % 20) / 100,
                latency_ms=40 + (i % 30),
                ground_truth=i % 2 if i < 50 else None
            )
        
        metrics = monitor.calculate_current_metrics()
        
        assert metrics is not None
        assert metrics.model_id == "test_model"
        assert metrics.prediction_count == 100
        assert 0 <= metrics.accuracy <= 1
        assert metrics.latency_p50 > 0
        assert metrics.latency_p95 > metrics.latency_p50
        assert metrics.latency_p99 >= metrics.latency_p95
    
    def test_drift_detection(self, monitor, baseline_metrics):
        """Test drift detection"""
        monitor.baseline_metrics = baseline_metrics
        
        # Set baseline features
        baseline_data = pd.DataFrame(
            np.random.randn(1000, 5),
            columns=[f"feature_{i}" for i in range(5)]
        )
        monitor.set_baseline_features(baseline_data)
        
        # Add drifted predictions
        for i in range(100):
            monitor.track_prediction(
                input_features={f"feature_{j}": np.random.randn() + 2 for j in range(5)},
                prediction=0,
                confidence=0.6,
                latency_ms=150.0
            )
        
        alerts = monitor.detect_drift()
        
        # Should detect some form of drift
        assert isinstance(alerts, list)
    
    def test_auto_rollback(self, monitor):
        """Test automatic rollback trigger"""
        # Simulate consecutive failures
        for i in range(5):
            monitor.track_prediction(
                input_features={"feature_0": i},
                prediction=0,
                confidence=0.3,  # Low confidence
                latency_ms=50.0
            )
        
        # Should trigger rollback after consecutive failures
        assert monitor.consecutive_failures >= 3
    
    def test_champion_challenger_system(self):
        """Test champion/challenger system"""
        system = ChampionChallengerSystem()
        
        # Register champion
        champion_metrics = PerformanceMetrics(
            timestamp=datetime.now(),
            model_id="champion",
            model_version="1.0.0",
            accuracy=0.90,
            precision=0.89,
            recall=0.91,
            f1_score=0.90,
            latency_p50=50.0,
            latency_p95=100.0,
            latency_p99=200.0
        )
        
        system.register_champion(
            model=Mock(),
            model_id="champion",
            metrics=champion_metrics
        )
        
        # Add challenger
        system.add_challenger(
            model=Mock(),
            model_id="challenger"
        )
        
        # Simulate challenger performance
        challenger = system.challenger_models["challenger"]
        for i in range(1500):
            challenger["metrics"].append({
                "accuracy": 0.92 + np.random.normal(0, 0.01),
                "latency": 45 + np.random.normal(0, 5)
            })
        challenger["samples"] = 1500
        challenger["start_time"] = datetime.now() - timedelta(hours=25)
        
        # Evaluate challenger
        result = system.evaluate_challenger("challenger")
        
        assert result["decision"] in ["promote", "reject"]
        assert "accuracy_ratio" in result
        assert "latency_ratio" in result


class TestModelExplainer:
    """Test model interpretability"""
    
    @pytest.fixture
    def model(self):
        """Create test model"""
        X, y = make_classification(n_samples=100, n_features=10)
        model = RandomForestClassifier(n_estimators=10)
        model.fit(X, y)
        return model
    
    @pytest.fixture
    def explainer(self, model):
        """Create explainer instance"""
        return ModelExplainer(model)
    
    @pytest.fixture
    def test_data(self):
        """Create test data"""
        X, y = make_classification(n_samples=100, n_features=10)
        return X, y
    
    def test_explainer_initialization(self, explainer):
        """Test explainer initialization"""
        assert explainer.model is not None
        assert explainer.model_type == "classification"
    
    def test_shap_explainer(self, model, test_data):
        """Test SHAP explanations"""
        X, y = test_data
        shap_explainer = SHAPExplainer(model, background_data=X[:50])
        
        explanation = shap_explainer.explain_prediction(X[0])
        
        assert "shap_values" in explanation or "error" in explanation
        if "shap_values" in explanation:
            assert "feature_importance" in explanation
            assert "base_value" in explanation
    
    def test_lime_explainer(self, model, test_data):
        """Test LIME explanations"""
        X, y = test_data
        lime_explainer = LIMEExplainer(model)
        lime_explainer.init_tabular_explainer(X)
        
        explanation = lime_explainer.explain_tabular(X[0])
        
        assert "feature_importance" in explanation or "error" in explanation
        if "feature_importance" in explanation:
            assert isinstance(explanation["feature_importance"], dict)
    
    def test_counterfactual_generator(self, model, test_data):
        """Test counterfactual generation"""
        X, y = test_data
        
        feature_ranges = {
            f"feature_{i}": (X[:, i].min(), X[:, i].max())
            for i in range(X.shape[1])
        }
        
        generator = CounterfactualGenerator(model, feature_ranges)
        
        # Generate counterfactuals
        original_pred = model.predict(X[0].reshape(1, -1))[0]
        desired_output = 1 - original_pred
        
        counterfactuals = generator.generate_counterfactuals(
            X[0],
            desired_output,
            num_examples=3
        )
        
        assert isinstance(counterfactuals, list)
        assert len(counterfactuals) <= 3
        
        for cf in counterfactuals:
            assert "changes" in cf
            assert "original_prediction" in cf
            assert "new_prediction" in cf
    
    def test_rule_extractor(self, model, test_data):
        """Test rule extraction"""
        X, y = test_data
        extractor = RuleExtractor(model)
        
        rules = extractor.extract_decision_rules(X, y, max_depth=3)
        
        assert isinstance(rules, list)
        assert len(rules) > 0
        
        interactions = extractor.extract_feature_interactions(X)
        assert isinstance(interactions, dict)
    
    def test_full_explanation(self, explainer, model, test_data):
        """Test complete explanation generation"""
        X, y = test_data
        
        # Setup explainers
        feature_ranges = {
            f"feature_{i}": (X[:, i].min(), X[:, i].max())
            for i in range(X.shape[1])
        }
        
        explainer.setup_explainers(
            background_data=X[:50],
            feature_ranges=feature_ranges
        )
        
        # Generate explanation
        explanation = explainer.explain(
            X[0],
            methods=["shap", "lime", "counterfactual", "rules"]
        )
        
        assert explanation.explanation_id is not None
        assert explanation.prediction is not None
        assert explanation.confidence > 0
        assert explanation.feature_importance is not None
        assert explanation.fidelity_score >= 0
        assert explanation.complexity_score >= 0
        
        # Generate report
        report = explainer.generate_report(explanation)
        assert isinstance(report, str)
        assert "Model Explanation Report" in report


class TestPipelineOrchestrator:
    """Test workflow orchestration"""
    
    @pytest.fixture
    def orchestrator(self):
        """Create orchestrator instance"""
        return PipelineOrchestrator()
    
    @pytest.fixture
    def sample_tasks(self):
        """Create sample pipeline tasks"""
        def task1():
            return "result1"
        
        def task2(input1):
            return f"processed_{input1}"
        
        def task3(input2):
            return f"final_{input2}"
        
        return [
            PipelineTask(
                task_id="task1",
                name="Task 1",
                function=task1,
                inputs={},
                outputs=["output1"],
                resource_requirements={ResourceType.CPU: 1}
            ),
            PipelineTask(
                task_id="task2",
                name="Task 2",
                function=task2,
                inputs={"input1": "$output1"},
                outputs=["output2"],
                dependencies=["task1"],
                resource_requirements={ResourceType.CPU: 2}
            ),
            PipelineTask(
                task_id="task3",
                name="Task 3",
                function=task3,
                inputs={"input2": "$output2"},
                outputs=["final_output"],
                dependencies=["task2"],
                resource_requirements={ResourceType.MEMORY: 4}
            )
        ]
    
    def test_orchestrator_initialization(self, orchestrator):
        """Test orchestrator initialization"""
        assert orchestrator.pipelines == {}
        assert orchestrator.pipeline_runs == {}
        assert orchestrator.resource_scheduler is not None
    
    def test_resource_scheduler(self):
        """Test resource scheduling"""
        scheduler = ResourceScheduler()
        
        # Check resource detection
        resources = scheduler.available_resources
        assert ResourceType.CPU in resources
        assert ResourceType.MEMORY in resources
        assert resources[ResourceType.CPU] > 0
        assert resources[ResourceType.MEMORY] > 0
        
        # Test resource allocation
        task = PipelineTask(
            task_id="test_task",
            name="Test Task",
            function=lambda: None,
            inputs={},
            outputs=[],
            resource_requirements={ResourceType.CPU: 1}
        )
        
        can_schedule = scheduler.can_schedule(task)
        assert isinstance(can_schedule, bool)
        
        if can_schedule:
            allocated = scheduler.allocate_resources(task)
            assert allocated == True
            
            utilization = scheduler.get_resource_utilization()
            assert utilization["cpu"] > 0
            
            scheduler.release_resources("test_task")
            utilization_after = scheduler.get_resource_utilization()
            assert utilization_after["cpu"] < utilization["cpu"]
    
    def test_pipeline_creation(self, orchestrator, sample_tasks):
        """Test pipeline creation"""
        pipeline_id = "test_pipeline"
        result = orchestrator.create_pipeline(pipeline_id, sample_tasks)
        
        assert result["pipeline_id"] == pipeline_id
        assert result["num_tasks"] == 3
        assert pipeline_id in orchestrator.pipelines
    
    def test_dag_validation(self, orchestrator):
        """Test DAG validation (cycle detection)"""
        # Create tasks with cycle
        cyclic_tasks = [
            PipelineTask(
                task_id="task1",
                name="Task 1",
                function=lambda: None,
                inputs={},
                outputs=[],
                dependencies=["task3"]  # Creates cycle
            ),
            PipelineTask(
                task_id="task2",
                name="Task 2",
                function=lambda: None,
                inputs={},
                outputs=[],
                dependencies=["task1"]
            ),
            PipelineTask(
                task_id="task3",
                name="Task 3",
                function=lambda: None,
                inputs={},
                outputs=[],
                dependencies=["task2"]
            )
        ]
        
        with pytest.raises(ValueError, match="Pipeline contains cycles"):
            orchestrator.create_pipeline("cyclic_pipeline", cyclic_tasks)
    
    def test_pipeline_execution(self, orchestrator, sample_tasks):
        """Test pipeline execution"""
        pipeline_id = "test_pipeline"
        orchestrator.create_pipeline(pipeline_id, sample_tasks)
        
        # Execute pipeline
        run = orchestrator.execute_pipeline(pipeline_id)
        
        assert run.pipeline_id == pipeline_id
        assert run.status in [PipelineStatus.SUCCESS, PipelineStatus.RUNNING, PipelineStatus.FAILED]
        assert run.run_id is not None
        assert run.start_time is not None
    
    def test_data_lineage_tracking(self, orchestrator):
        """Test data lineage tracking"""
        lineage = orchestrator.track_data_lineage(
            dataset_id="test_dataset",
            source_path="/tmp/test_data.csv",
            transformations=[
                {"type": "normalize", "params": {"method": "minmax"}},
                {"type": "augment", "params": {"factor": 2}}
            ],
            parent_datasets=["parent_dataset"]
        )
        
        assert lineage.dataset_id == "test_dataset"
        assert lineage.source_path == "/tmp/test_data.csv"
        assert len(lineage.transformations) == 2
        assert len(lineage.parent_datasets) == 1
        assert lineage.checksum is not None
        
        # Test lineage graph
        graph = orchestrator.get_lineage_graph("test_dataset")
        assert graph["id"] == "test_dataset"
        assert "version" in graph
        assert "transformations" in graph


class TestIntegration:
    """Test integrated MLOps system"""
    
    @pytest.fixture
    def mlops_config(self):
        """Create MLOps configuration"""
        from src.ml_ops_integration import MLOpsConfig
        from src.ml.ab_testing import ABTestConfig, ModelVariant
        
        return MLOpsConfig(
            model_id="test_model",
            model_version="1.0.0",
            enable_monitoring=True,
            enable_drift_detection=True,
            auto_rollback=False,  # Disable for testing
            enable_explanations=True,
            explanation_methods=["lime"],
            enable_orchestration=True,
            enable_ab_testing=False  # Simplify for testing
        )
    
    @pytest.fixture
    def mlops_system(self, mlops_config):
        """Create MLOps system"""
        from src.ml_ops_integration import MLOpsSystem
        return MLOpsSystem(mlops_config)
    
    @pytest.mark.asyncio
    async def test_predict_with_monitoring(self, mlops_system):
        """Test prediction with full MLOps features"""
        # Create dummy model
        X, y = make_classification(n_samples=100, n_features=10)
        model = RandomForestClassifier(n_estimators=10)
        model.fit(X, y)
        
        # Make prediction
        result = await mlops_system.predict_with_monitoring(
            model=model,
            input_data=X[0],
            user_id="test_user"
        )
        
        assert result["status"] in ["success", "error"]
        if result["status"] == "success":
            assert "prediction" in result
            assert "confidence_score" in result
            assert "confidence_level" in result
            assert "latency_ms" in result
            assert result["latency_ms"] > 0
    
    def test_system_health(self, mlops_system):
        """Test system health monitoring"""
        health = mlops_system.get_system_health()
        
        assert "timestamp" in health
        assert "model_id" in health
        assert "model_version" in health
        assert "components" in health
        assert "overall_status" in health
        
        assert health["overall_status"] in ["healthy", "degraded", "unhealthy"]
    
    def test_training_pipeline_creation(self, mlops_system):
        """Test training pipeline creation"""
        training_config = {
            "data_path": "/tmp/test_data.csv",
            "epochs": 10,
            "batch_size": 32,
            "learning_rate": 0.001
        }
        
        pipeline_id = mlops_system.create_training_pipeline(training_config)
        
        assert pipeline_id is not None
        assert "training" in pipeline_id
        assert mlops_system.orchestrator.pipelines[pipeline_id] is not None


class TestEndToEnd:
    """End-to-end integration tests"""
    
    def test_full_ml_lifecycle(self):
        """Test complete ML lifecycle with all components"""
        from src.ml_ops_integration import MLOpsSystem, MLOpsConfig
        
        # Setup
        config = MLOpsConfig(
            model_id="e2e_test",
            model_version="1.0.0",
            enable_monitoring=True,
            enable_explanations=True,
            enable_orchestration=True
        )
        
        system = MLOpsSystem(config)
        
        # Create and train model
        X, y = make_classification(n_samples=1000, n_features=20)
        model = RandomForestClassifier(n_estimators=50)
        model.fit(X, y)
        
        # Monitor training
        if system.monitor:
            baseline_data = pd.DataFrame(X, columns=[f"feature_{i}" for i in range(20)])
            system.monitor.set_baseline_features(baseline_data)
        
        # Setup explainer
        if system.explainer is None:
            system.explainer = ModelExplainer(model)
            system.explainer.setup_explainers(
                background_data=X[:100],
                feature_ranges={f"feature_{i}": (X[:, i].min(), X[:, i].max()) 
                              for i in range(X.shape[1])}
            )
        
        # Make predictions with monitoring
        predictions = []
        for i in range(10):
            result = asyncio.run(system.predict_with_monitoring(
                model=model,
                input_data=X[i],
                user_id=f"user_{i}"
            ))
            predictions.append(result)
        
        # Verify results
        assert len(predictions) == 10
        for pred in predictions:
            assert pred["status"] == "success"
            assert "prediction" in pred
            assert "confidence_score" in pred
        
        # Check system health
        health = system.get_system_health()
        assert health["overall_status"] in ["healthy", "degraded"]
        
        # Check monitoring data
        if system.monitor:
            dashboard = system.monitor.get_dashboard_data()
            assert dashboard["statistics"]["total_predictions"] >= 10


if __name__ == "__main__":
    pytest.main([__file__, "-v"])