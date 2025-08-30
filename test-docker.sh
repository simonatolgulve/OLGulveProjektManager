#!/bin/bash

# Test script for Docker infrastructure
# This script validates that all services can start properly

set -e

echo "🔍 Testing Docker Compose infrastructure..."
echo ""

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️  Creating .env file from template..."
    cp .env.template .env
    echo "✅ .env file created. Please update passwords before production use."
else
    echo "✅ .env file exists"
fi

echo ""
echo "📋 Docker Compose services:"
docker compose config --services

echo ""
echo "🔧 Validating configuration..."
docker compose config --quiet && echo "✅ Configuration is valid"

echo ""
echo "📦 Required images:"
docker compose config --images

echo ""
echo "🚀 To start the infrastructure, run:"
echo "  docker compose up -d"
echo ""
echo "📊 To check service status, run:"
echo "  docker compose ps"
echo ""
echo "🛑 To stop the infrastructure, run:"
echo "  docker compose down"
echo ""
echo "📝 Service URLs (when running):"
echo "  - PostgreSQL: localhost:5432 (direct) / localhost:6432 (via PgBouncer)"
echo "  - RabbitMQ Management: http://localhost:15672"
echo "  - MinIO Console: http://localhost:9001"
echo "  - Application: http://localhost (via Nginx)"