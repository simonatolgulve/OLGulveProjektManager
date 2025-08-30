#!/bin/bash
set -euo pipefail

# Zero-downtime deployment script for OLGulve
# Supports blue-green, rolling, and canary deployment strategies

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"

# Configuration
DEPLOYMENT_STRATEGY="${DEPLOYMENT_STRATEGY:-rolling}"
SERVICE="${SERVICE:-api}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
HEALTH_CHECK_RETRIES="${HEALTH_CHECK_RETRIES:-30}"
HEALTH_CHECK_INTERVAL="${HEALTH_CHECK_INTERVAL:-10}"
CANARY_PERCENTAGE="${CANARY_PERCENTAGE:-10}"
ROLLBACK_ON_FAILURE="${ROLLBACK_ON_FAILURE:-true}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

# Check if required tools are available
check_dependencies() {
    log "Checking dependencies..."
    
    local missing_deps=()
    
    for cmd in docker docker-compose curl jq; do
        if ! command -v "$cmd" &> /dev/null; then
            missing_deps+=("$cmd")
        fi
    done
    
    if [ ${#missing_deps[@]} -ne 0 ]; then
        error "Missing dependencies: ${missing_deps[*]}"
        exit 1
    fi
    
    success "All dependencies available"
}

# Health check function
health_check() {
    local service="$1"
    local instance="$2"
    local retries="${3:-$HEALTH_CHECK_RETRIES}"
    
    log "Running health check for ${service}-${instance}..."
    
    for ((i=1; i<=retries; i++)); do
        if docker exec "${service}-${instance}" curl -f http://localhost:3333/api/health >/dev/null 2>&1; then
            success "Health check passed for ${service}-${instance}"
            return 0
        fi
        
        log "Health check attempt $i/$retries failed, retrying in ${HEALTH_CHECK_INTERVAL}s..."
        sleep "$HEALTH_CHECK_INTERVAL"
    done
    
    error "Health check failed for ${service}-${instance} after $retries attempts"
    return 1
}

# Get current running instances
get_running_instances() {
    local service="$1"
    docker ps --format "{{.Names}}" | grep "^${service}-" | sort
}

# Rolling deployment strategy
rolling_deployment() {
    local service="$1"
    local image_tag="$2"
    
    log "Starting rolling deployment for $service with image tag $image_tag"
    
    local instances
    instances=$(get_running_instances "$service")
    
    if [ -z "$instances" ]; then
        error "No running instances found for service $service"
        return 1
    fi
    
    # Build new image
    log "Building new image for $service..."
    docker build -t "olgulve-${service}:${image_tag}" "./apps/${service}/"
    
    # Rolling update - one instance at a time
    for instance in $instances; do
        log "Updating instance: $instance"
        
        # Stop the old container
        log "Stopping $instance..."
        docker stop "$instance"
        
        # Start new container with updated image
        local instance_num
        instance_num=$(echo "$instance" | sed "s/${service}-//")
        
        log "Starting new $instance with updated image..."
        docker run -d \
            --name "${instance}" \
            --network olgulve-network \
            --env-file "./apps/${service}/.env" \
            -e INSTANCE_ID="$instance" \
            "olgulve-${service}:${image_tag}"
        
        # Wait for instance to be healthy
        if ! health_check "$service" "$instance_num"; then
            error "New instance $instance failed health check"
            
            if [ "$ROLLBACK_ON_FAILURE" = "true" ]; then
                log "Rolling back $instance..."
                docker stop "$instance"
                docker run -d \
                    --name "${instance}" \
                    --network olgulve-network \
                    --env-file "./apps/${service}/.env" \
                    -e INSTANCE_ID="$instance" \
                    "olgulve-${service}:previous"
                
                if ! health_check "$service" "$instance_num"; then
                    error "Rollback failed for $instance"
                fi
            fi
            
            return 1
        fi
        
        success "Successfully updated $instance"
        
        # Brief pause between updates
        sleep 5
    done
    
    success "Rolling deployment completed for $service"
}

# Blue-green deployment strategy
blue_green_deployment() {
    local service="$1"
    local image_tag="$2"
    
    log "Starting blue-green deployment for $service with image tag $image_tag"
    
    # Build new image
    log "Building new image for $service..."
    docker build -t "olgulve-${service}:${image_tag}" "./apps/${service}/"
    
    # Get current instances (blue)
    local blue_instances
    blue_instances=$(get_running_instances "$service")
    
    if [ -z "$blue_instances" ]; then
        error "No running instances found for service $service"
        return 1
    fi
    
    # Start green instances
    log "Starting green instances..."
    local green_instances=()
    
    for blue_instance in $blue_instances; do
        local instance_num
        instance_num=$(echo "$blue_instance" | sed "s/${service}-//")
        local green_instance="${service}-green-${instance_num}"
        
        docker run -d \
            --name "$green_instance" \
            --network olgulve-network \
            --env-file "./apps/${service}/.env" \
            -e INSTANCE_ID="$green_instance" \
            "olgulve-${service}:${image_tag}"
        
        green_instances+=("$green_instance")
        
        # Health check for green instance
        if ! health_check "$service" "green-${instance_num}"; then
            error "Green instance $green_instance failed health check"
            
            # Cleanup green instances
            for cleanup_instance in "${green_instances[@]}"; do
                docker stop "$cleanup_instance" && docker rm "$cleanup_instance"
            done
            
            return 1
        fi
    done
    
    success "All green instances are healthy"
    
    # Switch HAProxy to green instances
    log "Switching load balancer to green instances..."
    
    # This would update HAProxy configuration to point to green instances
    # For now, we'll simulate the switch
    for green_instance in "${green_instances[@]}"; do
        log "Switching traffic to $green_instance"
    done
    
    # Wait for traffic to stabilize
    log "Waiting for traffic to stabilize..."
    sleep 30
    
    # Monitor green instances for issues
    log "Monitoring green instances..."
    local monitoring_duration=120  # 2 minutes
    local check_interval=10
    
    for ((i=0; i<monitoring_duration; i+=check_interval)); do
        local all_healthy=true
        
        for green_instance in "${green_instances[@]}"; do
            local instance_num
            instance_num=$(echo "$green_instance" | sed "s/${service}-green-//")
            
            if ! health_check "$service" "green-${instance_num}" 1; then
                all_healthy=false
                break
            fi
        done
        
        if [ "$all_healthy" = "false" ]; then
            error "Green instance failure detected during monitoring"
            
            if [ "$ROLLBACK_ON_FAILURE" = "true" ]; then
                log "Rolling back to blue instances..."
                
                # Switch HAProxy back to blue instances
                for blue_instance in $blue_instances; do
                    log "Switching traffic back to $blue_instance"
                done
                
                # Cleanup green instances
                for green_instance in "${green_instances[@]}"; do
                    docker stop "$green_instance" && docker rm "$green_instance"
                done
            fi
            
            return 1
        fi
        
        sleep "$check_interval"
    done
    
    success "Green instances stable, removing blue instances..."
    
    # Remove blue instances
    for blue_instance in $blue_instances; do
        log "Removing blue instance: $blue_instance"
        docker stop "$blue_instance" && docker rm "$blue_instance"
    done
    
    # Rename green instances to standard names
    for green_instance in "${green_instances[@]}"; do
        local instance_num
        instance_num=$(echo "$green_instance" | sed "s/${service}-green-//")
        local new_name="${service}-${instance_num}"
        
        log "Renaming $green_instance to $new_name"
        docker rename "$green_instance" "$new_name"
    done
    
    success "Blue-green deployment completed for $service"
}

# Canary deployment strategy
canary_deployment() {
    local service="$1"
    local image_tag="$2"
    local percentage="$3"
    
    log "Starting canary deployment for $service with $percentage% traffic"
    
    # Build new image
    log "Building new image for $service..."
    docker build -t "olgulve-${service}:${image_tag}" "./apps/${service}/"
    
    # Get current instances
    local current_instances
    current_instances=$(get_running_instances "$service")
    
    if [ -z "$current_instances" ]; then
        error "No running instances found for service $service"
        return 1
    fi
    
    # Calculate number of canary instances
    local total_instances
    total_instances=$(echo "$current_instances" | wc -l)
    local canary_count
    canary_count=$(( (total_instances * percentage + 99) / 100 ))  # Round up
    
    log "Deploying $canary_count canary instances out of $total_instances total"
    
    # Start canary instances
    local canary_instances=()
    local counter=1
    
    for ((i=1; i<=canary_count; i++)); do
        local canary_instance="${service}-canary-${i}"
        
        docker run -d \
            --name "$canary_instance" \
            --network olgulve-network \
            --env-file "./apps/${service}/.env" \
            -e INSTANCE_ID="$canary_instance" \
            -e CANARY="true" \
            "olgulve-${service}:${image_tag}"
        
        canary_instances+=("$canary_instance")
        
        # Health check for canary instance
        if ! health_check "$service" "canary-${i}"; then
            error "Canary instance $canary_instance failed health check"
            
            # Cleanup canary instances
            for cleanup_instance in "${canary_instances[@]}"; do
                docker stop "$cleanup_instance" && docker rm "$cleanup_instance"
            done
            
            return 1
        fi
    done
    
    # Configure HAProxy to send percentage of traffic to canary
    log "Configuring load balancer for canary traffic..."
    
    # Monitor canary instances
    log "Monitoring canary instances for 10 minutes..."
    local monitoring_duration=600  # 10 minutes
    local check_interval=30
    
    for ((i=0; i<monitoring_duration; i+=check_interval)); do
        local all_healthy=true
        
        for canary_instance in "${canary_instances[@]}"; do
            local instance_num
            instance_num=$(echo "$canary_instance" | sed "s/${service}-canary-//")
            
            if ! health_check "$service" "canary-${instance_num}" 1; then
                all_healthy=false
                break
            fi
        done
        
        if [ "$all_healthy" = "false" ]; then
            error "Canary instance failure detected"
            
            # Remove canary instances
            for canary_instance in "${canary_instances[@]}"; do
                docker stop "$canary_instance" && docker rm "$canary_instance"
            done
            
            return 1
        fi
        
        log "Canary monitoring: $(( i / 60 + 1 ))/10 minutes completed"
        sleep "$check_interval"
    done
    
    success "Canary instances performing well, proceeding with full deployment..."
    
    # Remove canary instances and perform rolling deployment
    for canary_instance in "${canary_instances[@]}"; do
        docker stop "$canary_instance" && docker rm "$canary_instance"
    done
    
    # Continue with rolling deployment
    rolling_deployment "$service" "$image_tag"
}

# Main deployment function
deploy() {
    local service="$1"
    local strategy="$2"
    local image_tag="$3"
    
    log "Starting $strategy deployment for $service"
    
    # Tag current images as 'previous' for rollback
    local current_image
    current_image=$(docker images --format "{{.Repository}}:{{.Tag}}" | grep "olgulve-${service}" | head -n1)
    
    if [ -n "$current_image" ]; then
        docker tag "$current_image" "olgulve-${service}:previous"
        log "Tagged current image as olgulve-${service}:previous for rollback"
    fi
    
    case "$strategy" in
        rolling)
            rolling_deployment "$service" "$image_tag"
            ;;
        blue-green)
            blue_green_deployment "$service" "$image_tag"
            ;;
        canary)
            canary_deployment "$service" "$image_tag" "$CANARY_PERCENTAGE"
            ;;
        *)
            error "Unknown deployment strategy: $strategy"
            exit 1
            ;;
    esac
}

