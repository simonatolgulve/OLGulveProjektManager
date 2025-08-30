#!/bin/bash
set -euo pipefail

# Enterprise Redis Backup System for OLGulve
# Handles Redis data backup, replication monitoring, and disaster recovery

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/olgulve/redis}"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"

# Redis configuration
REDIS_HOST="${REDIS_HOST:-localhost}"
REDIS_PORT="${REDIS_PORT:-6380}"
REDIS_PASSWORD="${REDIS_PASSWORD:-MGJD1l97jPhN}"
REDIS_DB="${REDIS_DB:-0}"

# Backup configuration
RETENTION_DAYS="${RETENTION_DAYS:-7}"
COMPRESSION_LEVEL="${COMPRESSION_LEVEL:-6}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:-}"
S3_BUCKET="${S3_BUCKET:-olgulve-redis-backups}"
REMOTE_REGION="${REMOTE_REGION:-}"

# Redis data directory (for direct RDB backup)
REDIS_DATA_DIR="${REDIS_DATA_DIR:-/var/lib/docker/volumes/olgulve-redis-data/_data}"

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
    echo "[$timestamp] $1" >> "$LOG_DIR/redis-backup.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/redis-backup.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/redis-backup.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/redis-backup.log"
}

# Initialize backup environment
initialize_backup_env() {
    log "Initializing Redis backup environment..."
    
    # Create directories
    mkdir -p "$BACKUP_DIR"/{rdb,aof,export,metadata,temp}
    mkdir -p "$LOG_DIR"
    
    # Set permissions
    chmod 700 "$BACKUP_DIR"
    chmod 755 "$LOG_DIR"
    
    # Check required tools
    local missing_tools=()
    for tool in redis-cli gzip tar; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    # Check optional tools
    if [ -n "$ENCRYPTION_KEY" ] && ! command -v openssl &> /dev/null; then
        missing_tools+=("openssl")
    fi
    
    if [ -n "$S3_BUCKET" ] && ! command -v aws &> /dev/null; then
        missing_tools+=("aws")
    fi
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        exit 1
    fi
    
    success "Redis backup environment initialized"
}

# Test Redis connection
test_connection() {
    log "Testing Redis connection..."
    
    local auth_param=""
    if [ -n "$REDIS_PASSWORD" ]; then
        auth_param="-a $REDIS_PASSWORD"
    fi
    
    if redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param ping &> /dev/null; then
        success "Redis connection successful"
        return 0
    else
        error "Cannot connect to Redis server at $REDIS_HOST:$REDIS_PORT"
        return 1
    fi
}

# Get Redis server information
get_redis_info() {
    local auth_param=""
    if [ -n "$REDIS_PASSWORD" ]; then
        auth_param="-a $REDIS_PASSWORD"
    fi
    
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param info
}

