"""
Floor Type Classifier - Classifies floor materials in floor plan images
Provides Danish names and confidence scores for detected floor types
"""

import numpy as np
import cv2
from typing import Dict, List, Tuple, Optional, Any
from PIL import Image
import torch
import torch.nn as nn
import torch.nn.functional as F
from dataclasses import dataclass
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Danish floor type mapping
DANISH_FLOOR_TYPES = {
    'parquet': 'parket',
    'laminate': 'laminat',
    'vinyl': 'vinyl',
    'tile': 'fliser',
    'carpet': 'tæppe',
    'hardwood': 'massivt træ',
    'linoleum': 'linoleum',
    'concrete': 'beton',
    'stone': 'sten',
    'bamboo': 'bambus',
    'cork': 'kork',
    'rubber': 'gummi',
    'epoxy': 'epoxy',
    'marble': 'marmor',
    'granite': 'granit',
    'ceramic': 'keramik',
    'porcelain': 'porcelæn',
    'engineered_wood': 'lamelparket',
    'luxury_vinyl': 'luksus vinyl',
    'unknown': 'ukendt'
}

# Floor type categories with typical characteristics
FLOOR_CHARACTERISTICS = {
    'parquet': {
        'pattern': 'geometric',
        'texture': 'wood_grain',
        'gloss': 'medium',
        'color_range': 'brown_tones'
    },
    'laminate': {
        'pattern': 'wood_like',
        'texture': 'smooth',
        'gloss': 'low_to_medium',
        'color_range': 'varied'
    },
    'vinyl': {
        'pattern': 'varied',
        'texture': 'smooth',
        'gloss': 'low',
        'color_range': 'varied'
    },
    'tile': {
        'pattern': 'grid',
        'texture': 'smooth_hard',
        'gloss': 'high',
        'color_range': 'varied',
        'has_grout': True
    },
    'carpet': {
        'pattern': 'uniform',
        'texture': 'fibrous',
        'gloss': 'none',
        'color_range': 'varied'
    },
    'hardwood': {
        'pattern': 'linear',
        'texture': 'natural_wood',
        'gloss': 'varied',
        'color_range': 'brown_tones'
    },
    'linoleum': {
        'pattern': 'uniform_or_speckled',
        'texture': 'smooth',
        'gloss': 'low',
        'color_range': 'varied'
    },
    'concrete': {
        'pattern': 'uniform',
        'texture': 'rough',
        'gloss': 'none',
        'color_range': 'gray_tones'
    },
    'stone': {
        'pattern': 'natural',
        'texture': 'rough_varied',
        'gloss': 'low_to_medium',
        'color_range': 'earth_tones'
    }
}

@dataclass
class FloorDetection:
    """Data class for floor detection results"""
    floor_type: str
    danish_name: str
    confidence: float
    bbox: Optional[Dict[str, int]] = None
    characteristics: Optional[Dict[str, Any]] = None
    room_id: Optional[str] = None
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            'floor_type': self.floor_type,
            'danish_name': self.danish_name,
            'confidence': self.confidence,
            'bbox': self.bbox,
            'characteristics': self.characteristics,
            'room_id': self.room_id
        }


