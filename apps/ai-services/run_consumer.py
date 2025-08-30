#!/usr/bin/env python3
"""
Simple Consumer Runner
Starts the enhanced consumer for production use
"""

import os
import sys
import logging
from pathlib import Path

# Add src directory to path
sys.path.insert(0, str(Path(__file__).parent / 'src'))

from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Set up logging
logging.basicConfig(
    level=logging.INFO,
    format='[CONSUMER] %(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

def main():
    """Start the enhanced consumer"""
    logger.info("Starting AI Services Enhanced Consumer")
    
    # Ensure environment variables are set for production
    os.environ['ENABLE_CONSUMER'] = 'true'
    os.environ['USE_ENHANCED_CONSUMER'] = 'true'
    os.environ['USE_RABBITMQ'] = 'true'
    
    try:
        from consumer import ConsumerManager
        
        consumer_manager = ConsumerManager()
        consumer_manager.start()
        
    except KeyboardInterrupt:
        logger.info("Consumer stopped by user")
    except ImportError as e:
        logger.error(f"Missing dependencies: {e}")
        logger.info("Please install required packages in virtual environment")
        sys.exit(1)
    except Exception as e:
        logger.error(f"Consumer error: {e}")
        sys.exit(1)

if __name__ == '__main__':
    main()