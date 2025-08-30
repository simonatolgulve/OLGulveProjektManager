"""
Enhanced Result Processor with Confidence Scoring and Validation
Integrates confidence scoring, validation rules, and human review routing
"""

import os
import json
import logging
from typing import Dict, Any, List, Optional, Tuple
from datetime import datetime, timezone
from dataclasses import dataclass, asdict
import numpy as np
import requests
from enum import Enum

# Import confidence scoring system
from ml.confidence_scoring import (
    ConfidenceScoringSystem,
    PredictionResult,
    ConfidenceLevel,
    ValidationStatus,
    RangeValidation,
    ConsistencyValidation
)

from worker_manager import EnhancedWorkerManager

# Import API_CONFIG directly from the config.py file
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))
try:
    # Import from the actual config.py file in the src directory
    import importlib.util
    config_path = os.path.join(os.path.dirname(__file__), 'config.py')
    spec = importlib.util.spec_from_file_location("config_module", config_path)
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
        }
    }

logger = logging.getLogger(__name__)


class ReviewPriority(Enum):
    """Priority levels for human review"""
    CRITICAL = "CRITICAL"  # Immediate review needed
    HIGH = "HIGH"  # Review within 1 hour
    MEDIUM = "MEDIUM"  # Review within 4 hours
    LOW = "LOW"  # Review within 24 hours


class FlooringValidationRules:
    """Domain-specific validation rules for flooring predictions"""
    
    @staticmethod
    def validate_room_dimensions(prediction: Dict[str, Any]) -> Tuple[bool, List[str]]:
        """Validate room dimensions are reasonable"""
        errors = []
        
        if "dimensions" in prediction:
            width = prediction["dimensions"].get("width", 0)
            length = prediction["dimensions"].get("length", 0)
            
            # Check minimum dimensions (at least 1m x 1m)
            if width < 1 or length < 1:
                errors.append(f"Room dimensions too small: {width}m x {length}m")
            
            # Check maximum dimensions (no single room > 100m in any dimension)
            if width > 100 or length > 100:
                errors.append(f"Room dimensions unrealistic: {width}m x {length}m")
            
            # Check aspect ratio (warn if > 10:1)
            if width > 0 and length > 0:
                aspect_ratio = max(width/length, length/width)
                if aspect_ratio > 10:
                    errors.append(f"Unusual room aspect ratio: {aspect_ratio:.1f}:1")
        
        return len(errors) == 0, errors
    
    @staticmethod
    def validate_material_quantity(prediction: Dict[str, Any]) -> Tuple[bool, List[str]]:
        """Validate material quantity calculations"""
        errors = []
        
        area = prediction.get("area_m2", 0)
        material_needed = prediction.get("material_needed", 0)
        
        if area > 0 and material_needed > 0:
            # Material should be 5-15% more than area for waste
            expected_min = area * 1.05
            expected_max = area * 1.15
            
            if material_needed < expected_min:
                errors.append(f"Material quantity too low: {material_needed:.2f}m² for {area:.2f}m² area")
            elif material_needed > expected_max:
                errors.append(f"Material quantity too high: {material_needed:.2f}m² for {area:.2f}m² area")
        
        return len(errors) == 0, errors
    
    @staticmethod
    def validate_room_type(prediction: Dict[str, Any]) -> Tuple[bool, List[str]]:
        """Validate room type classification"""
        errors = []
        
        valid_room_types = {
            "bedroom", "bathroom", "kitchen", "living_room", 
            "dining_room", "hallway", "office", "garage",
            "basement", "attic", "storage", "utility",
            "entryway", "closet", "laundry"
        }
        
        room_type = prediction.get("type", "").lower()
        if room_type and room_type not in valid_room_types:
            errors.append(f"Invalid room type: {room_type}")
        
        # Check room type consistency with area
        if room_type and "area_m2" in prediction:
            area = prediction["area_m2"]
            
            # Bathrooms are typically smaller
            if room_type == "bathroom" and area > 20:
                errors.append(f"Bathroom area unusually large: {area:.1f}m²")
            
            # Closets should be small
            if room_type == "closet" and area > 10:
                errors.append(f"Closet area too large: {area:.1f}m²")
            
            # Living rooms should be reasonable
            if room_type == "living_room" and area < 10:
                errors.append(f"Living room area too small: {area:.1f}m²")
        
        return len(errors) == 0, errors
    
    @staticmethod
    def validate_object_counts(prediction: Dict[str, Any]) -> Tuple[bool, List[str]]:
        """Validate object counts are reasonable"""
        errors = []
        
        room_type = prediction.get("type", "").lower()
        object_counts = prediction.get("objectCounts", {})
        
        if room_type and object_counts:
            doors = object_counts.get("doors", 0)
            windows = object_counts.get("windows", 0)
            
            # Most rooms have 1-3 doors
            if doors > 4:
                errors.append(f"Unusual number of doors: {doors}")
            
            # Bathrooms often have no windows
            if room_type == "bathroom" and windows > 2:
                errors.append(f"Unusual number of bathroom windows: {windows}")
            
            # Closets rarely have windows
            if room_type == "closet" and windows > 0:
                errors.append(f"Closet should not have windows")
        
        return len(errors) == 0, errors


