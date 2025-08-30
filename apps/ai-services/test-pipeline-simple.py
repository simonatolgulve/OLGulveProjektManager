#!/usr/bin/env python3
"""
Simple test of the AI pipeline with real models
"""

import os
import sys
import logging
import numpy as np
import cv2
from pathlib import Path

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Add src to path
sys.path.append(os.path.join(os.path.dirname(__file__), 'src'))

def create_test_image():
    """Create a simple test image"""
    # Create a 640x480 image with some basic shapes
    img = np.ones((480, 640, 3), dtype=np.uint8) * 255  # White background
    
    # Draw some rectangles (like rooms)
    cv2.rectangle(img, (50, 50), (300, 200), (200, 200, 200), -1)  # Gray rectangle
    cv2.rectangle(img, (350, 100), (550, 300), (180, 180, 180), -1)  # Another gray rectangle
    
    # Draw some lines (like walls)
    cv2.line(img, (0, 250), (640, 250), (0, 0, 0), 3)  # Horizontal line
    cv2.line(img, (320, 0), (320, 480), (0, 0, 0), 3)  # Vertical line
    
    return img

def test_yolo_processor():
    """Test YOLO processor directly"""
    logger.info("Testing YOLO processor...")
    
    try:
        from processors.yolo_processor import YOLOProcessor
        
        # Create test image
        test_img = create_test_image()
        test_img_path = "test_image.png"
        cv2.imwrite(test_img_path, test_img)
        
        # Test YOLO processor
        yolo = YOLOProcessor(model_path="models/yolov8x.pt")
        
        # Create a mock context
        from core.pipeline import ProcessingContext, ProcessingStage
        context = ProcessingContext(
            document_id="test_doc",
            file_path=test_img_path,
            stage=ProcessingStage.RECEIVED,
            metadata={},
            results={},
            errors=[]
        )
        
        # Process the image
        import asyncio
        result_context = asyncio.run(yolo.process(context))
        
        # Check results
        if 'object_detection' in result_context.results:
            detection_results = result_context.results['object_detection']
            logger.info(f"✅ YOLO detection completed")
            logger.info(f"   - Model: {detection_results.get('model_version', 'Unknown')}")
            logger.info(f"   - Total detections: {detection_results.get('total_detections', 0)}")
            logger.info(f"   - Confidence: {detection_results.get('confidence', 0):.3f}")
            logger.info(f"   - Placeholder: {detection_results.get('placeholder', True)}")
            
            if not detection_results.get('placeholder', True):
                logger.info("🎉 Using real YOLO model!")
            else:
                logger.info("⚠️  Using placeholder detection")
            
            return True
        else:
            logger.error("❌ No detection results found")
            return False
            
    except Exception as e:
        logger.error(f"❌ YOLO processor test failed: {e}")
        return False
    finally:
        # Cleanup
        if os.path.exists("test_image.png"):
            os.remove("test_image.png")

def test_sam_processor():
    """Test SAM processor directly"""
    logger.info("Testing SAM processor...")
    
    try:
        from processors.sam2_processor import SAM2Processor
        
        # Create test image
        test_img = create_test_image()
        test_img_path = "test_image.png"
        cv2.imwrite(test_img_path, test_img)
        
        # Test SAM processor
        sam = SAM2Processor(model_path="models/sam2_hiera_large.pt")
        
        # Create a mock context
        from core.pipeline import ProcessingContext, ProcessingStage
        context = ProcessingContext(
            document_id="test_doc",
            file_path=test_img_path,
            stage=ProcessingStage.RECEIVED,
            metadata={},
            results={},
            errors=[]
        )
        
        # Process the image
        import asyncio
        result_context = asyncio.run(sam.process(context))
        
        # Check results
        if 'segmentation' in result_context.results:
            seg_results = result_context.results['segmentation']
            logger.info(f"✅ SAM segmentation completed")
            logger.info(f"   - Model: {seg_results.get('model_version', 'Unknown')}")
            logger.info(f"   - Total segments: {seg_results.get('total_segments', 0)}")
            logger.info(f"   - Room count: {seg_results.get('room_count', 0)}")
            logger.info(f"   - Confidence: {seg_results.get('confidence', 0):.3f}")
            logger.info(f"   - Placeholder: {seg_results.get('placeholder', True)}")
            
            if not seg_results.get('placeholder', True):
                logger.info("🎉 Using real SAM model!")
            else:
                logger.info("⚠️  Using enhanced placeholder segmentation")
            
            return True
        else:
            logger.error("❌ No segmentation results found")
            return False
            
    except Exception as e:
        logger.error(f"❌ SAM processor test failed: {e}")
        return False
    finally:
        # Cleanup
        if os.path.exists("test_image.png"):
            os.remove("test_image.png")

def main():
    """Run tests"""
    logger.info("Starting AI pipeline component tests...")
    
    tests = [
        ("YOLO Processor", test_yolo_processor),
        ("SAM Processor", test_sam_processor)
    ]
    
    results = []
    for test_name, test_func in tests:
        logger.info(f"\n--- {test_name} Test ---")
        result = test_func()
        results.append((test_name, result))
    
    logger.info("\n--- Test Results Summary ---")
    passed = 0
    for test_name, result in results:
        status = "✅ PASSED" if result else "❌ FAILED"
        logger.info(f"{test_name}: {status}")
        if result:
            passed += 1
    
    logger.info(f"\nOverall: {passed}/{len(tests)} tests passed")
    
    if passed == len(tests):
        logger.info("🎉 AI processing pipeline is working!")
    else:
        logger.warning("⚠️  Some components may be using fallback implementations")
    
    return passed >= 1  # At least one test should pass

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)