#!/usr/bin/env python3
"""
Script to download and set up AI models for OL Gulve AI Services
"""

import os
import sys
import torch
import urllib.request
from pathlib import Path
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Create models directory
MODELS_DIR = Path(__file__).parent.parent / "models"
MODELS_DIR.mkdir(exist_ok=True)

def download_file(url: str, dest_path: Path, description: str):
    """Download a file with progress reporting"""
    if dest_path.exists():
        logger.info(f"{description} already exists at {dest_path}")
        return
    
    logger.info(f"Downloading {description}...")
    logger.info(f"From: {url}")
    logger.info(f"To: {dest_path}")
    
    def download_progress(block_num, block_size, total_size):
        downloaded = block_num * block_size
        percent = min(downloaded * 100 / total_size, 100)
        sys.stdout.write(f"\rProgress: {percent:.1f}%")
        sys.stdout.flush()
    
    try:
        urllib.request.urlretrieve(url, dest_path, download_progress)
        print()  # New line after progress
        logger.info(f"Successfully downloaded {description}")
    except Exception as e:
        logger.error(f"Failed to download {description}: {e}")
        raise

def download_sam_model():
    """Download Segment Anything Model"""
    # SAM model checkpoints
    sam_models = {
        "vit_h": {
            "url": "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_h_4b8939.pth",
            "size": "2.4GB",
            "description": "SAM ViT-H (huge) model - Best accuracy"
        },
        "vit_l": {
            "url": "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_l_0b3195.pth",
            "size": "1.2GB",
            "description": "SAM ViT-L (large) model - Good balance"
        },
        "vit_b": {
            "url": "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth",
            "size": "375MB",
            "description": "SAM ViT-B (base) model - Faster, lower accuracy"
        }
    }
    
    print("\n=== SAM Model Selection ===")
    print("Available models:")
    for key, info in sam_models.items():
        print(f"  {key}: {info['description']} ({info['size']})")
    
    choice = input("\nWhich SAM model to download? (vit_h/vit_l/vit_b) [default: vit_b]: ").strip().lower()
    if not choice:
        choice = "vit_b"  # Default to smallest model
    
    if choice not in sam_models:
        logger.warning(f"Invalid choice '{choice}'. Using vit_b.")
        choice = "vit_b"
    
    model_info = sam_models[choice]
    dest_path = MODELS_DIR / f"sam_{choice}.pth"
    
    download_file(model_info["url"], dest_path, f"SAM {choice.upper()} model")
    
    # Create symlink to expected path
    expected_path = MODELS_DIR / "sam_vit_h.pth"
    if not expected_path.exists():
        try:
            expected_path.symlink_to(dest_path.name)
            logger.info(f"Created symlink: sam_vit_h.pth -> {dest_path.name}")
        except:
            # On Windows, copy instead of symlink
            import shutil
            shutil.copy2(dest_path, expected_path)
            logger.info(f"Copied model to expected path: sam_vit_h.pth")

def download_yolo_model():
    """Download or set up YOLO model"""
    print("\n=== YOLO Model Setup ===")
    print("Options:")
    print("  1. Download pretrained YOLOv8 (general object detection)")
    print("  2. Use custom floor plan model (requires training)")
    print("  3. Skip (use placeholder detection)")
    
    choice = input("\nChoice (1/2/3) [default: 1]: ").strip()
    if not choice:
        choice = "1"
    
    if choice == "1":
        # Download pretrained YOLOv8
        from ultralytics import YOLO
        
        print("Downloading YOLOv8x model...")
        model = YOLO('yolov8x.pt')  # This will download automatically
        
        # Save to our models directory
        model_path = MODELS_DIR / "yolov8x.pt"
        if not model_path.exists():
            # The model is downloaded to ~/.cache/ultralytics/
            cache_path = Path.home() / ".cache" / "ultralytics" / "yolov8x.pt"
            if cache_path.exists():
                import shutil
                shutil.copy2(cache_path, model_path)
                logger.info(f"Copied YOLOv8x to {model_path}")
        
        # Create symlink to expected custom path
        custom_path = MODELS_DIR / "yolov8x-custom.pt"
        if not custom_path.exists():
            try:
                custom_path.symlink_to(model_path.name)
                logger.info(f"Created symlink: yolov8x-custom.pt -> {model_path.name}")
            except:
                import shutil
                shutil.copy2(model_path, custom_path)
                logger.info(f"Copied model to: yolov8x-custom.pt")
                
    elif choice == "2":
        print("\nCustom floor plan model requires training on annotated floor plan data.")
        print("Please refer to the documentation for training instructions.")
        print("The system will use placeholder detection until a custom model is trained.")
    else:
        print("Skipping YOLO model download. Placeholder detection will be used.")

def setup_ocr():
    """Set up OCR dependencies"""
    print("\n=== OCR Setup ===")
    print("EasyOCR will download language models on first use.")
    print("Tesseract needs to be installed separately:")
    print("  Ubuntu/Debian: sudo apt-get install tesseract-ocr")
    print("  macOS: brew install tesseract")
    print("  Windows: Download from https://github.com/UB-Mannheim/tesseract/wiki")
    
    # Try to import and initialize EasyOCR to trigger model download
    try:
        import easyocr
        print("\nInitializing EasyOCR (this will download models on first run)...")
        reader = easyocr.Reader(['en', 'da'], gpu=torch.cuda.is_available())
        print("EasyOCR initialized successfully!")
    except Exception as e:
        logger.warning(f"EasyOCR initialization failed: {e}")
        print("EasyOCR models will be downloaded on first use.")

def check_gpu():
    """Check GPU availability"""
    print("\n=== GPU Check ===")
    if torch.cuda.is_available():
        print(f"✓ GPU available: {torch.cuda.get_device_name(0)}")
        print(f"  CUDA version: {torch.version.cuda}")
        print(f"  Number of GPUs: {torch.cuda.device_count()}")
        return True
    else:
        print("✗ No GPU detected. Models will run on CPU (slower).")
        print("  For better performance, consider using a GPU-enabled environment.")
        return False

def main():
    print("==========================================")
    print("   OL Gulve AI Services - Model Setup    ")
    print("==========================================")
    
    # Check GPU
    has_gpu = check_gpu()
    
    # Download SAM model
    try:
        download_sam_model()
    except Exception as e:
        logger.error(f"Failed to download SAM model: {e}")
        print("SAM model download failed. Placeholder segmentation will be used.")
    
    # Download/setup YOLO model
    try:
        download_yolo_model()
    except Exception as e:
        logger.error(f"Failed to setup YOLO model: {e}")
        print("YOLO model setup failed. Placeholder detection will be used.")
    
    # Setup OCR
    setup_ocr()
    
    print("\n=== Setup Complete ===")
    print(f"Models directory: {MODELS_DIR}")
    print("\nModels installed:")
    
    for model_file in MODELS_DIR.glob("*.pt*"):
        size_mb = model_file.stat().st_size / (1024 * 1024)
        print(f"  - {model_file.name} ({size_mb:.1f} MB)")
    
    if not list(MODELS_DIR.glob("*.pt*")):
        print("  No models found. Placeholder processing will be used.")
    
    print("\nYou can now start the AI services!")
    print("  cd apps/ai-services")
    print("  python src/main.py")

if __name__ == "__main__":
    main()