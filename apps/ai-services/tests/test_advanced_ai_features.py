"""
Comprehensive tests for advanced AI enhancement features
Tests transfer learning, confidence scoring, and pipeline optimization
"""

import pytest
import numpy as np
import torch
import torch.nn as nn
from unittest.mock import Mock, patch, MagicMock
import json
import tempfile
import os
from datetime import datetime
import sys

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))

# Import modules to test
from ml.transfer_learning import (
    TransferLearningPipeline, 
    FlooringDataset,
    DataAugmentationStrategy
)
from ml.ab_testing import (
    ABTestingFramework,
    ABTestConfig,
    ModelVariant,
    ModelPerformance
)
from ml.confidence_scoring import (
    ConfidenceScoringSystem,
    PredictionResult,
    ConfidenceLevel,
    ValidationStatus,
    RangeValidation,
    ConsistencyValidation
)
from ml.pipeline_optimization import (
    GPUAccelerator,
    ModelEnsemble,
    BatchProcessor,
    PipelineOptimizer,
    OptimizationMetrics
)


class TestTransferLearning:
    """Tests for transfer learning pipeline"""
    
    @pytest.fixture
    def pipeline(self):
        """Create transfer learning pipeline"""
        return TransferLearningPipeline(
            base_model='resnet50',
            num_classes=10,
            device='cpu'  # Use CPU for testing
        )
    
    @pytest.fixture
    def mock_data(self):
        """Create mock training data"""
        from PIL import Image
        
        # Create temporary directory with mock images
        with tempfile.TemporaryDirectory() as tmpdir:
            # Create class directories
            for i in range(3):
                class_dir = os.path.join(tmpdir, f'class_{i}')
                os.makedirs(class_dir, exist_ok=True)
                
                # Create dummy images
                for j in range(5):
                    img = Image.new('RGB', (224, 224), color=(i*50, j*50, 0))
                    img.save(os.path.join(class_dir, f'img_{j}.jpg'))
            
            yield tmpdir
    
    def test_pipeline_initialization(self, pipeline):
        """Test pipeline initialization"""
        assert pipeline.base_model_name == 'resnet50'
        assert pipeline.num_classes == 10
        assert pipeline.device == 'cpu'
        assert pipeline.model is not None
    
    def test_freeze_layers(self, pipeline):
        """Test layer freezing for transfer learning"""
        # Count trainable parameters before
        trainable_before = sum(p.numel() for p in pipeline.model.parameters() 
                              if p.requires_grad)
        
        # Freeze layers
        pipeline.freeze_layers(freeze_ratio=0.7)
        
        # Count trainable parameters after
        trainable_after = sum(p.numel() for p in pipeline.model.parameters() 
                             if p.requires_grad)
        
        assert trainable_after < trainable_before
    
    def test_data_augmentation(self):
        """Test data augmentation strategies"""
        augmentations = DataAugmentationStrategy.get_flooring_augmentations()
        
        # Create dummy image tensor
        image = torch.randn(3, 224, 224)
        
        # Apply augmentations
        from torchvision.transforms import ToPILImage, ToTensor
        to_pil = ToPILImage()
        to_tensor = ToTensor()
        
        pil_image = to_pil(image)
        augmented = augmentations(pil_image)
        augmented_tensor = to_tensor(augmented)
        
        # Check output shape is preserved
        assert augmented_tensor.shape == image.shape
    
    def test_mixup_augmentation(self):
        """Test mixup data augmentation"""
        data = torch.randn(4, 3, 224, 224)
        targets = torch.tensor([0, 1, 2, 1])
        
        mixed_data, targets1, targets2, lam = DataAugmentationStrategy.mixup(
            data, targets, alpha=0.2
        )
        
        assert mixed_data.shape == data.shape
        assert 0 <= lam <= 1
        assert len(targets2) == len(targets)
    
    def test_checkpoint_save_load(self, pipeline, tmp_path):
        """Test model checkpointing and recovery"""
        # Save checkpoint
        checkpoint_path = tmp_path / "test_checkpoint.pth"
        pipeline.optimizer = torch.optim.Adam(pipeline.model.parameters())
        pipeline.save_checkpoint(epoch=5, val_acc=0.92)
        
        # Create new pipeline and load checkpoint
        new_pipeline = TransferLearningPipeline(
            base_model='resnet50',
            num_classes=10,
            device='cpu'
        )
        new_pipeline.optimizer = torch.optim.Adam(new_pipeline.model.parameters())
        
        # Load checkpoint
        epoch = new_pipeline.load_checkpoint(
            str(pipeline.checkpoint_dir / 'best_model.pth')
        )
        
        assert epoch == 5
    
    def test_export_for_deployment(self, pipeline, tmp_path):
        """Test model export for production"""
        output_path = str(tmp_path / "deployed_model.pt")
        pipeline.export_for_deployment(output_path)
        
        assert os.path.exists(output_path)
        assert os.path.exists(output_path.replace('.pt', '_metadata.json'))
        
        # Load metadata
        with open(output_path.replace('.pt', '_metadata.json'), 'r') as f:
            metadata = json.load(f)
        
        assert metadata['base_model'] == 'resnet50'
        assert metadata['num_classes'] == 10


