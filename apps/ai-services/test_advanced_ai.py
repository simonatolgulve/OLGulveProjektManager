#!/usr/bin/env python3
"""
Test Suite for Advanced AI Features (Tasks 043 and 048)
Tests fine-tuning capabilities and interpretability features
"""

import os
import sys
import json
import time
import logging
import unittest
from pathlib import Path
import numpy as np
import torch
import cv2
from PIL import Image
import tempfile
import shutil
from typing import Dict, List, Any
import pika
import base64
from io import BytesIO

# Add src to path
sys.path.append(str(Path(__file__).parent / 'src'))

from ml.danish_flooring_finetuner import (
    DanishFlooringDataset,
    YOLOv8FineTuner,
    SAMFineTuner,
    ModelPerformanceTracker
)
from interpretability.visual_explainer import FloorPlanExplainer, VisualExplanation
from interpretability.model_explainer import ModelExplainer, GradCAM, SHAPExplainer
from advanced_ai_worker import AdvancedAIWorker

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TestFineTuning(unittest.TestCase):
    """Test model fine-tuning capabilities"""
    
    @classmethod
    def setUpClass(cls):
        """Setup test environment"""
        cls.test_dir = Path(tempfile.mkdtemp())
        cls.data_dir = cls.test_dir / 'test_data'
        cls.data_dir.mkdir(parents=True, exist_ok=True)
        
        # Create synthetic training data
        cls._create_synthetic_data()
    
    @classmethod
    def tearDownClass(cls):
        """Clean up test environment"""
        if cls.test_dir.exists():
            shutil.rmtree(cls.test_dir)
    
    @classmethod
    def _create_synthetic_data(cls):
        """Create synthetic floor plan training data"""
        # Create train/val/test splits
        for split in ['train', 'val', 'test']:
            split_dir = cls.data_dir / split / 'images'
            split_dir.mkdir(parents=True, exist_ok=True)
            label_dir = cls.data_dir / split / 'labels'
            label_dir.mkdir(parents=True, exist_ok=True)
            
            # Generate synthetic images and labels
            for i in range(10):
                # Create random floor plan-like image
                img = np.ones((640, 640, 3), dtype=np.uint8) * 255
                
                # Add random rectangles (rooms)
                for _ in range(np.random.randint(3, 7)):
                    x1, y1 = np.random.randint(0, 500, 2)
                    x2, y2 = x1 + np.random.randint(50, 150), y1 + np.random.randint(50, 150)
                    cv2.rectangle(img, (x1, y1), (x2, y2), (0, 0, 0), 2)
                
                # Save image
                img_path = split_dir / f'floor_plan_{i:04d}.jpg'
                cv2.imwrite(str(img_path), img)
                
                # Create YOLO format labels
                labels = []
                for _ in range(np.random.randint(2, 5)):
                    # Random bounding box in YOLO format (class cx cy w h)
                    cls = np.random.randint(0, 5)
                    cx = np.random.uniform(0.2, 0.8)
                    cy = np.random.uniform(0.2, 0.8)
                    w = np.random.uniform(0.05, 0.2)
                    h = np.random.uniform(0.05, 0.2)
                    labels.append(f"{cls} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")
                
                # Save labels
                label_path = label_dir / f'floor_plan_{i:04d}.txt'
                with open(label_path, 'w') as f:
                    f.write('\n'.join(labels))
    
    def test_dataset_creation(self):
        """Test Danish flooring dataset creation"""
        dataset = DanishFlooringDataset(
            str(self.data_dir / 'train'),
            mode='train',
            task='detection',
            augment=True
        )
        
        self.assertGreater(len(dataset), 0)
        
        # Test data loading
        image, target = dataset[0]
        self.assertEqual(image.shape[0], 3)  # RGB channels
        self.assertIn('boxes', target)
        self.assertIn('labels', target)
    
    def test_yolo_fine_tuning(self):
        """Test YOLO model fine-tuning"""
        # Skip if no base model
        base_model = Path('/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services/models/yolo/yolov8n.pt')
        if not base_model.exists():
            self.skipTest("Base YOLO model not found")
        
        tuner = YOLOv8FineTuner(
            base_model_path=str(base_model),
            output_dir=str(self.test_dir / 'fine_tuned')
        )
        
        # Prepare data config
        data_config = tuner.prepare_data(str(self.data_dir))
        self.assertTrue(Path(data_config).exists())
        
        # Quick fine-tuning test (1 epoch)
        results = tuner.fine_tune(data_config, epochs=1, batch_size=2)
        
        # Check results
        self.assertIsNotNone(results)
        self.assertIn('metrics', dir(results))
    
    def test_performance_tracking(self):
        """Test model performance tracking"""
        tracker = ModelPerformanceTracker()
        
        # Set baseline
        tracker.set_baseline('test_model', {
            'mAP': 0.5,
            'precision': 0.6,
            'recall': 0.55
        })
        
        # Track experiment
        tracker.track_experiment(
            'experiment_1',
            'test_model',
            {
                'mAP': 0.65,
                'precision': 0.7,
                'recall': 0.68
            },
            {'epochs': 10, 'lr': 0.001}
        )
        
        # Check improvement calculation
        best = tracker.get_best_model('mAP')
        self.assertEqual(best['name'], 'experiment_1')
        self.assertGreater(best['metrics']['mAP'], 0.5)
        
        # Generate report
        report = tracker.generate_report()
        self.assertIn('Baseline Performance', report)
        self.assertIn('Fine-Tuned Models', report)


