#!/usr/bin/env python3
"""
Test the complete AI pipeline to ensure it's not using placeholders
"""

import sys
import os
import asyncio
import json
from pathlib import Path

# Add src to path
sys.path.insert(0, 'src')

from main import create_ai_pipeline
from core.pipeline import ProcessingContext

async def test_pipeline():
    """Test the AI pipeline with a sample image"""
    
    print("="*60)
    print("AI Pipeline Integration Test")
    print("="*60)
    
    # Create the pipeline
    print("\n1. Creating AI pipeline...")
    pipeline = create_ai_pipeline()
    
    if pipeline is None:
        print("❌ Failed to create pipeline")
        return False
    
    print("✅ Pipeline created successfully")
    
    # Create a test image if needed
    test_image_path = "test_floor_plan.jpg"
    if not os.path.exists(test_image_path):
        print("\n2. Creating test image...")
        import numpy as np
        import cv2
        
        # Create a simple floor plan-like image
        img = np.ones((800, 1000, 3), dtype=np.uint8) * 255  # White background
        
        # Draw some rooms (black rectangles)
        cv2.rectangle(img, (50, 50), (400, 350), (0, 0, 0), 3)  # Room 1
        cv2.rectangle(img, (400, 50), (700, 350), (0, 0, 0), 3)  # Room 2
        cv2.rectangle(img, (50, 350), (400, 700), (0, 0, 0), 3)  # Room 3
        cv2.rectangle(img, (400, 350), (700, 700), (0, 0, 0), 3)  # Room 4
        cv2.rectangle(img, (700, 50), (950, 700), (0, 0, 0), 3)  # Room 5 (corridor)
        
        # Add some doors (gaps in walls)
        cv2.line(img, (200, 350), (250, 350), (255, 255, 255), 5)
        cv2.line(img, (550, 350), (600, 350), (255, 255, 255), 5)
        cv2.line(img, (400, 200), (400, 250), (255, 255, 255), 5)
        
        # Add some text
        cv2.putText(img, "LIVING ROOM", (150, 200), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (100, 100, 100), 2)
        cv2.putText(img, "BEDROOM", (480, 200), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (100, 100, 100), 2)
        cv2.putText(img, "KITCHEN", (180, 500), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (100, 100, 100), 2)
        cv2.putText(img, "BATHROOM", (470, 500), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (100, 100, 100), 2)
        cv2.putText(img, "HALLWAY", (780, 400), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (100, 100, 100), 2)
        
        cv2.imwrite(test_image_path, img)
        print(f"✅ Test image created: {test_image_path}")
    else:
        print(f"\n2. Using existing test image: {test_image_path}")
    
    # Process the image
    print("\n3. Processing test image through pipeline...")
    context = await pipeline.execute("test_doc_001", test_image_path)
    
    # Check results
    print("\n4. Analyzing results...")
    print(f"   Stage: {context.stage}")
    print(f"   Errors: {context.errors if context.errors else 'None'}")
    
    # Check for placeholder flags
    has_placeholder = False
    
    if 'segmentation' in context.results:
        seg_results = context.results['segmentation']
        print(f"\n   Segmentation Results:")
        print(f"   - Model: {seg_results.get('model_version', 'unknown')}")
        print(f"   - Method: {seg_results.get('method', 'unknown')}")
        print(f"   - Rooms found: {len(seg_results.get('rooms', []))}")
        print(f"   - Confidence: {seg_results.get('confidence', 0):.2f}")
        
        if 'placeholder' in str(seg_results).lower():
            has_placeholder = True
            print("   ⚠️ WARNING: Placeholder detected in segmentation!")
    
    if 'object_detection' in context.results:
        det_results = context.results['object_detection']
        print(f"\n   Object Detection Results:")
        print(f"   - Total objects: {len(det_results.get('all_detections', []))}")
        print(f"   - Doors: {len(det_results.get('doors', []))}")
        print(f"   - Windows: {len(det_results.get('windows', []))}")
        print(f"   - Room labels: {len(det_results.get('room_labels', []))}")
        
        if 'placeholder' in str(det_results).lower():
            has_placeholder = True
            print("   ⚠️ WARNING: Placeholder detected in object detection!")
    
    if 'ocr' in context.results:
        ocr_results = context.results['ocr']
        print(f"\n   OCR Results:")
        print(f"   - Text regions: {len(ocr_results.get('text_blocks', []))}")
        
        if 'placeholder' in str(ocr_results).lower():
            has_placeholder = True
            print("   ⚠️ WARNING: Placeholder detected in OCR!")
    
    # Save results
    results_file = "test_results.json"
    with open(results_file, 'w') as f:
        # Convert results to serializable format
        serializable_results = {
            'stage': str(context.stage),
            'errors': context.errors,
            'results': context.results,
            'has_placeholder': has_placeholder
        }
        json.dump(serializable_results, f, indent=2, default=str)
    print(f"\n5. Results saved to {results_file}")
    
    # Final verdict
    print("\n" + "="*60)
    if has_placeholder:
        print("❌ FAILED: Pipeline is using placeholder implementations")
        print("   The system is not using real AI models.")
        return False
    elif context.errors:
        print(f"⚠️ PARTIAL SUCCESS: Pipeline ran with errors: {context.errors}")
        return False
    else:
        print("✅ SUCCESS: Pipeline is using real AI models!")
        print("   No placeholders detected in the results.")
        return True

async def main():
    success = await test_pipeline()
    return 0 if success else 1

if __name__ == "__main__":
    exit_code = asyncio.run(main())
    sys.exit(exit_code)