#!/bin/bash

# Cleanup Orphaned Docker Proxy Processes
# Run with: sudo ./scripts/cleanup-docker-orphans.sh

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${YELLOW}Cleaning up orphaned Docker proxy processes...${NC}"

# Check if running as root
if [[ $EUID -ne 0 ]]; then
   echo -e "${RED}This script must be run as root (use sudo)${NC}" 
   exit 1
fi

# Find and kill orphaned docker-proxy processes on standard ports
PORTS="5432 6379 5672 15672 9000 9001 6432"
KILLED_COUNT=0

for port in $PORTS; do
    PIDS=$(ps aux | grep docker-proxy | grep "host-port $port " | awk '{print $2}')
    
    if [[ -n "$PIDS" ]]; then
        for pid in $PIDS; do
            echo -e "${YELLOW}Killing orphaned docker-proxy on port $port (PID: $pid)...${NC}"
            kill -9 $pid 2>/dev/null || true
            KILLED_COUNT=$((KILLED_COUNT + 1))
        done
    fi
done

if [[ $KILLED_COUNT -gt 0 ]]; then
    echo -e "${GREEN}✓ Killed $KILLED_COUNT orphaned docker-proxy processes${NC}"
else
    echo -e "${GREEN}✓ No orphaned docker-proxy processes found${NC}"
fi

# Clean up any dangling Docker resources
echo -e "${YELLOW}Cleaning up dangling Docker resources...${NC}"
docker system prune -f 2>/dev/null || true

echo -e "${GREEN}✓ Cleanup complete!${NC}"