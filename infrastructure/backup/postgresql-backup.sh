#!/bin/bash
set -euo pipefail

# Enterprise PostgreSQL Backup System for OLGulve
# Supports full backups, point-in-time recovery, and cross-region replication

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/olgulve/postgres}"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"

# Database configuration
DB_HOST="${DB_HOST:-postgres}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-olgulve_db}"
DB_USER="${DB_USER:-olgulve}"
DB_PASSWORD="${DB_PASSWORD:-changeme}"

# Backup configuration
BACKUP_TYPE="${BACKUP_TYPE:-full}"  # full, incremental, continuous
RETENTION_DAYS="${RETENTION_DAYS:-30}"
COMPRESSION_LEVEL="${COMPRESSION_LEVEL:-6}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:-}"
S3_BUCKET="${S3_BUCKET:-}"
REMOTE_REGION="${REMOTE_REGION:-}"

# Monitoring
WEBHOOK_URL="${WEBHOOK_URL:-}"
SLACK_WEBHOOK="${SLACK_WEBHOOK:-}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${BLUE}[$timestamp]${NC} $1"
    echo "[$timestamp] $1" >> "$LOG_DIR/backup.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/backup.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/backup.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/backup.log"
}

# Initialize backup environment
initialize_backup_env() {
    log "Initializing backup environment..."
    
    # Create directories
    mkdir -p "$BACKUP_DIR"/{full,incremental,wal,temp}
    mkdir -p "$LOG_DIR"
    
    # Set permissions
    chmod 700 "$BACKUP_DIR"
    chmod 755 "$LOG_DIR"
    
    # Check required tools
    local missing_tools=()
    for tool in pg_dump pg_basebackup pg_receivewal gzip; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        exit 1
    fi
    
    # Check S3 tools if S3 backup is configured
    if [ -n "$S3_BUCKET" ]; then
        if ! command -v aws &> /dev/null; then
            error "AWS CLI is required for S3 backups"
            exit 1
        fi
    fi
    
    success "Backup environment initialized"
}

# Test database connection
test_connection() {
    log "Testing database connection..."
    
    export PGPASSWORD="$DB_PASSWORD"
    
    if pg_isready -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" &> /dev/null; then
        success "Database connection successful"
    else
        error "Cannot connect to database"
        exit 1
    fi
}

# Perform full database backup
perform_full_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/full/olgulve_full_${backup_date}.sql"
    local compressed_file="${backup_file}.gz"
    local encrypted_file="${compressed_file}.enc"
    
    log "Starting full backup to: $backup_file"
    
    export PGPASSWORD="$DB_PASSWORD"
    
    # Create backup with verbose output
    if pg_dump \
        --host="$DB_HOST" \
        --port="$DB_PORT" \
        --username="$DB_USER" \
        --dbname="$DB_NAME" \
        --format=custom \
        --compress=$COMPRESSION_LEVEL \
        --verbose \
        --file="$backup_file" \
        --no-password; then
        
        log "Database dump completed, compressing..."
        
        # Compress the backup
        gzip "$backup_file"
        
        # Encrypt if key is provided
        if [ -n "$ENCRYPTION_KEY" ]; then
            log "Encrypting backup..."
            openssl enc -aes-256-cbc -salt -in "$compressed_file" -out "$encrypted_file" -pass pass:"$ENCRYPTION_KEY"
            rm "$compressed_file"
            backup_file="$encrypted_file"
        else
            backup_file="$compressed_file"
        fi
        
        # Calculate checksums
        local checksum
        checksum=$(sha256sum "$backup_file" | awk '{print $1}')
        echo "$checksum  $(basename "$backup_file")" > "${backup_file}.sha256"
        
        # Get backup size
        local backup_size
        backup_size=$(du -h "$backup_file" | awk '{print $1}')
        
        success "Full backup completed: $backup_file ($backup_size)"
        
        # Upload to S3 if configured
        if [ -n "$S3_BUCKET" ]; then
            upload_to_s3 "$backup_file" "full/"
            upload_to_s3 "${backup_file}.sha256" "full/"
        fi
        
        # Send notification
        send_notification "SUCCESS" "Full backup completed" "$backup_file" "$backup_size"
        
        return 0
    else
        error "Full backup failed"
        send_notification "ERROR" "Full backup failed" "$backup_file" "N/A"
        return 1
    fi
}

