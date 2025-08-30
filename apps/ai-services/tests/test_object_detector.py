"""
Tests for object detection functionality
"""

import pytest
import numpy as np
from unittest.mock import Mock, patch, MagicMock
from PIL import Image

from object_detector import ObjectDetector
from conftest import UnitTestMixin


@pytest.mark.unit
class TestObjectDetector(UnitTestMixin):
    """Unit tests for ObjectDetector class"""
    
    @pytest.fixture
    def detector(self, mock_config):
        """Create ObjectDetector instance with mocked dependencies"""
        with patch('object_detector.YOLO') as mock_yolo:
            mock_model = Mock()
            mock_yolo.return_value = mock_model
            detector = ObjectDetector(mock_config)
            detector.model = mock_model
            return detector
    
    def test_initialization(self, mock_config):
        """Test ObjectDetector initialization"""
        with patch('object_detector.YOLO') as mock_yolo:
            mock_yolo.return_value = Mock()
            
            detector = ObjectDetector(mock_config)
            
            assert detector.config == mock_config
            assert detector.confidence_threshold == mock_config['CONFIDENCE_THRESHOLD']
            mock_yolo.assert_called_once()
    
    def test_detect_objects_success(self, detector, mock_image):
        """Test successful object detection"""
        # Mock YOLO model results
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([
            [100, 100, 400, 300],  # Room
            [200, 50, 250, 150],   # Door
            [350, 80, 450, 180]    # Window
        ])
        mock_result.boxes.conf.numpy.return_value = np.array([0.95, 0.87, 0.92])
        mock_result.boxes.cls.numpy.return_value = np.array([0, 1, 2])
        mock_result.names = {0: 'room', 1: 'door', 2: 'window'}
        
        detector.model.predict.return_value = [mock_result]
        
        results = detector.detect_objects(mock_image)
        
        assert results['success'] is True
        assert len(results['objects']) == 3
        
        # Check first object (room)
        room_obj = results['objects'][0]
        assert room_obj['class'] == 'room'
        self.assert_valid_confidence(room_obj['confidence'])
        self.assert_valid_bbox(room_obj['bbox'])
        self.assert_valid_area(room_obj['area'])
        
        # Check overall confidence
        self.assert_valid_confidence(results['total_confidence'])
        
        # Check processing time is recorded
        assert 'processing_time' in results
        assert results['processing_time'] > 0
    
    def test_detect_objects_no_detections(self, detector, mock_image):
        """Test object detection with no detections"""
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([])
        mock_result.boxes.conf.numpy.return_value = np.array([])
        mock_result.boxes.cls.numpy.return_value = np.array([])
        mock_result.names = {0: 'room', 1: 'door', 2: 'window'}
        
        detector.model.predict.return_value = [mock_result]
        
        results = detector.detect_objects(mock_image)
        
        assert results['success'] is True
        assert len(results['objects']) == 0
        assert results['total_confidence'] == 0.0
    
    def test_detect_objects_low_confidence_filtering(self, detector, mock_image):
        """Test that low confidence detections are filtered out"""
        detector.confidence_threshold = 0.8
        
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([
            [100, 100, 400, 300],  # High confidence
            [200, 50, 250, 150],   # Low confidence - should be filtered
        ])
        mock_result.boxes.conf.numpy.return_value = np.array([0.95, 0.75])
        mock_result.boxes.cls.numpy.return_value = np.array([0, 1])
        mock_result.names = {0: 'room', 1: 'door'}
        
        detector.model.predict.return_value = [mock_result]
        
        results = detector.detect_objects(mock_image)
        
        assert results['success'] is True
        assert len(results['objects']) == 1  # Only high confidence detection
        assert results['objects'][0]['confidence'] == 0.95
    
    def test_detect_objects_with_preprocessing(self, detector):
        """Test object detection with image preprocessing"""
        # Create large image that should be resized
        large_image = Image.new('RGB', (2000, 1500), color='white')
        
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([[50, 50, 200, 150]])
        mock_result.boxes.conf.numpy.return_value = np.array([0.95])
        mock_result.boxes.cls.numpy.return_value = np.array([0])
        mock_result.names = {0: 'room'}
        
        detector.model.predict.return_value = [mock_result]
        
        with patch.object(detector, '_preprocess_image') as mock_preprocess:
            mock_preprocess.return_value = Image.new('RGB', (800, 600))
            
            results = detector.detect_objects(large_image)
            
            mock_preprocess.assert_called_once_with(large_image)
            assert results['success'] is True
    
    def test_preprocess_image_resize(self, detector):
        """Test image preprocessing resizes large images"""
        detector.max_image_size = 1024
        
        # Create image larger than max size
        large_image = Image.new('RGB', (2000, 1500), color='white')
        
        processed = detector._preprocess_image(large_image)
        
        # Should maintain aspect ratio while respecting max size
        assert max(processed.size) <= detector.max_image_size
        assert processed.size[0] / processed.size[1] == pytest.approx(2000 / 1500, rel=0.01)
    
    def test_preprocess_image_no_resize_needed(self, detector):
        """Test image preprocessing when no resize is needed"""
        detector.max_image_size = 1024
        
        small_image = Image.new('RGB', (800, 600), color='white')
        
        processed = detector._preprocess_image(small_image)
        
        # Should return original size
        assert processed.size == (800, 600)
    
    def test_calculate_area(self, detector):
        """Test area calculation from bounding box"""
        bbox = [100, 100, 400, 300]
        area = detector._calculate_area(bbox)
        
        expected_area = (400 - 100) * (300 - 100)
        assert area == expected_area
    
    def test_detect_objects_error_handling(self, detector, mock_image):
        """Test error handling during detection"""
        detector.model.predict.side_effect = Exception("Model prediction failed")
        
        results = detector.detect_objects(mock_image)
        
        assert results['success'] is False
        assert 'error' in results
        assert results['objects'] == []
    
    def test_detect_objects_invalid_image(self, detector):
        """Test detection with invalid image"""
        results = detector.detect_objects(None)
        
        assert results['success'] is False
        assert 'error' in results
        assert results['objects'] == []
    
    def test_detect_objects_performance(self, detector, mock_image, performance_monitor):
        """Test that object detection completes within reasonable time"""
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([[100, 100, 400, 300]])
        mock_result.boxes.conf.numpy.return_value = np.array([0.95])
        mock_result.boxes.cls.numpy.return_value = np.array([0])
        mock_result.names = {0: 'room'}
        
        detector.model.predict.return_value = [mock_result]
        
        performance_monitor.start('object_detection')
        results = detector.detect_objects(mock_image)
        duration = performance_monitor.end('object_detection')
        
        assert results['success'] is True
        performance_monitor.assert_performance('object_detection', 5.0)  # 5 seconds max
    
    @pytest.mark.parametrize("image_format", ['RGB', 'RGBA', 'L'])
    def test_detect_objects_different_formats(self, detector, image_format):
        """Test object detection with different image formats"""
        if image_format == 'L':
            image = Image.new('L', (800, 600), color=128)
        else:
            image = Image.new(image_format, (800, 600), color='white')
        
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([[100, 100, 400, 300]])
        mock_result.boxes.conf.numpy.return_value = np.array([0.95])
        mock_result.boxes.cls.numpy.return_value = np.array([0])
        mock_result.names = {0: 'room'}
        
        detector.model.predict.return_value = [mock_result]
        
        results = detector.detect_objects(image)
        
        assert results['success'] is True
        assert len(results['objects']) == 1


