#!/usr/bin/env python3
"""
WebSocket Server for Real-time AI Processing Updates
Handles connections from floor plan editor clients and broadcasts AI detection results
"""

import asyncio
import json
import logging
import os
import sys
from typing import Dict, Set, Any, Optional
from datetime import datetime, timezone
import websockets
from websockets.server import WebSocketServerProtocol
import pika
import threading
from dataclasses import dataclass
from enum import Enum

# Add src directory to path
sys.path.append(os.path.join(os.path.dirname(__file__), 'src'))

# Import config
try:
    from config import RABBITMQ_CONFIG, API_CONFIG
except ImportError:
    # Fallback config
    RABBITMQ_CONFIG = {
        'host': os.getenv('RABBITMQ_HOST', 'localhost'),
        'port': int(os.getenv('RABBITMQ_PORT', 5672)),
        'username': os.getenv('RABBITMQ_USER', 'guest'),
        'password': os.getenv('RABBITMQ_PASSWORD', 'guest'),
        'vhost': os.getenv('RABBITMQ_VHOST', '/'),
        'queues': {
            'processing_complete': 'processing.complete',
            'progress_updates': 'processing.progress'
        }
    }
    API_CONFIG = {
        'base_url': os.getenv('API_URL', 'http://localhost:3001'),
        'service_token': os.getenv('API_SERVICE_TOKEN', 'ai-service-internal-token')
    }

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

class MessageType(Enum):
    """WebSocket message types"""
    SUBSCRIBE = "subscribe"
    UNSUBSCRIBE = "unsubscribe"
    ROOM_DETECTION = "room_detection"
    OBJECT_DETECTION = "object_detection" 
    PROCESSING_PROGRESS = "processing_progress"
    PROCESSING_COMPLETE = "processing_complete"
    ERROR = "error"
    ROOM_BOUNDARY_EDIT = "room_boundary_edit"
    MEASUREMENT_UPDATE = "measurement_update"

@dataclass
class ClientConnection:
    """Represents a connected WebSocket client"""
    websocket: WebSocketServerProtocol
    document_ids: Set[str]
    project_ids: Set[str]
    client_id: str
    connected_at: datetime

