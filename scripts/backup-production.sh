#!/bin/bash
set -euo pipefail

# Production Backup Script for OL Gulve Project Manager
# Comprehensive backup of database, files, and configurations

# Colors for output
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly NC='\033[0m'

# Configuration
readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
readonly COMPOSE_FILE="docker-compose.production.yml"
readonly BACKUP_BASE_DIR="$PROJECT_DIR/backups"
readonly TIMESTAMP=$(date +%Y%m%d_%H%M%S)
readonly BACKUP_DIR="$BACKUP_BASE_DIR/$TIMESTAMP"
readonly RETENTION_DAYS=${RETENTION_DAYS:-30}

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

# Error handling
cleanup() {
    local exit_code=$?
    if [ $exit_code -ne 0 ]; then
        log_error "Backup failed with exit code: $exit_code"
        # Clean up incomplete backup
        if [ -d "$BACKUP_DIR" ]; then
            rm -rf "$BACKUP_DIR"
        fi
    fi
    exit $exit_code
}

trap cleanup EXIT ERR

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if Docker is running
    if ! docker info &> /dev/null; then
        log_error "Docker daemon is not running"
        return 1
    fi
    
    # Check if compose file exists
    if [ ! -f "$PROJECT_DIR/$COMPOSE_FILE" ]; then
        log_error "Docker Compose file not found: $COMPOSE_FILE"
        return 1
    fi
    
    # Check if services are running
    if ! docker-compose -f "$PROJECT_DIR/$COMPOSE_FILE" ps | grep -q "Up"; then
        log_error "No services appear to be running"
        return 1
    fi
    
    # Create backup directory
    mkdir -p "$BACKUP_DIR"
    
    log_success "Prerequisites check completed"
}

# Backup PostgreSQL database
backup_database() {
    log_info "Backing up PostgreSQL database..."
    
    cd "$PROJECT_DIR"
    
    local db_backup_file="$BACKUP_DIR/database.sql"
    local db_backup_compressed="$BACKUP_DIR/database.sql.gz"
    
    # Create database backup
    if docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_dump \
        -U "${POSTGRES_USER:-olgulve}" \
        -d "${POSTGRES_DB:-olgulve_db}" \
        --verbose \
        --no-password \
        --format=custom \
        --compress=9 > "$db_backup_file"; then
        
        # Compress the backup
        gzip "$db_backup_file"
        
        local file_size=$(du -h "$db_backup_compressed" | cut -f1)
        log_success "Database backup completed: $file_size"
    else
        log_error "Database backup failed"
        return 1
    fi
    
    # Backup database schema only
    local schema_backup_file="$BACKUP_DIR/database_schema.sql"
    
    if docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_dump \
        -U "${POSTGRES_USER:-olgulve}" \
        -d "${POSTGRES_DB:-olgulve_db}" \
        --schema-only \
        --verbose \
        --no-password > "$schema_backup_file"; then
        
        gzip "$schema_backup_file"
        log_success "Database schema backup completed"
    else
        log_warning "Database schema backup failed"
    fi
}

# Backup Redis data
backup_redis() {
    log_info "Backing up Redis data..."
    
    cd "$PROJECT_DIR"
    
    local redis_backup_dir="$BACKUP_DIR/redis"
    mkdir -p "$redis_backup_dir"
    
    # Create Redis backup by copying the RDB file
    if docker-compose -f "$COMPOSE_FILE" exec -T redis redis-cli BGSAVE; then
        # Wait for background save to complete
        sleep 5
        
        # Copy the RDB file
        docker cp "$(docker-compose -f "$COMPOSE_FILE" ps -q redis):/data/dump.rdb" "$redis_backup_dir/dump.rdb" 2>/dev/null || {
            log_warning "Could not copy Redis RDB file - Redis may be using in-memory mode"
        }
        
        # Export Redis data as commands
        if docker-compose -f "$COMPOSE_FILE" exec -T redis redis-cli --rdb "$redis_backup_dir/backup.rdb" &>/dev/null; then
            gzip "$redis_backup_dir/backup.rdb" 2>/dev/null || true
        fi
        
        log_success "Redis backup completed"
    else
        log_warning "Redis backup failed"
    fi
}