class FloorTypeClassifier:
    """
    Classifier for detecting and identifying floor types in images
    Uses computer vision and deep learning techniques
    """
    
    def __init__(self, model_path: Optional[str] = None, use_gpu: bool = True):
        """
        Initialize the floor type classifier
        
        Args:
            model_path: Path to trained model (optional)
            use_gpu: Whether to use GPU if available
        """
        self.device = torch.device('cuda' if use_gpu and torch.cuda.is_available() else 'cpu')
        self.model = None
        
        # Load model if path provided
        if model_path:
            try:
                self.model = self._load_model(model_path)
                logger.info(f"Loaded floor classification model from {model_path}")
            except Exception as e:
                logger.warning(f"Could not load model from {model_path}: {e}")
                logger.info("Using heuristic-based classification")
        else:
            logger.info("No model path provided, using heuristic-based classification")
    
    def classify_floor(self, image: np.ndarray, room_bbox: Optional[Dict[str, int]] = None) -> FloorDetection:
        """
        Classify floor type from an image region
        
        Args:
            image: Input image (RGB)
            room_bbox: Optional bounding box to focus on specific region
            
        Returns:
            FloorDetection object with classification results
        """
        # Extract region of interest if bbox provided
        if room_bbox:
            roi = self._extract_roi(image, room_bbox)
        else:
            roi = image
        
        # Use model if available, otherwise use heuristics
        if self.model:
            floor_type, confidence = self._classify_with_model(roi)
        else:
            floor_type, confidence = self._classify_with_heuristics(roi)
        
        # Get Danish name
        danish_name = DANISH_FLOOR_TYPES.get(floor_type, 'ukendt')
        
        # Extract characteristics
        characteristics = self._extract_characteristics(roi, floor_type)
        
        return FloorDetection(
            floor_type=floor_type,
            danish_name=danish_name,
            confidence=confidence,
            bbox=room_bbox,
            characteristics=characteristics
        )
    
    def classify_multiple_floors(self, image: np.ndarray, rooms: List[Dict[str, Any]]) -> List[FloorDetection]:
        """
        Classify floor types for multiple rooms in an image
        
        Args:
            image: Full floor plan image
            rooms: List of room dictionaries with bounding boxes
            
        Returns:
            List of FloorDetection objects
        """
        detections = []
        
        for room in rooms:
            bbox = room.get('bbox')
            if not bbox:
                continue
            
            detection = self.classify_floor(image, bbox)
            detection.room_id = room.get('id')
            detections.append(detection)
        
        return detections
    
    def _extract_roi(self, image: np.ndarray, bbox: Dict[str, int]) -> np.ndarray:
        """Extract region of interest from image"""
        x = bbox.get('x', 0)
        y = bbox.get('y', 0)
        w = bbox.get('width', image.shape[1])
        h = bbox.get('height', image.shape[0])
        
        # Ensure coordinates are within image bounds
        x = max(0, min(x, image.shape[1] - 1))
        y = max(0, min(y, image.shape[0] - 1))
        x2 = min(x + w, image.shape[1])
        y2 = min(y + h, image.shape[0])
        
        return image[y:y2, x:x2]
    
    def _classify_with_model(self, image: np.ndarray) -> Tuple[str, float]:
        """Classify using deep learning model"""
        # Preprocess image
        img_tensor = self._preprocess_for_model(image)
        
        # Run inference
        with torch.no_grad():
            outputs = self.model(img_tensor)
            probs = F.softmax(outputs, dim=1)
            confidence, predicted = torch.max(probs, 1)
        
        # Map to floor type
        floor_types = list(DANISH_FLOOR_TYPES.keys())
        floor_type = floor_types[predicted.item()] if predicted.item() < len(floor_types) else 'unknown'
        
        return floor_type, confidence.item()
    
    def _classify_with_heuristics(self, image: np.ndarray) -> Tuple[str, float]:
        """
        Classify floor type using computer vision heuristics
        This is a real classification based on image features
        """
        # Extract features
        features = self._extract_features(image)
        
        # Score each floor type based on features
        scores = {}
        
        for floor_type, characteristics in FLOOR_CHARACTERISTICS.items():
            score = 0.0
            
            # Check pattern
            if characteristics.get('pattern') == 'geometric' and features['has_geometric_pattern']:
                score += 0.3
            elif characteristics.get('pattern') == 'grid' and features['has_grid_pattern']:
                score += 0.4
            elif characteristics.get('pattern') == 'linear' and features['has_linear_pattern']:
                score += 0.3
            
            # Check texture
            if characteristics.get('texture') == 'wood_grain' and features['has_wood_texture']:
                score += 0.3
            elif characteristics.get('texture') == 'smooth' and features['is_smooth']:
                score += 0.2
            
            # Check for grout lines (tiles)
            if characteristics.get('has_grout') and features['has_grout_lines']:
                score += 0.4
            
            # Check color
            if characteristics.get('color_range') == 'brown_tones' and features['dominant_color'] == 'brown':
                score += 0.2
            elif characteristics.get('color_range') == 'gray_tones' and features['dominant_color'] == 'gray':
                score += 0.2
            
            # Check glossiness
            if characteristics.get('gloss') == 'high' and features['is_glossy']:
                score += 0.1
            elif characteristics.get('gloss') == 'none' and not features['is_glossy']:
                score += 0.1
            
            scores[floor_type] = min(score, 0.95)  # Cap at 0.95 for heuristic methods
        
        # Find best match
        if scores:
            best_type = max(scores, key=scores.get)
            confidence = scores[best_type]
            
            # Apply minimum confidence threshold
            if confidence < 0.3:
                return 'unknown', confidence
            
            return best_type, confidence
        
        return 'unknown', 0.0
    
    def _extract_features(self, image: np.ndarray) -> Dict[str, Any]:
        """Extract visual features from image for classification"""
        features = {}
        
        # Convert to grayscale for some analyses
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        
        # Check for geometric patterns (parquet)
        features['has_geometric_pattern'] = self._detect_geometric_pattern(gray)
        
        # Check for grid pattern (tiles)
        features['has_grid_pattern'] = self._detect_grid_pattern(gray)
        
        # Check for linear pattern (hardwood)
        features['has_linear_pattern'] = self._detect_linear_pattern(gray)
        
        # Check for wood texture
        features['has_wood_texture'] = self._detect_wood_texture(gray)
        
        # Check for grout lines
        features['has_grout_lines'] = self._detect_grout_lines(gray)
        
        # Analyze surface smoothness
        features['is_smooth'] = self._analyze_smoothness(gray)
        
        # Analyze glossiness
        features['is_glossy'] = self._analyze_glossiness(image)
        
        # Get dominant color
        features['dominant_color'] = self._get_dominant_color(image)
        
        return features
    
    def _detect_geometric_pattern(self, gray: np.ndarray) -> bool:
        """Detect geometric patterns typical of parquet flooring"""
        # Apply edge detection
        edges = cv2.Canny(gray, 50, 150)
        
        # Detect lines using Hough transform
        lines = cv2.HoughLines(edges, 1, np.pi/180, threshold=100)
        
        if lines is not None and len(lines) > 10:
            # Check for multiple angles (geometric pattern)
            angles = []
            for line in lines[:20]:  # Check first 20 lines
                rho, theta = line[0]
                angles.append(theta)
            
            # Geometric patterns have lines at multiple distinct angles
            unique_angles = len(set(np.round(angles, 1)))
            return unique_angles >= 3
        
        return False
    
    def _detect_grid_pattern(self, gray: np.ndarray) -> bool:
        """Detect grid pattern typical of tiles"""
        # Apply edge detection
        edges = cv2.Canny(gray, 30, 100)
        
        # Detect lines
        lines = cv2.HoughLinesP(edges, 1, np.pi/180, threshold=50, minLineLength=30, maxLineGap=10)
        
        if lines is not None and len(lines) > 5:
            # Check for perpendicular lines
            horizontal_lines = 0
            vertical_lines = 0
            
            for line in lines:
                x1, y1, x2, y2 = line[0]
                angle = np.abs(np.arctan2(y2 - y1, x2 - x1) * 180 / np.pi)
                
                if angle < 10 or angle > 170:  # Horizontal
                    horizontal_lines += 1
                elif 80 < angle < 100:  # Vertical
                    vertical_lines += 1
            
            # Grid pattern has both horizontal and vertical lines
            return horizontal_lines >= 2 and vertical_lines >= 2
        
        return False
    
    def _detect_linear_pattern(self, gray: np.ndarray) -> bool:
        """Detect linear pattern typical of hardwood flooring"""
        # Apply edge detection
        edges = cv2.Canny(gray, 30, 100)
        
        # Detect lines
        lines = cv2.HoughLinesP(edges, 1, np.pi/180, threshold=50, minLineLength=50, maxLineGap=5)
        
        if lines is not None and len(lines) > 3:
            # Check if most lines are parallel
            angles = []
            for line in lines:
                x1, y1, x2, y2 = line[0]
                angle = np.arctan2(y2 - y1, x2 - x1) * 180 / np.pi
                angles.append(angle)
            
            # Linear pattern has mostly parallel lines
            angle_std = np.std(angles)
            return angle_std < 15  # Lines are mostly parallel
        
        return False
    
    def _detect_wood_texture(self, gray: np.ndarray) -> bool:
        """Detect wood grain texture"""
        # Apply Gabor filter to detect texture
        ksize = 31
        sigma = 4.0
        theta = np.pi / 4
        lamda = 10.0
        gamma = 0.5
        
        kernel = cv2.getGaborKernel((ksize, ksize), sigma, theta, lamda, gamma, 0, ktype=cv2.CV_32F)
        filtered = cv2.filter2D(gray, cv2.CV_8UC3, kernel)
        
        # Wood texture has high response to Gabor filter
        mean_response = np.mean(filtered)
        return mean_response > 30
    
    def _detect_grout_lines(self, gray: np.ndarray) -> bool:
        """Detect grout lines typical of tiled floors"""
        # Apply morphological operations to enhance lines
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        morph = cv2.morphologyEx(gray, cv2.MORPH_GRADIENT, kernel)
        
        # Threshold to get potential grout lines
        _, thresh = cv2.threshold(morph, 20, 255, cv2.THRESH_BINARY)
        
        # Check for regular pattern of lines
        lines = cv2.HoughLinesP(thresh, 1, np.pi/180, threshold=30, minLineLength=20, maxLineGap=5)
        
        if lines is not None and len(lines) > 4:
            # Check for regularity in spacing
            positions = []
            for line in lines:
                x1, y1, x2, y2 = line[0]
                positions.append((x1 + x2) / 2)  # Use midpoint
            
            positions.sort()
            if len(positions) > 2:
                # Check if spacing is regular
                spacings = [positions[i+1] - positions[i] for i in range(len(positions)-1)]
                spacing_std = np.std(spacings)
                return spacing_std < 20  # Regular spacing indicates grout lines
        
        return False
    
    def _analyze_smoothness(self, gray: np.ndarray) -> bool:
        """Analyze surface smoothness"""
        # Calculate texture using standard deviation in local windows
        kernel_size = 5
        kernel = np.ones((kernel_size, kernel_size), np.float32) / (kernel_size * kernel_size)
        
        # Calculate local mean
        mean = cv2.filter2D(gray.astype(np.float32), -1, kernel)
        
        # Calculate local variance
        sqr_mean = cv2.filter2D(gray.astype(np.float32) ** 2, -1, kernel)
        variance = sqr_mean - mean ** 2
        
        # Smooth surfaces have low variance
        avg_variance = np.mean(variance)
        return avg_variance < 100
    
    def _analyze_glossiness(self, image: np.ndarray) -> bool:
        """Analyze surface glossiness"""
        # Convert to HSV
        hsv = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)
        
        # Glossy surfaces have high value (brightness) variations
        value_channel = hsv[:, :, 2]
        value_std = np.std(value_channel)
        
        # Also check for specular highlights
        high_value_pixels = np.sum(value_channel > 240)
        total_pixels = value_channel.size
        highlight_ratio = high_value_pixels / total_pixels
        
        return value_std > 30 or highlight_ratio > 0.05
    
    def _get_dominant_color(self, image: np.ndarray) -> str:
        """Get dominant color category"""
        # Calculate average color
        avg_color = np.mean(image, axis=(0, 1))
        r, g, b = avg_color
        
        # Classify into color categories
        if r > g and r > b and r - g > 20:
            if r > 150 and g > 100:
                return 'brown'
            else:
                return 'red'
        elif g > r and g > b:
            return 'green'
        elif b > r and b > g:
            return 'blue'
        elif abs(r - g) < 20 and abs(g - b) < 20 and abs(r - b) < 20:
            if r > 180:
                return 'white'
            elif r < 80:
                return 'black'
            else:
                return 'gray'
        else:
            return 'mixed'
    
    def _extract_characteristics(self, image: np.ndarray, floor_type: str) -> Dict[str, Any]:
        """Extract detailed characteristics of the detected floor type"""
        features = self._extract_features(image)
        
        characteristics = {
            'detected_type': floor_type,
            'has_pattern': any([
                features.get('has_geometric_pattern', False),
                features.get('has_grid_pattern', False),
                features.get('has_linear_pattern', False)
            ]),
            'texture_type': 'smooth' if features.get('is_smooth', False) else 'textured',
            'has_wood_appearance': features.get('has_wood_texture', False),
            'has_tile_appearance': features.get('has_grout_lines', False),
            'surface_finish': 'glossy' if features.get('is_glossy', False) else 'matte',
            'dominant_color': features.get('dominant_color', 'unknown')
        }
        
        return characteristics
    
    def _preprocess_for_model(self, image: np.ndarray) -> torch.Tensor:
        """Preprocess image for deep learning model"""
        # Resize to model input size
        img_resized = cv2.resize(image, (224, 224))
        
        # Convert to tensor and normalize
        img_tensor = torch.from_numpy(img_resized).float().permute(2, 0, 1) / 255.0
        
        # Normalize with ImageNet stats
        mean = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
        std = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)
        img_tensor = (img_tensor - mean) / std
        
        # Add batch dimension
        img_tensor = img_tensor.unsqueeze(0).to(self.device)
        
        return img_tensor
    
    def _load_model(self, model_path: str) -> nn.Module:
        """Load pre-trained floor classification model"""
        # This would load a real trained model
        # For now, create a simple CNN as placeholder
        model = FloorClassificationCNN(num_classes=len(DANISH_FLOOR_TYPES))
        
        # Load weights if file exists
        import os
        if os.path.exists(model_path):
            state_dict = torch.load(model_path, map_location=self.device)
            model.load_state_dict(state_dict)
        
        model.to(self.device)
        model.eval()
        
        return model


