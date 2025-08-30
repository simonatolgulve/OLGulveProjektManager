#!/bin/bash

# Service Scaling Script for OLGulve Load Balancer
# This script allows dynamic scaling of services through Traefik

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

# Show usage
show_usage() {
    echo -e "${BLUE}OLGulve Service Scaling Tool${NC}"
    echo -e "${BLUE}===========================${NC}"
    echo
    echo "Usage: $0 <service> <replicas> [options]"
    echo
    echo "Services:"
    echo "  api         - Scale API service"
    echo "  web         - Scale Web frontend"  
    echo "  ai-services - Scale AI services"
    echo "  all         - Scale all services (replicas applies to each)"
    echo
    echo "Options:"
    echo "  --check     - Check current status without scaling"
    echo "  --help      - Show this help message"
    echo
    echo "Examples:"
    echo "  $0 api 5              # Scale API to 5 replicas"
    echo "  $0 web 3              # Scale Web to 3 replicas" 
    echo "  $0 all 2              # Scale all services to 2 replicas each"
    echo "  $0 api --check        # Check current API scaling"
}

# Check current service status
check_service_status() {
    local service="$1"
    
    cd "$PROJECT_ROOT"
    
    case "$service" in
        "api")
            print_status "API Service Status:"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps api
            ;;
        "web")
            print_status "Web Service Status:"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps web
            ;;
        "ai-services")
            print_status "AI Services Status:"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps ai-services
            ;;
        "all")
            print_status "All Services Status:"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps api web ai-services
            ;;
        *)
            print_error "Unknown service: $service"
            return 1
            ;;
    esac
}

# Scale a specific service
scale_service() {
    local service="$1"
    local replicas="$2"
    
    # Validate replica count
    if ! [[ "$replicas" =~ ^[1-9][0-9]*$ ]]; then
        print_error "Invalid replica count: $replicas (must be positive integer)"
        return 1
    fi
    
    if [[ $replicas -gt 10 ]]; then
        print_warning "High replica count ($replicas) may consume significant resources"
        read -p "Continue? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            print_status "Scaling cancelled"
            return 0
        fi
    fi
    
    cd "$PROJECT_ROOT"
    
    case "$service" in
        "api")
            print_status "Scaling API service to $replicas replicas..."
            export API_REPLICAS="$replicas"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d --scale api="$replicas" api
            ;;
        "web")
            print_status "Scaling Web service to $replicas replicas..."
            export WEB_REPLICAS="$replicas"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d --scale web="$replicas" web
            ;;
        "ai-services")
            print_status "Scaling AI services to $replicas replicas..."
            export AI_REPLICAS="$replicas"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d --scale ai-services="$replicas" ai-services
            ;;
        "all")
            print_status "Scaling all services to $replicas replicas each..."
            export API_REPLICAS="$replicas"
            export WEB_REPLICAS="$replicas"
            export AI_REPLICAS="$replicas"
            docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik up -d --scale api="$replicas" --scale web="$replicas" --scale ai-services="$replicas" api web ai-services
            ;;
        *)
            print_error "Unknown service: $service"
            return 1
            ;;
    esac
    
    # Wait for services to stabilize
    print_status "Waiting for services to stabilize..."
    sleep 10
    
    # Update environment file with new replica counts
    update_env_file "$service" "$replicas"
    
    print_status "Scaling completed successfully!"
}

# Update environment file with new replica counts
update_env_file() {
    local service="$1"
    local replicas="$2"
    local env_file="$PROJECT_ROOT/.env.traefik"
    
    if [[ ! -f "$env_file" ]]; then
        print_warning "Environment file not found: $env_file"
        return 0
    fi
    
    case "$service" in
        "api")
            sed -i "s/^API_REPLICAS=.*/API_REPLICAS=$replicas/" "$env_file"
            ;;
        "web")
            sed -i "s/^WEB_REPLICAS=.*/WEB_REPLICAS=$replicas/" "$env_file"
            ;;
        "ai-services")
            sed -i "s/^AI_REPLICAS=.*/AI_REPLICAS=$replicas/" "$env_file"
            ;;
        "all")
            sed -i "s/^API_REPLICAS=.*/API_REPLICAS=$replicas/" "$env_file"
            sed -i "s/^WEB_REPLICAS=.*/WEB_REPLICAS=$replicas/" "$env_file"
            sed -i "s/^AI_REPLICAS=.*/AI_REPLICAS=$replicas/" "$env_file"
            ;;
    esac
    
    print_status "Environment file updated"
}

