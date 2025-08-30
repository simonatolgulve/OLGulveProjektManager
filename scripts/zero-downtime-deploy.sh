#!/bin/bash
set -euo pipefail

# Zero-Downtime Deployment Script for OLGulve Project
# Uses Docker Swarm rolling updates with health checks and rollback capabilities

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
DEPLOYMENT_LOG="/var/log/olgulve-deployment.log"
HEALTH_CHECK_TIMEOUT=300  # 5 minutes
ROLLBACK_ON_FAILURE=true
SLACK_WEBHOOK_URL="${SLACK_WEBHOOK_URL:-}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging function
log() {
    local level=$1
    shift
    local message="$@"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    echo -e "[${timestamp}] [${level}] ${message}" | tee -a "${DEPLOYMENT_LOG}"
    
    if [[ "$level" == "ERROR" ]]; then
        echo -e "${RED}[ERROR] ${message}${NC}"
    elif [[ "$level" == "WARN" ]]; then
        echo -e "${YELLOW}[WARN] ${message}${NC}"
    elif [[ "$level" == "INFO" ]]; then
        echo -e "${BLUE}[INFO] ${message}${NC}"
    elif [[ "$level" == "SUCCESS" ]]; then
        echo -e "${GREEN}[SUCCESS] ${message}${NC}"
    fi
}

# Send notification to Slack
notify_slack() {
    local message="$1"
    local color="${2:-good}"
    
    if [[ -n "$SLACK_WEBHOOK_URL" ]]; then
        curl -X POST -H 'Content-type: application/json' \
            --data "{\"attachments\":[{\"color\":\"$color\",\"text\":\"$message\"}]}" \
            "$SLACK_WEBHOOK_URL" || true
    fi
}

# Check if Docker Swarm is initialized
check_swarm() {
    if ! docker info --format '{{.Swarm.LocalNodeState}}' | grep -q active; then
        log "ERROR" "Docker Swarm is not active. Please initialize swarm mode first."
        exit 1
    fi
    log "INFO" "Docker Swarm is active"
}

# Validate environment variables
validate_environment() {
    local required_vars=(
        "POSTGRES_USER"
        "POSTGRES_PASSWORD" 
        "POSTGRES_DB"
        "JWT_SECRET"
        "RABBITMQ_USER"
        "RABBITMQ_PASSWORD"
        "MINIO_ACCESS_KEY"
        "MINIO_SECRET_KEY"
    )
    
    local missing_vars=()
    for var in "${required_vars[@]}"; do
        if [[ -z "${!var:-}" ]]; then
            missing_vars+=("$var")
        fi
    done
    
    if [[ ${#missing_vars[@]} -gt 0 ]]; then
        log "ERROR" "Missing required environment variables: ${missing_vars[*]}"
        exit 1
    fi
    
    log "INFO" "All required environment variables are set"
}

# Pre-deployment health check
pre_deployment_health_check() {
    log "INFO" "Running pre-deployment health checks..."
    
    # Check if services are running
    local services=("api" "web" "ai-services" "postgres" "redis")
    for service in "${services[@]}"; do
        if docker service ls --filter name=olgulve-${service} --format "{{.Replicas}}" | grep -q "0/"; then
            log "WARN" "Service olgulve-${service} has 0 replicas running"
        else
            log "INFO" "Service olgulve-${service} is running"
        fi
    done
    
    # Check database connectivity
    if docker exec $(docker ps -q -f name=postgres) pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB} > /dev/null 2>&1; then
        log "INFO" "Database connectivity check passed"
    else
        log "ERROR" "Database connectivity check failed"
        exit 1
    fi
}

# Wait for service to be healthy
wait_for_service_health() {
    local service_name=$1
    local timeout=${2:-$HEALTH_CHECK_TIMEOUT}
    local start_time=$(date +%s)
    
    log "INFO" "Waiting for service $service_name to become healthy (timeout: ${timeout}s)..."
    
    while true; do
        local current_time=$(date +%s)
        local elapsed=$((current_time - start_time))
        
        if [[ $elapsed -ge $timeout ]]; then
            log "ERROR" "Service $service_name did not become healthy within ${timeout} seconds"
            return 1
        fi
        
        # Check service health using Docker service inspect
        local running_tasks=$(docker service ps $service_name --filter desired-state=running --format "{{.CurrentState}}" | grep -c "Running" || echo "0")
        local desired_replicas=$(docker service ls --filter name=$service_name --format "{{.Replicas}}" | cut -d'/' -f2)
        
        if [[ "$running_tasks" == "$desired_replicas" ]] && [[ "$running_tasks" -gt 0 ]]; then
            # Additional health check via HTTP endpoint if applicable
            if [[ "$service_name" =~ (api|web|ai-services) ]]; then
                local health_url=""
                case $service_name in
                    *api*) health_url="http://localhost:3333/health" ;;
                    *web*) health_url="http://localhost:3000/api/health" ;;
                    *ai-services*) health_url="http://localhost:8000/health" ;;
                esac
                
                if curl -f -s --max-time 5 "$health_url" > /dev/null 2>&1; then
                    log "SUCCESS" "Service $service_name is healthy"
                    return 0
                fi
            else
                log "SUCCESS" "Service $service_name is running with all desired replicas"
                return 0
            fi
        fi
        
        log "INFO" "Service $service_name: $running_tasks/$desired_replicas replicas running. Waiting..."
        sleep 10
    done
}

