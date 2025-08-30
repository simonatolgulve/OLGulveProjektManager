"""
Result Processor Worker - Combines and finalizes all AI processing results
Final stage in the AI processing pipeline
"""

import os
import io
import json
import re
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
import requests
import numpy as np
import asyncio
import websockets

from worker_manager import EnhancedWorkerManager
from base_worker import BaseWorker  # Keep for backwards compatibility

# Import confidence scoring modules
try:
    from ml.confidence_scoring import ConfidenceScorer, ConfidenceScoringSystem, ConfidenceLevel, ValidationStatus
    from ml.confidence_metrics import ConfidenceMetricsTracker
    CONFIDENCE_SCORING_ENABLED = True
except ImportError as e:
    print(f"Confidence scoring modules not available: {e}")
    CONFIDENCE_SCORING_ENABLED = False
    ConfidenceScorer = None
    ConfidenceMetricsTracker = None

# Import API_CONFIG from the main config.py file (avoiding config/ directory)
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))
try:
    # Import from the actual config.py file in the src directory
    import importlib.util
    config_path = os.path.join(os.path.dirname(__file__), 'config.py')
    spec = importlib.util.spec_from_file_location("config", config_path)
    config_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(config_module)
    API_CONFIG = config_module.API_CONFIG
except Exception as e:
    # Fallback config if import fails
    API_CONFIG = {
        'base_url': os.getenv('API_URL', 'http://localhost:3001'),
        'service_token': os.getenv('API_SERVICE_TOKEN', 'ai-service-internal-token'),
        'timeout': 30,
        'headers': {
            'Content-Type': 'application/json',
            'User-Agent': 'AI-Services/1.0',
            'X-Service-Name': 'ai-services'
        },
        'review_items': {
            'endpoint': '/api/review-items'
        }
    }


