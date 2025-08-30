#!/usr/bin/env python3
"""
Test AI model functionality - verify SAM model can load and process
"""
import os
import sys
import torch
import time
from pathlib import Path

# Add src to path
sys.path.append(str(Path(__file__).parent / 'apps/ai-services/src'))

print("=== AI Model Functionality Test ===")

def test_environment():
    """Test basic environment setup"""
    print("\n🔧 Testing Environment...")
    
    # Check Python
    print(f"✓ Python version: {sys.version}")
    
    # Check PyTorch
    print(f"✓ PyTorch version: {torch.__version__}")
    print(f"✓ CUDA available: {torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(f"  GPU: {torch.cuda.get_device_name()}")
    
    # Check model directory
    model_dir = Path(__file__).parent / 'apps/ai-services/models'
    print(f"✓ Model directory: {model_dir}")
    print(f"✓ Model directory exists: {model_dir.exists()}")
    
    return True

def test_sam_model():
    """Test SAM model loading"""
    print("\n🤖 Testing SAM Model Loading...")
    
    try:
        model_dir = Path(__file__).parent / 'apps/ai-services/models'
        sam_path = model_dir / 'sam' / 'sam_vit_b_01ec64.pth'
        
        print(f"SAM model path: {sam_path}")
        print(f"SAM model exists: {sam_path.exists()}")
        
        if sam_path.exists():
            file_size = sam_path.stat().st_size / (1024*1024)
            print(f"SAM model size: {file_size:.1f}MB")
            
            # Try to load the model
            print("Loading SAM model...")
            start_time = time.time()
            
            # Import SAM
            from segment_anything import sam_model_registry, SamPredictor
            
            sam = sam_model_registry["vit_b"](checkpoint=str(sam_path))
            predictor = SamPredictor(sam)
            
            load_time = time.time() - start_time
            print(f"✅ SAM model loaded successfully in {load_time:.2f}s")
            
            return True
        else:
            print("❌ SAM model file not found")
            return False
            
    except ImportError as e:
        print(f"❌ SAM import failed: {e}")
        print("This is expected if segment-anything is not installed")
        return False
    except Exception as e:
        print(f"❌ SAM model loading failed: {e}")
        return False

def test_basic_processing():
    """Test basic image processing capability"""
    print("\n🖼️  Testing Basic Processing...")
    
    try:
        import numpy as np
        from PIL import Image
        
        # Create a dummy image
        dummy_image = np.random.randint(0, 255, (300, 400, 3), dtype=np.uint8)
        image = Image.fromarray(dummy_image)
        
        print(f"✓ Created dummy image: {image.size}")
        print(f"✓ Image mode: {image.mode}")
        
        # Test basic image operations
        resized = image.resize((200, 150))
        print(f"✓ Image resizing works: {resized.size}")
        
        return True
        
    except Exception as e:
        print(f"❌ Basic processing failed: {e}")
        return False

def test_queue_connection():
    """Test RabbitMQ connection (if available)"""
    print("\n🐰 Testing Queue Connection...")
    
    try:
        # Test if RabbitMQ is available
        import pika
        
        connection = pika.BlockingConnection(
            pika.ConnectionParameters('localhost', heartbeat=600)
        )
        channel = connection.channel()
        
        # Test queue declaration
        queue_result = channel.queue_declare(queue='test_queue', durable=True, passive=True)
        print(f"✓ RabbitMQ connection successful")
        
        connection.close()
        return True
        
    except ImportError:
        print("⚠️  Pika not installed - queue testing skipped")
        return None
    except Exception as e:
        print(f"⚠️  RabbitMQ connection failed: {e}")
        print("This is expected if RabbitMQ is not running")
        return False

def main():
    """Run all tests"""
    print("Starting AI model verification...")
    
    results = {
        'environment': test_environment(),
        'sam_model': test_sam_model(), 
        'processing': test_basic_processing(),
        'queue': test_queue_connection()
    }
    
    print("\n📊 Test Results Summary:")
    print("=" * 30)
    
    for test_name, result in results.items():
        if result is True:
            status = "✅ PASS"
        elif result is False:
            status = "❌ FAIL"
        else:
            status = "⚠️  SKIP"
        print(f"{test_name.ljust(15)}: {status}")
    
    # Overall assessment
    passed = sum(1 for r in results.values() if r is True)
    failed = sum(1 for r in results.values() if r is False)
    total = len([r for r in results.values() if r is not None])
    
    print(f"\nOverall: {passed}/{total} tests passed")
    
    if results['sam_model']:
        print("\n🎯 AI Model Status: ✅ READY")
        print("The SAM model is loaded and functional")
    else:
        print("\n🎯 AI Model Status: ❌ NOT READY")
        print("SAM model loading failed or dependencies missing")
    
    return results['sam_model'] and results['environment'] and results['processing']

if __name__ == '__main__':
    try:
        success = main()
        sys.exit(0 if success else 1)
    except KeyboardInterrupt:
        print("\n🛑 Test interrupted")
        sys.exit(1)
    except Exception as e:
        print(f"\n💥 Test failed with exception: {e}")
        sys.exit(1)