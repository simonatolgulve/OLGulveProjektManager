#!/bin/bash

# OLGulve Project Manager - Disaster Recovery Startup Script
# This script initializes all disaster recovery, monitoring, and backup services

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
BACKUP_DIR=${BACKUP_DIR:-"./backups"}
MONITORING_ENABLED=${MONITORING_ENABLED:-"true"}
DR_MODE=${DR_MODE:-"production"}

echo -e "${BLUE}🛡️  OLGulve Disaster Recovery System Startup${NC}"
echo "=================================================="

# Create necessary directories
echo -e "${YELLOW}📁 Creating directories...${NC}"
mkdir -p "$BACKUP_DIR"
mkdir -p "./monitoring/prometheus"
mkdir -p "./monitoring/grafana/provisioning"
mkdir -p "./monitoring/alertmanager"
mkdir -p "./monitoring/loki"
mkdir -p "./monitoring/promtail"
mkdir -p "./logs"

# Check if required environment files exist
echo -e "${YELLOW}📋 Checking environment configuration...${NC}"
if [ ! -f ".env" ]; then
    echo -e "${RED}❌ .env file not found. Creating template...${NC}"
    cat > .env << 'EOF'
# Database Configuration
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=olgulve_db
POSTGRES_USER=olgulve
POSTGRES_PASSWORD=changeme

# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=changeme

# RabbitMQ Configuration
RABBITMQ_HOST=localhost
RABBITMQ_PORT=5672
RABBITMQ_MGMT_PORT=15672
RABBITMQ_USER=admin
RABBITMQ_PASSWORD=changeme
RABBITMQ_VHOST=olgulve

# MinIO Configuration
MINIO_HOST=localhost
MINIO_PORT=9000
MINIO_CONSOLE_PORT=9001
MINIO_ROOT_USER=minioadmin
MINIO_ROOT_PASSWORD=changeme

# Backup Configuration
BACKUP_DIR=./backups
BACKUP_RETENTION_DAYS=30
BACKUP_SCHEDULE_FULL=0 2 * * *
BACKUP_SCHEDULE_INCREMENTAL=0 */6 * * *

# Monitoring Configuration
PROMETHEUS_PORT=9090
GRAFANA_PORT=3001
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=changeme
ALERTMANAGER_PORT=9093

# Notification Configuration
BACKUP_WEBHOOK_URL=
ALERT_WEBHOOK_URL=
BACKUP_EMAIL_RECIPIENTS=

# Development/Production Mode
NODE_ENV=production
EOF
    echo -e "${YELLOW}⚠️  Please configure .env file before continuing${NC}"
    exit 1
fi

# Source environment variables
set -a
source .env
set +a

# Function to check if Docker is running
check_docker() {
    if ! docker info > /dev/null 2>&1; then
        echo -e "${RED}❌ Docker is not running. Please start Docker first.${NC}"
        exit 1
    fi
    echo -e "${GREEN}✅ Docker is running${NC}"
}

# Function to check if port is available
check_port() {
    local port=$1
    local service=$2
    
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null 2>&1; then
        echo -e "${YELLOW}⚠️  Port $port is already in use (required for $service)${NC}"
        return 1
    fi
    return 0
}

# Function to start core infrastructure
start_infrastructure() {
    echo -e "${BLUE}🏗️  Starting core infrastructure...${NC}"
    
    # Start main services
    docker-compose up -d postgres pgbouncer redis rabbitmq minio nginx
    
    # Wait for services to be healthy
    echo -e "${YELLOW}⏳ Waiting for services to be healthy...${NC}"
    
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        local healthy_services=0
        local total_services=5
        
        # Check PostgreSQL
        if docker exec olgulve-postgres pg_isready -U $POSTGRES_USER > /dev/null 2>&1; then
            ((healthy_services++))
        fi
        
        # Check Redis
        if docker exec olgulve-redis redis-cli ping > /dev/null 2>&1; then
            ((healthy_services++))
        fi
        
        # Check RabbitMQ
        if docker exec olgulve-rabbitmq rabbitmq-diagnostics ping > /dev/null 2>&1; then
            ((healthy_services++))
        fi
        
        # Check MinIO
        if curl -f http://localhost:$MINIO_PORT/minio/health/ready > /dev/null 2>&1; then
            ((healthy_services++))
        fi
        
        # Check Nginx
        if curl -f http://localhost/health > /dev/null 2>&1; then
            ((healthy_services++))
        fi
        
        if [ $healthy_services -eq $total_services ]; then
            echo -e "${GREEN}✅ All core services are healthy${NC}"
            break
        fi
        
        echo -e "${YELLOW}⏳ Waiting for services ($healthy_services/$total_services healthy)...${NC}"
        sleep 5
        ((attempt++))
    done
    
    if [ $attempt -gt $max_attempts ]; then
        echo -e "${RED}❌ Some services failed to start within timeout${NC}"
        docker-compose ps
        exit 1
    fi
}