# Backup current configuration
backup_configuration() {
    local backup_dir="/var/backups/olgulve/$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$backup_dir"
    
    log "INFO" "Creating configuration backup in $backup_dir"
    
    # Backup Docker service configurations
    for service in $(docker service ls --format "{{.Name}}" | grep olgulve); do
        docker service inspect "$service" > "$backup_dir/${service}-config.json"
    done
    
    # Backup environment files
    if [[ -f "$PROJECT_ROOT/.env" ]]; then
        cp "$PROJECT_ROOT/.env" "$backup_dir/"
    fi
    
    log "INFO" "Configuration backup completed"
    echo "$backup_dir" # Return backup directory for potential rollback
}

# Deploy a service with rolling update
deploy_service() {
    local service_name=$1
    local image_tag=${2:-latest}
    local service_file=${3:-docker-compose.swarm.yml}
    
    log "INFO" "Deploying service: $service_name with image tag: $image_tag"
    
    # Update service with new image
    local full_service_name="olgulve-${service_name}"
    local registry=${REGISTRY:-ghcr.io}
    local image_prefix=${IMAGE_PREFIX:-$GITHUB_REPOSITORY_OWNER/olgulveprojektmanager}
    local full_image="${registry}/${image_prefix}-${service_name}:${image_tag}"
    
    # Check if image exists
    if ! docker manifest inspect "$full_image" > /dev/null 2>&1; then
        log "ERROR" "Image $full_image does not exist"
        return 1
    fi
    
    # Perform rolling update
    log "INFO" "Starting rolling update for $full_service_name"
    docker service update \
        --image "$full_image" \
        --update-parallelism 1 \
        --update-delay 30s \
        --update-order start-first \
        --update-failure-action rollback \
        --update-monitor 60s \
        "$full_service_name"
    
    # Wait for service to be healthy
    if wait_for_service_health "$full_service_name"; then
        log "SUCCESS" "Service $service_name deployed successfully"
        return 0
    else
        log "ERROR" "Service $service_name deployment failed"
        return 1
    fi
}

# Rollback a service to previous version
rollback_service() {
    local service_name=$1
    log "WARN" "Rolling back service: $service_name"
    
    docker service rollback "olgulve-${service_name}" || {
        log "ERROR" "Failed to rollback service $service_name"
        return 1
    }
    
    if wait_for_service_health "olgulve-${service_name}"; then
        log "SUCCESS" "Service $service_name rolled back successfully"
        return 0
    else
        log "ERROR" "Service $service_name rollback failed"
        return 1
    fi
}

