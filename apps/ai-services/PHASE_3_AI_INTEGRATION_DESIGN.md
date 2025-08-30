# Phase 3 AI Integration Design

## Executive Summary
This document outlines the complete architecture for integrating real AI models (YOLO v8 and SAM) for Danish floor plan analysis, replacing mock results with production-ready inference pipelines, and connecting detection results to the floor plan editor via WebSocket.

## 1. Model Integration Architecture

### 1.1 Current State Analysis
- **Mock Detection**: Currently returning hardcoded results
- **Models Available**: YOLO v8 and SAM models already downloaded in `/apps/ai-services/models/`
- **Infrastructure**: RabbitMQ message queue system in place
- **Workers**: Room detector and object detector workers implemented but using mock data

### 1.2 Target Architecture

```mermaid
graph TD
    A[PDF Upload] --> B[Preprocessor Worker]
    B --> C[Room Detector Worker<br/>SAM Model]
    C --> D[Object Detector Worker<br/>YOLO v8]
    D --> E[Floor Type Classifier<br/>Custom Danish Model]
    E --> F[Result Processor]
    F --> G[WebSocket Server]
    G --> H[Floor Plan Editor]
    
    I[Model Registry] --> C
    I --> D
    I --> E
    
    J[Confidence Scoring] --> F
    K[Coordinate Transform] --> F
```

### 1.3 Component Responsibilities

#### Model Manager Enhancement
```python
class EnhancedModelManager:
    """
    Centralized model management with Danish floor type support
    """
    
    def __init__(self):
        self.models = {
            'yolo_v8': None,
            'sam': None,
            'floor_classifier': None  # New Danish floor type model
        }
        self.model_configs = {
            'yolo_v8': {
                'path': '/app/models/yolo/yolov8n.pt',
                'confidence_threshold': 0.6,
                'classes': ['door', 'window', 'toilet', 'sink', 'bathtub']
            },
            'sam': {
                'path': '/app/models/sam/sam_vit_b_01ec64.pth',
                'model_type': 'vit_b',
                'device': 'cpu'
            },
            'floor_classifier': {
                'path': '/app/models/danish/floor_classifier.pt',
                'classes': ['parquet', 'laminate', 'vinyl', 'tile', 'carpet'],
                'confidence_threshold': 0.75
            }
        }
    
    def load_model(self, model_name: str):
        """Load model with proper error handling and fallback"""
        pass
    
    def get_predictor(self, model_name: str):
        """Get predictor instance for inference"""
        pass
```

## 2. Inference Pipeline Design

### 2.1 Processing Pipeline Flow

