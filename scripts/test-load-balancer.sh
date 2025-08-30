#!/bin/bash

# Load Balancer Testing Script for OLGulve
# This script tests the Traefik load balancer functionality

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_fail() {
    echo -e "${RED}[FAIL]${NC} $1"
}

# Test configuration
LOAD_BALANCER_URL="http://localhost"
API_URL="$LOAD_BALANCER_URL/api"
WEB_URL="$LOAD_BALANCER_URL"
AI_URL="$LOAD_BALANCER_URL/ai"
TRAEFIK_DASHBOARD_URL="http://localhost:8080"

# Test counters
TOTAL_TESTS=0
PASSED_TESTS=0

# Function to run a test
run_test() {
    local test_name="$1"
    local test_command="$2"
    local expected_result="${3:-0}"
    
    TOTAL_TESTS=$((TOTAL_TESTS + 1))
    
    echo -n "Testing: $test_name... "
    
    if eval "$test_command" >/dev/null 2>&1; then
        local result=$?
        if [[ $result -eq $expected_result ]]; then
            echo -e "${GREEN}PASS${NC}"
            PASSED_TESTS=$((PASSED_TESTS + 1))
            return 0
        else
            echo -e "${RED}FAIL${NC} (exit code: $result)"
            return 1
        fi
    else
        echo -e "${RED}FAIL${NC}"
        return 1
    fi
}

# Function to test HTTP endpoint
test_http_endpoint() {
    local name="$1"
    local url="$2"
    local expected_status="${3:-200}"
    local timeout="${4:-10}"
    
    TOTAL_TESTS=$((TOTAL_TESTS + 1))
    
    echo -n "Testing: $name... "
    
    local status_code
    status_code=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout "$timeout" "$url" || echo "000")
    
    if [[ "$status_code" == "$expected_status" ]]; then
        echo -e "${GREEN}PASS${NC} (HTTP $status_code)"
        PASSED_TESTS=$((PASSED_TESTS + 1))
        return 0
    else
        echo -e "${RED}FAIL${NC} (HTTP $status_code, expected $expected_status)"
        return 1
    fi
}

