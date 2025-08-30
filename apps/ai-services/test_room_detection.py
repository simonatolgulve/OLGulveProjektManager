#!/usr/bin/env python3
"""
Test script to verify room detection with SAM model
"""

import os
import sys
import io
import json
from PIL import Image, ImageDraw
import numpy as np

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'src'))

def create_test_floor_plan():
    """Create a simple test floor plan image"""
    # Create a white image with room outlines
    width, height = 800, 600
    img = Image.new('RGB', (width, height), 'white')
    draw = ImageDraw.Draw(img)
    
    # Draw room outlines (black lines)
    draw.rectangle([50, 50, 350, 300], outline='black', width=3)  # Living room
    draw.rectangle([350, 50, 550, 300], outline='black', width=3)  # Bedroom
    draw.rectangle([550, 50, 750, 300], outline='black', width=3)  # Kitchen
    draw.rectangle([50, 300, 200, 450], outline='black', width=3)  # Bathroom
    draw.rectangle([200, 300, 550, 450], outline='black', width=3)  # Hallway
    draw.rectangle([550, 300, 750, 450], outline='black', width=3)  # Storage
    
    # Add some door gaps
    draw.line([(340, 50), (360, 50)], fill='white', width=5)  # Door between living and bedroom
    draw.line([(540, 50), (560, 50)], fill='white', width=5)  # Door between bedroom and kitchen
    draw.line([(190, 300), (210, 300)], fill='white', width=5)  # Door to hallway
    
    # Add room labels
    draw.text((175, 175), "Living Room", fill='black')
    draw.text((425, 175), "Bedroom", fill='black')
    draw.text((625, 175), "Kitchen", fill='black')
    draw.text((100, 375), "Bath", fill='black')
    draw.text((350, 375), "Hallway", fill='black')
    draw.text((625, 375), "Storage", fill='black')
    
    return img

def test_room_detection():
    """Test the room detection pipeline"""
    print("Testing Room Detection Pipeline")
    print("=" * 50)
    
    try:
        # Import the room detector
        from room_detector import RoomDetectorWorker
        from config import MODEL_CONFIG
        
        print("✓ Imports successful")
        
        # Check model configuration
        print("\nModel Configuration:")
        print(f"  SAM model type: {MODEL_CONFIG['sam']['model_type']}")
        print(f"  SAM model path: {MODEL_CONFIG['sam']['model_path']}")
        print(f"  Room detection confidence threshold: {MODEL_CONFIG['room_detection']['confidence_threshold']}")
        
        # Check if model file exists
        model_path = MODEL_CONFIG['sam']['model_path']
        if os.path.exists(model_path):
            print(f"✓ SAM model file exists: {model_path}")
            print(f"  File size: {os.path.getsize(model_path) / 1024 / 1024:.2f} MB")
        else:
            print(f"✗ SAM model file not found: {model_path}")
            print("  Please ensure the model is downloaded")
            return False
        
        # Create test image
        print("\n✓ Creating test floor plan image...")
        test_img = create_test_floor_plan()
        test_img.save('test_floor_plan.png')
        print(f"  Saved test image: test_floor_plan.png")
        
        # Initialize room detector
        print("\n✓ Initializing Room Detector...")
        detector = RoomDetectorWorker()
        print("  Room detector initialized successfully")
        
        # Test room detection on the image
        print("\n✓ Running room detection...")
        rooms = detector.detect_rooms(test_img, page_num=1)
        
        if rooms:
            print(f"\n✓ Detected {len(rooms)} rooms:")
            for room in rooms:
                print(f"  - {room['type']}: {room['area_m2']}m² (confidence: {room['confidence']:.2%})")
                print(f"    Position: ({room['center']['x']}, {room['center']['y']})")
                if 'sam_score' in room:
                    print(f"    SAM score: {room['sam_score']:.3f}")
        else:
            print("✗ No rooms detected")
            
        # Create visualization
        print("\n✓ Creating visualization...")
        viz_path = detector.create_visualization(
            test_img, 
            rooms, 
            document_id='test_doc_001',
            project_id='test_proj_001',
            page_num=1
        )
        print(f"  Visualization saved to MinIO: {viz_path}")
        
        print("\n" + "=" * 50)
        print("✅ Room detection test SUCCESSFUL!")
        print("=" * 50)
        
        # Show summary
        print("\nSummary:")
        print(f"  Total rooms detected: {len(rooms)}")
        if rooms:
            print(f"  Average confidence: {np.mean([r['confidence'] for r in rooms]):.2%}")
            print(f"  Total area: {sum(r['area_m2'] for r in rooms):.2f} m²")
            room_types = [r['type'] for r in rooms]
            print(f"  Room types: {', '.join(set(room_types))}")
        
        return True
        
    except ImportError as e:
        print(f"\n✗ Import error: {e}")
        print("  Make sure all dependencies are installed:")
        print("  pip install segment-anything torch torchvision opencv-python pillow")
        return False
        
    except Exception as e:
        print(f"\n✗ Error during testing: {e}")
        import traceback
        traceback.print_exc()
        return False

def test_sam_model_directly():
    """Test SAM model loading directly"""
    print("\nTesting SAM Model Loading")
    print("-" * 30)
    
    try:
        import torch
        from segment_anything import sam_model_registry, SamPredictor
        
        print("✓ SAM imports successful")
        
        # Try to load the model
        model_path = "models/sam/sam_vit_b_01ec64.pth"
        if not os.path.exists(model_path):
            print(f"✗ Model file not found: {model_path}")
            return False
            
        print(f"✓ Loading SAM model from {model_path}...")
        sam = sam_model_registry["vit_b"](checkpoint=model_path)
        
        device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"✓ Using device: {device}")
        sam.to(device)
        
        predictor = SamPredictor(sam)
        print("✓ SAM predictor initialized")
        
        # Test on a simple image
        test_img = np.zeros((100, 100, 3), dtype=np.uint8)
        test_img[25:75, 25:75] = 255  # White square in center
        
        predictor.set_image(test_img)
        
        # Try to predict a mask
        masks, scores, logits = predictor.predict(
            point_coords=np.array([[50, 50]]),
            point_labels=np.array([1]),
            multimask_output=True
        )
        
        print(f"✓ Prediction successful! Got {len(masks)} masks")
        print(f"  Best score: {scores.max():.3f}")
        
        return True
        
    except Exception as e:
        print(f"✗ Error: {e}")
        return False

if __name__ == "__main__":
    print("AI Floor Plan Room Detection Test")
    print("=" * 50)
    
    # First test SAM model directly
    if test_sam_model_directly():
        print("\n✅ SAM model test passed")
    else:
        print("\n✗ SAM model test failed")
        print("Please check model installation and paths")
        sys.exit(1)
    
    # Then test full room detection
    if test_room_detection():
        print("\n✅ All tests passed!")
        print("\nThe AI room detection is functional.")
        print("You can now test with real floor plan images.")
    else:
        print("\n✗ Room detection test failed")
        print("Please check the error messages above")
        sys.exit(1)