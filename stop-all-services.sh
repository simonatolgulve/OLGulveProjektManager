#!/bin/bash

# Stop All Services for OLGulve Project Manager
# This script stops all running services

echo "================================="
echo "OLGulve Project Manager - Stopping All Services"
echo "================================="

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Step 1: Stop Node.js processes
echo ""
echo "Step 1: Stopping Node.js Services"
echo "----------------------------------"

# Kill web server (port 3000)
if lsof -ti:3000 > /dev/null 2>&1; then
    echo "Stopping Web server on port 3000..."
    kill $(lsof -ti:3000) 2>/dev/null
    echo -e "${GREEN}✓ Web server stopped${NC}"
else
    echo "Web server not running"
fi

# Kill API server (port 3333)
if lsof -ti:3333 > /dev/null 2>&1; then
    echo "Stopping API server on port 3333..."
    kill $(lsof -ti:3333) 2>/dev/null
    echo -e "${GREEN}✓ API server stopped${NC}"
else
    echo "API server not running"
fi

# Step 2: Stop Python AI services
echo ""
echo "Step 2: Stopping AI Services"
echo "-----------------------------"

# Kill AI services (port 8000)
if lsof -ti:8000 > /dev/null 2>&1; then
    echo "Stopping AI services on port 8000..."
    kill $(lsof -ti:8000) 2>/dev/null
    echo -e "${GREEN}✓ AI services stopped${NC}"
else
    echo "AI services not running"
fi

# Step 3: Stop Docker containers (optional)
echo ""
echo "Step 3: Docker Infrastructure"
echo "------------------------------"

read -p "Do you want to stop Docker infrastructure services? (y/N): " -n 1 -r
echo ""
if [[ $REPLY =~ ^[Yy]$ ]]; then
    echo "Stopping Docker containers..."
    docker-compose down
    echo -e "${GREEN}✓ Docker infrastructure stopped${NC}"
else
    echo "Docker infrastructure left running"
    echo "To stop Docker services manually, run: docker-compose down"
fi

# Clean up any orphaned Node processes
echo ""
echo "Step 4: Cleanup"
echo "---------------"

# Kill any remaining nx processes
if pgrep -f "nx serve" > /dev/null; then
    echo "Cleaning up Nx processes..."
    pkill -f "nx serve"
    echo -e "${GREEN}✓ Nx processes cleaned up${NC}"
fi

# Kill any remaining uvicorn processes
if pgrep -f "uvicorn" > /dev/null; then
    echo "Cleaning up Uvicorn processes..."
    pkill -f "uvicorn"
    echo -e "${GREEN}✓ Uvicorn processes cleaned up${NC}"
fi

echo ""
echo "================================="
echo -e "${GREEN}All services stopped successfully!${NC}"
echo "================================="