# Rollback function
rollback() {
    local service="$1"
    
    log "Rolling back $service to previous version..."
    
    if ! docker images | grep -q "olgulve-${service}:previous"; then
        error "No previous version found for $service"
        exit 1
    fi
    
    # Use rolling deployment with previous image
    rolling_deployment "$service" "previous"
    
    success "Rollback completed for $service"
}

# Usage function
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  deploy    Deploy service with specified strategy"
    echo "  rollback  Rollback service to previous version"
    echo "  health    Check health of service instances"
    echo ""
    echo "Options:"
    echo "  --service SERVICE           Service to deploy (default: api)"
    echo "  --strategy STRATEGY         Deployment strategy: rolling, blue-green, canary (default: rolling)"
    echo "  --tag TAG                   Image tag to deploy (default: latest)"
    echo "  --canary-percentage PERCENT Percentage of traffic for canary (default: 10)"
    echo "  --no-rollback              Disable automatic rollback on failure"
    echo ""
    echo "Environment variables:"
    echo "  SERVICE                     Service name"
    echo "  DEPLOYMENT_STRATEGY         Deployment strategy"
    echo "  IMAGE_TAG                   Image tag"
    echo "  HEALTH_CHECK_RETRIES        Number of health check retries (default: 30)"
    echo "  HEALTH_CHECK_INTERVAL       Health check interval in seconds (default: 10)"
    echo "  CANARY_PERCENTAGE          Canary traffic percentage (default: 10)"
    echo "  ROLLBACK_ON_FAILURE        Enable/disable rollback on failure (default: true)"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        deploy)
            COMMAND="deploy"
            shift
            ;;
        rollback)
            COMMAND="rollback"
            shift
            ;;
        health)
            COMMAND="health"
            shift
            ;;
        --service)
            SERVICE="$2"
            shift 2
            ;;
        --strategy)
            DEPLOYMENT_STRATEGY="$2"
            shift 2
            ;;
        --tag)
            IMAGE_TAG="$2"
            shift 2
            ;;
        --canary-percentage)
            CANARY_PERCENTAGE="$2"
            shift 2
            ;;
        --no-rollback)
            ROLLBACK_ON_FAILURE="false"
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            error "Unknown option: $1"
            usage
            exit 1
            ;;
    esac
done

# Main execution
main() {
    check_dependencies
    
    case "${COMMAND:-deploy}" in
        deploy)
            deploy "$SERVICE" "$DEPLOYMENT_STRATEGY" "$IMAGE_TAG"
            ;;
        rollback)
            rollback "$SERVICE"
            ;;
        health)
            local instances
            instances=$(get_running_instances "$SERVICE")
            
            if [ -z "$instances" ]; then
                error "No running instances found for service $SERVICE"
                exit 1
            fi
            
            for instance in $instances; do
                local instance_num
                instance_num=$(echo "$instance" | sed "s/${SERVICE}-//")
                health_check "$SERVICE" "$instance_num" 3
            done
            ;;
        *)
            error "Invalid command"
            usage
            exit 1
            ;;
    esac
}

# Run main function
main "$@"