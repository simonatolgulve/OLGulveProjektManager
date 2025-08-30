#!/bin/bash

# E2E Test Runner Script for OL Gulve Project Manager
# This script sets up the environment and runs Playwright e2e tests

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
WEB_PORT=3000
API_PORT=3333
DB_PORT=5432
MAX_WAIT_TIME=120  # Increased timeout for slower systems

# Default test mode
TEST_MODE=${1:-"headless"}
TEST_FILTER=${2:-""}

# Function to print colored output
print_status() {
    echo -e "${GREEN}[E2E]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

# Function to check if a port is open with fallback methods
wait_for_port() {
    local port=$1
    local service=$2
    local max_wait=$3
    local wait_time=0
    
    print_status "Waiting for $service on port $port..."
    
    # Check which tool is available for port checking
    if command -v nc &> /dev/null; then
        PORT_CHECK="nc -z localhost"
    elif command -v netcat &> /dev/null; then
        PORT_CHECK="netcat -z localhost"
    elif command -v telnet &> /dev/null; then
        PORT_CHECK="timeout 1 telnet localhost"
    else
        # Fallback to curl for HTTP services
        if [ $port -eq $WEB_PORT ] || [ $port -eq $API_PORT ]; then
            PORT_CHECK="curl -s -o /dev/null -w '%{http_code}' http://localhost:"
        else
            print_warning "No port checking tool available (nc, netcat, telnet). Using basic check."
            PORT_CHECK="echo '' | timeout 1 bash -c 'cat > /dev/tcp/localhost/'"
        fi
    fi
    
    while true; do
        # Try to connect to the port
        if [ "$PORT_CHECK" = "curl -s -o /dev/null -w '%{http_code}' http://localhost:" ]; then
            # Special handling for curl
            if curl -s -o /dev/null -w '%{http_code}' http://localhost:$port 2>/dev/null | grep -q '^[23]'; then
                break
            fi
        elif eval "$PORT_CHECK $port" 2>/dev/null; then
            break
        fi
        
        sleep 1
        wait_time=$((wait_time + 1))
        
        if [ $wait_time -ge $max_wait ]; then
            print_error "$service failed to start on port $port within $max_wait seconds"
            return 1
        fi
        
        if [ $((wait_time % 10)) -eq 0 ]; then
            print_status "Still waiting for $service... ($wait_time seconds)"
        fi
    done
    
    print_status "$service is ready on port $port"
    return 0
}

# Function to cleanup on exit
cleanup() {
    print_status "Cleaning up..."
    
    # Stop services if they were started by this script
    if [ "$STARTED_SERVICES" = "true" ]; then
        print_status "Stopping services..."
        npm run stop 2>/dev/null || true
        docker-compose stop 2>/dev/null || true
    fi
    
    # Clean up test artifacts if requested
    if [ "$CLEAN_ARTIFACTS" = "true" ]; then
        print_status "Cleaning test artifacts..."
        rm -rf apps/web/playwright-report
        rm -rf apps/web/test-results
        rm -f apps/web/test-results.json
    fi
}

# Set up trap for cleanup
trap cleanup EXIT

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --headed)
            TEST_MODE="headed"
            shift
            ;;
        --debug)
            TEST_MODE="debug"
            shift
            ;;
        --ui)
            TEST_MODE="ui"
            shift
            ;;
        --clean)
            CLEAN_ARTIFACTS="true"
            shift
            ;;
        --start-services)
            START_SERVICES="true"
            shift
            ;;
        --filter)
            TEST_FILTER="$2"
            shift 2
            ;;
        --project)
            BROWSER_PROJECT="$2"
            shift 2
            ;;
        --force-browser-install)
            FORCE_BROWSER_INSTALL="true"
            shift
            ;;
        --timeout)
            MAX_WAIT_TIME="$2"
            shift 2
            ;;
        --help)
            echo "Usage: $0 [options]"
            echo ""
            echo "Options:"
            echo "  --headed         Run tests with browser window visible"
            echo "  --debug          Run tests in debug mode"
            echo "  --ui             Open Playwright test UI"
            echo "  --clean          Clean test artifacts after run"
            echo "  --start-services Start required services before testing"
            echo "  --filter <grep>  Filter tests by grep pattern"
            echo "  --project <name> Run tests on specific browser project"
            echo "  --force-browser-install Force reinstall Playwright browsers"
            echo "  --timeout <sec>  Set maximum wait time for services (default: 120)"
            echo "  --help           Show this help message"
            echo ""
            echo "Examples:"
            echo "  $0                      # Run all tests headless"
            echo "  $0 --headed             # Run tests with browser visible"
            echo "  $0 --debug              # Debug tests interactively"
            echo "  $0 --filter 'auth'      # Run only auth tests"
            echo "  $0 --project chromium   # Run tests on Chrome only"
            exit 0
            ;;
        *)
            print_error "Unknown option: $1"
            exit 1
            ;;
    esac