class WebSocketAIServer:
    """WebSocket server for real-time AI processing updates"""
    
    def __init__(self, host: str = "localhost", port: int = 8765):
        self.host = host
        self.port = port
        self.clients: Dict[str, ClientConnection] = {}
        self.document_subscribers: Dict[str, Set[str]] = {}  # document_id -> set of client_ids
        self.project_subscribers: Dict[str, Set[str]] = {}   # project_id -> set of client_ids
        
        # RabbitMQ connection
        self.rabbitmq_connection = None
        self.rabbitmq_channel = None
        self.rabbitmq_thread = None
        
        # Server state
        self.running = False
        
    async def start_server(self):
        """Start the WebSocket server"""
        logger.info(f"Starting WebSocket AI server on {self.host}:{self.port}")
        
        # Start RabbitMQ consumer in background thread
        self.start_rabbitmq_consumer()
        
        # Start WebSocket server
        self.running = True
        async with websockets.serve(
            self.handle_client,
            self.host,
            self.port,
            ping_interval=30,
            ping_timeout=10
        ):
            logger.info(f"WebSocket server running on ws://{self.host}:{self.port}")
            # Keep server running
            await asyncio.Future()  # Run forever
    
    def start_rabbitmq_consumer(self):
        """Start RabbitMQ consumer in background thread"""
        def run_consumer():
            try:
                # Setup RabbitMQ connection
                credentials = pika.PlainCredentials(
                    RABBITMQ_CONFIG['username'],
                    RABBITMQ_CONFIG['password']
                )
                
                parameters = pika.ConnectionParameters(
                    host=RABBITMQ_CONFIG['host'],
                    port=RABBITMQ_CONFIG['port'],
                    virtual_host=RABBITMQ_CONFIG['vhost'],
                    credentials=credentials,
                    heartbeat=600,
                    blocked_connection_timeout=300
                )
                
                self.rabbitmq_connection = pika.BlockingConnection(parameters)
                self.rabbitmq_channel = self.rabbitmq_connection.channel()
                
                # Declare queues
                for queue_name in RABBITMQ_CONFIG['queues'].values():
                    self.rabbitmq_channel.queue_declare(queue=queue_name, durable=True)
                
                # Set up consumers
                self.rabbitmq_channel.basic_consume(
                    queue=RABBITMQ_CONFIG['queues']['processing_complete'],
                    on_message_callback=self.on_processing_complete,
                    auto_ack=True
                )
                
                self.rabbitmq_channel.basic_consume(
                    queue=RABBITMQ_CONFIG['queues']['progress_updates'],
                    on_message_callback=self.on_progress_update,
                    auto_ack=True
                )
                
                logger.info("RabbitMQ consumer started, waiting for messages...")
                self.rabbitmq_channel.start_consuming()
                
            except Exception as e:
                logger.error(f"RabbitMQ consumer error: {e}")
        
        self.rabbitmq_thread = threading.Thread(target=run_consumer, daemon=True)
        self.rabbitmq_thread.start()
    
    def on_processing_complete(self, channel, method, properties, body):
        """Handle processing complete messages from AI pipeline"""
        try:
            message = json.loads(body)
            document_id = message.get('documentId')
            project_id = message.get('projectId')
            
            logger.info(f"Processing complete for document {document_id}")
            
            # Extract room detections
            rooms = message.get('rooms', [])
            objects = message.get('objects', [])
            
            # Send room detections
            if rooms:
                asyncio.create_task(self.broadcast_room_detections(
                    document_id, project_id, rooms
                ))
            
            # Send object detections
            if objects:
                asyncio.create_task(self.broadcast_object_detections(
                    document_id, project_id, objects
                ))
            
            # Send processing complete notification
            asyncio.create_task(self.broadcast_processing_complete(
                document_id, project_id, message
            ))
            
        except Exception as e:
            logger.error(f"Error handling processing complete message: {e}")
    
    def on_progress_update(self, channel, method, properties, body):
        """Handle progress update messages from AI pipeline"""
        try:
            message = json.loads(body)
            document_id = message.get('documentId')
            project_id = message.get('projectId')
            
            logger.debug(f"Progress update for document {document_id}")
            
            # Broadcast progress update
            asyncio.create_task(self.broadcast_progress_update(
                document_id, project_id, message
            ))
            
        except Exception as e:
            logger.error(f"Error handling progress update message: {e}")
    
    async def handle_client(self, websocket: WebSocketServerProtocol, path: str):
        """Handle new WebSocket client connection"""
        client_id = f"client_{datetime.now().timestamp()}_{id(websocket)}"
        
        client = ClientConnection(
            websocket=websocket,
            document_ids=set(),
            project_ids=set(),
            client_id=client_id,
            connected_at=datetime.now(timezone.utc)
        )
        
        self.clients[client_id] = client
        logger.info(f"Client {client_id} connected from {websocket.remote_address}")
        
        try:
            # Send welcome message
            await self.send_message(client, {
                "type": "connection_established",
                "clientId": client_id,
                "timestamp": datetime.now(timezone.utc).isoformat()
            })
            
            # Handle incoming messages
            async for message in websocket:
                await self.handle_message(client, message)
                
        except websockets.exceptions.ConnectionClosed:
            logger.info(f"Client {client_id} disconnected")
        except Exception as e:
            logger.error(f"Error handling client {client_id}: {e}")
        finally:
            # Clean up client
            await self.disconnect_client(client)
    
    async def handle_message(self, client: ClientConnection, raw_message: str):
        """Handle incoming message from client"""
        try:
            message = json.loads(raw_message)
            message_type = message.get('type')
            
            if message_type == MessageType.SUBSCRIBE.value:
                await self.handle_subscribe(client, message)
            elif message_type == MessageType.UNSUBSCRIBE.value:
                await self.handle_unsubscribe(client, message)
            elif message_type == MessageType.ROOM_BOUNDARY_EDIT.value:
                await self.handle_room_boundary_edit(client, message)
            elif message_type == MessageType.MEASUREMENT_UPDATE.value:
                await self.handle_measurement_update(client, message)
            else:
                logger.warning(f"Unknown message type from {client.client_id}: {message_type}")
                
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON from client {client.client_id}: {e}")
            await self.send_error(client, "Invalid JSON format")
        except Exception as e:
            logger.error(f"Error handling message from {client.client_id}: {e}")
            await self.send_error(client, "Internal server error")
    
    async def handle_subscribe(self, client: ClientConnection, message: Dict[str, Any]):
        """Handle subscription request"""
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        
        if document_id:
            client.document_ids.add(document_id)
            if document_id not in self.document_subscribers:
                self.document_subscribers[document_id] = set()
            self.document_subscribers[document_id].add(client.client_id)
            logger.info(f"Client {client.client_id} subscribed to document {document_id}")
        
        if project_id:
            client.project_ids.add(project_id)
            if project_id not in self.project_subscribers:
                self.project_subscribers[project_id] = set()
            self.project_subscribers[project_id].add(client.client_id)
            logger.info(f"Client {client.client_id} subscribed to project {project_id}")
        
        # Send confirmation
        await self.send_message(client, {
            "type": "subscription_confirmed",
            "documentId": document_id,
            "projectId": project_id,
            "timestamp": datetime.now(timezone.utc).isoformat()
        })
    
    async def handle_unsubscribe(self, client: ClientConnection, message: Dict[str, Any]):
        """Handle unsubscription request"""
        document_id = message.get('documentId')
        project_id = message.get('projectId')
        
        if document_id and document_id in client.document_ids:
            client.document_ids.discard(document_id)
            if document_id in self.document_subscribers:
                self.document_subscribers[document_id].discard(client.client_id)
            logger.info(f"Client {client.client_id} unsubscribed from document {document_id}")
        
        if project_id and project_id in client.project_ids:
            client.project_ids.discard(project_id)
            if project_id in self.project_subscribers:
                self.project_subscribers[project_id].discard(client.client_id)
            logger.info(f"Client {client.client_id} unsubscribed from project {project_id}")
    
    async def handle_room_boundary_edit(self, client: ClientConnection, message: Dict[str, Any]):
        """Handle room boundary edit from client"""
        try:
            document_id = message.get('documentId')
            room_id = message.get('roomId')
            new_boundaries = message.get('boundaries', [])
            
            logger.info(f"Room boundary edit from {client.client_id}: document {document_id}, room {room_id}")
            
            # Broadcast to other clients subscribed to this document
            await self.broadcast_to_document_subscribers(document_id, {
                "type": MessageType.ROOM_BOUNDARY_EDIT.value,
                "documentId": document_id,
                "roomId": room_id,
                "boundaries": new_boundaries,
                "editedBy": client.client_id,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, exclude_client=client.client_id)
            
        except Exception as e:
            logger.error(f"Error handling room boundary edit: {e}")
            await self.send_error(client, "Failed to process room boundary edit")
    
    async def handle_measurement_update(self, client: ClientConnection, message: Dict[str, Any]):
        """Handle measurement update from client"""
        try:
            document_id = message.get('documentId')
            room_id = message.get('roomId')
            measurements = message.get('measurements', {})
            
            logger.info(f"Measurement update from {client.client_id}: document {document_id}, room {room_id}")
            
            # Broadcast to other clients subscribed to this document
            await self.broadcast_to_document_subscribers(document_id, {
                "type": MessageType.MEASUREMENT_UPDATE.value,
                "documentId": document_id,
                "roomId": room_id,
                "measurements": measurements,
                "editedBy": client.client_id,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, exclude_client=client.client_id)
            
        except Exception as e:
            logger.error(f"Error handling measurement update: {e}")
            await self.send_error(client, "Failed to process measurement update")
    
    async def broadcast_room_detections(self, document_id: str, project_id: str, rooms: list):
        """Broadcast room detection results"""
        message = {
            "type": MessageType.ROOM_DETECTION.value,
            "documentId": document_id,
            "projectId": project_id,
            "rooms": rooms,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Broadcast to document and project subscribers
        await self.broadcast_to_document_subscribers(document_id, message)
        if project_id:
            await self.broadcast_to_project_subscribers(project_id, message)
    
    async def broadcast_object_detections(self, document_id: str, project_id: str, objects: list):
        """Broadcast object detection results"""
        message = {
            "type": MessageType.OBJECT_DETECTION.value,
            "documentId": document_id,
            "projectId": project_id,
            "objects": objects,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Broadcast to document and project subscribers
        await self.broadcast_to_document_subscribers(document_id, message)
        if project_id:
            await self.broadcast_to_project_subscribers(project_id, message)
    
    async def broadcast_progress_update(self, document_id: str, project_id: str, progress_data: Dict[str, Any]):
        """Broadcast processing progress update"""
        message = {
            "type": MessageType.PROCESSING_PROGRESS.value,
            "documentId": document_id,
            "projectId": project_id,
            "progress": progress_data.get('progress', {}),
            "stage": progress_data.get('stage', 'unknown'),
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Broadcast to document and project subscribers
        await self.broadcast_to_document_subscribers(document_id, message)
        if project_id:
            await self.broadcast_to_project_subscribers(project_id, message)
    
    async def broadcast_processing_complete(self, document_id: str, project_id: str, result_data: Dict[str, Any]):
        """Broadcast processing complete notification"""
        message = {
            "type": MessageType.PROCESSING_COMPLETE.value,
            "documentId": document_id,
            "projectId": project_id,
            "result": {
                "status": result_data.get('status'),
                "summary": result_data.get('summary'),
                "statistics": result_data.get('statistics'),
                "confidenceMetrics": result_data.get('confidenceMetrics')
            },
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Broadcast to document and project subscribers
        await self.broadcast_to_document_subscribers(document_id, message)
        if project_id:
            await self.broadcast_to_project_subscribers(project_id, message)
    
    async def broadcast_to_document_subscribers(self, document_id: str, message: Dict[str, Any], exclude_client: Optional[str] = None):
        """Broadcast message to all clients subscribed to a document"""
        if document_id not in self.document_subscribers:
            return
        
        client_ids = self.document_subscribers[document_id].copy()
        if exclude_client:
            client_ids.discard(exclude_client)
        
        for client_id in client_ids:
            if client_id in self.clients:
                await self.send_message(self.clients[client_id], message)
    
    async def broadcast_to_project_subscribers(self, project_id: str, message: Dict[str, Any], exclude_client: Optional[str] = None):
        """Broadcast message to all clients subscribed to a project"""
        if project_id not in self.project_subscribers:
            return
        
        client_ids = self.project_subscribers[project_id].copy()
        if exclude_client:
            client_ids.discard(exclude_client)
        
        for client_id in client_ids:
            if client_id in self.clients:
                await self.send_message(self.clients[client_id], message)
    
    async def send_message(self, client: ClientConnection, message: Dict[str, Any]):
        """Send message to a specific client"""
        try:
            await client.websocket.send(json.dumps(message))
        except websockets.exceptions.ConnectionClosed:
            logger.info(f"Client {client.client_id} connection closed while sending message")
            await self.disconnect_client(client)
        except Exception as e:
            logger.error(f"Error sending message to client {client.client_id}: {e}")
    
    async def send_error(self, client: ClientConnection, error_message: str):
        """Send error message to client"""
        await self.send_message(client, {
            "type": MessageType.ERROR.value,
            "error": error_message,
            "timestamp": datetime.now(timezone.utc).isoformat()
        })
    
    async def disconnect_client(self, client: ClientConnection):
        """Clean up disconnected client"""
        client_id = client.client_id
        
        # Remove from subscribers
        for doc_id in client.document_ids:
            if doc_id in self.document_subscribers:
                self.document_subscribers[doc_id].discard(client_id)
        
        for proj_id in client.project_ids:
            if proj_id in self.project_subscribers:
                self.project_subscribers[proj_id].discard(client_id)
        
        # Remove client
        if client_id in self.clients:
            del self.clients[client_id]
        
        logger.info(f"Client {client_id} cleaned up")
    
    def stop_server(self):
        """Stop the WebSocket server"""
        self.running = False
        
        # Close RabbitMQ connection
        if self.rabbitmq_channel and self.rabbitmq_channel.is_open:
            self.rabbitmq_channel.stop_consuming()
            self.rabbitmq_channel.close()
        
        if self.rabbitmq_connection and self.rabbitmq_connection.is_open:
            self.rabbitmq_connection.close()
        
        logger.info("WebSocket server stopped")

def main():
    """Main entry point"""
    host = os.getenv('WEBSOCKET_HOST', 'localhost')
    port = int(os.getenv('WEBSOCKET_PORT', 8765))
    
    server = WebSocketAIServer(host, port)
    
    try:
        asyncio.run(server.start_server())
    except KeyboardInterrupt:
        logger.info("Received shutdown signal")
        server.stop_server()
    except Exception as e:
        logger.error(f"Server error: {e}")
        server.stop_server()

if __name__ == "__main__":
    main()