# AI WebSocket Server for Real-time Floor Plan Updates

This WebSocket server enables real-time communication between AI processing services and the floor plan editor frontend.

## Features

- **Real-time AI Detection Updates**: Broadcasts room and object detections as they're processed
- **Live Floor Plan Editing**: Synchronized room boundary edits across multiple clients
- **Processing Progress**: Real-time updates on AI processing stages
- **Measurement Sync**: Share measurement updates between clients
- **Auto-reconnection**: Robust connection handling with automatic reconnection

## Architecture

```
┌─────────────────┐    WebSocket    ┌─────────────────┐    RabbitMQ    ┌─────────────────┐
│  Floor Plan     │ ──────────────> │  WebSocket      │ ─────────────> │  AI Processing  │
│  Editor (React) │                 │  Server         │                │  Pipeline       │
└─────────────────┘                 │  (Python)       │                └─────────────────┘
                                    └─────────────────┘
```

## Components

### 1. WebSocket Server (`websocket_server.py`)
- Handles multiple client connections
- Subscribes to RabbitMQ for AI pipeline events
- Broadcasts updates to subscribed clients
- Manages room boundary edits and measurements

### 2. Result Processor Integration
- Enhanced `ResultProcessorWorker` sends real-time updates
- WebSocket messages sent for room/object detections
- Processing complete notifications

### 3. React Hook (`useAIWebSocket.ts`)
- Manages WebSocket connection state
- Handles message parsing and state updates
- Auto-reconnection with exponential backoff
- TypeScript interfaces for all message types

### 4. Floor Plan Canvas (`FloorPlanCanvas.tsx`)
- Interactive HTML5 canvas for floor plan editing
- Real-time visualization of AI detections
- Room boundary editing with WebSocket sync
- Measurement tools with live updates

## Message Types

### Client to Server
```typescript
// Subscribe to document updates
{
  type: 'subscribe',
  documentId: string,
  projectId?: string
}

// Edit room boundaries
{
  type: 'room_boundary_edit',
  documentId: string,
  roomId: string,
  boundaries: Array<{x: number, y: number}>
}

// Update measurements
{
  type: 'measurement_update',
  documentId: string,
  roomId: string,
  measurements: Record<string, number>
}
```

### Server to Client
```typescript
// Room detection results
{
  type: 'room_detection',
  documentId: string,
  projectId?: string,
  rooms: RoomDetection[],
  timestamp: string
}

// Processing progress
{
  type: 'processing_progress',
  documentId: string,
  progress: {
    stage: string,
    percentage: number,
    currentTask?: string
  },
  timestamp: string
}

// Processing complete
{
  type: 'processing_complete',
  documentId: string,
  result: ProcessingComplete,
  timestamp: string
}
```

## Setup and Usage

### 1. Install Dependencies
```bash
cd apps/ai-services
pip install -r requirements.txt  # Includes websockets==12.0
```

### 2. Environment Configuration
Add to `.env`:
```env
# WebSocket Server Configuration
WEBSOCKET_HOST=localhost
WEBSOCKET_PORT=8765
API_URL=http://localhost:3001
API_SERVICE_TOKEN=ai-service-internal-token
```

### 3. Start WebSocket Server

#### Development
```bash
cd apps/ai-services
python start_websocket_server.py --host localhost --port 8765
```

#### Production with Make
```bash
# Start just WebSocket server
make start-websocket

# Start AI services with WebSocket
make start-ai-full
```

#### Docker
```bash
cd apps/ai-services
docker-compose up ai-websocket
```

### 4. Frontend Integration

#### React Hook Usage
```typescript
import { useAIWebSocket } from '@/hooks/useAIWebSocket';

function MyComponent() {
  const {
    isConnected,
    roomDetections,
    objectDetections,
    processingProgress,
    subscribe,
    sendRoomBoundaryEdit
  } = useAIWebSocket();

  useEffect(() => {
    subscribe('document-id', 'project-id');
  }, [subscribe]);

  // Handle room boundary changes
  const handleBoundaryEdit = (roomId: string, boundaries: Point[]) => {
    sendRoomBoundaryEdit('document-id', roomId, boundaries);
  };

  return (
    <div>
      <div>Status: {isConnected ? 'Connected' : 'Disconnected'}</div>
      <div>Rooms: {roomDetections.length}</div>
      {processingProgress && (
        <div>Processing: {processingProgress.stage} ({processingProgress.percentage}%)</div>
      )}
    </div>
  );
}
```

