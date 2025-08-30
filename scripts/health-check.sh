#!/bin/bash
set -euo pipefail

# Health Check Script for OL Gulve Project Manager
# Comprehensive monitoring of all system components

# Colors for output
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly NC='\033[0m' # No Color

# Configuration
readonly COMPOSE_FILE="docker-compose.production.yml"
readonly TIMEOUT=10

# Service endpoints for health checks
declare -A HEALTH_ENDPOINTS=(
    ["nginx"]="localhost:80:/health"
    ["api"]="localhost:3333:/health"
    ["web"]="localhost:3000:/api/health"
    ["ai-services"]="localhost:8000:/health"
)

declare -A SERVICE_PORTS=(
    ["postgres"]="5432"
    ["redis"]="6379"
    ["rabbitmq"]="5672"
    ["minio"]="9000"
)

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if service is running
check_container() {
    local service=$1
    local container_name="olgulve-${service}-prod"
    
    if docker ps --format "table {{.Names}}" | grep -q "^${container_name}$"; then
        log_success "Container $service is running"
        return 0
    else
        log_error "Container $service is not running"
        return 1
    fi
}

# Check HTTP endpoint
check_http_endpoint() {
    local service=$1
    local endpoint=${HEALTH_ENDPOINTS[$service]}
    local host=$(echo $endpoint | cut -d: -f1)
    local port=$(echo $endpoint | cut -d: -f2)
    local path=$(echo $endpoint | cut -d: -f3)
    
    if curl -f -s --connect-timeout $TIMEOUT --max-time $TIMEOUT "http://$host:$port$path" > /dev/null; then
        log_success "HTTP health check for $service passed"
        return 0
    else
        log_error "HTTP health check for $service failed"
        return 1
    fi
}

# Check service port
check_service_port() {
    local service=$1
    local port=${SERVICE_PORTS[$service]}
    
    if timeout $TIMEOUT bash -c "</dev/tcp/localhost/$port"; then
        log_success "Port check for $service:$port passed"
        return 0
    else
        log_error "Port check for $service:$port failed"
        return 1
    fi
}

# Check Docker health status
check_docker_health() {
    local service=$1
    local container_name="olgulve-${service}-prod"
    
    local health_status=$(docker inspect --format='{{.State.Health.Status}}' "$container_name" 2>/dev/null || echo "no-healthcheck")
    
    case $health_status in
        "healthy")
            log_success "Docker health check for $service passed"
            return 0
            ;;
        "unhealthy")
            log_error "Docker health check for $service failed"
            return 1
            ;;
        "starting")
            log_warning "Docker health check for $service is still starting"
            return 1
            ;;
        "no-healthcheck")
            log_warning "No Docker health check configured for $service"
            return 0
            ;;
        *)
            log_error "Unknown Docker health status for $service: $health_status"
            return 1
            ;;
    esac
}

# Check database connectivity
check_database() {
    log_info "Checking database connectivity..."
    
    if docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_isready -U "${POSTGRES_USER:-olgulve}" -d "${POSTGRES_DB:-olgulve_db}" > /dev/null; then
        log_success "Database connectivity check passed"
        return 0
    else
        log_error "Database connectivity check failed"
        return 1
    fi
}

# Check Redis connectivity
check_redis() {
    log_info "Checking Redis connectivity..."
    
    if [ -n "${REDIS_PASSWORD:-}" ]; then
        redis_cmd="redis-cli -a $REDIS_PASSWORD ping"
    else
        redis_cmd="redis-cli ping"
    fi
    
    if docker-compose -f "$COMPOSE_FILE" exec -T redis $redis_cmd > /dev/null; then
        log_success "Redis connectivity check passed"
        return 0
    else
        log_error "Redis connectivity check failed"
        return 1
    fi
}

# Check RabbitMQ connectivity
check_rabbitmq() {
    log_info "Checking RabbitMQ connectivity..."
    
    if docker-compose -f "$COMPOSE_FILE" exec -T rabbitmq rabbitmq-diagnostics -q ping > /dev/null; then
        log_success "RabbitMQ connectivity check passed"
        return 0
    else
        log_error "RabbitMQ connectivity check failed"
        return 1
    fi
}

# Check MinIO connectivity
check_minio() {
    log_info "Checking MinIO connectivity..."
    
    if curl -f -s --connect-timeout $TIMEOUT --max-time $TIMEOUT "http://localhost:9000/minio/health/live" > /dev/null; then
        log_success "MinIO connectivity check passed"
        return 0
    else
        log_error "MinIO connectivity check failed"
        return 1
    fi
}

