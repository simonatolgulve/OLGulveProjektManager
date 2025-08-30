"""
Danish Floor Type Detection Processor
Specialized detector for Danish flooring materials commonly used in residential and commercial spaces
"""

import os
import io
import json
import torch
import torch.nn as nn
import torch.nn.functional as F
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
from PIL import Image
import cv2
from dataclasses import dataclass
import logging

logger = logging.getLogger(__name__)


@dataclass
class FloorType:
    """Danish floor type configuration"""
    english_name: str
    danish_name: str
    patterns: List[str]
    texture_features: List[str]
    color_range: Tuple[Tuple[int, int, int], Tuple[int, int, int]]  # HSV ranges
    typical_rooms: List[str]


class DanishFloorTypeDetector:
    """
    Specialized detector for Danish flooring materials
    Combines texture analysis, color detection, and ML classification
    """
    
    # Danish floor type definitions
    FLOOR_TYPES = {
        'parquet': FloorType(
            english_name='parquet',
            danish_name='parket',
            patterns=['herringbone', 'chevron', 'block', 'strip'],
            texture_features=['wood_grain', 'geometric_pattern', 'natural_variation'],
            color_range=((15, 30, 50), (25, 255, 200)),  # Brown wood tones
            typical_rooms=['stue', 'soveværelse', 'kontor']  # living room, bedroom, office
        ),
        'laminate': FloorType(
            english_name='laminate',
            danish_name='laminat',
            patterns=['plank', 'tile_look', 'wood_look'],
            texture_features=['uniform_surface', 'printed_pattern', 'repetitive'],
            color_range=((10, 20, 60), (30, 150, 220)),
            typical_rooms=['stue', 'soveværelse', 'gang']  # living room, bedroom, hallway
        ),
        'vinyl': FloorType(
            english_name='vinyl',
            danish_name='vinyl',
            patterns=['luxury_plank', 'sheet', 'tile'],
            texture_features=['synthetic_appearance', 'waterproof', 'smooth'],
            color_range=((0, 0, 40), (180, 30, 250)),  # Various colors
            typical_rooms=['køkken', 'badeværelse', 'bryggers']  # kitchen, bathroom, utility
        ),
        'tile': FloorType(
            english_name='tile',
            danish_name='fliser',
            patterns=['ceramic', 'porcelain', 'natural_stone', 'mosaic'],
            texture_features=['grout_lines', 'hard_surface', 'regular_grid'],
            color_range=((0, 0, 150), (180, 30, 255)),  # White to gray typically
            typical_rooms=['badeværelse', 'køkken', 'entré']  # bathroom, kitchen, entrance
        ),
        'carpet': FloorType(
            english_name='carpet',
            danish_name='gulvtæppe',
            patterns=['broadloom', 'tiles', 'wall_to_wall'],
            texture_features=['textile_texture', 'soft_appearance', 'fiber_pattern'],
            color_range=((0, 0, 30), (180, 60, 180)),  # Various muted colors
            typical_rooms=['soveværelse', 'kontor', 'stue']  # bedroom, office, living room
        ),
        'hardwood': FloorType(
            english_name='hardwood',
            danish_name='massivt trægulv',
            patterns=['plank', 'strip', 'wide_plank'],
            texture_features=['natural_wood_grain', 'color_variation', 'authentic'],
            color_range=((15, 40, 40), (30, 255, 180)),
            typical_rooms=['stue', 'spisestue', 'soveværelse']  # living, dining, bedroom
        ),
        'linoleum': FloorType(
            english_name='linoleum',
            danish_name='linoleum',
            patterns=['marbled', 'solid', 'flecked'],
            texture_features=['matte_finish', 'natural_materials', 'uniform'],
            color_range=((0, 10, 60), (180, 80, 200)),
            typical_rooms=['køkken', 'institution', 'børneværelse']  # kitchen, institutional, kids
        ),
        'epoxy': FloorType(
            english_name='epoxy',
            danish_name='epoxygulv',
            patterns=['solid', 'flake', 'metallic'],
            texture_features=['high_gloss', 'seamless', 'industrial'],
            color_range=((0, 0, 100), (180, 20, 255)),
            typical_rooms=['garage', 'kælder', 'industri']  # garage, basement, industrial
        )
    }
    
    def __init__(self, model_path: Optional[str] = None):
        """
        Initialize the Danish floor type detector
        
        Args:
            model_path: Path to trained classification model (optional)
        """
        self.model_path = model_path
        self.classifier = None
        self.texture_analyzer = TextureAnalyzer()
        self.pattern_detector = PatternDetector()
        
        if model_path and os.path.exists(model_path):
            self.load_model(model_path)
        else:
            logger.info("No model provided, using rule-based detection")
    
    def load_model(self, model_path: str):
        """Load pre-trained floor classification model"""
        try:
            self.classifier = torch.load(model_path, map_location='cpu')
            self.classifier.eval()
            logger.info(f"Loaded floor classification model from {model_path}")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            self.classifier = None
    
    def detect_floor_type(self, room_image: np.ndarray, room_type: Optional[str] = None) -> Dict[str, Any]:
        """
        Detect floor type in a room image
        
        Args:
            room_image: Room region as numpy array
            room_type: Optional room type for context (e.g., 'bathroom', 'kitchen')
            
        Returns:
            Dictionary with floor type, confidence, and features
        """
        # Extract features
        texture_features = self.texture_analyzer.extract_features(room_image)
        pattern_features = self.pattern_detector.detect_patterns(room_image)
        color_features = self.extract_color_features(room_image)
        
        # Combine features
        combined_features = {
            'texture': texture_features,
            'pattern': pattern_features,
            'color': color_features,
            'room_context': room_type
        }
        
        # Classify using model if available
        if self.classifier:
            prediction = self.classify_with_model(combined_features)
        else:
            prediction = self.classify_with_rules(combined_features)
        
        # Add Danish-specific information
        floor_type = prediction['type']
        if floor_type in self.FLOOR_TYPES:
            floor_info = self.FLOOR_TYPES[floor_type]
            prediction.update({
                'danish_name': floor_info.danish_name,
                'typical_rooms': floor_info.typical_rooms,
                'detected_patterns': pattern_features.get('patterns', []),
                'maintenance_level': self.get_maintenance_level(floor_type)
            })
        
        return prediction
    
    def classify_with_model(self, features: Dict) -> Dict[str, Any]:
        """
        Classify floor type using trained model
        """
        # Convert features to tensor
        feature_tensor = self.features_to_tensor(features)
        
        with torch.no_grad():
            output = self.classifier(feature_tensor)
            probabilities = F.softmax(output, dim=1)
            confidence, predicted_class = torch.max(probabilities, 1)
        
        # Map to floor type
        floor_types = list(self.FLOOR_TYPES.keys())
        predicted_type = floor_types[predicted_class.item()]
        
        return {
            'type': predicted_type,
            'confidence': float(confidence.item()),
            'probabilities': {
                floor_type: float(prob)
                for floor_type, prob in zip(floor_types, probabilities[0])
            }
        }
    
    def classify_with_rules(self, features: Dict) -> Dict[str, Any]:
        """
        Rule-based floor type classification
        """
        scores = {}
        
        for floor_type, floor_info in self.FLOOR_TYPES.items():
            score = 0.0
            
            # Check texture features
            for texture in floor_info.texture_features:
                if texture in features['texture'].get('dominant_textures', []):
                    score += 0.3
            
            # Check patterns
            for pattern in floor_info.patterns:
                if pattern in features['pattern'].get('patterns', []):
                    score += 0.3
            
            # Check color range
            if self.color_in_range(features['color'], floor_info.color_range):
                score += 0.2
            
            # Room context bonus
            if features['room_context'] in floor_info.typical_rooms:
                score += 0.2
            
            scores[floor_type] = min(score, 1.0)
        
        # Get best match
        best_type = max(scores, key=scores.get)
        confidence = scores[best_type]
        
        return {
            'type': best_type,
            'confidence': confidence,
            'scores': scores
        }
    
    def extract_color_features(self, image: np.ndarray) -> Dict[str, Any]:
        """
        Extract color features from image
        """
        # Convert to HSV for better color analysis
        hsv = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)
        
        # Calculate color histogram
        hist_h = cv2.calcHist([hsv], [0], None, [180], [0, 180])
        hist_s = cv2.calcHist([hsv], [1], None, [256], [0, 256])
        hist_v = cv2.calcHist([hsv], [2], None, [256], [0, 256])
        
        # Get dominant colors
        dominant_h = np.argmax(hist_h)
        dominant_s = np.argmax(hist_s)
        dominant_v = np.argmax(hist_v)
        
        # Calculate color statistics
        mean_hsv = np.mean(hsv, axis=(0, 1))
        std_hsv = np.std(hsv, axis=(0, 1))
        
        return {
            'dominant_hsv': (int(dominant_h), int(dominant_s), int(dominant_v)),
            'mean_hsv': mean_hsv.tolist(),
            'std_hsv': std_hsv.tolist(),
            'color_uniformity': 1.0 / (1.0 + np.mean(std_hsv))
        }
    
    def color_in_range(self, color_features: Dict, color_range: Tuple) -> bool:
        """
        Check if color is within specified range
        """
        dominant = color_features.get('dominant_hsv', (0, 0, 0))
        min_hsv, max_hsv = color_range
        
        return all(
            min_val <= val <= max_val
            for val, min_val, max_val in zip(dominant, min_hsv, max_hsv)
        )
    
    def get_maintenance_level(self, floor_type: str) -> str:
        """
        Get maintenance level for Danish floor types
        """
        maintenance_levels = {
            'parquet': 'høj',  # high - needs regular oiling/lacquering
            'laminate': 'lav',  # low - easy to clean
            'vinyl': 'meget lav',  # very low - waterproof and durable
            'tile': 'lav',  # low - grout may need attention
            'carpet': 'høj',  # high - regular vacuuming and cleaning
            'hardwood': 'høj',  # high - needs care and refinishing
            'linoleum': 'middel',  # medium - periodic waxing
            'epoxy': 'meget lav'  # very low - industrial grade
        }
        return maintenance_levels.get(floor_type, 'middel')
    
    def features_to_tensor(self, features: Dict) -> torch.Tensor:
        """
        Convert feature dictionary to tensor for model input
        """
        # Flatten features into a vector
        feature_vector = []
        
        # Add texture features
        texture = features.get('texture', {})
        feature_vector.extend(texture.get('lbp_hist', [0] * 256)[:256])
        
        # Add color features
        color = features.get('color', {})
        feature_vector.extend(color.get('mean_hsv', [0, 0, 0]))
        feature_vector.extend(color.get('std_hsv', [0, 0, 0]))
        
        # Add pattern features
        pattern = features.get('pattern', {})
        feature_vector.append(pattern.get('line_density', 0))
        feature_vector.append(pattern.get('edge_density', 0))
        
        return torch.tensor(feature_vector, dtype=torch.float32).unsqueeze(0)