class TestABTesting:
    """Tests for A/B testing framework"""
    
    @pytest.fixture
    def framework(self):
        """Create A/B testing framework"""
        with patch('redis.Redis'):
            return ABTestingFramework()
    
    @pytest.fixture
    def test_config(self):
        """Create test configuration"""
        return ABTestConfig(
            test_id="test_001",
            name="Test Model Comparison",
            description="Testing new model",
            start_date=datetime.now(),
            end_date=None,
            traffic_allocation={
                ModelVariant.CONTROL: 0.5,
                ModelVariant.VARIANT_A: 0.5
            },
            metrics_to_track=["accuracy", "latency"],
            minimum_sample_size=100,
            confidence_level=0.95
        )
    
    def test_create_test(self, framework, test_config):
        """Test creating A/B test"""
        test_id = framework.create_test(test_config)
        
        assert test_id == "test_001"
        assert test_id in framework.active_tests
        assert test_id in framework.performance_data
    
    def test_traffic_allocation(self, framework, test_config):
        """Test traffic allocation consistency"""
        framework.create_test(test_config)
        
        # Test multiple users
        assignments = {}
        for i in range(1000):
            user_id = f"user_{i}"
            variant = framework.assign_variant("test_001", user_id)
            
            if variant not in assignments:
                assignments[variant] = 0
            assignments[variant] += 1
        
        # Check distribution is roughly 50/50
        control_ratio = assignments[ModelVariant.CONTROL] / 1000
        assert 0.45 <= control_ratio <= 0.55
    
    def test_sticky_sessions(self, framework, test_config):
        """Test that users get same variant on repeat visits"""
        framework.create_test(test_config)
        
        user_id = "test_user"
        
        # Get initial assignment
        first_variant = framework.assign_variant("test_001", user_id)
        
        # Get assignment again
        second_variant = framework.assign_variant("test_001", user_id)
        
        assert first_variant == second_variant
    
    def test_track_metrics(self, framework, test_config):
        """Test metric tracking"""
        framework.create_test(test_config)
        
        # Track some requests
        framework.track_request(
            test_id="test_001",
            variant=ModelVariant.CONTROL,
            latency_ms=50.0,
            success=True,
            confidence_score=0.95,
            accuracy=0.92
        )
        
        perf = framework.performance_data["test_001"][ModelVariant.CONTROL]
        
        assert perf.request_count == 1
        assert perf.success_count == 1
        assert perf.avg_latency_ms == 50.0
        assert perf.accuracy == 0.92
    
    def test_statistical_significance(self, framework, test_config):
        """Test statistical significance calculation"""
        framework.create_test(test_config)
        
        # Simulate traffic with clear winner
        for i in range(200):
            # Control: 80% success rate
            framework.track_request(
                "test_001", ModelVariant.CONTROL,
                latency_ms=50, success=(i % 10 < 8)
            )
            
            # Variant A: 90% success rate
            framework.track_request(
                "test_001", ModelVariant.VARIANT_A,
                latency_ms=45, success=(i % 10 < 9)
            )
        
        # Calculate statistics
        stats = framework.calculate_statistics("test_001")
        
        assert "variants" in stats
        assert ModelVariant.VARIANT_A.value in stats["variants"]
        
        # Should detect variant A as winner
        assert stats["winner"] == ModelVariant.VARIANT_A.value
    
    def test_auto_deployment(self, framework, test_config):
        """Test automatic deployment of winner"""
        framework.create_test(test_config)
        
        # Simulate clear winner
        for i in range(200):
            framework.track_request(
                "test_001", ModelVariant.CONTROL,
                latency_ms=50, success=(i % 10 < 7)
            )
            framework.track_request(
                "test_001", ModelVariant.VARIANT_A,
                latency_ms=45, success=(i % 10 < 9)
            )
        
        # Mock deployment callback
        deployment_called = False
        def mock_deploy(variant):
            nonlocal deployment_called
            deployment_called = True
        
        # Auto deploy
        framework.auto_deploy_winner("test_001", mock_deploy)
        
        assert deployment_called