# Check SSL certificates
check_ssl_certificates() {
    log_info "Checking SSL certificates..."
    
    local cert_file="ssl/certs/cert.pem"
    local key_file="ssl/private/key.pem"
    
    if [ ! -f "$cert_file" ]; then
        log_error "SSL certificate not found: $cert_file"
        return 1
    fi
    
    if [ ! -f "$key_file" ]; then
        log_error "SSL private key not found: $key_file"
        return 1
    fi
    
    # Check certificate expiry
    local expiry_date=$(openssl x509 -in "$cert_file" -noout -enddate | cut -d= -f2)
    local expiry_epoch=$(date -d "$expiry_date" +%s)
    local current_epoch=$(date +%s)
    local days_until_expiry=$(( (expiry_epoch - current_epoch) / 86400 ))
    
    if [ $days_until_expiry -lt 30 ]; then
        log_warning "SSL certificate expires in $days_until_expiry days"
    else
        log_success "SSL certificate is valid (expires in $days_until_expiry days)"
    fi
    
    return 0
}

# Check system resources
check_system_resources() {
    log_info "Checking system resources..."
    
    # Check disk usage
    local disk_usage=$(df / | awk 'NR==2{print $5}' | sed 's/%//')
    if [ $disk_usage -gt 80 ]; then
        log_error "High disk usage: ${disk_usage}%"
    else
        log_success "Disk usage is normal: ${disk_usage}%"
    fi
    
    # Check memory usage
    local memory_usage=$(free | awk 'NR==2{printf "%.2f", $3*100/$2}')
    local memory_usage_int=${memory_usage%.*}
    
    if [ $memory_usage_int -gt 80 ]; then
        log_warning "High memory usage: ${memory_usage}%"
    else
        log_success "Memory usage is normal: ${memory_usage}%"
    fi
    
    # Check load average
    local load_avg=$(uptime | awk -F'load average:' '{print $2}' | awk '{print $1}' | sed 's/,//')
    local load_avg_int=${load_avg%.*}
    local cpu_cores=$(nproc)
    
    if [ $load_avg_int -gt $cpu_cores ]; then
        log_warning "High load average: $load_avg (CPU cores: $cpu_cores)"
    else
        log_success "Load average is normal: $load_avg"
    fi
}

# Generate health report
generate_health_report() {
    echo "=================================="
    echo "OL Gulve System Health Report"
    echo "Generated: $(date)"
    echo "=================================="
    echo
    
    # Docker containers status
    echo "Container Status:"
    docker-compose -f "$COMPOSE_FILE" ps
    echo
    
    # Resource usage
    echo "Resource Usage:"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}" | head -10
    echo
    
    # System information
    echo "System Information:"
    echo "Uptime: $(uptime -p)"
    echo "Load: $(uptime | awk -F'load average:' '{print $2}')"
    echo "Memory: $(free -h | awk 'NR==2{printf "%s used, %s available", $3, $7}')"
    echo "Disk: $(df -h / | awk 'NR==2{printf "%s used (%s)", $3, $5}')"
    echo
}

# Main health check function
main() {
    local exit_code=0
    
    echo "Starting comprehensive health check..."
    echo
    
    # Check containers
    for service in nginx postgres redis rabbitmq minio api web ai-services; do
        check_container "$service" || exit_code=1
    done
    
    echo
    
    # Check HTTP endpoints
    for service in "${!HEALTH_ENDPOINTS[@]}"; do
        check_http_endpoint "$service" || exit_code=1
    done
    
    echo
    
    # Check service ports
    for service in "${!SERVICE_PORTS[@]}"; do
        check_service_port "$service" || exit_code=1
    done
    
    echo
    
    # Check Docker health status
    for service in nginx postgres redis rabbitmq minio api web ai-services; do
        check_docker_health "$service" || exit_code=1
    done
    
    echo
    
    # Check specific services
    check_database || exit_code=1
    check_redis || exit_code=1
    check_rabbitmq || exit_code=1
    check_minio || exit_code=1
    check_ssl_certificates || exit_code=1
    
    echo
    
    # Check system resources
    check_system_resources
    
    echo
    
    # Generate report if requested
    if [ "${1:-}" = "--report" ]; then
        generate_health_report
    fi
    
    echo
    if [ $exit_code -eq 0 ]; then
        log_success "All health checks passed!"
    else
        log_error "Some health checks failed!"
    fi
    
    return $exit_code
}

# Parse command line arguments
if [ "${1:-}" = "--help" ]; then
    echo "Usage: $0 [--report] [--help]"
    echo "Options:"
    echo "  --report  Generate detailed health report"
    echo "  --help    Show this help message"
    exit 0
fi

# Run main health check
main "$@"