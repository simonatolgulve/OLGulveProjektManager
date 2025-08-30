# Dockerfile for OL Gulve AI Services (Python/FastAPI)
# Multi-stage build for optimized image size

# Stage 1: Builder - compile dependencies and install packages
FROM python:3.11-slim-bookworm@sha256:f89d4d260b2a313f3dad9d4dc6de3c0f8bf32a38a6be20da991e6aac447e9300 AS builder

# Install build dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Copy requirements file
COPY apps/ai-services/requirements.txt .

# Create virtual environment and install Python dependencies
RUN python -m venv /venv && \
    /venv/bin/pip install --no-cache-dir --upgrade pip setuptools wheel && \
    /venv/bin/pip install --no-cache-dir -r requirements.txt

# Stage 2: Runtime - minimal image with only runtime dependencies
FROM python:3.11-slim-bookworm@sha256:f89d4d260b2a313f3dad9d4dc6de3c0f8bf32a38a6be20da991e6aac447e9300 AS runtime

# Install only runtime dependencies (no build tools)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    libglib2.0-0 \
    curl \
    poppler-utils \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-dan \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

# Create non-root user
RUN groupadd -r aiservice && useradd -r -g aiservice -m -d /home/aiservice aiservice

# Set working directory
WORKDIR /app

# Copy virtual environment from builder
COPY --from=builder /venv /venv

# Copy application code
COPY --chown=aiservice:aiservice apps/ai-services/src/ ./src/

# Set environment variables
ENV PYTHONPATH=/app \
    PATH="/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=8000

# Switch to non-root user
USER aiservice

# Expose AI service port
EXPOSE 8000

# Health check endpoint
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Start the FastAPI application
# Using --workers 1 to prevent multiple consumer instances
# Scale horizontally with container replicas instead
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]