```python
class InferencePipeline:
    """
    Complete inference pipeline with Danish floor type detection
    """
    
    def __init__(self):
        self.model_manager = EnhancedModelManager()
        self.preprocessor = ImagePreprocessor()
        self.postprocessor = ResultPostprocessor()
        
    async def process_floor_plan(self, image_data: bytes) -> Dict:
        """
        Complete floor plan processing pipeline
        """
        # Step 1: Preprocess image
        processed_image = self.preprocessor.prepare_image(image_data)
        
        # Step 2: Room segmentation with SAM
        room_segments = await self.segment_rooms(processed_image)
        
        # Step 3: Object detection with YOLO v8
        detected_objects = await self.detect_objects(processed_image, room_segments)
        
        # Step 4: Floor type classification
        floor_types = await self.classify_floor_types(processed_image, room_segments)
        
        # Step 5: Calculate confidence scores
        confidence_scores = self.calculate_confidence(
            room_segments, detected_objects, floor_types
        )
        
        # Step 6: Post-process results
        final_results = self.postprocessor.process_results({
            'rooms': room_segments,
            'objects': detected_objects,
            'floor_types': floor_types,
            'confidence': confidence_scores
        })
        
        return final_results
    
    async def segment_rooms(self, image: np.ndarray) -> List[Dict]:
        """
        Use SAM for room segmentation
        """
        sam_predictor = self.model_manager.get_predictor('sam')
        sam_predictor.set_image(image)
        
        # Generate automatic masks
        masks = sam_predictor.generate_masks(
            points_per_side=32,
            pred_iou_thresh=0.88,
            stability_score_thresh=0.95
        )
        
        # Process masks into room polygons
        rooms = []
        for mask in masks:
            polygon = self.mask_to_polygon(mask)
            room = {
                'id': generate_room_id(),
                'polygon': polygon,
                'area': calculate_area(polygon),
                'confidence': mask['stability_score']
            }
            rooms.append(room)
        
        return rooms
    
    async def detect_objects(self, image: np.ndarray, rooms: List[Dict]) -> List[Dict]:
        """
        Use YOLO v8 for object detection
        """
        yolo_model = self.model_manager.get_predictor('yolo_v8')
        
        # Run inference
        results = yolo_model(image, conf=0.6, iou=0.45)
        
        # Process detections
        objects = []
        for detection in results[0].boxes:
            obj = {
                'id': generate_object_id(),
                'type': self.map_yolo_class(detection.cls),
                'bbox': detection.xyxy[0].tolist(),
                'confidence': float(detection.conf),
                'room_id': self.find_containing_room(detection.xyxy[0], rooms)
            }
            objects.append(obj)
        
        return objects
    
    async def classify_floor_types(self, image: np.ndarray, rooms: List[Dict]) -> Dict:
        """
        Classify floor types for Danish market
        """
        classifier = self.model_manager.get_predictor('floor_classifier')
        floor_types = {}
        
        for room in rooms:
            # Extract room region
            room_image = self.extract_room_region(image, room['polygon'])
            
            # Classify floor type
            prediction = classifier(room_image)
            floor_types[room['id']] = {
                'type': prediction['class'],
                'confidence': prediction['confidence'],
                'danish_name': self.get_danish_name(prediction['class'])
            }
        
        return floor_types
```

### 2.2 Danish Floor Type Detection

```python
class DanishFloorTypeDetector:
    """
    Specialized detector for Danish flooring materials
    """
    
    FLOOR_TYPES = {
        'parquet': {
            'danish': 'parket',
            'patterns': ['herringbone', 'chevron', 'block'],
            'features': ['wood_grain', 'geometric_pattern']
        },
        'laminate': {
            'danish': 'laminat',
            'patterns': ['plank', 'tile_look'],
            'features': ['uniform_surface', 'printed_pattern']
        },
        'vinyl': {
            'danish': 'vinyl',
            'patterns': ['luxury_plank', 'sheet'],
            'features': ['synthetic_appearance', 'waterproof']
        },
        'tile': {
            'danish': 'fliser',
            'patterns': ['ceramic', 'porcelain', 'natural_stone'],
            'features': ['grout_lines', 'hard_surface']
        },
        'carpet': {
            'danish': 'gulvtæppe',
            'patterns': ['broadloom', 'tiles'],
            'features': ['textile_texture', 'soft_appearance']
        }
    }
    
    def detect_floor_type(self, room_image: np.ndarray) -> Dict:
        """
        Detect floor type using texture analysis and ML
        """
        # Extract texture features
        texture_features = self.extract_texture_features(room_image)
        
        # Pattern detection
        pattern_features = self.detect_patterns(room_image)
        
        # Material classification
        material_prediction = self.classify_material(
            texture_features, 
            pattern_features
        )
        
        return {
            'type': material_prediction['class'],
            'confidence': material_prediction['confidence'],
            'danish_name': self.FLOOR_TYPES[material_prediction['class']]['danish'],
            'features': material_prediction['detected_features']
        }
```

## 3. WebSocket Protocol Specification

### 3.1 Protocol Design