@pytest.mark.integration
class TestObjectDetectorIntegration:
    """Integration tests for ObjectDetector"""
    
    @pytest.fixture
    def real_detector(self):
        """Create ObjectDetector with real configuration (but mocked models)"""
        config = {
            'MODEL_PATH': '/tmp/test_models',
            'CONFIDENCE_THRESHOLD': 0.5,
            'MAX_IMAGE_SIZE': 1024,
        }
        
        with patch('object_detector.YOLO') as mock_yolo:
            mock_yolo.return_value = Mock()
            return ObjectDetector(config)
    
    def test_detect_objects_with_real_image_data(self, real_detector, generate_test_image):
        """Test detection with realistic floor plan image"""
        floor_plan = generate_test_image(800, 600, 'RGB', 'floor_plan')
        
        # Mock realistic detection results
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([
            [100, 100, 300, 200],  # Living room
            [200, 300, 400, 450],  # Kitchen
            [150, 200, 170, 250],  # Door
        ])
        mock_result.boxes.conf.numpy.return_value = np.array([0.92, 0.88, 0.85])
        mock_result.boxes.cls.numpy.return_value = np.array([0, 0, 1])
        mock_result.names = {0: 'room', 1: 'door'}
        
        real_detector.model.predict.return_value = [mock_result]
        
        results = real_detector.detect_objects(floor_plan)
        
        assert results['success'] is True
        assert len(results['objects']) == 3
        
        # Check room detections
        rooms = [obj for obj in results['objects'] if obj['class'] == 'room']
        doors = [obj for obj in results['objects'] if obj['class'] == 'door']
        
        assert len(rooms) == 2
        assert len(doors) == 1
        
        # Verify reasonable areas
        for room in rooms:
            assert room['area'] > 0
            assert room['confidence'] > 0.8
    
    def test_batch_detection(self, real_detector, generate_test_image):
        """Test detection on multiple images"""
        images = [
            generate_test_image(800, 600, 'RGB', 'floor_plan'),
            generate_test_image(600, 800, 'RGB', 'floor_plan'),
            generate_test_image(1000, 800, 'RGB', 'floor_plan'),
        ]
        
        # Mock consistent results
        mock_result = Mock()
        mock_result.boxes.xyxy.numpy.return_value = np.array([[100, 100, 400, 300]])
        mock_result.boxes.conf.numpy.return_value = np.array([0.90])
        mock_result.boxes.cls.numpy.return_value = np.array([0])
        mock_result.names = {0: 'room'}
        
        real_detector.model.predict.return_value = [mock_result]
        
        all_results = []
        for image in images:
            results = real_detector.detect_objects(image)
            all_results.append(results)
        
        # All should succeed
        assert all(result['success'] for result in all_results)
        
        # All should have detections
        assert all(len(result['objects']) > 0 for result in all_results)
        
        # Processing times should be reasonable
        assert all(result['processing_time'] < 10.0 for result in all_results)


