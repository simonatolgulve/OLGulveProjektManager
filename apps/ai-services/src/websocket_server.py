"""
WebSocket Server for Real-time AI Detection Updates
Provides real-time streaming of detection progress and results to connected clients
"""

import asyncio
import json
import logging
import time
from typing import Dict, Set, Any, Optional, List
from dataclasses import dataclass, asdict
from enum import Enum
import websockets
from websockets.server import WebSocketServerProtocol
import aio_pika
from redis import asyncio as aioredis

logger = logging.getLogger(__name__)


class MessageType(Enum):
    """WebSocket message types"""
    # Client -> Server
    SUBSCRIBE_DOCUMENT = 'subscribe_document'
    UNSUBSCRIBE_DOCUMENT = 'unsubscribe_document'
    REQUEST_UPDATE = 'request_update'
    UPDATE_ROOM_BOUNDARY = 'update_room_boundary'
    UPDATE_OBJECT_POSITION = 'update_object_position'
    REQUEST_REDETECTION = 'request_redetection'
    
    # Server -> Client
    DETECTION_STARTED = 'detection_started'
    ROOM_DETECTED = 'room_detected'
    OBJECT_DETECTED = 'object_detected'
    FLOOR_TYPE_DETECTED = 'floor_type_detected'
    DETECTION_PROGRESS = 'detection_progress'
    DETECTION_COMPLETE = 'detection_complete'
    DETECTION_ERROR = 'detection_error'
    CONNECTION_ESTABLISHED = 'connection_established'
    SUBSCRIPTION_CONFIRMED = 'subscription_confirmed'


@dataclass
class DetectionUpdate:
    """Detection update message structure"""
    type: MessageType
    document_id: str
    timestamp: float
    data: Dict[str, Any]
    
    def to_json(self) -> str:
        """Convert to JSON string"""
        return json.dumps({
            'type': self.type.value,
            'documentId': self.document_id,
            'timestamp': self.timestamp,
            'data': self.data
        })


@dataclass
class RoomDetection:
    """Room detection result"""
    id: str
    polygon: List[List[float]]
    area: float
    confidence: float
    floor_type: Optional[str] = None
    danish_floor_name: Optional[str] = None
    room_type: Optional[str] = None


@dataclass
class ObjectDetection:
    """Object detection result"""
    id: str
    type: str
    subtype: Optional[str]
    bbox: List[float]  # [x, y, width, height]
    confidence: float
    room_id: Optional[str] = None


