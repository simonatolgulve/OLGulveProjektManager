"""
Preprocessor Worker - PDF to Image Conversion
First stage in the AI processing pipeline
"""

import os
import io
import json
from typing import Dict, Any, List
from pdf2image import convert_from_bytes
from PIL import Image
import numpy as np

from worker_manager import EnhancedWorkerManager
from base_worker import BaseWorker  # Keep for backwards compatibility


class PreprocessorWorker(EnhancedWorkerManager):
    """
    Preprocessor worker that converts PDF documents to images
    and prepares them for AI processing
    """
    
    def __init__(self):
        super().__init__(
            queue_name='pdf.uploaded',
            worker_name='PreprocessorWorker',
            next_queue='images.ready'
        )
        
        # PDF conversion settings
        self.dpi = int(os.getenv('PDF_DPI', '200'))
        self.image_format = os.getenv('IMAGE_FORMAT', 'PNG')
        self.max_dimension = int(os.getenv('MAX_IMAGE_DIMENSION', '2048'))
    
    def process_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process PDF document and convert to images
        
        Args:
            message: Message containing document info
            
        Returns:
            Processing results with image paths
        """
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        pdf_path = message.get('path')
        bucket = message.get('bucket', 'raw-pdfs')
        
        self.logger.info(f"Starting preprocessing for document {document_id}")
        
        try:
            # Download PDF from MinIO
            pdf_data = self.download_file(bucket, pdf_path)
            
            # Convert PDF to images
            images = self.convert_pdf_to_images(pdf_data)
            
            # Process and upload images
            image_paths = self.process_and_upload_images(
                images, 
                document_id, 
                project_id
            )
            
            # Prepare result
            result = {
                'documentId': document_id,
                'projectId': project_id,
                'status': 'preprocessed',
                'imageCount': len(images),
                'images': image_paths,
                'metadata': {
                    'dpi': self.dpi,
                    'format': self.image_format,
                    'original_pdf': pdf_path,
                    'worker': self.worker_name
                }
            }
            
            # Update document status
            self.update_document_status(document_id, 'PROCESSING', {
                'stage': 'preprocessed',
                'images_generated': len(images)
            })
            
            return result
            
        except Exception as e:
            self.logger.error(f"Error preprocessing document {document_id}: {e}")
            raise
    
    def convert_pdf_to_images(self, pdf_data: bytes) -> List[Image.Image]:
        """
        Convert PDF bytes to PIL images
        
        Args:
            pdf_data: PDF file as bytes
            
        Returns:
            List of PIL Image objects
        """
        try:
            # Convert PDF to images using pdf2image
            images = convert_from_bytes(
                pdf_data,
                dpi=self.dpi,
                fmt=self.image_format.lower(),
                thread_count=4,
                use_pdftocairo=True  # Better quality
            )
            
            self.logger.info(f"Converted PDF to {len(images)} images at {self.dpi} DPI")
            
            # Resize images if too large
            processed_images = []
            for i, img in enumerate(images):
                processed_img = self.resize_image_if_needed(img, i)
                processed_images.append(processed_img)
            
            return processed_images
            
        except Exception as e:
            self.logger.error(f"Error converting PDF to images: {e}")
            raise
    
    def resize_image_if_needed(self, image: Image.Image, page_num: int) -> Image.Image:
        """
        Resize image if it exceeds maximum dimensions
        
        Args:
            image: PIL Image object
            page_num: Page number for logging
            
        Returns:
            Resized image or original if within limits
        """
        width, height = image.size
        
        if width > self.max_dimension or height > self.max_dimension:
            # Calculate scaling factor
            scale = min(self.max_dimension / width, self.max_dimension / height)
            new_width = int(width * scale)
            new_height = int(height * scale)
            
            # Resize using high-quality resampling
            resized = image.resize((new_width, new_height), Image.Resampling.LANCZOS)
            
            self.logger.info(f"Resized page {page_num}: {width}x{height} -> {new_width}x{new_height}")
            return resized
        
        return image
    
    def enhance_image_quality(self, image: Image.Image) -> Image.Image:
        """
        Enhance image quality for better AI processing
        
        Args:
            image: PIL Image object
            
        Returns:
            Enhanced image
        """
        try:
            from PIL import ImageEnhance, ImageFilter
            
            # Convert to RGB if necessary
            if image.mode != 'RGB':
                image = image.convert('RGB')
            
            # Enhance sharpness
            enhancer = ImageEnhance.Sharpness(image)
            image = enhancer.enhance(1.2)
            
            # Enhance contrast slightly
            enhancer = ImageEnhance.Contrast(image)
            image = enhancer.enhance(1.1)
            
            # Remove noise
            image = image.filter(ImageFilter.MedianFilter(size=3))
            
            return image
            
        except Exception as e:
            self.logger.warning(f"Could not enhance image: {e}")
            return image
    
    def process_and_upload_images(self, images: List[Image.Image], 
                                 document_id: str, 
                                 project_id: str) -> List[Dict[str, Any]]:
        """
        Process images and upload to MinIO
        
        Args:
            images: List of PIL Image objects
            document_id: Document ID
            project_id: Project ID
            
        Returns:
            List of image metadata with paths
        """
        image_paths = []
        
        for i, image in enumerate(images):
            try:
                # Enhance image quality
                enhanced_image = self.enhance_image_quality(image)
                
                # Convert to bytes
                img_buffer = io.BytesIO()
                enhanced_image.save(img_buffer, format=self.image_format)
                img_data = img_buffer.getvalue()
                
                # Generate object name
                object_name = f"{project_id}/{document_id}/page_{i:03d}.{self.image_format.lower()}"
                
                # Upload to MinIO
                self.upload_file(
                    bucket='processed-images',
                    object_name=object_name,
                    data=img_data,
                    content_type=f'image/{self.image_format.lower()}',
                    metadata={
                        'document_id': document_id,
                        'project_id': project_id,
                        'page_number': str(i),
                        'width': str(enhanced_image.width),
                        'height': str(enhanced_image.height)
                    }
                )
                
                # Add to paths list
                image_paths.append({
                    'page': i,
                    'path': object_name,
                    'bucket': 'processed-images',
                    'width': enhanced_image.width,
                    'height': enhanced_image.height,
                    'size': len(img_data)
                })
                
                self.logger.info(f"Uploaded page {i} image: {object_name}")
                
            except Exception as e:
                self.logger.error(f"Error processing page {i}: {e}")
                # Continue with other pages
        
        return image_paths


def main():
    """Main entry point for the preprocessor worker"""
    worker = PreprocessorWorker()
    try:
        worker.start()
    except KeyboardInterrupt:
        worker.logger.info("Received shutdown signal")
    finally:
        worker.stop()


if __name__ == '__main__':
    main()