# Function to start monitoring stack
start_monitoring() {
    if [ "$MONITORING_ENABLED" != "true" ]; then
        echo -e "${YELLOW}📊 Monitoring disabled, skipping...${NC}"
        return
    fi
    
    echo -e "${BLUE}📊 Starting monitoring stack...${NC}"
    
    # Start monitoring services
    docker-compose -f docker-compose.monitoring.yml up -d
    
    # Wait for monitoring services
    echo -e "${YELLOW}⏳ Waiting for monitoring services...${NC}"
    sleep 30
    
    # Check monitoring services
    local monitoring_services=("prometheus:$PROMETHEUS_PORT" "grafana:$GRAFANA_PORT" "alertmanager:$ALERTMANAGER_PORT")
    
    for service in "${monitoring_services[@]}"; do
        local name=$(echo $service | cut -d: -f1)
        local port=$(echo $service | cut -d: -f2)
        
        if curl -f http://localhost:$port > /dev/null 2>&1; then
            echo -e "${GREEN}✅ $name is running on port $port${NC}"
        else
            echo -e "${YELLOW}⚠️  $name may not be ready yet on port $port${NC}"
        fi
    done
}

# Function to initialize disaster recovery services
initialize_dr_services() {
    echo -e "${BLUE}🛡️  Initializing disaster recovery services...${NC}"
    
    # Install/update dependencies
    if [ -f "apps/api/package.json" ]; then
        echo -e "${YELLOW}📦 Installing API dependencies...${NC}"
        cd apps/api
        npm install --production
        cd ../..
    fi
    
    # Initialize database schema if needed
    echo -e "${YELLOW}🗄️  Checking database schema...${NC}"
    docker exec olgulve-postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c "SELECT 1" > /dev/null 2>&1
    
    # Test disaster recovery system
    echo -e "${YELLOW}🧪 Testing disaster recovery system...${NC}"
    if [ -f "apps/api/scripts/backup-system.ts" ]; then
        # Run a test backup to verify system
        timeout 60 node apps/api/scripts/backup-system.ts status || echo -e "${YELLOW}⚠️  DR system test timed out${NC}"
    fi
}

# Function to create initial backup
create_initial_backup() {
    echo -e "${BLUE}💾 Creating initial backup...${NC}"
    
    # Wait a bit more for services to stabilize
    sleep 10
    
    # Create initial backup
    if [ -f "apps/api/scripts/backup-system.ts" ]; then
        echo -e "${YELLOW}📦 Creating initial full backup...${NC}"
        timeout 300 node apps/api/scripts/backup-system.ts full || {
            echo -e "${YELLOW}⚠️  Initial backup failed or timed out${NC}"
            echo -e "${YELLOW}    You can manually create a backup later using:${NC}"
            echo -e "${YELLOW}    node apps/api/scripts/backup-system.ts full${NC}"
        }
    else
        echo -e "${YELLOW}⚠️  Backup script not found, skipping initial backup${NC}"
    fi
}

# Function to setup cron jobs
setup_cron_jobs() {
    echo -e "${BLUE}⏰ Setting up backup schedule...${NC}"
    
    # Create cron job entries
    local cron_entries="# OLGulve Backup Schedule
$BACKUP_SCHEDULE_FULL cd $(pwd) && node apps/api/scripts/backup-system.ts full >> ./logs/backup.log 2>&1
$BACKUP_SCHEDULE_INCREMENTAL cd $(pwd) && node apps/api/scripts/backup-system.ts incremental >> ./logs/backup.log 2>&1
0 4 * * * cd $(pwd) && node apps/api/scripts/backup-system.ts cleanup >> ./logs/backup.log 2>&1"
    
    # Save to temp file for user to install
    echo "$cron_entries" > ./backup-cron.txt
    
    echo -e "${YELLOW}📅 Backup schedule saved to backup-cron.txt${NC}"
    echo -e "${YELLOW}    To install, run: crontab backup-cron.txt${NC}"
}

