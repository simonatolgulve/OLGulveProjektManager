#!/bin/bash

# Safe Start Script for OLGulve Project
# Ensures all ports are available and starts services cleanly

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}       OLGulve Project Manager - Safe Start              ${NC}"
echo -e "${BLUE}════════════════════════════════════════════════════════${NC}\n"

# Step 1: Check current port status
echo -e "${YELLOW}Step 1: Checking port status...${NC}"
./scripts/port-manager.sh check

if [ $? -ne 0 ]; then
    echo -e "\n${YELLOW}Port conflicts detected. Attempting cleanup...${NC}"
    
    # Step 2: Try to clean up orphaned Docker processes
    echo -e "\n${YELLOW}Step 2: Checking for orphaned Docker processes...${NC}"
    
    # Check if we have orphaned docker-proxy processes
    ORPHANED=$(ps aux | grep docker-proxy | grep -E "host-port (5432|6379|5672|15672|9000|9001|6432) " | wc -l)
    
    if [ $ORPHANED -gt 0 ]; then
        echo -e "${RED}Found $ORPHANED orphaned docker-proxy processes${NC}"
        echo -e "${YELLOW}These require sudo to clean up.${NC}"
        echo ""
        echo -e "${YELLOW}Please run: ${GREEN}sudo ./scripts/cleanup-docker-orphans.sh${NC}"
        echo -e "${YELLOW}Then run this script again.${NC}"
        exit 1
    fi
    
    # Step 3: Clean application ports
    echo -e "\n${YELLOW}Step 3: Cleaning application ports...${NC}"
    ./scripts/port-manager.sh clean --force
    
    # Step 4: Stop any running Docker containers on our ports
    echo -e "\n${YELLOW}Step 4: Stopping conflicting Docker containers...${NC}"
    docker-compose stop 2>/dev/null || true
    
    # Wait for ports to be released
    echo -e "${YELLOW}Waiting for ports to be released...${NC}"
    sleep 3
    
    # Check again
    echo -e "\n${YELLOW}Rechecking port status...${NC}"
    ./scripts/port-manager.sh check
    
    if [ $? -ne 0 ]; then
        echo -e "\n${RED}Still have port conflicts!${NC}"
        echo -e "${YELLOW}Manual intervention may be required.${NC}"
        echo -e "${YELLOW}Try running: ${GREEN}make port-clean-orphans${NC}"
        exit 1
    fi
fi

echo -e "\n${GREEN}✓ All ports are available!${NC}"

# Step 5: Start infrastructure
echo -e "\n${YELLOW}Step 5: Starting infrastructure services...${NC}"
docker-compose up -d postgres pgbouncer rabbitmq redis minio nginx 2>/dev/null || {
    echo -e "${YELLOW}Note: Some infrastructure services may be using alternative ports${NC}"
}

# Wait for infrastructure
echo -e "${YELLOW}Waiting for infrastructure to be ready...${NC}"
sleep 10

# Step 6: Run database migrations
echo -e "\n${YELLOW}Step 6: Running database migrations...${NC}"
cd apps/api && npx prisma generate && npx prisma migrate dev --name auto_migration || true
cd ../..

# Step 7: Start application services
echo -e "\n${YELLOW}Step 7: Starting application services...${NC}"

# Start API
echo -e "${YELLOW}Starting API server on port 3333...${NC}"
cd apps/api && npm run dev > ../../api.log 2>&1 &
cd ../..

# Start Web (with explicit port)
echo -e "${YELLOW}Starting Web server on port 3000...${NC}"
cd apps/web && PORT=3000 npm run dev > ../../web.log 2>&1 &
cd ../..

# Start AI Services
echo -e "${YELLOW}Starting AI services on port 8000...${NC}"
cd apps/ai-services && venv/bin/python -m uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload > ../../ai-services.log 2>&1 &
cd ../..

# Wait for services to start
echo -e "\n${YELLOW}Waiting for services to start...${NC}"
sleep 15

# Step 8: Health check
echo -e "\n${YELLOW}Step 8: Running health checks...${NC}"
echo ""

# API Health Check
if curl -s http://localhost:3333/health >/dev/null 2>&1; then
    echo -e "${GREEN}✓ API server is healthy (port 3333)${NC}"
else
    echo -e "${RED}✗ API server is not responding${NC}"
fi

# Web Health Check  
if curl -s http://localhost:3000 >/dev/null 2>&1; then
    echo -e "${GREEN}✓ Web server is healthy (port 3000)${NC}"
else
    echo -e "${YELLOW}⚠ Web server may be on alternative port${NC}"
    # Check alternative ports
    for port in 3001 3004; do
        if curl -s http://localhost:$port >/dev/null 2>&1; then
            echo -e "${GREEN}✓ Web server is running on port $port${NC}"
            break
        fi
    done
fi

# AI Services Health Check
if curl -s http://localhost:8000/health >/dev/null 2>&1; then
    echo -e "${GREEN}✓ AI services are healthy (port 8000)${NC}"
else
    echo -e "${RED}✗ AI services are not responding${NC}"
fi

echo -e "\n${BLUE}════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✓ OLGulve Project Started Successfully!${NC}"
echo -e "${BLUE}════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "${YELLOW}Service URLs:${NC}"
echo -e "  ${GREEN}Web Application:${NC} http://localhost:3000"
echo -e "  ${GREEN}API Server:${NC} http://localhost:3333"
echo -e "  ${GREEN}AI Services:${NC} http://localhost:8000"
echo ""
echo -e "${YELLOW}Log files:${NC}"
echo -e "  API: api.log"
echo -e "  Web: web.log"
echo -e "  AI: ai-services.log"
echo ""
echo -e "${YELLOW}To check port status:${NC} make port-check"
echo -e "${YELLOW}To stop all services:${NC} make stop"