```typescript
// WebSocket Message Types
enum MessageType {
    // Client -> Server
    SUBSCRIBE_DOCUMENT = 'subscribe_document',
    UNSUBSCRIBE_DOCUMENT = 'unsubscribe_document',
    REQUEST_UPDATE = 'request_update',
    UPDATE_ROOM_BOUNDARY = 'update_room_boundary',
    UPDATE_OBJECT_POSITION = 'update_object_position',
    
    // Server -> Client
    DETECTION_STARTED = 'detection_started',
    ROOM_DETECTED = 'room_detected',
    OBJECT_DETECTED = 'object_detected',
    FLOOR_TYPE_DETECTED = 'floor_type_detected',
    DETECTION_COMPLETE = 'detection_complete',
    ERROR = 'error'
}

// Message Payloads
interface DetectionUpdate {
    type: MessageType;
    documentId: string;
    timestamp: number;
    data: {
        stage: 'preprocessing' | 'room_detection' | 'object_detection' | 'floor_classification';
        progress: number;
        results?: any;
    };
}

interface RoomUpdate {
    type: MessageType.ROOM_DETECTED;
    documentId: string;
    room: {
        id: string;
        polygon: [number, number][];
        area: number;
        confidence: number;
        floorType?: string;
    };
}

interface ObjectUpdate {
    type: MessageType.OBJECT_DETECTED;
    documentId: string;
    object: {
        id: string;
        type: string;
        bbox: [number, number, number, number];
        confidence: number;
        roomId: string;
    };
}
```

### 3.2 WebSocket Server Implementation

```python
class AIWebSocketServer:
    """
    WebSocket server for real-time AI detection updates
    """
    
    def __init__(self):
        self.connections = {}  # documentId -> [websocket connections]
        self.detection_cache = {}  # documentId -> latest results
        
    async def handle_connection(self, websocket, path):
        """Handle new WebSocket connection"""
        try:
            async for message in websocket:
                await self.process_message(websocket, message)
        except websockets.exceptions.ConnectionClosed:
            await self.cleanup_connection(websocket)
    
    async def process_message(self, websocket, message):
        """Process incoming WebSocket message"""
        data = json.loads(message)
        
        if data['type'] == 'subscribe_document':
            await self.subscribe_to_document(websocket, data['documentId'])
        elif data['type'] == 'update_room_boundary':
            await self.update_room_boundary(data['documentId'], data['room'])
        elif data['type'] == 'update_object_position':
            await self.update_object_position(data['documentId'], data['object'])
    
    async def broadcast_detection_update(self, document_id: str, update: Dict):
        """Broadcast detection update to all subscribed clients"""
        if document_id in self.connections:
            message = json.dumps(update)
            await asyncio.gather(*[
                ws.send(message) 
                for ws in self.connections[document_id]
            ])
    
    async def stream_detection_progress(self, document_id: str, stage: str, progress: float):
        """Stream real-time detection progress"""
        update = {
            'type': 'detection_progress',
            'documentId': document_id,
            'timestamp': time.time(),
            'data': {
                'stage': stage,
                'progress': progress
            }
        }
        await self.broadcast_detection_update(document_id, update)
```

## 4. Canvas Rendering Approach

### 4.1 Coordinate Transformation System

```typescript
class CoordinateTransformer {
    private imageWidth: number;
    private imageHeight: number;
    private canvasWidth: number;
    private canvasHeight: number;
    private scale: number;
    private offsetX: number;
    private offsetY: number;
    
    constructor(imageDimensions: Dimensions, canvasDimensions: Dimensions) {
        this.calculateTransform(imageDimensions, canvasDimensions);
    }
    
    /**
     * Transform image coordinates to canvas coordinates
     */
    imageToCanvas(point: Point): Point {
        return {
            x: point.x * this.scale + this.offsetX,
            y: point.y * this.scale + this.offsetY
        };
    }
    
    /**
     * Transform canvas coordinates to image coordinates
     */
    canvasToImage(point: Point): Point {
        return {
            x: (point.x - this.offsetX) / this.scale,
            y: (point.y - this.offsetY) / this.scale
        };
    }
    
    /**
     * Transform room polygon from image to canvas coordinates
     */
    transformPolygon(polygon: Point[]): Point[] {
        return polygon.map(point => this.imageToCanvas(point));
    }
    
    /**
     * Transform bounding box from image to canvas coordinates
     */
    transformBBox(bbox: BoundingBox): BoundingBox {
        const topLeft = this.imageToCanvas({ x: bbox.x, y: bbox.y });
        const bottomRight = this.imageToCanvas({ 
            x: bbox.x + bbox.width, 
            y: bbox.y + bbox.height 
        });
        
        return {
            x: topLeft.x,
            y: topLeft.y,
            width: bottomRight.x - topLeft.x,
            height: bottomRight.y - topLeft.y
        };
    }
}
```

