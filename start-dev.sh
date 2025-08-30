#!/bin/bash

# Start development servers individually to avoid port conflicts

echo "Starting OL Gulve Project Manager Development Servers..."
echo "================================================"

# Kill any existing processes
echo "Cleaning up any existing processes..."
pkill -f "next dev" 2>/dev/null
pkill -f "nx serve api" 2>/dev/null
pkill -f "node.*main.cjs" 2>/dev/null
sleep 2

# Start the web server
echo "Starting Next.js web server on port 3000..."
cd apps/web
npm run dev &
WEB_PID=$!
echo "Web server PID: $WEB_PID"

# Give the web server time to start
sleep 5

# Start the API server directly (bypassing nx serve to avoid port conflict)
echo "Starting API server on port 3333..."
cd ../api
npx tsx src/main.ts &
API_PID=$!
echo "API server PID: $API_PID"

echo ""
echo "================================================"
echo "Servers started successfully!"
echo "================================================"
echo "Web application: http://localhost:3000"
echo "API health check: http://localhost:3333/health"
echo ""
echo "To stop servers, run: pkill -f 'next dev' && pkill -f 'tsx src/main.ts'"
echo ""

# Keep script running
wait