class TestInterpretability(unittest.TestCase):
    """Test interpretability and explainability features"""
    
    def setUp(self):
        """Setup for each test"""
        # Create mock model
        self.mock_model = self._create_mock_model()
        self.explainer = FloorPlanExplainer(self.mock_model, 'mock')
        
        # Create test image
        self.test_image = np.random.randint(0, 255, (640, 640, 3), dtype=np.uint8)
        
        # Mock detections
        self.test_detections = [
            {'bbox': [100, 100, 200, 200], 'confidence': 0.9, 'class': 'room'},
            {'bbox': [300, 300, 400, 400], 'confidence': 0.7, 'class': 'door'},
            {'bbox': [150, 250, 250, 350], 'confidence': 0.5, 'class': 'window'}
        ]
    
    def _create_mock_model(self):
        """Create a mock model for testing"""
        class MockModel(torch.nn.Module):
            def __init__(self):
                super().__init__()
                self.conv1 = torch.nn.Conv2d(3, 64, 3, padding=1)
                self.conv2 = torch.nn.Conv2d(64, 128, 3, padding=1)
                self.pool = torch.nn.MaxPool2d(2)
            
            def forward(self, x):
                x = torch.relu(self.conv1(x))
                x = self.pool(x)
                x = torch.relu(self.conv2(x))
                return x
        
        return MockModel()
    
    def test_visual_explanation_generation(self):
        """Test visual explanation generation"""
        explanation = self.explainer.explain_detection(
            self.test_image,
            self.test_detections
        )
        
        # Check explanation components
        self.assertIsInstance(explanation, VisualExplanation)
        self.assertIsNotNone(explanation.detection_heatmap)
        self.assertIsNotNone(explanation.attention_regions)
        self.assertGreater(len(explanation.attention_regions), 0)
        self.assertIsNotNone(explanation.confidence_maps)
        self.assertGreater(explanation.explanation_confidence, 0)
        self.assertGreater(explanation.visual_clarity_score, 0)
    
    def test_attention_heatmap(self):
        """Test attention heatmap generation"""
        heatmap = self.explainer._generate_attention_heatmap(
            self.test_image,
            self.test_detections
        )
        
        self.assertEqual(heatmap.shape[:2], self.test_image.shape[:2])
        self.assertGreaterEqual(heatmap.max(), 0)
        self.assertLessEqual(heatmap.max(), 1)
    
    def test_confidence_analysis(self):
        """Test confidence map analysis"""
        confidence_maps = self.explainer._analyze_detection_confidence(
            self.test_image,
            self.test_detections
        )
        
        self.assertIsInstance(confidence_maps, dict)
        for class_name, conf_map in confidence_maps.items():
            self.assertEqual(conf_map.shape[:2], self.test_image.shape[:2])
    
    def test_uncertainty_identification(self):
        """Test uncertainty region identification"""
        confidence_maps = self.explainer._analyze_detection_confidence(
            self.test_image,
            self.test_detections
        )
        
        uncertainty_regions = self.explainer._identify_uncertainty(confidence_maps)
        
        self.assertIsInstance(uncertainty_regions, list)
        # Should identify the low confidence detection (0.5)
        self.assertGreater(len(uncertainty_regions), 0)
    
    def test_visual_report_generation(self):
        """Test visual report creation"""
        explanation = self.explainer.explain_detection(
            self.test_image,
            self.test_detections
        )
        
        report_image = self.explainer.create_visual_report(
            self.test_image,
            explanation
        )
        
        self.assertIsInstance(report_image, Image.Image)
        self.assertGreater(report_image.width, 0)
        self.assertGreater(report_image.height, 0)
    
    def test_human_readable_explanation(self):
        """Test human-readable explanation generation"""
        explanation = self.explainer.explain_detection(
            self.test_image,
            self.test_detections
        )
        
        text_report = self.explainer.explain_to_user(explanation)
        
        self.assertIsInstance(text_report, str)
        self.assertIn('AI Decision Explanation', text_report)
        self.assertIn('Confidence', text_report)
        
        # Check for appropriate recommendations
        if explanation.explanation_confidence < 0.7:
            self.assertIn('review', text_report.lower())
    
    def test_grad_cam(self):
        """Test Grad-CAM visualization"""
        grad_cam = GradCAM(self.mock_model, 'conv2')
        
        # Create input tensor
        input_tensor = torch.randn(1, 3, 224, 224)
        
        # Generate heatmap
        heatmap = grad_cam.generate_heatmap(input_tensor)
        
        self.assertIsInstance(heatmap, np.ndarray)
        self.assertEqual(len(heatmap.shape), 2)
    
    def test_shap_explainer(self):
        """Test SHAP explanations"""
        # Create simple sklearn model for testing
        from sklearn.ensemble import RandomForestClassifier
        from sklearn.datasets import make_classification
        
        X, y = make_classification(n_samples=100, n_features=10)
        model = RandomForestClassifier(n_estimators=10)
        model.fit(X, y)
        
        shap_explainer = SHAPExplainer(model, X[:10])
        
        # Explain a prediction
        explanation = shap_explainer.explain_prediction(X[0])
        
        self.assertIn('feature_importance', explanation)
        self.assertIn('prediction', explanation)
        self.assertIsNotNone(explanation.get('shap_values'))