# Test load balancer after scaling
test_load_balancer() {
    local service="$1"
    
    print_status "Testing load balancer for $service..."
    
    case "$service" in
        "api"|"all")
            # Test API endpoints multiple times to verify load balancing
            print_status "Testing API load balancing..."
            local success_count=0
            for i in {1..10}; do
                if curl -s http://localhost/api/health >/dev/null 2>&1; then
                    ((success_count++))
                fi
                sleep 0.5
            done
            print_status "API: $success_count/10 requests successful"
            ;;
    esac
    
    case "$service" in
        "web"|"all")
            # Test web frontend
            print_status "Testing Web load balancing..."
            local success_count=0
            for i in {1..5}; do
                if curl -s http://localhost >/dev/null 2>&1; then
                    ((success_count++))
                fi
                sleep 0.5
            done
            print_status "Web: $success_count/5 requests successful"
            ;;
    esac
    
    # Show Traefik dashboard info
    print_status "Check Traefik dashboard at: http://localhost:8080"
}

# Auto-scaling based on load (basic implementation)
auto_scale() {
    local service="$1"
    local target_cpu="70"  # Target CPU percentage
    local min_replicas="1"
    local max_replicas="5"
    
    print_status "Auto-scaling $service (experimental feature)..."
    print_warning "This is a basic implementation. For production, use Kubernetes HPA or Docker Swarm."
    
    cd "$PROJECT_ROOT"
    
    # Get current CPU usage (simplified)
    local current_cpu
    current_cpu=$(docker stats --no-stream --format "table {{.CPUPerc}}" | grep -v "CPU" | head -1 | tr -d '%')
    
    if [[ -z "$current_cpu" ]]; then
        print_warning "Could not determine CPU usage"
        return 1
    fi
    
    print_status "Current CPU usage: ${current_cpu}%"
    
    # Simple scaling logic
    if (( $(echo "$current_cpu > $target_cpu" | bc -l) )); then
        # Scale up
        local current_replicas
        current_replicas=$(docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps -q "$service" | wc -l)
        local new_replicas=$((current_replicas + 1))
        
        if [[ $new_replicas -le $max_replicas ]]; then
            print_status "Scaling up $service from $current_replicas to $new_replicas replicas"
            scale_service "$service" "$new_replicas"
        else
            print_warning "$service already at maximum replicas ($max_replicas)"
        fi
    elif (( $(echo "$current_cpu < 30" | bc -l) )); then
        # Scale down
        local current_replicas
        current_replicas=$(docker-compose -f docker-compose.yml -f docker-compose.traefik.yml --env-file .env.traefik ps -q "$service" | wc -l)
        local new_replicas=$((current_replicas - 1))
        
        if [[ $new_replicas -ge $min_replicas ]]; then
            print_status "Scaling down $service from $current_replicas to $new_replicas replicas"
            scale_service "$service" "$new_replicas"
        else
            print_warning "$service already at minimum replicas ($min_replicas)"
        fi
    else
        print_status "CPU usage within target range, no scaling needed"
    fi
}

# Main function
main() {
    if [[ $# -eq 0 ]]; then
        show_usage
        exit 1
    fi
    
    local service="$1"
    local replicas_or_option="${2:-}"
    
    # Handle help option
    if [[ "$service" == "--help" ]] || [[ "$service" == "-h" ]]; then
        show_usage
        exit 0
    fi
    
    # Handle check option
    if [[ "$replicas_or_option" == "--check" ]]; then
        check_service_status "$service"
        exit 0
    fi
    
    # Handle auto-scale option
    if [[ "$replicas_or_option" == "--auto" ]]; then
        auto_scale "$service"
        exit 0
    fi
    
    # Handle scaling
    if [[ -z "$replicas_or_option" ]]; then
        print_error "Replica count required"
        show_usage
        exit 1
    fi
    
    print_status "Scaling $service to $replicas_or_option replicas..."
    scale_service "$service" "$replicas_or_option"
    
    echo
    check_service_status "$service"
    
    echo
    test_load_balancer "$service"
}

# Handle interruptions
cleanup() {
    print_warning "Scaling operation interrupted"
    exit 1
}

trap cleanup SIGINT SIGTERM

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
    print_error "Docker is not running. Please start Docker first."
    exit 1
fi

# Check if bc is available for auto-scaling calculations
if ! command -v bc >/dev/null 2>&1; then
    print_warning "bc not available - auto-scaling will not work"
fi

# Run main function
main "$@"