@pytest.mark.slow
class TestObjectDetectorPerformance:
    """Performance tests for ObjectDetector"""
    
    def test_large_image_processing(self, mock_config, generate_test_image):
        """Test processing of large images"""
        with patch('object_detector.YOLO') as mock_yolo:
            mock_yolo.return_value = Mock()
            detector = ObjectDetector(mock_config)
            
            # Create very large image
            large_image = generate_test_image(4000, 3000, 'RGB', 'floor_plan')
            
            mock_result = Mock()
            mock_result.boxes.xyxy.numpy.return_value = np.array([])
            mock_result.boxes.conf.numpy.return_value = np.array([])
            mock_result.boxes.cls.numpy.return_value = np.array([])
            mock_result.names = {}
            
            detector.model.predict.return_value = [mock_result]
            
            import time
            start_time = time.time()
            results = detector.detect_objects(large_image)
            processing_time = time.time() - start_time
            
            assert results['success'] is True
            assert processing_time < 15.0  # Should complete within 15 seconds
    
    def test_memory_usage(self, mock_config, generate_test_image):
        """Test memory usage during detection"""
        import psutil
        import os
        
        with patch('object_detector.YOLO') as mock_yolo:
            mock_yolo.return_value = Mock()
            detector = ObjectDetector(mock_config)
            
            process = psutil.Process(os.getpid())
            initial_memory = process.memory_info().rss
            
            # Process multiple images
            for _ in range(10):
                image = generate_test_image(800, 600, 'RGB', 'random')
                
                mock_result = Mock()
                mock_result.boxes.xyxy.numpy.return_value = np.array([])
                mock_result.boxes.conf.numpy.return_value = np.array([])
                mock_result.boxes.cls.numpy.return_value = np.array([])
                mock_result.names = {}
                
                detector.model.predict.return_value = [mock_result]
                detector.detect_objects(image)
            
            final_memory = process.memory_info().rss
            memory_increase = final_memory - initial_memory
            
            # Memory increase should be reasonable (less than 100MB)
            assert memory_increase < 100 * 1024 * 1024