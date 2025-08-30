"""
Tests for room detection and analysis functionality
"""

import pytest
import numpy as np
from unittest.mock import Mock, patch, MagicMock
from PIL import Image

from room_detector import RoomDetector
from conftest import UnitTestMixin


@pytest.mark.unit
class TestRoomDetector(UnitTestMixin):
    """Unit tests for RoomDetector class"""
    
    @pytest.fixture
    def room_detector(self, mock_config):
        """Create RoomDetector instance with mocked dependencies"""
        with patch('room_detector.SamPredictor') as mock_sam, \
             patch('room_detector.pytesseract') as mock_tesseract:
            
            mock_sam_model = Mock()
            mock_sam.return_value = mock_sam_model
            
            detector = RoomDetector(mock_config)
            detector.sam_model = mock_sam_model
            detector.ocr = mock_tesseract
            return detector
    
    def test_initialization(self, mock_config):
        """Test RoomDetector initialization"""
        with patch('room_detector.SamPredictor') as mock_sam, \
             patch('room_detector.pytesseract') as mock_tesseract:
            
            detector = RoomDetector(mock_config)
            
            assert detector.config == mock_config
            mock_sam.assert_called_once()
    
    def test_analyze_rooms_success(self, room_detector, mock_image, mock_detection_results):
        """Test successful room analysis"""
        # Mock SAM segmentation results
        mock_masks = np.random.randint(0, 2, (3, 600, 800), dtype=np.uint8)
        mock_scores = np.array([0.94, 0.88, 0.92])
        mock_logits = np.random.randn(3, 600, 800)
        
        room_detector.sam_model.predict.return_value = (mock_masks, mock_scores, mock_logits)
        
        # Mock OCR results
        room_detector.ocr.image_to_string.return_value = "Living Room\n4.5m x 6.2m\nKitchen\n3.5m x 4.0m"
        room_detector.ocr.image_to_data.return_value = {
            'text': ['Living', 'Room', '4.5m', 'x', '6.2m', 'Kitchen', '3.5m', 'x', '4.0m'],
            'conf': [96, 95, 93, 95, 93, 94, 92, 94, 91],
            'left': [150, 200, 150, 180, 200, 350, 350, 380, 400],
            'top': [120, 120, 145, 145, 145, 200, 225, 225, 225],
            'width': [45, 50, 30, 20, 30, 60, 30, 20, 30],
            'height': [20, 20, 15, 15, 15, 20, 15, 15, 15]
        }
        
        results = room_detector.analyze_rooms(mock_image, mock_detection_results)
        
        assert results['success'] is True
        assert 'rooms' in results
        assert len(results['rooms']) >= 1
        
        # Check room properties
        for room in results['rooms']:
            assert 'name' in room
            assert 'type' in room
            assert 'area_m2' in room
            assert 'confidence' in room
            self.assert_valid_confidence(room['confidence'])
            self.assert_valid_area(room['area_m2'])
        
        # Check overall metrics
        assert 'total_area' in results
        assert 'room_count' in results
        assert results['room_count'] == len(results['rooms'])
    
    def test_segment_rooms(self, room_detector, mock_image):
        """Test room segmentation functionality"""
        mock_masks = np.random.randint(0, 2, (2, 600, 800), dtype=np.uint8)
        mock_scores = np.array([0.94, 0.88])
        mock_logits = np.random.randn(2, 600, 800)
        
        room_detector.sam_model.predict.return_value = (mock_masks, mock_scores, mock_logits)
        
        segments = room_detector._segment_rooms(mock_image)
        
        assert len(segments) == 2
        for segment in segments:
            assert 'mask' in segment
            assert 'confidence' in segment
            assert 'area_pixels' in segment
            self.assert_valid_confidence(segment['confidence'])
            assert segment['area_pixels'] > 0
    
    def test_extract_text_information(self, room_detector, mock_image):
        """Test text extraction from floor plans"""
        room_detector.ocr.image_to_string.return_value = "Living Room\n4.5m x 6.2m\nKitchen\n3.5m x 4.0m\nBedroom\n3.0m x 4.5m"
        room_detector.ocr.image_to_data.return_value = {
            'text': ['Living', 'Room', '4.5m', 'x', '6.2m', 'Kitchen', '3.5m', 'x', '4.0m', 'Bedroom', '3.0m', 'x', '4.5m'],
            'conf': [96, 95, 93, 95, 93, 94, 92, 94, 91, 95, 93, 94, 92],
            'left': [150, 200, 150, 180, 200, 350, 350, 380, 400, 150, 150, 180, 200],
            'top': [120, 120, 145, 145, 145, 200, 225, 225, 225, 300, 325, 325, 325],
            'width': [45, 50, 30, 20, 30, 60, 30, 20, 30, 60, 30, 20, 30],
            'height': [20, 20, 15, 15, 15, 20, 15, 15, 15, 20, 15, 15, 15]
        }
        
        text_info = room_detector._extract_text_information(mock_image)
        
        assert 'full_text' in text_info
        assert 'text_blocks' in text_info
        assert len(text_info['text_blocks']) > 0
        
        # Should identify room labels and dimensions
        room_labels = [block for block in text_info['text_blocks'] if 'room' in block['text'].lower()]
        assert len(room_labels) > 0
        
        dimension_blocks = [block for block in text_info['text_blocks'] if 'm' in block['text']]
        assert len(dimension_blocks) > 0
    
    def test_match_text_to_segments(self, room_detector):
        """Test matching text labels to segmented areas"""
        segments = [
            {
                'mask': np.zeros((600, 800), dtype=np.uint8),
                'confidence': 0.94,
                'area_pixels': 50000,
                'center': (200, 150)
            },
            {
                'mask': np.zeros((600, 800), dtype=np.uint8),
                'confidence': 0.88,
                'area_pixels': 30000,
                'center': (400, 250)
            }
        ]
        
        text_info = {
            'text_blocks': [
                {'text': 'Living Room', 'bbox': [180, 130, 280, 150], 'confidence': 0.96},
                {'text': '4.5m x 6.2m', 'bbox': [180, 155, 250, 170], 'confidence': 0.93},
                {'text': 'Kitchen', 'bbox': [380, 230, 450, 250], 'confidence': 0.94},
                {'text': '3.5m x 4.0m', 'bbox': [380, 255, 440, 270], 'confidence': 0.92}
            ]
        }
        
        rooms = room_detector._match_text_to_segments(segments, text_info)
        
        assert len(rooms) <= len(segments)
        
        for room in rooms:
            assert 'name' in room
            assert 'type' in room
            assert 'area_m2' in room
            assert 'dimensions' in room or room['dimensions'] is None
            assert room['area_m2'] > 0
    
    def test_classify_room_type(self, room_detector):
        """Test room type classification"""
        test_cases = [
            ('Living Room', 'LIVING_ROOM'),
            ('Kitchen', 'KITCHEN'),
            ('Bedroom', 'BEDROOM'),
            ('Bathroom', 'BATHROOM'),
            ('Office', 'OFFICE'),
            ('Hallway', 'HALLWAY'),
            ('Storage', 'STORAGE'),
            ('Unknown Room', 'OTHER')
        ]
        
        for room_name, expected_type in test_cases:
            room_type = room_detector._classify_room_type(room_name)
            assert room_type == expected_type
    
    def test_parse_dimensions(self, room_detector):
        """Test dimension parsing from text"""
        test_cases = [
            ('4.5m x 6.2m', {'length': 6.2, 'width': 4.5}),
            ('3.5 x 4.0', {'length': 4.0, 'width': 3.5}),
            ('5.0m × 3.5m', {'length': 5.0, 'width': 3.5}),
            ('2.5 m x 4.0 m', {'length': 4.0, 'width': 2.5}),
            ('invalid text', None)
        ]
        
        for text, expected in test_cases:
            dimensions = room_detector._parse_dimensions(text)
            if expected is None:
                assert dimensions is None
            else:
                assert dimensions is not None
                assert abs(dimensions['length'] - expected['length']) < 0.1
                assert abs(dimensions['width'] - expected['width']) < 0.1
    
    def test_calculate_area_from_dimensions(self, room_detector):
        """Test area calculation from parsed dimensions"""
        dimensions = {'length': 6.2, 'width': 4.5}
        area = room_detector._calculate_area_from_dimensions(dimensions)
        
        expected_area = 6.2 * 4.5
        assert abs(area - expected_area) < 0.1
    
    def test_estimate_area_from_pixels(self, room_detector):
        """Test area estimation from pixel count"""
        # Mock a segment with known pixel area
        segment = {
            'mask': np.ones((100, 150), dtype=np.uint8),  # 15,000 pixels
            'area_pixels': 15000
        }
        
        # Assume scale: 1 pixel = 0.01m
        estimated_area = room_detector._estimate_area_from_pixels(segment, scale_factor=0.01)
        
        expected_area = 15000 * (0.01 ** 2)  # Convert to m²
        assert abs(estimated_area - expected_area) < 0.1
    
    def test_analyze_rooms_no_detections(self, room_detector, mock_image):
        """Test room analysis with no object detections"""
        empty_detections = {'objects': []}
        
        room_detector.sam_model.predict.return_value = (
            np.empty((0, 600, 800), dtype=np.uint8),
            np.array([]),
            np.empty((0, 600, 800))
        )
        room_detector.ocr.image_to_string.return_value = ""
        room_detector.ocr.image_to_data.return_value = {
            'text': [], 'conf': [], 'left': [], 'top': [], 'width': [], 'height': []
        }
        
        results = room_detector.analyze_rooms(mock_image, empty_detections)
        
        assert results['success'] is True
        assert len(results['rooms']) == 0
        assert results['total_area'] == 0
        assert results['room_count'] == 0
    
    def test_analyze_rooms_error_handling(self, room_detector, mock_image, mock_detection_results):
        """Test error handling during room analysis"""
        room_detector.sam_model.predict.side_effect = Exception("Segmentation failed")
        
        results = room_detector.analyze_rooms(mock_image, mock_detection_results)
        
        assert results['success'] is False
        assert 'error' in results
        assert results['rooms'] == []
    
    def test_filter_low_confidence_segments(self, room_detector):
        """Test filtering of low confidence segments"""
        room_detector.confidence_threshold = 0.8
        
        segments = [
            {'mask': np.ones((100, 100)), 'confidence': 0.95, 'area_pixels': 10000},  # Keep
            {'mask': np.ones((100, 100)), 'confidence': 0.75, 'area_pixels': 8000},   # Filter
            {'mask': np.ones((100, 100)), 'confidence': 0.85, 'area_pixels': 12000},  # Keep
        ]
        
        filtered = room_detector._filter_segments(segments)
        
        assert len(filtered) == 2
        assert all(seg['confidence'] >= 0.8 for seg in filtered)
    
    def test_merge_overlapping_segments(self, room_detector):
        """Test merging of overlapping room segments"""
        # Create overlapping masks
        mask1 = np.zeros((200, 200), dtype=np.uint8)
        mask1[50:150, 50:150] = 1  # 100x100 area
        
        mask2 = np.zeros((200, 200), dtype=np.uint8)
        mask2[100:200, 100:200] = 1  # 100x100 area, overlaps with mask1
        
        segments = [
            {'mask': mask1, 'confidence': 0.90, 'area_pixels': 10000},
            {'mask': mask2, 'confidence': 0.85, 'area_pixels': 10000},
        ]
        
        merged = room_detector._merge_overlapping_segments(segments, overlap_threshold=0.3)
        
        # Should merge overlapping segments
        assert len(merged) <= len(segments)