# Perform base backup for point-in-time recovery
perform_base_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_dir="$BACKUP_DIR/base/base_${backup_date}"
    
    log "Starting base backup to: $backup_dir"
    
    export PGPASSWORD="$DB_PASSWORD"
    
    # Create base backup
    if pg_basebackup \
        --host="$DB_HOST" \
        --port="$DB_PORT" \
        --username="$DB_USER" \
        --pgdata="$backup_dir" \
        --format=tar \
        --gzip \
        --compress=$COMPRESSION_LEVEL \
        --wal-method=stream \
        --verbose \
        --progress; then
        
        # Create backup info file
        cat > "$backup_dir/backup_info.txt" << EOF
Backup Type: Base Backup (Point-in-Time Recovery)
Backup Date: $(date)
Database: $DB_NAME
Host: $DB_HOST:$DB_PORT
User: $DB_USER
Format: tar.gz
Compression: $COMPRESSION_LEVEL
EOF
        
        # Calculate total size
        local backup_size
        backup_size=$(du -sh "$backup_dir" | awk '{print $1}')
        
        success "Base backup completed: $backup_dir ($backup_size)"
        
        # Upload to S3 if configured
        if [ -n "$S3_BUCKET" ]; then
            upload_directory_to_s3 "$backup_dir" "base/"
        fi
        
        send_notification "SUCCESS" "Base backup completed" "$backup_dir" "$backup_size"
        return 0
    else
        error "Base backup failed"
        send_notification "ERROR" "Base backup failed" "$backup_dir" "N/A"
        return 1
    fi
}

# Start continuous WAL archiving
start_wal_archiving() {
    local wal_dir="$BACKUP_DIR/wal"
    local pid_file="/tmp/pg_receivewal.pid"
    
    log "Starting continuous WAL archiving to: $wal_dir"
    
    # Check if already running
    if [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null; then
        warn "WAL archiving is already running (PID: $(cat "$pid_file"))"
        return 0
    fi
    
    export PGPASSWORD="$DB_PASSWORD"
    
    # Start WAL receiver in background
    nohup pg_receivewal \
        --host="$DB_HOST" \
        --port="$DB_PORT" \
        --username="$DB_USER" \
        --directory="$wal_dir" \
        --compress=$COMPRESSION_LEVEL \
        --verbose > "$LOG_DIR/wal_archiving.log" 2>&1 &
    
    local wal_pid=$!
    echo "$wal_pid" > "$pid_file"
    
    # Wait a moment to check if process started successfully
    sleep 2
    
    if kill -0 "$wal_pid" 2>/dev/null; then
        success "WAL archiving started (PID: $wal_pid)"
        return 0
    else
        error "Failed to start WAL archiving"
        return 1
    fi
}

# Stop continuous WAL archiving
stop_wal_archiving() {
    local pid_file="/tmp/pg_receivewal.pid"
    
    if [ -f "$pid_file" ]; then
        local wal_pid
        wal_pid=$(cat "$pid_file")
        
        if kill -0 "$wal_pid" 2>/dev/null; then
            log "Stopping WAL archiving (PID: $wal_pid)..."
            kill -TERM "$wal_pid"
            
            # Wait for graceful shutdown
            local count=0
            while kill -0 "$wal_pid" 2>/dev/null && [ $count -lt 10 ]; do
                sleep 1
                ((count++))
            done
            
            if kill -0 "$wal_pid" 2>/dev/null; then
                warn "Force killing WAL archiving process"
                kill -KILL "$wal_pid"
            fi
            
            rm -f "$pid_file"
            success "WAL archiving stopped"
        else
            warn "WAL archiving process not running"
            rm -f "$pid_file"
        fi
    else
        warn "WAL archiving PID file not found"
    fi
}

# Upload file to S3
upload_to_s3() {
    local file_path="$1"
    local s3_prefix="$2"
    local file_name=$(basename "$file_path")
    
    log "Uploading to S3: s3://$S3_BUCKET/${s3_prefix}${file_name}"
    
    if aws s3 cp "$file_path" "s3://$S3_BUCKET/${s3_prefix}${file_name}" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256; then
        success "Upload to S3 completed"
        
        # Cross-region replication if configured
        if [ -n "$REMOTE_REGION" ]; then
            local remote_bucket="${S3_BUCKET}-${REMOTE_REGION}"
            log "Replicating to remote region: $remote_bucket"
            
            aws s3 cp "s3://$S3_BUCKET/${s3_prefix}${file_name}" "s3://$remote_bucket/${s3_prefix}${file_name}" \
                --source-region "$(aws configure get region)" \
                --region "$REMOTE_REGION"
        fi
    else
        error "Failed to upload to S3"
        return 1
    fi
}

# Upload directory to S3
upload_directory_to_s3() {
    local dir_path="$1"
    local s3_prefix="$2"
    local dir_name=$(basename "$dir_path")
    
    log "Uploading directory to S3: s3://$S3_BUCKET/${s3_prefix}${dir_name}/"
    
    if aws s3 sync "$dir_path" "s3://$S3_BUCKET/${s3_prefix}${dir_name}/" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256; then
        success "Directory upload to S3 completed"
    else
        error "Failed to upload directory to S3"
        return 1
    fi
}

# Clean up old backups
cleanup_old_backups() {
    log "Cleaning up backups older than $RETENTION_DAYS days..."
    
    # Clean up local backups
    find "$BACKUP_DIR/full" -name "*.sql.gz*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/base" -type d -mtime "+$RETENTION_DAYS" -exec rm -rf {} +
    find "$BACKUP_DIR/wal" -name "*.lz4" -mtime "+$RETENTION_DAYS" -delete
    
    # Clean up S3 backups if configured
    if [ -n "$S3_BUCKET" ]; then
        local cutoff_date
        cutoff_date=$(date -d "$RETENTION_DAYS days ago" +%Y-%m-%d)
        
        log "Cleaning up S3 backups older than $cutoff_date"
        
        # This would require a more sophisticated script to parse S3 objects by date
        # For now, we'll rely on S3 lifecycle policies
    fi
    
    success "Backup cleanup completed"
}

# Send notification
send_notification() {
    local status="$1"
    local message="$2"
    local backup_path="$3"
    local backup_size="$4"
    
    local color=""
    local emoji=""
    
    case "$status" in
        SUCCESS)
            color="good"
            emoji="✅"
            ;;
        ERROR)
            color="danger"
            emoji="❌"
            ;;
        WARNING)
            color="warning"
            emoji="⚠️"
            ;;
    esac
    
    # Slack notification
    if [ -n "$SLACK_WEBHOOK" ]; then
        local payload=$(cat << EOF
{
    "attachments": [
        {
            "color": "$color",
            "title": "$emoji OLGulve Database Backup",
            "fields": [
                {
                    "title": "Status",
                    "value": "$status",
                    "short": true
                },
                {
                    "title": "Message",
                    "value": "$message",
                    "short": true
                },
                {
                    "title": "Backup Path",
                    "value": "$backup_path",
                    "short": false
                },
                {
                    "title": "Size",
                    "value": "$backup_size",
                    "short": true
                },
                {
                    "title": "Timestamp",
                    "value": "$(date)",
                    "short": true
                }
            ]
        }
    ]
}
EOF
        )
        
        curl -X POST -H 'Content-type: application/json' \
            --data "$payload" \
            "$SLACK_WEBHOOK" &> /dev/null || true
    fi
    
    # Generic webhook
    if [ -n "$WEBHOOK_URL" ]; then
        local webhook_payload=$(cat << EOF
{
    "service": "olgulve-backup",
    "status": "$status",
    "message": "$message",
    "backup_path": "$backup_path",
    "backup_size": "$backup_size",
    "timestamp": "$(date -Iseconds)"
}
EOF
        )
        
        curl -X POST -H 'Content-type: application/json' \
            --data "$webhook_payload" \
            "$WEBHOOK_URL" &> /dev/null || true
    fi
}

