"""
Room Detection Worker - Detects and segments rooms in floor plan images
Second stage in the AI processing pipeline
"""

import os
import io
import json
import torch
from segment_anything import sam_model_registry, SamPredictor
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
from PIL import Image, ImageDraw
import cv2

from worker_manager import EnhancedWorkerManager
from base_worker import BaseWorker  # Keep for backwards compatibility
from config import MODEL_CONFIG
from model_manager import ModelManager


class RoomDetectorWorker(EnhancedWorkerManager):
    """
    Room detection worker that identifies and segments rooms in floor plan images
    Uses SAM (Segment Anything Model) for real segmentation
    """
    
    def __init__(self):
        super().__init__(
            queue_name='images.ready',
            worker_name='RoomDetectorWorker',
            next_queue='rooms.detected'
        )
        
        # Load model configuration
        self.room_config = MODEL_CONFIG['room_detection']
        self.sam_config = MODEL_CONFIG['sam']
        self.confidence_threshold = self.room_config['confidence_threshold']
        self.min_room_area = self.room_config['min_area']
        
        # Initialize model manager and load SAM model
        self.model_manager = ModelManager(self.logger)
        self.sam_model = None
        self.sam_predictor = None
        self._initialize_model()
    
    def _initialize_model(self):
        """
        Initialize the SAM model
        """
        try:
            # Verify models are available
            verification_results = self.model_manager.verify_models()
            if not verification_results.get('sam', False):
                self.logger.info("SAM model not found, downloading...")
                if not self.model_manager.download_sam_model():
                    raise RuntimeError("Failed to download SAM model")
            
            # Load SAM model
            model_type = self.sam_config['model_type']
            model_path = self.sam_config['model_path']
            self.logger.info(f"Loading SAM model ({model_type}) from {model_path}")
            
            self.sam_model = sam_model_registry[model_type](checkpoint=model_path)
            
            # Set device
            device = self.sam_config.get('device', 'cpu')
            if device == 'cuda' and not torch.cuda.is_available():
                self.logger.warning("CUDA requested but not available, using CPU")
                device = 'cpu'
            
            self.sam_model.to(device)
            
            # Initialize predictor
            self.sam_predictor = SamPredictor(self.sam_model)
            
            self.logger.info(f"SAM model loaded successfully on {device}")
            
        except Exception as e:
            self.logger.error(f"Failed to initialize SAM model: {e}")
            raise
    
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process images to detect and segment rooms
        
        Args:
            message: Message containing image paths
            
        Returns:
            Processing results with detected rooms
        """
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        images = message.get('images', [])
        
        self.logger.info(f"Starting room detection for document {document_id}")
        
        all_rooms = []
        room_visualizations = []
        
        for img_info in images:
            try:
                # Download image from MinIO
                img_data = self.download_file(img_info['bucket'], img_info['path'])
                
                # Load image
                image = Image.open(io.BytesIO(img_data))
                
                # Detect rooms (using simplified detection for MVP)
                rooms = self.detect_rooms(image, img_info['page'])
                
                # Create visualization
                viz_path = self.create_visualization(
                    image, rooms, document_id, project_id, img_info['page']
                )
                
                # Add rooms to results
                for room in rooms:
                    room['page'] = img_info['page']
                    room['source_image'] = img_info['path']
                    all_rooms.append(room)
                
                room_visualizations.append(viz_path)
                
                self.logger.info(f"Detected {len(rooms)} rooms on page {img_info['page']}")
                
            except Exception as e:
                self.logger.error(f"Error processing image {img_info['path']}: {e}")
        
        # Prepare result
        result = {
            'documentId': document_id,
            'projectId': project_id,
            'status': 'rooms_detected',
            'roomCount': len(all_rooms),
            'rooms': all_rooms,
            'visualizations': room_visualizations,
            'metadata': {
                'confidence_threshold': self.confidence_threshold,
                'total_pages': len(images),
                'worker': self.worker_name
            }
        }
        
        # Update document status
        self.update_document_status(document_id, 'PROCESSING', {
            'stage': 'rooms_detected',
            'rooms_found': len(all_rooms)
        })
        
        return result
    
    def detect_rooms(self, image: Image.Image, page_num: int) -> List[Dict[str, Any]]:
        """
        Detect rooms in the floor plan image using SAM for segmentation
        
        Args:
            image: PIL Image object
            page_num: Page number
            
        Returns:
            List of detected rooms with metadata
        """
        if self.sam_predictor is None:
            self.logger.error("SAM model not initialized")
            return []
        
        try:
            # Convert to numpy array for processing
            img_array = np.array(image.convert('RGB'))
            
            # Set image for SAM predictor
            self.sam_predictor.set_image(img_array)
            
            # First, use traditional computer vision to find potential room areas
            gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)
            
            # Apply preprocessing to enhance room boundaries
            # Use adaptive thresholding to handle varying lighting
            thresh = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, 
                                         cv2.THRESH_BINARY_INV, 11, 2)
            
            # Clean up noise
            kernel = np.ones((3, 3), np.uint8)
            cleaned = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel)
            cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_OPEN, kernel)
            
            # Find contours for potential room areas
            contours, _ = cv2.findContours(cleaned, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            rooms = []
            room_types = self.room_config['room_types']
            
            # Generate grid points for SAM prompting
            grid_points = self._generate_room_grid_points(img_array.shape[:2])
            
            # Use SAM to segment each potential room area
            for i, contour in enumerate(contours):
                area = cv2.contourArea(contour)
                
                # Filter small contours
                if area < self.min_room_area:
                    continue
                
                # Get center point for SAM prompting
                moments = cv2.moments(contour)
                if moments['m00'] == 0:
                    continue
                
                center_x = int(moments['m10'] / moments['m00'])
                center_y = int(moments['m01'] / moments['m00'])
                
                # Use SAM to get precise segmentation
                masks, scores, _ = self.sam_predictor.predict(
                    point_coords=np.array([[center_x, center_y]]),
                    point_labels=np.array([1]),
                    multimask_output=True
                )
                
                # Select the best mask
                if len(masks) > 0:
                    best_mask_idx = np.argmax(scores)
                    mask = masks[best_mask_idx]
                    confidence = float(scores[best_mask_idx])
                    
                    # Skip low confidence detections
                    if confidence < self.confidence_threshold:
                        continue
                    
                    # Extract polygon from mask
                    polygon = self._mask_to_polygon(mask)
                    
                    if len(polygon) < 3:  # Need at least 3 points for a polygon
                        continue
                    
                    # Get bounding box
                    x, y, w, h = cv2.boundingRect(np.array(polygon, dtype=np.int32))
                    
                    # Calculate area
                    mask_area = np.sum(mask)
                    area_m2 = mask_area * 0.0001  # Mock conversion factor
                    
                    # Classify room type based on shape and size
                    room_type = self._classify_room_type(mask, polygon, area)
                    
                    room = {
                        'id': f"room_{page_num}_{i}",
                        'type': room_type,
                        'polygon': polygon,
                        'bbox': {
                            'x': int(x),
                            'y': int(y),
                            'width': int(w),
                            'height': int(h)
                        },
                        'area_pixels': float(mask_area),
                        'area_m2': round(area_m2, 2),
                        'confidence': round(confidence, 3),
                        'center': {
                            'x': center_x,
                            'y': center_y
                        },
                        'sam_score': round(confidence, 3)
                    }
                    
                    rooms.append(room)
            
            # Try additional segmentation with grid points for missed areas
            additional_rooms = self._segment_grid_points(grid_points, page_num, len(rooms))
            rooms.extend(additional_rooms)
            
            # Sort rooms by area (largest first)
            rooms.sort(key=lambda r: r['area_pixels'], reverse=True)
            
            # Remove overlapping rooms
            rooms = self._remove_overlapping_rooms(rooms)
            
            # Limit to reasonable number of rooms
            rooms = rooms[:20]
            
            self.logger.info(f"Detected {len(rooms)} rooms using SAM")
            return rooms
            
        except Exception as e:
            self.logger.error(f"Error in SAM room detection: {e}")
            return []
    
    def create_visualization(self, image: Image.Image, rooms: List[Dict[str, Any]], 
                            document_id: str, project_id: str, page_num: int) -> str:
        """
        Create visualization of detected rooms
        
        Args:
            image: Original image
            rooms: List of detected rooms
            document_id: Document ID
            project_id: Project ID
            page_num: Page number
            
        Returns:
            Path to visualization image in MinIO
        """
        # Create a copy for visualization
        viz_image = image.copy()
        draw = ImageDraw.Draw(viz_image, 'RGBA')
        
        # Color map for room types
        color_map = {
            'bedroom': (100, 150, 200, 80),
            'bathroom': (150, 200, 100, 80),
            'kitchen': (200, 100, 150, 80),
            'living_room': (200, 200, 100, 80),
            'hallway': (150, 150, 150, 80),
            'storage': (100, 100, 100, 80)
        }
        
        # Draw each room
        for room in rooms:
            color = color_map.get(room['type'], (128, 128, 128, 80))
            
            # Draw polygon
            if len(room['polygon']) > 2:
                polygon_points = [(p[0], p[1]) for p in room['polygon']]
                draw.polygon(polygon_points, fill=color, outline=(255, 0, 0, 255))
            
            # Draw bounding box
            bbox = room['bbox']
            draw.rectangle(
                [(bbox['x'], bbox['y']), 
                 (bbox['x'] + bbox['width'], bbox['y'] + bbox['height'])],
                outline=(0, 255, 0, 255),
                width=2
            )
            
            # Add label
            label = f"{room['type']} ({room['confidence']:.2f})"
            draw.text(
                (bbox['x'] + 5, bbox['y'] + 5),
                label,
                fill=(255, 0, 0, 255)
            )
        
        # Convert to bytes
        img_buffer = io.BytesIO()
        viz_image.save(img_buffer, format='PNG')
        img_data = img_buffer.getvalue()
        
        # Upload to MinIO
        object_name = f"{project_id}/{document_id}/room_detection_page_{page_num:03d}.png"
        
        self.upload_file(
            bucket='room-detections',
            object_name=object_name,
            data=img_data,
            content_type='image/png',
            metadata={
                'document_id': document_id,
                'project_id': project_id,
                'page_number': str(page_num),
                'room_count': str(len(rooms))
            }
        )
        
        return object_name
    
    def _generate_room_grid_points(self, img_shape: Tuple[int, int]) -> List[Tuple[int, int]]:
        """
        Generate a grid of points for SAM prompting to find missed rooms
        
        Args:
            img_shape: Shape of the image (height, width)
            
        Returns:
            List of (x, y) points
        """
        height, width = img_shape
        grid_points = []
        
        # Create a grid with spacing based on image size
        step_x = max(width // 8, 50)  # Minimum 50 pixel spacing
        step_y = max(height // 8, 50)
        
        for y in range(step_y, height - step_y, step_y):
            for x in range(step_x, width - step_x, step_x):
                grid_points.append((x, y))
        
        return grid_points
    
    def _mask_to_polygon(self, mask: np.ndarray) -> List[Tuple[int, int]]:
        """
        Convert a binary mask to a polygon
        
        Args:
            mask: Binary mask array
            
        Returns:
            List of (x, y) points forming the polygon
        """
        # Find contours in the mask
        mask_uint8 = (mask * 255).astype(np.uint8)
        contours, _ = cv2.findContours(mask_uint8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        if len(contours) == 0:
            return []
        
        # Get the largest contour
        largest_contour = max(contours, key=cv2.contourArea)
        
        # Simplify contour to polygon
        epsilon = 0.02 * cv2.arcLength(largest_contour, True)
        approx = cv2.approxPolyDP(largest_contour, epsilon, True)
        
        # Convert to list of tuples
        polygon = [(int(point[0][0]), int(point[0][1])) for point in approx]
        
        return polygon
    
    def _classify_room_type(self, mask: np.ndarray, polygon: List[Tuple[int, int]], area: float) -> str:
        """
        Classify room type based on shape, size, and other features
        
        Args:
            mask: Binary mask of the room
            polygon: Polygon points of the room
            area: Area of the room in pixels
            
        Returns:
            Classified room type
        """
        room_types = self.room_config['room_types']
        
        # Calculate shape features
        aspect_ratio = self._calculate_aspect_ratio(polygon)
        compactness = self._calculate_compactness(polygon, area)
        
        # Simple heuristic-based classification
        # In production, this could be replaced with a trained classifier
        
        # Very small rooms are likely storage or hallway
        if area < 500:
            return 'storage' if 'storage' in room_types else 'hallway'
        
        # Long, narrow rooms are likely hallways
        if aspect_ratio > 3.0 or aspect_ratio < 0.33:
            return 'hallway' if 'hallway' in room_types else 'bedroom'
        
        # Small, compact rooms might be bathrooms
        if area < 1500 and compactness > 0.7:
            return 'bathroom' if 'bathroom' in room_types else 'bedroom'
        
        # Medium rooms with moderate compactness might be bedrooms
        if area < 3000:
            return 'bedroom' if 'bedroom' in room_types else 'living_room'
        
        # Large rooms are likely living areas or kitchens
        if area > 5000:
            return 'living_room' if 'living_room' in room_types else 'bedroom'
        
        # Default classification
        return room_types[0] if room_types else 'unknown'
    
    def _calculate_aspect_ratio(self, polygon: List[Tuple[int, int]]) -> float:
        """Calculate aspect ratio of the bounding rectangle"""
        if len(polygon) < 3:
            return 1.0
        
        points = np.array(polygon, dtype=np.int32)
        x, y, w, h = cv2.boundingRect(points)
        
        if h == 0:
            return float('inf')
        
        return w / h
    
    def _calculate_compactness(self, polygon: List[Tuple[int, int]], area: float) -> float:
        """Calculate compactness (circularity) of the polygon"""
        if len(polygon) < 3 or area == 0:
            return 0.0
        
        points = np.array(polygon, dtype=np.int32)
        perimeter = cv2.arcLength(points, True)
        
        if perimeter == 0:
            return 0.0
        
        # Compactness = 4π * area / perimeter²
        # Circle has compactness of 1.0, square has ~0.785
        return 4 * np.pi * area / (perimeter * perimeter)
    
    def _segment_grid_points(self, grid_points: List[Tuple[int, int]], 
                             page_num: int, room_offset: int) -> List[Dict[str, Any]]:
        """
        Use SAM to segment additional rooms from grid points
        
        Args:
            grid_points: List of points to try for segmentation
            page_num: Page number
            room_offset: Offset for room IDs
            
        Returns:
            List of additional room dictionaries
        """
        additional_rooms = []
        
        for i, (x, y) in enumerate(grid_points):
            try:
                # Use SAM to predict mask at this point
                masks, scores, _ = self.sam_predictor.predict(
                    point_coords=np.array([[x, y]]),
                    point_labels=np.array([1]),
                    multimask_output=True
                )
                
                if len(masks) > 0:
                    best_mask_idx = np.argmax(scores)
                    mask = masks[best_mask_idx]
                    confidence = float(scores[best_mask_idx])
                    
                    # Only accept high-confidence predictions for grid points
                    if confidence < 0.8:
                        continue
                    
                    # Check if this is a large enough area
                    mask_area = np.sum(mask)
                    if mask_area < self.min_room_area:
                        continue
                    
                    # Extract polygon from mask
                    polygon = self._mask_to_polygon(mask)
                    
                    if len(polygon) < 3:
                        continue
                    
                    # Get bounding box
                    bbox_points = np.array(polygon, dtype=np.int32)
                    x_bbox, y_bbox, w_bbox, h_bbox = cv2.boundingRect(bbox_points)
                    
                    # Classify room type
                    room_type = self._classify_room_type(mask, polygon, mask_area)
                    
                    # Calculate area in m²
                    area_m2 = mask_area * 0.0001
                    
                    room = {
                        'id': f"room_{page_num}_{room_offset + i}",
                        'type': room_type,
                        'polygon': polygon,
                        'bbox': {
                            'x': int(x_bbox),
                            'y': int(y_bbox),
                            'width': int(w_bbox),
                            'height': int(h_bbox)
                        },
                        'area_pixels': float(mask_area),
                        'area_m2': round(area_m2, 2),
                        'confidence': round(confidence, 3),
                        'center': {
                            'x': x,
                            'y': y
                        },
                        'sam_score': round(confidence, 3),
                        'detection_method': 'grid_point'
                    }
                    
                    additional_rooms.append(room)
                    
            except Exception as e:
                # Log but continue with other grid points
                self.logger.debug(f"Grid point segmentation failed at ({x}, {y}): {e}")
                continue
        
        return additional_rooms
    
    def _remove_overlapping_rooms(self, rooms: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Remove overlapping rooms, keeping the one with higher confidence
        
        Args:
            rooms: List of room dictionaries
            
        Returns:
            List of non-overlapping rooms
        """
        if len(rooms) <= 1:
            return rooms
        
        # Sort by confidence (highest first)
        rooms_sorted = sorted(rooms, key=lambda r: r['confidence'], reverse=True)
        filtered_rooms = []
        
        for current_room in rooms_sorted:
            is_overlapping = False
            
            for existing_room in filtered_rooms:
                # Calculate intersection over union (IoU)
                iou = self._calculate_room_iou(current_room, existing_room)
                
                # If rooms overlap significantly, skip the current one
                if iou > 0.5:
                    is_overlapping = True
                    break
            
            if not is_overlapping:
                filtered_rooms.append(current_room)
        
        return filtered_rooms
    
    def _calculate_room_iou(self, room1: Dict[str, Any], room2: Dict[str, Any]) -> float:
        """
        Calculate Intersection over Union (IoU) between two rooms
        
        Args:
            room1: First room dictionary
            room2: Second room dictionary
            
        Returns:
            IoU score between 0 and 1
        """
        bbox1 = room1['bbox']
        bbox2 = room2['bbox']
        
        # Calculate intersection
        x1_inter = max(bbox1['x'], bbox2['x'])
        y1_inter = max(bbox1['y'], bbox2['y'])
        x2_inter = min(bbox1['x'] + bbox1['width'], bbox2['x'] + bbox2['width'])
        y2_inter = min(bbox1['y'] + bbox1['height'], bbox2['y'] + bbox2['height'])
        
        if x2_inter <= x1_inter or y2_inter <= y1_inter:
            return 0.0
        
        intersection_area = (x2_inter - x1_inter) * (y2_inter - y1_inter)
        
        # Calculate union
        area1 = bbox1['width'] * bbox1['height']
        area2 = bbox2['width'] * bbox2['height']
        union_area = area1 + area2 - intersection_area
        
        if union_area == 0:
            return 0.0
        
        return intersection_area / union_area


def main():
    """Main entry point for the room detector worker"""
    worker = RoomDetectorWorker()
    try:
        worker.start()
    except KeyboardInterrupt:
        worker.logger.info("Received shutdown signal")
    finally:
        worker.stop()


if __name__ == '__main__':
    main()