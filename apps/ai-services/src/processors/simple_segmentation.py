"""
Simple segmentation processor using OpenCV for floor plan analysis
This is a fallback when SAM models are not available or compatible
"""

import cv2
import numpy as np
from typing import List, Dict, Tuple, Optional
import os
import logging
import sys

# Add parent directory to path for imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.pipeline import AIProcessor, ProcessingContext, ProcessingStage

logger = logging.getLogger(__name__)

class SimpleSegmentationProcessor(AIProcessor):
    """
    Simple segmentation using traditional computer vision techniques
    Works reliably without requiring specific model files
    """
    
    def __init__(self):
        self.min_room_area = 5000  # Minimum area for a room in pixels
        self.min_wall_length = 50  # Minimum length for a wall segment
        
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        context.stage = ProcessingStage.SEGMENTATION
        
        try:
            # Load image
            image = cv2.imread(context.file_path)
            if image is None:
                raise ValueError(f"Could not load image from {context.file_path}")
                
            image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            
            # Perform segmentation
            segments = self.segment_floor_plan(image_rgb)
            
            # Extract room boundaries
            rooms = self.extract_rooms(segments, image_rgb)
            
            # Store results
            context.results['segmentation'] = {
                'rooms': rooms,
                'segments': self.serialize_segments(segments),
                'confidence': self.calculate_confidence(segments),
                'model_version': 'opencv_simple',
                'method': 'traditional_cv'
            }
            
            # Save processed image
            processed_path = await self.save_segmented_image(
                image_rgb, segments, rooms, context.document_id
            )
            context.results['segmented_image_path'] = processed_path
            
            logger.info(f"Simple segmentation completed: {len(rooms)} rooms found")
            
        except Exception as e:
            context.stage = ProcessingStage.FAILED
            context.errors.append(f"Segmentation failed: {str(e)}")
            logger.error(f"Segmentation error: {e}")
            
        return context
    
    def segment_floor_plan(self, image: np.ndarray) -> List[Dict]:
        """Segment floor plan using traditional CV techniques"""
        h, w = image.shape[:2]
        
        # Convert to grayscale
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        
        # Apply Gaussian blur to reduce noise
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        
        # Edge detection using Canny
        edges = cv2.Canny(blurred, 50, 150)
        
        # Apply morphological operations to connect edges
        kernel = np.ones((3, 3), np.uint8)
        closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel, iterations=2)
        
        # Find contours
        contours, hierarchy = cv2.findContours(closed, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
        
        segments = []
        for i, contour in enumerate(contours):
            area = cv2.contourArea(contour)
            
            # Filter out very small contours
            if area < 1000:
                continue
                
            # Get bounding box
            x, y, w, h = cv2.boundingRect(contour)
            
            # Approximate polygon
            epsilon = 0.02 * cv2.arcLength(contour, True)
            approx = cv2.approxPolyDP(contour, epsilon, True)
            
            # Create mask for this segment
            mask = np.zeros(gray.shape, dtype=np.uint8)
            cv2.drawContours(mask, [contour], -1, 255, -1)
            
            # Classify segment
            segment_type = self.classify_segment(area, w, h, len(approx))
            
            segment = {
                'id': f"segment_{i}",
                'contour': contour,
                'mask': mask > 0,
                'area': float(area),
                'bbox': [x, y, x + w, y + h],
                'type': segment_type,
                'vertices': len(approx),
                'score': 0.7  # Default confidence
            }
            
            segments.append(segment)
        
        # Sort by area (larger first)
        segments.sort(key=lambda x: x['area'], reverse=True)
        
        return segments
    
    def classify_segment(self, area: float, width: float, height: float, vertices: int) -> str:
        """Classify segment based on geometric properties"""
        aspect_ratio = max(width, height) / min(width, height) if min(width, height) > 0 else 1
        
        # Classification based on area and shape
        if area > 10000:
            if aspect_ratio < 2 and vertices <= 8:
                return 'room'
            elif aspect_ratio >= 2:
                return 'corridor'
            else:
                return 'large_space'
        elif area > 5000:
            if vertices <= 6:
                return 'small_room'
            else:
                return 'irregular_space'
        elif area > 2000:
            if aspect_ratio > 3:
                return 'wall'
            else:
                return 'closet'
        else:
            return 'detail'
    
    def extract_rooms(self, segments: List[Dict], image: np.ndarray) -> List[Dict]:
        """Extract room information from segments"""
        rooms = []
        room_types = {'room', 'small_room', 'corridor', 'large_space', 'closet'}
        
        room_id = 0
        for segment in segments:
            if segment['type'] in room_types:
                # Calculate room properties
                contour = segment['contour']
                M = cv2.moments(contour)
                
                if M["m00"] != 0:
                    cx = M["m10"] / M["m00"]
                    cy = M["m01"] / M["m00"]
                else:
                    cx, cy = segment['bbox'][0] + (segment['bbox'][2] - segment['bbox'][0]) / 2, \
                             segment['bbox'][1] + (segment['bbox'][3] - segment['bbox'][1]) / 2
                
                room = {
                    'id': f"room_{room_id}",
                    'segment_id': segment['id'],
                    'type': segment['type'],
                    'area': self.calculate_real_area(segment['area']),
                    'pixel_area': segment['area'],
                    'perimeter': cv2.arcLength(contour, True),
                    'centroid': (float(cx), float(cy)),
                    'bbox': segment['bbox'],
                    'vertices': segment['vertices'],
                    'confidence': segment['score']
                }
                
                rooms.append(room)
                room_id += 1
        
        return rooms
    
    def calculate_real_area(self, pixel_area: float) -> float:
        """Estimate real-world area from pixel area"""
        # Assume 1 pixel = 1cm for now (needs calibration from scale)
        scale = 0.01  # meters per pixel
        return pixel_area * (scale ** 2)  # square meters
    
    def serialize_segments(self, segments: List[Dict]) -> List[Dict]:
        """Serialize segments for storage"""
        serialized = []
        for segment in segments[:20]:  # Limit to top 20
            s = {
                'id': segment['id'],
                'type': segment['type'],
                'area': segment['area'],
                'bbox': segment['bbox'],
                'vertices': segment['vertices'],
                'score': segment['score']
            }
            serialized.append(s)
        return serialized
    
    def calculate_confidence(self, segments: List[Dict]) -> float:
        """Calculate overall confidence score"""
        if not segments:
            return 0.0
        
        # Base confidence on number and quality of detected segments
        room_segments = [s for s in segments if 'room' in s['type']]
        if len(room_segments) > 0:
            return min(0.6 + len(room_segments) * 0.05, 0.85)
        else:
            return 0.4
    
    async def save_segmented_image(self, image: np.ndarray, segments: List[Dict], 
                                  rooms: List[Dict], document_id: str) -> str:
        """Save segmented image with visualizations"""
        output_dir = "uploads/processed"
        os.makedirs(output_dir, exist_ok=True)
        
        output_path = os.path.join(output_dir, f"{document_id}_segmented.png")
        
        # Create visualization
        viz = image.copy()
        
        # Color map for different segment types
        color_map = {
            'room': (0, 255, 0),
            'small_room': (0, 200, 0),
            'corridor': (255, 255, 0),
            'large_space': (0, 255, 255),
            'closet': (255, 128, 0),
            'wall': (128, 128, 128),
            'detail': (200, 200, 200)
        }
        
        # Draw room segments
        for room in rooms:
            # Find corresponding segment
            segment = next((s for s in segments if s['id'] == room['segment_id']), None)
            if segment and 'contour' in segment:
                color = color_map.get(segment['type'], (255, 255, 255))
                
                # Draw contour
                cv2.drawContours(viz, [segment['contour']], -1, color, 2)
                
                # Add room label
                cx, cy = room['centroid']
                label = f"{room['type']} ({room['area']:.1f}m²)"
                cv2.putText(viz, label, (int(cx - 30), int(cy)), 
                           cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1)
        
        # Draw bounding boxes for all segments
        for segment in segments[:10]:  # Limit for clarity
            bbox = segment['bbox']
            color = color_map.get(segment['type'], (255, 255, 255))
            cv2.rectangle(viz, (bbox[0], bbox[1]), (bbox[2], bbox[3]), color, 1)
        
        # Save image
        cv2.imwrite(output_path, cv2.cvtColor(viz, cv2.COLOR_RGB2BGR))
        logger.info(f"Segmented image saved to {output_path}")
        
        return output_path
    
    def get_confidence_threshold(self) -> float:
        return 0.6
    
    def validate_input(self, context: ProcessingContext) -> bool:
        # Check if file exists and is an image
        if not os.path.exists(context.file_path):
            return False
        
        # Check file extension
        valid_extensions = ['.jpg', '.jpeg', '.png', '.pdf']
        ext = os.path.splitext(context.file_path)[1].lower()
        return ext in valid_extensions