class TextureAnalyzer:
    """
    Analyze texture features for floor type detection
    """
    
    def extract_features(self, image: np.ndarray) -> Dict[str, Any]:
        """
        Extract texture features from image
        """
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        
        features = {
            'lbp_hist': self.compute_lbp_histogram(gray),
            'gabor_features': self.compute_gabor_features(gray),
            'glcm_features': self.compute_glcm_features(gray),
            'dominant_textures': self.identify_dominant_textures(gray)
        }
        
        return features
    
    def compute_lbp_histogram(self, gray: np.ndarray) -> List[float]:
        """
        Compute Local Binary Pattern histogram
        """
        from skimage.feature import local_binary_pattern
        
        # LBP parameters
        radius = 1
        n_points = 8 * radius
        
        # Compute LBP
        lbp = local_binary_pattern(gray, n_points, radius, method='uniform')
        
        # Compute histogram
        hist, _ = np.histogram(lbp.ravel(), bins=256, range=(0, 256))
        hist = hist.astype("float")
        hist /= (hist.sum() + 1e-6)
        
        return hist.tolist()
    
    def compute_gabor_features(self, gray: np.ndarray) -> Dict[str, float]:
        """
        Compute Gabor filter features
        """
        from skimage.filters import gabor
        
        features = {}
        frequencies = [0.1, 0.2, 0.3]
        
        for freq in frequencies:
            for theta in [0, np.pi/4, np.pi/2, 3*np.pi/4]:
                filt_real, filt_imag = gabor(gray, frequency=freq, theta=theta)
                features[f'gabor_{freq}_{theta:.2f}'] = np.mean(filt_real)
        
        return features
    
    def compute_glcm_features(self, gray: np.ndarray) -> Dict[str, float]:
        """
        Compute Gray Level Co-occurrence Matrix features
        """
        from skimage.feature import graycomatrix, graycoprops
        
        # Compute GLCM
        glcm = graycomatrix(gray, distances=[1], angles=[0, np.pi/4, np.pi/2],
                           levels=256, symmetric=True, normed=True)
        
        # Extract properties
        features = {
            'contrast': np.mean(graycoprops(glcm, 'contrast')),
            'dissimilarity': np.mean(graycoprops(glcm, 'dissimilarity')),
            'homogeneity': np.mean(graycoprops(glcm, 'homogeneity')),
            'energy': np.mean(graycoprops(glcm, 'energy')),
            'correlation': np.mean(graycoprops(glcm, 'correlation'))
        }
        
        return features
    
    def identify_dominant_textures(self, gray: np.ndarray) -> List[str]:
        """
        Identify dominant texture patterns
        """
        textures = []
        
        # Check for wood grain
        if self.has_wood_grain(gray):
            textures.append('wood_grain')
        
        # Check for grout lines
        if self.has_grout_lines(gray):
            textures.append('grout_lines')
        
        # Check for geometric patterns
        if self.has_geometric_pattern(gray):
            textures.append('geometric_pattern')
        
        # Check for textile texture
        if self.has_textile_texture(gray):
            textures.append('textile_texture')
        
        return textures
    
    def has_wood_grain(self, gray: np.ndarray) -> bool:
        """Check for wood grain pattern"""
        # Apply directional filters
        kernel_h = np.array([[1, 2, 1], [0, 0, 0], [-1, -2, -1]])
        kernel_v = kernel_h.T
        
        edges_h = cv2.filter2D(gray, -1, kernel_h)
        edges_v = cv2.filter2D(gray, -1, kernel_v)
        
        # Wood grain tends to have strong horizontal or vertical direction
        h_strength = np.mean(np.abs(edges_h))
        v_strength = np.mean(np.abs(edges_v))
        
        return max(h_strength, v_strength) > 20 and abs(h_strength - v_strength) > 10
    
    def has_grout_lines(self, gray: np.ndarray) -> bool:
        """Check for grout line pattern (tiles)"""
        # Detect lines using Hough transform
        edges = cv2.Canny(gray, 50, 150)
        lines = cv2.HoughLinesP(edges, 1, np.pi/180, 100, minLineLength=50, maxLineGap=10)
        
        if lines is None:
            return False
        
        # Check for grid pattern
        horizontal_lines = []
        vertical_lines = []
        
        for line in lines:
            x1, y1, x2, y2 = line[0]
            angle = np.arctan2(y2 - y1, x2 - x1)
            
            if abs(angle) < np.pi/6:  # Nearly horizontal
                horizontal_lines.append(line)
            elif abs(angle - np.pi/2) < np.pi/6:  # Nearly vertical
                vertical_lines.append(line)
        
        # Grid pattern has both horizontal and vertical lines
        return len(horizontal_lines) > 2 and len(vertical_lines) > 2
    
    def has_geometric_pattern(self, gray: np.ndarray) -> bool:
        """Check for geometric patterns (parquet)"""
        # Use FFT to detect regular patterns
        f_transform = np.fft.fft2(gray)
        f_shift = np.fft.fftshift(f_transform)
        magnitude = np.abs(f_shift)
        
        # Look for peaks in frequency domain
        threshold = np.percentile(magnitude, 95)
        peaks = magnitude > threshold
        
        # Geometric patterns show regular peaks
        return np.sum(peaks) > 10 and np.sum(peaks) < 100
    
    def has_textile_texture(self, gray: np.ndarray) -> bool:
        """Check for textile/carpet texture"""
        # Textile has fine, uniform texture
        laplacian = cv2.Laplacian(gray, cv2.CV_64F)
        texture_variance = np.var(laplacian)
        
        # Textile has moderate, uniform variance
        return 100 < texture_variance < 1000


