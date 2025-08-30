#!/bin/bash

# Stop AI Processing Workers

echo "Stopping OL Gulve AI Processing Workers..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if PID file exists
if [ ! -f "workers.pid" ]; then
    echo -e "${YELLOW}No workers.pid file found. Workers may not be running.${NC}"
    
    # Try to find and kill Python worker processes anyway
    echo -e "${YELLOW}Looking for worker processes...${NC}"
    
    # Find and kill worker processes
    for worker in "preprocessor" "room_detector" "object_detector" "result_processor"; do
        pids=$(pgrep -f "python -m src.$worker")
        if [ ! -z "$pids" ]; then
            echo -e "${GREEN}Stopping $worker (PIDs: $pids)${NC}"
            kill $pids
        fi
    done
else
    # Read PIDs from file and kill processes
    while read pid; do
        if ps -p $pid > /dev/null 2>&1; then
            echo -e "${GREEN}Stopping worker with PID: $pid${NC}"
            kill $pid
        else
            echo -e "${YELLOW}Worker with PID $pid is not running${NC}"
        fi
    done < workers.pid
    
    # Remove PID file
    rm -f workers.pid
    echo -e "${GREEN}PID file removed${NC}"
fi

echo -e "${GREEN}All workers stopped${NC}"