class TestConfidenceScoring:
    """Tests for confidence scoring system"""
    
    @pytest.fixture
    def scorer(self):
        """Create confidence scorer"""
        return ConfidenceScoringSystem(model_type="classification")
    
    def test_classification_confidence(self, scorer):
        """Test confidence calculation for classification"""
        # High confidence prediction
        logits_high = np.array([5.0, 0.1, -2.0, -1.0])
        conf_high, metrics_high = scorer.calculate_confidence(logits_high)
        
        assert 0.8 <= conf_high <= 1.0
        assert "max_probability" in metrics_high
        assert "entropy" in metrics_high
        
        # Low confidence prediction
        logits_low = np.array([1.0, 0.9, 0.8, 0.7])
        conf_low, metrics_low = scorer.calculate_confidence(logits_low)
        
        assert conf_low < conf_high
    
    def test_uncertainty_quantification(self, scorer):
        """Test uncertainty quantification"""
        # Ensemble predictions with high agreement
        predictions_agree = [
            np.array([5.0, 0.1, -2.0]),
            np.array([4.9, 0.2, -1.9]),
            np.array([5.1, 0.0, -2.1])
        ]
        
        uncertainty_low = scorer.quantify_uncertainty(predictions_agree)
        
        # Ensemble predictions with disagreement
        predictions_disagree = [
            np.array([2.0, 1.9, -2.0]),
            np.array([0.1, 3.0, -1.0]),
            np.array([1.5, 1.5, 1.5])
        ]
        
        uncertainty_high = scorer.quantify_uncertainty(predictions_disagree)
        
        assert uncertainty_high["epistemic_uncertainty"] > uncertainty_low["epistemic_uncertainty"]
    
    def test_validation_rules(self, scorer):
        """Test prediction validation"""
        # Add validation rules
        scorer.validation_rules.append(
            RangeValidation("confidence", 0.0, 1.0)
        )
        scorer.validation_rules.append(
            ConsistencyValidation("width", "height", "less_than")
        )
        
        # Valid prediction
        valid_pred = {"confidence": 0.85, "width": 10, "height": 20}
        status = scorer.validate_prediction(valid_pred, {})
        assert status == ValidationStatus.PASSED
        
        # Invalid prediction
        invalid_pred = {"confidence": 1.5, "width": 30, "height": 20}
        status = scorer.validate_prediction(invalid_pred, {})
        assert status == ValidationStatus.FAILED
    
    def test_confidence_levels(self, scorer):
        """Test confidence level categorization"""
        assert scorer.get_confidence_level(0.98) == ConfidenceLevel.VERY_HIGH
        assert scorer.get_confidence_level(0.87) == ConfidenceLevel.HIGH
        assert scorer.get_confidence_level(0.75) == ConfidenceLevel.MEDIUM
        assert scorer.get_confidence_level(0.55) == ConfidenceLevel.LOW
        assert scorer.get_confidence_level(0.3) == ConfidenceLevel.VERY_LOW
    
    def test_review_priority(self, scorer):
        """Test review priority assignment"""
        assert scorer.get_review_priority(0.2, ValidationStatus.PASSED) == "CRITICAL"
        assert scorer.get_review_priority(0.4, ValidationStatus.PASSED) == "HIGH"
        assert scorer.get_review_priority(0.6, ValidationStatus.PASSED) == "MEDIUM"
        assert scorer.get_review_priority(0.8, ValidationStatus.PASSED) == "LOW"
        assert scorer.get_review_priority(0.8, ValidationStatus.FAILED) == "CRITICAL"
    
    def test_create_review_item(self, scorer):
        """Test review item creation"""
        result = PredictionResult(
            prediction_id="test_123",
            timestamp=datetime.now(),
            model_name="test_model",
            model_version="v1.0",
            prediction={"class": "flooring", "confidence": 0.65},
            raw_output=np.array([1.0, 0.5, -0.5]),
            confidence_score=0.65,
            confidence_level=ConfidenceLevel.LOW,
            uncertainty_score=0.3,
            epistemic_uncertainty=0.2,
            aleatoric_uncertainty=0.1,
            validation_status=ValidationStatus.NEEDS_REVIEW,
            validation_errors=["Low confidence"],
            consistency_score=0.85,
            input_features={"image": "test.jpg"},
            processing_time_ms=25.0,
            requires_human_review=True,
            review_priority="HIGH"
        )
        
        review_item = scorer.create_review_item(result)
        
        assert review_item["id"] == "test_123"
        assert review_item["priority"] == "HIGH"
        assert review_item["status"] == "PENDING"
        assert "review_guidance" in review_item