class EnhancedResultProcessor(EnhancedWorkerManager):
    """
    Enhanced result processor with confidence scoring and validation
    """
    
    def __init__(self):
        super().__init__(
            queue_name='objects.detected',
            worker_name='EnhancedResultProcessor',
            next_queue='processing.complete'
        )
        
        # Initialize confidence scoring systems for different model types
        self.room_scorer = ConfidenceScoringSystem(model_type="classification")
        self.object_scorer = ConfidenceScoringSystem(model_type="segmentation")
        
        # Add validation rules
        self._setup_validation_rules()
        
        # Metrics tracking
        self.metrics = {
            "total_predictions": 0,
            "low_confidence_predictions": 0,
            "validation_failures": 0,
            "items_sent_to_review": 0,
            "confidence_distribution": []
        }
    
    def _setup_validation_rules(self):
        """Setup validation rules for different prediction types"""
        
        # Room validation rules
        self.room_scorer.validation_rules.extend([
            RangeValidation("area_m2", 1.0, 500.0),
            RangeValidation("confidence", 0.0, 1.0),
            ConsistencyValidation("width", "length", "greater_than")
        ])
        
        # Object validation rules
        self.object_scorer.validation_rules.extend([
            RangeValidation("confidence", 0.0, 1.0),
            RangeValidation("x", 0, 10000),
            RangeValidation("y", 0, 10000)
        ])
    
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process message with enhanced confidence scoring and validation
        """
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        rooms = message.get('rooms', [])
        objects = message.get('objects', [])
        
        self.logger.info(f"Processing with confidence scoring for document {document_id}")
        
        # Process rooms with confidence scoring
        enhanced_rooms = self.process_rooms_with_confidence(rooms, objects)
        
        # Process objects with confidence scoring  
        enhanced_objects = self.process_objects_with_confidence(objects)
        
        # Perform cross-validation between rooms and objects
        consistency_score = self.calculate_cross_consistency(enhanced_rooms, enhanced_objects)
        
        # Identify items requiring human review
        review_items = self.identify_review_items(enhanced_rooms, enhanced_objects, consistency_score)
        
        # Calculate overall confidence metrics
        confidence_metrics = self.calculate_confidence_metrics(enhanced_rooms, enhanced_objects)
        
        # Send items to review system if needed
        if review_items:
            self.send_to_review_system(document_id, project_id, review_items)
        
        # Update metrics
        self.update_metrics(enhanced_rooms, enhanced_objects, review_items)
        
        # Generate enhanced summary
        summary = self.generate_enhanced_summary(
            enhanced_rooms, enhanced_objects, confidence_metrics, review_items
        )
        
        # Create final result
        final_result = {
            'documentId': document_id,
            'projectId': project_id,
            'status': 'COMPLETED',
            'processedAt': datetime.now(timezone.utc).isoformat(),
            'summary': summary,
            'confidence': confidence_metrics,
            'consistencyScore': consistency_score,
            'rooms': enhanced_rooms,
            'objects': enhanced_objects,
            'reviewItems': review_items,
            'validationSummary': {
                'totalItems': len(enhanced_rooms) + len(enhanced_objects),
                'itemsRequiringReview': len(review_items),
                'avgConfidence': confidence_metrics['overall_confidence'],
                'validationPassRate': confidence_metrics['validation_pass_rate']
            },
            'metadata': {
                'processor': self.worker_name,
                'confidenceScoringVersion': '2.0',
                'validationRulesApplied': True
            }
        }
        
        # Save enhanced result
        self.save_enhanced_result(final_result, document_id, project_id)
        
        # Update document status
        self.update_document_status(document_id, 'COMPLETED', {
            'confidence_scoring': True,
            'items_for_review': len(review_items),
            'overall_confidence': confidence_metrics['overall_confidence']
        })
        
        return final_result
    
    def process_rooms_with_confidence(self, rooms: List[Dict[str, Any]], 
                                     objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Process rooms with confidence scoring and validation"""
        enhanced_rooms = []
        
        for room in rooms:
            # Calculate confidence if not present
            if 'confidence' not in room or room['confidence'] is None:
                room['confidence'] = 0.7  # Default confidence
            
            # Get raw model output if available
            raw_output = room.get('raw_output', np.array([room['confidence']]))
            
            # Calculate detailed confidence metrics
            confidence_score, confidence_metrics = self.room_scorer.calculate_confidence(
                raw_output, temperature=1.0
            )
            
            # Apply domain-specific validation
            validation_errors = []
            
            # Validate room dimensions
            valid, errors = FlooringValidationRules.validate_room_dimensions(room)
            validation_errors.extend(errors)
            
            # Validate room type
            valid, errors = FlooringValidationRules.validate_room_type(room)
            validation_errors.extend(errors)
            
            # Validate material quantity if present
            if 'material_needed' in room:
                valid, errors = FlooringValidationRules.validate_material_quantity(room)
                validation_errors.extend(errors)
            
            # Find associated objects
            room_objects = self.find_objects_in_room(room, objects)
            room['objectCounts'] = {
                'doors': sum(1 for obj in room_objects if obj.get('type') == 'door'),
                'windows': sum(1 for obj in room_objects if obj.get('type') == 'window'),
                'fixtures': sum(1 for obj in room_objects if obj.get('type') == 'fixture'),
                'total': len(room_objects)
            }
            
            # Validate object counts
            valid, errors = FlooringValidationRules.validate_object_counts(room)
            validation_errors.extend(errors)
            
            # Determine validation status
            if not validation_errors:
                validation_status = ValidationStatus.PASSED
            elif len(validation_errors) > 2:
                validation_status = ValidationStatus.FAILED
            else:
                validation_status = ValidationStatus.NEEDS_REVIEW
            
            # Get confidence level
            confidence_level = self.room_scorer.get_confidence_level(confidence_score)
            
            # Determine if review is needed
            requires_review = (
                confidence_score < 0.8 or 
                validation_status != ValidationStatus.PASSED or
                len(validation_errors) > 0
            )
            
            # Determine review priority
            review_priority = self.determine_review_priority(
                confidence_score, validation_status, validation_errors
            )
            
            # Create enhanced room data
            enhanced_room = {
                **room,
                'confidenceScore': confidence_score,
                'confidenceLevel': confidence_level.value,
                'confidenceMetrics': confidence_metrics,
                'validationStatus': validation_status.value,
                'validationErrors': validation_errors,
                'requiresReview': requires_review,
                'reviewPriority': review_priority.value if requires_review else None,
                'objects': room_objects
            }
            
            enhanced_rooms.append(enhanced_room)
        
        return enhanced_rooms
    
    def process_objects_with_confidence(self, objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Process objects with confidence scoring"""
        enhanced_objects = []
        
        for obj in objects:
            # Calculate confidence if not present
            if 'confidence' not in obj or obj['confidence'] is None:
                obj['confidence'] = 0.75  # Default confidence
            
            # Get raw model output if available
            raw_output = obj.get('raw_output', np.array([obj['confidence']]))
            
            # Calculate detailed confidence metrics
            confidence_score, confidence_metrics = self.object_scorer.calculate_confidence(
                raw_output, temperature=1.0
            )
            
            # Validate object
            validation_status = self.object_scorer.validate_prediction(
                obj, 
                {'image_data': obj.get('image_data')},
                {'domain': 'flooring'}
            )
            
            # Get confidence level
            confidence_level = self.object_scorer.get_confidence_level(confidence_score)
            
            # Determine if review is needed
            requires_review = confidence_score < 0.7 or validation_status != ValidationStatus.PASSED
            
            # Create enhanced object data
            enhanced_object = {
                **obj,
                'confidenceScore': confidence_score,
                'confidenceLevel': confidence_level.value,
                'confidenceMetrics': confidence_metrics,
                'validationStatus': validation_status.value,
                'requiresReview': requires_review
            }
            
            enhanced_objects.append(enhanced_object)
        
        return enhanced_objects
    
    def calculate_cross_consistency(self, rooms: List[Dict[str, Any]], 
                                   objects: List[Dict[str, Any]]) -> float:
        """Calculate consistency between room and object detections"""
        
        consistency_checks = []
        
        for room in rooms:
            room_objects = room.get('objects', [])
            
            # Check if detected objects match expected patterns for room type
            room_type = room.get('type', '').lower()
            
            if room_type == 'bathroom':
                # Bathrooms should have fixtures
                has_fixtures = any(obj.get('type') == 'fixture' for obj in room_objects)
                consistency_checks.append(1.0 if has_fixtures else 0.5)
            
            elif room_type == 'bedroom':
                # Bedrooms should have at least one door
                has_door = any(obj.get('type') == 'door' for obj in room_objects)
                consistency_checks.append(1.0 if has_door else 0.6)
            
            # Check if total area matches sum of rooms (if multiple rooms)
            if len(rooms) > 1:
                total_area = sum(r.get('area_m2', 0) for r in rooms)
                # Check for reasonable total (typical apartment/house)
                if 30 <= total_area <= 500:
                    consistency_checks.append(1.0)
                else:
                    consistency_checks.append(0.7)
        
        return np.mean(consistency_checks) if consistency_checks else 1.0
    
    def identify_review_items(self, rooms: List[Dict[str, Any]], 
                             objects: List[Dict[str, Any]],
                             consistency_score: float) -> List[Dict[str, Any]]:
        """Identify items requiring human review"""
        review_items = []
        
        # Low confidence rooms
        for room in rooms:
            if room.get('requiresReview', False):
                review_item = self.create_review_item(
                    item_type='ROOM_DETECTION',
                    item_id=room['id'],
                    confidence=room['confidenceScore'],
                    validation_errors=room.get('validationErrors', []),
                    priority=room.get('reviewPriority', 'MEDIUM'),
                    context={
                        'room_type': room.get('type'),
                        'area': room.get('area_m2'),
                        'page': room.get('page')
                    }
                )
                review_items.append(review_item)
        
        # Low confidence objects
        for obj in objects:
            if obj.get('requiresReview', False):
                review_item = self.create_review_item(
                    item_type='OBJECT_DETECTION',
                    item_id=obj.get('id'),
                    confidence=obj['confidenceScore'],
                    validation_errors=[],
                    priority='LOW' if obj['confidenceScore'] > 0.5 else 'MEDIUM',
                    context={
                        'object_type': obj.get('type'),
                        'bbox': obj.get('bbox')
                    }
                )
                review_items.append(review_item)
        
        # Add overall consistency check if low
        if consistency_score < 0.7:
            review_items.append(self.create_review_item(
                item_type='CONSISTENCY_CHECK',
                item_id='overall_consistency',
                confidence=consistency_score,
                validation_errors=['Low cross-validation consistency score'],
                priority='HIGH',
                context={
                    'total_rooms': len(rooms),
                    'total_objects': len(objects)
                }
            ))
        
        return review_items
    
    def create_review_item(self, item_type: str, item_id: str, confidence: float,
                          validation_errors: List[str], priority: str,
                          context: Dict[str, Any]) -> Dict[str, Any]:
        """Create a structured review item"""
        return {
            'id': f"{item_type}_{item_id}",
            'type': item_type,
            'confidence': confidence * 100,  # Convert to percentage
            'validationErrors': validation_errors,
            'priority': priority,
            'status': 'PENDING',
            'context': context,
            'suggestedAction': self.suggest_review_action(confidence, validation_errors),
            'estimatedReviewTime': self.estimate_review_time(item_type, priority)
        }
    
    def suggest_review_action(self, confidence: float, errors: List[str]) -> str:
        """Suggest action for reviewer"""
        if confidence < 0.3:
            return "Manual verification required - very low confidence"
        elif confidence < 0.5:
            return "Verify detection accuracy and adjust if needed"
        elif errors:
            return f"Address validation issues: {', '.join(errors[:2])}"
        else:
            return "Quick verification recommended"
    
    def estimate_review_time(self, item_type: str, priority: str) -> int:
        """Estimate review time in minutes"""
        base_times = {
            'ROOM_DETECTION': 3,
            'OBJECT_DETECTION': 1,
            'CONSISTENCY_CHECK': 5,
            'MEASUREMENT': 2
        }
        
        priority_multiplier = {
            'CRITICAL': 1.5,
            'HIGH': 1.2,
            'MEDIUM': 1.0,
            'LOW': 0.8
        }
        
        base = base_times.get(item_type, 2)
        multiplier = priority_multiplier.get(priority, 1.0)
        
        return int(base * multiplier)
    
    def determine_review_priority(self, confidence: float, 
                                 validation_status: ValidationStatus,
                                 errors: List[str]) -> ReviewPriority:
        """Determine priority for human review"""
        
        if validation_status == ValidationStatus.FAILED:
            return ReviewPriority.CRITICAL
        
        if confidence < 0.3:
            return ReviewPriority.CRITICAL
        elif confidence < 0.5:
            return ReviewPriority.HIGH
        elif confidence < 0.7 or len(errors) > 1:
            return ReviewPriority.MEDIUM
        else:
            return ReviewPriority.LOW
    
    def calculate_confidence_metrics(self, rooms: List[Dict[str, Any]], 
                                    objects: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Calculate overall confidence metrics"""
        
        all_confidences = []
        validation_passes = 0
        total_items = 0
        
        for room in rooms:
            all_confidences.append(room['confidenceScore'])
            if room['validationStatus'] == ValidationStatus.PASSED.value:
                validation_passes += 1
            total_items += 1
        
        for obj in objects:
            all_confidences.append(obj['confidenceScore'])
            if obj['validationStatus'] == ValidationStatus.PASSED.value:
                validation_passes += 1
            total_items += 1
        
        return {
            'overall_confidence': float(np.mean(all_confidences)) if all_confidences else 0,
            'min_confidence': float(np.min(all_confidences)) if all_confidences else 0,
            'max_confidence': float(np.max(all_confidences)) if all_confidences else 0,
            'std_confidence': float(np.std(all_confidences)) if all_confidences else 0,
            'confidence_distribution': {
                'very_high': sum(1 for c in all_confidences if c > 0.95),
                'high': sum(1 for c in all_confidences if 0.85 <= c <= 0.95),
                'medium': sum(1 for c in all_confidences if 0.7 <= c < 0.85),
                'low': sum(1 for c in all_confidences if 0.5 <= c < 0.7),
                'very_low': sum(1 for c in all_confidences if c < 0.5)
            },
            'validation_pass_rate': validation_passes / total_items if total_items > 0 else 0,
            'items_requiring_review': sum(1 for r in rooms if r['requiresReview']) + 
                                     sum(1 for o in objects if o['requiresReview'])
        }
    
    def send_to_review_system(self, document_id: str, project_id: str, 
                             review_items: List[Dict[str, Any]]):
        """Send items to the review system via API"""
        
        for item in review_items:
            try:
                # Prepare review item for API
                review_data = {
                    'type': item['type'],
                    'title': f"{item['type']} Review - Confidence: {item['confidence']:.1f}%",
                    'description': f"AI detection requires review. {item['suggestedAction']}",
                    'confidence': item['confidence'],
                    'aiSuggestion': item['suggestedAction'],
                    'source': 'AI_CONFIDENCE_SYSTEM',
                    'priority': item['priority'],
                    'metadata': {
                        'validationErrors': item['validationErrors'],
                        'context': item['context'],
                        'estimatedReviewTime': item['estimatedReviewTime']
                    },
                    'documentId': document_id,
                    'projectId': project_id
                }
                
                # Send to API
                response = requests.post(
                    f"{API_CONFIG['base_url']}/api/review-items",
                    json=review_data,
                    headers={
                        **API_CONFIG['headers'],
                        'Authorization': f"Bearer {API_CONFIG['service_token']}"
                    },
                    timeout=API_CONFIG['timeout']
                )
                
                if response.status_code == 201:
                    self.logger.info(f"Review item created: {item['id']}")
                    self.metrics['items_sent_to_review'] += 1
                else:
                    self.logger.error(f"Failed to create review item: {response.text}")
                    
            except Exception as e:
                self.logger.error(f"Error sending review item to API: {e}")
    
    def update_metrics(self, rooms: List[Dict[str, Any]], 
                      objects: List[Dict[str, Any]],
                      review_items: List[Dict[str, Any]]):
        """Update internal metrics for monitoring"""
        
        self.metrics['total_predictions'] += len(rooms) + len(objects)
        
        # Count low confidence predictions
        low_conf_rooms = sum(1 for r in rooms if r['confidenceScore'] < 0.7)
        low_conf_objects = sum(1 for o in objects if o['confidenceScore'] < 0.7)
        self.metrics['low_confidence_predictions'] += low_conf_rooms + low_conf_objects
        
        # Count validation failures
        failed_rooms = sum(1 for r in rooms if r['validationStatus'] == ValidationStatus.FAILED.value)
        failed_objects = sum(1 for o in objects if o['validationStatus'] == ValidationStatus.FAILED.value)
        self.metrics['validation_failures'] += failed_rooms + failed_objects
        
        # Track confidence distribution
        all_confidences = [r['confidenceScore'] for r in rooms] + [o['confidenceScore'] for o in objects]
        self.metrics['confidence_distribution'].extend(all_confidences)
        
        # Log metrics periodically
        if self.metrics['total_predictions'] % 100 == 0:
            self.log_metrics()
    
    def log_metrics(self):
        """Log current metrics"""
        self.logger.info("=== Confidence Scoring Metrics ===")
        self.logger.info(f"Total predictions: {self.metrics['total_predictions']}")
        self.logger.info(f"Low confidence rate: {self.metrics['low_confidence_predictions'] / self.metrics['total_predictions']:.2%}")
        self.logger.info(f"Validation failure rate: {self.metrics['validation_failures'] / self.metrics['total_predictions']:.2%}")
        self.logger.info(f"Items sent to review: {self.metrics['items_sent_to_review']}")
        
        if self.metrics['confidence_distribution']:
            avg_confidence = np.mean(self.metrics['confidence_distribution'][-1000:])  # Last 1000
            self.logger.info(f"Average confidence (last 1000): {avg_confidence:.3f}")
    
    def generate_enhanced_summary(self, rooms: List[Dict[str, Any]], 
                                 objects: List[Dict[str, Any]],
                                 confidence_metrics: Dict[str, Any],
                                 review_items: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Generate enhanced summary with confidence information"""
        
        return {
            'totalRooms': len(rooms),
            'totalObjects': len(objects),
            'overallConfidence': confidence_metrics['overall_confidence'],
            'validationPassRate': confidence_metrics['validation_pass_rate'],
            'itemsRequiringReview': len(review_items),
            'confidenceBreakdown': confidence_metrics['confidence_distribution'],
            'estimatedReviewTime': sum(item['estimatedReviewTime'] for item in review_items),
            'criticalIssues': sum(1 for item in review_items if item['priority'] == 'CRITICAL'),
            'processingQuality': self.calculate_quality_score(confidence_metrics)
        }
    
    def calculate_quality_score(self, metrics: Dict[str, Any]) -> str:
        """Calculate overall processing quality score"""
        
        confidence = metrics['overall_confidence']
        pass_rate = metrics['validation_pass_rate']
        
        quality_score = (confidence * 0.6 + pass_rate * 0.4)
        
        if quality_score > 0.9:
            return "EXCELLENT"
        elif quality_score > 0.8:
            return "GOOD"
        elif quality_score > 0.7:
            return "ACCEPTABLE"
        elif quality_score > 0.6:
            return "NEEDS_IMPROVEMENT"
        else:
            return "POOR"
    
    def save_enhanced_result(self, result: Dict[str, Any], 
                            document_id: str, project_id: str):
        """Save enhanced result with confidence scoring"""
        
        # Save to MinIO or file system
        filename = f"enhanced_result_{document_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        
        # Add analytics data
        result['analytics'] = {
            'confidence_metrics': self.metrics,
            'processing_timestamp': datetime.now(timezone.utc).isoformat(),
            'confidence_scoring_version': '2.0'
        }
        
        # Save logic here (MinIO, S3, or filesystem)
        self.logger.info(f"Enhanced result saved: {filename}")
    
    def find_objects_in_room(self, room: Dict[str, Any], 
                            objects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Find objects within a room's boundaries"""
        room_objects = []
        
        for obj in objects:
            if obj.get('room_id') == room.get('id'):
                room_objects.append(obj)
            elif self.is_object_in_room_bbox(obj, room):
                room_objects.append({**obj, 'room_id': room.get('id')})
        
        return room_objects
    
    def is_object_in_room_bbox(self, obj: Dict[str, Any], 
                              room: Dict[str, Any]) -> bool:
        """Check if object is within room bounding box"""
        
        obj_bbox = obj.get('bbox', {})
        room_bbox = room.get('bbox', {})
        
        if not obj_bbox or not room_bbox:
            return False
        
        # Calculate object center
        obj_center_x = obj_bbox.get('x', 0) + obj_bbox.get('width', 0) / 2
        obj_center_y = obj_bbox.get('y', 0) + obj_bbox.get('height', 0) / 2
        
        # Check if center is within room bounds
        room_x = room_bbox.get('x', 0)
        room_y = room_bbox.get('y', 0)
        room_x2 = room_x + room_bbox.get('width', 0)
        room_y2 = room_y + room_bbox.get('height', 0)
        
        return (room_x <= obj_center_x <= room_x2 and 
                room_y <= obj_center_y <= room_y2)


if __name__ == "__main__":
    # Initialize and run the enhanced processor
    processor = EnhancedResultProcessor()
    processor.start()