# Function to test load distribution
test_load_distribution() {
    local service_name="$1"
    local endpoint="$2"
    local num_requests="${3:-20}"
    
    print_status "Testing load distribution for $service_name ($num_requests requests)..."
    
    local success_count=0
    local response_times=()
    
    for ((i=1; i<=num_requests; i++)); do
        local start_time=$(date +%s%3N)
        if curl -s "$endpoint" >/dev/null 2>&1; then
            success_count=$((success_count + 1))
        fi
        local end_time=$(date +%s%3N)
        local response_time=$((end_time - start_time))
        response_times+=("$response_time")
        
        # Small delay between requests
        sleep 0.1
    done
    
    local success_rate=$((success_count * 100 / num_requests))
    local avg_response_time=0
    
    if [[ ${#response_times[@]} -gt 0 ]]; then
        local sum=0
        for time in "${response_times[@]}"; do
            sum=$((sum + time))
        done
        avg_response_time=$((sum / ${#response_times[@]}))
    fi
    
    echo "  Success rate: $success_rate% ($success_count/$num_requests)"
    echo "  Average response time: ${avg_response_time}ms"
    
    if [[ $success_rate -ge 90 ]]; then
        print_success "Load distribution test passed"
        return 0
    else
        print_fail "Load distribution test failed (success rate below 90%)"
        return 1
    fi
}

# Function to check service replicas
check_service_replicas() {
    local service="$1"
    
    cd "$PROJECT_ROOT"
    
    local running_containers
    running_containers=$(docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps -q "$service" 2>/dev/null | wc -l)
    
    echo "  $service: $running_containers replica(s) running"
    
    if [[ $running_containers -gt 1 ]]; then
        return 0
    else
        return 1
    fi
}

# Function to test Traefik dashboard
test_traefik_dashboard() {
    print_status "Testing Traefik dashboard..."
    
    # Test dashboard access
    test_http_endpoint "Traefik Dashboard" "$TRAEFIK_DASHBOARD_URL/dashboard/" 200
    
    # Test API access
    test_http_endpoint "Traefik API" "$TRAEFIK_DASHBOARD_URL/api/overview" 200
    
    # Test ping endpoint
    test_http_endpoint "Traefik Ping" "$TRAEFIK_DASHBOARD_URL/ping" 200
}

# Function to test service health checks
test_health_checks() {
    print_status "Testing service health checks..."
    
    # Test API health
    test_http_endpoint "API Health Check" "$API_URL/health" 200
    
    # Test Web health (if available)
    test_http_endpoint "Web Health Check" "$WEB_URL/api/health" 200
    
    # Test AI health (if available)  
    test_http_endpoint "AI Health Check" "$AI_URL/health" 200 30
}

# Function to test SSL/TLS
test_ssl() {
    print_status "Testing SSL/TLS configuration..."
    
    # Check if HTTPS is properly configured (will fail with self-signed certs)
    if curl -k -s https://localhost >/dev/null 2>&1; then
        print_success "HTTPS endpoint is accessible"
    else
        print_warning "HTTPS endpoint not accessible (expected in development)"
    fi
    
    # Test HTTP to HTTPS redirect
    local redirect_status
    redirect_status=$(curl -s -o /dev/null -w "%{http_code}" http://localhost)
    
    if [[ "$redirect_status" == "301" ]] || [[ "$redirect_status" == "302" ]]; then
        print_success "HTTP to HTTPS redirect is working"
    else
        print_warning "HTTP to HTTPS redirect not configured (status: $redirect_status)"
    fi
}

# Function to test rate limiting
test_rate_limiting() {
    print_status "Testing rate limiting..."
    
    local endpoint="$API_URL/health"
    local rapid_requests=150
    local blocked_count=0
    
    print_status "Sending $rapid_requests rapid requests to test rate limiting..."
    
    for ((i=1; i<=rapid_requests; i++)); do
        local status_code
        status_code=$(curl -s -o /dev/null -w "%{http_code}" "$endpoint" || echo "000")
        
        if [[ "$status_code" == "429" ]]; then
            blocked_count=$((blocked_count + 1))
        fi
        
        # No delay - rapid requests to trigger rate limiting
    done
    
    if [[ $blocked_count -gt 0 ]]; then
        print_success "Rate limiting is working ($blocked_count requests blocked)"
    else
        print_warning "Rate limiting might not be working (no 429 responses)"
    fi
}

# Function to test failover
test_failover() {
    print_status "Testing failover capabilities..."
    
    cd "$PROJECT_ROOT"
    
    # Get current API containers
    local api_containers
    mapfile -t api_containers < <(docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps -q api)
    
    if [[ ${#api_containers[@]} -lt 2 ]]; then
        print_warning "Need at least 2 API replicas to test failover"
        return 1
    fi
    
    # Stop one API container
    local container_to_stop="${api_containers[0]}"
    print_status "Stopping container $container_to_stop to test failover..."
    
    docker stop "$container_to_stop" >/dev/null
    
    # Wait for Traefik to detect the failure
    sleep 5
    
    # Test that API is still available
    local failover_success=true
    for ((i=1; i<=10; i++)); do
        if ! curl -s "$API_URL/health" >/dev/null 2>&1; then
            failover_success=false
            break
        fi
        sleep 1
    done
    
    # Restart the stopped container
    docker start "$container_to_stop" >/dev/null
    sleep 5
    
    if $failover_success; then
        print_success "Failover test passed"
        return 0
    else
        print_fail "Failover test failed"
        return 1
    fi
}

# Function to check Docker services are running
check_docker_services() {
    print_status "Checking Docker services..."
    
    cd "$PROJECT_ROOT"
    
    local services=("traefik" "api" "web" "ai-services")
    local all_running=true
    
    for service in "${services[@]}"; do
        local running_containers
        running_containers=$(docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps -q "$service" 2>/dev/null | wc -l)
        
        if [[ $running_containers -gt 0 ]]; then
            echo "  ✓ $service: $running_containers container(s) running"
        else
            echo "  ✗ $service: no containers running"
            all_running=false
        fi
    done
    
    if $all_running; then
        return 0
    else
        return 1
    fi
}

# Function to show service endpoints
show_service_info() {
    print_status "Service Information:"
    echo
    echo "Load Balancer Endpoints:"
    echo "  Web Application: $WEB_URL"
    echo "  API Services:    $API_URL"
    echo "  AI Services:     $AI_URL"
    echo "  Traefik Dashboard: $TRAEFIK_DASHBOARD_URL"
    echo
    
    print_status "Current Service Replicas:"
    check_service_replicas "api"
    check_service_replicas "web" 
    check_service_replicas "ai-services"
}

# Function to run comprehensive tests
run_comprehensive_tests() {
    echo -e "${BLUE}OLGulve Load Balancer Test Suite${NC}"
    echo -e "${BLUE}=================================${NC}"
    echo
    
    # Reset counters
    TOTAL_TESTS=0
    PASSED_TESTS=0
    
    # Basic connectivity tests
    print_status "Running basic connectivity tests..."
    test_traefik_dashboard
    test_health_checks
    
    echo
    
    # Load distribution tests
    print_status "Running load distribution tests..."
    test_load_distribution "API" "$API_URL/health" 20
    test_load_distribution "Web" "$WEB_URL" 10
    
    echo
    
    # SSL/TLS tests
    test_ssl
    
    echo
    
    # Rate limiting tests
    test_rate_limiting
    
    echo
    
    # Failover tests
    test_failover
    
    echo
    
    # Summary
    print_status "Test Results Summary:"
    echo "  Total Tests: $TOTAL_TESTS"
    echo "  Passed: $PASSED_TESTS"
    echo "  Failed: $((TOTAL_TESTS - PASSED_TESTS))"
    
    local success_rate=$((PASSED_TESTS * 100 / TOTAL_TESTS))
    echo "  Success Rate: $success_rate%"
    
    if [[ $success_rate -ge 80 ]]; then
        print_success "Load balancer is working well!"
        return 0
    else
        print_fail "Load balancer has issues that need attention"
        return 1
    fi
}

# Function to run quick tests
run_quick_tests() {
    print_status "Running quick load balancer tests..."
    
    # Reset counters
    TOTAL_TESTS=0
    PASSED_TESTS=0
    
    # Basic tests
    test_http_endpoint "Traefik Dashboard" "$TRAEFIK_DASHBOARD_URL/ping" 200 5
    test_http_endpoint "API Health" "$API_URL/health" 200 5
    test_http_endpoint "Web Application" "$WEB_URL" 200 10
    
    # Quick load test
    test_load_distribution "API" "$API_URL/health" 5
    
    local success_rate=$((PASSED_TESTS * 100 / TOTAL_TESTS))
    echo
    echo "Quick test success rate: $success_rate%"
    
    if [[ $success_rate -eq 100 ]]; then
        print_success "All quick tests passed!"
        return 0
    else
        print_warning "Some quick tests failed"
        return 1
    fi
}

# Show usage
show_usage() {
    echo -e "${BLUE}OLGulve Load Balancer Test Tool${NC}"
    echo -e "${BLUE}===============================${NC}"
    echo
    echo "Usage: $0 [options]"
    echo
    echo "Options:"
    echo "  --quick         - Run quick tests only"
    echo "  --comprehensive - Run full test suite (default)"
    echo "  --info          - Show service information only"
    echo "  --failover      - Test failover only"
    echo "  --load          - Test load distribution only"
    echo "  --help          - Show this help message"
    echo
    echo "Examples:"
    echo "  $0               # Run comprehensive tests"
    echo "  $0 --quick       # Run quick tests only"
    echo "  $0 --info        # Show service info"
    echo "  $0 --failover    # Test failover only"
}

# Main function
main() {
    local test_type="${1:-comprehensive}"
    
    case "$test_type" in
        "--help"|"-h")
            show_usage
            exit 0
            ;;
        "--info")
            show_service_info
            check_docker_services
            exit 0
            ;;
        "--quick")
            if ! check_docker_services; then
                print_error "Some services are not running. Please start them first."
                exit 1
            fi
            show_service_info
            echo
            run_quick_tests
            ;;
        "--comprehensive"|"")
            if ! check_docker_services; then
                print_error "Some services are not running. Please start them first."
                exit 1
            fi
            show_service_info
            echo
            run_comprehensive_tests
            ;;
        "--failover")
            test_failover
            ;;
        "--load")
            test_load_distribution "API" "$API_URL/health" 20
            test_load_distribution "Web" "$WEB_URL" 10
            ;;
        *)
            print_error "Unknown option: $test_type"
            show_usage
            exit 1
            ;;
    esac
}

# Check dependencies
if ! command -v curl >/dev/null 2>&1; then
    print_error "curl is required but not installed"
    exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
    print_error "docker is required but not installed"
    exit 1
fi

if ! docker info >/dev/null 2>&1; then
    print_error "Docker is not running"
    exit 1
fi

# Run main function
main "$@"