# AI Models Setup Guide

## Quick Start

Run the automated setup script:
```bash
cd apps/ai-services
python scripts/download_models.py
```

This will:
1. Check GPU availability
2. Download SAM (Segment Anything Model)
3. Download YOLO object detection model
4. Set up OCR dependencies

## Manual Model Download

### Option 1: Minimal Setup (Fastest)
Download only the essential small models:
```bash
cd apps/ai-services/models

# Download SAM Base model (375MB)
wget https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth -O sam_vit_h.pth

# YOLOv8 will auto-download on first use
```

### Option 2: Full Setup (Best Accuracy)
Download larger, more accurate models:
```bash
cd apps/ai-services/models

# Download SAM Huge model (2.4GB) 
wget https://dl.fbaipublicfiles.com/segment_anything/sam_vit_h_4b8939.pth -O sam_vit_h.pth

# YOLOv8x will auto-download on first use
```

## Model Files

After setup, you should have these files in `apps/ai-services/models/`:
- `sam_vit_h.pth` - Segment Anything Model weights
- `yolov8x-custom.pt` - YOLO object detection (or symlink to yolov8x.pt)

## OCR Setup

### Ubuntu/Debian
```bash
sudo apt-get install tesseract-ocr tesseract-ocr-dan
```

### macOS
```bash
brew install tesseract tesseract-lang
```

### Windows
Download installer from: https://github.com/UB-Mannheim/tesseract/wiki

## Verify Installation

Test the AI pipeline:
```bash
cd apps/ai-services
python -c "from src.processors.sam_processor import SAMProcessor; print('SAM OK')"
python -c "from src.processors.yolo_processor import YOLOProcessor; print('YOLO OK')"
python -c "from src.processors.ocr_processor import OCRProcessor; print('OCR OK')"
```

## GPU Support

For faster processing, ensure CUDA is installed:
```bash
python -c "import torch; print(f'GPU Available: {torch.cuda.is_available()}')"
```

## Fallback Mode

The system works without models by using placeholder processing:
- Placeholder segmentation instead of SAM
- Basic object detection instead of YOLO
- Tesseract OCR fallback if EasyOCR unavailable

This allows development and testing without downloading large model files.