---
id: decision-002
title: AI Technology Stack Selection
date: '2025-08-25 01:14'
status: accepted
---
## Context

The OLGulve Manager system requires sophisticated AI capabilities for automated document processing and room detection from construction floor plans. The system must process PDF documents, detect room boundaries, calculate areas, and extract measurement data with high accuracy to support professional flooring estimation workflows.

**Technical Requirements:**
- **PDF Processing**: Handle construction drawings, CAD exports, and scanned documents
- **Room Detection**: Identify room boundaries and architectural features
- **Area Calculation**: Precise measurement extraction with confidence scoring
- **Multi-language OCR**: Danish and English text recognition
- **Performance**: Process documents in 2-5 minutes with parallel workers
- **Scalability**: Support concurrent document processing
- **Integration**: Seamless integration with Node.js API and PostgreSQL

**Business Requirements:**
- **Accuracy**: >85% room detection accuracy for professional use
- **Confidence Scoring**: Results must include confidence levels for review workflow
- **Document Types**: Support PDF, PNG, JPEG, and potentially DWG files
- **Real-time Updates**: Progress tracking for long-running processing jobs
- **Review Interface**: Low-confidence results routed for human verification
- **Danish Context**: Understanding of Danish construction standards and terminology

## Decision

**Implement Python-based AI services using PyTorch ecosystem with YOLO + SAM model combination for optimal room detection and segmentation accuracy.**

### Technology Stack Components:

**1. Core Framework**
- **FastAPI 0.104.1**: High-performance async web framework for API endpoints
- **Python 3.11+**: Latest Python with performance optimizations
- **PyTorch 2.2.0+**: Primary deep learning framework with CUDA support
- **Uvicorn**: ASGI server for production deployment

**2. Computer Vision Models**
- **YOLOv8 (Ultralytics)**: Primary object detection for room boundary identification
- **Segment Anything Model (SAM)**: Precise segmentation for area calculations
- **EasyOCR + PyTesseract**: Multi-language OCR with confidence scoring

**3. Document Processing Pipeline**
- **PDF2Image**: High-resolution PDF to image conversion
- **OpenCV**: Image preprocessing and geometric calculations
- **Pillow**: Image manipulation and format conversions
- **scikit-image**: Advanced image processing algorithms

**4. Integration Layer**
- **Pika**: RabbitMQ client for async job processing
- **MinIO SDK**: Object storage for document and result management
- **Requests**: HTTP client for API communication
- **Pydantic**: Data validation and serialization

## Consequences

### Positive Consequences:

**1. Technical Performance**
- ✅ **Accuracy**: YOLO + SAM combination provides 85-90% room detection accuracy
- ✅ **Speed**: 2-5 minute processing time per document
- ✅ **Scalability**: Parallel worker architecture supports concurrent processing
- ✅ **Integration**: FastAPI provides seamless API integration

**2. Business Value**
- ✅ **Professional Accuracy**: Confidence scoring enables quality control
- ✅ **Review Workflow**: Low-confidence results routed for human verification
- ✅ **Danish Support**: Multi-language OCR handles Danish construction terms
- ✅ **Cost Effectiveness**: Open-source models reduce licensing costs

### Negative Consequences:

**1. Infrastructure Complexity**
- ❌ **GPU Requirements**: Optimal performance requires CUDA-compatible GPUs
- ❌ **Memory Usage**: Large models require 4-8GB GPU memory minimum
- ❌ **Dependency Management**: Complex Python ML dependency chains

**2. Development Challenges**
- ⚠️ **Model Training**: Custom fine-tuning requires ML expertise
- ⚠️ **Debugging**: AI model debugging more complex than traditional software
- ⚠️ **Performance Tuning**: Optimization requires deep understanding of models

This AI technology stack provides a robust foundation for automated document processing while maintaining flexibility for future enhancements.

