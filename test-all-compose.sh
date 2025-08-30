#!/bin/bash

# OLGulve Project - Docker Compose Test Script
# This script tests all Docker Compose files for syntax and dependency issues

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${BLUE}[TEST] $1${NC}"
}

print_success() {
    echo -e "${GREEN}[PASS] ✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}[WARN] ⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}[FAIL] ✗ $1${NC}"
}

# Test individual compose files
test_compose_file() {
    local file="$1"
    local description="$2"
    
    print_status "Testing $description ($file)"
    
    if [ ! -f "$file" ]; then
        print_error "$file not found"
        return 1
    fi
    
    # Test config validation
    if docker-compose -f "$file" config --quiet; then
        print_success "$description syntax is valid"
    else
        print_error "$description has syntax errors"
        return 1
    fi
    
    return 0
}

# Test network creation
test_networks() {
    print_status "Testing Docker network creation"
    
    # Try to create networks
    docker network create test-frontend 2>/dev/null || true
    docker network create test-backend 2>/dev/null || true
    docker network create test-olgulve-network 2>/dev/null || true
    docker network create test-monitoring 2>/dev/null || true
    
    # Clean up test networks
    docker network rm test-frontend test-backend test-olgulve-network test-monitoring 2>/dev/null || true
    
    print_success "Network creation test passed"
}

# Test port conflicts
test_port_conflicts() {
    print_status "Testing for port conflicts"
    
    local ports=(
        "80:HAProxy HTTP"
        "443:HAProxy HTTPS"
        "3000:Web App"
        "3001:Grafana"
        "3333:API"
        "3334:GDPR API"
        "5432:PostgreSQL"
        "5672:RabbitMQ"
        "6379:Redis"
        "6432:PgBouncer"
        "8000:AI Services"
        "8080:cAdvisor"
        "8404:HAProxy Stats"
        "9000:MinIO API"
        "9001:MinIO Console"
        "9090:Prometheus"
        "9091:Push Gateway"
        "9100:Node Exporter"
        "9113:NGINX Exporter"
        "9115:BlackBox Exporter"
        "9121:Redis Exporter"
        "9187:PostgreSQL Exporter"
        "9200:Elasticsearch"
        "9201:Elasticsearch Compliance"
        "9202:Wazuh Indexer"
        "15672:RabbitMQ Management"
        "16686:Jaeger UI"
        "5601:Kibana"
        "5602:Kibana Compliance"
        "5603:Wazuh Dashboard"
    )
    
    local conflicts=0
    for port_info in "${ports[@]}"; do
        local port=$(echo "$port_info" | cut -d':' -f1)
        local service=$(echo "$port_info" | cut -d':' -f2)
        
        if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null 2>&1 ; then
            print_warning "Port $port is already in use (needed for $service)"
            conflicts=$((conflicts + 1))
        fi
    done
    
    if [ $conflicts -eq 0 ]; then
        print_success "No port conflicts detected"
    else
        print_warning "$conflicts port conflicts found - may cause startup issues"
    fi
}

# Main test function
main() {
    echo "=================================="
    echo "OLGulve Docker Compose Test Suite"
    echo "=================================="
    echo ""
    
    local failed_tests=0
    
    # Test network functionality
    test_networks || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test port conflicts
    test_port_conflicts
    echo ""
    
    # Test main compose file
    test_compose_file "docker-compose.yml" "Main infrastructure" || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test load balancer compose file
    test_compose_file "docker-compose.loadbalancer.yml" "Load balancer" || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test monitoring compose file
    test_compose_file "docker-compose.monitoring.yml" "Monitoring" || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test compliance compose file  
    test_compose_file "docker-compose.compliance.yml" "Compliance" || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test AI services compose files
    test_compose_file "apps/ai-services/docker-compose.yml" "AI Services" || failed_tests=$((failed_tests + 1))
    echo ""
    
    test_compose_file "apps/ai-services/docker-compose.workers.yml" "AI Services Workers" || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Test production compose file
    # Production overrides test (requires main compose file)
    print_status "Testing Production overrides (docker-compose.prod.yml)"
    if docker-compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet; then
        print_success "Production overrides syntax is valid"
    else
        print_error "Production overrides has syntax errors"
        failed_tests=$((failed_tests + 1))
    fi || failed_tests=$((failed_tests + 1))
    echo ""
    
    # Final summary
    if [ $failed_tests -eq 0 ]; then
        print_success "All compose files passed validation!"
        echo ""
        print_status "You can now safely run: ./start-all.sh --core-only"
        echo ""
        print_status "Available startup options:"
        echo "  ./start-all.sh --help                 # Show all options"
        echo "  ./start-all.sh --core-only            # Start only database, redis, rabbitmq, minio"
        echo "  ./start-all.sh --no-monitoring        # Start without monitoring stack"
        echo "  ./start-all.sh --no-compliance        # Start without compliance stack"
        echo "  ./start-all.sh --cleanup --core-only  # Clean start with core services only"
        echo ""
    else
        print_error "$failed_tests test(s) failed. Please fix the issues before starting services."
        exit 1
    fi
}

# Check prerequisites
if ! command -v docker &> /dev/null; then
    print_error "Docker is not installed"
    exit 1
fi

if ! command -v docker-compose &> /dev/null; then
    print_error "docker-compose is not installed"
    exit 1
fi

if ! docker info > /dev/null 2>&1; then
    print_error "Docker is not running"
    exit 1
fi

# Run tests
main "$@"