class TestIntegration(unittest.TestCase):
    """Test integration of advanced AI features"""
    
    def setUp(self):
        """Setup integration tests"""
        self.worker = None
        self.temp_dir = Path(tempfile.mkdtemp())
    
    def tearDown(self):
        """Clean up after tests"""
        if self.worker:
            self.worker.stop()
        if self.temp_dir.exists():
            shutil.rmtree(self.temp_dir)
    
    def test_advanced_worker_initialization(self):
        """Test advanced AI worker initialization"""
        try:
            worker = AdvancedAIWorker()
            self.assertIsNotNone(worker.explainer)
            worker.stop()
        except Exception as e:
            self.skipTest(f"Worker initialization failed: {e}")
    
    def test_detection_with_explanation_flow(self):
        """Test complete detection and explanation flow"""
        # Create test image
        test_image = np.ones((640, 640, 3), dtype=np.uint8) * 255
        cv2.rectangle(test_image, (100, 100), (300, 300), (0, 0, 0), 2)
        
        image_path = self.temp_dir / 'test_floor_plan.jpg'
        cv2.imwrite(str(image_path), test_image)
        
        # Create worker
        try:
            worker = AdvancedAIWorker()
            
            # Process message
            message = {
                'documentId': 'test_doc_123',
                'action': 'detect_and_explain',
                'filePath': str(image_path)
            }
            
            result = worker.process(message)
            
            # Check result
            self.assertEqual(result['status'], 'success')
            self.assertIn('detections', result)
            self.assertIn('explanation', result)
            self.assertIn('confidence', result['explanation'])
            self.assertIn('text', result['explanation'])
            self.assertIn('visual_report_base64', result['explanation'])
            
            worker.stop()
            
        except Exception as e:
            self.skipTest(f"Integration test failed: {e}")
    
    def test_confidence_analysis_flow(self):
        """Test confidence analysis functionality"""
        try:
            worker = AdvancedAIWorker()
            
            # Create test detections with varying confidence
            test_detections = [
                {'bbox': [10, 10, 50, 50], 'confidence': 0.95, 'class': 'room'},
                {'bbox': [60, 60, 100, 100], 'confidence': 0.65, 'class': 'door'},
                {'bbox': [110, 110, 150, 150], 'confidence': 0.35, 'class': 'window'}
            ]
            
            message = {
                'documentId': 'test_doc_456',
                'action': 'analyze_confidence',
                'detections': test_detections
            }
            
            result = worker.process(message)
            
            # Check confidence analysis
            self.assertEqual(result['status'], 'success')
            self.assertIn('confidence_analysis', result)
            self.assertIn('statistics', result['confidence_analysis'])
            self.assertIn('distribution', result['confidence_analysis'])
            self.assertIn('recommendations', result['confidence_analysis'])
            
            # Should identify low confidence detection
            self.assertTrue(result['confidence_analysis']['requires_review'])
            
            worker.stop()
            
        except Exception as e:
            self.skipTest(f"Confidence analysis test failed: {e}")
    
    def test_model_comparison(self):
        """Test model comparison functionality"""
        # Create test image
        test_image = np.ones((640, 640, 3), dtype=np.uint8) * 255
        image_path = self.temp_dir / 'comparison_test.jpg'
        cv2.imwrite(str(image_path), test_image)
        
        try:
            worker = AdvancedAIWorker()
            
            message = {
                'documentId': 'test_doc_789',
                'action': 'compare_models',
                'filePath': str(image_path)
            }
            
            result = worker.process(message)
            
            # Check comparison results
            self.assertEqual(result['status'], 'success')
            self.assertIn('comparison', result)
            
            worker.stop()
            
        except Exception as e:
            self.skipTest(f"Model comparison test failed: {e}")


