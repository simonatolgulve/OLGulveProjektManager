#!/bin/bash

# Start All Services for OLGulve Project Manager
# This script starts all required services in the correct order

set -e  # Exit on error

echo "================================="
echo "OLGulve Project Manager - Starting All Services"
echo "================================="

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to check if port is in use
check_port() {
    local port=$1
    if netstat -tuln | grep -q ":$port "; then
        return 0
    else
        return 1
    fi
}

# Function to wait for port to be available
wait_for_port() {
    local port=$1
    local service=$2
    local max_attempts=30
    local attempt=1
    
    echo -e "${YELLOW}Waiting for $service on port $port...${NC}"
    while [ $attempt -le $max_attempts ]; do
        if check_port $port; then
            echo -e "${GREEN}✓ $service is ready on port $port${NC}"
            return 0
        fi
        echo -n "."
        sleep 1
        attempt=$((attempt + 1))
    done
    echo -e "${RED}✗ $service failed to start on port $port${NC}"
    return 1
}

# Step 1: Check and start Docker infrastructure
echo ""
echo "Step 1: Starting Docker Infrastructure"
echo "---------------------------------------"

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo -e "${RED}✗ Docker is not running. Please start Docker first.${NC}"
    exit 1
fi

# Start required Docker services
echo "Starting PostgreSQL, PgBouncer, RabbitMQ, and MinIO..."
docker-compose up -d postgres pgbouncer rabbitmq minio

# Wait for services to be ready
wait_for_port 5432 "PostgreSQL"
wait_for_port 6432 "PgBouncer"
wait_for_port 5672 "RabbitMQ"
wait_for_port 9000 "MinIO"

echo -e "${GREEN}✓ Docker infrastructure is ready${NC}"

# Step 2: Install dependencies if needed
echo ""
echo "Step 2: Checking Dependencies"
echo "------------------------------"

if [ ! -d "node_modules" ]; then
    echo "Installing Node.js dependencies..."
    npm install
else
    echo -e "${GREEN}✓ Node.js dependencies already installed${NC}"
fi

# Check Python virtual environment for AI services
if [ ! -d "apps/ai-services/venv" ]; then
    echo "Creating Python virtual environment for AI services..."
    cd apps/ai-services
    python3 -m venv venv
    cd ../..
fi

# Install Python dependencies if pika is missing
if ! apps/ai-services/venv/bin/python -c "import pika" 2>/dev/null; then
    echo "Installing Python dependencies for AI services..."
    cd apps/ai-services
    source venv/bin/activate
    pip install -r requirements.txt
    deactivate
    cd ../..
else
    echo -e "${GREEN}✓ Python dependencies already installed${NC}"
fi

# Step 3: Database setup
echo ""
echo "Step 3: Setting up Database"
echo "----------------------------"

cd apps/api

# Check if database needs migration
if npx prisma migrate status 2>&1 | grep -q "Database schema is up to date"; then
    echo -e "${GREEN}✓ Database schema is up to date${NC}"
else
    echo "Running database migrations..."
    npx prisma migrate dev --name auto_migration
fi

# Generate Prisma client
echo "Generating Prisma client..."
npx prisma generate

cd ../..

# Step 4: Start API server
echo ""
echo "Step 4: Starting API Server"
echo "----------------------------"

if check_port 3333; then
    echo -e "${GREEN}✓ API server already running on port 3333${NC}"
else
    echo "Starting API server..."
    npm run api:dev > api.log 2>&1 &
    API_PID=$!
    echo "API server PID: $API_PID"
    wait_for_port 3333 "API server"
fi

# Step 5: Start Web server
echo ""
echo "Step 5: Starting Web Server"
echo "----------------------------"

if check_port 3000; then
    echo -e "${GREEN}✓ Web server already running on port 3000${NC}"
else
    echo "Starting Web server with Turbopack..."
    npm run web:dev > web.log 2>&1 &
    WEB_PID=$!
    echo "Web server PID: $WEB_PID"
    wait_for_port 3000 "Web server"
fi

# Step 6: Start AI services
echo ""
echo "Step 6: Starting AI Services"
echo "-----------------------------"

if check_port 8000; then
    echo -e "${GREEN}✓ AI services already running on port 8000${NC}"
else
    echo "Starting AI services..."
    cd apps/ai-services
    source venv/bin/activate
    uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload > ../../ai-services.log 2>&1 &
    AI_PID=$!
    deactivate
    cd ../..
    echo "AI services PID: $AI_PID"
    wait_for_port 8000 "AI services"
fi

# Step 7: Health check
echo ""
echo "Step 7: Running Health Checks"
echo "------------------------------"

# Check API health
echo -n "Checking API health... "
if curl -s http://localhost:3333/health > /dev/null 2>&1; then
    echo -e "${GREEN}✓ API is healthy${NC}"
else
    echo -e "${YELLOW}⚠ API health check failed (may need more time to start)${NC}"
fi

# Check Web health
echo -n "Checking Web health... "
if curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Web is healthy${NC}"
else
    echo -e "${YELLOW}⚠ Web health check failed (may need more time to start)${NC}"
fi

# Check AI services health
echo -n "Checking AI services health... "
if curl -s http://localhost:8000/health > /dev/null 2>&1; then
    echo -e "${GREEN}✓ AI services are healthy${NC}"
else
    echo -e "${YELLOW}⚠ AI services health check failed (may need more time to start)${NC}"
fi

# Final status
echo ""
echo "================================="
echo "Service Status Summary:"
echo "================================="
echo -e "${GREEN}✓ PostgreSQL:${NC} http://localhost:5432"
echo -e "${GREEN}✓ PgBouncer:${NC} http://localhost:6432"
echo -e "${GREEN}✓ RabbitMQ:${NC} http://localhost:15672 (user: guest, pass: guest)"
echo -e "${GREEN}✓ MinIO:${NC} http://localhost:9001 (user: minioadmin, pass: minioadmin)"
echo -e "${GREEN}✓ API Server:${NC} http://localhost:3333"
echo -e "${GREEN}✓ Web Server:${NC} http://localhost:3000"
echo -e "${GREEN}✓ AI Services:${NC} http://localhost:8000"
echo ""
echo "Logs are available at:"
echo "  - API: api.log"
echo "  - Web: web.log"
echo "  - AI Services: ai-services.log"
echo ""
echo -e "${GREEN}All services started successfully!${NC}"
echo ""
echo "To stop all services, run: ./stop-all-services.sh"