### 4.2 Canvas Rendering Engine

```typescript
class FloorPlanCanvas {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private transformer: CoordinateTransformer;
    private rooms: Map<string, Room>;
    private objects: Map<string, FloorObject>;
    private selectedElement: string | null;
    
    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d')!;
        this.setupEventHandlers();
    }
    
    /**
     * Render complete floor plan
     */
    render(): void {
        this.clear();
        this.renderGrid();
        this.renderRooms();
        this.renderObjects();
        this.renderMeasurements();
        this.renderSelection();
    }
    
    /**
     * Render detected rooms with confidence visualization
     */
    private renderRooms(): void {
        this.rooms.forEach(room => {
            const polygon = this.transformer.transformPolygon(room.polygon);
            
            // Set fill based on confidence
            const alpha = 0.2 + (room.confidence * 0.3);
            this.ctx.fillStyle = `rgba(100, 150, 200, ${alpha})`;
            
            // Draw room polygon
            this.ctx.beginPath();
            polygon.forEach((point, index) => {
                if (index === 0) {
                    this.ctx.moveTo(point.x, point.y);
                } else {
                    this.ctx.lineTo(point.x, point.y);
                }
            });
            this.ctx.closePath();
            this.ctx.fill();
            
            // Draw room outline
            this.ctx.strokeStyle = room.selected ? '#ff0000' : '#333333';
            this.ctx.lineWidth = room.selected ? 2 : 1;
            this.ctx.stroke();
            
            // Render floor type indicator
            if (room.floorType) {
                this.renderFloorTypePattern(room);
            }
            
            // Render room label
            this.renderRoomLabel(room);
        });
    }
    
    /**
     * Render floor type pattern overlay
     */
    private renderFloorTypePattern(room: Room): void {
        const pattern = this.getFloorPattern(room.floorType);
        if (pattern) {
            this.ctx.save();
            
            // Clip to room polygon
            const polygon = this.transformer.transformPolygon(room.polygon);
            this.ctx.beginPath();
            polygon.forEach((point, index) => {
                if (index === 0) {
                    this.ctx.moveTo(point.x, point.y);
                } else {
                    this.ctx.lineTo(point.x, point.y);
                }
            });
            this.ctx.closePath();
            this.ctx.clip();
            
            // Draw pattern
            this.ctx.fillStyle = pattern;
            this.ctx.fill();
            
            this.ctx.restore();
        }
    }
    
    /**
     * Handle interactive polygon editing
     */
    private handlePolygonEdit(room: Room, point: Point): void {
        const imagePoint = this.transformer.canvasToImage(point);
        
        // Find nearest polygon vertex
        const vertexIndex = this.findNearestVertex(room.polygon, imagePoint);
        
        if (vertexIndex !== -1) {
            // Start dragging vertex
            this.startVertexDrag(room, vertexIndex);
        } else {
            // Check if point is on edge for adding new vertex
            const edgeIndex = this.findNearestEdge(room.polygon, imagePoint);
            if (edgeIndex !== -1) {
                this.insertVertex(room, edgeIndex, imagePoint);
            }
        }
    }
}
```

### 4.3 Real-time Updates Integration

