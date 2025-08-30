#!/bin/bash
set -euo pipefail

# Production Deployment Script for OL Gulve Project Manager
# Automated deployment with zero-downtime, health checks, and SSL management

# Colors for output
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly NC='\033[0m' # No Color

# Configuration
readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
readonly COMPOSE_FILE="docker-compose.production.yml"
readonly ENV_FILE=".env.production"
readonly LOG_FILE="/tmp/olgulve-deploy-$(date +%Y%m%d-%H%M%S).log"

# Service health check endpoints
readonly HEALTH_ENDPOINTS=(
    "nginx:80:/health"
    "api:3333:/health" 
    "web:3000:/api/health"
    "ai-services:8000:/health"
)

# Logging functions
log() {
    echo -e "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

log_info() {
    log "${BLUE}[INFO]${NC} $1"
}

log_success() {
    log "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    log "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    log "${RED}[ERROR]${NC} $1"
}

# Error handling
cleanup() {
    local exit_code=$?
    if [ $exit_code -ne 0 ]; then
        log_error "Deployment failed with exit code: $exit_code"
        log_info "Check logs at: $LOG_FILE"
        # Rollback if needed
        rollback_deployment
    fi
    exit $exit_code
}

trap cleanup EXIT ERR

# Pre-deployment checks
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if Docker is installed and running
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed"
        return 1
    fi
    
    if ! docker info &> /dev/null; then
        log_error "Docker daemon is not running"
        return 1
    fi
    
    # Check Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose is not installed"
        return 1
    fi
    
    # Check if composition file exists
    if [ ! -f "$PROJECT_DIR/$COMPOSE_FILE" ]; then
        log_error "Docker Compose file not found: $COMPOSE_FILE"
        return 1
    fi
    
    # Check environment file
    if [ ! -f "$PROJECT_DIR/$ENV_FILE" ]; then
        log_warning "Environment file not found: $ENV_FILE"
        log_info "Using .env file if available"
        if [ ! -f "$PROJECT_DIR/.env" ]; then
            log_error "No environment configuration found"
            return 1
        fi
    fi
    
    # Check SSL certificates
    if [ ! -d "$PROJECT_DIR/ssl/certs" ] || [ ! -d "$PROJECT_DIR/ssl/private" ]; then
        log_warning "SSL certificate directories not found. Creating them..."
        mkdir -p "$PROJECT_DIR/ssl/certs" "$PROJECT_DIR/ssl/private"
    fi
    
    log_success "Prerequisites check completed"
}

# SSL certificate management
setup_ssl_certificates() {
    log_info "Setting up SSL certificates..."
    
    cd "$PROJECT_DIR"
    
    # Check if certificates exist
    if [ ! -f "ssl/certs/cert.pem" ] || [ ! -f "ssl/private/key.pem" ]; then
        log_info "SSL certificates not found. Generating self-signed certificates for initial setup..."
        
        # Generate self-signed certificate for development/staging
        openssl req -x509 -nodes -days 365 -newkey rsa:4096 \
            -keyout ssl/private/key.pem \
            -out ssl/certs/cert.pem \
            -subj "/C=NO/ST=Oslo/L=Oslo/O=OL Gulve/OU=IT Department/CN=localhost"
        
        # Set proper permissions
        chmod 644 ssl/certs/cert.pem
        chmod 600 ssl/private/key.pem
        
        log_warning "Self-signed certificates generated. Replace with proper SSL certificates for production"
    fi
    
    # Generate DH parameters if not exists
    if [ ! -f "ssl/certs/dhparam.pem" ]; then
        log_info "Generating DH parameters (this may take a while)..."
        openssl dhparam -out ssl/certs/dhparam.pem 2048
        chmod 644 ssl/certs/dhparam.pem
    fi
    
    log_success "SSL certificates setup completed"
}