class TestPipelineOptimization:
    """Tests for pipeline optimization"""
    
    @pytest.fixture
    def simple_model(self):
        """Create simple test model"""
        class SimpleModel(nn.Module):
            def __init__(self):
                super().__init__()
                self.conv = nn.Conv2d(3, 16, 3, padding=1)
                self.pool = nn.MaxPool2d(2)
                self.fc = nn.Linear(16 * 112 * 112, 10)
            
            def forward(self, x):
                x = torch.relu(self.conv(x))
                x = self.pool(x)
                x = x.view(x.size(0), -1)
                x = self.fc(x)
                return x
        
        return SimpleModel()
    
    @pytest.fixture
    def gpu_accelerator(self):
        """Create GPU accelerator"""
        return GPUAccelerator(device_id=0)
    
    def test_gpu_detection(self, gpu_accelerator):
        """Test GPU detection"""
        # Will be False in CI, True if GPU available
        assert isinstance(gpu_accelerator.gpu_available, bool)
        
        if gpu_accelerator.gpu_available:
            assert gpu_accelerator.gpu_properties is not None
    
    @pytest.mark.skipif(not torch.cuda.is_available(), reason="GPU not available")
    def test_mixed_precision(self, gpu_accelerator, simple_model):
        """Test mixed precision optimization"""
        optimized = gpu_accelerator._apply_mixed_precision(simple_model)
        
        # Check if model is in half precision
        for param in optimized.parameters():
            if param.dtype == torch.float16:
                break
        else:
            pytest.fail("No parameters in FP16")
    
    def test_quantization(self, gpu_accelerator, simple_model):
        """Test model quantization"""
        quantized = gpu_accelerator._apply_quantization(simple_model)
        
        # Check model is quantized
        assert any('quantized' in str(module) for module in quantized.modules())
    
    def test_model_ensemble(self, simple_model):
        """Test model ensemble"""
        models = [simple_model, simple_model, simple_model]
        ensemble = ModelEnsemble(models, weights=[0.5, 0.3, 0.2])
        
        # Test prediction
        input_data = torch.randn(2, 3, 224, 224)
        
        # Average ensemble
        avg_pred = ensemble.predict(input_data, method="average")
        assert avg_pred.shape == (2, 10)
        
        # Weighted ensemble
        weighted_pred = ensemble.predict(input_data, method="weighted")
        assert weighted_pred.shape == (2, 10)
    
    def test_batch_processor(self, simple_model):
        """Test batch processing"""
        processor = BatchProcessor(simple_model, batch_size=4)
        processor.start()
        
        # Add items
        for i in range(10):
            data = np.random.randn(3, 224, 224).astype(np.float32)
            success = processor.add_item(f"item_{i}", data)
            assert success
        
        # Get results
        results_received = 0
        for _ in range(10):
            result = processor.get_result(timeout=2.0)
            if result:
                results_received += 1
        
        # Should get some results (may not be all 10 due to batching)
        assert results_received > 0
        
        # Get statistics
        stats = processor.get_statistics()
        assert "total_processed" in stats
        
        processor.stop()
    
    def test_pipeline_optimizer(self, simple_model):
        """Test complete pipeline optimization"""
        optimizer = PipelineOptimizer()
        
        # Run optimization
        input_shape = (4, 3, 224, 224)
        results = optimizer.optimize_pipeline(simple_model, input_shape)
        
        assert "baseline" in results
        assert "optimized" in results
        assert "improvement" in results
        assert "techniques_applied" in results
        
        # Should show some improvement (even if minimal on CPU)
        assert results["improvement"]["speedup"] >= 1.0
        
        # Get report
        report = optimizer.get_optimization_report()
        assert "configuration" in report
        assert "performance_targets" in report
        
        optimizer.cleanup()
    
    def test_auto_tuning(self):
        """Test automatic parameter tuning"""
        optimizer = PipelineOptimizer()
        
        # Create mock validation data
        validation_data = [
            (np.random.randn(3, 224, 224), 0)
            for _ in range(10)
        ]
        
        # Run auto-tuning
        best_config = optimizer.auto_tune(validation_data)
        
        assert "best_config" in best_config
        assert "best_score" in best_config
        assert best_config["best_score"] > 0


