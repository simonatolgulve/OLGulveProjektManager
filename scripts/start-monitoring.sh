#!/bin/bash

# OLGulve Monitoring Stack Startup Script
# This script starts the complete monitoring infrastructure
# for the OLGulve Project Manager platform

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
MONITORING_COMPOSE_FILE="$PROJECT_ROOT/docker-compose.monitoring.yml"
REDIS_COMPOSE_FILE="$PROJECT_ROOT/redis-cluster.yml"
MAIN_COMPOSE_FILE="$PROJECT_ROOT/docker-compose.yml"

# Default values
SKIP_DEPENDENCIES=false
SKIP_REDIS_CLUSTER=false
WAIT_TIMEOUT=300
HEALTH_CHECK_RETRIES=10

# Function definitions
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

print_usage() {
    cat << EOF
Usage: $0 [OPTIONS]

Start the OLGulve monitoring infrastructure

OPTIONS:
    -h, --help                 Show this help message
    -s, --skip-dependencies    Skip starting main application dependencies
    -r, --skip-redis-cluster   Skip Redis cluster initialization
    -t, --timeout SECONDS     Health check timeout (default: 300)
    -v, --verbose              Enable verbose output

EXAMPLES:
    $0                         Start complete monitoring stack
    $0 -s                      Start only monitoring services
    $0 -r                      Start without Redis cluster
    $0 -t 600 -v              Start with 10 minute timeout and verbose output
EOF
}

check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if Docker is running
    if ! docker info >/dev/null 2>&1; then
        log_error "Docker is not running or not accessible"
        exit 1
    fi
    
    # Check if Docker Compose is available
    if ! command -v docker-compose >/dev/null 2>&1; then
        log_error "docker-compose is not installed"
        exit 1
    fi
    
    # Check available disk space (minimum 10GB)
    available_space=$(df "$PROJECT_ROOT" | awk 'NR==2 {print $4}')
    if [ "$available_space" -lt 10485760 ]; then  # 10GB in KB
        log_warning "Available disk space is less than 10GB. Monitoring stack may need more space."
    fi
    
    # Check if monitoring directory exists
    if [ ! -d "$PROJECT_ROOT/monitoring" ]; then
        log_error "Monitoring configuration directory not found at $PROJECT_ROOT/monitoring"
        exit 1
    fi
    
    log_success "Prerequisites check completed"
}

create_networks() {
    log_info "Creating required networks..."
    
    # Create monitoring network
    docker network create monitoring 2>/dev/null || true
    
    # Create Redis cluster network if not skipping
    if [ "$SKIP_REDIS_CLUSTER" = false ]; then
        docker network create redis-cluster_redis-cluster-network 2>/dev/null || true
    fi
    
    log_success "Networks created"
}

start_dependencies() {
    if [ "$SKIP_DEPENDENCIES" = true ]; then
        log_info "Skipping main application dependencies"
        return
    fi
    
    log_info "Starting main application dependencies..."
    
    # Start main services (database, basic redis, rabbitmq, minio)
    docker-compose -f "$MAIN_COMPOSE_FILE" up -d postgres redis rabbitmq minio nginx
    
    # Wait for services to be healthy
    log_info "Waiting for main services to be ready..."
    
    local services=("postgres" "redis" "rabbitmq" "minio")
    for service in "${services[@]}"; do
        log_info "Waiting for $service to be healthy..."
        local retries=0
        while [ $retries -lt 30 ]; do
            if docker-compose -f "$MAIN_COMPOSE_FILE" ps "$service" | grep -q "healthy\|Up"; then
                log_success "$service is ready"
                break
            fi
            sleep 5
            retries=$((retries + 1))
        done
        
        if [ $retries -eq 30 ]; then
            log_warning "$service may not be fully ready, continuing anyway..."
        fi
    done
}

