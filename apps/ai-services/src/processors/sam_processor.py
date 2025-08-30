import torch
import numpy as np
from segment_anything import sam_model_registry, SamPredictor
from PIL import Image
import cv2
from typing import List, Dict, Tuple
import os
import logging

from core.pipeline import AIProcessor, ProcessingContext, ProcessingStage

logger = logging.getLogger(__name__)

class SAMProcessor(AIProcessor):
    def __init__(self, model_path: str = "models/sam_vit_h.pth"):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model = None
        self.predictor = None
        self.model_path = model_path
        
        # Load model if it exists
        if os.path.exists(model_path):
            self.model = self.load_model(model_path)
            self.predictor = SamPredictor(self.model)
        else:
            logger.warning(f"SAM model not found at {model_path}. Will use placeholder processing.")
        
    def load_model(self, model_path: str):
        """Load SAM model with proper configuration"""
        model_type = "vit_h"  # Can be vit_h, vit_l, or vit_b
        sam = sam_model_registry[model_type](checkpoint=model_path)
        sam.to(device=self.device)
        sam.eval()
        return sam
    
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        context.stage = ProcessingStage.SEGMENTATION
        
        try:
            # Load image
            image = cv2.imread(context.file_path)
            image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            
            if self.predictor:
                # Set image for predictor
                self.predictor.set_image(image_rgb)
                
                # Perform segmentation
                segments = await self.segment_floor_plan(image_rgb)
            else:
                # Use placeholder segmentation
                segments = self.placeholder_segmentation(image_rgb)
            
            # Extract room boundaries
            rooms = self.extract_rooms(segments)
            
            # Store results
            context.results['segmentation'] = {
                'rooms': rooms,
                'segments': self.serialize_segments(segments),
                'confidence': self.calculate_confidence(segments)
            }
            
            # Save processed image
            processed_path = await self.save_segmented_image(
                image_rgb, segments, context.document_id
            )
            context.results['segmented_image_path'] = processed_path
            
            logger.info(f"Segmentation completed: {len(rooms)} rooms found")
            
        except Exception as e:
            context.stage = ProcessingStage.FAILED
            context.errors.append(f"SAM processing failed: {str(e)}")
            logger.error(f"SAM processing error: {e}")
            
        return context
    
    async def segment_floor_plan(self, image: np.ndarray) -> List[Dict]:
        """Segment floor plan into rooms and walls using SAM"""
        h, w = image.shape[:2]
        
        # Generate grid of points for automatic mask generation
        points_per_side = 32
        points_x = np.linspace(0, w, points_per_side)
        points_y = np.linspace(0, h, points_per_side)
        
        points = []
        for x in points_x:
            for y in points_y:
                points.append([x, y])
        
        # Convert to tensor
        point_coords = torch.tensor(points, device=self.device)
        point_labels = torch.ones(len(points), device=self.device)
        
        # Generate masks
        masks, scores, logits = self.predictor.predict_torch(
            point_coords=point_coords[:, None, :],
            point_labels=point_labels[:, None],
            multimask_output=True,
            return_logits=True
        )
        
        # Filter and process masks
        segments = []
        for i, (mask, score) in enumerate(zip(masks, scores)):
            if score > self.get_confidence_threshold():
                segment = {
                    'id': f"segment_{i}",
                    'mask': mask.cpu().numpy(),
                    'score': float(score),
                    'area': float(mask.sum()),
                    'bbox': self.get_bbox(mask),
                    'type': self.classify_segment(mask, image)
                }
                segments.append(segment)
        
        return segments
    
    def placeholder_segmentation(self, image: np.ndarray) -> List[Dict]:
        """Placeholder segmentation when model is not available"""
        h, w = image.shape[:2]
        
        # Create dummy segments based on simple image processing
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        _, binary = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)
        
        # Find contours
        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        segments = []
        for i, contour in enumerate(contours[:10]):  # Limit to 10 segments
            area = cv2.contourArea(contour)
            if area > 1000:  # Filter small contours
                x, y, w, h = cv2.boundingRect(contour)
                segment = {
                    'id': f"segment_{i}",
                    'mask': np.zeros((image.shape[0], image.shape[1]), dtype=bool),
                    'score': 0.75,  # Placeholder confidence
                    'area': float(area),
                    'bbox': [x, y, x+w, y+h],
                    'type': 'room' if area > 5000 else 'unknown'
                }
                segments.append(segment)
        
        return segments
    
    def extract_rooms(self, segments: List[Dict]) -> List[Dict]:
        """Extract room information from segments"""
        rooms = []
        
        # Filter segments that are likely rooms
        room_segments = [s for s in segments if s['type'] == 'room']
        
        for i, segment in enumerate(room_segments):
            room = {
                'id': f"room_{i}",
                'segment_id': segment['id'],
                'area': self.calculate_real_area(segment),
                'perimeter': self.calculate_perimeter(segment.get('mask', None)),
                'centroid': self.get_centroid(segment.get('mask', None)),
                'bbox': segment['bbox'],
                'confidence': segment['score']
            }
            rooms.append(room)
        
        return rooms
    
    def classify_segment(self, mask, image: np.ndarray) -> str:
        """Classify segment as room, wall, door, window, etc."""
        if isinstance(mask, torch.Tensor):
            area = mask.sum().item()
        else:
            area = np.sum(mask)
        
        if area > 10000:  # Large area likely a room
            return 'room'
        elif area > 5000:
            return 'room'
        elif area < 500:  # Small area could be door/window
            return 'opening'
        else:
            return 'unknown'
    
    def get_bbox(self, mask) -> List[int]:
        """Get bounding box for mask"""
        if isinstance(mask, torch.Tensor):
            y_indices, x_indices = torch.where(mask.squeeze())
            if len(y_indices) == 0:
                return [0, 0, 0, 0]
            
            x_min = x_indices.min().item()
            x_max = x_indices.max().item()
            y_min = y_indices.min().item()
            y_max = y_indices.max().item()
        else:
            y_indices, x_indices = np.where(mask)
            if len(y_indices) == 0:
                return [0, 0, 0, 0]
            
            x_min = int(x_indices.min())
            x_max = int(x_indices.max())
            y_min = int(y_indices.min())
            y_max = int(y_indices.max())
        
        return [x_min, y_min, x_max, y_max]
    
    def calculate_real_area(self, segment: Dict) -> float:
        """Calculate real-world area from pixel area"""
        # Assuming scale is provided or detected
        scale = 0.01  # meters per pixel (example)
        pixel_area = segment['area']
        return pixel_area * (scale ** 2)
    
    def calculate_perimeter(self, mask) -> float:
        """Calculate perimeter of mask"""
        if mask is None:
            return 0.0
        
        # Simple approximation
        return 0.0  # TODO: Implement proper perimeter calculation
    
    def get_centroid(self, mask) -> Tuple[float, float]:
        """Get centroid of mask"""
        if mask is None:
            return (0.0, 0.0)
        
        # Simple approximation
        return (0.0, 0.0)  # TODO: Implement proper centroid calculation
    
    def serialize_segments(self, segments: List[Dict]) -> List[Dict]:
        """Serialize segments for storage"""
        serialized = []
        for segment in segments:
            s = segment.copy()
            # Remove mask data for serialization
            if 'mask' in s:
                del s['mask']
            serialized.append(s)
        return serialized
    
    def calculate_confidence(self, segments: List[Dict]) -> float:
        """Calculate overall confidence score"""
        if not segments:
            return 0.0
        
        scores = [s['score'] for s in segments]
        return sum(scores) / len(scores)
    
    async def save_segmented_image(self, image: np.ndarray, segments: List[Dict], document_id: str) -> str:
        """Save segmented image with overlays"""
        output_dir = "uploads/processed"
        os.makedirs(output_dir, exist_ok=True)
        
        output_path = os.path.join(output_dir, f"{document_id}_segmented.png")
        
        # Create visualization
        viz = image.copy()
        
        # Draw segments
        for segment in segments:
            bbox = segment['bbox']
            color = (0, 255, 0) if segment['type'] == 'room' else (255, 0, 0)
            cv2.rectangle(viz, (bbox[0], bbox[1]), (bbox[2], bbox[3]), color, 2)
            
            # Add label
            label = f"{segment['type']} ({segment['score']:.2f})"
            cv2.putText(viz, label, (bbox[0], bbox[1]-10), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1)
        
        # Save image
        cv2.imwrite(output_path, cv2.cvtColor(viz, cv2.COLOR_RGB2BGR))
        
        return output_path
    
    def get_confidence_threshold(self) -> float:
        return 0.7
    
    def validate_input(self, context: ProcessingContext) -> bool:
        # Check if file exists and is an image
        import os
        if not os.path.exists(context.file_path):
            return False
        
        # Check file extension
        valid_extensions = ['.jpg', '.jpeg', '.png', '.pdf']
        ext = os.path.splitext(context.file_path)[1].lower()
        return ext in valid_extensions