# Restore from backup
restore_from_backup() {
    local backup_file="$1"
    local restore_db="${2:-${DB_NAME}_restored}"
    
    log "Restoring database from: $backup_file"
    
    if [ ! -f "$backup_file" ]; then
        error "Backup file not found: $backup_file"
        return 1
    fi
    
    export PGPASSWORD="$DB_PASSWORD"
    
    # Decrypt if needed
    local working_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        if [ -z "$ENCRYPTION_KEY" ]; then
            error "Encryption key required for encrypted backup"
            return 1
        fi
        
        local temp_file="/tmp/restore_$(date +%s).sql.gz"
        log "Decrypting backup..."
        
        if ! openssl enc -aes-256-cbc -d -in "$backup_file" -out "$temp_file" -pass pass:"$ENCRYPTION_KEY"; then
            error "Failed to decrypt backup"
            return 1
        fi
        
        working_file="$temp_file"
    fi
    
    # Decompress if needed
    if [[ "$working_file" == *.gz ]]; then
        local uncompressed_file="${working_file%.gz}"
        log "Decompressing backup..."
        
        if ! gunzip -c "$working_file" > "$uncompressed_file"; then
            error "Failed to decompress backup"
            return 1
        fi
        
        working_file="$uncompressed_file"
    fi
    
    # Create restore database
    log "Creating restore database: $restore_db"
    createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$restore_db" || true
    
    # Restore database
    log "Restoring database data..."
    if pg_restore \
        --host="$DB_HOST" \
        --port="$DB_PORT" \
        --username="$DB_USER" \
        --dbname="$restore_db" \
        --verbose \
        --clean \
        --if-exists \
        --no-owner \
        --no-privileges \
        "$working_file"; then
        
        success "Database restore completed to: $restore_db"
        
        # Clean up temporary files
        [ -f "/tmp/restore_*.sql.gz" ] && rm -f /tmp/restore_*.sql.gz
        [ -f "/tmp/restore_*.sql" ] && rm -f /tmp/restore_*.sql
        
        return 0
    else
        error "Database restore failed"
        return 1
    fi
}

