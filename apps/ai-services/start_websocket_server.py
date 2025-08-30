#!/usr/bin/env python3
"""
Startup script for AI WebSocket Server
"""

import os
import sys
import logging
import argparse

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

def main():
    """Main entry point with command line arguments"""
    parser = argparse.ArgumentParser(description='Start AI WebSocket Server')
    
    parser.add_argument(
        '--host',
        default=os.getenv('WEBSOCKET_HOST', 'localhost'),
        help='WebSocket server host (default: localhost)'
    )
    
    parser.add_argument(
        '--port',
        type=int,
        default=int(os.getenv('WEBSOCKET_PORT', 8765)),
        help='WebSocket server port (default: 8765)'
    )
    
    parser.add_argument(
        '--log-level',
        choices=['DEBUG', 'INFO', 'WARNING', 'ERROR'],
        default='INFO',
        help='Logging level (default: INFO)'
    )

    args = parser.parse_args()

    # Set logging level
    logging.getLogger().setLevel(getattr(logging, args.log_level))

    # Import and start server
    try:
        from websocket_server import WebSocketAIServer
        
        logger.info(f"Starting AI WebSocket Server on {args.host}:{args.port}")
        logger.info(f"Log level: {args.log_level}")
        
        server = WebSocketAIServer(args.host, args.port)
        
        import asyncio
        asyncio.run(server.start_server())
        
    except ImportError as e:
        logger.error(f"Failed to import WebSocket server: {e}")
        logger.error("Make sure all dependencies are installed: pip install -r requirements.txt")
        sys.exit(1)
    except KeyboardInterrupt:
        logger.info("Received shutdown signal")
    except Exception as e:
        logger.error(f"Server error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()