```typescript
class RealtimeFloorPlanEditor {
    private canvas: FloorPlanCanvas;
    private websocket: WebSocket;
    private updateQueue: DetectionUpdate[];
    private animationFrame: number | null;
    
    constructor(documentId: string) {
        this.connectWebSocket(documentId);
        this.startAnimationLoop();
    }
    
    /**
     * Connect to WebSocket for real-time updates
     */
    private connectWebSocket(documentId: string): void {
        this.websocket = new WebSocket(`ws://localhost:8080/detection`);
        
        this.websocket.onopen = () => {
            this.websocket.send(JSON.stringify({
                type: 'subscribe_document',
                documentId
            }));
        };
        
        this.websocket.onmessage = (event) => {
            const update = JSON.parse(event.data);
            this.handleDetectionUpdate(update);
        };
    }
    
    /**
     * Handle incoming detection updates
     */
    private handleDetectionUpdate(update: DetectionUpdate): void {
        switch (update.type) {
            case 'room_detected':
                this.animateRoomAppearance(update.data.room);
                break;
            case 'object_detected':
                this.animateObjectAppearance(update.data.object);
                break;
            case 'floor_type_detected':
                this.updateFloorType(update.data);
                break;
        }
    }
    
    /**
     * Animate room appearance with fade-in effect
     */
    private animateRoomAppearance(room: Room): void {
        const startTime = performance.now();
        const duration = 500; // ms
        
        const animate = (currentTime: number) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            room.opacity = progress;
            this.canvas.addRoom(room);
            this.canvas.render();
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };
        
        requestAnimationFrame(animate);
    }
}
```

## 5. Performance Optimization Strategies

### 5.1 Model Optimization

```python
class OptimizedInferenceEngine:
    """
    Performance-optimized inference engine
    """
    
    def __init__(self):
        self.batch_processor = BatchProcessor()
        self.cache_manager = CacheManager()
        self.model_quantizer = ModelQuantizer()
        
    def optimize_models(self):
        """
        Apply model optimization techniques
        """
        optimizations = {
            'quantization': self.apply_quantization(),
            'pruning': self.apply_pruning(),
            'onnx_conversion': self.convert_to_onnx(),
            'tensorrt': self.apply_tensorrt()
        }
        return optimizations
    
    def apply_quantization(self):
        """
        Quantize models to INT8 for faster inference
        """
        # Dynamic quantization for CPU
        quantized_model = torch.quantization.quantize_dynamic(
            self.model,
            {torch.nn.Linear, torch.nn.Conv2d},
            dtype=torch.qint8
        )
        return quantized_model
    
    def apply_pruning(self):
        """
        Prune model weights for efficiency
        """
        import torch.nn.utils.prune as prune
        
        # Structured pruning
        for module in self.model.modules():
            if isinstance(module, torch.nn.Conv2d):
                prune.l1_unstructured(module, name='weight', amount=0.2)
        
        return self.model
    
    def convert_to_onnx(self):
        """
        Convert to ONNX for cross-platform optimization
        """
        dummy_input = torch.randn(1, 3, 640, 640)
        torch.onnx.export(
            self.model,
            dummy_input,
            "optimized_model.onnx",
            opset_version=11,
            do_constant_folding=True,
            input_names=['input'],
            output_names=['output'],
            dynamic_axes={'input': {0: 'batch_size'}}
        )
```

### 5.2 Caching Strategy

```python
class InferenceCache:
    """
    Multi-level caching for inference results
    """
    
    def __init__(self):
        self.memory_cache = LRUCache(maxsize=100)
        self.redis_cache = RedisCache()
        self.disk_cache = DiskCache('/tmp/inference_cache')
        
    async def get_or_compute(self, key: str, compute_fn):
        """
        Get from cache or compute if missing
        """
        # L1: Memory cache
        result = self.memory_cache.get(key)
        if result:
            return result
        
        # L2: Redis cache
        result = await self.redis_cache.get(key)
        if result:
            self.memory_cache.set(key, result)
            return result
        
        # L3: Disk cache
        result = self.disk_cache.get(key)
        if result:
            await self.redis_cache.set(key, result)
            self.memory_cache.set(key, result)
            return result
        
        # Compute and cache
        result = await compute_fn()
        await self.cache_result(key, result)
        return result