start_redis_cluster() {
    if [ "$SKIP_REDIS_CLUSTER" = true ]; then
        log_info "Skipping Redis cluster setup"
        return
    fi
    
    log_info "Starting Redis cluster..."
    
    # Start Redis cluster nodes
    docker-compose -f "$REDIS_COMPOSE_FILE" up -d
    
    # Wait for nodes to start
    sleep 10
    
    # Initialize cluster
    if [ -f "$PROJECT_ROOT/scripts/init-redis-cluster.sh" ]; then
        log_info "Initializing Redis cluster..."
        bash "$PROJECT_ROOT/scripts/init-redis-cluster.sh"
    else
        log_warning "Redis cluster initialization script not found, cluster may need manual setup"
    fi
    
    log_success "Redis cluster started"
}

start_monitoring_stack() {
    log_info "Starting monitoring stack..."
    
    # Create required directories
    mkdir -p "$PROJECT_ROOT/monitoring/grafana/data"
    mkdir -p "$PROJECT_ROOT/monitoring/prometheus/data"
    mkdir -p "$PROJECT_ROOT/monitoring/elasticsearch/data"
    mkdir -p "$PROJECT_ROOT/monitoring/filebeat/data"
    mkdir -p "$PROJECT_ROOT/monitoring/victoriametrics/data"
    
    # Set proper permissions
    sudo chown -R 472:472 "$PROJECT_ROOT/monitoring/grafana/data" 2>/dev/null || true
    sudo chown -R 65534:65534 "$PROJECT_ROOT/monitoring/prometheus/data" 2>/dev/null || true
    sudo chown -R 1000:1000 "$PROJECT_ROOT/monitoring/elasticsearch/data" 2>/dev/null || true
    
    # Start core monitoring services first
    log_info "Starting Prometheus and Grafana..."
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d prometheus grafana alertmanager
    
    # Wait for core services
    sleep 15
    
    # Start exporters
    log_info "Starting exporters..."
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d \
        node-exporter \
        cadvisor \
        postgres-exporter \
        redis-exporter \
        rabbitmq-exporter \
        blackbox-exporter \
        nginx-exporter
    
    # Start logging stack
    log_info "Starting ELK stack..."
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d elasticsearch
    
    # Wait for Elasticsearch
    log_info "Waiting for Elasticsearch to be ready..."
    local retries=0
    while [ $retries -lt 60 ]; do
        if curl -s http://localhost:9200/_cluster/health >/dev/null 2>&1; then
            log_success "Elasticsearch is ready"
            break
        fi
        sleep 5
        retries=$((retries + 1))
    done
    
    if [ $retries -eq 60 ]; then
        log_warning "Elasticsearch may not be ready, continuing anyway..."
    fi
    
    # Start Logstash and Kibana
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d logstash kibana filebeat
    
    # Start tracing
    log_info "Starting Jaeger..."
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d jaeger
    
    # Start long-term storage
    log_info "Starting Victoria Metrics..."
    docker-compose -f "$MONITORING_COMPOSE_FILE" up -d victoriametrics
    
    # Start custom monitors
    if docker-compose -f "$MONITORING_COMPOSE_FILE" config --services | grep -q shard-monitor; then
        log_info "Starting custom monitoring services..."
        docker-compose -f "$MONITORING_COMPOSE_FILE" up -d shard-monitor redis-cluster-monitor
    fi
    
    log_success "Monitoring stack started"
}

wait_for_services() {
    log_info "Waiting for monitoring services to be ready..."
    
    local services=(
        "http://localhost:9090/-/healthy"  # Prometheus
        "http://localhost:3001/api/health" # Grafana
        "http://localhost:9093/-/healthy"  # Alertmanager
        "http://localhost:9200/_cluster/health" # Elasticsearch
        "http://localhost:5601/api/status"  # Kibana
        "http://localhost:16686/api/services" # Jaeger
    )
    
    for url in "${services[@]}"; do
        service_name=$(echo "$url" | cut -d'/' -f3 | cut -d':' -f1)
        log_info "Checking $service_name..."
        
        local retries=0
        while [ $retries -lt $HEALTH_CHECK_RETRIES ]; do
            if curl -s --max-time 10 "$url" >/dev/null 2>&1; then
                log_success "$service_name is ready"
                break
            fi
            sleep 10
            retries=$((retries + 1))
        done
        
        if [ $retries -eq $HEALTH_CHECK_RETRIES ]; then
            log_warning "$service_name may not be ready, check manually"
        fi
    done
}