# Perform RDB backup via BGSAVE
perform_rdb_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/rdb/olgulve_redis_${backup_date}.rdb"
    local metadata_file="$BACKUP_DIR/metadata/olgulve_redis_${backup_date}.json"
    
    log "Starting Redis RDB backup to: $backup_file"
    
    local auth_param=""
    if [ -n "$REDIS_PASSWORD" ]; then
        auth_param="-a $REDIS_PASSWORD"
    fi
    
    # Trigger background save
    log "Triggering BGSAVE command..."
    if ! redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param bgsave | grep -q "Background saving started"; then
        error "Failed to trigger BGSAVE"
        return 1
    fi
    
    # Wait for BGSAVE to complete
    log "Waiting for BGSAVE to complete..."
    local max_wait=300  # 5 minutes
    local wait_count=0
    
    while [ $wait_count -lt $max_wait ]; do
        local last_save
        last_save=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param lastsave 2>/dev/null || echo "0")
        
        sleep 2
        
        local current_save
        current_save=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param lastsave 2>/dev/null || echo "0")
        
        if [ "$current_save" -gt "$last_save" ]; then
            success "BGSAVE completed"
            break
        fi
        
        wait_count=$((wait_count + 2))
        
        if [ $((wait_count % 30)) -eq 0 ]; then
            log "Still waiting for BGSAVE to complete... ($wait_count/${max_wait}s)"
        fi
    done
    
    if [ $wait_count -ge $max_wait ]; then
        error "BGSAVE timeout after $max_wait seconds"
        return 1
    fi
    
    # Copy RDB file from Redis data directory
    if [ -f "$REDIS_DATA_DIR/dump.rdb" ]; then
        cp "$REDIS_DATA_DIR/dump.rdb" "$backup_file"
    else
        error "RDB file not found at $REDIS_DATA_DIR/dump.rdb"
        return 1
    fi
    
    # Compress the backup
    log "Compressing RDB backup..."
    if gzip -c "$backup_file" > "${backup_file}.gz"; then
        rm "$backup_file"
        backup_file="${backup_file}.gz"
    else
        error "Failed to compress backup"
        return 1
    fi
    
    # Encrypt if key is provided
    if [ -n "$ENCRYPTION_KEY" ]; then
        log "Encrypting backup..."
        local encrypted_file="${backup_file}.enc"
        
        if openssl enc -aes-256-cbc -salt -in "$backup_file" -out "$encrypted_file" -pass pass:"$ENCRYPTION_KEY"; then
            rm "$backup_file"
            backup_file="$encrypted_file"
        else
            error "Failed to encrypt backup"
            return 1
        fi
    fi
    
    # Calculate checksums
    local checksum
    checksum=$(sha256sum "$backup_file" | awk '{print $1}')
    echo "$checksum  $(basename "$backup_file")" > "${backup_file}.sha256"
    
    # Get backup size and Redis info
    local backup_size
    backup_size=$(du -h "$backup_file" | awk '{print $1}')
    local backup_bytes
    backup_bytes=$(du -b "$backup_file" | awk '{print $1}')
    
    # Get Redis statistics
    local redis_info
    redis_info=$(get_redis_info)
    local key_count
    key_count=$(echo "$redis_info" | grep "^db$REDIS_DB:" | sed 's/.*keys=\([0-9]*\).*/\1/' || echo "0")
    local used_memory
    used_memory=$(echo "$redis_info" | grep "^used_memory:" | cut -d: -f2 | tr -d '\r')
    
    # Create metadata file
    create_backup_metadata "$metadata_file" "rdb" "$backup_file" "$backup_bytes" "$checksum" "$key_count" "$used_memory"
    
    success "Redis RDB backup completed: $backup_file ($backup_size)"
    
    # Upload to S3 if configured
    if [ -n "$S3_BUCKET" ]; then
        upload_to_s3 "$backup_file" "redis/rdb/"
        upload_to_s3 "${backup_file}.sha256" "redis/rdb/"
        upload_to_s3 "$metadata_file" "redis/metadata/"
    fi
    
    # Send notification
    send_notification "SUCCESS" "Redis RDB backup completed" "$backup_file" "$backup_size" "$key_count"
    
    return 0
}

# Perform export backup (all keys)
perform_export_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/export/olgulve_redis_export_${backup_date}.txt"
    local metadata_file="$BACKUP_DIR/metadata/olgulve_redis_export_${backup_date}.json"
    
    log "Starting Redis export backup to: $backup_file"
    
    local auth_param=""
    if [ -n "$REDIS_PASSWORD" ]; then
        auth_param="-a $REDIS_PASSWORD"
    fi
    
    # Get all keys and export them
    log "Exporting all Redis keys..."
    
    # Create export file with header
    cat > "$backup_file" << EOF
# Redis Export Backup
# Date: $(date)
# Server: $REDIS_HOST:$REDIS_PORT
# Database: $REDIS_DB