# Backup MinIO data
backup_minio() {
    log_info "Backing up MinIO data..."
    
    cd "$PROJECT_DIR"
    
    local minio_backup_dir="$BACKUP_DIR/minio"
    mkdir -p "$minio_backup_dir"
    
    # Copy MinIO data directory
    if [ -d "data/minio" ]; then
        tar -czf "$minio_backup_dir/minio_data.tar.gz" -C "data" minio
        
        local file_size=$(du -h "$minio_backup_dir/minio_data.tar.gz" | cut -f1)
        log_success "MinIO data backup completed: $file_size"
    else
        log_warning "MinIO data directory not found"
    fi
}

# Backup RabbitMQ data
backup_rabbitmq() {
    log_info "Backing up RabbitMQ data..."
    
    cd "$PROJECT_DIR"
    
    local rabbitmq_backup_dir="$BACKUP_DIR/rabbitmq"
    mkdir -p "$rabbitmq_backup_dir"
    
    # Export RabbitMQ definitions
    if docker-compose -f "$COMPOSE_FILE" exec -T rabbitmq rabbitmqctl export_definitions /tmp/definitions.json; then
        docker cp "$(docker-compose -f "$COMPOSE_FILE" ps -q rabbitmq):/tmp/definitions.json" "$rabbitmq_backup_dir/definitions.json"
        log_success "RabbitMQ definitions backup completed"
    else
        log_warning "RabbitMQ definitions backup failed"
    fi
    
    # Copy RabbitMQ data directory if available
    if [ -d "data/rabbitmq" ]; then
        tar -czf "$rabbitmq_backup_dir/rabbitmq_data.tar.gz" -C "data" rabbitmq
        log_success "RabbitMQ data backup completed"
    fi
}

# Backup configuration files
backup_configurations() {
    log_info "Backing up configuration files..."
    
    cd "$PROJECT_DIR"
    
    local config_backup_dir="$BACKUP_DIR/config"
    mkdir -p "$config_backup_dir"
    
    # Backup environment files
    cp .env* "$config_backup_dir/" 2>/dev/null || true
    
    # Backup SSL certificates
    if [ -d "ssl" ]; then
        cp -r ssl "$config_backup_dir/"
    fi
    
    # Backup nginx configuration
    if [ -d "nginx" ]; then
        cp -r nginx "$config_backup_dir/"
    fi
    
    # Backup docker-compose files
    cp docker-compose*.yml "$config_backup_dir/" 2>/dev/null || true
    
    # Backup scripts
    if [ -d "scripts" ]; then
        cp -r scripts "$config_backup_dir/"
    fi
    
    # Backup monitoring configuration
    if [ -d "monitoring" ]; then
        cp -r monitoring "$config_backup_dir/"
    fi
    
    log_success "Configuration files backup completed"
}