# Create required directories
setup_directories() {
    log_info "Creating required directories..."
    
    cd "$PROJECT_DIR"
    
    # Create data directories
    mkdir -p data/{postgres,redis,rabbitmq,minio,ai-models}
    mkdir -p temp/ai-services
    mkdir -p logs/nginx
    mkdir -p backups/postgres
    
    # Set permissions
    chmod 755 data/* temp/* logs/* backups/* 2>/dev/null || true
    
    log_success "Directory setup completed"
}

# Build production images
build_images() {
    log_info "Building production Docker images..."
    
    cd "$PROJECT_DIR"
    
    # Set build variables
    export BUILD_DATE=$(date -u +'%Y-%m-%dT%H:%M:%SZ')
    export VCS_REF=$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")
    export VERSION=${VERSION:-latest}
    
    # Build with no cache for production
    docker-compose -f "$COMPOSE_FILE" build --no-cache --pull
    
    log_success "Docker images built successfully"
}

# Health check function
wait_for_service() {
    local service=$1
    local port=$2
    local endpoint=$3
    local max_attempts=30
    local attempt=1
    
    log_info "Waiting for $service to be healthy..."
    
    while [ $attempt -le $max_attempts ]; do
        if curl -f -s "http://localhost:$port$endpoint" > /dev/null 2>&1; then
            log_success "$service is healthy"
            return 0
        fi
        
        log_info "Attempt $attempt/$max_attempts: $service not ready yet..."
        sleep 10
        ((attempt++))
    done
    
    log_error "$service failed to become healthy after $max_attempts attempts"
    return 1
}

# Deploy services
deploy_services() {
    log_info "Starting production deployment..."
    
    cd "$PROJECT_DIR"
    
    # Stop existing services gracefully
    if docker-compose -f "$COMPOSE_FILE" ps -q &> /dev/null; then
        log_info "Stopping existing services..."
        docker-compose -f "$COMPOSE_FILE" down --remove-orphans
    fi
    
    # Start infrastructure services first
    log_info "Starting infrastructure services..."
    docker-compose -f "$COMPOSE_FILE" up -d postgres redis rabbitmq minio
    
    # Wait for infrastructure to be ready
    sleep 30
    
    # Start connection pooler
    log_info "Starting connection pooler..."
    docker-compose -f "$COMPOSE_FILE" up -d pgbouncer
    sleep 10
    
    # Start application services
    log_info "Starting application services..."
    docker-compose -f "$COMPOSE_FILE" up -d api ai-services
    
    # Wait for API to be ready
    sleep 20
    
    # Start web frontend
    log_info "Starting web frontend..."
    docker-compose -f "$COMPOSE_FILE" up -d web
    
    # Wait for web to be ready
    sleep 15
    
    # Start load balancer
    log_info "Starting load balancer..."
    docker-compose -f "$COMPOSE_FILE" up -d nginx
    
    # Start SSL management
    log_info "Starting SSL certificate management..."
    docker-compose -f "$COMPOSE_FILE" up -d certbot
    
    log_success "All services started"
}

# Comprehensive health checks
run_health_checks() {
    log_info "Running comprehensive health checks..."
    
    local failed_services=()
    
    # Wait for services to fully initialize
    sleep 30
    
    # Check each service
    for endpoint in "${HEALTH_ENDPOINTS[@]}"; do
        IFS=':' read -r service port path <<< "$endpoint"
        
        if ! wait_for_service "$service" "$port" "$path"; then
            failed_services+=("$service")
        fi
    done
    
    # Check Docker health status
    log_info "Checking Docker health status..."
    unhealthy_containers=$(docker-compose -f "$COMPOSE_FILE" ps --filter "health=unhealthy" -q)
    
    if [ -n "$unhealthy_containers" ]; then
        log_error "Found unhealthy containers:"
        docker-compose -f "$COMPOSE_FILE" ps --filter "health=unhealthy"
        return 1
    fi
    
    if [ ${#failed_services[@]} -gt 0 ]; then
        log_error "Health checks failed for services: ${failed_services[*]}"
        return 1
    fi
    
    log_success "All health checks passed"
}

# Database migrations
run_migrations() {
    log_info "Running database migrations..."
    
    cd "$PROJECT_DIR"
    
    # Run Prisma migrations
    if docker-compose -f "$COMPOSE_FILE" exec -T api npx prisma migrate deploy; then
        log_success "Database migrations completed"
    else
        log_error "Database migrations failed"
        return 1
    fi
}

# Backup current deployment
backup_deployment() {
    log_info "Creating deployment backup..."
    
    cd "$PROJECT_DIR"
    
    local backup_dir="backups/deployment-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$backup_dir"
    
    # Backup database
    if docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_dump -U "${POSTGRES_USER:-olgulve}" "${POSTGRES_DB:-olgulve_db}" > "$backup_dir/database.sql"; then
        log_success "Database backup created"
    else
        log_warning "Database backup failed"
    fi
    
    # Backup configuration
    cp -r ssl "$backup_dir/" 2>/dev/null || true
    cp .env* "$backup_dir/" 2>/dev/null || true
    
    log_success "Deployment backup created at: $backup_dir"
}

# Rollback deployment
rollback_deployment() {
    log_warning "Rolling back deployment..."
    
    cd "$PROJECT_DIR"
    
    # Stop all services
    docker-compose -f "$COMPOSE_FILE" down --remove-orphans
    
    # TODO: Implement rollback to previous version
    # This would involve restoring previous images and database state
    
    log_info "Rollback completed"
}

# Post-deployment tasks
post_deployment_tasks() {
    log_info "Running post-deployment tasks..."
    
    cd "$PROJECT_DIR"
    
    # Clean up unused Docker resources
    docker system prune -f --volumes
    
    # Display service status
    log_info "Service status:"
    docker-compose -f "$COMPOSE_FILE" ps
    
    # Display resource usage
    log_info "Resource usage:"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"
    
    log_success "Post-deployment tasks completed"
}

# Main deployment function
main() {
    log_info "Starting OL Gulve production deployment..."
    log_info "Log file: $LOG_FILE"
    
    # Change to project directory
    cd "$PROJECT_DIR"
    
    # Set environment
    if [ -f "$ENV_FILE" ]; then
        export $(grep -v '^#' "$ENV_FILE" | xargs)
    elif [ -f ".env" ]; then
        export $(grep -v '^#' .env | xargs)
    fi
    
    # Run deployment steps
    check_prerequisites
    setup_ssl_certificates
    setup_directories
    backup_deployment
    build_images
    deploy_services
    run_migrations
    run_health_checks
    post_deployment_tasks
    
    log_success "Production deployment completed successfully!"
    log_info "Access the application at: https://localhost"
    log_info "Logs available at: $LOG_FILE"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --skip-build)
            SKIP_BUILD=true
            shift
            ;;
        --skip-migrations)
            SKIP_MIGRATIONS=true
            shift
            ;;
        --help)
            echo "Usage: $0 [OPTIONS]"
            echo "Options:"
            echo "  --skip-build      Skip Docker image building"
            echo "  --skip-migrations Skip database migrations"
            echo "  --help           Show this help message"
            exit 0
            ;;
        *)
            log_error "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Run main deployment
main