import numpy as np
import cv2
from typing import List, Dict, Tuple, Optional
import logging
from dataclasses import dataclass

from core.pipeline import AIProcessor, ProcessingContext, ProcessingStage

logger = logging.getLogger(__name__)

@dataclass
class Room:
    id: str
    name: str
    area: float
    perimeter: float
    dimensions: Dict[str, float]
    confidence: float

class MeasurementProcessor(AIProcessor):
    def __init__(self, scale_factor: Optional[float] = None):
        """
        Initialize measurement processor
        
        Args:
            scale_factor: meters per pixel (if known)
        """
        self.scale_factor = scale_factor or 0.01  # Default: 1cm per pixel
        
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        context.stage = ProcessingStage.MEASUREMENT
        
        try:
            # Get segmentation results
            segmentation = context.results.get('segmentation', {})
            rooms = segmentation.get('rooms', [])
            
            # Get OCR results
            ocr = context.results.get('ocr', {})
            measurements = ocr.get('measurements', [])
            room_labels = ocr.get('room_labels', [])
            
            # Get object detection results
            detection = context.results.get('object_detection', {})
            
            # Calculate scale from measurements if available
            if measurements:
                self.calibrate_scale(measurements, context)
            
            # Process rooms and calculate areas
            processed_rooms = self.process_rooms(rooms, room_labels)
            
            # Calculate total floor area
            total_area = self.calculate_total_area(processed_rooms)
            
            # Extract door and window dimensions
            openings = self.process_openings(detection)
            
            # Generate measurement summary
            summary = self.generate_summary(processed_rooms, total_area, openings)
            
            # Store results
            context.results['measurements'] = {
                'rooms': processed_rooms,
                'total_area': total_area,
                'openings': openings,
                'scale_factor': self.scale_factor,
                'summary': summary,
                'confidence': self.calculate_overall_confidence(processed_rooms)
            }
            
            # Check if needs review
            confidence = context.results['measurements']['confidence']
            if confidence < 0.7:
                context.metadata['requires_review'] = True
                context.metadata['confidence'] = confidence
            
            logger.info(f"Measurement processing completed: {len(processed_rooms)} rooms, total area: {total_area:.2f}m²")
            
        except Exception as e:
            context.errors.append(f"Measurement processing failed: {str(e)}")
            logger.error(f"Measurement processing error: {e}")
            
        return context
    
    def calibrate_scale(self, measurements: List[Dict], context: ProcessingContext):
        """Calibrate scale factor from OCR measurements"""
        try:
            # Look for dimension lines in the image
            image_path = context.file_path
            image = cv2.imread(image_path)
            
            # For each measurement, try to find corresponding pixel distance
            for measurement in measurements:
                bbox = measurement.get('bbox', [])
                value_meters = measurement.get('value_in_meters', 0)
                
                if bbox and value_meters > 0:
                    # Calculate pixel distance
                    pixel_distance = self.calculate_pixel_distance(bbox)
                    
                    if pixel_distance > 0:
                        # Calculate scale factor
                        scale = value_meters / pixel_distance
                        
                        # Update scale factor if reasonable
                        if 0.001 < scale < 0.1:  # Between 1mm and 10cm per pixel
                            self.scale_factor = scale
                            logger.info(f"Scale factor calibrated: {scale:.4f} m/pixel")
                            break
                            
        except Exception as e:
            logger.warning(f"Failed to calibrate scale: {e}")
    
    def calculate_pixel_distance(self, bbox: List[int]) -> float:
        """Calculate pixel distance from bounding box"""
        if len(bbox) >= 4:
            x1, y1, x2, y2 = bbox[:4]
            width = abs(x2 - x1)
            height = abs(y2 - y1)
            # Use the larger dimension as the distance
            return max(width, height)
        return 0
    
    def process_rooms(self, rooms: List[Dict], room_labels: List[Dict]) -> List[Dict]:
        """Process rooms and match with labels"""
        processed_rooms = []
        
        for i, room in enumerate(rooms):
            # Try to match with room label
            room_name = self.match_room_label(room, room_labels)
            if not room_name:
                room_name = f"Room {i+1}"
            
            # Calculate real-world measurements
            area_m2 = room.get('area', 0) * (self.scale_factor ** 2)
            perimeter_m = room.get('perimeter', 0) * self.scale_factor
            
            # Estimate dimensions (simplified rectangular assumption)
            dimensions = self.estimate_dimensions(room, self.scale_factor)
            
            processed_room = {
                'id': room.get('id', f"room_{i}"),
                'name': room_name,
                'area_m2': round(area_m2, 2),
                'perimeter_m': round(perimeter_m, 2),
                'dimensions': dimensions,
                'bbox': room.get('bbox', []),
                'confidence': room.get('confidence', 0.5)
            }
            
            processed_rooms.append(processed_room)
        
        return processed_rooms
    
    def match_room_label(self, room: Dict, room_labels: List[Dict]) -> Optional[str]:
        """Match room with its label based on position"""
        room_bbox = room.get('bbox', [])
        if not room_bbox or len(room_bbox) < 4:
            return None
        
        room_center = self.get_bbox_center(room_bbox)
        
        # Find closest label
        min_distance = float('inf')
        closest_label = None
        
        for label in room_labels:
            label_pos = label.get('position', {})
            label_x = label_pos.get('x', 0)
            label_y = label_pos.get('y', 0)
            
            # Calculate distance
            distance = np.sqrt((room_center[0] - label_x)**2 + (room_center[1] - label_y)**2)
            
            # Check if label is inside room bbox
            if self.point_in_bbox((label_x, label_y), room_bbox):
                if distance < min_distance:
                    min_distance = distance
                    closest_label = label.get('text', label.get('room_type', ''))
        
        return closest_label
    
    def get_bbox_center(self, bbox: List[int]) -> Tuple[float, float]:
        """Get center of bounding box"""
        if len(bbox) >= 4:
            x1, y1, x2, y2 = bbox[:4]
            return ((x1 + x2) / 2, (y1 + y2) / 2)
        return (0, 0)
    
    def point_in_bbox(self, point: Tuple[float, float], bbox: List[int]) -> bool:
        """Check if point is inside bounding box"""
        if len(bbox) >= 4:
            x1, y1, x2, y2 = bbox[:4]
            px, py = point
            return x1 <= px <= x2 and y1 <= py <= y2
        return False
    
    def estimate_dimensions(self, room: Dict, scale_factor: float) -> Dict[str, float]:
        """Estimate room dimensions from bounding box"""
        bbox = room.get('bbox', [])
        if len(bbox) >= 4:
            x1, y1, x2, y2 = bbox[:4]
            width_pixels = abs(x2 - x1)
            height_pixels = abs(y2 - y1)
            
            width_m = width_pixels * scale_factor
            height_m = height_pixels * scale_factor
            
            return {
                'width': round(width_m, 2),
                'length': round(height_m, 2)
            }
        
        return {'width': 0, 'length': 0}
    
    def calculate_total_area(self, rooms: List[Dict]) -> float:
        """Calculate total floor area"""
        total = sum(room.get('area_m2', 0) for room in rooms)
        return round(total, 2)
    
    def process_openings(self, detection: Dict) -> Dict:
        """Process doors and windows"""
        doors = detection.get('doors', [])
        windows = detection.get('windows', [])
        
        processed_openings = {
            'doors': [],
            'windows': []
        }
        
        # Process doors
        for door in doors:
            bbox = door.get('bbox', [])
            if bbox:
                width = (bbox[2] - bbox[0]) * self.scale_factor
                height = (bbox[3] - bbox[1]) * self.scale_factor
                
                processed_openings['doors'].append({
                    'id': door.get('id'),
                    'width_m': round(width, 2),
                    'height_m': round(height, 2),
                    'confidence': door.get('confidence', 0.5)
                })
        
        # Process windows
        for window in windows:
            bbox = window.get('bbox', [])
            if bbox:
                width = (bbox[2] - bbox[0]) * self.scale_factor
                height = (bbox[3] - bbox[1]) * self.scale_factor
                
                processed_openings['windows'].append({
                    'id': window.get('id'),
                    'width_m': round(width, 2),
                    'height_m': round(height, 2),
                    'confidence': window.get('confidence', 0.5)
                })
        
        return processed_openings
    
    def generate_summary(self, rooms: List[Dict], total_area: float, openings: Dict) -> Dict:
        """Generate measurement summary"""
        return {
            'total_rooms': len(rooms),
            'total_area_m2': total_area,
            'total_doors': len(openings.get('doors', [])),
            'total_windows': len(openings.get('windows', [])),
            'largest_room': max(rooms, key=lambda r: r.get('area_m2', 0)) if rooms else None,
            'smallest_room': min(rooms, key=lambda r: r.get('area_m2', 0)) if rooms else None,
            'average_room_area': round(total_area / len(rooms), 2) if rooms else 0
        }
    
    def calculate_overall_confidence(self, rooms: List[Dict]) -> float:
        """Calculate overall confidence score"""
        if not rooms:
            return 0.0
        
        confidences = [room.get('confidence', 0.5) for room in rooms]
        return sum(confidences) / len(confidences)
    
    def validate_input(self, context: ProcessingContext) -> bool:
        # Check if required results are present
        return 'segmentation' in context.results or 'ocr' in context.results
    
    def get_confidence_threshold(self) -> float:
        return 0.6