done

print_status "Starting E2E Test Runner"
print_status "Test Mode: $TEST_MODE"

# Check if we need to start services
# Use multiple fallback methods to check if port is open
if [ "$START_SERVICES" = "true" ] || ! (nc -z localhost $API_PORT 2>/dev/null || netcat -z localhost $API_PORT 2>/dev/null || curl -s http://localhost:$API_PORT/health 2>/dev/null); then
    print_status "Starting required services..."
    STARTED_SERVICES="true"
    
    # Start infrastructure
    print_status "Starting Docker services..."
    docker-compose up -d postgres pgbouncer rabbitmq minio
    
    # Wait for database
    wait_for_port $DB_PORT "PostgreSQL" $MAX_WAIT_TIME
    
    # Run database migrations
    print_status "Running database migrations..."
    cd apps/api
    npx prisma migrate deploy
    npx prisma generate
    cd ../..
    
    # Start API and Web servers
    print_status "Starting application servers..."
    npm run dev > dev-output.log 2>&1 &
    DEV_PID=$!
    
    # Wait for services to be ready
    wait_for_port $API_PORT "API Server" $MAX_WAIT_TIME
    wait_for_port $WEB_PORT "Web Server" $MAX_WAIT_TIME
    
    # Additional wait for services to fully initialize
    print_status "Waiting for services to fully initialize..."
    sleep 10  # Increased wait time for stability
    
    # Verify services are responding
    if command -v curl &> /dev/null; then
        print_status "Verifying API health..."
        if curl -s http://localhost:$API_PORT/health | grep -q 'ok\|healthy'; then
            print_status "API is healthy"
        else
            print_warning "API health check did not return expected response"
        fi
    fi
else
    print_status "Services already running, skipping startup"
fi

# Install Playwright browsers if needed
if [ ! -d "$HOME/.cache/ms-playwright" ] || [ "$FORCE_BROWSER_INSTALL" = "true" ]; then
    print_status "Installing Playwright browsers..."
    cd apps/web
    npx playwright install chromium firefox  # Only install necessary browsers
    cd ../..
else
    print_status "Playwright browsers already installed"
fi

# Run tests based on mode
print_status "Running E2E tests..."
cd apps/web

case $TEST_MODE in
    headed)
        print_status "Running tests with browser window..."
        PLAYWRIGHT_BASE_URL=http://localhost:$WEB_PORT npx playwright test --headed $TEST_FILTER
        TEST_EXIT_CODE=$?
        ;;
    debug)
        print_status "Running tests in debug mode..."
        PLAYWRIGHT_BASE_URL=http://localhost:$WEB_PORT npx playwright test --debug $TEST_FILTER
        TEST_EXIT_CODE=$?
        ;;
    ui)
        print_status "Opening Playwright Test UI..."
        PLAYWRIGHT_BASE_URL=http://localhost:$WEB_PORT npx playwright test --ui
        TEST_EXIT_CODE=$?
        ;;
    *)
        print_status "Running tests in headless mode..."
        PLAYWRIGHT_BASE_URL=http://localhost:$WEB_PORT npx playwright test $TEST_FILTER
        TEST_EXIT_CODE=$?
        ;;
esac

# Generate and display report if tests were run
if [ -f "test-results.json" ]; then
    print_status "Test execution completed"
    
    # Parse test results
    if command -v jq &> /dev/null; then
        TOTAL_TESTS=$(jq '.suites | map(.specs | length) | add' test-results.json)
        PASSED_TESTS=$(jq '[.suites[].specs[].tests[] | select(.status == "passed")] | length' test-results.json 2>/dev/null || echo "0")
        FAILED_TESTS=$(jq '[.suites[].specs[].tests[] | select(.status == "failed")] | length' test-results.json 2>/dev/null || echo "0")
        
        print_status "Test Results Summary:"
        echo -e "  Total:  $TOTAL_TESTS"
        echo -e "  ${GREEN}Passed: $PASSED_TESTS${NC}"
        if [ "$FAILED_TESTS" -gt 0 ]; then
            echo -e "  ${RED}Failed: $FAILED_TESTS${NC}"
        fi
    fi
    
    # Show report if tests failed
    if [ $TEST_EXIT_CODE -ne 0 ]; then
        print_warning "Some tests failed. Opening HTML report..."
        npx playwright show-report
    fi
fi

# Return with test exit code
exit $TEST_EXIT_CODE