"""
Global pytest configuration and fixtures for AI Services testing
"""

import os
import sys
import pytest
import tempfile
import shutil
from pathlib import Path
from unittest.mock import Mock, MagicMock
import numpy as np
from PIL import Image

# Add src to Python path
sys.path.insert(0, str(Path(__file__).parent.parent / 'src'))

# Test configuration
os.environ['TESTING'] = 'true'
os.environ['LOG_LEVEL'] = 'ERROR'
os.environ['MINIO_ENDPOINT'] = 'localhost:9000'
os.environ['MINIO_ACCESS_KEY'] = 'testkey'
os.environ['MINIO_SECRET_KEY'] = 'testsecret'
os.environ['RABBITMQ_URL'] = 'amqp://localhost:5672'


@pytest.fixture(scope="session")
def test_data_dir():
    """Directory containing test data files"""
    return Path(__file__).parent / 'data'


@pytest.fixture(scope="session")
def temp_dir():
    """Temporary directory for test outputs"""
    temp_path = Path(tempfile.mkdtemp())
    yield temp_path
    shutil.rmtree(temp_path, ignore_errors=True)


@pytest.fixture
def mock_image():
    """Create a mock PIL Image for testing"""
    image = Image.new('RGB', (800, 600), color='white')
    # Add some simple content
    pixels = np.array(image)
    pixels[100:200, 100:200] = [255, 0, 0]  # Red square
    pixels[300:400, 300:400] = [0, 255, 0]  # Green square
    pixels[500:600, 200:300] = [0, 0, 255]  # Blue square
    return Image.fromarray(pixels.astype('uint8'), 'RGB')


@pytest.fixture
def mock_pdf_document(temp_dir):
    """Create a mock PDF document for testing"""
    pdf_path = temp_dir / 'test_document.pdf'
    # Create a simple test PDF content (mock)
    pdf_path.write_bytes(b'%PDF-1.4 mock pdf content')
    return pdf_path


@pytest.fixture
def mock_numpy_array():
    """Create a mock numpy array representing an image"""
    return np.random.randint(0, 255, (600, 800, 3), dtype=np.uint8)


@pytest.fixture
def mock_detection_results():
    """Mock object detection results"""
    return {
        'objects': [
            {
                'class': 'room',
                'confidence': 0.95,
                'bbox': [100, 100, 400, 300],
                'area': 60000
            },
            {
                'class': 'door',
                'confidence': 0.87,
                'bbox': [200, 50, 250, 150],
                'area': 5000
            },
            {
                'class': 'window',
                'confidence': 0.92,
                'bbox': [350, 80, 450, 180],
                'area': 10000
            }
        ],
        'total_confidence': 0.91,
        'processing_time': 0.23
    }


@pytest.fixture
def mock_segmentation_results():
    """Mock segmentation results"""
    return {
        'masks': [
            {
                'class': 'floor_area',
                'confidence': 0.94,
                'mask': np.random.randint(0, 2, (600, 800), dtype=np.uint8),
                'area_m2': 35.5
            },
            {
                'class': 'wall_area',
                'confidence': 0.89,
                'mask': np.random.randint(0, 2, (600, 800), dtype=np.uint8),
                'area_m2': 45.2
            }
        ],
        'total_floor_area': 35.5,
        'processing_time': 0.45
    }


@pytest.fixture
def mock_ocr_results():
    """Mock OCR results"""
    return {
        'text_blocks': [
            {
                'text': 'Living Room',
                'confidence': 0.96,
                'bbox': [150, 120, 250, 140],
                'font_size': 12
            },
            {
                'text': '4.5m x 6.2m',
                'confidence': 0.93,
                'bbox': [150, 145, 220, 160],
                'font_size': 10
            },
            {
                'text': 'Kitchen',
                'confidence': 0.94,
                'bbox': [350, 200, 420, 220],
                'font_size': 12
            }
        ],
        'full_text': 'Living Room\n4.5m x 6.2m\nKitchen',
        'language': 'en',
        'processing_time': 0.18
    }


@pytest.fixture
def mock_room_analysis():
    """Mock room analysis results"""
    return {
        'rooms': [
            {
                'name': 'Living Room',
                'type': 'LIVING_ROOM',
                'area_m2': 27.9,
                'dimensions': {'length': 6.2, 'width': 4.5},
                'floor_type': 'HARDWOOD',
                'confidence': 0.92
            },
            {
                'name': 'Kitchen',
                'type': 'KITCHEN',
                'area_m2': 15.6,
                'dimensions': {'length': 4.0, 'width': 3.9},
                'floor_type': 'TILE',
                'confidence': 0.88
            }
        ],
        'total_area': 43.5,
        'room_count': 2,
        'analysis_confidence': 0.90
    }


@pytest.fixture
def mock_fastapi_app():
    """Mock FastAPI application for testing"""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    
    app = FastAPI()
    
    @app.get("/health")
    def health():
        return {"status": "healthy"}
    
    @app.post("/process-document")
    def process_document():
        return {"success": True, "job_id": "test-job-123"}
    
    return TestClient(app)


@pytest.fixture
def mock_minio_client():
    """Mock MinIO client for testing"""
    mock_client = Mock()
    mock_client.bucket_exists.return_value = True
    mock_client.make_bucket.return_value = None
    mock_client.put_object.return_value = Mock(etag='mock-etag')
    mock_client.get_object.return_value = Mock(data=b'mock file content')
    mock_client.remove_object.return_value = None
    return mock_client


