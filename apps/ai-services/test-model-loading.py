#!/usr/bin/env python3
"""
Test script to verify AI model loading
"""

import os
import sys
import torch
import numpy as np
from PIL import Image
import logging

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

def test_sam_loading():
    """Test loading SAM model"""
    print("\n" + "="*50)
    print("Testing SAM Model Loading")
    print("="*50)
    
    try:
        from segment_anything import sam_model_registry, SamPredictor, SamAutomaticMaskGenerator
        print("✅ SAM library imported successfully")
        
        # Check for model files
        model_paths = [
            "models/sam_vit_h.pth",
            "models/sam2_hiera_large.pt"
        ]
        
        for model_path in model_paths:
            if os.path.exists(model_path):
                print(f"✅ Found model file: {model_path}")
                try:
                    # Try to load the model
                    print(f"   Loading model...")
                    sam = sam_model_registry["vit_h"](checkpoint=model_path)
                    sam.to(device="cpu")
                    sam.eval()
                    print(f"   ✅ Model loaded successfully!")
                    
                    # Create mask generator
                    mask_generator = SamAutomaticMaskGenerator(
                        sam,
                        points_per_side=32,
                        pred_iou_thresh=0.86,
                        stability_score_thresh=0.92,
                        min_mask_region_area=100,
                    )
                    print(f"   ✅ Mask generator created successfully!")
                    
                    # Test with a dummy image
                    dummy_image = np.zeros((224, 224, 3), dtype=np.uint8)
                    dummy_image[50:150, 50:150] = 255  # White square
                    
                    print(f"   Testing with dummy image...")
                    masks = mask_generator.generate(dummy_image)
                    print(f"   ✅ Generated {len(masks)} masks from test image")
                    
                    return True
                    
                except Exception as e:
                    print(f"   ❌ Failed to load model: {e}")
            else:
                print(f"❌ Model file not found: {model_path}")
                
    except ImportError as e:
        print(f"❌ SAM library not available: {e}")
        return False
    
    return False

def test_yolo_loading():
    """Test loading YOLO model"""
    print("\n" + "="*50)
    print("Testing YOLO Model Loading")
    print("="*50)
    
    try:
        from ultralytics import YOLO
        print("✅ Ultralytics library imported successfully")
        
        # Check for model files
        model_paths = [
            "models/yolov8x.pt",
            "models/yolov8x-custom.pt"
        ]
        
        for model_path in model_paths:
            if os.path.exists(model_path):
                print(f"✅ Found model file: {model_path}")
                try:
                    # Try to load the model
                    print(f"   Loading model...")
                    model = YOLO(model_path)
                    print(f"   ✅ Model loaded successfully!")
                    
                    # Test with a dummy image
                    dummy_image = np.zeros((640, 640, 3), dtype=np.uint8)
                    dummy_image[100:200, 100:200] = 255  # White square
                    
                    print(f"   Testing with dummy image...")
                    results = model(dummy_image, conf=0.5)
                    print(f"   ✅ Detection completed, found {len(results[0].boxes) if results[0].boxes else 0} objects")
                    
                    return True
                    
                except Exception as e:
                    print(f"   ❌ Failed to load model: {e}")
            else:
                print(f"❌ Model file not found: {model_path}")
                
    except ImportError as e:
        print(f"❌ Ultralytics library not available: {e}")
        return False
    
    return False

def test_ocr():
    """Test OCR setup"""
    print("\n" + "="*50)
    print("Testing OCR Setup")
    print("="*50)
    
    try:
        import easyocr
        print("✅ EasyOCR library imported successfully")
        
        # Initialize reader (this might download models on first run)
        print("   Initializing OCR reader...")
        reader = easyocr.Reader(['en'], gpu=False)
        print("   ✅ OCR reader initialized successfully!")
        
        # Test with dummy image
        dummy_image = np.ones((100, 200, 3), dtype=np.uint8) * 255
        print("   Testing with dummy image...")
        result = reader.readtext(dummy_image)
        print(f"   ✅ OCR test completed, found {len(result)} text regions")
        
        return True
        
    except ImportError as e:
        print(f"❌ EasyOCR library not available: {e}")
        return False
    except Exception as e:
        print(f"⚠️  OCR initialization warning: {e}")
        return False

def main():
    print("AI Services Model Loading Test")
    print("================================\n")
    
    # Check PyTorch
    print(f"PyTorch version: {torch.__version__}")
    print(f"CUDA available: {torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(f"CUDA device: {torch.cuda.get_device_name(0)}")
    
    # Test each component
    sam_ok = test_sam_loading()
    yolo_ok = test_yolo_loading()
    ocr_ok = test_ocr()
    
    # Summary
    print("\n" + "="*50)
    print("TEST SUMMARY")
    print("="*50)
    print(f"SAM Model:  {'✅ READY' if sam_ok else '❌ NOT READY'}")
    print(f"YOLO Model: {'✅ READY' if yolo_ok else '❌ NOT READY'}")
    print(f"OCR:        {'✅ READY' if ocr_ok else '⚠️  LIMITED'}")
    
    if sam_ok and yolo_ok:
        print("\n🎉 All critical models are ready for AI processing!")
        return 0
    else:
        print("\n⚠️  Some models are not ready. The system will use fallback methods.")
        return 1

if __name__ == "__main__":
    sys.exit(main())