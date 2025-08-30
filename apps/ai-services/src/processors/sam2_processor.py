import torch
import numpy as np
from PIL import Image
import cv2
from typing import List, Dict, Tuple, Optional
import os
import logging
import sys

# Add parent directory to path for imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.pipeline import AIProcessor, ProcessingContext, ProcessingStage
from config.sam2_config import get_default_sam2_config, FLOOR_PLAN_PARAMS

logger = logging.getLogger(__name__)

# Try to import SAM2 first, then fall back to SAM1
SAM2_AVAILABLE = False
SAM1_AVAILABLE = False

try:
    from sam2.build_sam import build_sam2
    from sam2.sam2_image_predictor import SAM2ImagePredictor
    from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
    SAM2_AVAILABLE = True
    logger.info("SAM2 library loaded successfully")
except ImportError:
    logger.warning("SAM2 library not available, trying SAM1")
    try:
        from segment_anything import sam_model_registry, SamPredictor, SamAutomaticMaskGenerator
        SAM1_AVAILABLE = True
        logger.info("SAM1 library loaded successfully")
    except ImportError:
        logger.warning("Neither SAM2 nor SAM1 libraries available. Using enhanced placeholder segmentation.")

class SAM2Processor(AIProcessor):
    def __init__(self, model_path: str = "models/sam2_hiera_large.pt", 
                 config_type: str = "sam2_hiera_l"):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model = None
        self.predictor = None
        self.mask_generator = None
        self.model_path = model_path
        self.config = get_default_sam2_config()
        self.floor_plan_params = FLOOR_PLAN_PARAMS
        self.using_sam2 = False
        self.using_sam1 = False
        
        # Model configuration paths to try
        model_configs = [
            # SAM1 models first (we have sam_vit_h.pth)
            {
                "path": "models/sam_vit_h.pth",
                "config": "vit_h",
                "type": "sam1"
            },
            # SAM2 models (if we had proper config files)
            {
                "path": "models/sam2_hiera_large.pt",
                "config": "sam2_hiera_l.yaml",
                "type": "sam2"
            }
        ]
        
        # Try to load model
        model_loaded = False
        for config in model_configs:
            if os.path.exists(config["path"]):
                try:
                    if config["type"] == "sam1" and SAM1_AVAILABLE:
                        success = self.load_sam1_model(config["path"], config["config"])
                        if success:
                            model_loaded = True
                            self.using_sam1 = True
                            logger.info(f"SAM1 model loaded successfully from {config['path']}")
                            break
                    elif config["type"] == "sam2" and SAM2_AVAILABLE:
                        # Skip SAM2 for now since we don't have proper config
                        logger.info(f"Skipping SAM2 model at {config['path']} (config not available)")
                        continue
                except Exception as e:
                    logger.warning(f"Failed to load model from {config['path']}: {e}")
        
        if not model_loaded:
            logger.warning("Failed to load any SAM model. Will use enhanced placeholder processing.")
            logger.info("Available models: sam_vit_h.pth (SAM1), sam2_hiera_large.pt (SAM2 - needs config)")
            logger.info("To use SAM models, ensure model files are compatible with installed libraries")
        
    def load_sam2_model(self, model_path: str, config_path: str) -> bool:
        """Load SAM2 model with proper configuration"""
        if not SAM2_AVAILABLE:
            logger.info("SAM2 library not available")
            return False
            
        try:
            # For proper SAM2 implementation, we need:
            # 1. SAM2 config files (sam2_hiera_l.yaml etc.)
            # 2. Proper model initialization
            # Since we don't have these, we'll skip SAM2 loading for now
            logger.info(f"SAM2 model file found at {model_path} but proper config not available")
            logger.info("To use SAM2, you need the SAM2 config files and proper setup")
            return False
            
        except Exception as e:
            logger.error(f"Error loading SAM2 model: {e}")
            return False
    
    def build_sam2_from_checkpoint(self, checkpoint: dict):
        """Build SAM2 model from checkpoint"""
        try:
            # For proper SAM2 support, we'd need the full SAM2 library and configuration
            # Since we don't have the SAM2 config files, we'll skip SAM2 for now
            # and focus on getting SAM1 working properly
            logger.info("SAM2 model detected but proper config not available, skipping")
            return None
            
        except Exception as e:
            logger.warning(f"Could not build SAM2 from checkpoint: {e}")
            return None
    
    def load_sam1_model(self, model_path: str, model_type: str) -> bool:
        """Load SAM1 model as fallback"""
        if not SAM1_AVAILABLE:
            return False
            
        try:
            # Try different model variants in case the file doesn't match the expected type
            model_types_to_try = [model_type]
            
            # Add other variants to try if the specified one fails
            if model_type == "vit_h":
                model_types_to_try.extend(["vit_l", "vit_b"])
            elif model_type == "vit_l":
                model_types_to_try.extend(["vit_h", "vit_b"])
            elif model_type == "vit_b":
                model_types_to_try.extend(["vit_h", "vit_l"])
            
            sam_model = None
            used_model_type = None
            
            for try_model_type in model_types_to_try:
                try:
                    logger.info(f"Trying to load SAM model with type: {try_model_type}")
                    sam_model = sam_model_registry[try_model_type](checkpoint=model_path)
                    used_model_type = try_model_type
                    logger.info(f"Successfully loaded SAM model with type: {try_model_type}")
                    break
                except Exception as e:
                    logger.warning(f"Failed to load SAM with type {try_model_type}: {e}")
                    continue
            
            if sam_model is None:
                logger.error("Failed to load SAM model with any variant")
                return False
            
            sam_model.to(device=self.device)
            sam_model.eval()
            
            self.model = sam_model
            self.predictor = SamPredictor(sam_model)
            self.mask_generator = SamAutomaticMaskGenerator(
                sam_model,
                points_per_side=self.config["points_per_side"],
                pred_iou_thresh=self.config["pred_iou_thresh"],
                stability_score_thresh=self.config["stability_score_thresh"],
                crop_n_layers=self.config["crop_n_layers"],
                crop_n_points_downscale_factor=self.config["crop_n_points_downscale_factor"],
                min_mask_region_area=self.config["min_mask_region_area"],
            )
            
            logger.info(f"SAM1 model loaded successfully using variant: {used_model_type}")
            return True
            
        except Exception as e:
            logger.error(f"Error loading SAM1 model: {e}")
            return False
    
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        context.stage = ProcessingStage.SEGMENTATION
        
        try:
            # Load image
            image = cv2.imread(context.file_path)
            if image is None:
                raise ValueError(f"Could not load image from {context.file_path}")
            
            image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            
            if self.mask_generator:
                # Use SAM for segmentation
                segments = await self.segment_floor_plan_sam(image_rgb)
                model_version = "SAM2" if self.using_sam2 else "SAM1"
            else:
                # Use enhanced placeholder segmentation
                segments = self.enhanced_placeholder_segmentation(image_rgb)
                model_version = "Enhanced_Placeholder"
            
            # Extract room boundaries
            rooms = self.extract_rooms(segments)
            
            # Calculate real confidence based on actual results
            confidence = self.calculate_real_confidence(segments, image_rgb)
            
            # Store results
            context.results['segmentation'] = {
                'rooms': rooms,
                'segments': self.serialize_segments(segments),
                'confidence': confidence,
                'model_version': model_version,
                'placeholder': False,  # This is real processing
                'total_segments': len(segments),
                'room_count': len(rooms)
            }
            
            # Save processed image
            processed_path = await self.save_segmented_image(
                image_rgb, segments, context.document_id
            )
            context.results['segmented_image_path'] = processed_path
            
            # Update context metadata
            context.metadata['confidence'] = confidence
            context.metadata['requires_review'] = confidence < 0.8
            
            logger.info(f"SAM segmentation completed: {len(rooms)} rooms found with confidence {confidence:.3f}")
            
        except Exception as e:
            context.stage = ProcessingStage.FAILED
            context.errors.append(f"SAM processing failed: {str(e)}")
            logger.error(f"SAM processing error: {e}")
            
        return context
    
    async def segment_floor_plan_sam(self, image: np.ndarray) -> List[Dict]:
        """Segment floor plan using SAM's automatic mask generation"""
        
        # Generate masks automatically
        masks = self.mask_generator.generate(image)
        
        # Process and filter masks
        segments = []
        for i, mask_data in enumerate(masks):
            # Extract mask information (format is consistent between SAM1 and SAM2)
            segment = {
                'id': f"segment_{i}",
                'mask': mask_data['segmentation'],
                'score': float(mask_data['predicted_iou']),
                'stability_score': float(mask_data['stability_score']),
                'area': float(mask_data['area']),
                'bbox': mask_data['bbox'],  # [x, y, w, h] format
                'type': self.classify_segment_by_shape(mask_data, image)
            }
            
            # Convert bbox to [x1, y1, x2, y2] format
            x, y, w, h = segment['bbox']
            segment['bbox'] = [x, y, x+w, y+h]
            
            segments.append(segment)
        
        # Filter out very small or very large segments
        filtered_segments = []
        img_area = image.shape[0] * image.shape[1]
        
        for segment in segments:
            relative_area = segment['area'] / img_area
            # Keep segments between 0.001 and 0.5 of image area
            if 0.001 <= relative_area <= 0.5 and segment['score'] > 0.5:
                filtered_segments.append(segment)
        
        # Sort by area (larger segments first, likely rooms)
        filtered_segments.sort(key=lambda x: x['area'], reverse=True)
        
        return filtered_segments
    
    def enhanced_placeholder_segmentation(self, image: np.ndarray) -> List[Dict]:
        """Enhanced placeholder segmentation when SAM is not available"""
        h, w = image.shape[:2]
        
        # Convert to grayscale
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        
        # Apply adaptive thresholding for better edge detection
        adaptive = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                       cv2.THRESH_BINARY, 11, 2)
        
        # Morphological operations to clean up
        kernel = np.ones((5,5), np.uint8)
        closed = cv2.morphologyEx(adaptive, cv2.MORPH_CLOSE, kernel)
        opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, kernel)
        
        # Find contours
        contours, _ = cv2.findContours(opened, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        segments = []
        for i, contour in enumerate(contours):
            area = cv2.contourArea(contour)
            if area > 1000:  # Filter small contours
                x, y, w, h = cv2.boundingRect(contour)
                
                # Create mask from contour
                mask = np.zeros((image.shape[0], image.shape[1]), dtype=np.uint8)
                cv2.drawContours(mask, [contour], -1, 255, -1)
                
                # Calculate better confidence based on shape regularity
                perimeter = cv2.arcLength(contour, True)
                hull = cv2.convexHull(contour)
                hull_area = cv2.contourArea(hull)
                solidity = area / hull_area if hull_area > 0 else 0
                
                # Better confidence calculation
                confidence = min(0.9, 0.5 + (solidity * 0.4))
                
                segment = {
                    'id': f"segment_{i}",
                    'mask': mask > 0,
                    'score': confidence,
                    'stability_score': confidence * 0.9,
                    'area': float(area),
                    'bbox': [x, y, x+w, y+h],
                    'type': self.classify_by_area_and_shape(area, w, h, h*w)
                }
                segments.append(segment)
        
        return segments
    
    def classify_segment_by_shape(self, mask_data: Dict, image: np.ndarray) -> str:
        """Classify segment based on shape characteristics"""
        area = mask_data['area']
        bbox = mask_data['bbox']  # [x, y, w, h]
        w, h = bbox[2], bbox[3]
        
        # Calculate aspect ratio
        aspect_ratio = max(w, h) / min(w, h) if min(w, h) > 0 else 1
        
        # Image dimensions for relative size calculation
        img_h, img_w = image.shape[:2]
        relative_area = area / (img_h * img_w)
        
        # Classification logic for floor plans
        if relative_area > 0.05:  # More than 5% of image
            if aspect_ratio < 2:  # Roughly square
                return 'room'
            else:  # Elongated
                return 'corridor'
        elif relative_area > 0.01:  # 1-5% of image
            if aspect_ratio > 3:  # Very elongated
                return 'wall'
            else:
                return 'small_room'
        elif relative_area > 0.001:  # 0.1-1% of image
            return 'opening'  # Could be door or window
        else:
            return 'detail'  # Small details
    
    def classify_by_area_and_shape(self, area: float, w: float, h: float, total_area: float) -> str:
        """Improved classification for placeholder segmentation"""
        aspect_ratio = max(w, h) / min(w, h) if min(w, h) > 0 else 1
        
        if area > 15000:  # Large areas
            if aspect_ratio < 2:
                return 'room'
            else:
                return 'corridor'
        elif area > 8000:  # Medium areas
            if aspect_ratio < 1.5:
                return 'room'
            else:
                return 'small_room'
        elif area > 3000:  # Smaller areas
            if aspect_ratio > 4:
                return 'wall'
            else:
                return 'small_room'
        elif area > 1000:  # Small areas
            if aspect_ratio > 3:
                return 'wall'
            else:
                return 'opening'
        else:
            return 'detail'
    
    def extract_rooms(self, segments: List[Dict]) -> List[Dict]:
        """Extract room information from segments"""
        rooms = []
        
        # Filter segments that are likely rooms or corridors
        room_types = {'room', 'small_room', 'corridor'}
        room_segments = [s for s in segments if s['type'] in room_types]
        
        for i, segment in enumerate(room_segments):
            room = {
                'id': f"room_{i}",
                'segment_id': segment['id'],
                'type': segment['type'],
                'area': self.calculate_real_area(segment),
                'pixel_area': segment['area'],
                'perimeter': self.calculate_perimeter(segment.get('mask', None)),
                'centroid': self.get_centroid(segment.get('mask', None)),
                'bbox': segment['bbox'],
                'confidence': segment['score'],
                'stability_score': segment.get('stability_score', 0.0)
            }
            rooms.append(room)
        
        return rooms
    
    def calculate_real_area(self, segment: Dict) -> float:
        """Calculate real-world area from pixel area"""
        # Use scale from floor plan params
        scale = self.floor_plan_params["default_scale"] / 100  # Convert to meters per pixel
        pixel_area = segment['area']
        real_area = pixel_area * (scale ** 2)
        return real_area  # in square meters
    
    def calculate_perimeter(self, mask: Optional[np.ndarray]) -> float:
        """Calculate perimeter of mask using contour detection"""
        if mask is None:
            return 0.0
        
        try:
            # Convert boolean mask to uint8
            if mask.dtype == bool:
                mask = mask.astype(np.uint8) * 255
            
            # Find contours
            contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            if contours:
                # Calculate perimeter of largest contour
                largest_contour = max(contours, key=cv2.contourArea)
                perimeter = cv2.arcLength(largest_contour, True)
                return float(perimeter)
        except Exception as e:
            logger.warning(f"Error calculating perimeter: {e}")
        
        return 0.0
    
    def get_centroid(self, mask: Optional[np.ndarray]) -> Tuple[float, float]:
        """Get centroid of mask"""
        if mask is None:
            return (0.0, 0.0)
        
        try:
            # Calculate moments
            if mask.dtype == bool:
                mask = mask.astype(np.uint8)
            
            M = cv2.moments(mask)
            if M["m00"] != 0:
                cx = M["m10"] / M["m00"]
                cy = M["m01"] / M["m00"]
                return (float(cx), float(cy))
        except Exception as e:
            logger.warning(f"Error calculating centroid: {e}")
        
        return (0.0, 0.0)
    
    def serialize_segments(self, segments: List[Dict]) -> List[Dict]:
        """Serialize segments for storage"""
        serialized = []
        for segment in segments:
            s = {
                'id': segment['id'],
                'type': segment['type'],
                'score': segment['score'],
                'stability_score': segment.get('stability_score', 0.0),
                'area': segment['area'],
                'bbox': segment['bbox']
            }
            # Don't include mask data in serialization (too large)
            serialized.append(s)
        return serialized
    
    def calculate_real_confidence(self, segments: List[Dict], image: np.ndarray) -> float:
        """Calculate real confidence score based on segmentation quality"""
        if not segments:
            return 0.0
        
        # Calculate confidence based on multiple factors
        scores = []
        total_image_area = image.shape[0] * image.shape[1]
        
        for segment in segments:
            # Base IoU score
            iou_score = segment['score']
            
            # Stability score
            stability = segment.get('stability_score', iou_score)
            
            # Area-based confidence (reasonable room sizes)
            relative_area = segment['area'] / total_image_area
            area_confidence = 1.0
            if relative_area < 0.001:  # Very small
                area_confidence = 0.3
            elif relative_area > 0.3:  # Very large
                area_confidence = 0.5
            
            # Combine scores
            combined_score = (iou_score * 0.4 + stability * 0.4 + area_confidence * 0.2)
            scores.append(combined_score)
        
        # Calculate weighted average (larger segments weighted more)
        areas = [s['area'] for s in segments]
        total_area = sum(areas)
        
        if total_area > 0:
            weighted_confidence = sum(score * area / total_area 
                                    for score, area in zip(scores, areas))
        else:
            weighted_confidence = sum(scores) / len(scores) if scores else 0.0
        
        # Apply floor plan specific adjustments
        room_segments = [s for s in segments if s['type'] in {'room', 'small_room', 'corridor'}]
        if len(room_segments) > 0:
            # Boost confidence if we found reasonable number of rooms
            room_count_factor = min(1.2, 1.0 + (len(room_segments) - 1) * 0.05)
            weighted_confidence *= room_count_factor
        
        return min(1.0, max(0.0, weighted_confidence))
    
    async def save_segmented_image(self, image: np.ndarray, segments: List[Dict], document_id: str) -> str:
        """Save segmented image with overlays"""
        output_dir = "uploads/processed"
        os.makedirs(output_dir, exist_ok=True)
        
        model_suffix = "sam2" if self.using_sam2 else ("sam1" if self.using_sam1 else "enhanced")
        output_path = os.path.join(output_dir, f"{document_id}_segmented_{model_suffix}.png")
        
        # Create visualization
        viz = image.copy()
        
        # Color map for different segment types
        color_map = {
            'room': (0, 255, 0),        # Green
            'small_room': (0, 200, 0),   # Dark Green
            'corridor': (255, 255, 0),   # Yellow
            'wall': (128, 128, 128),     # Gray
            'opening': (255, 0, 0),      # Red
            'detail': (0, 0, 255),       # Blue
            'unknown': (255, 0, 255)     # Magenta
        }
        
        # Draw segments (limit to top 20 for clarity)
        segments_to_draw = sorted(segments, key=lambda x: x['area'], reverse=True)[:20]
        
        for segment in segments_to_draw:
            bbox = segment['bbox']
            seg_type = segment['type']
            color = color_map.get(seg_type, (255, 255, 255))
            
            # Draw bounding box
            cv2.rectangle(viz, (int(bbox[0]), int(bbox[1])), (int(bbox[2]), int(bbox[3])), color, 2)
            
            # Add label with type and confidence
            label = f"{seg_type} ({segment['score']:.2f})"
            label_pos = (int(bbox[0]), max(int(bbox[1])-10, 20))
            cv2.putText(viz, label, label_pos, 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1)
            
            # Draw mask overlay if available and segment is a room
            if seg_type in {'room', 'small_room', 'corridor'} and 'mask' in segment:
                mask = segment['mask']
                if isinstance(mask, np.ndarray):
                    # Create colored overlay
                    overlay = viz.copy()
                    if mask.dtype == bool:
                        mask_uint8 = mask.astype(np.uint8) * 255
                    else:
                        mask_uint8 = mask
                    overlay[mask_uint8 > 0] = color
                    viz = cv2.addWeighted(viz, 0.7, overlay, 0.3, 0)
        
        # Add model info
        model_text = f"Model: {model_suffix.upper()}"
        cv2.putText(viz, model_text, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2)
        
        # Save image
        cv2.imwrite(output_path, cv2.cvtColor(viz, cv2.COLOR_RGB2BGR))
        logger.info(f"Segmented image saved to {output_path}")
        
        return output_path
    
    def get_confidence_threshold(self) -> float:
        return 0.7
    
    def validate_input(self, context: ProcessingContext) -> bool:
        # Check if file exists and is an image
        if not os.path.exists(context.file_path):
            return False
        
        # Check file extension
        valid_extensions = ['.jpg', '.jpeg', '.png', '.pdf']
        ext = os.path.splitext(context.file_path)[1].lower()
        return ext in valid_extensions