EOF
    
    # Export all keys
    local key_count=0
    while IFS= read -r key; do
        if [ -n "$key" ]; then
            # Get key type
            local key_type
            key_type=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param type "$key" 2>/dev/null || echo "none")
            
            case "$key_type" in
                string)
                    local value
                    value=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param get "$key" 2>/dev/null || echo "")
                    echo "SET \"$key\" \"$value\"" >> "$backup_file"
                    ;;
                hash)
                    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param hgetall "$key" 2>/dev/null | \
                    while read -r field && read -r value; do
                        echo "HSET \"$key\" \"$field\" \"$value\"" >> "$backup_file"
                    done
                    ;;
                list)
                    local length
                    length=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param llen "$key" 2>/dev/null || echo "0")
                    for ((i=0; i<length; i++)); do
                        local value
                        value=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param lindex "$key" $i 2>/dev/null || echo "")
                        echo "RPUSH \"$key\" \"$value\"" >> "$backup_file"
                    done
                    ;;
                set)
                    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param smembers "$key" 2>/dev/null | \
                    while read -r member; do
                        echo "SADD \"$key\" \"$member\"" >> "$backup_file"
                    done
                    ;;
                zset)
                    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param zrange "$key" 0 -1 withscores 2>/dev/null | \
                    while read -r member && read -r score; do
                        echo "ZADD \"$key\" $score \"$member\"" >> "$backup_file"
                    done
                    ;;
            esac
            
            # Add TTL if exists
            local ttl
            ttl=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param ttl "$key" 2>/dev/null || echo "-1")
            if [ "$ttl" -gt 0 ]; then
                echo "EXPIRE \"$key\" $ttl" >> "$backup_file"
            fi
            
            key_count=$((key_count + 1))
            
            if [ $((key_count % 1000)) -eq 0 ]; then
                log "Exported $key_count keys..."
            fi
        fi
    done < <(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" $auth_param --scan)
    
    if [ "$key_count" -eq 0 ]; then
        warn "No keys found to export"
        return 0
    fi
    
    log "Exported $key_count keys"
    
    # Compress the backup
    log "Compressing export backup..."
    if gzip -c "$backup_file" > "${backup_file}.gz"; then
        rm "$backup_file"
        backup_file="${backup_file}.gz"
    else
        error "Failed to compress backup"
        return 1
    fi
    
    # Encrypt if key is provided
    if [ -n "$ENCRYPTION_KEY" ]; then
        log "Encrypting backup..."
        local encrypted_file="${backup_file}.enc"
        
        if openssl enc -aes-256-cbc -salt -in "$backup_file" -out "$encrypted_file" -pass pass:"$ENCRYPTION_KEY"; then
            rm "$backup_file"
            backup_file="$encrypted_file"
        else
            error "Failed to encrypt backup"
            return 1
        fi
    fi
    
    # Calculate checksums
    local checksum
    checksum=$(sha256sum "$backup_file" | awk '{print $1}')
    echo "$checksum  $(basename "$backup_file")" > "${backup_file}.sha256"
    
    # Get backup size
    local backup_size
    backup_size=$(du -h "$backup_file" | awk '{print $1}')
    local backup_bytes
    backup_bytes=$(du -b "$backup_file" | awk '{print $1}')
    
    # Get Redis statistics
    local redis_info
    redis_info=$(get_redis_info)
    local used_memory
    used_memory=$(echo "$redis_info" | grep "^used_memory:" | cut -d: -f2 | tr -d '\r')
    
    # Create metadata file
    create_backup_metadata "$metadata_file" "export" "$backup_file" "$backup_bytes" "$checksum" "$key_count" "$used_memory"
    
    success "Redis export backup completed: $backup_file ($backup_size)"
    
    # Upload to S3 if configured
    if [ -n "$S3_BUCKET" ]; then
        upload_to_s3 "$backup_file" "redis/export/"
        upload_to_s3 "${backup_file}.sha256" "redis/export/"
        upload_to_s3 "$metadata_file" "redis/metadata/"
    fi
    
    # Send notification
    send_notification "SUCCESS" "Redis export backup completed" "$backup_file" "$backup_size" "$key_count"
    
    return 0
}

# Create backup metadata file
create_backup_metadata() {
    local metadata_file="$1"
    local backup_type="$2"
    local backup_file="$3"
    local backup_size="$4"
    local checksum="$5"
    local key_count="$6"
    local used_memory="$7"
    
    cat > "$metadata_file" << EOF
{
    "backup_info": {
        "type": "$backup_type",
        "timestamp": "$(date -Iseconds)",
        "file": "$(basename "$backup_file")",
        "size_bytes": $backup_size,
        "size_human": "$(numfmt --to=iec $backup_size)",
        "checksum_sha256": "$checksum",
        "encryption": $([ -n "$ENCRYPTION_KEY" ] && echo "true" || echo "false"),
        "compression": "gzip"
    },
    "redis_info": {
        "host": "$REDIS_HOST",
        "port": $REDIS_PORT,
        "database": $REDIS_DB,
        "key_count": $key_count,
        "used_memory": "$used_memory",
        "used_memory_human": "$(numfmt --to=iec ${used_memory:-0})"
    },
    "environment": {
        "hostname": "$(hostname)",
        "user": "$(whoami)",
        "retention_days": $RETENTION_DAYS,
        "s3_bucket": "${S3_BUCKET:-null}",
        "remote_region": "${REMOTE_REGION:-null}"
    }
}
EOF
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
                --region "$REMOTE_REGION" || warn "Cross-region replication failed"
        fi
    else
        error "Failed to upload to S3"
        return 1
    fi
}

