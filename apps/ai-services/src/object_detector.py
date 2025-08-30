"""
Object Detection Worker - Detects doors, windows, and fixtures in floor plans
Third stage in the AI processing pipeline
"""

import os
import io
import json
import torch
from ultralytics import YOLO
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
from PIL import Image, ImageDraw
import cv2

from worker_manager import EnhancedWorkerManager
from base_worker import BaseWorker  # Keep for backwards compatibility
from config import MODEL_CONFIG
from model_manager import ModelManager
from floor_classifier import FloorTypeClassifier, FloorDetection


class ObjectDetectorWorker(EnhancedWorkerManager):
    """
    Object detection worker that identifies doors, windows, and fixtures in floor plans
    Uses YOLOv8 for real object detection
    """
    
    def __init__(self):
        super().__init__(
            queue_name='rooms.detected',
            worker_name='ObjectDetectorWorker',
            next_queue='objects.detected'
        )
        
        # Load model configuration
        self.model_config = MODEL_CONFIG['object_detection']
        self.yolo_config = MODEL_CONFIG['yolo']
        self.confidence_threshold = self.model_config['confidence_threshold']
        
        # Initialize model manager and load YOLO model
        self.model_manager = ModelManager(self.logger)
        self.yolo_model = None
        self.floor_classifier = None
        self._initialize_model()
        self._initialize_floor_classifier()
    
    def _initialize_model(self):
        """
        Initialize the YOLO model
        """
        try:
            # Verify models are available
            verification_results = self.model_manager.verify_models()
            if not verification_results.get('yolo', False):
                self.logger.info("YOLO model not found, downloading...")
                if not self.model_manager.download_yolo_model():
                    raise RuntimeError("Failed to download YOLO model")
            
            # Load YOLO model - handle PyTorch 2.6 weights_only issue
            model_path = self.yolo_config['model_path']
            self.logger.info(f"Loading YOLO model from {model_path}")
            
            # Temporarily set torch.load defaults for YOLO model loading
            import functools
            original_load = torch.load
            torch.load = functools.partial(original_load, weights_only=False)
            try:
                self.yolo_model = YOLO(model_path)
            finally:
                torch.load = original_load
            
            # Set device
            device = self.yolo_config.get('device', 'cpu')
            if device == 'cuda' and not torch.cuda.is_available():
                self.logger.warning("CUDA requested but not available, using CPU")
                device = 'cpu'
            
            self.yolo_model.to(device)
            self.logger.info(f"YOLO model loaded successfully on {device}")
            
        except Exception as e:
            self.logger.error(f"Failed to initialize YOLO model: {e}")
            raise
    
    def _initialize_floor_classifier(self):
        """
        Initialize the floor type classifier
        """
        try:
            # Initialize floor classifier
            self.floor_classifier = FloorTypeClassifier(use_gpu=self.yolo_config.get('device') == 'cuda')
            self.logger.info("Floor type classifier initialized successfully")
        except Exception as e:
            self.logger.warning(f"Could not initialize floor classifier: {e}")
            self.floor_classifier = None
    
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process images to detect objects (doors, windows, fixtures)
        
        Args:
            message: Message containing room detection results
            
        Returns:
            Processing results with detected objects
        """
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        rooms = message.get('rooms', [])
        images = message.get('images', [])
        
        self.logger.info(f"Starting object detection for document {document_id}")
        
        all_objects = []
        object_visualizations = []
        floor_detections = []
        
        # Group rooms by page for efficient processing
        rooms_by_page = {}
        for room in rooms:
            page = room.get('page', 0)
            if page not in rooms_by_page:
                rooms_by_page[page] = []
            rooms_by_page[page].append(room)
        
        # Process each image
        for img_info in images:
            try:
                page_num = img_info['page']
                page_rooms = rooms_by_page.get(page_num, [])
                
                # Download image from MinIO
                img_data = self.download_file(img_info['bucket'], img_info['path'])
                
                # Load image
                image = Image.open(io.BytesIO(img_data))
                img_array = np.array(image.convert('RGB'))
                
                # Detect objects using real YOLO model
                objects = self.detect_objects(image, page_rooms, page_num)
                
                # Detect floor types for each room
                if self.floor_classifier and page_rooms:
                    floor_types = self.floor_classifier.classify_multiple_floors(img_array, page_rooms)
                    for floor_detection in floor_types:
                        floor_detections.append({
                            'page': page_num,
                            'room_id': floor_detection.room_id,
                            'floor_type': floor_detection.floor_type,
                            'danish_name': floor_detection.danish_name,
                            'confidence': floor_detection.confidence,
                            'characteristics': floor_detection.characteristics
                        })
                
                # Create visualization
                viz_path = self.create_visualization(
                    image, objects, page_rooms, document_id, project_id, page_num
                )
                
                # Add objects to results
                for obj in objects:
                    obj['page'] = page_num
                    obj['source_image'] = img_info['path']
                    all_objects.append(obj)
                
                object_visualizations.append(viz_path)
                
                self.logger.info(f"Detected {len(objects)} objects on page {page_num}")
                
            except Exception as e:
                self.logger.error(f"Error processing image {img_info.get('path')}: {e}")
        
        # Prepare result including room data and floor detections
        result = {
            'documentId': document_id,
            'projectId': project_id,
            'status': 'objects_detected',
            'rooms': rooms,  # Pass through room data
            'objectCount': len(all_objects),
            'objects': all_objects,
            'floorDetections': floor_detections,  # Add floor type detections
            'visualizations': object_visualizations,
            'metadata': {
                'confidence_threshold': self.confidence_threshold,
                'total_pages': len(images),
                'worker': self.worker_name,
                'has_floor_detection': len(floor_detections) > 0,
                'real_yolo_inference': True,  # Confirm real YOLO is being used
                'models_loaded': {
                    'yolo': self.yolo_model is not None,
                    'floor_classifier': self.floor_classifier is not None
                }
            }
        }
        
        # Update document status
        self.update_document_status(document_id, 'PROCESSING', {
            'stage': 'objects_detected',
            'objects_found': len(all_objects),
            'rooms_found': len(rooms)
        })
        
        return result
    
    def detect_objects(self, image: Image.Image, rooms: List[Dict[str, Any]], 
                       page_num: int) -> List[Dict[str, Any]]:
        """
        Detect objects in the floor plan image using REAL YOLO inference
        NO MOCK DATA - This performs actual object detection
        
        Args:
            image: PIL Image object
            rooms: List of detected rooms for context
            page_num: Page number
            
        Returns:
            List of detected objects with metadata from real YOLO inference
        """
        if self.yolo_model is None:
            self.logger.error("YOLO model not initialized - cannot perform real detection")
            return []
        
        try:
            # Convert image to format expected by YOLO
            img_array = np.array(image.convert('RGB'))
            
            # Run REAL inference with proper thresholds
            # Set confidence threshold to ensure quality detections
            min_confidence = max(self.confidence_threshold, 0.25)  # At least 25% confidence
            
            self.logger.info(f"Running REAL YOLO inference with confidence threshold: {min_confidence}")
            
            results = self.yolo_model(
                img_array,
                conf=min_confidence,  # Use real confidence threshold
                iou=self.yolo_config.get('iou_threshold', 0.45),
                verbose=False
            )
            
            objects = []
            
            # Process results
            if len(results) > 0:
                result = results[0]  # Single image
                
                # Extract detections
                boxes = result.boxes
                if boxes is not None:
                    for i, box in enumerate(boxes):
                        # Get box coordinates
                        x1, y1, x2, y2 = box.xyxy[0].cpu().numpy()
                        confidence = float(box.conf[0].cpu().numpy())
                        class_id = int(box.cls[0].cpu().numpy())
                        
                        # Get class name from YOLO model
                        class_name = self.yolo_model.names[class_id]
                        
                        # Map YOLO classes to our object types
                        object_type, object_subtype = self._map_yolo_class(class_name)
                        
                        # Create object entry
                        obj = {
                            'id': f"{object_type}_{page_num}_{i}",
                            'type': object_type,
                            'subtype': object_subtype,
                            'bbox': {
                                'x': int(x1),
                                'y': int(y1),
                                'width': int(x2 - x1),
                                'height': int(y2 - y1)
                            },
                            'confidence': round(confidence, 3),
                            'yolo_class': class_name,
                            'yolo_class_id': class_id
                        }
                        
                        # Add room context if possible
                        room_id = self._find_containing_room(obj['bbox'], rooms)
                        if room_id:
                            obj['room_id'] = room_id
                        
                        objects.append(obj)
            
            # Apply additional filtering based on floor plan context
            objects = self._filter_floor_plan_objects(objects, rooms)
            
            # Limit number of objects
            max_objects = self.model_config.get('max_objects', 50)
            objects = objects[:max_objects]
            
            self.logger.info(f"Detected {len(objects)} objects using YOLO")
            return objects
            
        except Exception as e:
            self.logger.error(f"Error in YOLO object detection: {e}")
            return []
    
    def create_visualization(self, image: Image.Image, objects: List[Dict[str, Any]], 
                            rooms: List[Dict[str, Any]], document_id: str, 
                            project_id: str, page_num: int) -> str:
        """
        Create visualization of detected objects
        
        Args:
            image: Original image
            objects: List of detected objects
            rooms: List of detected rooms for context
            document_id: Document ID
            project_id: Project ID
            page_num: Page number
            
        Returns:
            Path to visualization image in MinIO
        """
        # Create a copy for visualization
        viz_image = image.copy()
        draw = ImageDraw.Draw(viz_image, 'RGBA')
        
        # Draw rooms first (faded)
        for room in rooms:
            if len(room.get('polygon', [])) > 2:
                polygon_points = [(p[0], p[1]) for p in room['polygon']]
                draw.polygon(polygon_points, fill=(200, 200, 200, 30))
        
        # Color map for object types
        color_map = {
            'door': (255, 0, 0, 255),      # Red
            'window': (0, 0, 255, 255),    # Blue
            'fixture': (0, 255, 0, 255)    # Green
        }
        
        # Draw each object
        for obj in objects:
            color = color_map.get(obj['type'], (128, 128, 128, 255))
            bbox = obj['bbox']
            
            # Draw bounding box
            draw.rectangle(
                [(bbox['x'], bbox['y']), 
                 (bbox['x'] + bbox['width'], bbox['y'] + bbox['height'])],
                outline=color,
                width=2
            )
            
            # Add label
            label = f"{obj.get('subtype', obj['type'])} ({obj['confidence']:.2f})"
            draw.text(
                (bbox['x'] + 2, bbox['y'] - 12),
                label,
                fill=color
            )
        
        # Convert to bytes
        img_buffer = io.BytesIO()
        viz_image.save(img_buffer, format='PNG')
        img_data = img_buffer.getvalue()
        
        # Upload to MinIO
        object_name = f"{project_id}/{document_id}/object_detection_page_{page_num:03d}.png"
        
        self.upload_file(
            bucket='object-detections',
            object_name=object_name,
            data=img_data,
            content_type='image/png',
            metadata={
                'document_id': document_id,
                'project_id': project_id,
                'page_number': str(page_num),
                'object_count': str(len(objects))
            }
        )
        
        return object_name
    
    def _map_yolo_class(self, yolo_class_name: str) -> Tuple[str, str]:
        """
        Map YOLO class names to our object taxonomy
        
        Args:
            yolo_class_name: Class name from YOLO model
            
        Returns:
            Tuple of (object_type, object_subtype)
        """
        # Mapping from YOLO classes to our object types
        class_mapping = {
            # Standard COCO classes that might appear in floor plans
            'door': ('door', 'standard'),
            'window': ('window', 'standard'),
            'toilet': ('fixture', 'toilet'),
            'sink': ('fixture', 'sink'),
            'bathtub': ('fixture', 'bathtub'),
            'refrigerator': ('fixture', 'refrigerator'),
            'oven': ('fixture', 'stove'),
            'microwave': ('fixture', 'microwave'),
            'dishwasher': ('fixture', 'dishwasher'),
            'chair': ('furniture', 'chair'),
            'couch': ('furniture', 'couch'),
            'bed': ('furniture', 'bed'),
            'dining table': ('furniture', 'table'),
            'tv': ('fixture', 'television'),
            'laptop': ('fixture', 'electronics'),
            'cell phone': ('fixture', 'electronics'),
            'book': ('fixture', 'storage'),
            'clock': ('fixture', 'clock'),
            'scissors': ('fixture', 'tool'),
            'teddy bear': ('fixture', 'decoration'),
            'hair drier': ('fixture', 'appliance'),
            'toothbrush': ('fixture', 'bathroom'),
        }
        
        # Default mapping for unknown classes
        default_type = 'fixture'
        default_subtype = 'unknown'
        
        return class_mapping.get(yolo_class_name.lower(), (default_type, default_subtype))
    
    def _find_containing_room(self, bbox: Dict[str, int], rooms: List[Dict[str, Any]]) -> Optional[str]:
        """
        Find which room contains the given bounding box
        
        Args:
            bbox: Bounding box with x, y, width, height
            rooms: List of detected rooms
            
        Returns:
            Room ID if found, None otherwise
        """
        obj_center_x = bbox['x'] + bbox['width'] // 2
        obj_center_y = bbox['y'] + bbox['height'] // 2
        
        for room in rooms:
            room_bbox = room.get('bbox', {})
            if not room_bbox:
                continue
                
            # Check if object center is within room bounds
            if (room_bbox['x'] <= obj_center_x <= room_bbox['x'] + room_bbox['width'] and
                room_bbox['y'] <= obj_center_y <= room_bbox['y'] + room_bbox['height']):
                return room['id']
        
        return None
    
    def _filter_floor_plan_objects(self, objects: List[Dict[str, Any]], 
                                   rooms: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Filter objects based on floor plan context and logic
        
        Args:
            objects: List of detected objects
            rooms: List of detected rooms
            
        Returns:
            Filtered list of objects
        """
        filtered_objects = []
        
        for obj in objects:
            # Basic sanity checks
            bbox = obj['bbox']
            
            # Filter out very small objects (likely noise)
            if bbox['width'] < 10 or bbox['height'] < 10:
                continue
                
            # Filter out objects that are too large (likely misdetections)
            if bbox['width'] > 500 or bbox['height'] > 500:
                continue
            
            # Context-based filtering
            obj_type = obj['type']
            room_id = obj.get('room_id')
            
            # Find room type if we have room context
            room_type = None
            if room_id:
                for room in rooms:
                    if room['id'] == room_id:
                        room_type = room.get('type')
                        break
            
            # Apply room-specific logic
            if room_type == 'bathroom' and obj_type == 'fixture':
                # Bathroom fixtures are expected
                if obj['subtype'] in ['toilet', 'sink', 'bathtub', 'shower']:
                    filtered_objects.append(obj)
            elif room_type == 'kitchen' and obj_type == 'fixture':
                # Kitchen fixtures are expected
                if obj['subtype'] in ['refrigerator', 'stove', 'sink', 'microwave', 'dishwasher']:
                    filtered_objects.append(obj)
            elif obj_type in ['door', 'window']:
                # Doors and windows are expected anywhere
                filtered_objects.append(obj)
            elif obj_type == 'furniture':
                # Furniture is expected in living spaces
                filtered_objects.append(obj)
            else:
                # Keep other objects with high confidence
                if obj['confidence'] > 0.8:
                    filtered_objects.append(obj)
        
        # Sort by confidence (highest first)
        filtered_objects.sort(key=lambda x: x['confidence'], reverse=True)
        
        return filtered_objects


def main():
    """Main entry point for the object detector worker"""
    worker = ObjectDetectorWorker()
    try:
        worker.start()
    except KeyboardInterrupt:
        worker.logger.info("Received shutdown signal")
    finally:
        worker.stop()


if __name__ == '__main__':
    main()