# Backup application logs
backup_logs() {
    log_info "Backing up application logs..."
    
    cd "$PROJECT_DIR"
    
    local logs_backup_dir="$BACKUP_DIR/logs"
    mkdir -p "$logs_backup_dir"
    
    # Backup nginx logs
    if [ -d "logs/nginx" ]; then
        tar -czf "$logs_backup_dir/nginx_logs.tar.gz" -C "logs" nginx
    fi
    
    # Export container logs
    for service in api web ai-services nginx postgres redis rabbitmq minio; do
        local container_name="olgulve-${service}-prod"
        if docker ps --format "{{.Names}}" | grep -q "^${container_name}$"; then
            docker logs "$container_name" > "$logs_backup_dir/${service}_logs.txt" 2>&1 || true
        fi
    done
    
    # Compress all log files
    gzip "$logs_backup_dir"/*.txt 2>/dev/null || true
    
    log_success "Application logs backup completed"
}

# Create backup manifest
create_backup_manifest() {
    log_info "Creating backup manifest..."
    
    local manifest_file="$BACKUP_DIR/backup_manifest.json"
    
    cat > "$manifest_file" << EOF
{
    "backup_timestamp": "$TIMESTAMP",
    "backup_date": "$(date -Iseconds)",
    "system_info": {
        "hostname": "$(hostname)",
        "os": "$(uname -a)",
        "docker_version": "$(docker --version)",
        "compose_version": "$(docker-compose --version)"
    },
    "services_backed_up": [
        "postgresql",
        "redis", 
        "minio",
        "rabbitmq",
        "configurations",
        "logs"
    ],
    "backup_size": "$(du -sh "$BACKUP_DIR" | cut -f1)",
    "files": $(find "$BACKUP_DIR" -type f -exec basename {} \; | sort | jq -R . | jq -s .)
}
EOF
    
    log_success "Backup manifest created"
}

# Clean old backups
cleanup_old_backups() {
    log_info "Cleaning up old backups (retention: $RETENTION_DAYS days)..."
    
    local deleted_count=0
    
    # Find and delete old backup directories
    if [ -d "$BACKUP_BASE_DIR" ]; then
        find "$BACKUP_BASE_DIR" -maxdepth 1 -type d -name "*_*" -mtime +$RETENTION_DAYS -exec rm -rf {} \; -exec echo "Deleted: {}" \; | while read line; do
            log_info "$line"
            ((deleted_count++))
        done
        
        if [ $deleted_count -gt 0 ]; then
            log_success "Cleaned up $deleted_count old backup(s)"
        else
            log_info "No old backups to clean up"
        fi
    fi
}

# Verify backup integrity
verify_backup() {
    log_info "Verifying backup integrity..."
    
    local errors=0
    
    # Check if all expected files exist
    local expected_files=(
        "database.sql.gz"
        "config"
        "backup_manifest.json"
    )
    
    for file in "${expected_files[@]}"; do
        if [ ! -e "$BACKUP_DIR/$file" ]; then
            log_error "Missing backup file: $file"
            ((errors++))
        fi
    done
    
    # Test database backup integrity
    if [ -f "$BACKUP_DIR/database.sql.gz" ]; then
        if ! gunzip -t "$BACKUP_DIR/database.sql.gz"; then
            log_error "Database backup appears to be corrupted"
            ((errors++))
        fi
    fi
    
    # Test compressed files
    find "$BACKUP_DIR" -name "*.gz" -exec gunzip -t {} \; || ((errors++))
    find "$BACKUP_DIR" -name "*.tar.gz" -exec tar -tzf {} >/dev/null \; || ((errors++))
    
    if [ $errors -eq 0 ]; then
        log_success "Backup integrity verification passed"
        return 0
    else
        log_error "Backup integrity verification failed ($errors errors)"
        return 1
    fi
}

# Generate backup report
generate_backup_report() {
    local backup_size=$(du -sh "$BACKUP_DIR" | cut -f1)
    local file_count=$(find "$BACKUP_DIR" -type f | wc -l)
    
    echo "=================================="
    echo "OL Gulve Backup Report"
    echo "=================================="
    echo "Backup Date: $(date)"
    echo "Backup Location: $BACKUP_DIR"
    echo "Backup Size: $backup_size"
    echo "Files: $file_count"
    echo
    echo "Backup Contents:"
    ls -la "$BACKUP_DIR"
    echo
    
    # Show largest files
    echo "Largest backup files:"
    find "$BACKUP_DIR" -type f -exec du -h {} \; | sort -hr | head -10
    echo
}

# Main backup function
main() {
    log_info "Starting production backup..."
    
    # Change to project directory
    cd "$PROJECT_DIR"
    
    # Load environment variables
    if [ -f ".env.production" ]; then
        export $(grep -v '^#' .env.production | xargs)
    elif [ -f ".env" ]; then
        export $(grep -v '^#' .env | xargs)
    fi
    
    # Run backup steps
    check_prerequisites
    backup_database
    backup_redis
    backup_minio
    backup_rabbitmq
    backup_configurations
    backup_logs
    create_backup_manifest
    verify_backup
    cleanup_old_backups
    
    # Generate report
    if [ "${1:-}" = "--report" ]; then
        generate_backup_report
    fi
    
    local backup_size=$(du -sh "$BACKUP_DIR" | cut -f1)
    log_success "Production backup completed successfully!"
    log_info "Backup location: $BACKUP_DIR"
    log_info "Backup size: $backup_size"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --retention)
            RETENTION_DAYS="$2"
            shift 2
            ;;
        --report)
            GENERATE_REPORT=true
            shift
            ;;
        --help)
            echo "Usage: $0 [OPTIONS]"
            echo "Options:"
            echo "  --retention DAYS  Set backup retention period (default: 30)"
            echo "  --report         Generate detailed backup report"
            echo "  --help           Show this help message"
            exit 0
            ;;
        *)
            log_error "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Run main backup
main "$@"