# Restore from RDB backup
restore_from_rdb() {
    local backup_file="$1"
    local target_host="${2:-$REDIS_HOST}"
    local target_port="${3:-$REDIS_PORT}"
    
    log "Restoring Redis from RDB backup: $backup_file"
    
    if [ ! -f "$backup_file" ]; then
        error "Backup file not found: $backup_file"
        return 1
    fi
    
    # Decrypt if needed
    local working_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        if [ -z "$ENCRYPTION_KEY" ]; then
            error "Encryption key required for encrypted backup"
            return 1
        fi
        
        local temp_file="/tmp/restore_redis_$(date +%s).rdb.gz"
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
    
    # Stop Redis server temporarily (if local)
    if [ "$target_host" = "$REDIS_HOST" ] && [ "$target_port" = "$REDIS_PORT" ]; then
        log "Stopping Redis server for restore..."
        # This would need to be adapted based on how Redis is deployed (Docker, systemd, etc.)
        warn "Manual Redis server restart required after copying RDB file"
    fi
    
    # Copy RDB file to Redis data directory
    log "Copying RDB file to Redis data directory..."
    if cp "$working_file" "$REDIS_DATA_DIR/dump.rdb"; then
        success "RDB file copied successfully"
        
        # Clean up temporary files
        [ -f "/tmp/restore_redis_*.rdb.gz" ] && rm -f /tmp/restore_redis_*.rdb.gz
        [ -f "/tmp/restore_redis_*.rdb" ] && rm -f /tmp/restore_redis_*.rdb
        
        log "Restore completed. Please restart Redis server to load the restored data."
        return 0
    else
        error "Failed to copy RDB file"
        return 1
    fi
}