@pytest.fixture
def mock_rabbitmq_connection():
    """Mock RabbitMQ connection for testing"""
    mock_conn = Mock()
    mock_channel = Mock()
    mock_conn.channel.return_value = mock_channel
    mock_channel.queue_declare.return_value = None
    mock_channel.basic_publish.return_value = None
    mock_channel.basic_consume.return_value = None
    return mock_conn, mock_channel


@pytest.fixture
def mock_yolo_model():
    """Mock YOLO model for testing"""
    mock_model = Mock()
    mock_model.predict.return_value = [
        Mock(
            boxes=Mock(
                xyxy=np.array([[100, 100, 400, 300], [200, 50, 250, 150]]),
                conf=np.array([0.95, 0.87]),
                cls=np.array([0, 1])
            ),
            names={0: 'room', 1: 'door'}
        )
    ]
    return mock_model


@pytest.fixture
def mock_sam_model():
    """Mock SAM (Segment Anything Model) for testing"""
    mock_model = Mock()
    mock_model.predict.return_value = (
        np.random.randint(0, 2, (2, 600, 800), dtype=np.uint8),  # masks
        np.array([0.94, 0.89]),  # scores
        np.array([[100, 100, 400, 300], [200, 200, 500, 400]])  # logits
    )
    return mock_model


@pytest.fixture
def mock_tesseract():
    """Mock Tesseract OCR for testing"""
    def mock_image_to_string(image, **kwargs):
        return "Living Room\n4.5m x 6.2m\nKitchen"
    
    def mock_image_to_data(image, **kwargs):
        return {
            'text': ['Living', 'Room', '4.5m', 'x', '6.2m', 'Kitchen'],
            'conf': [96, 96, 93, 95, 93, 94],
            'left': [150, 190, 150, 180, 200, 350],
            'top': [120, 120, 145, 145, 145, 200],
            'width': [40, 60, 30, 20, 20, 70],
            'height': [20, 20, 15, 15, 15, 20]
        }
    
    return Mock(
        image_to_string=mock_image_to_string,
        image_to_data=mock_image_to_data
    )


@pytest.fixture(autouse=True)
def cleanup_temp_files(temp_dir):
    """Automatically cleanup temporary files after each test"""
    yield
    # Cleanup happens in temp_dir fixture


@pytest.fixture
def mock_config():
    """Mock configuration for testing"""
    return {
        'MINIO_ENDPOINT': 'localhost:9000',
        'MINIO_ACCESS_KEY': 'testkey',
        'MINIO_SECRET_KEY': 'testsecret',
        'RABBITMQ_URL': 'amqp://localhost:5672',
        'MODEL_PATH': '/tmp/test_models',
        'CONFIDENCE_THRESHOLD': 0.5,
        'PROCESSING_TIMEOUT': 30,
        'MAX_IMAGE_SIZE': 4096,
        'SUPPORTED_FORMATS': ['pdf', 'png', 'jpg', 'jpeg'],
    }


@pytest.mark.unit
class UnitTestMixin:
    """Mixin for unit test utilities"""
    
    def assert_valid_bbox(self, bbox):
        """Assert bbox format is valid [x1, y1, x2, y2]"""
        assert len(bbox) == 4
        assert bbox[2] > bbox[0]  # x2 > x1
        assert bbox[3] > bbox[1]  # y2 > y1
        assert all(isinstance(coord, (int, float)) for coord in bbox)
    
    def assert_valid_confidence(self, confidence):
        """Assert confidence is between 0 and 1"""
        assert 0 <= confidence <= 1
        assert isinstance(confidence, (int, float))
    
    def assert_valid_area(self, area):
        """Assert area is positive"""
        assert area > 0
        assert isinstance(area, (int, float))


# Performance testing utilities
@pytest.fixture
def performance_monitor():
    """Monitor performance of operations"""
    import time
    
    class PerformanceMonitor:
        def __init__(self):
            self.start_time = None
            self.measurements = {}
        
        def start(self, operation_name):
            self.start_time = time.time()
            self.measurements[operation_name] = {'start': self.start_time}
        
        def end(self, operation_name):
            end_time = time.time()
            if operation_name in self.measurements:
                duration = end_time - self.measurements[operation_name]['start']
                self.measurements[operation_name]['duration'] = duration
                return duration
            return None
        
        def assert_performance(self, operation_name, max_duration):
            assert operation_name in self.measurements
            duration = self.measurements[operation_name]['duration']
            assert duration <= max_duration, f"Operation {operation_name} took {duration}s, expected <= {max_duration}s"
    
    return PerformanceMonitor()


# Test data generators
@pytest.fixture
def generate_test_image():
    """Generate test images with different characteristics"""
    def _generate(width=800, height=600, format='RGB', pattern='random'):
        if pattern == 'random':
            array = np.random.randint(0, 255, (height, width, 3), dtype=np.uint8)
        elif pattern == 'floor_plan':
            array = np.ones((height, width, 3), dtype=np.uint8) * 255  # White background
            # Add some room-like structures
            array[100:200, 100:300] = [200, 200, 200]  # Room 1
            array[300:450, 200:400] = [180, 180, 180]  # Room 2
            array[200:300, 150:250] = [100, 100, 100]  # Door
        else:
            array = np.ones((height, width, 3), dtype=np.uint8) * 128  # Gray
        
        return Image.fromarray(array, format)
    
    return _generate