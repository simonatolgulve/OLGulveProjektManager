#!/bin/bash

# OLGulve Project - Orchestrated Docker Compose Startup
# This script starts all services in the correct order to avoid dependency conflicts

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PROJECT_NAME="olgulveprojektmanager"
COMPOSE_PROJECT_NAME="${PROJECT_NAME}"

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

# Function to wait for service health
wait_for_health() {
    local service_name=$1
    local max_attempts=${2:-30}
    local attempt=1
    
    print_status "Waiting for $service_name to be healthy..."
    
    while [ $attempt -le $max_attempts ]; do
        if docker-compose ps -q $service_name > /dev/null 2>&1 && \
           docker-compose ps $service_name | grep -q "Up (healthy)"; then
            print_success "$service_name is healthy"
            return 0
        fi
        
        if [ $attempt -eq $max_attempts ]; then
            print_error "$service_name failed to become healthy after $max_attempts attempts"
            return 1
        fi
        
        echo -n "."
        sleep 5
        attempt=$((attempt + 1))
    done
}

# Function to wait for service to be running
wait_for_running() {
    local service_name=$1
    local max_attempts=${2:-30}
    local attempt=1
    
    print_status "Waiting for $service_name to be running..."
    
    while [ $attempt -le $max_attempts ]; do
        if docker-compose ps -q $service_name > /dev/null 2>&1 && \
           docker-compose ps $service_name | grep -q "Up"; then
            print_success "$service_name is running"
            return 0
        fi
        
        if [ $attempt -eq $max_attempts ]; then
            print_error "$service_name failed to start after $max_attempts attempts"
            return 1
        fi
        
        echo -n "."
        sleep 3
        attempt=$((attempt + 1))
    done
}

# Function to check if port is available
check_port() {
    local port=$1
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null ; then
        print_warning "Port $port is already in use"
        return 1
    fi
    return 0
}

# Function to stop all services
cleanup() {
    print_status "Cleaning up services..."
    docker-compose -f docker-compose.yml down --remove-orphans || true
    docker-compose -f docker-compose.loadbalancer.yml down --remove-orphans || true
    docker-compose -f docker-compose.monitoring.yml down --remove-orphans || true
    docker-compose -f docker-compose.compliance.yml down --remove-orphans || true
    docker-compose -f apps/ai-services/docker-compose.yml down --remove-orphans || true
    docker-compose -f apps/ai-services/docker-compose.workers.yml down --remove-orphans || true
}