# Show backup status
show_status() {
    log "=== OLGulve Backup Status ==="
    
    # Show recent backups
    echo ""
    log "Recent Full Backups:"
    find "$BACKUP_DIR/full" -name "*.sql.gz*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    echo ""
    log "Recent Base Backups:"
    find "$BACKUP_DIR/base" -type d -name "base_*" -printf "%TY-%Tm-%Td %TH:%TM  %p\n" | sort -r | head -5
    
    # Check WAL archiving status
    echo ""
    local pid_file="/tmp/pg_receivewal.pid"
    if [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null; then
        success "WAL archiving is running (PID: $(cat "$pid_file"))"
    else
        warn "WAL archiving is not running"
    fi
    
    # Show disk usage
    echo ""
    log "Backup Directory Usage:"
    du -sh "$BACKUP_DIR"/* 2>/dev/null || true
    
    # Show S3 status if configured
    if [ -n "$S3_BUCKET" ]; then
        echo ""
        log "S3 Backup Status:"
        aws s3 ls "s3://$S3_BUCKET/" --recursive --human-readable | tail -10
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  full-backup     Perform full database backup"
    echo "  base-backup     Perform base backup for PITR"
    echo "  start-wal       Start continuous WAL archiving"
    echo "  stop-wal        Stop continuous WAL archiving"
    echo "  restore         Restore from backup file"
    echo "  cleanup         Clean up old backups"
    echo "  status          Show backup status"
    echo ""
    echo "Options:"
    echo "  --backup-file FILE      Backup file for restore command"
    echo "  --restore-db NAME       Target database name for restore"
    echo "  --retention-days DAYS   Backup retention period (default: 30)"
    echo "  --encryption-key KEY    Encryption key for backups"
    echo ""
    echo "Environment Variables:"
    echo "  DB_HOST                 Database host (default: postgres)"
    echo "  DB_PORT                 Database port (default: 5432)"
    echo "  DB_NAME                 Database name (default: olgulve_db)"
    echo "  DB_USER                 Database user (default: olgulve)"
    echo "  DB_PASSWORD             Database password"
    echo "  BACKUP_DIR              Backup directory"
    echo "  S3_BUCKET               S3 bucket for remote backups"
    echo "  SLACK_WEBHOOK           Slack webhook for notifications"
}

# Parse command line arguments
COMMAND=""
BACKUP_FILE=""
RESTORE_DB=""

while [[ $# -gt 0 ]]; do
    case $1 in
        full-backup|base-backup|start-wal|stop-wal|restore|cleanup|status)
            COMMAND="$1"
            shift
            ;;
        --backup-file)
            BACKUP_FILE="$2"
            shift 2
            ;;
        --restore-db)
            RESTORE_DB="$2"
            shift 2
            ;;
        --retention-days)
            RETENTION_DAYS="$2"
            shift 2
            ;;
        --encryption-key)
            ENCRYPTION_KEY="$2"
            shift 2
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
    initialize_backup_env
    
    case "$COMMAND" in
        full-backup)
            test_connection
            perform_full_backup
            cleanup_old_backups
            ;;
        base-backup)
            test_connection
            perform_base_backup
            cleanup_old_backups
            ;;
        start-wal)
            test_connection
            start_wal_archiving
            ;;
        stop-wal)
            stop_wal_archiving
            ;;
        restore)
            if [ -z "$BACKUP_FILE" ]; then
                error "Backup file required for restore command"
                usage
                exit 1
            fi
            restore_from_backup "$BACKUP_FILE" "$RESTORE_DB"
            ;;
        cleanup)
            cleanup_old_backups
            ;;
        status)
            show_status
            ;;
        "")
            log "No command specified, performing full backup..."
            test_connection
            perform_full_backup
            cleanup_old_backups
            ;;
        *)
            error "Invalid command: $COMMAND"
            usage
            exit 1
            ;;
    esac
}

# Run main function
main "$@"