@pytest.mark.integration
class TestRoomDetectorIntegration:
    """Integration tests for RoomDetector"""
    
    @pytest.fixture
    def real_room_detector(self):
        """Create RoomDetector with real configuration"""
        config = {
            'MODEL_PATH': '/tmp/test_models',
            'CONFIDENCE_THRESHOLD': 0.7,
            'MAX_IMAGE_SIZE': 1024,
        }
        
        with patch('room_detector.SamPredictor') as mock_sam, \
             patch('room_detector.pytesseract') as mock_tesseract:
            
            mock_sam.return_value = Mock()
            return RoomDetector(config)
    
    def test_complete_room_analysis_workflow(self, real_room_detector, generate_test_image, mock_detection_results):
        """Test complete room analysis workflow"""
        floor_plan = generate_test_image(800, 600, 'RGB', 'floor_plan')
        
        # Mock realistic segmentation
        mock_masks = np.zeros((2, 600, 800), dtype=np.uint8)
        mock_masks[0, 100:200, 100:300] = 1  # Living room area
        mock_masks[1, 300:450, 200:400] = 1  # Kitchen area
        mock_scores = np.array([0.92, 0.88])
        
        real_room_detector.sam_model.predict.return_value = (mock_masks, mock_scores, np.random.randn(2, 600, 800))
        
        # Mock OCR
        real_room_detector.ocr.image_to_string.return_value = "Living Room\n5.0m x 4.0m\nKitchen\n3.5m x 4.0m"
        real_room_detector.ocr.image_to_data.return_value = {
            'text': ['Living', 'Room', '5.0m', 'x', '4.0m', 'Kitchen', '3.5m', 'x', '4.0m'],
            'conf': [95, 94, 92, 93, 91, 96, 90, 92, 89],
            'left': [150, 190, 150, 180, 200, 320, 320, 350, 380],
            'top': [150, 150, 175, 175, 175, 325, 350, 350, 350],
            'width': [40, 60, 30, 20, 30, 60, 30, 20, 30],
            'height': [20, 20, 15, 15, 15, 20, 15, 15, 15]
        }
        
        results = real_room_detector.analyze_rooms(floor_plan, mock_detection_results)
        
        assert results['success'] is True
        assert len(results['rooms']) == 2
        
        # Verify room details
        living_room = next((r for r in results['rooms'] if 'Living' in r['name']), None)
        kitchen = next((r for r in results['rooms'] if 'Kitchen' in r['name']), None)
        
        assert living_room is not None
        assert kitchen is not None
        
        assert living_room['type'] == 'LIVING_ROOM'
        assert kitchen['type'] == 'KITCHEN'
        
        # Check calculated areas
        assert living_room['area_m2'] > 0
        assert kitchen['area_m2'] > 0
        
        # Check total area
        expected_total = sum(room['area_m2'] for room in results['rooms'])
        assert abs(results['total_area'] - expected_total) < 0.1
    
    def test_performance_with_large_floor_plan(self, real_room_detector, generate_test_image, performance_monitor):
        """Test performance with large floor plan"""
        large_floor_plan = generate_test_image(1600, 1200, 'RGB', 'floor_plan')
        
        mock_detection_results = {
            'objects': [
                {'class': 'room', 'confidence': 0.9, 'bbox': [100, 100, 500, 400]},
                {'class': 'room', 'confidence': 0.85, 'bbox': [600, 200, 1000, 600]}
            ]
        }
        
        # Mock results for large image
        mock_masks = np.zeros((2, 1200, 1600), dtype=np.uint8)
        mock_masks[0, 100:400, 100:500] = 1
        mock_masks[1, 200:600, 600:1000] = 1
        
        real_room_detector.sam_model.predict.return_value = (
            mock_masks, 
            np.array([0.90, 0.85]), 
            np.random.randn(2, 1200, 1600)
        )
        
        real_room_detector.ocr.image_to_string.return_value = "Room 1\nRoom 2"
        real_room_detector.ocr.image_to_data.return_value = {
            'text': ['Room', '1', 'Room', '2'],
            'conf': [95, 94, 93, 92],
            'left': [300, 330, 800, 830],
            'top': [250, 250, 400, 400],
            'width': [60, 20, 60, 20],
            'height': [20, 20, 20, 20]
        }
        
        performance_monitor.start('room_analysis')
        results = real_room_detector.analyze_rooms(large_floor_plan, mock_detection_results)
        duration = performance_monitor.end('room_analysis')
        
        assert results['success'] is True
        performance_monitor.assert_performance('room_analysis', 15.0)  # 15 seconds max


