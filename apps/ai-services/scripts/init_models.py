#!/usr/bin/env python3
"""
Model Initialization Script
Downloads and initializes all required AI models for the pipeline
"""

import sys
import os
import logging

# Add src directory to path
sys.path.append(os.path.join(os.path.dirname(__file__), '..', 'src'))

from model_manager import initialize_models_on_startup


def main():
    """
    Main function to initialize models
    """
    # Set up logging
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(sys.stdout),
            logging.FileHandler('model_init.log')
        ]
    )
    
    logger = logging.getLogger(__name__)
    
    try:
        logger.info("Starting model initialization...")
        
        # Initialize all models
        manager = initialize_models_on_startup()
        
        # Print model information
        info = manager.get_model_info()
        
        print("\n" + "="*50)
        print("MODEL INITIALIZATION COMPLETE")
        print("="*50)
        print(f"Model Directory: {info['model_directory']}")
        print("\nModel Status:")
        
        all_good = True
        for model_name, model_info in info['models'].items():
            status = "✓ Ready" if model_info['exists'] else "✗ Missing"
            size_mb = model_info['size'] / (1024 * 1024) if model_info['size'] > 0 else 0
            print(f"  {model_name.upper():<12} {status:<10} ({size_mb:.1f} MB)")
            if not model_info['exists']:
                all_good = False
        
        if all_good:
            print("\n🎉 All models are ready for use!")
            return 0
        else:
            print("\n⚠️  Some models are missing. Check the logs above.")
            return 1
            
    except Exception as e:
        logger.error(f"Model initialization failed: {e}")
        print(f"\n❌ Model initialization failed: {e}")
        return 1


if __name__ == '__main__':
    exit(main())