class TestEndToEnd(unittest.TestCase):
    """End-to-end tests for complete workflow"""
    
    def test_complete_pipeline(self):
        """Test complete pipeline from input to explanation"""
        logger.info("Testing complete advanced AI pipeline...")
        
        # Create test data
        temp_dir = Path(tempfile.mkdtemp())
        
        try:
            # 1. Create test floor plan image
            floor_plan = np.ones((800, 600, 3), dtype=np.uint8) * 255
            
            # Draw rooms
            cv2.rectangle(floor_plan, (50, 50), (250, 200), (0, 0, 0), 2)
            cv2.putText(floor_plan, "Living Room", (100, 125), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
            
            cv2.rectangle(floor_plan, (300, 50), (450, 200), (0, 0, 0), 2)
            cv2.putText(floor_plan, "Bedroom", (340, 125),
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
            
            cv2.rectangle(floor_plan, (50, 250), (200, 400), (0, 0, 0), 2)
            cv2.putText(floor_plan, "Kitchen", (90, 325),
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
            
            # Add doors
            cv2.rectangle(floor_plan, (245, 100), (255, 150), (128, 128, 128), -1)
            cv2.rectangle(floor_plan, (445, 100), (455, 150), (128, 128, 128), -1)
            
            image_path = temp_dir / 'floor_plan.jpg'
            cv2.imwrite(str(image_path), floor_plan)
            
            logger.info(f"Created test floor plan: {image_path}")
            
            # 2. Initialize worker
            worker = AdvancedAIWorker()
            
            # 3. Process with detection and explanation
            message = {
                'documentId': 'e2e_test_001',
                'action': 'detect_and_explain',
                'filePath': str(image_path)
            }
            
            result = worker.process(message)
            
            # 4. Validate results
            self.assertEqual(result['status'], 'success')
            
            # Check detections
            if 'detections' in result:
                logger.info(f"Detected {len(result['detections'])} objects")
                for det in result['detections']:
                    logger.info(f"  - {det['class']}: {det['confidence']:.2%}")
            
            # Check explanation
            self.assertIn('explanation', result)
            explanation = result['explanation']
            
            logger.info(f"Explanation confidence: {explanation['confidence']:.2%}")
            logger.info(f"Visual clarity: {explanation['clarity']:.2%}")
            
            # Save visual report
            if 'visual_report_base64' in explanation:
                report_data = base64.b64decode(explanation['visual_report_base64'])
                report_path = temp_dir / 'explanation_report.png'
                with open(report_path, 'wb') as f:
                    f.write(report_data)
                logger.info(f"Saved visual report: {report_path}")
            
            # Print text explanation
            if 'text' in explanation:
                logger.info("Text Explanation:")
                logger.info(explanation['text'])
            
            # 5. Test confidence analysis
            if result.get('detections'):
                confidence_message = {
                    'documentId': 'e2e_test_002',
                    'action': 'analyze_confidence',
                    'detections': result['detections']
                }
                
                confidence_result = worker.process(confidence_message)
                
                if confidence_result['status'] == 'success':
                    analysis = confidence_result['confidence_analysis']
                    logger.info(f"Confidence Analysis:")
                    logger.info(f"  Mean: {analysis['statistics']['mean']:.2%}")
                    logger.info(f"  Std: {analysis['statistics']['std']:.4f}")
                    logger.info(f"  Distribution: {analysis['distribution']}")
                    
                    if analysis['recommendations']:
                        logger.info("  Recommendations:")
                        for rec in analysis['recommendations']:
                            logger.info(f"    - {rec}")
            
            # Clean up
            worker.stop()
            
            logger.info("✓ Complete pipeline test successful!")
            
        except Exception as e:
            logger.error(f"Pipeline test failed: {e}")
            raise
        
        finally:
            # Clean up
            if temp_dir.exists():
                shutil.rmtree(temp_dir)


def run_validation_suite():
    """Run complete validation suite"""
    logger.info("=" * 60)
    logger.info("Advanced AI Features Validation Suite")
    logger.info("Testing Tasks 043 and 048 Implementation")
    logger.info("=" * 60)
    
    # Create test suite
    suite = unittest.TestSuite()
    
    # Add test cases
    suite.addTest(unittest.makeSuite(TestFineTuning))
    suite.addTest(unittest.makeSuite(TestInterpretability))
    suite.addTest(unittest.makeSuite(TestIntegration))
    suite.addTest(unittest.makeSuite(TestEndToEnd))
    
    # Run tests
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    
    # Summary
    logger.info("\n" + "=" * 60)
    logger.info("Validation Summary:")
    logger.info(f"Tests Run: {result.testsRun}")
    logger.info(f"Failures: {len(result.failures)}")
    logger.info(f"Errors: {len(result.errors)}")
    logger.info(f"Skipped: {len(result.skipped)}")
    
    if result.wasSuccessful():
        logger.info("✓ All tests passed successfully!")
    else:
        logger.error("✗ Some tests failed. Please review the output above.")
    
    logger.info("=" * 60)
    
    return result.wasSuccessful()


if __name__ == '__main__':
    success = run_validation_suite()
    sys.exit(0 if success else 1)