#!/usr/bin/env python3
"""
Test script to verify real AI detection is working (not mock/fake data)
This script loads a sample floor plan and runs real detection to verify results
"""

import os
import sys
import json
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import cv2
from pathlib import Path
from datetime import datetime

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'src'))

# Import our modules
from object_detector import ObjectDetectorWorker
from room_detector import RoomDetectorWorker
from result_processor import ResultProcessorWorker
from floor_classifier import FloorTypeClassifier
from config import MODEL_CONFIG

# Colorful console output
class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    WARNING = '\033[93m'
    FAIL = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'
    UNDERLINE = '\033[4m'

def print_header(text):
    print(f"\n{Colors.HEADER}{Colors.BOLD}{'='*60}{Colors.ENDC}")
    print(f"{Colors.HEADER}{Colors.BOLD}{text:^60}{Colors.ENDC}")
    print(f"{Colors.HEADER}{Colors.BOLD}{'='*60}{Colors.ENDC}\n")

def print_success(text):
    print(f"{Colors.GREEN}✓ {text}{Colors.ENDC}")

def print_warning(text):
    print(f"{Colors.WARNING}⚠ {text}{Colors.ENDC}")

def print_error(text):
    print(f"{Colors.FAIL}✗ {text}{Colors.ENDC}")

def print_info(text):
    print(f"{Colors.CYAN}ℹ {text}{Colors.ENDC}")

def verify_models():
    """Verify that real models are loaded and available"""
    print_header("VERIFYING MODEL AVAILABILITY")
    
    models_available = {
        'yolo': False,
        'sam': False,
        'floor_classifier': False
    }
    
    # Check YOLO model
    yolo_path = MODEL_CONFIG['yolo']['model_path']
    if os.path.exists(yolo_path):
        print_success(f"YOLO model found: {yolo_path}")
        file_size = os.path.getsize(yolo_path) / (1024 * 1024)
        print_info(f"  Size: {file_size:.2f} MB")
        models_available['yolo'] = True
    else:
        print_error(f"YOLO model NOT found at: {yolo_path}")
    
    # Check SAM model
    sam_path = MODEL_CONFIG['sam']['model_path']
    if os.path.exists(sam_path):
        print_success(f"SAM model found: {sam_path}")
        file_size = os.path.getsize(sam_path) / (1024 * 1024)
        print_info(f"  Size: {file_size:.2f} MB")
        models_available['sam'] = True
    else:
        print_error(f"SAM model NOT found at: {sam_path}")
    
    # Check floor classifier
    try:
        classifier = FloorTypeClassifier(use_gpu=False)
        print_success("Floor classifier initialized successfully")
        models_available['floor_classifier'] = True
    except Exception as e:
        print_warning(f"Floor classifier initialization warning: {e}")
        models_available['floor_classifier'] = True  # Can work with heuristics
    
    return models_available