print_access_info() {
    log_success "Monitoring stack is ready!"
    echo
    echo -e "${GREEN}Access URLs:${NC}"
    echo -e "  📊 Grafana:      ${BLUE}http://localhost:3001${NC} (admin/admin123)"
    echo -e "  📈 Prometheus:   ${BLUE}http://localhost:9090${NC}"
    echo -e "  🚨 Alertmanager: ${BLUE}http://localhost:9093${NC}"
    echo -e "  📋 Kibana:       ${BLUE}http://localhost:5601${NC}"
    echo -e "  🔍 Jaeger:       ${BLUE}http://localhost:16686${NC}"
    echo -e "  📊 VictoriaMetrics: ${BLUE}http://localhost:8428${NC}"
    echo -e "  🖥️  cAdvisor:     ${BLUE}http://localhost:8080${NC}"
    echo
    echo -e "${GREEN}Health Check URLs:${NC}"
    echo -e "  API Health:      ${BLUE}http://localhost:3000/health${NC}"
    echo -e "  Redis Insight:   ${BLUE}http://localhost:8001${NC}"
    echo
    echo -e "${GREEN}Key Dashboards:${NC}"
    echo -e "  System Overview: ${BLUE}http://localhost:3001/d/system-overview${NC}"
    echo -e "  Redis Cluster:   ${BLUE}http://localhost:3001/d/redis-cluster${NC}"
    echo -e "  Database:        ${BLUE}http://localhost:3001/d/database-overview${NC}"
    echo
}

print_status() {
    log_info "Service Status:"
    docker-compose -f "$MONITORING_COMPOSE_FILE" ps
    echo
    log_info "Resource Usage:"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}"
}

cleanup() {
    log_info "Cleaning up on exit..."
    # Any cleanup needed on script exit
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -h|--help)
            print_usage
            exit 0
            ;;
        -s|--skip-dependencies)
            SKIP_DEPENDENCIES=true
            shift
            ;;
        -r|--skip-redis-cluster)
            SKIP_REDIS_CLUSTER=true
            shift
            ;;
        -t|--timeout)
            WAIT_TIMEOUT="$2"
            shift 2
            ;;
        -v|--verbose)
            set -x
            shift
            ;;
        *)
            log_error "Unknown option: $1"
            print_usage
            exit 1
            ;;
    esac
done

# Main execution
trap cleanup EXIT

echo -e "${GREEN}"
cat << "EOF"
   ____  _     _____       _           
  / __ \| |   |  __ \     | |          
 | |  | | |   | |  \/  _ _| |__   ___  
 | |  | | |   | | __| | | | '_ \ / _ \ 
 | |__| | |___| |_\ \ |_| | | | |  __/ 
  \____/|______\____/\__,_|_| |_|\___|

  Monitoring Infrastructure Startup
  
EOF
echo -e "${NC}"

log_info "Starting OLGulve monitoring stack..."
log_info "Project root: $PROJECT_ROOT"

check_prerequisites
create_networks
start_dependencies
start_redis_cluster
start_monitoring_stack
wait_for_services
print_access_info

if [ "${1:-}" = "--status" ]; then
    print_status
fi

log_success "Monitoring stack startup completed successfully!"
echo
log_info "To stop the monitoring stack, run:"
echo -e "${YELLOW}  docker-compose -f $MONITORING_COMPOSE_FILE down${NC}"
echo
log_info "To view logs, run:"
echo -e "${YELLOW}  docker-compose -f $MONITORING_COMPOSE_FILE logs -f${NC}"