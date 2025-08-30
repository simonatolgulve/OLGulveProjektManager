#!/bin/bash

# OLGulve Project - Docker Environment Fix Script
# Addresses common Docker startup issues

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PROJECT_NAME="olgulveprojektmanager"

# Function to print colored output
print_status() {
    echo -e "${BLUE}[$(date '+%Y-%m-%d %H:%M:%S')] $1${NC}"
}

print_success() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] ✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] ⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] ✗ $1${NC}"
}

# Function to fix network issues
fix_networks() {
    print_status "Fixing Docker network issues..."
    
    # Stop all running containers
    print_status "Stopping all containers..."
    docker-compose -f docker-compose.yml down --remove-orphans 2>/dev/null || true
    docker-compose -f docker-compose.monitoring.yml down --remove-orphans 2>/dev/null || true
    docker-compose -f docker-compose.loadbalancer.yml down --remove-orphans 2>/dev/null || true
    docker-compose -f docker-compose.compliance.yml down --remove-orphans 2>/dev/null || true
    
    # Remove problematic networks
    print_status "Cleaning up problematic networks..."
    networks_to_remove=(
        "${PROJECT_NAME}_frontend"
        "${PROJECT_NAME}_backend"
        "${PROJECT_NAME}_olgulve-network"
        "${PROJECT_NAME}_monitoring"
        "olgulveprojektmanager_default"
    )
    
    for network in "${networks_to_remove[@]}"; do
        if docker network ls --format "table {{.Name}}" | grep -q "^${network}$"; then
            # Force disconnect all containers from network
            containers=$(docker network inspect "${network}" --format '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null || true)
            if [ ! -z "$containers" ]; then
                for container in $containers; do
                    docker network disconnect "${network}" "$container" --force 2>/dev/null || true
                done
            fi
            
            # Remove the network
            if docker network rm "${network}" 2>/dev/null; then
                print_success "Removed network: ${network}"
            else
                print_warning "Could not remove network: ${network}"
            fi
        fi
    done
    
    print_success "Network cleanup completed"
}

# Function to fix environment variables
fix_environment() {
    print_status "Fixing environment configuration..."
    
    if [ ! -f .env ]; then
        print_error ".env file not found!"
        print_status "Please run ./quick-start.sh to generate environment configuration"
        exit 1
    fi
    
    # Validate critical environment variables
    source .env 2>/dev/null || true
    
    local missing_vars=()
    local fixed_vars=()
    
    # Check and fix missing variables
    if [ -z "$REDIS_URL" ]; then
        missing_vars+=("REDIS_URL")
        echo "REDIS_URL=redis://:${REDIS_PASSWORD:-changeme}@localhost:${REDIS_PORT:-6380}" >> .env
        fixed_vars+=("REDIS_URL")
    fi
    
    if [ -z "$NEXTAUTH_SECRET" ]; then
        missing_vars+=("NEXTAUTH_SECRET")
        # Generate a secure secret if openssl is available
        if command -v openssl &> /dev/null; then
            secret=$(openssl rand -base64 32)
        else
            secret="changeme-nextauth-secret-$(date +%s)"
        fi
        echo "NEXTAUTH_SECRET=$secret" >> .env
        fixed_vars+=("NEXTAUTH_SECRET")
    fi
    
    if [ -z "$WAZUH_API_PASSWORD" ]; then
        missing_vars+=("WAZUH_API_PASSWORD")
        echo "WAZUH_API_PASSWORD=${POSTGRES_PASSWORD:-changeme}" >> .env
        fixed_vars+=("WAZUH_API_PASSWORD")
    fi
    
    if [ -z "$SECURITY_ALERT_WEBHOOK" ]; then
        missing_vars+=("SECURITY_ALERT_WEBHOOK")
        echo "SECURITY_ALERT_WEBHOOK=" >> .env
        fixed_vars+=("SECURITY_ALERT_WEBHOOK")
    fi
    
    if [ -z "$SECURITY_SLACK_WEBHOOK" ]; then
        missing_vars+=("SECURITY_SLACK_WEBHOOK")
        echo "SECURITY_SLACK_WEBHOOK=" >> .env
        fixed_vars+=("SECURITY_SLACK_WEBHOOK")
    fi
    
    if [ -z "$LOG_ARCHIVE_S3_BUCKET" ]; then
        missing_vars+=("LOG_ARCHIVE_S3_BUCKET")
        echo "LOG_ARCHIVE_S3_BUCKET=" >> .env
        fixed_vars+=("LOG_ARCHIVE_S3_BUCKET")
    fi
    
    if [ ${#missing_vars[@]} -gt 0 ]; then
        print_warning "Fixed missing environment variables: ${fixed_vars[*]}"
    else
        print_success "All environment variables are present"
    fi
}

# Function to fix Docker Compose version attributes
fix_compose_versions() {
    print_status "Removing obsolete version attributes from compose files..."
    
    compose_files=(
        "docker-compose.yml"
        "docker-compose.monitoring.yml"
        "docker-compose.loadbalancer.yml"
        "docker-compose.compliance.yml"
        "docker-compose.prod.yml"
        "apps/ai-services/docker-compose.yml"
        "apps/ai-services/docker-compose.workers.yml"
        "apps/ai-services/mlflow/docker-compose.mlflow.yml"
    )
    
    for file in "${compose_files[@]}"; do
        if [ -f "$file" ]; then
            if grep -q "^version:" "$file"; then
                sed -i '/^version:/d' "$file"
                print_success "Removed version attribute from: $file"
            fi
        fi
    done
}

# Function to clean Docker system
clean_docker_system() {
    print_status "Cleaning Docker system..."
    
    # Remove unused containers, networks, images, and build cache
    docker system prune -f --volumes 2>/dev/null || true
    
    # Remove dangling images
    docker image prune -f 2>/dev/null || true
    
    print_success "Docker system cleanup completed"
}

# Function to test configuration
test_configuration() {
    print_status "Testing Docker Compose configuration..."
    
    # Test main compose file
    if docker-compose config --quiet 2>/dev/null; then
        print_success "Main compose file configuration is valid"
    else
        print_error "Main compose file has configuration errors"
        docker-compose config 2>&1 | head -10
    fi
    
    # Test monitoring compose file
    if docker-compose -f docker-compose.monitoring.yml config --quiet 2>/dev/null; then
        print_success "Monitoring compose file configuration is valid"
    else
        print_warning "Monitoring compose file has configuration issues"
    fi
    
    # Test environment variables
    source .env 2>/dev/null || true
    
    local required_vars=("POSTGRES_PASSWORD" "REDIS_PASSWORD" "NEXTAUTH_SECRET" "REDIS_URL")
    local all_present=true
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            print_error "Missing required variable: $var"
            all_present=false
        fi
    done
    
    if $all_present; then
        print_success "All required environment variables are set"
    fi
}

# Function to show usage
show_usage() {
    echo "OLGulve Docker Fix Script"
    echo ""
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --help, -h              Show this help message"
    echo "  --networks-only         Fix only network issues"
    echo "  --env-only              Fix only environment issues"
    echo "  --versions-only         Fix only compose version issues"
    echo "  --clean-system          Perform Docker system cleanup"
    echo "  --test-only             Only test configuration, no fixes"
    echo ""
    echo "This script fixes common Docker startup issues:"
    echo "  • Network conflicts and labeling issues"
    echo "  • Missing environment variables"
    echo "  • Obsolete Docker Compose version attributes"
    echo "  • Docker system cleanup"
    echo ""
}

# Parse command line arguments
NETWORKS_ONLY=false
ENV_ONLY=false
VERSIONS_ONLY=false
CLEAN_SYSTEM=false
TEST_ONLY=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --help|-h)
            show_usage
            exit 0
            ;;
        --networks-only)
            NETWORKS_ONLY=true
            shift
            ;;
        --env-only)
            ENV_ONLY=true
            shift
            ;;
        --versions-only)
            VERSIONS_ONLY=true
            shift
            ;;
        --clean-system)
            CLEAN_SYSTEM=true
            shift
            ;;
        --test-only)
            TEST_ONLY=true
            shift
            ;;
        *)
            print_error "Unknown option: $1"
            show_usage
            exit 1
            ;;
    esac
done

# Main execution
main() {
    print_status "OLGulve Docker Fix Script Starting..."
    echo ""
    
    if [ "$TEST_ONLY" = true ]; then
        test_configuration
        exit 0
    fi
    
    if [ "$NETWORKS_ONLY" = true ]; then
        fix_networks
    elif [ "$ENV_ONLY" = true ]; then
        fix_environment
    elif [ "$VERSIONS_ONLY" = true ]; then
        fix_compose_versions
    elif [ "$CLEAN_SYSTEM" = true ]; then
        clean_docker_system
    else
        # Run all fixes
        fix_networks
        fix_environment
        fix_compose_versions
        
        if [ "$CLEAN_SYSTEM" = true ]; then
            clean_docker_system
        fi
    fi
    
    # Always test configuration at the end
    echo ""
    test_configuration
    
    print_success "Docker fix script completed successfully!"
    echo ""
    print_status "You can now run: ./start-all.sh"
}

# Run main function
main "$@"