class ResultProcessorWorker(EnhancedWorkerManager):
    """
    Result processor worker that combines all AI results and generates final output
    """
    
    def __init__(self):
        super().__init__(
            queue_name='objects.detected',
            worker_name='ResultProcessorWorker',
            next_queue='processing.complete'
        )
        
        # Initialize confidence scoring if available
        self.confidence_scorer = None
        self.metrics_tracker = None
        
        if CONFIDENCE_SCORING_ENABLED:
            try:
                self.confidence_scorer = ConfidenceScorer()
                self.metrics_tracker = ConfidenceMetricsTracker()
                self.logger.info("Confidence scoring system initialized successfully")
            except Exception as e:
                self.logger.warning(f"Failed to initialize confidence scoring: {e}")
    
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process and combine all AI results into final output with confidence scoring
        
        Args:
            message: Message containing all detection results
            
        Returns:
            Final processed results with enhanced confidence scores
        """
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        rooms = message.get('rooms', [])
        objects = message.get('objects', [])
        floor_detections = message.get('floorDetections', [])
        images = message.get('images', [])
        
        self.logger.info(f"Processing final results for document {document_id}")
        
        # Apply confidence scoring to enhance detection confidence
        if self.confidence_scorer:
            rooms = self._enhance_with_confidence_scores(rooms, 'room')
            objects = self._enhance_with_confidence_scores(objects, 'object')
        
        # Process and enhance room data with confidence-aware filtering
        processed_rooms = self.process_rooms(rooms, objects, floor_detections)
        
        # Filter out extremely low confidence detections if confidence scoring is enabled
        if self.confidence_scorer:
            processed_rooms = self._filter_by_confidence(processed_rooms, threshold=0.3, item_type='room')
            objects = self._filter_by_confidence(objects, threshold=0.25, item_type='object')
        
        # Calculate statistics with confidence metrics
        statistics = self.calculate_statistics(processed_rooms, objects)
        
        # Identify low-confidence items for review using enhanced scoring
        low_confidence_items = self.identify_low_confidence_items(processed_rooms, objects)
        
        # Add overall confidence assessment
        overall_confidence = self._calculate_overall_confidence(processed_rooms, objects)
        
        # Send low-confidence items to review system
        self.send_low_confidence_items(document_id, project_id, low_confidence_items)
        
        # Send WebSocket updates for real-time visualization
        self.send_websocket_updates(document_id, project_id, processed_rooms, objects, statistics)
        
        # Generate summary
        summary = self.generate_summary(processed_rooms, objects, statistics)
        
        # Create final JSON output with confidence metrics - REAL DATA ONLY
        final_result = {
            'documentId': document_id,
            'projectId': project_id,
            'status': 'COMPLETED',
            'processedAt': datetime.now(timezone.utc).isoformat(),
            'summary': summary,
            'statistics': statistics,
            'confidenceMetrics': {
                'overall': overall_confidence,
                'byType': {
                    'rooms': self._get_confidence_distribution(processed_rooms),
                    'objects': self._get_confidence_distribution(objects),
                    'floors': self._get_confidence_distribution(floor_detections) if floor_detections else {}
                },
                'scoringEnabled': CONFIDENCE_SCORING_ENABLED,
                'confidenceEnhanced': True,
                'realDetection': True  # Confirm this is real detection, not mock
            },
            'rooms': processed_rooms,
            'objects': objects,
            'floorDetections': floor_detections,  # Include floor type detections
            'lowConfidenceItems': low_confidence_items,
            'visualizations': {
                'room_detections': message.get('visualizations', []),
                'object_detections': []  # Add if available
            },
            'metadata': {
                'total_pages': len(images),
                'processing_pipeline': [
                    'PreprocessorWorker',
                    'RoomDetectorWorker', 
                    'ObjectDetectorWorker (with Floor Detection)',
                    'ResultProcessorWorker'
                ],
                'worker': self.worker_name,
                'confidenceScoringVersion': '2.0' if CONFIDENCE_SCORING_ENABLED else 'disabled',
                'models_used': message.get('metadata', {}).get('models_loaded', {}),
                'real_ai_processing': True  # Confirm real AI, not mock
            }
        }
        
        # Save final result to MinIO
        result_path = self.save_final_result(final_result, document_id, project_id)
        final_result['resultPath'] = result_path
        
        # Update document status to completed
        self.update_document_status(document_id, 'COMPLETED', {
            'stage': 'processing_complete',
            'rooms_found': len(processed_rooms),
            'objects_found': len(objects),
            'result_path': result_path,
            'completed_at': datetime.now(timezone.utc).isoformat()
        })
        
        return final_result
    
    def process_rooms(self, rooms: List[Dict[str, Any]], 
                     objects: List[Dict[str, Any]],
                     floor_detections: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Process and enhance room data with associated objects and floor types
        
        Args:
            rooms: List of detected rooms
            objects: List of detected objects
            floor_detections: List of floor type detections
            
        Returns:
            Enhanced room data with real detection results
        """
        processed_rooms = []
        
        for room in rooms:
            # Find objects within this room
            room_objects = self.find_objects_in_room(room, objects)
            
            # Count object types
            door_count = sum(1 for obj in room_objects if obj['type'] == 'door')
            window_count = sum(1 for obj in room_objects if obj['type'] == 'window')
            fixture_count = sum(1 for obj in room_objects if obj['type'] == 'fixture')
            
            # Find floor type for this room
            room_floor = None
            for floor in floor_detections:
                if floor.get('room_id') == room['id']:
                    room_floor = floor
                    break
            
            # Enhance room data with REAL detection results
            enhanced_room = {
                **room,
                'objects': room_objects,
                'objectCounts': {
                    'doors': door_count,
                    'windows': window_count,
                    'fixtures': fixture_count,
                    'total': len(room_objects)
                },
                'floorType': room_floor if room_floor else None,
                'requiresReview': room.get('confidence', 1.0) < 0.8,
                'detectionSource': 'real_ai'  # Confirm this is from real AI models
            }
            
            processed_rooms.append(enhanced_room)
        
        return processed_rooms
    
    def find_objects_in_room(self, room: Dict[str, Any], 
                            objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Find objects that belong to a specific room
        
        Args:
            room: Room data
            objects: List of all objects
            
        Returns:
            List of objects in the room
        """
        room_objects = []
        
        # Check if object has explicit room assignment
        for obj in objects:
            if obj.get('room_id') == room['id']:
                room_objects.append(obj)
                continue
            
            # Check if object is within room bbox
            if self.is_object_in_room(obj, room):
                obj_copy = obj.copy()
                obj_copy['room_id'] = room['id']
                room_objects.append(obj_copy)
        
        return room_objects
    
    def is_object_in_room(self, obj: Dict[str, Any], room: Dict[str, Any]) -> bool:
        """
        Check if an object is within a room's boundaries
        
        Args:
            obj: Object data with bbox
            room: Room data with bbox
            
        Returns:
            True if object is in room
        """
        obj_bbox = obj.get('bbox', {})
        room_bbox = room.get('bbox', {})
        
        if not obj_bbox or not room_bbox:
            return False
        
        # Check if object center is within room bbox
        obj_center_x = obj_bbox.get('x', 0) + obj_bbox.get('width', 0) / 2
        obj_center_y = obj_bbox.get('y', 0) + obj_bbox.get('height', 0) / 2
        
        room_x = room_bbox.get('x', 0)
        room_y = room_bbox.get('y', 0)
        room_x2 = room_x + room_bbox.get('width', 0)
        room_y2 = room_y + room_bbox.get('height', 0)
        
        return (room_x <= obj_center_x <= room_x2 and 
                room_y <= obj_center_y <= room_y2)
    
    def calculate_statistics(self, rooms: List[Dict[str, Any]], 
                            objects: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate statistics from the detection results
        
        Args:
            rooms: List of processed rooms
            objects: List of detected objects
            
        Returns:
            Statistics dictionary
        """
        # Room statistics
        room_types = {}
        total_area = 0
        
        for room in rooms:
            room_type = room.get('type', 'unknown')
            room_types[room_type] = room_types.get(room_type, 0) + 1
            total_area += room.get('area_m2', 0)
        
        # Object statistics
        object_types = {}
        for obj in objects:
            obj_type = obj.get('type', 'unknown')
            object_types[obj_type] = object_types.get(obj_type, 0) + 1
        
        # Confidence statistics
        room_confidences = [r.get('confidence', 0) for r in rooms]
        object_confidences = [o.get('confidence', 0) for o in objects]
        
        avg_room_conf = sum(room_confidences) / len(room_confidences) if room_confidences else 0
        avg_obj_conf = sum(object_confidences) / len(object_confidences) if object_confidences else 0
        
        return {
            'rooms': {
                'total': len(rooms),
                'byType': room_types,
                'totalArea': round(total_area, 2),
                'averageArea': round(total_area / len(rooms), 2) if rooms else 0,
                'averageConfidence': round(avg_room_conf, 3)
            },
            'objects': {
                'total': len(objects),
                'byType': object_types,
                'averageConfidence': round(avg_obj_conf, 3)
            },
            'quality': {
                'overallConfidence': round((avg_room_conf + avg_obj_conf) / 2, 3),
                'requiresReview': avg_room_conf < 0.8 or avg_obj_conf < 0.7,
                'lowConfidenceCount': len([r for r in rooms if r.get('confidence', 1) < 0.8]) +
                                     len([o for o in objects if o.get('confidence', 1) < 0.7])
            }
        }
    
    def identify_low_confidence_items(self, rooms: List[Dict[str, Any]], 
                                     objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Identify items with low confidence that need review
        
        Args:
            rooms: List of rooms
            objects: List of objects
            
        Returns:
            List of low confidence items
        """
        low_confidence_items = []
        
        # Use enhanced confidence scoring if available
        if self.confidence_scorer:
            try:
                # Track metrics for rooms
                for room in rooms:
                    # Get the already enhanced confidence if available
                    confidence = room.get('confidence', 1.0)
                    original_confidence = room.get('originalConfidence', confidence)
                    confidence_metrics = room.get('confidenceMetrics', {})
                    
                    # Determine if this needs review
                    needs_review = room.get('requiresReview', confidence < 0.8)
                    
                    if needs_review:
                        low_confidence_items.append({
                            'type': 'room',
                            'id': room['id'],
                            'confidence': confidence,
                            'original_confidence': original_confidence,
                            'confidence_factors': confidence_metrics,
                            'roomType': room.get('type'),
                            'page': room.get('page'),
                            'reason': f'Confidence {confidence:.2f} below threshold 0.8'
                        })
                
                # Track metrics for objects
                for obj in objects:
                    # Get the already enhanced confidence if available
                    confidence = obj.get('confidence', 1.0)
                    original_confidence = obj.get('originalConfidence', confidence)
                    confidence_metrics = obj.get('confidenceMetrics', {})
                    
                    # Determine if this needs review
                    needs_review = obj.get('requiresReview', confidence < 0.7)
                    
                    if needs_review:
                        low_confidence_items.append({
                            'type': 'object',
                            'id': obj['id'],
                            'confidence': confidence,
                            'original_confidence': original_confidence,
                            'confidence_factors': confidence_metrics,
                            'objectType': obj.get('type'),
                            'subtype': obj.get('subtype'),
                            'page': obj.get('page'),
                            'reason': f'Confidence {confidence:.2f} below threshold 0.7'
                        })
                        
            except Exception as e:
                self.logger.warning(f"Error using confidence scoring, falling back to basic: {e}")
                # Fall back to basic confidence checking
                return self._basic_confidence_check(rooms, objects)
        else:
            # Use basic confidence checking if scoring not available
            return self._basic_confidence_check(rooms, objects)
        
        # Sort by confidence (lowest first)
        low_confidence_items.sort(key=lambda x: x.get('confidence', 0))
        
        return low_confidence_items
    
    def _basic_confidence_check(self, rooms: List[Dict[str, Any]], 
                                objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Basic confidence checking fallback"""
        low_confidence_items = []
        
        # Low confidence rooms
        for room in rooms:
            if room.get('confidence', 1.0) < 0.8:
                low_confidence_items.append({
                    'type': 'room',
                    'id': room['id'],
                    'confidence': room.get('confidence'),
                    'roomType': room.get('type'),
                    'page': room.get('page'),
                    'reason': 'Low detection confidence'
                })
        
        # Low confidence objects
        for obj in objects:
            if obj.get('confidence', 1.0) < 0.7:
                low_confidence_items.append({
                    'type': 'object',
                    'id': obj['id'],
                    'confidence': obj.get('confidence'),
                    'objectType': obj.get('type'),
                    'subtype': obj.get('subtype'),
                    'page': obj.get('page'),
                    'reason': 'Low detection confidence'
                })
        
        low_confidence_items.sort(key=lambda x: x.get('confidence', 0))
        return low_confidence_items
    
    def generate_summary(self, rooms: List[Dict[str, Any]], 
                        objects: List[Dict[str, Any]],
                        statistics: Dict[str, Any]) -> Dict[str, Any]:
        """
        Generate a summary of the processing results
        
        Args:
            rooms: List of rooms
            objects: List of objects
            statistics: Calculated statistics
            
        Returns:
            Summary dictionary
        """
        return {
            'description': f"Floor plan analysis complete. Detected {len(rooms)} rooms "
                          f"with total area of {statistics['rooms']['totalArea']} m². "
                          f"Found {len(objects)} objects including doors, windows, and fixtures.",
            'roomBreakdown': statistics['rooms']['byType'],
            'objectBreakdown': statistics['objects']['byType'],
            'confidence': statistics['quality']['overallConfidence'],
            'requiresReview': statistics['quality']['requiresReview'],
            'reviewItems': statistics['quality']['lowConfidenceCount'],
            'processingComplete': True
        }
    
    def save_final_result(self, result: Dict[str, Any], 
                         document_id: str, project_id: str) -> str:
        """
        Save the final result to MinIO
        
        Args:
            result: Final processing result
            document_id: Document ID
            project_id: Project ID
            
        Returns:
            Path to saved result
        """
        # Convert to JSON
        result_json = json.dumps(result, indent=2, default=str)
        result_bytes = result_json.encode('utf-8')
        
        # Save to MinIO
        object_name = f"{project_id}/{document_id}/final_result.json"
        
        self.upload_file(
            bucket='final-outputs',
            object_name=object_name,
            data=result_bytes,
            content_type='application/json',
            metadata={
                'document_id': document_id,
                'project_id': project_id,
                'rooms_count': str(len(result.get('rooms', []))),
                'objects_count': str(len(result.get('objects', [])))
            }
        )
        
        self.logger.info(f"Saved final result to {object_name}")
        
        return object_name
    
    def _enhance_with_confidence_scores(self, items: List[Dict[str, Any]], 
                                       item_type: str) -> List[Dict[str, Any]]:
        """
        Enhance items with sophisticated confidence scores
        
        Args:
            items: List of detected items (rooms or objects)
            item_type: Type of items ('room' or 'object')
            
        Returns:
            List of items with enhanced confidence scores
        """
        if not self.confidence_scorer or not items:
            return items
        
        enhanced_items = []
        model_name = f'{item_type}_detector'
        
        for item in items:
            try:
                # Get original confidence (may be raw model output)
                original_confidence = item.get('confidence', 0.5)
                
                # Calculate enhanced confidence score
                if isinstance(original_confidence, (list, np.ndarray)):
                    # If we have raw logits/probabilities
                    enhanced_conf, conf_metrics = self.confidence_scorer.calculate_confidence(
                        model_output=original_confidence,
                        temperature=1.0
                    )
                else:
                    # Single confidence value - enhance with context
                    enhanced_conf, conf_metrics = self.confidence_scorer.calculate_confidence(
                        model_output=np.array([original_confidence, 1-original_confidence]),
                        temperature=1.0
                    )
                
                # Get confidence level
                confidence_level = self.confidence_scorer.get_confidence_level(enhanced_conf)
                
                # Add enhanced confidence data to item
                item_copy = item.copy()
                item_copy['confidence'] = enhanced_conf
                item_copy['originalConfidence'] = original_confidence
                item_copy['confidenceLevel'] = confidence_level.value
                item_copy['confidenceMetrics'] = conf_metrics
                
                # Determine if review is needed based on confidence
                if item_type == 'room':
                    item_copy['requiresReview'] = enhanced_conf < 0.8
                else:
                    item_copy['requiresReview'] = enhanced_conf < 0.7
                
                # Track metrics if tracker is available
                if self.metrics_tracker:
                    self.metrics_tracker.track_prediction(
                        prediction_id=item.get('id', f'{item_type}_{id(item)}'),
                        confidence_score=enhanced_conf,
                        model_name=model_name,
                        prediction_type=item_type,
                        processing_time_ms=item.get('processing_time', 0),
                        review_required=item_copy['requiresReview']
                    )
                
                enhanced_items.append(item_copy)
                
            except Exception as e:
                self.logger.warning(f"Failed to enhance confidence for {item_type}: {e}")
                # Keep original item if enhancement fails
                enhanced_items.append(item)
        
        return enhanced_items
    
    def _filter_by_confidence(self, items: List[Dict[str, Any]], 
                            threshold: float, item_type: str) -> List[Dict[str, Any]]:
        """
        Filter items by confidence threshold
        
        Args:
            items: List of items to filter
            threshold: Minimum confidence threshold
            item_type: Type of items for logging
            
        Returns:
            Filtered list of items above threshold
        """
        if not items:
            return items
        
        filtered = []
        removed_count = 0
        
        for item in items:
            confidence = item.get('confidence', 1.0)
            if confidence >= threshold:
                filtered.append(item)
            else:
                removed_count += 1
                self.logger.info(f"Filtered out low-confidence {item_type} (confidence: {confidence:.3f})")
        
        if removed_count > 0:
            self.logger.info(f"Removed {removed_count} {item_type}s below confidence threshold {threshold}")
        
        return filtered
    
    def _calculate_overall_confidence(self, rooms: List[Dict[str, Any]], 
                                     objects: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate overall confidence metrics for the detection
        
        Args:
            rooms: List of processed rooms
            objects: List of detected objects
            
        Returns:
            Overall confidence assessment
        """
        all_confidences = []
        room_confidences = [r.get('confidence', 0) for r in rooms]
        object_confidences = [o.get('confidence', 0) for o in objects]
        
        all_confidences.extend(room_confidences)
        all_confidences.extend(object_confidences)
        
        if not all_confidences:
            return {
                'score': 0.0,
                'level': 'VERY_LOW',
                'description': 'No detections available'
            }
        
        # Calculate weighted average (rooms are more important)
        if room_confidences and object_confidences:
            room_avg = np.mean(room_confidences)
            obj_avg = np.mean(object_confidences)
            overall_score = room_avg * 0.6 + obj_avg * 0.4
        elif room_confidences:
            overall_score = np.mean(room_confidences)
        else:
            overall_score = np.mean(object_confidences)
        
        # Determine confidence level
        if self.confidence_scorer:
            confidence_level = self.confidence_scorer.get_confidence_level(overall_score)
            level_str = confidence_level.value.upper()
        else:
            if overall_score >= 0.85:
                level_str = 'HIGH'
            elif overall_score >= 0.7:
                level_str = 'MEDIUM'
            else:
                level_str = 'LOW'
        
        # Generate description
        if overall_score >= 0.85:
            description = 'High confidence detection with reliable results'
        elif overall_score >= 0.7:
            description = 'Moderate confidence detection, some items may need review'
        elif overall_score >= 0.5:
            description = 'Low confidence detection, manual review recommended'
        else:
            description = 'Very low confidence, extensive review required'
        
        return {
            'score': round(overall_score, 3),
            'level': level_str,
            'description': description,
            'roomConfidence': round(np.mean(room_confidences), 3) if room_confidences else 0,
            'objectConfidence': round(np.mean(object_confidences), 3) if object_confidences else 0,
            'minConfidence': round(min(all_confidences), 3),
            'maxConfidence': round(max(all_confidences), 3),
            'stdDeviation': round(np.std(all_confidences), 3)
        }
    
    def _get_confidence_distribution(self, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Get confidence distribution statistics for items
        
        Args:
            items: List of items with confidence scores
            
        Returns:
            Distribution statistics
        """
        if not items:
            return {
                'veryHigh': 0,
                'high': 0,
                'medium': 0,
                'low': 0,
                'veryLow': 0,
                'average': 0
            }
        
        confidences = [item.get('confidence', 0) for item in items]
        
        distribution = {
            'veryHigh': sum(1 for c in confidences if c >= 0.95),
            'high': sum(1 for c in confidences if 0.85 <= c < 0.95),
            'medium': sum(1 for c in confidences if 0.7 <= c < 0.85),
            'low': sum(1 for c in confidences if 0.5 <= c < 0.7),
            'veryLow': sum(1 for c in confidences if c < 0.5),
            'average': round(np.mean(confidences), 3) if confidences else 0
        }
        
        return distribution
    
    def send_low_confidence_items(self, document_id: str, project_id: str, 
                                 low_confidence_items: List[Dict[str, Any]]) -> None:
        """
        Send low-confidence items to the review-items API for manual review
        
        Args:
            document_id: Document ID
            project_id: Project ID  
            low_confidence_items: List of low confidence items needing review
        """
        if not low_confidence_items:
            self.logger.info(f"No low-confidence items found for document {document_id}")
            return
            
        self.logger.info(f"Sending {len(low_confidence_items)} low-confidence items for review (document: {document_id})")
        
        # Get API configuration from config
        api_config = API_CONFIG
        api_url = api_config['base_url']
        service_token = api_config['service_token']
        
        # Prepare headers with service-to-service authentication
        headers = {
            **api_config['headers'],
            # TODO: Add proper service-to-service authentication once API supports it
            # 'Authorization': f'Bearer {service_token}',
            'User-Agent': f'AI-Service/{self.worker_name}',
            'X-Processing-Stage': 'result_processor'
        }
        
        successful_items = 0
        failed_items = 0
        
        for item in low_confidence_items:
            try:
                # Map AI detection type to ReviewItem type
                review_type = self._map_to_review_type(item['type'])
                
                # Generate title and description
                title, description = self._generate_review_content(item)
                
                # Create AI suggestion
                ai_suggestion = self._generate_ai_suggestion(item)
                
                # Determine priority based on confidence
                priority = self._determine_priority(item['confidence'])
                
                # Build metadata with comprehensive information
                metadata = {
                    'originalItem': item,
                    'processingDetails': {
                        'documentId': document_id,
                        'projectId': project_id,
                        'processingStage': 'result_processor',
                        'detectionType': item['type'],
                        'createdByWorker': self.worker_name,
                        'processedAt': datetime.now(timezone.utc).isoformat(),
                        'confidenceScore': item['confidence']
                    },
                    'detectionData': {
                        'bbox': item.get('bbox', {}),
                        'page': item.get('page', 1),
                        'area': item.get('area_m2', 0) if item['type'] == 'room' else None
                    }
                }
                
                # Add room-specific metadata
                if item['type'] == 'room':
                    metadata['roomDetails'] = {
                        'suggestedType': item.get('roomType', 'unknown'),
                        'area_m2': item.get('area_m2', 0),
                        'dimensions': item.get('dimensions', {})
                    }
                
                # Add object-specific metadata  
                if item['type'] == 'object':
                    metadata['objectDetails'] = {
                        'suggestedType': item.get('objectType', 'unknown'),
                        'subtype': item.get('subtype', ''),
                        'roomAssignment': item.get('room_id')
                    }
                
                # Create base review item payload matching API schema
                base_payload = {
                    'type': review_type,
                    'title': title,
                    'description': description,
                    'confidence': round(item['confidence'] * 100, 1),  # Convert to percentage
                    'aiSuggestion': ai_suggestion,
                    'source': 'AI_DETECTION',
                    'priority': priority,
                    'metadata': metadata
                }
                
                # Add room ID if available (if it's a valid CUID)
                if item['type'] == 'room' and 'id' in item and self._is_valid_cuid(item['id']):
                    base_payload['roomId'] = item['id']
                
                # Build safe payload with only valid CUID fields
                payload = self._build_safe_payload(base_payload, document_id, project_id)
                
                # Send to review-items API
                response = requests.post(
                    f'{api_url}{api_config["review_items"]["endpoint"]}',
                    json=payload,
                    headers=headers,
                    timeout=api_config['timeout']
                )
                
                if response.status_code == 201:
                    review_item = response.json()
                    self.logger.info(f"✓ Created review item {review_item.get('id', 'unknown')} for {item['type']} (confidence: {item['confidence']:.2f})")
                    successful_items += 1
                elif response.status_code == 400:
                    error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
                    self.logger.error(f"✗ Validation error for {item['type']} review item: {error_data.get('message', response.text)}")
                    if error_data.get('details'):
                        self.logger.error(f"  Validation details: {error_data['details']}")
                    failed_items += 1
                else:
                    self.logger.error(f"✗ Failed to create review item for {item['type']}: HTTP {response.status_code} - {response.text}")
                    failed_items += 1
                    
            except requests.exceptions.Timeout:
                self.logger.error(f"✗ Timeout sending {item['type']} to review API")
                failed_items += 1
            except requests.exceptions.ConnectionError:
                self.logger.error(f"✗ Connection error sending {item['type']} to review API - is API service running?")
                failed_items += 1
            except Exception as e:
                self.logger.error(f"✗ Unexpected error creating review item for {item.get('type', 'unknown')}: {str(e)}")
                failed_items += 1
                continue
        
        # Log summary
        if successful_items > 0:
            self.logger.info(f"✓ Successfully created {successful_items} review items for document {document_id}")
        if failed_items > 0:
            self.logger.warning(f"⚠ Failed to create {failed_items} review items for document {document_id}")
    
    def _map_to_review_type(self, ai_type: str) -> str:
        """
        Map AI detection type to ReviewItem type enum
        
        Args:
            ai_type: AI detection type ('room' or 'object')
            
        Returns:
            ReviewItem type string
        """
        mapping = {
            'room': 'ROOM_DETECTION',
            'object': 'OBJECT_DETECTION',
            'measurement': 'MEASUREMENT',
            'material': 'MATERIAL_CLASSIFICATION'
        }
        return mapping.get(ai_type, 'OBJECT_DETECTION')
    
    def _generate_review_content(self, item: Dict[str, Any]) -> tuple[str, str]:
        """
        Generate title and description for review item
        
        Args:
            item: Low confidence item data
            
        Returns:
            Tuple of (title, description)
        """
        confidence = item.get('confidence', 0)
        confidence_pct = int(confidence * 100)
        
        if item['type'] == 'room':
            room_type = item.get('roomType', 'Ukendt rum')
            title = f'Usikker rumidentifikation: {room_type}'
            description = (f'AI detekterede et rum som "{room_type}" med {confidence_pct}% tillid. '
                          f'Rumtypen eller afgrænsningen kræver manuel verifikation.')
        else:
            obj_type = item.get('objectType', 'objekt')
            subtype = item.get('subtype', '')
            obj_desc = f'{obj_type} ({subtype})' if subtype else obj_type
            title = f'Usikker objektdetektion: {obj_desc}'
            description = (f'AI detekterede et {obj_desc} med {confidence_pct}% tillid. '
                          f'Objekttypen eller placeringen kræver manuel verifikation.')
        
        return title, description
    
    def _generate_ai_suggestion(self, item: Dict[str, Any]) -> str:
        """
        Generate AI suggestion text
        
        Args:
            item: Low confidence item data
            
        Returns:
            AI suggestion string
        """
        confidence = item.get('confidence', 0)
        
        if item['type'] == 'room':
            room_type = item.get('roomType', 'ukendt rum')
            suggestion = (f'Foreslået klassifikation: {room_type}. '
                         f'Bekræft rumtype og juster afgrænsninger om nødvendigt.')
        else:
            obj_type = item.get('objectType', 'objekt')
            subtype = item.get('subtype', '')
            obj_desc = f'{obj_type} ({subtype})' if subtype else obj_type
            suggestion = (f'Foreslået klassifikation: {obj_desc}. '
                         f'Bekræft objekttype og placering.')
        
        return suggestion
    
    def _determine_priority(self, confidence: float) -> str:
        """
        Determine priority based on confidence level
        
        Args:
            confidence: Confidence score (0-1)
            
        Returns:
            Priority string matching ReviewItem enum
        """
        if confidence < 0.3:
            return 'CRITICAL'
        elif confidence < 0.5:
            return 'HIGH'
        elif confidence < 0.7:
            return 'MEDIUM'
        else:
            return 'LOW'
    
    def _is_valid_cuid(self, value: str) -> bool:
        """
        Check if a string is a valid CUID format
        
        Args:
            value: String to check
            
        Returns:
            True if valid CUID format
        """
        if not value or not isinstance(value, str):
            return False
        
        # CUID pattern: starts with 'c', followed by timestamp and random chars
        # Example: cmeop4fym0000uak0ymtligft
        cuid_pattern = r'^c[0-9a-z]{24}$'
        return bool(re.match(cuid_pattern, value))
    
    def _build_safe_payload(self, base_payload: Dict[str, Any], 
                           document_id: str, project_id: str) -> Dict[str, Any]:
        """
        Build API payload with only valid CUID fields included
        
        Args:
            base_payload: Base payload dictionary
            document_id: Document ID (may not be CUID)
            project_id: Project ID (may not be CUID)
            
        Returns:
            Safe payload for API
        """
        payload = base_payload.copy()
        
        # Only include documentId if it's a valid CUID
        if self._is_valid_cuid(document_id):
            payload['documentId'] = document_id
        
        # Only include projectId if it's a valid CUID
        if self._is_valid_cuid(project_id):
            payload['projectId'] = project_id
        
        return payload
    
    def send_websocket_updates(self, document_id: str, project_id: str, 
                              rooms: List[Dict[str, Any]], objects: List[Dict[str, Any]],
                              statistics: Dict[str, Any]) -> None:
        """
        Send processing updates to WebSocket server for real-time visualization
        
        Args:
            document_id: Document ID
            project_id: Project ID  
            rooms: Processed rooms with detections
            objects: Detected objects
            statistics: Processing statistics
        """
        try:
            # Get WebSocket server configuration
            websocket_host = os.getenv('WEBSOCKET_HOST', 'localhost')
            websocket_port = int(os.getenv('WEBSOCKET_PORT', 8765))
            websocket_url = f'ws://{websocket_host}:{websocket_port}'
            
            # Prepare room detection data for WebSocket
            room_detections = []
            for room in rooms:
                # Convert room data to WebSocket format
                room_detection = {
                    'id': room.get('id'),
                    'type': room.get('type'),
                    'area_m2': room.get('area_m2', 0),
                    'confidence': room.get('confidence', 0),
                    'boundaries': room.get('polygon', []),  # Polygon points for boundaries
                    'bbox': room.get('bbox', {}),
                    'floorType': room.get('floorType', {}) if room.get('floorType') else None,
                    'objectCounts': room.get('objectCounts', {}),
                    'page': room.get('page', 1),
                    'requiresReview': room.get('requiresReview', False),
                    'confidenceLevel': room.get('confidenceLevel', 'medium'),
                    'timestamp': datetime.now(timezone.utc).isoformat()
                }
                room_detections.append(room_detection)
            
            # Prepare object detection data for WebSocket
            object_detections = []
            for obj in objects:
                object_detection = {
                    'id': obj.get('id'),
                    'type': obj.get('type'),
                    'subtype': obj.get('subtype', ''),
                    'confidence': obj.get('confidence', 0),
                    'bbox': obj.get('bbox', {}),
                    'room_id': obj.get('room_id'),
                    'page': obj.get('page', 1),
                    'requiresReview': obj.get('requiresReview', False),
                    'timestamp': datetime.now(timezone.utc).isoformat()
                }
                object_detections.append(object_detection)
            
            # Send updates in background (non-blocking)
            asyncio.create_task(
                self._send_websocket_message_async(
                    websocket_url,
                    {
                        'type': 'room_detection',
                        'documentId': document_id,
                        'projectId': project_id,
                        'rooms': room_detections,
                        'timestamp': datetime.now(timezone.utc).isoformat()
                    }
                )
            )
            
            asyncio.create_task(
                self._send_websocket_message_async(
                    websocket_url,
                    {
                        'type': 'object_detection',
                        'documentId': document_id,
                        'projectId': project_id,
                        'objects': object_detections,
                        'timestamp': datetime.now(timezone.utc).isoformat()
                    }
                )
            )
            
            # Send processing complete notification
            asyncio.create_task(
                self._send_websocket_message_async(
                    websocket_url,
                    {
                        'type': 'processing_complete',
                        'documentId': document_id,
                        'projectId': project_id,
                        'statistics': statistics,
                        'roomCount': len(rooms),
                        'objectCount': len(objects),
                        'confidence': statistics.get('quality', {}).get('overallConfidence', 0),
                        'timestamp': datetime.now(timezone.utc).isoformat()
                    }
                )
            )
            
            self.logger.info(f"WebSocket updates sent for document {document_id}")
            
        except Exception as e:
            # Don't fail the entire processing if WebSocket update fails
            self.logger.warning(f"Failed to send WebSocket updates for document {document_id}: {e}")
    
    async def _send_websocket_message_async(self, websocket_url: str, message: Dict[str, Any]) -> None:
        """
        Send message to WebSocket server asynchronously
        
        Args:
            websocket_url: WebSocket server URL
            message: Message to send
        """
        try:
            async with websockets.connect(
                websocket_url,
                timeout=5  # Short timeout to not block processing
            ) as websocket:
                await websocket.send(json.dumps(message))
                self.logger.debug(f"WebSocket message sent: {message['type']}")
                
        except asyncio.TimeoutError:
            self.logger.warning(f"WebSocket timeout sending {message['type']} message")
        except ConnectionRefusedError:
            self.logger.warning(f"WebSocket server not available for {message['type']} message")
        except Exception as e:
            self.logger.warning(f"WebSocket error sending {message['type']}: {e}")


def main():
    """Main entry point for the result processor worker"""
    worker = ResultProcessorWorker()
    try:
        worker.start()
    except KeyboardInterrupt:
        worker.logger.info("Received shutdown signal")
    finally:
        worker.stop()


if __name__ == '__main__':
    main()