import easyocr
import pytesseract
from PIL import Image
import cv2
import numpy as np
from typing import List, Dict, Optional, Tuple
import re
import os
import logging

from core.pipeline import AIProcessor, ProcessingContext, ProcessingStage

logger = logging.getLogger(__name__)

class OCRProcessor(AIProcessor):
    def __init__(self, use_gpu: bool = False):
        self.reader = None
        self.use_tesseract_fallback = True
        
        # Try to initialize EasyOCR
        try:
            # Initialize EasyOCR for better multilingual support
            self.reader = easyocr.Reader(
                ['en', 'da'],  # English and Danish
                gpu=use_gpu
            )
            logger.info("EasyOCR initialized successfully")
        except Exception as e:
            logger.warning(f"Failed to initialize EasyOCR: {e}. Will use Tesseract.")
            self.use_tesseract_fallback = True
        
    async def process(self, context: ProcessingContext) -> ProcessingContext:
        context.stage = ProcessingStage.OCR
        
        try:
            # Load and preprocess image
            image = cv2.imread(context.file_path)
            processed_image = self.preprocess_for_ocr(image)
            
            # Extract text
            if self.reader:
                ocr_results = await self.extract_text(processed_image)
            else:
                ocr_results = await self.extract_text_tesseract(processed_image)
            
            # Parse specific information
            measurements = self.extract_measurements(ocr_results)
            room_labels = self.extract_room_labels(ocr_results)
            annotations = self.extract_annotations(ocr_results)
            
            # Store results
            context.results['ocr'] = {
                'all_text': ocr_results,
                'measurements': measurements,
                'room_labels': room_labels,
                'annotations': annotations,
                'total_text_blocks': len(ocr_results)
            }
            
            # Validate OCR quality
            quality_score = self.assess_ocr_quality(ocr_results)
            context.results['ocr']['quality_score'] = quality_score
            
            # Determine if low confidence (for inbox feature)
            if quality_score < 0.7:
                context.metadata['requires_review'] = True
                context.metadata['confidence'] = quality_score
            
            logger.info(f"OCR completed: {len(ocr_results)} text blocks found, quality: {quality_score:.2f}")
            
        except Exception as e:
            context.errors.append(f"OCR processing failed: {str(e)}")
            logger.error(f"OCR processing error: {e}")
            
        return context
    
    def preprocess_for_ocr(self, image: np.ndarray) -> np.ndarray:
        """Preprocess image for better OCR results"""
        # Convert to grayscale
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        
        # Apply threshold to get binary image
        _, binary = cv2.threshold(gray, 150, 255, cv2.THRESH_BINARY)
        
        # Denoise
        denoised = cv2.fastNlMeansDenoising(binary)
        
        # Enhance contrast
        enhanced = cv2.equalizeHist(denoised)
        
        # Detect and correct skew
        corrected = self.correct_skew(enhanced)
        
        return corrected
    
    def correct_skew(self, image: np.ndarray) -> np.ndarray:
        """Correct image skew for better OCR"""
        # Detect lines using Hough transform
        edges = cv2.Canny(image, 50, 150, apertureSize=3)
        lines = cv2.HoughLines(edges, 1, np.pi/180, 200)
        
        if lines is not None:
            # Calculate average angle
            angles = []
            for rho, theta in lines[:, 0]:
                angle = theta * 180 / np.pi - 90
                if -45 < angle < 45:
                    angles.append(angle)
            
            if angles:
                median_angle = np.median(angles)
                
                # Rotate image
                (h, w) = image.shape[:2]
                center = (w // 2, h // 2)
                M = cv2.getRotationMatrix2D(center, median_angle, 1.0)
                rotated = cv2.warpAffine(
                    image, M, (w, h),
                    flags=cv2.INTER_CUBIC,
                    borderMode=cv2.BORDER_REPLICATE
                )
                return rotated
        
        return image
    
    async def extract_text(self, image: np.ndarray) -> List[Dict]:
        """Extract text using EasyOCR"""
        results = self.reader.readtext(image)
        
        processed_results = []
        for bbox, text, confidence in results:
            processed_results.append({
                'text': text,
                'confidence': confidence,
                'bbox': self.format_bbox(bbox),
                'position': self.get_text_position(bbox),
                'type': self.classify_text(text)
            })
        
        return processed_results
    
    async def extract_text_tesseract(self, image: np.ndarray) -> List[Dict]:
        """Fallback OCR using Tesseract"""
        try:
            # Convert numpy array to PIL Image
            pil_image = Image.fromarray(image)
            
            # Get detailed OCR data
            data = pytesseract.image_to_data(
                pil_image,
                output_type=pytesseract.Output.DICT,
                config='--psm 11'  # Sparse text mode
            )
            
            results = []
            n_boxes = len(data['text'])
            
            for i in range(n_boxes):
                if int(data['conf'][i]) > 0:
                    text = data['text'][i].strip()
                    if text:
                        results.append({
                            'text': text,
                            'confidence': data['conf'][i] / 100.0,
                            'bbox': [
                                data['left'][i],
                                data['top'][i],
                                data['left'][i] + data['width'][i],
                                data['top'][i] + data['height'][i]
                            ],
                            'position': {
                                'x': data['left'][i] + data['width'][i] / 2,
                                'y': data['top'][i] + data['height'][i] / 2
                            },
                            'type': self.classify_text(text)
                        })
            
            return results
            
        except Exception as e:
            logger.error(f"Tesseract OCR failed: {e}")
            return []
    
    def extract_measurements(self, ocr_results: List[Dict]) -> List[Dict]:
        """Extract measurements from OCR results"""
        measurements = []
        # Pattern for measurements (e.g., "3.5m", "350cm", "3500mm")
        pattern = r'(\d+\.?\d*)\s*(m|cm|mm|meter|centimeter|millimeter)'
        
        for result in ocr_results:
            text = result['text']
            matches = re.findall(pattern, text, re.IGNORECASE)
            
            for match in matches:
                value, unit = match
                measurements.append({
                    'original_text': text,
                    'value': float(value),
                    'unit': unit.lower(),
                    'value_in_meters': self.convert_to_meters(float(value), unit),
                    'bbox': result['bbox'],
                    'confidence': result['confidence']
                })
        
        return measurements
    
    def extract_room_labels(self, ocr_results: List[Dict]) -> List[Dict]:
        """Extract room labels from OCR results"""
        room_keywords = [
            # English
            'bedroom', 'bathroom', 'kitchen', 'living room', 'dining room',
            'office', 'garage', 'balcony', 'terrace', 'hallway', 'corridor',
            'closet', 'laundry', 'pantry', 'study', 'guest room',
            # Danish
            'soveværelse', 'badeværelse', 'køkken', 'stue', 'spisestue',
            'kontor', 'garage', 'altan', 'terrasse', 'gang', 'korridor',
            'skab', 'vaskerum', 'spisekammer', 'arbejdsværelse', 'gæsteværelse'
        ]
        
        room_labels = []
        for result in ocr_results:
            text_lower = result['text'].lower()
            
            for keyword in room_keywords:
                if keyword in text_lower:
                    room_labels.append({
                        'text': result['text'],
                        'room_type': keyword,
                        'bbox': result['bbox'],
                        'position': result.get('position', {'x': 0, 'y': 0}),
                        'confidence': result['confidence']
                    })
                    break
        
        return room_labels
    
    def extract_annotations(self, ocr_results: List[Dict]) -> List[Dict]:
        """Extract annotations and notes from OCR results"""
        annotations = []
        
        for result in ocr_results:
            # Skip if already classified as measurement or room label
            if result['type'] not in ['measurement', 'room_label']:
                annotations.append({
                    'text': result['text'],
                    'type': result['type'],
                    'bbox': result['bbox'],
                    'confidence': result['confidence']
                })
        
        return annotations
    
    def classify_text(self, text: str) -> str:
        """Classify text type"""
        # Check if measurement
        if re.search(r'\d+\.?\d*\s*(m|cm|mm)', text, re.IGNORECASE):
            return 'measurement'
        
        # Check if room label
        room_keywords = ['room', 'kitchen', 'bath', 'værelse', 'køkken', 'bad', 'stue']
        if any(keyword in text.lower() for keyword in room_keywords):
            return 'room_label'
        
        # Check if dimension
        if re.search(r'\d+\s*x\s*\d+', text):
            return 'dimension'
        
        # Check if area
        if re.search(r'\d+\.?\d*\s*(m2|m²|sqm)', text, re.IGNORECASE):
            return 'area'
        
        return 'annotation'
    
    def convert_to_meters(self, value: float, unit: str) -> float:
        """Convert measurement to meters"""
        unit = unit.lower()
        if unit in ['m', 'meter']:
            return value
        elif unit in ['cm', 'centimeter']:
            return value / 100
        elif unit in ['mm', 'millimeter']:
            return value / 1000
        else:
            return value
    
    def format_bbox(self, bbox) -> List[int]:
        """Format bounding box to standard format"""
        if isinstance(bbox, list):
            if len(bbox) == 4:
                # If bbox is already [x1, y1, x2, y2]
                if isinstance(bbox[0], (int, float)):
                    return [int(x) for x in bbox]
                # If bbox is [[x1,y1], [x2,y2], [x3,y3], [x4,y4]]
                else:
                    x_coords = [point[0] for point in bbox]
                    y_coords = [point[1] for point in bbox]
                    return [
                        int(min(x_coords)), 
                        int(min(y_coords)), 
                        int(max(x_coords)), 
                        int(max(y_coords))
                    ]
        return [0, 0, 0, 0]
    
    def get_text_position(self, bbox) -> Dict[str, float]:
        """Get center position of text"""
        formatted_bbox = self.format_bbox(bbox)
        x1, y1, x2, y2 = formatted_bbox
        return {
            'x': (x1 + x2) / 2,
            'y': (y1 + y2) / 2
        }
    
    def assess_ocr_quality(self, ocr_results: List[Dict]) -> float:
        """Assess overall OCR quality"""
        if not ocr_results:
            return 0.0
        
        confidences = [r['confidence'] for r in ocr_results]
        avg_confidence = sum(confidences) / len(confidences)
        
        # Consider text density and distribution
        text_coverage = min(len(ocr_results) / 50, 1.0)  # Expect at least 50 text blocks
        
        # Combined score
        quality_score = (avg_confidence * 0.7) + (text_coverage * 0.3)
        
        return quality_score
    
    def validate_input(self, context: ProcessingContext) -> bool:
        import os
        return os.path.exists(context.file_path)
    
    def get_confidence_threshold(self) -> float:
        return 0.6