class PatternDetector:
    """
    Detect specific patterns in floor images
    """
    
    def detect_patterns(self, image: np.ndarray) -> Dict[str, Any]:
        """
        Detect various floor patterns
        """
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        
        patterns = {
            'patterns': [],
            'line_density': self.calculate_line_density(gray),
            'edge_density': self.calculate_edge_density(gray),
            'regularity_score': self.calculate_regularity(gray)
        }
        
        # Check for specific patterns
        if self.has_herringbone_pattern(gray):
            patterns['patterns'].append('herringbone')
        
        if self.has_plank_pattern(gray):
            patterns['patterns'].append('plank')
        
        if self.has_tile_pattern(gray):
            patterns['patterns'].append('tile')
        
        if self.has_chevron_pattern(gray):
            patterns['patterns'].append('chevron')
        
        return patterns
    
    def calculate_line_density(self, gray: np.ndarray) -> float:
        """Calculate density of lines in image"""
        edges = cv2.Canny(gray, 50, 150)
        return np.sum(edges > 0) / edges.size
    
    def calculate_edge_density(self, gray: np.ndarray) -> float:
        """Calculate edge density"""
        sobelx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
        sobely = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
        magnitude = np.sqrt(sobelx**2 + sobely**2)
        return np.mean(magnitude)
    
    def calculate_regularity(self, gray: np.ndarray) -> float:
        """Calculate pattern regularity score"""
        # Use autocorrelation to detect regular patterns
        autocorr = cv2.matchTemplate(gray, gray, cv2.TM_CCORR_NORMED)
        return float(np.std(autocorr))
    
    def has_herringbone_pattern(self, gray: np.ndarray) -> bool:
        """Detect herringbone parquet pattern"""
        # Herringbone has diagonal lines at 45 and 135 degrees
        edges = cv2.Canny(gray, 50, 150)
        lines = cv2.HoughLines(edges, 1, np.pi/180, 100)
        
        if lines is None:
            return False
        
        # Check for lines at 45 and 135 degrees
        angles = [line[0][1] for line in lines]
        diagonal_45 = sum(1 for a in angles if abs(a - np.pi/4) < 0.1)
        diagonal_135 = sum(1 for a in angles if abs(a - 3*np.pi/4) < 0.1)
        
        return diagonal_45 > 5 and diagonal_135 > 5
    
    def has_plank_pattern(self, gray: np.ndarray) -> bool:
        """Detect plank flooring pattern"""
        # Planks have strong horizontal or vertical lines
        edges = cv2.Canny(gray, 30, 100)
        lines = cv2.HoughLinesP(edges, 1, np.pi/180, 50, minLineLength=100, maxLineGap=20)
        
        if lines is None:
            return False
        
        # Count parallel lines
        parallel_count = 0
        for i, line1 in enumerate(lines):
            for line2 in lines[i+1:]:
                if self.are_parallel(line1[0], line2[0]):
                    parallel_count += 1
        
        return parallel_count > 10
    
    def has_tile_pattern(self, gray: np.ndarray) -> bool:
        """Detect tile pattern with grout lines"""
        # Already checked in texture analyzer
        return False  # Delegate to grout line detection
    
    def has_chevron_pattern(self, gray: np.ndarray) -> bool:
        """Detect chevron parquet pattern"""
        # Chevron has V-shaped patterns
        edges = cv2.Canny(gray, 50, 150)
        
        # Look for V shapes using template matching
        # This is simplified - real implementation would use templates
        lines = cv2.HoughLines(edges, 1, np.pi/180, 80)
        
        if lines is None:
            return False
        
        # Chevron has lines at specific angles forming V shapes
        angles = [line[0][1] for line in lines]
        left_diagonal = sum(1 for a in angles if 0.3 < a < 0.8)
        right_diagonal = sum(1 for a in angles if 2.3 < a < 2.8)
        
        return left_diagonal > 3 and right_diagonal > 3
    
    def are_parallel(self, line1: Tuple, line2: Tuple, angle_threshold: float = 0.1) -> bool:
        """Check if two lines are parallel"""
        x1, y1, x2, y2 = line1
        x3, y3, x4, y4 = line2
        
        angle1 = np.arctan2(y2 - y1, x2 - x1)
        angle2 = np.arctan2(y4 - y3, x4 - x3)
        
        return abs(angle1 - angle2) < angle_threshold


def create_floor_type_classifier():
    """
    Factory function to create a floor type classifier
    """
    model_path = os.getenv('FLOOR_CLASSIFIER_MODEL', '/app/models/danish/floor_classifier.pt')
    return DanishFloorTypeDetector(model_path)