"""
Model Manager - Download and initialize AI models
Handles downloading and caching of YOLO and SAM models
"""

import os
import hashlib
import requests
import logging
from pathlib import Path
from typing import Optional, Dict, Any
from urllib.parse import urlparse

from config import MODEL_CONFIG, DOWNLOAD_CONFIG


class ModelManager:
    """
    Manages downloading, caching, and initialization of AI models
    """
    
    def __init__(self, logger: Optional[logging.Logger] = None):
        self.logger = logger or logging.getLogger(__name__)
        self.model_dir = Path(MODEL_CONFIG['model_dir'])
        self.ensure_model_directories()
    
    def ensure_model_directories(self):
        """Create model directories if they don't exist"""
        self.model_dir.mkdir(parents=True, exist_ok=True)
        (self.model_dir / 'yolo').mkdir(exist_ok=True)
        (self.model_dir / 'sam').mkdir(exist_ok=True)
        self.logger.info(f"Model directories ensured at {self.model_dir}")
    
    def download_file(self, url: str, destination: Path, expected_size: Optional[int] = None) -> bool:
        """
        Download a file with progress tracking and verification
        
        Args:
            url: URL to download from
            destination: Path to save the file
            expected_size: Expected file size for verification
            
        Returns:
            True if download successful, False otherwise
        """
        try:
            # Check if file already exists
            if destination.exists():
                if expected_size and destination.stat().st_size == expected_size:
                    self.logger.info(f"Model already exists: {destination}")
                    return True
                else:
                    self.logger.info(f"Existing model file size mismatch, re-downloading: {destination}")
            
            self.logger.info(f"Downloading {url} to {destination}")
            
            # Create destination directory
            destination.parent.mkdir(parents=True, exist_ok=True)
            
            # Download with progress
            response = requests.get(
                url, 
                stream=True, 
                timeout=DOWNLOAD_CONFIG['timeout']
            )
            response.raise_for_status()
            
            total_size = int(response.headers.get('content-length', 0))
            downloaded_size = 0
            
            with open(destination, 'wb') as f:
                for chunk in response.iter_content(chunk_size=DOWNLOAD_CONFIG['chunk_size']):
                    if chunk:
                        f.write(chunk)
                        downloaded_size += len(chunk)
                        
                        # Log progress every 10MB
                        if downloaded_size % (10 * 1024 * 1024) == 0 or downloaded_size == total_size:
                            progress = (downloaded_size / total_size * 100) if total_size > 0 else 0
                            self.logger.info(f"Download progress: {progress:.1f}% ({downloaded_size}/{total_size} bytes)")
            
            # Verify download
            if expected_size and destination.stat().st_size != expected_size:
                self.logger.error(f"Downloaded file size mismatch: expected {expected_size}, got {destination.stat().st_size}")
                destination.unlink(missing_ok=True)
                return False
            
            self.logger.info(f"Successfully downloaded {destination}")
            return True
            
        except Exception as e:
            self.logger.error(f"Error downloading {url}: {e}")
            # Clean up partial download
            if destination.exists():
                destination.unlink(missing_ok=True)
            return False
    
    def download_yolo_model(self) -> bool:
        """Download YOLO model if not present"""
        model_config = MODEL_CONFIG['yolo']
        model_path = Path(model_config['model_path'])
        download_url = model_config['download_url']
        
        return self.download_file(download_url, model_path)
    
    def download_sam_model(self) -> bool:
        """Download SAM model if not present"""
        model_config = MODEL_CONFIG['sam']
        model_path = Path(model_config['model_path'])
        download_url = model_config['download_url']
        
        # Expected file sizes for verification (approximate)
        expected_sizes = {
            'vit_b': 375042383,  # ~358MB
            'vit_l': 1249170768,  # ~1.2GB
            'vit_h': 2564550879   # ~2.4GB
        }
        
        expected_size = expected_sizes.get(model_config['model_type'])
        return self.download_file(download_url, model_path, expected_size)
    
    def initialize_models(self) -> Dict[str, bool]:
        """
        Initialize all required models
        
        Returns:
            Dictionary with model names and their initialization status
        """
        results = {}
        
        self.logger.info("Starting model initialization...")
        
        # Download YOLO model
        self.logger.info("Initializing YOLO model...")
        results['yolo'] = self.download_yolo_model()
        
        # Download SAM model
        self.logger.info("Initializing SAM model...")
        results['sam'] = self.download_sam_model()
        
        # Log results
        success_count = sum(results.values())
        total_count = len(results)
        
        if success_count == total_count:
            self.logger.info(f"All {total_count} models initialized successfully")
        else:
            self.logger.error(f"Only {success_count}/{total_count} models initialized successfully")
            for model_name, success in results.items():
                if not success:
                    self.logger.error(f"Failed to initialize {model_name} model")
        
        return results
    
    def verify_models(self) -> Dict[str, bool]:
        """
        Verify that all required models are present and accessible
        
        Returns:
            Dictionary with model names and their verification status
        """
        results = {}
        
        # Check YOLO model
        yolo_path = Path(MODEL_CONFIG['yolo']['model_path'])
        results['yolo'] = yolo_path.exists() and yolo_path.is_file()
        
        # Check SAM model
        sam_path = Path(MODEL_CONFIG['sam']['model_path'])
        results['sam'] = sam_path.exists() and sam_path.is_file()
        
        return results
    
    def get_model_info(self) -> Dict[str, Any]:
        """
        Get information about available models
        
        Returns:
            Dictionary with model information
        """
        info = {
            'model_directory': str(self.model_dir),
            'models': {}
        }
        
        # YOLO model info
        yolo_path = Path(MODEL_CONFIG['yolo']['model_path'])
        info['models']['yolo'] = {
            'path': str(yolo_path),
            'exists': yolo_path.exists(),
            'size': yolo_path.stat().st_size if yolo_path.exists() else 0,
            'config': MODEL_CONFIG['yolo']
        }
        
        # SAM model info
        sam_path = Path(MODEL_CONFIG['sam']['model_path'])
        info['models']['sam'] = {
            'path': str(sam_path),
            'exists': sam_path.exists(),
            'size': sam_path.stat().st_size if sam_path.exists() else 0,
            'config': MODEL_CONFIG['sam']
        }
        
        return info