@pytest.mark.integration
class TestIntegration:
    """Integration tests for all components"""
    
    def test_end_to_end_pipeline(self):
        """Test complete AI enhancement pipeline"""
        
        # 1. Initialize transfer learning
        transfer_pipeline = TransferLearningPipeline(
            base_model='resnet50',
            num_classes=5,
            device='cpu'
        )
        
        # 2. Setup A/B testing
        ab_framework = ABTestingFramework()
        test_config = ABTestConfig(
            test_id="integration_test",
            name="Integration Test",
            description="Testing integrated pipeline",
            start_date=datetime.now(),
            end_date=None,
            traffic_allocation={
                ModelVariant.CONTROL: 0.5,
                ModelVariant.VARIANT_A: 0.5
            },
            metrics_to_track=["accuracy"],
            minimum_sample_size=10
        )
        ab_framework.create_test(test_config)
        
        # 3. Setup confidence scoring
        scorer = ConfidenceScoringSystem(model_type="classification")
        
        # 4. Setup optimization
        optimizer = PipelineOptimizer()
        
        # 5. Process sample data
        sample_input = torch.randn(1, 3, 224, 224)
        
        # Get model prediction
        with torch.no_grad():
            output = transfer_pipeline.model(sample_input)
        
        # Calculate confidence
        confidence, metrics = scorer.calculate_confidence(output.numpy()[0])
        
        # Track in A/B test
        variant = ab_framework.assign_variant("integration_test", "test_user")
        ab_framework.track_request(
            "integration_test",
            variant,
            latency_ms=25.0,
            success=True,
            confidence_score=confidence,
            accuracy=0.9
        )
        
        # Check everything worked
        assert confidence > 0
        assert variant in [ModelVariant.CONTROL, ModelVariant.VARIANT_A]
        
        # Cleanup
        optimizer.cleanup()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])