# Function to create networks
create_networks() {
    print_status "Creating Docker networks..."
    
    # Function to safely create or recreate network
    create_network() {
        local network_name=$1
        local network_driver=${2:-bridge}
        
        # Check if network exists with wrong labels
        if docker network ls --format "table {{.Name}}" | grep -q "^${network_name}$"; then
            print_warning "Network ${network_name} exists, checking labels..."
            local labels=$(docker network inspect ${network_name} --format '{{json .Labels}}' 2>/dev/null || echo '{}')
            if [[ "$labels" == "{}" ]] || [[ "$labels" == "null" ]]; then
                print_warning "Network ${network_name} has incorrect labels, recreating..."
                # Remove existing containers from network first
                docker network disconnect ${network_name} $(docker network inspect ${network_name} --format '{{range .Containers}}{{.Name}} {{end}}') 2>/dev/null || true
                docker network rm ${network_name} 2>/dev/null || true
            fi
        fi
        
        # Create network with proper labels
        if ! docker network ls --format "table {{.Name}}" | grep -q "^${network_name}$"; then
            docker network create \
                --driver ${network_driver} \
                --label com.docker.compose.project=${PROJECT_NAME} \
                --label com.docker.compose.network=${network_name#${PROJECT_NAME}_} \
                ${network_name} 2>/dev/null || true
            print_success "Created network: ${network_name}"
        else
            print_success "Network verified: ${network_name}"
        fi
    }
    
    # Create networks with proper labels
    create_network "${PROJECT_NAME}_frontend"
    create_network "${PROJECT_NAME}_backend"
    create_network "${PROJECT_NAME}_olgulve-network"
    create_network "${PROJECT_NAME}_monitoring"
    create_network "redis-cluster_redis-cluster-network"
    
    print_success "Docker networks created/verified"
}

# Function to check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."
    
    # Check if Docker is running
    if ! docker info > /dev/null 2>&1; then
        print_error "Docker is not running. Please start Docker first."
        exit 1
    fi
    
    # Check if docker-compose is available
    if ! command -v docker-compose &> /dev/null; then
        print_error "docker-compose is not installed or not in PATH"
        exit 1
    fi
    
    # Check for .env file
    if [ ! -f .env ]; then
        print_warning ".env file not found. Using default values."
        print_warning "Consider running the quick-start.sh script to generate proper configuration."
    else
        print_success "Environment file found"
        
        # Validate critical environment variables
        source .env 2>/dev/null || true
        
        local missing_vars=()
        
        # Check for critical variables that must be set
        if [ -z "$POSTGRES_PASSWORD" ]; then missing_vars+=("POSTGRES_PASSWORD"); fi
        if [ -z "$REDIS_PASSWORD" ]; then missing_vars+=("REDIS_PASSWORD"); fi
        if [ -z "$NEXTAUTH_SECRET" ]; then missing_vars+=("NEXTAUTH_SECRET"); fi
        if [ -z "$REDIS_URL" ]; then missing_vars+=("REDIS_URL"); fi
        
        if [ ${#missing_vars[@]} -gt 0 ]; then
            print_error "Missing critical environment variables: ${missing_vars[*]}"
            print_error "Please update your .env file or run quick-start.sh"
            exit 1
        fi
        
        print_success "Critical environment variables validated"
    fi
    
    print_success "Prerequisites check completed"
}

# Function to start core infrastructure
start_core_infrastructure() {
    print_status "Starting core infrastructure services..."
    
    export COMPOSE_PROJECT_NAME="${PROJECT_NAME}"
    
    # Start core services (PostgreSQL, Redis, RabbitMQ, MinIO, PgBouncer)
    docker-compose -f docker-compose.yml up -d postgres redis rabbitmq minio pgbouncer
    
    # Wait for core services to be healthy
    wait_for_health "postgres" 60
    wait_for_health "redis" 30
    wait_for_health "rabbitmq" 45
    wait_for_health "minio" 30
    wait_for_health "pgbouncer" 30
    
    print_success "Core infrastructure services are running"
}

# Function to start application services
start_application_services() {
    print_status "Starting application services..."
    
    # Start remaining services from main compose file
    docker-compose -f docker-compose.yml up -d nginx
    
    wait_for_health "nginx" 30
    
    print_success "Application services are running"
}

# Function to start AI services
start_ai_services() {
    print_status "Starting AI services..."
    
    # Start AI services (standalone mode)
    COMPOSE_PROFILES=standalone docker-compose -f apps/ai-services/docker-compose.yml up -d
    
    wait_for_health "olgulve-ai-service" 45
    
    print_success "AI services are running"
}

# Function to start monitoring services
start_monitoring_services() {
    print_status "Starting monitoring services..."
    
    # Start monitoring services
    docker-compose -f docker-compose.monitoring.yml up -d prometheus grafana alertmanager node-exporter loki promtail jaeger victoriametrics blackbox-exporter minio-exporter cadvisor
    
    # Wait for key monitoring services
    wait_for_running "olgulve-prometheus" 30
    wait_for_running "olgulve-grafana" 30
    wait_for_running "olgulve-loki" 30
    
    # Start exporters that depend on main services
    print_status "Starting service exporters..."
    COMPOSE_PROFILES=with-postgres,with-redis,with-rabbitmq,with-nginx docker-compose -f docker-compose.monitoring.yml up -d
    
    print_success "Monitoring services are running"
}

# Function to start compliance services
start_compliance_services() {
    print_status "Starting compliance services..."
    
    # Start compliance services
    docker-compose -f docker-compose.compliance.yml up -d elasticsearch-compliance kibana-compliance logstash-compliance filebeat-compliance metricbeat-compliance auditbeat-compliance wazuh-manager wazuh-indexer wazuh-dashboard
    
    # Wait for key compliance services
    wait_for_health "olgulve-elasticsearch-compliance" 60
    wait_for_running "olgulve-kibana-compliance" 45
    wait_for_running "olgulve-wazuh-manager" 60
    
    # Start services that depend on database
    print_status "Starting GDPR compliance services..."
    COMPOSE_PROFILES=with-database docker-compose -f docker-compose.compliance.yml up -d
    
    print_success "Compliance services are running"
}

# Function to start load balancer services
start_loadbalancer_services() {
    print_status "Starting load balancer services..."
    
    # Start load balancer services
    docker-compose -f docker-compose.loadbalancer.yml up -d
    
    wait_for_health "olgulve-haproxy" 30
    wait_for_running "olgulve-api-1" 45
    wait_for_running "olgulve-web-1" 45
    
    print_success "Load balancer services are running"
}

# Function to display service status
show_status() {
    print_status "Service Status Summary:"
    echo ""
    
    echo "=== Core Infrastructure ==="
    docker-compose -f docker-compose.yml ps postgres redis rabbitmq minio pgbouncer nginx
    echo ""
    
    echo "=== AI Services ==="
    docker-compose -f apps/ai-services/docker-compose.yml ps
    echo ""
    
    echo "=== Monitoring Services ==="
    docker-compose -f docker-compose.monitoring.yml ps prometheus grafana loki
    echo ""
    
    echo "=== Compliance Services ==="
    docker-compose -f docker-compose.compliance.yml ps elasticsearch-compliance kibana-compliance wazuh-manager
    echo ""
    
    echo "=== Load Balancer Services ==="
    docker-compose -f docker-compose.loadbalancer.yml ps haproxy api-1 web-1
    echo ""
    
    print_status "Access URLs:"
    echo "• Web Application: http://localhost (via HAProxy)"
    echo "• API (direct): http://localhost:3333"
    echo "• Grafana: http://localhost:3001 (admin/changeme)"
    echo "• Prometheus: http://localhost:9090"
    echo "• Kibana (Compliance): http://localhost:5602"
    echo "• Wazuh Dashboard: http://localhost:5603"
    echo "• MinIO Console: http://localhost:9001"
    echo "• RabbitMQ Management: http://localhost:15672"
    echo "• HAProxy Stats: http://localhost:8404"
}

# Function to show usage
show_usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --help, -h              Show this help message"
    echo "  --cleanup, -c           Clean up all services before starting"
    echo "  --core-only             Start only core infrastructure"
    echo "  --no-monitoring         Skip monitoring services"
    echo "  --no-compliance         Skip compliance services"
    echo "  --no-loadbalancer       Skip load balancer services"
    echo "  --status                Show service status and exit"
    echo "  --stop                  Stop all services"
    echo ""
}

# Parse command line arguments
CLEANUP=false
CORE_ONLY=false
NO_MONITORING=false
NO_COMPLIANCE=false
NO_LOADBALANCER=false
SHOW_STATUS=false
STOP_SERVICES=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --help|-h)
            show_usage
            exit 0
            ;;
        --cleanup|-c)
            CLEANUP=true
            shift
            ;;
        --core-only)
            CORE_ONLY=true
            shift
            ;;
        --no-monitoring)
            NO_MONITORING=true
            shift
            ;;
        --no-compliance)
            NO_COMPLIANCE=true
            shift
            ;;
        --no-loadbalancer)
            NO_LOADBALANCER=true
            shift
            ;;
        --status)
            SHOW_STATUS=true
            shift
            ;;
        --stop)
            STOP_SERVICES=true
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
    print_status "Starting OLGulve Project Docker Compose Orchestration"
    echo ""
    
    # Handle special modes
    if [ "$SHOW_STATUS" = true ]; then
        show_status
        exit 0
    fi
    
    if [ "$STOP_SERVICES" = true ]; then
        cleanup
        exit 0
    fi
    
    # Cleanup if requested
    if [ "$CLEANUP" = true ]; then
        cleanup
        sleep 2
    fi
    
    # Check prerequisites
    check_prerequisites
    
    # Create networks
    create_networks
    
    # Start core infrastructure
    start_core_infrastructure
    
    if [ "$CORE_ONLY" = true ]; then
        print_success "Core infrastructure started successfully"
        show_status
        exit 0
    fi
    
    # Start application services
    start_application_services
    
    # Start AI services
    start_ai_services
    
    # Start monitoring services (unless disabled)
    if [ "$NO_MONITORING" = false ]; then
        start_monitoring_services
    fi
    
    # Start compliance services (unless disabled)
    if [ "$NO_COMPLIANCE" = false ]; then
        start_compliance_services
    fi
    
    # Start load balancer services (unless disabled)
    if [ "$NO_LOADBALANCER" = false ]; then
        start_loadbalancer_services
    fi
    
    print_success "All services started successfully!"
    echo ""
    show_status
}

# Set up trap for cleanup on exit
trap cleanup EXIT

# Run main function
main "$@"