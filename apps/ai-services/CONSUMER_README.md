# AI Services Enhanced Consumer System

## Overview

The AI Services now includes an enhanced consumer system with robust worker management, queue monitoring, and automatic error handling. The consumer is **enabled by default** and provides production-ready AI document processing.

## Architecture

### Enhanced Consumer Features

- **Worker Process Management**: Automatic worker lifecycle management with health monitoring
- **Queue Infrastructure**: Dead Letter Queue (DLQ) support with message retry logic
- **Health Monitoring**: Real-time health checks and worker restart capabilities
- **Error Handling**: Exponential backoff retry with automatic failover
- **Production Ready**: Configurable scaling and resource management

### Worker Pipeline

```
PDF Upload → Preprocessor → Room Detection → Object Detection → Result Processing → API Integration
     ↓            ↓              ↓               ↓                ↓
pdf.uploaded → images.ready → rooms.detected → objects.detected → processing.complete
```

## Configuration

### Environment Variables

```bash
# Consumer Control (Default: enabled)
ENABLE_CONSUMER=true
USE_ENHANCED_CONSUMER=true
USE_RABBITMQ=true

# RabbitMQ Configuration
RABBITMQ_HOST=localhost
RABBITMQ_PORT=5672
RABBITMQ_USER=admin
RABBITMQ_PASSWORD=MGJD1l97jPhN
RABBITMQ_VHOST=olgulve

# MinIO Configuration
MINIO_ENDPOINT=localhost:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=MGJD1l97jPhN

# API Integration
API_URL=http://localhost:3333
```

### Consumer Configuration (in config.py)

```python
CONSUMER_CONFIG = {
    'ENABLE_CONSUMER': True,           # Enable by default
    'USE_ENHANCED_CONSUMER': True,     # Use enhanced worker management
    'MAX_WORKERS': 3,                  # Maximum worker processes
    'WORKER_TIMEOUT': 300,             # Worker timeout in seconds
    'JOB_RETRY_LIMIT': 3,             # Maximum retry attempts
}
```

## Usage

### Starting the Consumer

#### Option 1: Enhanced Consumer Only
```bash
python run_consumer.py
```

#### Option 2: FastAPI with Embedded Consumer (Recommended)
```bash
python src/main.py
```

#### Option 3: Production Startup Script
```bash
python start_production.py --mode hybrid
```

### Testing the System

```bash
# Test consumer functionality
python test_consumer.py

# Test specific components
python scripts/start_consumer.py status
```

## Worker Management

### Supported Workers

1. **PreprocessorWorker** (`pdf.uploaded` → `images.ready`)
   - Converts PDF documents to images
   - Image enhancement and optimization
   - MinIO storage integration

2. **RoomDetectorWorker** (`images.ready` → `rooms.detected`)
   - SAM-based room segmentation
   - Floor plan analysis
   - Room classification

3. **ObjectDetectorWorker** (`rooms.detected` → `objects.detected`)
   - YOLO-based object detection
   - Door, window, fixture identification
   - Spatial relationship analysis

4. **ResultProcessorWorker** (`objects.detected` → `processing.complete`)
   - Result aggregation and finalization
   - API integration
   - Quality assurance

### Worker Features

- **Automatic Restart**: Failed workers are automatically restarted
- **Health Monitoring**: Continuous health checks with failure detection
- **Resource Management**: Memory and connection cleanup
- **Error Recovery**: Exponential backoff retry logic
- **Process Isolation**: Each worker runs in separate process

## Queue Management

### Queue Infrastructure

- **Main Queues**: `pdf.uploaded`, `images.ready`, `rooms.detected`, `objects.detected`
- **Dead Letter Queues**: Automatic DLQ creation for failed messages
- **Message TTL**: 30 minutes (configurable)
- **Priority Support**: Message prioritization capability

### Queue Monitoring

```bash
# View queue statistics
python src/queue_manager.py stats

# Check queue health
python src/queue_manager.py health

# Reprocess failed messages
python src/queue_manager.py reprocess-dlq --queue pdf.uploaded --limit 10
```

## Monitoring and Health Checks

### Health Check Endpoints

- **Consumer Health**: Built-in health monitoring
- **Worker Status**: Individual worker health status
- **Queue Metrics**: Message counts, error rates, processing times

### Metrics Collection

- Message processing rates
- Error rates and failure patterns
- Worker performance metrics
- Queue depth monitoring

## Production Deployment

### Docker Integration

The consumer is designed to work with the existing Docker infrastructure:

```yaml
services:
  ai-services:
    environment:
      - ENABLE_CONSUMER=true
      - USE_ENHANCED_CONSUMER=true
    depends_on:
      - rabbitmq
      - minio
```

### Scaling Considerations

- **Horizontal Scaling**: Multiple consumer instances supported
- **Worker Scaling**: Configurable worker count per instance
- **Queue Partitioning**: Support for queue-based load distribution

### Resource Requirements

- **Memory**: 2GB+ recommended for full AI pipeline
- **CPU**: 2+ cores for concurrent worker processes
- **Storage**: Adequate for model files and processing cache

## Troubleshooting

### Common Issues

1. **Consumer Not Starting**
   - Check RabbitMQ connectivity
   - Verify environment variables
   - Review worker import errors

2. **Worker Failures**
   - Check AI model availability
   - Verify MinIO connectivity
   - Review worker logs

3. **Message Processing Delays**
   - Monitor queue depths
   - Check worker health status
   - Verify resource availability

### Debugging Commands

```bash
# Check worker imports
python -c "from preprocessor import PreprocessorWorker; print('OK')"

# Test RabbitMQ connection
python -c "import pika; pika.BlockingConnection(pika.URLParameters('amqp://admin:MGJD1l97jPhN@localhost:5672/olgulve'))"

# Monitor consumer status
curl http://localhost:8001/status  # If API enabled
```

## Integration with API Server

The consumer system integrates seamlessly with the API server:

1. **Document Upload**: API uploads to MinIO and queues processing
2. **Status Updates**: Workers update document status via API
3. **Result Delivery**: Final results sent to API endpoints
4. **Error Reporting**: Processing errors reported to API

## Development

### Adding New Workers

1. Create worker class extending `EnhancedWorkerManager`
2. Implement `process_message()` method
3. Add to consumer worker configuration
4. Update queue pipeline configuration

### Testing Workers

```bash
# Test individual worker
python src/preprocessor.py

# Test worker with specific message
python scripts/start_consumer.py worker preprocessor
```

## Performance Optimization

### Recommended Settings

- **Prefetch Count**: 1 (fair dispatch)
- **Worker Processes**: 2-4 per core
- **Message TTL**: 30 minutes
- **Retry Attempts**: 3 maximum

### Monitoring Metrics

- Processing throughput (messages/second)
- Average processing time per stage
- Error rates by worker type
- Queue depth trends

---

## Summary

The enhanced consumer system provides:

- ✅ **Production Ready**: Robust error handling and monitoring
- ✅ **Enabled by Default**: No manual configuration required
- ✅ **Real AI Integration**: Works with SAM, YOLO, and other models
- ✅ **Automatic Scaling**: Worker management and health monitoring
- ✅ **Queue Management**: DLQ support and message retry logic
- ✅ **API Integration**: Seamless document processing workflow

The system is now ready for high-volume document processing with reliable worker management and comprehensive error handling.