```

### 5.3 Batch Processing

```python
class BatchInferenceProcessor:
    """
    Batch processing for improved throughput
    """
    
    def __init__(self, batch_size: int = 8):
        self.batch_size = batch_size
        self.pending_requests = asyncio.Queue()
        self.processing_task = None
        
    async def process_batch(self):
        """
        Process requests in batches
        """
        while True:
            batch = []
            
            # Collect batch
            try:
                for _ in range(self.batch_size):
                    request = await asyncio.wait_for(
                        self.pending_requests.get(),
                        timeout=0.1
                    )
                    batch.append(request)
            except asyncio.TimeoutError:
                pass
            
            if batch:
                # Process batch
                results = await self.batch_inference(batch)
                
                # Return results
                for request, result in zip(batch, results):
                    request['future'].set_result(result)
    
    async def batch_inference(self, batch: List[Dict]) -> List[Dict]:
        """
        Run batch inference
        """
        # Stack images
        images = torch.stack([req['image'] for req in batch])
        
        # Run inference
        with torch.no_grad():
            outputs = self.model(images)
        
        # Process outputs
        results = []
        for output in outputs:
            results.append(self.process_output(output))
        
        return results
```

### 5.4 Performance Monitoring

```python
class PerformanceMonitor:
    """
    Monitor and optimize inference performance
    """
    
    def __init__(self):
        self.metrics = {
            'inference_time': [],
            'preprocessing_time': [],
            'postprocessing_time': [],
            'queue_depth': [],
            'memory_usage': [],
            'gpu_utilization': []
        }
        
    def profile_inference(self, func):
        """
        Decorator to profile inference functions
        """
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            start_time = time.perf_counter()
            
            # Memory before
            memory_before = psutil.Process().memory_info().rss
            
            # Run function
            result = await func(*args, **kwargs)
            
            # Collect metrics
            elapsed = time.perf_counter() - start_time
            memory_after = psutil.Process().memory_info().rss
            
            self.metrics['inference_time'].append(elapsed)
            self.metrics['memory_usage'].append(memory_after - memory_before)
            
            # Log if slow
            if elapsed > 1.0:
                logger.warning(f"Slow inference: {elapsed:.2f}s for {func.__name__}")
            
            return result
        
        return wrapper
    
    def get_performance_report(self) -> Dict:
        """
        Generate performance report
        """
        return {
            'avg_inference_time': np.mean(self.metrics['inference_time']),
            'p95_inference_time': np.percentile(self.metrics['inference_time'], 95),
            'avg_memory_usage': np.mean(self.metrics['memory_usage']) / 1024 / 1024,  # MB
            'throughput': len(self.metrics['inference_time']) / sum(self.metrics['inference_time'])
        }
```

## 6. Integration Points

### 6.1 RabbitMQ Message Flow
```python
# Enhanced message structure for real models
{
    'documentId': 'doc_123',
    'projectId': 'proj_456',
    'stage': 'room_detection',
    'image': {
        'bucket': 'processed-images',
        'path': 'proj_456/doc_123/page_001.png',
        'dimensions': {'width': 2480, 'height': 3508}
    },
    'metadata': {
        'floor_type_detection': True,
        'confidence_threshold': 0.75,
        'enable_websocket': True
    }
}
```

### 6.2 MinIO Storage Structure
```
/models/
  /yolo/
    yolov8n.pt
    yolov8n-danish-floors.pt  # Custom trained model
  /sam/
    sam_vit_b_01ec64.pth
  /danish/
    floor_classifier.pt
    floor_texture_model.pt
    