def initialize_models_on_startup():
    """
    Initialize models on application startup
    This function should be called when the application starts
    """
    logger = logging.getLogger(__name__)
    manager = ModelManager(logger)
    
    # Verify existing models
    verification_results = manager.verify_models()
    missing_models = [name for name, exists in verification_results.items() if not exists]
    
    if missing_models:
        logger.info(f"Missing models: {missing_models}")
        # Download missing models
        initialization_results = manager.initialize_models()
        
        # Final verification
        final_verification = manager.verify_models()
        failed_models = [name for name, exists in final_verification.items() if not exists]
        
        if failed_models:
            logger.error(f"Failed to initialize models: {failed_models}")
            raise RuntimeError(f"Critical models not available: {failed_models}")
        else:
            logger.info("All models successfully initialized")
    else:
        logger.info("All required models are already available")
    
    return manager


if __name__ == '__main__':
    # Direct execution for model initialization
    logging.basicConfig(level=logging.INFO)
    try:
        manager = initialize_models_on_startup()
        print("Model initialization completed successfully")
        
        # Print model information
        info = manager.get_model_info()
        print("\nModel Information:")
        for model_name, model_info in info['models'].items():
            print(f"  {model_name.upper()}:")
            print(f"    Path: {model_info['path']}")
            print(f"    Exists: {model_info['exists']}")
            print(f"    Size: {model_info['size']} bytes")
    
    except Exception as e:
        print(f"Model initialization failed: {e}")
        exit(1)