class AIWebSocketServer:
    """
    WebSocket server for real-time AI detection updates
    Bridges RabbitMQ messages to WebSocket clients
    """
    
    def __init__(self, host: str = 'localhost', port: int = 8080):
        self.host = host
        self.port = port
        self.connections: Dict[str, Set[WebSocketServerProtocol]] = {}
        self.detection_cache: Dict[str, Dict[str, Any]] = {}
        self.redis_client: Optional[aioredis.Redis] = None
        self.rabbitmq_connection = None
        self.rabbitmq_channel = None
        self.server = None
        
    async def start(self):
        """Start the WebSocket server"""
        try:
            # Initialize Redis for caching
            self.redis_client = await aioredis.from_url(
                'redis://localhost',
                encoding='utf-8',
                decode_responses=True
            )
            
            # Initialize RabbitMQ connection
            await self.connect_rabbitmq()
            
            # Start WebSocket server
            self.server = await websockets.serve(
                self.handle_connection,
                self.host,
                self.port,
                ping_interval=20,
                ping_timeout=10
            )
            
            logger.info(f"WebSocket server started on ws://{self.host}:{self.port}")
            
            # Start background tasks
            asyncio.create_task(self.consume_rabbitmq_messages())
            asyncio.create_task(self.cleanup_stale_connections())
            
            # Keep server running
            await asyncio.Future()
            
        except Exception as e:
            logger.error(f"Failed to start WebSocket server: {e}")
            raise
    
    async def connect_rabbitmq(self):
        """Connect to RabbitMQ for receiving detection updates"""
        try:
            self.rabbitmq_connection = await aio_pika.connect_robust(
                "amqp://guest:guest@localhost/"
            )
            self.rabbitmq_channel = await self.rabbitmq_connection.channel()
            
            # Declare exchange for AI updates
            self.ai_exchange = await self.rabbitmq_channel.declare_exchange(
                'ai.updates',
                aio_pika.ExchangeType.TOPIC,
                durable=True
            )
            
            # Create queue for WebSocket server
            self.ws_queue = await self.rabbitmq_channel.declare_queue(
                'websocket.updates',
                durable=True
            )
            
            # Bind to relevant routing keys
            await self.ws_queue.bind(self.ai_exchange, routing_key='detection.*')
            
            logger.info("Connected to RabbitMQ for detection updates")
            
        except Exception as e:
            logger.error(f"Failed to connect to RabbitMQ: {e}")
            raise
    
    async def handle_connection(self, websocket: WebSocketServerProtocol, path: str):
        """Handle new WebSocket connection"""
        connection_id = f"{websocket.remote_address[0]}:{websocket.remote_address[1]}:{time.time()}"
        logger.info(f"New WebSocket connection: {connection_id}")
        
        try:
            # Send connection confirmation
            await websocket.send(json.dumps({
                'type': MessageType.CONNECTION_ESTABLISHED.value,
                'connectionId': connection_id,
                'timestamp': time.time()
            }))
            
            # Handle messages
            async for message in websocket:
                await self.process_message(websocket, message, connection_id)
                
        except websockets.exceptions.ConnectionClosed:
            logger.info(f"Connection closed: {connection_id}")
        except Exception as e:
            logger.error(f"Error handling connection {connection_id}: {e}")
        finally:
            await self.cleanup_connection(websocket)
    
    async def process_message(self, websocket: WebSocketServerProtocol, message: str, connection_id: str):
        """Process incoming WebSocket message"""
        try:
            data = json.loads(message)
            message_type = MessageType(data.get('type'))
            
            if message_type == MessageType.SUBSCRIBE_DOCUMENT:
                await self.subscribe_to_document(websocket, data['documentId'])
                
            elif message_type == MessageType.UNSUBSCRIBE_DOCUMENT:
                await self.unsubscribe_from_document(websocket, data['documentId'])
                
            elif message_type == MessageType.REQUEST_UPDATE:
                await self.send_current_state(websocket, data['documentId'])
                
            elif message_type == MessageType.UPDATE_ROOM_BOUNDARY:
                await self.update_room_boundary(data['documentId'], data['room'])
                
            elif message_type == MessageType.UPDATE_OBJECT_POSITION:
                await self.update_object_position(data['documentId'], data['object'])
                
            elif message_type == MessageType.REQUEST_REDETECTION:
                await self.request_redetection(data['documentId'], data.get('options', {}))
                
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON from {connection_id}: {e}")
            await websocket.send(json.dumps({
                'type': MessageType.DETECTION_ERROR.value,
                'error': 'Invalid JSON format'
            }))
        except Exception as e:
            logger.error(f"Error processing message from {connection_id}: {e}")
            await websocket.send(json.dumps({
                'type': MessageType.DETECTION_ERROR.value,
                'error': str(e)
            }))
    
    async def subscribe_to_document(self, websocket: WebSocketServerProtocol, document_id: str):
        """Subscribe a WebSocket connection to document updates"""
        if document_id not in self.connections:
            self.connections[document_id] = set()
        
        self.connections[document_id].add(websocket)
        
        # Send subscription confirmation
        await websocket.send(json.dumps({
            'type': MessageType.SUBSCRIPTION_CONFIRMED.value,
            'documentId': document_id,
            'timestamp': time.time()
        }))
        
        # Send current state if available
        await self.send_current_state(websocket, document_id)
        
        logger.info(f"WebSocket subscribed to document {document_id}")
    
    async def unsubscribe_from_document(self, websocket: WebSocketServerProtocol, document_id: str):
        """Unsubscribe a WebSocket connection from document updates"""
        if document_id in self.connections:
            self.connections[document_id].discard(websocket)
            if not self.connections[document_id]:
                del self.connections[document_id]
        
        logger.info(f"WebSocket unsubscribed from document {document_id}")
    
    async def send_current_state(self, websocket: WebSocketServerProtocol, document_id: str):
        """Send current detection state to a client"""
        # Get from cache or Redis
        state = await self.get_detection_state(document_id)
        
        if state:
            await websocket.send(json.dumps({
                'type': 'current_state',
                'documentId': document_id,
                'timestamp': time.time(),
                'data': state
            }))
    
    async def get_detection_state(self, document_id: str) -> Optional[Dict[str, Any]]:
        """Get current detection state from cache or Redis"""
        # Check memory cache first
        if document_id in self.detection_cache:
            return self.detection_cache[document_id]
        
        # Check Redis
        if self.redis_client:
            state_json = await self.redis_client.get(f"detection:state:{document_id}")
            if state_json:
                state = json.loads(state_json)
                self.detection_cache[document_id] = state
                return state
        
        return None
    
    async def broadcast_detection_update(self, document_id: str, update: DetectionUpdate):
        """Broadcast detection update to all subscribed clients"""
        if document_id not in self.connections:
            return
        
        message = update.to_json()
        
        # Send to all connected clients
        disconnected = []
        for websocket in self.connections[document_id]:
            try:
                await websocket.send(message)
            except websockets.exceptions.ConnectionClosed:
                disconnected.append(websocket)
            except Exception as e:
                logger.error(f"Error broadcasting to client: {e}")
                disconnected.append(websocket)
        
        # Clean up disconnected clients
        for websocket in disconnected:
            self.connections[document_id].discard(websocket)
    
    async def consume_rabbitmq_messages(self):
        """Consume detection updates from RabbitMQ"""
        if not self.ws_queue:
            logger.error("RabbitMQ queue not initialized")
            return
        
        async with self.ws_queue.iterator() as queue_iter:
            async for message in queue_iter:
                try:
                    async with message.process():
                        await self.handle_rabbitmq_message(message)
                except Exception as e:
                    logger.error(f"Error processing RabbitMQ message: {e}")
    
    async def handle_rabbitmq_message(self, message):
        """Handle message from RabbitMQ"""
        try:
            data = json.loads(message.body.decode())
            document_id = data.get('documentId')
            
            if not document_id:
                return
            
            # Determine message type based on routing key
            routing_key = message.routing_key
            
            if routing_key == 'detection.started':
                await self.handle_detection_started(document_id, data)
            elif routing_key == 'detection.room':
                await self.handle_room_detected(document_id, data)
            elif routing_key == 'detection.object':
                await self.handle_object_detected(document_id, data)
            elif routing_key == 'detection.floor':
                await self.handle_floor_type_detected(document_id, data)
            elif routing_key == 'detection.progress':
                await self.handle_detection_progress(document_id, data)
            elif routing_key == 'detection.complete':
                await self.handle_detection_complete(document_id, data)
            elif routing_key == 'detection.error':
                await self.handle_detection_error(document_id, data)
                
        except Exception as e:
            logger.error(f"Error handling RabbitMQ message: {e}")
    
    async def handle_detection_started(self, document_id: str, data: Dict[str, Any]):
        """Handle detection started event"""
        update = DetectionUpdate(
            type=MessageType.DETECTION_STARTED,
            document_id=document_id,
            timestamp=time.time(),
            data={
                'totalPages': data.get('totalPages', 1),
                'processingStages': ['preprocessing', 'room_detection', 'object_detection', 'floor_classification']
            }
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Initialize cache
        self.detection_cache[document_id] = {
            'status': 'processing',
            'rooms': [],
            'objects': [],
            'floor_types': {},
            'progress': 0
        }
    
    async def handle_room_detected(self, document_id: str, data: Dict[str, Any]):
        """Handle room detection event"""
        room = RoomDetection(
            id=data['room']['id'],
            polygon=data['room']['polygon'],
            area=data['room']['area'],
            confidence=data['room']['confidence'],
            room_type=data['room'].get('type')
        )
        
        update = DetectionUpdate(
            type=MessageType.ROOM_DETECTED,
            document_id=document_id,
            timestamp=time.time(),
            data={'room': asdict(room)}
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['rooms'].append(asdict(room))
    
    async def handle_object_detected(self, document_id: str, data: Dict[str, Any]):
        """Handle object detection event"""
        obj = ObjectDetection(
            id=data['object']['id'],
            type=data['object']['type'],
            subtype=data['object'].get('subtype'),
            bbox=data['object']['bbox'],
            confidence=data['object']['confidence'],
            room_id=data['object'].get('roomId')
        )
        
        update = DetectionUpdate(
            type=MessageType.OBJECT_DETECTED,
            document_id=document_id,
            timestamp=time.time(),
            data={'object': asdict(obj)}
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['objects'].append(asdict(obj))
    
    async def handle_floor_type_detected(self, document_id: str, data: Dict[str, Any]):
        """Handle floor type detection event"""
        update = DetectionUpdate(
            type=MessageType.FLOOR_TYPE_DETECTED,
            document_id=document_id,
            timestamp=time.time(),
            data={
                'roomId': data['roomId'],
                'floorType': data['floorType'],
                'danishName': data.get('danishName'),
                'confidence': data['confidence']
            }
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['floor_types'][data['roomId']] = {
                'type': data['floorType'],
                'danishName': data.get('danishName'),
                'confidence': data['confidence']
            }
    
    async def handle_detection_progress(self, document_id: str, data: Dict[str, Any]):
        """Handle detection progress update"""
        update = DetectionUpdate(
            type=MessageType.DETECTION_PROGRESS,
            document_id=document_id,
            timestamp=time.time(),
            data={
                'stage': data['stage'],
                'progress': data['progress'],
                'message': data.get('message', '')
            }
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['progress'] = data['progress']
    
    async def handle_detection_complete(self, document_id: str, data: Dict[str, Any]):
        """Handle detection completion event"""
        update = DetectionUpdate(
            type=MessageType.DETECTION_COMPLETE,
            document_id=document_id,
            timestamp=time.time(),
            data={
                'totalRooms': data.get('totalRooms', 0),
                'totalObjects': data.get('totalObjects', 0),
                'processingTime': data.get('processingTime', 0)
            }
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['status'] = 'complete'
            
        # Store in Redis for persistence
        if self.redis_client:
            await self.redis_client.setex(
                f"detection:state:{document_id}",
                3600,  # 1 hour TTL
                json.dumps(self.detection_cache.get(document_id, {}))
            )
    
    async def handle_detection_error(self, document_id: str, data: Dict[str, Any]):
        """Handle detection error event"""
        update = DetectionUpdate(
            type=MessageType.DETECTION_ERROR,
            document_id=document_id,
            timestamp=time.time(),
            data={
                'error': data.get('error', 'Unknown error'),
                'stage': data.get('stage'),
                'retryable': data.get('retryable', False)
            }
        )
        await self.broadcast_detection_update(document_id, update)
        
        # Update cache
        if document_id in self.detection_cache:
            self.detection_cache[document_id]['status'] = 'error'
            self.detection_cache[document_id]['error'] = data.get('error')
    
    async def update_room_boundary(self, document_id: str, room_data: Dict[str, Any]):
        """Handle room boundary update from client"""
        # Publish to RabbitMQ for processing
        if self.rabbitmq_channel:
            await self.rabbitmq_channel.default_exchange.publish(
                aio_pika.Message(
                    body=json.dumps({
                        'documentId': document_id,
                        'roomId': room_data['id'],
                        'polygon': room_data['polygon'],
                        'timestamp': time.time()
                    }).encode()
                ),
                routing_key='room.boundary.update'
            )
        
        # Update local cache
        if document_id in self.detection_cache:
            rooms = self.detection_cache[document_id].get('rooms', [])
            for room in rooms:
                if room['id'] == room_data['id']:
                    room['polygon'] = room_data['polygon']
                    room['area'] = self.calculate_polygon_area(room_data['polygon'])
                    break
    
    async def update_object_position(self, document_id: str, object_data: Dict[str, Any]):
        """Handle object position update from client"""
        # Publish to RabbitMQ for processing
        if self.rabbitmq_channel:
            await self.rabbitmq_channel.default_exchange.publish(
                aio_pika.Message(
                    body=json.dumps({
                        'documentId': document_id,
                        'objectId': object_data['id'],
                        'bbox': object_data['bbox'],
                        'timestamp': time.time()
                    }).encode()
                ),
                routing_key='object.position.update'
            )
        
        # Update local cache
        if document_id in self.detection_cache:
            objects = self.detection_cache[document_id].get('objects', [])
            for obj in objects:
                if obj['id'] == object_data['id']:
                    obj['bbox'] = object_data['bbox']
                    break
    
    async def request_redetection(self, document_id: str, options: Dict[str, Any]):
        """Handle redetection request from client"""
        # Publish to RabbitMQ to trigger redetection
        if self.rabbitmq_channel:
            await self.rabbitmq_channel.default_exchange.publish(
                aio_pika.Message(
                    body=json.dumps({
                        'documentId': document_id,
                        'options': options,
                        'timestamp': time.time()
                    }).encode()
                ),
                routing_key='detection.request'
            )
    
    async def cleanup_connection(self, websocket: WebSocketServerProtocol):
        """Clean up when a connection is closed"""
        # Remove from all document subscriptions
        for document_id, connections in list(self.connections.items()):
            connections.discard(websocket)
            if not connections:
                del self.connections[document_id]
    
    async def cleanup_stale_connections(self):
        """Periodically clean up stale connections"""
        while True:
            await asyncio.sleep(60)  # Check every minute
            
            for document_id, connections in list(self.connections.items()):
                stale = []
                for websocket in connections:
                    try:
                        # Send ping to check if connection is alive
                        pong_waiter = await websocket.ping()
                        await asyncio.wait_for(pong_waiter, timeout=10)
                    except (websockets.exceptions.ConnectionClosed, asyncio.TimeoutError):
                        stale.append(websocket)
                
                # Remove stale connections
                for websocket in stale:
                    connections.discard(websocket)
                
                if not connections:
                    del self.connections[document_id]
    
    def calculate_polygon_area(self, polygon: List[List[float]]) -> float:
        """Calculate area of a polygon using shoelace formula"""
        if len(polygon) < 3:
            return 0
        
        area = 0
        for i in range(len(polygon)):
            j = (i + 1) % len(polygon)
            area += polygon[i][0] * polygon[j][1]
            area -= polygon[j][0] * polygon[i][1]
        
        return abs(area) / 2
    
    async def stop(self):
        """Stop the WebSocket server"""
        if self.server:
            self.server.close()
            await self.server.wait_closed()
        
        if self.rabbitmq_connection:
            await self.rabbitmq_connection.close()
        
        if self.redis_client:
            await self.redis_client.close()
        
        logger.info("WebSocket server stopped")


async def main():
    """Main entry point"""
    server = AIWebSocketServer(host='0.0.0.0', port=8080)
    
    try:
        await server.start()
    except KeyboardInterrupt:
        logger.info("Shutting down WebSocket server...")
        await server.stop()


if __name__ == '__main__':
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
    )
    
    asyncio.run(main())