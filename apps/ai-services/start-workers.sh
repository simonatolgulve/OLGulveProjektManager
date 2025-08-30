#!/bin/bash

# Start AI Processing Workers
# This script starts all the AI processing workers for the pipeline

echo "Starting OL Gulve AI Processing Workers..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if Python is installed
if ! command -v python3 &> /dev/null; then
    echo -e "${RED}Python 3 is not installed${NC}"
    exit 1
fi

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo -e "${YELLOW}Creating virtual environment...${NC}"
    python3 -m venv venv
fi

# Activate virtual environment
source venv/bin/activate

# Install requirements if needed
echo -e "${YELLOW}Installing/updating requirements...${NC}"
pip install -q -r requirements.txt

# Function to start a worker
start_worker() {
    local worker_name=$1
    local module_name=$2
    
    echo -e "${GREEN}Starting $worker_name...${NC}"
    python -m src.$module_name &
    local pid=$!
    echo "$worker_name started with PID: $pid"
    echo "$pid" >> workers.pid
}

# Clear previous PID file
rm -f workers.pid

# Start all workers
start_worker "Preprocessor Worker" "preprocessor"
sleep 2
start_worker "Room Detector Worker" "room_detector"
sleep 2
start_worker "Object Detector Worker" "object_detector"
sleep 2
start_worker "Result Processor Worker" "result_processor"

echo -e "${GREEN}All workers started successfully!${NC}"
echo "Worker PIDs saved to workers.pid"
echo ""
echo "To stop all workers, run: ./stop-workers.sh"
echo "To view logs, check the console output or use: tail -f /tmp/ai-services/*.log"

# Keep script running and forward signals
trap 'echo "Stopping workers..."; kill $(cat workers.pid 2>/dev/null); rm -f workers.pid; exit' INT TERM

# Wait for all background jobs
wait