/results/
  /{project_id}/
    /{document_id}/
      /detections/
        rooms.json
        objects.json
        floor_types.json
      /visualizations/
        annotated_page_001.png
```

### 6.3 API Endpoints
```typescript
// New endpoints for AI integration
router.post('/api/ai/detect', async (req, res) => {
    // Trigger detection pipeline
});

router.get('/api/ai/status/:documentId', async (req, res) => {
    // Get detection status
});

router.ws('/api/ai/stream/:documentId', (ws, req) => {
    // WebSocket for real-time updates
});

router.post('/api/ai/feedback', async (req, res) => {
    // Submit detection feedback for model improvement
});
```

## 7. Implementation Roadmap

### Phase 1: Model Integration (Week 1)
- [ ] Remove mock detection code
- [ ] Integrate real YOLO v8 model
- [ ] Integrate real SAM model
- [ ] Add Danish floor type classifier
- [ ] Test inference pipeline

### Phase 2: WebSocket Implementation (Week 2)
- [ ] Implement WebSocket server
- [ ] Create message protocol
- [ ] Add real-time streaming
- [ ] Connect to RabbitMQ events
- [ ] Test client connections

### Phase 3: Canvas Integration (Week 3)
- [ ] Implement coordinate transformer
- [ ] Create canvas rendering engine
- [ ] Add interactive editing
- [ ] Integrate measurements
- [ ] Test user interactions

### Phase 4: Performance Optimization (Week 4)
- [ ] Apply model quantization
- [ ] Implement caching layers
- [ ] Add batch processing
- [ ] Setup monitoring
- [ ] Performance testing

## 8. Testing Strategy

### Unit Tests
```python
def test_yolo_inference():
    """Test YOLO model inference"""
    detector = ObjectDetector()
    image = load_test_image()
    results = detector.detect(image)
    assert len(results) > 0
    assert all(r['confidence'] > 0.6 for r in results)

def test_danish_floor_classifier():
    """Test Danish floor type classification"""
    classifier = DanishFloorTypeDetector()
    parquet_image = load_floor_sample('parquet')
    result = classifier.detect_floor_type(parquet_image)
    assert result['type'] == 'parquet'
    assert result['danish_name'] == 'parket'
```

### Integration Tests
```python
async def test_full_pipeline():
    """Test complete inference pipeline"""
    pipeline = InferencePipeline()
    test_document = load_test_document()
    
    results = await pipeline.process_floor_plan(test_document)
    
    assert 'rooms' in results
    assert 'objects' in results
    assert 'floor_types' in results
    assert len(results['rooms']) > 0
```

### Performance Tests
```python
def test_inference_performance():
    """Test inference meets performance targets"""
    pipeline = InferencePipeline()
    
    # Warm up
    for _ in range(5):
        pipeline.process_floor_plan(test_image)
    
    # Measure
    times = []
    for _ in range(100):
        start = time.perf_counter()
        pipeline.process_floor_plan(test_image)
        times.append(time.perf_counter() - start)
    
    assert np.mean(times) < 1.0  # Average under 1 second
    assert np.percentile(times, 95) < 2.0  # P95 under 2 seconds
```

## 9. Monitoring & Observability

### Key Metrics
- Inference latency (p50, p95, p99)
- Model confidence distribution
- Detection accuracy
- WebSocket connection count
- Message queue depth
- Memory usage
- GPU utilization

### Dashboards
- Real-time detection progress
- Model performance trends
- Error rates by stage
- Danish floor type distribution
- User feedback correlation

## 10. Security Considerations

### Model Security
- Model file integrity checks
- Secure model storage
- Access control for model updates
- Input validation and sanitization

### WebSocket Security
- Authentication tokens
- Rate limiting
- Connection throttling
- Message validation

## Conclusion

This design provides a comprehensive architecture for integrating real AI models, implementing Danish floor type detection, establishing WebSocket communication, and optimizing performance. The modular approach allows for incremental implementation while maintaining system stability.