#### Canvas Component Usage
```typescript
import { FloorPlanCanvas } from '@/components/FloorPlan/FloorPlanCanvas';

<FloorPlanCanvas
  documentId="doc-123"
  projectId="project-456"
  backgroundImageUrl="https://example.com/floorplan.jpg"
  onRoomBoundariesChange={(roomId, boundaries) => {
    // Handle boundary changes
  }}
  onMeasurementChange={(roomId, measurements) => {
    // Handle measurement updates
  }}
/>
```

## API Integration

### Save Room Boundaries
```bash
POST /api/floor-plan/:id/boundaries
{
  "roomId": "room-123",
  "boundaries": [
    {"x": 100, "y": 200},
    {"x": 300, "y": 200},
    {"x": 300, "y": 400},
    {"x": 100, "y": 400}
  ]
}
```

### Get AI Detections
```bash
GET /api/floor-plan/:id/detections
```

### Update Measurements
```bash
PUT /api/floor-plan/:id/measurements
{
  "roomId": "room-123",
  "measurements": {
    "length": 5.2,
    "width": 3.8,
    "area": 19.76
  }
}
```

## Development

### Testing WebSocket Connection
```bash
# Test WebSocket server
python -c "
import asyncio
import websockets
import json

async def test():
    uri = 'ws://localhost:8765'
    async with websockets.connect(uri) as websocket:
        # Subscribe to document
        await websocket.send(json.dumps({
            'type': 'subscribe',
            'documentId': 'test-doc'
        }))
        
        # Listen for messages
        async for message in websocket:
            print(f'Received: {message}')
            break

asyncio.run(test())
"
```

### Debugging
- Server logs: `websocket-server.log`
- Browser DevTools Network tab for WebSocket traffic
- Set `LOG_LEVEL=DEBUG` for verbose logging

## Performance

### Scaling
- Single WebSocket server can handle ~1000 concurrent connections
- Use Redis for multi-server scaling if needed
- Consider WebSocket load balancer for production

### Optimization
- Message batching for high-frequency updates
- Compression for large room boundary data
- Selective subscriptions to reduce bandwidth

## Security

### Authentication
- Currently uses document/project ID based subscriptions
- TODO: Add JWT-based authentication
- TODO: Rate limiting per client

### Data Validation
- All incoming messages are validated
- Boundary coordinates are sanitized
- Room IDs are validated against database

## Monitoring

### Health Checks
- WebSocket server responds to connection attempts
- Docker health check verifies port availability
- RabbitMQ connection monitoring

### Metrics
- Connected clients count
- Messages per second
- Processing latency
- Error rates

## Troubleshooting

### Common Issues

1. **WebSocket connection fails**
   ```bash
   # Check if server is running
   netstat -an | grep 8765
   
   # Check logs
   tail -f websocket-server.log
   ```

2. **No real-time updates**
   ```bash
   # Verify RabbitMQ connection
   rabbitmqctl list_queues
   
   # Check AI processing is running
   ps aux | grep python
   ```

3. **Room boundaries not saving**
   ```bash
   # Check API server logs
   tail -f api.log
   
   # Verify database connection
   docker logs olgulve-postgres
   ```

### Configuration Issues
- Ensure all ports are open (8765 for WebSocket)
- Check environment variables are set correctly
- Verify RabbitMQ credentials match AI services

## Future Enhancements

- [ ] Authentication and authorization
- [ ] Message persistence for offline clients
- [ ] Collaborative cursors for multi-user editing
- [ ] Voice/video chat integration
- [ ] Advanced room shape editing tools
- [ ] 3D floor plan visualization
- [ ] Mobile app support