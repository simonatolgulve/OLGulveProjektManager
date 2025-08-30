#!/bin/bash

# E2E Test Runner Script
echo "🧪 Starting E2E Test Suite"
echo "========================="

# Set environment variables
export NODE_ENV=test
export PLAYWRIGHT_BASE_URL=${PLAYWRIGHT_BASE_URL:-"http://localhost:3000"}
export DATABASE_URL=${DATABASE_URL:-"postgresql://olgulve:MGJD1l97jPhN@localhost:5433/olgulve_db"}

# Check if services are running
echo "📋 Checking required services..."

# Check if PostgreSQL is running
if pg_isready -h localhost -p 5433 > /dev/null 2>&1; then
    echo "✅ PostgreSQL is running"
else
    echo "❌ PostgreSQL is not running. Please start it first."
    exit 1
fi

# Check if the application is running
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 | grep -q "200\|302"; then
    echo "✅ Application is running"
else
    echo "⚠️ Application is not running. Starting it now..."
    npm run dev &
    APP_PID=$!
    echo "Waiting for application to start..."
    sleep 10
fi

# Install Playwright browsers if not already installed
echo "📦 Ensuring Playwright browsers are installed..."
npx playwright install chromium firefox webkit

# Run tests based on argument
if [ "$1" = "auth" ]; then
    echo "🔐 Running authentication tests..."
    npx playwright test apps/web/__tests__/e2e/auth.e2e.ts --reporter=list
elif [ "$1" = "leads" ]; then
    echo "📊 Running lead management tests..."
    npx playwright test apps/web/__tests__/e2e/leads.e2e.ts --reporter=list
elif [ "$1" = "ai" ]; then
    echo "🤖 Running AI room detection tests..."
    npx playwright test apps/web/__tests__/e2e/ai-room-detection.e2e.ts --reporter=list
elif [ "$1" = "realtime" ]; then
    echo "⚡ Running real-time estimation tests..."
    npx playwright test apps/web/__tests__/e2e/realtime-estimation.e2e.ts --reporter=list
elif [ "$1" = "smoke" ]; then
    echo "🚬 Running smoke tests (critical paths only)..."
    npx playwright test apps/web/__tests__/e2e/auth.e2e.ts --grep="sign in|sign out" --reporter=list
elif [ "$1" = "all" ]; then
    echo "🎯 Running all E2E tests..."
    npx playwright test --reporter=html
else
    echo "📝 Running default test suite..."
    npx playwright test --reporter=list
fi

# Capture exit code
TEST_EXIT_CODE=$?

# Clean up if we started the app
if [ ! -z "$APP_PID" ]; then
    echo "🛑 Stopping application..."
    kill $APP_PID 2>/dev/null
fi

# Generate report
if [ "$1" = "all" ] || [ -z "$1" ]; then
    echo "📊 Generating test report..."
    npx playwright show-report
fi

# Exit with test exit code
if [ $TEST_EXIT_CODE -eq 0 ]; then
    echo "✅ All tests passed!"
else
    echo "❌ Some tests failed. Check the report for details."
fi

exit $TEST_EXIT_CODE