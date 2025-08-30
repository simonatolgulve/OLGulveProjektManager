# OL Gulve AI Processing Pipeline

This directory contains the Python-based AI processing pipeline for floor plan analysis.

## Overview

The AI pipeline processes PDF floor plans through multiple stages:

1. **Preprocessing** - PDF to image conversion
2. **Room Detection** - Identifies and segments rooms
3. **Object Detection** - Detects doors, windows, and fixtures
4. **Result Processing** - Combines all results and generates final output

## Architecture

The pipeline uses a message-driven architecture with:
- **RabbitMQ** for message queuing between stages
- **MinIO** for file storage
- **Python workers** for each processing stage
- **FastAPI** for the main AI service API

## Workers

### Base Worker (`base_worker.py`)
Abstract base class providing:
- RabbitMQ message consumption
- MinIO file operations
- Error handling and logging
- API callbacks for status updates

### Preprocessor Worker (`preprocessor.py`)
- Converts PDF documents to images
- Enhances image quality
- Uploads processed images to MinIO
- Queue: `pdf.uploaded` → `images.ready`

### Room Detector Worker (`room_detector.py`)
- Detects and segments rooms in floor plans
- Calculates room areas
- Creates visualization overlays
- Queue: `images.ready` → `rooms.detected`

### Object Detector Worker (`object_detector.py`)
- Detects doors, windows, and fixtures
- Associates objects with rooms
- Creates object visualizations
- Queue: `rooms.detected` → `objects.detected`

### Result Processor Worker (`result_processor.py`)
- Combines all detection results
- Generates statistics and summaries
- Identifies low-confidence items for review
- Queue: `objects.detected` → `processing.complete`

## Setup

### Local Development

1. Create Python virtual environment:
```bash
python3 -m venv venv
source venv/bin/activate
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Install system dependencies (Ubuntu/Debian):
```bash
sudo apt-get install poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-dan
```

4. Set environment variables:
```bash
export RABBITMQ_HOST=localhost
export MINIO_ENDPOINT=localhost:9000
export MINIO_ACCESS_KEY=minioadmin
export MINIO_SECRET_KEY=minioadmin
export API_URL=http://localhost:3333
```

### Running Workers

#### Start all workers:
```bash
./start-workers.sh
```

#### Stop all workers:
```bash
./stop-workers.sh
```

#### Run individual worker:
```bash
python -m src.preprocessor
python -m src.room_detector
python -m src.object_detector
python -m src.result_processor
```

### Docker Deployment

Build the Docker image:
```bash
docker build -t olgulve-ai-services -f Dockerfile ../..
```

Run with Docker Compose:
```bash
docker-compose -f docker-compose.workers.yml up
```

## API Endpoints

The main AI service provides these endpoints:

- `GET /` - Service info
- `GET /health` - Health check
- `POST /process` - Submit document for processing
- `GET /process/{job_id}` - Get processing status
- `POST /upload` - Upload file for processing

## Message Flow

```
PDF Upload → pdf.uploaded → PreprocessorWorker
                ↓
         images.ready → RoomDetectorWorker
                ↓
         rooms.detected → ObjectDetectorWorker
                ↓
         objects.detected → ResultProcessorWorker
                ↓
         processing.complete → API Update
```

## Configuration

Environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `RABBITMQ_HOST` | RabbitMQ host | localhost |
| `RABBITMQ_PORT` | RabbitMQ port | 5672 |
| `RABBITMQ_USER` | RabbitMQ username | guest |
| `RABBITMQ_PASSWORD` | RabbitMQ password | guest |
| `MINIO_ENDPOINT` | MinIO endpoint | localhost:9000 |
| `MINIO_ACCESS_KEY` | MinIO access key | minioadmin |
| `MINIO_SECRET_KEY` | MinIO secret key | minioadmin |
| `MINIO_SECURE` | Use HTTPS for MinIO | false |
| `API_URL` | Backend API URL | http://localhost:3333 |
| `PDF_DPI` | DPI for PDF conversion | 200 |
| `IMAGE_FORMAT` | Output image format | PNG |
| `ROOM_CONFIDENCE_THRESHOLD` | Min confidence for rooms | 0.7 |
| `OBJECT_CONFIDENCE_THRESHOLD` | Min confidence for objects | 0.6 |

## Testing

Run tests:
```bash
pytest
```

Run with coverage:
```bash
pytest --cov=src
```

## Production Considerations

### Current Implementation
The current implementation uses **simplified/mock AI detection** for demonstration purposes. The infrastructure and workflow are production-ready, but the actual detection algorithms are placeholder implementations.

### Future Enhancements
To make this production-ready, replace the mock detection with:

1. **Room Detection**: 
   - Use Mask R-CNN or YOLO trained on floor plan datasets
   - Implement proper room segmentation with wall detection
   - Add room type classification model

2. **Object Detection**:
   - Train object detector for architectural symbols
   - Implement door/window detection using Hough transforms
   - Add fixture recognition using template matching or CNN

3. **Scale Detection**:
   - Implement scale extraction from floor plans
   - Add dimension recognition using OCR
   - Calculate real-world measurements

4. **Performance**:
   - Add GPU support for ML inference
   - Implement model caching and warm-up
   - Add batch processing capabilities

5. **Monitoring**:
   - Add Prometheus metrics
   - Implement distributed tracing
   - Add performance monitoring

## Troubleshooting

### Workers not starting
- Check RabbitMQ is running: `docker ps | grep rabbitmq`
- Check MinIO is running: `docker ps | grep minio`
- Verify environment variables are set
- Check logs: `tail -f /tmp/ai-services/*.log`

### Processing stuck
- Check RabbitMQ management UI: http://localhost:15672
- Look for messages in dead letter queue
- Check worker logs for errors
- Verify API is reachable from workers

### Low accuracy
- Current implementation uses mock detection
- For production, train proper ML models
- Adjust confidence thresholds as needed