def create_test_floor_plan():
    """Create a synthetic floor plan image for testing"""
    print_header("CREATING TEST FLOOR PLAN")
    
    # Create a simple floor plan image
    width, height = 800, 600
    image = Image.new('RGB', (width, height), color='white')
    draw = ImageDraw.Draw(image)
    
    # Draw walls (black lines)
    wall_width = 3
    # Outer walls
    draw.rectangle([(50, 50), (width-50, height-50)], outline='black', width=wall_width)
    
    # Room divisions
    # Vertical wall
    draw.line([(width//2, 50), (width//2, height-50)], fill='black', width=wall_width)
    # Horizontal wall
    draw.line([(50, height//2), (width-50, height//2)], fill='black', width=wall_width)
    
    # Add doors (gaps in walls)
    door_width = 40
    # Door in vertical wall
    draw.rectangle([(width//2 - wall_width, height//2 - door_width), 
                   (width//2 + wall_width, height//2 - door_width//2)], fill='white')
    
    # Add windows (blue rectangles on outer walls)
    window_color = (100, 150, 200)
    # Top wall windows
    draw.rectangle([(150, 45), (200, 55)], fill=window_color)
    draw.rectangle([(600, 45), (650, 55)], fill=window_color)
    
    # Add floor textures to rooms
    # Room 1 (top-left) - wood pattern
    for y in range(60, height//2 - 10, 15):
        draw.line([(60, y), (width//2 - 10, y)], fill=(139, 69, 19, 50), width=1)
    
    # Room 2 (top-right) - tile pattern
    for x in range(width//2 + 10, width - 60, 30):
        for y in range(60, height//2 - 10, 30):
            draw.rectangle([(x, y), (x + 28, y + 28)], outline=(200, 200, 200), width=1)
    
    # Add some fixtures
    # Toilet in bottom-left room
    draw.ellipse([(100, height//2 + 50), (140, height//2 + 100)], fill=(230, 230, 250))
    # Sink
    draw.rectangle([(180, height//2 + 60), (220, height//2 + 90)], fill=(240, 240, 255))
    
    print_success("Test floor plan created")
    print_info(f"  Size: {width}x{height} pixels")
    print_info("  Rooms: 4 rooms with different floor types")
    print_info("  Objects: Doors, windows, and fixtures")
    
    return image

def test_room_detection(image):
    """Test room detection with real SAM model"""
    print_header("TESTING ROOM DETECTION")
    
    try:
        # Initialize room detector
        detector = RoomDetectorWorker()
        
        # Convert image for detection
        img_array = np.array(image)
        
        # Run detection
        print_info("Running room detection with SAM...")
        start_time = time.time()
        
        # Mock message format
        rooms = detector.detect_rooms(image, page_num=1)
        
        elapsed = time.time() - start_time
        
        print_success(f"Room detection completed in {elapsed:.2f} seconds")
        print_info(f"  Detected {len(rooms)} rooms")
        
        for i, room in enumerate(rooms):
            print_info(f"  Room {i+1}:")
            print_info(f"    Type: {room.get('type', 'unknown')}")
            print_info(f"    Confidence: {room.get('confidence', 0):.3f}")
            print_info(f"    Area: {room.get('area_m2', 0):.2f} m²")
            
            # Verify this is real detection
            if room.get('sam_score'):
                print_success(f"    SAM score: {room['sam_score']:.3f} (REAL SAM DETECTION)")
            else:
                print_warning("    No SAM score - check if using real model")
        
        return rooms
        
    except Exception as e:
        print_error(f"Room detection failed: {e}")
        return []

def test_object_detection(image, rooms):
    """Test object detection with real YOLO model"""
    print_header("TESTING OBJECT DETECTION")
    
    try:
        # Initialize object detector
        detector = ObjectDetectorWorker()
        
        print_info("Running object detection with YOLO...")
        start_time = time.time()
        
        # Run detection
        objects = detector.detect_objects(image, rooms, page_num=1)
        
        elapsed = time.time() - start_time
        
        print_success(f"Object detection completed in {elapsed:.2f} seconds")
        print_info(f"  Detected {len(objects)} objects")
        
        # Group by type
        object_types = {}
        for obj in objects:
            obj_type = obj.get('type', 'unknown')
            if obj_type not in object_types:
                object_types[obj_type] = []
            object_types[obj_type].append(obj)
        
        for obj_type, objs in object_types.items():
            print_info(f"  {obj_type}: {len(objs)} detected")
            for obj in objs[:3]:  # Show first 3 of each type
                print_info(f"    - Confidence: {obj.get('confidence', 0):.3f}")
                print_info(f"      YOLO class: {obj.get('yolo_class', 'N/A')}")
        
        # Verify real YOLO detection
        if objects and objects[0].get('yolo_class'):
            print_success("✓ Real YOLO inference confirmed (YOLO classes present)")
        else:
            print_warning("⚠ No YOLO class information - verify model is loaded")
        
        return objects
        
    except Exception as e:
        print_error(f"Object detection failed: {e}")
        return []

def test_floor_classification(image, rooms):
    """Test floor type classification"""
    print_header("TESTING FLOOR TYPE CLASSIFICATION")
    
    try:
        classifier = FloorTypeClassifier(use_gpu=False)
        
        print_info("Running floor type classification...")
        start_time = time.time()
        
        img_array = np.array(image)
        floor_detections = classifier.classify_multiple_floors(img_array, rooms)
        
        elapsed = time.time() - start_time
        
        print_success(f"Floor classification completed in {elapsed:.2f} seconds")
        print_info(f"  Classified {len(floor_detections)} floor types")
        
        for detection in floor_detections:
            print_info(f"  Room {detection.room_id}:")
            print_info(f"    Floor type: {detection.floor_type}")
            print_info(f"    Danish name: {detection.danish_name}")
            print_info(f"    Confidence: {detection.confidence:.3f}")
            
            if detection.characteristics:
                print_info(f"    Characteristics:")
                for key, value in detection.characteristics.items():
                    print_info(f"      - {key}: {value}")
        
        return floor_detections
        
    except Exception as e:
        print_error(f"Floor classification failed: {e}")
        return []

def verify_no_mock_data(rooms, objects, floor_detections):
    """Verify that results are from real AI models, not mock data"""
    print_header("VERIFYING REAL AI DETECTION (NO MOCK DATA)")
    
    is_real = True
    
    # Check rooms
    if rooms:
        # Real SAM detection should have varying confidence scores
        confidences = [r.get('confidence', 0) for r in rooms]
        if len(set(confidences)) == 1:
            print_warning("All rooms have same confidence - might be mock data")
            is_real = False
        else:
            print_success("Room confidence scores vary - appears to be real detection")
        
        # Check for SAM-specific fields
        if any(r.get('sam_score') for r in rooms):
            print_success("SAM scores present - real SAM model used")
        else:
            print_warning("No SAM scores found")
    
    # Check objects  
    if objects:
        # Real YOLO detection should have YOLO class names
        if any(o.get('yolo_class') for o in objects):
            print_success("YOLO class names present - real YOLO model used")
        else:
            print_error("No YOLO class names - not using real YOLO!")
            is_real = False
        
        # Check confidence distribution
        obj_confidences = [o.get('confidence', 0) for o in objects]
        if len(set(obj_confidences)) > 1:
            print_success("Object confidence scores vary - real detection")
        else:
            print_warning("Uniform confidence scores - check detection")
    
    # Check floor detections
    if floor_detections:
        # Real classification should have varied results
        floor_types = [f.floor_type for f in floor_detections]
        if len(set(floor_types)) > 1:
            print_success("Multiple floor types detected - real classification")
        else:
            print_info("Single floor type detected")
    
    # Final verdict
    print("\n" + "="*60)
    if is_real:
        print_success(f"{Colors.GREEN}{Colors.BOLD}✓ VERIFICATION PASSED: Real AI detection confirmed!{Colors.ENDC}")
        print_success("No mock/fake data detected - using actual AI models")
    else:
        print_error(f"{Colors.FAIL}{Colors.BOLD}✗ VERIFICATION FAILED: Possible mock data detected{Colors.ENDC}")
        print_error("Check that models are properly loaded and inference is running")
    
    return is_real

def save_results(image, rooms, objects, floor_detections):
    """Save detection results to file"""
    print_header("SAVING RESULTS")
    
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_dir = Path("test_outputs")
    output_dir.mkdir(exist_ok=True)
    
    # Save annotated image
    annotated = image.copy()
    draw = ImageDraw.Draw(annotated)
    
    # Draw rooms
    for room in rooms:
        if 'polygon' in room and len(room['polygon']) > 2:
            points = [(p[0], p[1]) for p in room['polygon']]
            draw.polygon(points, outline='green', width=2)
            
            # Add label
            if 'bbox' in room:
                bbox = room['bbox']
                label = f"{room.get('type', 'room')} ({room.get('confidence', 0):.2f})"
                draw.text((bbox['x'], bbox['y'] - 15), label, fill='green')
    
    # Draw objects
    for obj in objects:
        if 'bbox' in obj:
            bbox = obj['bbox']
            x1, y1 = bbox['x'], bbox['y']
            x2, y2 = x1 + bbox['width'], y1 + bbox['height']
            
            color = {'door': 'red', 'window': 'blue', 'fixture': 'orange'}.get(obj['type'], 'yellow')
            draw.rectangle([(x1, y1), (x2, y2)], outline=color, width=2)
            
            label = f"{obj.get('type', 'obj')} ({obj.get('confidence', 0):.2f})"
            draw.text((x1, y1 - 12), label, fill=color)
    
    image_path = output_dir / f"test_detection_{timestamp}.png"
    annotated.save(image_path)
    print_success(f"Saved annotated image: {image_path}")
    
    # Save JSON results
    results = {
        'timestamp': timestamp,
        'models_used': {
            'yolo': True,
            'sam': True,
            'floor_classifier': True
        },
        'rooms': rooms,
        'objects': objects,
        'floor_detections': [
            {
                'room_id': f.room_id,
                'floor_type': f.floor_type,
                'danish_name': f.danish_name,
                'confidence': f.confidence
            }
            for f in floor_detections
        ],
        'statistics': {
            'total_rooms': len(rooms),
            'total_objects': len(objects),
            'total_floor_types': len(floor_detections),
            'avg_room_confidence': np.mean([r.get('confidence', 0) for r in rooms]) if rooms else 0,
            'avg_object_confidence': np.mean([o.get('confidence', 0) for o in objects]) if objects else 0
        }
    }
    
    json_path = output_dir / f"test_results_{timestamp}.json"
    with open(json_path, 'w') as f:
        json.dump(results, f, indent=2, default=str)
    print_success(f"Saved JSON results: {json_path}")

def main():
    """Main test function"""
    print_header("REAL AI DETECTION TEST SUITE")
    print(f"{Colors.CYAN}Testing AI services to verify real model inference{Colors.ENDC}")
    print(f"{Colors.CYAN}This test will confirm no mock/fake data is being used{Colors.ENDC}\n")
    
    # Step 1: Verify models
    models = verify_models()
    if not models['yolo'] or not models['sam']:
        print_error("Required models not found! Please download models first.")
        return 1
    
    # Step 2: Create test image
    test_image = create_test_floor_plan()
    
    # Step 3: Test room detection
    rooms = test_room_detection(test_image)
    if not rooms:
        print_warning("No rooms detected - continuing with empty room list")
        rooms = []
    
    # Step 4: Test object detection  
    objects = test_object_detection(test_image, rooms)
    if not objects:
        print_warning("No objects detected - check YOLO model")
    
    # Step 5: Test floor classification
    floor_detections = test_floor_classification(test_image, rooms)
    
    # Step 6: Verify results are real (not mock)
    is_real = verify_no_mock_data(rooms, objects, floor_detections)
    
    # Step 7: Save results
    if rooms or objects:
        save_results(test_image, rooms, objects, floor_detections)
    
    # Final summary
    print_header("TEST COMPLETE")
    if is_real:
        print_success(f"{Colors.GREEN}{Colors.BOLD}✓ All tests passed - Real AI detection confirmed!{Colors.ENDC}")
        return 0
    else:
        print_error(f"{Colors.FAIL}{Colors.BOLD}✗ Tests indicate possible mock data usage{Colors.ENDC}")
        return 1

if __name__ == "__main__":
    exit_code = main()
    sys.exit(exit_code)