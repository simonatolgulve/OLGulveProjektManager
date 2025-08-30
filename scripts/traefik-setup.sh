#!/bin/bash

# Traefik Load Balancer Setup Script
# This script initializes the Traefik load balancing infrastructure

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

echo -e "${BLUE}OLGulve Traefik Load Balancer Setup${NC}"
echo -e "${BLUE}====================================${NC}"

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

# Check if Docker is running
check_docker() {
    print_status "Checking Docker..."
    if ! docker info >/dev/null 2>&1; then
        print_error "Docker is not running. Please start Docker first."
        exit 1
    fi
    print_status "Docker is running"
}

# Create required directories
create_directories() {
    print_status "Creating Traefik directories..."
    mkdir -p "$PROJECT_ROOT/traefik/"{dynamic,letsencrypt,logs}
    mkdir -p "$PROJECT_ROOT/traefik/letsencrypt"
    
    # Set proper permissions for letsencrypt directory  
    chmod 700 "$PROJECT_ROOT/traefik/letsencrypt"
    print_status "Directories created"
}

# Create networks
create_networks() {
    print_status "Creating Docker networks..."
    
    # Create traefik-network if it doesn't exist
    if ! docker network ls | grep -q traefik-network; then
        docker network create traefik-network
        print_status "Created traefik-network"
    else
        print_warning "traefik-network already exists"
    fi
    
    # Create olgulve-network if it doesn't exist
    if ! docker network ls | grep -q olgulve-network; then
        docker network create olgulve-network
        print_status "Created olgulve-network"
    else
        print_warning "olgulve-network already exists"
    fi
}

# Initialize SSL certificates
init_ssl() {
    print_status "Initializing SSL certificates..."
    
    # Create acme.json file with proper permissions
    touch "$PROJECT_ROOT/traefik/letsencrypt/acme.json"
    chmod 600 "$PROJECT_ROOT/traefik/letsencrypt/acme.json"
    
    print_status "SSL initialization complete"
}

# Validate configuration
validate_config() {
    print_status "Validating configuration..."
    
    # Check if .env.traefik exists
    if [[ ! -f "$PROJECT_ROOT/.env.traefik" ]]; then
        print_error ".env.traefik file not found"
        return 1
    fi
    
    # Check if docker-compose.traefik.yml exists
    if [[ ! -f "$PROJECT_ROOT/docker-compose.traefik.yml" ]]; then
        print_error "docker-compose.traefik.yml file not found"
        return 1
    fi
    
    # Check if dynamic configuration exists
    if [[ ! -f "$PROJECT_ROOT/traefik/dynamic/middlewares.yml" ]]; then
        print_error "Dynamic middleware configuration not found"
        return 1
    fi
    
    print_status "Configuration validation passed"
}

# Start infrastructure services first
start_infrastructure() {
    print_status "Starting infrastructure services..."
    
    cd "$PROJECT_ROOT"
    
    # Start base infrastructure (postgres, redis, rabbitmq, minio)
    docker-compose up -d postgres pgbouncer rabbitmq redis minio
    
    # Wait for services to be healthy
    print_status "Waiting for infrastructure services to be healthy..."
    
    local max_attempts=60
    local attempt=0
    
    while [[ $attempt -lt $max_attempts ]]; do
        local healthy_services=0
        
        if docker-compose ps postgres | grep -q "healthy"; then
            ((healthy_services++))
        fi
        
        if docker-compose ps rabbitmq | grep -q "healthy"; then
            ((healthy_services++))
        fi
        
        if docker-compose ps redis | grep -q "healthy"; then
            ((healthy_services++))
        fi
        
        if docker-compose ps minio | grep -q "healthy"; then
            ((healthy_services++))
        fi
        
        if [[ $healthy_services -eq 4 ]]; then
            print_status "All infrastructure services are healthy"
            return 0
        fi
        
        ((attempt++))
        sleep 5
    done
    
    print_error "Infrastructure services failed to become healthy within timeout"
    return 1
}

# Start Traefik load balancer
start_traefik() {
    print_status "Starting Traefik load balancer..."
    
    cd "$PROJECT_ROOT"
    
    # Start Traefik with the infrastructure
    docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d traefik
    
    # Wait for Traefik to be healthy
    print_status "Waiting for Traefik to be healthy..."
    local max_attempts=30
    local attempt=0
    
    while [[ $attempt -lt $max_attempts ]]; do
        if curl -s http://localhost:8080/ping >/dev/null 2>&1; then
            print_status "Traefik is healthy and ready"
            return 0
        fi
        
        ((attempt++))
        sleep 2
    done
    
    print_error "Traefik failed to become healthy within timeout"
    return 1
}

# Start application services
start_applications() {
    print_status "Starting application services with load balancing..."
    
    cd "$PROJECT_ROOT"
    
    # Start all services with Traefik configuration
    docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d
    
    print_status "Application services started"
}

# Show service status
show_status() {
    print_status "Service Status:"
    echo
    cd "$PROJECT_ROOT"
    docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps
    
    echo
    print_status "Access URLs:"
    echo -e "  ${GREEN}Traefik Dashboard:${NC} http://localhost:8080"
    echo -e "  ${GREEN}Web Application:${NC} http://localhost (or https with SSL)"
    echo -e "  ${GREEN}API Endpoints:${NC} http://localhost/api (or https with SSL)"
    echo -e "  ${GREEN}AI Services:${NC} http://localhost/ai (or https with SSL)"
    echo
    
    print_status "Load Balancing:"
    echo -e "  ${GREEN}API replicas:${NC} 3 instances"
    echo -e "  ${GREEN}Web replicas:${NC} 2 instances"  
    echo -e "  ${GREEN}AI replicas:${NC} 2 instances"
}

# Test load balancing
test_load_balancing() {
    print_status "Testing load balancing..."
    
    # Wait a moment for services to fully start
    sleep 10
    
    # Test API health endpoint through load balancer
    if curl -s http://localhost/api/health >/dev/null 2>&1; then
        print_status "API load balancing: ✓ Working"
    else
        print_warning "API load balancing: ✗ Not responding"
    fi
    
    # Test web application through load balancer
    if curl -s http://localhost >/dev/null 2>&1; then
        print_status "Web load balancing: ✓ Working"
    else
        print_warning "Web load balancing: ✗ Not responding"
    fi
    
    # Test Traefik dashboard
    if curl -s http://localhost:8080/dashboard/ >/dev/null 2>&1; then
        print_status "Traefik dashboard: ✓ Accessible"
    else
        print_warning "Traefik dashboard: ✗ Not accessible"
    fi
}

# Main execution
main() {
    print_status "Starting Traefik setup process..."
    
    check_docker
    create_directories
    create_networks
    init_ssl
    validate_config
    start_infrastructure
    start_traefik
    start_applications
    
    echo
    print_status "Traefik load balancer setup complete!"
    echo
    
    show_status
    test_load_balancing
    
    echo
    print_status "Setup completed successfully!"
    echo -e "${YELLOW}Note: For production, update SSL configuration and environment variables${NC}"
}

# Handle script termination
cleanup() {
    print_warning "Setup interrupted"
    exit 1
}

trap cleanup SIGINT SIGTERM

# Check if running in CI/automated environment
if [[ "${CI:-false}" == "true" ]]; then
    print_status "Running in CI mode - non-interactive"
fi

# Run main function
main "$@"