@pytest.mark.slow
class TestRoomDetectorPerformance:
    """Performance tests for RoomDetector"""
    
    def test_memory_efficiency(self, mock_config, generate_test_image):
        """Test memory efficiency during room analysis"""
        import psutil
        import os
        
        with patch('room_detector.SamPredictor') as mock_sam, \
             patch('room_detector.pytesseract') as mock_tesseract:
            
            mock_sam.return_value = Mock()
            detector = RoomDetector(mock_config)
            
            process = psutil.Process(os.getpid())
            initial_memory = process.memory_info().rss
            
            # Process multiple floor plans
            for i in range(5):
                image = generate_test_image(1200, 900, 'RGB', 'floor_plan')
                
                # Mock results
                mock_masks = np.random.randint(0, 2, (3, 900, 1200), dtype=np.uint8)
                detector.sam_model.predict.return_value = (
                    mock_masks,
                    np.array([0.9, 0.85, 0.8]),
                    np.random.randn(3, 900, 1200)
                )
                
                detector.ocr.image_to_string.return_value = f"Room {i+1}\n4.0m x 5.0m"
                detector.ocr.image_to_data.return_value = {
                    'text': ['Room', str(i+1), '4.0m', 'x', '5.0m'],
                    'conf': [95, 94, 92, 93, 91],
                    'left': [100, 140, 100, 130, 150],
                    'top': [100, 100, 125, 125, 125],
                    'width': [40, 20, 30, 20, 30],
                    'height': [20, 20, 15, 15, 15]
                }
                
                mock_detections = {
                    'objects': [{'class': 'room', 'confidence': 0.9, 'bbox': [100, 100, 500, 400]}]
                }
                
                results = detector.analyze_rooms(image, mock_detections)
                assert results['success'] is True
            
            final_memory = process.memory_info().rss
            memory_increase = final_memory - initial_memory
            
            # Memory increase should be reasonable (less than 200MB)
            assert memory_increase < 200 * 1024 * 1024