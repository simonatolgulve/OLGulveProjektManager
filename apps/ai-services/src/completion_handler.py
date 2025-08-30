"""
Completion Handler - Handles messages from the processing.complete queue
Finalizes the AI processing pipeline and notifies the API
"""

import os
import json
import logging
from datetime import datetime
from typing import Dict, Any
import requests

from worker_manager import EnhancedWorkerManager

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='[COMPLETION] %(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# API configuration
API_CONFIG = {
    'base_url': os.getenv('API_URL', 'http://localhost:3001'),
    'service_token': os.getenv('API_SERVICE_TOKEN', 'ai-service-internal-token'),
    'timeout': 30,
    'headers': {
        'Content-Type': 'application/json',
        'User-Agent': 'AI-Services/1.0',
        'X-Service-Name': 'ai-services'
    }
}

class CompletionHandler(EnhancedWorkerManager):
    """Handles completion of AI processing pipeline"""
    
    def __init__(self):
        super().__init__(
            queue_name='processing.complete',
            worker_name='CompletionHandler',
            next_queue=None  # End of pipeline
        )
        
    def process_message(self, body: bytes, properties) -> Dict[str, Any]:
        """Process completion messages"""
        try:
            # Parse the message
            message = json.loads(body.decode('utf-8'))
            document_id = message.get('documentId')
            
            if not document_id:
                logger.error("No documentId in message")
                return {'status': 'error', 'error': 'Missing documentId'}
            
            logger.info(f"Processing completion for document {document_id}")
            
            # Extract results
            results = {
                'documentId': document_id,
                'processingId': message.get('processingId'),
                'status': 'completed',
                'completedAt': datetime.utcnow().isoformat(),
                'results': {
                    'floor_plan': message.get('floor_plan', {}),
                    'rooms': message.get('rooms', []),
                    'objects': message.get('objects', []),
                    'areas': message.get('areas', {}),
                    'confidence': message.get('confidence', {}),
                    'metadata': message.get('metadata', {})
                }
            }
            
            # Notify the API that processing is complete
            try:
                self._notify_api_completion(document_id, results)
            except Exception as e:
                logger.error(f"Failed to notify API: {e}")
                # Don't fail the message processing if API notification fails
                # The results are still saved
            
            # Log metrics
            self._log_metrics(results)
            
            logger.info(f"Successfully processed completion for document {document_id}")
            
            return results
            
        except Exception as e:
            logger.error(f"Error processing completion message: {e}")
            return {'status': 'error', 'error': str(e)}
    
    def _notify_api_completion(self, document_id: str, results: Dict[str, Any]):
        """Notify the API that processing is complete"""
        try:
            # Update document status
            url = f"{API_CONFIG['base_url']}/api/documents/{document_id}/complete"
            headers = {
                **API_CONFIG['headers'],
                'Authorization': f'Bearer {API_CONFIG["service_token"]}'
            }
            
            response = requests.post(
                url,
                json=results,
                headers=headers,
                timeout=API_CONFIG['timeout']
            )
            
            if response.status_code != 200:
                logger.warning(f"API notification returned status {response.status_code}")
            else:
                logger.info(f"Successfully notified API for document {document_id}")
                
        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to notify API: {e}")
            raise
    
    def _log_metrics(self, results: Dict[str, Any]):
        """Log processing metrics"""
        try:
            metrics = {
                'documentId': results.get('documentId'),
                'roomCount': len(results.get('results', {}).get('rooms', [])),
                'objectCount': len(results.get('results', {}).get('objects', [])),
                'processingTime': results.get('metadata', {}).get('processingTime'),
                'confidence': results.get('results', {}).get('confidence', {})
            }
            
            logger.info(f"Processing metrics: {json.dumps(metrics)}")
            
        except Exception as e:
            logger.error(f"Failed to log metrics: {e}")

def main():
    """Main entry point for the completion handler"""
    handler = CompletionHandler()
    
    logger.info("Starting Completion Handler...")
    logger.info(f"Listening on queue: processing.complete")
    logger.info(f"API URL: {API_CONFIG['base_url']}")
    
    try:
        handler.start()
    except KeyboardInterrupt:
        logger.info("Shutting down Completion Handler...")
        handler.stop()
    except Exception as e:
        logger.error(f"Fatal error in Completion Handler: {e}")
        handler.stop()
        raise

if __name__ == '__main__':
    main()