# Function to display status
show_status() {
    echo ""
    echo -e "${GREEN}🎉 Disaster Recovery System Started Successfully!${NC}"
    echo "=================================================="
    echo ""
    echo -e "${BLUE}🌐 Service URLs:${NC}"
    echo "  • Application: http://localhost"
    echo "  • API Health: http://localhost/api/health"
    echo "  • DR Status: http://localhost/api/disaster-recovery/status"
    
    if [ "$MONITORING_ENABLED" = "true" ]; then
        echo ""
        echo -e "${BLUE}📊 Monitoring URLs:${NC}"
        echo "  • Grafana: http://localhost:$GRAFANA_PORT (admin:$GRAFANA_ADMIN_PASSWORD)"
        echo "  • Prometheus: http://localhost:$PROMETHEUS_PORT"
        echo "  • AlertManager: http://localhost:$ALERTMANAGER_PORT"
    fi
    
    echo ""
    echo -e "${BLUE}🛡️  Database URLs:${NC}"
    echo "  • PostgreSQL: localhost:$POSTGRES_PORT"
    echo "  • RabbitMQ Management: http://localhost:$RABBITMQ_MGMT_PORT (admin:$RABBITMQ_PASSWORD)"
    echo "  • MinIO Console: http://localhost:$MINIO_CONSOLE_PORT (admin:$MINIO_ROOT_PASSWORD)"
    
    echo ""
    echo -e "${BLUE}📁 Important Paths:${NC}"
    echo "  • Backups: $BACKUP_DIR"
    echo "  • Logs: ./logs/"
    echo "  • Documentation: ./docs/disaster-recovery-runbook.md"
    
    echo ""
    echo -e "${BLUE}🚀 Next Steps:${NC}"
    echo "  1. Review the disaster recovery runbook: ./docs/disaster-recovery-runbook.md"
    echo "  2. Install backup cron jobs: crontab backup-cron.txt"
    echo "  3. Configure alert notifications in .env"
    echo "  4. Run a disaster recovery drill: curl -X POST http://localhost/api/disaster-recovery/drill"
    echo "  5. Monitor system health in Grafana dashboard"
    
    echo ""
    echo -e "${YELLOW}📚 Quick Commands:${NC}"
    echo "  • Create backup: node apps/api/scripts/backup-system.ts full"
    echo "  • Check DR status: curl http://localhost/api/disaster-recovery/status"
    echo "  • View failed jobs: curl http://localhost/api/disaster-recovery/failed-jobs"
    echo "  • Run DR drill: curl -X POST http://localhost/api/disaster-recovery/drill"
    
    echo ""
}

# Function to handle cleanup on exit
cleanup() {
    echo ""
    echo -e "${YELLOW}🛑 Stopping disaster recovery system...${NC}"
    
    if [ "$MONITORING_ENABLED" = "true" ]; then
        docker-compose -f docker-compose.monitoring.yml down
    fi
    
    docker-compose down
    
    echo -e "${GREEN}✅ Cleanup completed${NC}"
}

# Trap cleanup function on script exit
trap cleanup EXIT INT TERM

# Main execution
main() {
    echo -e "${BLUE}Starting OLGulve Disaster Recovery System...${NC}"
    echo ""
    
    # Pre-flight checks
    check_docker
    
    # Check critical ports
    local critical_ports=("5432" "6379" "5672" "9000" "80")
    local port_issues=0
    
    for port in "${critical_ports[@]}"; do
        if ! check_port $port "core services"; then
            ((port_issues++))
        fi
    done
    
    if [ $port_issues -gt 0 ]; then
        echo -e "${RED}❌ Port conflicts detected. Please resolve before continuing.${NC}"
        exit 1
    fi
    
    # Start services
    start_infrastructure
    start_monitoring
    initialize_dr_services
    
    # Setup automation
    setup_cron_jobs
    
    # Create initial backup (optional)
    if [ "$DR_MODE" = "production" ]; then
        create_initial_backup
    fi
    
    # Show final status
    show_status
    
    # Wait for user input to keep services running
    echo ""
    echo -e "${BLUE}Press Ctrl+C to stop all services...${NC}"
    
    # Keep script running
    while true; do
        sleep 30
        
        # Basic health check
        if ! docker exec olgulve-postgres pg_isready -U $POSTGRES_USER > /dev/null 2>&1; then
            echo -e "${RED}⚠️  PostgreSQL health check failed${NC}"
        fi
        
        if ! docker exec olgulve-redis redis-cli ping > /dev/null 2>&1; then
            echo -e "${RED}⚠️  Redis health check failed${NC}"
        fi
        
        if ! docker exec olgulve-rabbitmq rabbitmq-diagnostics ping > /dev/null 2>&1; then
            echo -e "${RED}⚠️  RabbitMQ health check failed${NC}"
        fi
    done
}

# Run main function
main "$@"