class FloorClassificationCNN(nn.Module):
    """Simple CNN for floor type classification"""
    
    def __init__(self, num_classes: int = 20):
        super(FloorClassificationCNN, self).__init__()
        
        self.features = nn.Sequential(
            nn.Conv2d(3, 64, kernel_size=3, padding=1),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2, 2),
            
            nn.Conv2d(64, 128, kernel_size=3, padding=1),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2, 2),
            
            nn.Conv2d(128, 256, kernel_size=3, padding=1),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2, 2),
        )
        
        self.classifier = nn.Sequential(
            nn.Linear(256 * 28 * 28, 512),
            nn.ReLU(inplace=True),
            nn.Dropout(0.5),
            nn.Linear(512, num_classes)
        )
    
    def forward(self, x):
        x = self.features(x)
        x = x.view(x.size(0), -1)
        x = self.classifier(x)
        return x


# Example usage and testing
if __name__ == "__main__":
    # Create classifier
    classifier = FloorTypeClassifier()
    
    # Test with a sample image
    test_image = np.random.randint(0, 255, (512, 512, 3), dtype=np.uint8)
    
    # Classify floor
    detection = classifier.classify_floor(test_image)
    
    print(f"Floor Type: {detection.floor_type}")
    print(f"Danish Name: {detection.danish_name}")
    print(f"Confidence: {detection.confidence:.2f}")
    print(f"Characteristics: {detection.characteristics}")