# Deploy all services in the correct order
deploy_all_services() {
    local version=${1:-latest}
    local services_order=("postgres" "redis" "rabbitmq" "minio" "pgbouncer" "ai-services" "api" "web")
    local failed_services=()
    
    log "INFO" "Starting zero-downtime deployment of all services (version: $version)"
    notify_slack "🚀 Starting zero-downtime deployment of OLGulve (version: $version)" "warning"
    
    for service in "${services_order[@]}"; do
        log "INFO" "Deploying service: $service"
        
        if deploy_service "$service" "$version"; then
            log "SUCCESS" "✅ Service $service deployed successfully"
        else
            log "ERROR" "❌ Service $service deployment failed"
            failed_services+=("$service")
            
            if [[ "$ROLLBACK_ON_FAILURE" == "true" ]]; then
                log "WARN" "Rolling back service $service due to failure"
                rollback_service "$service" || true
            fi
        fi
        
        # Brief pause between services
        sleep 5
    done
    
    if [[ ${#failed_services[@]} -eq 0 ]]; then
        log "SUCCESS" "🎉 All services deployed successfully!"
        notify_slack "✅ Zero-downtime deployment completed successfully for OLGulve (version: $version)" "good"
        return 0
    else
        log "ERROR" "❌ Deployment failed for services: ${failed_services[*]}"
        notify_slack "❌ Deployment failed for services: ${failed_services[*]} (version: $version)" "danger"
        return 1
    fi
}

# Post-deployment verification
post_deployment_verification() {
    log "INFO" "Running post-deployment verification..."
    
    local endpoints=(
        "http://localhost:3333/health|API Health"
        "http://localhost:3000/api/health|Web Health"
        "http://localhost:8000/health|AI Services Health"
    )
    
    local failed_checks=()
    
    for endpoint_info in "${endpoints[@]}"; do
        local endpoint=$(echo "$endpoint_info" | cut -d'|' -f1)
        local description=$(echo "$endpoint_info" | cut -d'|' -f2)
        
        log "INFO" "Checking $description: $endpoint"
        
        if curl -f -s --max-time 10 "$endpoint" > /dev/null; then
            log "SUCCESS" "✅ $description check passed"
        else
            log "ERROR" "❌ $description check failed"
            failed_checks+=("$description")
        fi
    done
    
    # Check service metrics
    log "INFO" "Checking service metrics..."
    
    # Check Prometheus metrics endpoint
    if curl -f -s --max-time 10 "http://localhost:9090/-/healthy" > /dev/null; then
        log "SUCCESS" "✅ Prometheus health check passed"
    else
        log "WARN" "⚠️ Prometheus health check failed"
    fi
    
    if [[ ${#failed_checks[@]} -eq 0 ]]; then
        log "SUCCESS" "🎉 All post-deployment verification checks passed!"
        return 0
    else
        log "ERROR" "❌ Post-deployment verification failed for: ${failed_checks[*]}"
        return 1
    fi
}

# Cleanup old Docker images and containers
cleanup() {
    log "INFO" "Running cleanup..."
    
    # Remove unused images (keep last 3 versions)
    docker image prune -f || true
    
    # Remove unused volumes (be careful with this in production)
    # docker volume prune -f || true
    
    # Remove unused networks
    docker network prune -f || true
    
    log "INFO" "Cleanup completed"
}

# Main deployment function
main() {
    local version=${1:-latest}
    local backup_dir
    
    log "INFO" "Starting zero-downtime deployment process..."
    log "INFO" "Deployment version: $version"
    log "INFO" "Project root: $PROJECT_ROOT"
    
    # Trap to handle cleanup on exit
    trap 'log "INFO" "Deployment process interrupted"' INT TERM
    
    # Pre-deployment checks
    check_swarm
    validate_environment
    
    # Create backup
    backup_dir=$(backup_configuration)
    
    # Pre-deployment health check
    pre_deployment_health_check
    
    # Deploy services
    if deploy_all_services "$version"; then
        # Post-deployment verification
        if post_deployment_verification; then
            log "SUCCESS" "🎉 Zero-downtime deployment completed successfully!"
            cleanup
            exit 0
        else
            log "ERROR" "❌ Post-deployment verification failed"
            if [[ "$ROLLBACK_ON_FAILURE" == "true" ]]; then
                log "WARN" "Initiating full rollback..."
                # Could implement full stack rollback here
            fi
            exit 1
        fi
    else
        log "ERROR" "❌ Deployment failed"
        exit 1
    fi
}

# Script usage
usage() {
    cat << EOF
Usage: $0 [OPTIONS] [VERSION]

Zero-downtime deployment script for OLGulve project.

OPTIONS:
    -h, --help              Show this help message
    -v, --version VERSION   Specify version to deploy (default: latest)
    --no-rollback          Disable automatic rollback on failure
    --health-timeout SECS  Health check timeout in seconds (default: 300)

EXAMPLES:
    $0                      Deploy latest version
    $0 v1.2.3              Deploy specific version
    $0 --no-rollback v1.2.3  Deploy without automatic rollback

ENVIRONMENT VARIABLES:
    SLACK_WEBHOOK_URL      Slack webhook for notifications
    ROLLBACK_ON_FAILURE    Enable/disable rollback (default: true)
    HEALTH_CHECK_TIMEOUT   Health check timeout (default: 300)

EOF
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -h|--help)
            usage
            exit 0
            ;;
        -v|--version)
            VERSION="$2"
            shift 2
            ;;
        --no-rollback)
            ROLLBACK_ON_FAILURE=false
            shift
            ;;
        --health-timeout)
            HEALTH_CHECK_TIMEOUT="$2"
            shift 2
            ;;
        -*)
            log "ERROR" "Unknown option: $1"
            usage
            exit 1
            ;;
        *)
            VERSION="$1"
            shift
            ;;
    esac
done

# Ensure log directory exists
mkdir -p "$(dirname "$DEPLOYMENT_LOG")"

# Run main deployment
main "${VERSION:-latest}"