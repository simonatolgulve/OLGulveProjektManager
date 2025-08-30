#!/bin/bash

# Start script for OL Gulve AI Services
# This script starts the AI processing pipeline with proper environment setup

echo "🚀 Starting OL Gulve AI Services..."

# Set environment variables
export PYTHONPATH=/home/simon/Skrivebord/OLGulveProjektManager/apps/ai-services:$PYTHONPATH
export PYTHONUNBUFFERED=1

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo "❌ Virtual environment not found. Please run setup first:"
    echo "   python3 -m venv venv"
    echo "   source venv/bin/activate"
    echo "   pip install -r requirements.txt"
    exit 1
fi

# Activate virtual environment
source venv/bin/activate

# Check if models directory exists
if [ ! -d "models" ]; then
    echo "📁 Creating models directory..."
    mkdir -p models
fi

# Check for AI models
echo "🔍 Checking for AI models..."
if [ -f "models/sam2_hiera_large.pt" ]; then
    echo "✅ SAM2 model found"
else
    echo "⚠️  SAM2 model not found - will use placeholder segmentation"
fi

if [ -f "models/yolov8x.pt" ] || [ -f "models/yolov8x-custom.pt" ]; then
    echo "✅ YOLO model found"
else
    echo "⚠️  YOLO model not found - will use placeholder detection"
fi

# Create necessary directories
mkdir -p uploads/processed

# Set default environment variables if not already set
export RABBITMQ_HOST=${RABBITMQ_HOST:-localhost}
export RABBITMQ_PORT=${RABBITMQ_PORT:-5672}
export RABBITMQ_USER=${RABBITMQ_USER:-guest}
export RABBITMQ_PASSWORD=${RABBITMQ_PASSWORD:-guest}
export RABBITMQ_VHOST=${RABBITMQ_VHOST:-/}
export RABBITMQ_QUEUE=${RABBITMQ_QUEUE:-document_processing}

export MINIO_ENDPOINT=${MINIO_ENDPOINT:-localhost:9000}
export MINIO_ACCESS_KEY=${MINIO_ACCESS_KEY:-minioadmin}
export MINIO_SECRET_KEY=${MINIO_SECRET_KEY:-minioadmin}
export MINIO_BUCKET=${MINIO_BUCKET:-documents}
export MINIO_USE_SSL=${MINIO_USE_SSL:-false}

# Enable RabbitMQ consumer (set to false for API-only mode)
export ENABLE_CONSUMER=${ENABLE_CONSUMER:-true}

echo "📡 Configuration:"
echo "   RabbitMQ: $RABBITMQ_HOST:$RABBITMQ_PORT"
echo "   MinIO: $MINIO_ENDPOINT"
echo "   Consumer Mode: $ENABLE_CONSUMER"

# Start the FastAPI application
echo "🌐 Starting FastAPI server on http://localhost:8000"
echo "📚 API Documentation: http://localhost:8000/docs"
echo ""
echo "Press Ctrl+C to stop the server"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Run with uvicorn for development (with reload)
uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload --log-level info

# For production, use:
# uvicorn src.main:app --host 0.0.0.0 --port 8000 --workers 1 --log-level info