# Restore from export backup
restore_from_export() {
    local backup_file="$1"
    local target_host="${2:-$REDIS_HOST}"
    local target_port="${3:-$REDIS_PORT}"
    
    log "Restoring Redis from export backup: $backup_file"
    
    if [ ! -f "$backup_file" ]; then
        error "Backup file not found: $backup_file"
        return 1
    fi
    
    local auth_param=""
    if [ -n "$REDIS_PASSWORD" ]; then
        auth_param="-a $REDIS_PASSWORD"
    fi
    
    # Test connection to target Redis
    if ! redis-cli -h "$target_host" -p "$target_port" $auth_param ping &> /dev/null; then
        error "Cannot connect to target Redis server at $target_host:$target_port"
        return 1
    fi
    
    # Decrypt if needed
    local working_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        if [ -z "$ENCRYPTION_KEY" ]; then
            error "Encryption key required for encrypted backup"
            return 1
        fi
        
        local temp_file="/tmp/restore_redis_export_$(date +%s).txt.gz"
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
    
    # Execute Redis commands from export file
    log "Executing Redis commands from export file..."
    local command_count=0
    local error_count=0
    
    while IFS= read -r line; do
        # Skip comments and empty lines
        if [[ "$line" =~ ^#.*$ ]] || [[ -z "$line" ]]; then
            continue
        fi
        
        # Execute Redis command
        if echo "$line" | redis-cli -h "$target_host" -p "$target_port" $auth_param &>/dev/null; then
            command_count=$((command_count + 1))
        else
            error_count=$((error_count + 1))
        fi
        
        if [ $((command_count % 1000)) -eq 0 ]; then
            log "Executed $command_count commands..."
        fi
    done < "$working_file"
    
    # Clean up temporary files
    [ -f "/tmp/restore_redis_export_*.txt.gz" ] && rm -f /tmp/restore_redis_export_*.txt.gz
    [ -f "/tmp/restore_redis_export_*.txt" ] && rm -f /tmp/restore_redis_export_*.txt
    
    if [ "$error_count" -gt 0 ]; then
        warn "Restore completed with $error_count errors ($command_count commands executed)"
    else
        success "Redis export restore completed ($command_count commands executed)"
    fi
    
    return 0
}

# Clean up old backups
cleanup_old_backups() {
    log "Cleaning up Redis backups older than $RETENTION_DAYS days..."
    
    # Clean up local backups
    find "$BACKUP_DIR/rdb" -name "*.rdb*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/aof" -name "*.aof*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/export" -name "*.txt*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/metadata" -name "*.json" -mtime "+$RETENTION_DAYS" -delete
    
    # Clean up old temp files
    find "$BACKUP_DIR/temp" -type f -mtime +1 -delete
    
    success "Redis backup cleanup completed"
}

# Send notification
send_notification() {
    local status="$1"
    local message="$2"
    local backup_path="$3"
    local backup_size="$4"
    local key_count="$5"
    
    local color=""
    local emoji=""
    
    case "$status" in
        SUCCESS)
            color="good"
            emoji="🔑"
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
            "title": "$emoji OLGulve Redis Backup",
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
                    "title": "Keys",
                    "value": "$key_count",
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
}

# Show backup status
show_status() {
    log "=== OLGulve Redis Backup Status ==="
    
    # Show Redis server info
    echo ""
    log "Redis Server Information:"
    if test_connection; then
        get_redis_info | head -20
    else
        warn "Cannot connect to Redis server"
    fi
    
    # Show recent backups
    echo ""
    log "Recent RDB Backups:"
    find "$BACKUP_DIR/rdb" -name "*.rdb*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    echo ""
    log "Recent Export Backups:"
    find "$BACKUP_DIR/export" -name "*.txt*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    # Show disk usage
    echo ""
    log "Backup Directory Usage:"
    du -sh "$BACKUP_DIR"/* 2>/dev/null || true
    
    # Show S3 status if configured
    if [ -n "$S3_BUCKET" ]; then
        echo ""
        log "S3 Redis Backup Status:"
        aws s3 ls "s3://$S3_BUCKET/redis/" --recursive --human-readable | tail -10 || warn "Failed to list S3 objects"
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  rdb-backup          Perform RDB backup via BGSAVE"
    echo "  export-backup       Perform export backup (all keys)"
    echo "  restore-rdb         Restore from RDB backup file"
    echo "  restore-export      Restore from export backup file"
    echo "  cleanup             Clean up old backups"
    echo "  status              Show backup status"
    echo ""
    echo "Options:"
    echo "  --backup-file FILE      Backup file for restore commands"
    echo "  --target-host HOST      Target Redis host for restore"
    echo "  --target-port PORT      Target Redis port for restore"
    echo "  --retention-days DAYS   Backup retention period (default: 7)"
    echo "  --encryption-key KEY    Encryption key for backups"
    echo ""
    echo "Environment Variables:"
    echo "  REDIS_HOST              Redis server host"
    echo "  REDIS_PORT              Redis server port"
    echo "  REDIS_PASSWORD          Redis server password"
    echo "  REDIS_DATA_DIR          Redis data directory"
    echo "  S3_BUCKET               S3 bucket for backups"
    echo "  SLACK_WEBHOOK           Slack webhook for notifications"
}

# Parse command line arguments
COMMAND=""
BACKUP_FILE=""
TARGET_HOST=""
TARGET_PORT=""

while [[ $# -gt 0 ]]; do
    case $1 in
        rdb-backup|export-backup|restore-rdb|restore-export|cleanup|status)
            COMMAND="$1"
            shift
            ;;
        --backup-file)
            BACKUP_FILE="$2"
            shift 2
            ;;
        --target-host)
            TARGET_HOST="$2"
            shift 2
            ;;
        --target-port)
            TARGET_PORT="$2"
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
        rdb-backup)
            test_connection
            perform_rdb_backup
            cleanup_old_backups
            ;;
        export-backup)
            test_connection
            perform_export_backup
            cleanup_old_backups
            ;;
        restore-rdb)
            if [ -z "$BACKUP_FILE" ]; then
                error "Backup file required for restore command"
                usage
                exit 1
            fi
            restore_from_rdb "$BACKUP_FILE" "$TARGET_HOST" "$TARGET_PORT"
            ;;
        restore-export)
            if [ -z "$BACKUP_FILE" ]; then
                error "Backup file required for restore command"
                usage
                exit 1
            fi
            restore_from_export "$BACKUP_FILE" "$TARGET_HOST" "$TARGET_PORT"
            ;;
        cleanup)
            cleanup_old_backups
            ;;
        status)
            show_status
            ;;
        "")
            log "No command specified, performing RDB backup..."
            test_connection
            perform_rdb_backup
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