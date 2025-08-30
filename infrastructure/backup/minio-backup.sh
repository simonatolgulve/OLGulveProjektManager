#!/bin/bash
set -euo pipefail

# Enterprise MinIO Backup and Replication for OLGulve
# Handles MinIO data backup, replication, and disaster recovery

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/olgulve/minio}"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"

# MinIO configuration
MINIO_ENDPOINT="${MINIO_ENDPOINT:-http://localhost:9002}"
MINIO_ACCESS_KEY="${MINIO_ACCESS_KEY:-minioadmin}"
MINIO_SECRET_KEY="${MINIO_SECRET_KEY:-MGJD1l97jPhN}"
MINIO_BUCKET="${MINIO_BUCKET:-documents}"

# Backup configuration
RETENTION_DAYS="${RETENTION_DAYS:-30}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:-}"
S3_BACKUP_BUCKET="${S3_BACKUP_BUCKET:-olgulve-minio-backups}"
REMOTE_REGION="${REMOTE_REGION:-eu-west-1}"

# Replication configuration
REPLICA_ENDPOINT="${REPLICA_ENDPOINT:-}"
REPLICA_ACCESS_KEY="${REPLICA_ACCESS_KEY:-}"
REPLICA_SECRET_KEY="${REPLICA_SECRET_KEY:-}"
ENABLE_REPLICATION="${ENABLE_REPLICATION:-true}"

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
    echo "[$timestamp] $1" >> "$LOG_DIR/minio-backup.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/minio-backup.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/minio-backup.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/minio-backup.log"
}

# Initialize backup environment
initialize_backup_env() {
    log "Initializing MinIO backup environment..."
    
    # Create directories
    mkdir -p "$BACKUP_DIR"/{full,incremental,metadata,temp}
    mkdir -p "$LOG_DIR"
    
    # Set permissions
    chmod 700 "$BACKUP_DIR"
    chmod 755 "$LOG_DIR"
    
    # Check required tools
    local missing_tools=()
    for tool in mc aws tar gzip; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        exit 1
    fi
    
    # Configure MinIO client
    configure_minio_client
    
    success "MinIO backup environment initialized"
}

# Configure MinIO client
configure_minio_client() {
    log "Configuring MinIO client..."
    
    # Add MinIO server alias
    if ! mc alias set olgulve "$MINIO_ENDPOINT" "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" &>/dev/null; then
        error "Failed to configure MinIO client for primary server"
        exit 1
    fi
    
    # Test connection
    if ! mc admin info olgulve &>/dev/null; then
        error "Cannot connect to MinIO server: $MINIO_ENDPOINT"
        exit 1
    fi
    
    # Configure replica if enabled
    if [ "$ENABLE_REPLICATION" = "true" ] && [ -n "$REPLICA_ENDPOINT" ]; then
        log "Configuring replica MinIO server..."
        
        if ! mc alias set olgulve-replica "$REPLICA_ENDPOINT" "$REPLICA_ACCESS_KEY" "$REPLICA_SECRET_KEY" &>/dev/null; then
            warn "Failed to configure MinIO client for replica server"
        else
            if ! mc admin info olgulve-replica &>/dev/null; then
                warn "Cannot connect to replica MinIO server: $REPLICA_ENDPOINT"
            else
                success "Replica MinIO server configured"
            fi
        fi
    fi
    
    success "MinIO client configured"
}

# Create bucket if it doesn't exist
ensure_bucket_exists() {
    local bucket_name="$1"
    local alias="${2:-olgulve}"
    
    if ! mc ls "$alias/$bucket_name" &>/dev/null; then
        log "Creating bucket: $bucket_name"
        if mc mb "$alias/$bucket_name"; then
            success "Bucket created: $bucket_name"
        else
            error "Failed to create bucket: $bucket_name"
            return 1
        fi
    else
        log "Bucket already exists: $bucket_name"
    fi
}

# Perform full MinIO backup
perform_full_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/full/olgulve_minio_${backup_date}.tar.gz"
    local metadata_file="$BACKUP_DIR/metadata/olgulve_minio_${backup_date}.json"
    local temp_dir="$BACKUP_DIR/temp/minio_backup_$$"
    
    log "Starting full MinIO backup to: $backup_file"
    
    mkdir -p "$temp_dir"
    
    # Get list of all buckets
    local buckets
    buckets=$(mc ls olgulve | awk '{print $5}' | grep -v "^$" || true)
    
    if [ -z "$buckets" ]; then
        warn "No buckets found in MinIO"
        return 0
    fi
    
    local total_objects=0
    local total_size=0
    local bucket_info=()
    
    # Backup each bucket
    for bucket in $buckets; do
        log "Backing up bucket: $bucket"
        
        local bucket_dir="$temp_dir/$bucket"
        mkdir -p "$bucket_dir"
        
        # Mirror bucket contents
        if mc mirror "olgulve/$bucket" "$bucket_dir" --overwrite; then
            # Get bucket statistics
            local object_count
            object_count=$(find "$bucket_dir" -type f | wc -l)
            local bucket_size
            bucket_size=$(du -sb "$bucket_dir" 2>/dev/null | awk '{print $1}' || echo "0")
            
            bucket_info+=("$bucket:$object_count:$bucket_size")
            total_objects=$((total_objects + object_count))
            total_size=$((total_size + bucket_size))
            
            success "Bucket backup completed: $bucket ($object_count objects, $(numfmt --to=iec $bucket_size))"
        else
            error "Failed to backup bucket: $bucket"
            continue
        fi
    done
    
    if [ "$total_objects" -eq 0 ]; then
        warn "No objects found to backup"
        rm -rf "$temp_dir"
        return 0
    fi
    
    log "Creating archive for $total_objects objects ($(numfmt --to=iec $total_size))..."
    
    # Create compressed archive
    if tar -czf "$backup_file" -C "$temp_dir" .; then
        # Clean up temp directory
        rm -rf "$temp_dir"
        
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
        
        # Get final backup size
        local backup_size
        backup_size=$(du -h "$backup_file" | awk '{print $1}')
        local backup_bytes
        backup_bytes=$(du -b "$backup_file" | awk '{print $1}')
        
        # Create metadata file
        create_backup_metadata "$metadata_file" "full" "$backup_file" "$backup_bytes" "$checksum" "${bucket_info[@]}"
        
        success "Full MinIO backup completed: $backup_file ($backup_size)"
        
        # Upload to S3 if configured
        if [ -n "$S3_BACKUP_BUCKET" ]; then
            upload_to_s3 "$backup_file" "minio/full/"
            upload_to_s3 "${backup_file}.sha256" "minio/full/"
            upload_to_s3 "$metadata_file" "minio/metadata/"
        fi
        
        # Send notification
        send_notification "SUCCESS" "Full MinIO backup completed" "$backup_file" "$backup_size" "$total_objects"
        
        return 0
    else
        error "Full MinIO backup failed"
        rm -rf "$temp_dir"
        send_notification "ERROR" "Full MinIO backup failed" "$backup_file" "N/A" "0"
        return 1
    fi
}

# Setup MinIO bucket replication
setup_replication() {
    if [ "$ENABLE_REPLICATION" != "true" ] || [ -z "$REPLICA_ENDPOINT" ]; then
        warn "Replication not configured or disabled"
        return 0
    fi
    
    log "Setting up MinIO bucket replication..."
    
    # Get list of buckets to replicate
    local buckets
    buckets=$(mc ls olgulve | awk '{print $5}' | grep -v "^$" || true)
    
    if [ -z "$buckets" ]; then
        warn "No buckets found for replication"
        return 0
    fi
    
    # Setup replication for each bucket
    for bucket in $buckets; do
        log "Setting up replication for bucket: $bucket"
        
        # Ensure bucket exists on replica
        ensure_bucket_exists "$bucket" "olgulve-replica"
        
        # Configure versioning (required for replication)
        if mc version enable "olgulve/$bucket"; then
            mc version enable "olgulve-replica/$bucket"
            
            # Setup replication rule
            local replication_config="/tmp/replication_${bucket}_$$.json"
            cat > "$replication_config" << EOF
{
    "Role": "arn:aws:iam::minioadmin:role/replication-role",
    "Rules": [
        {
            "ID": "ReplicateEverything",
            "Status": "Enabled",
            "Priority": 1,
            "DeleteMarkerReplication": {
                "Status": "Enabled"
            },
            "Filter": {},
            "Destination": {
                "Bucket": "arn:aws:s3:::$bucket",
                "StorageClass": "STANDARD"
            }
        }
    ]
}
EOF
            
            # Apply replication configuration
            if mc replicate add "olgulve/$bucket" \
                --remote-bucket "olgulve-replica/$bucket" \
                --replicate "delete,delete-marker,existing-objects"; then
                success "Replication configured for bucket: $bucket"
            else
                warn "Failed to configure replication for bucket: $bucket"
            fi
            
            rm -f "$replication_config"
        else
            warn "Failed to enable versioning for bucket: $bucket"
        fi
    done
    
    success "MinIO replication setup completed"
}

# Monitor replication status
monitor_replication() {
    if [ "$ENABLE_REPLICATION" != "true" ] || [ -z "$REPLICA_ENDPOINT" ]; then
        log "Replication monitoring skipped (not configured)"
        return 0
    fi
    
    log "Monitoring MinIO replication status..."
    
    local buckets
    buckets=$(mc ls olgulve | awk '{print $5}' | grep -v "^$" || true)
    
    local replication_issues=0
    
    for bucket in $buckets; do
        log "Checking replication status for: $bucket"
        
        # Get replication metrics
        local repl_status
        repl_status=$(mc replicate resync status "olgulve/$bucket" 2>/dev/null || echo "error")
        
        if [ "$repl_status" = "error" ]; then
            error "Replication status check failed for bucket: $bucket"
            replication_issues=$((replication_issues + 1))
        else
            log "Replication status for $bucket: OK"
        fi
        
        # Compare object counts between primary and replica
        local primary_count
        primary_count=$(mc ls "olgulve/$bucket" --recursive 2>/dev/null | wc -l || echo "0")
        local replica_count
        replica_count=$(mc ls "olgulve-replica/$bucket" --recursive 2>/dev/null | wc -l || echo "0")
        
        if [ "$primary_count" -ne "$replica_count" ]; then
            warn "Object count mismatch for $bucket: primary=$primary_count, replica=$replica_count"
            replication_issues=$((replication_issues + 1))
        else
            success "Object count matches for $bucket: $primary_count objects"
        fi
    done
    
    if [ "$replication_issues" -gt 0 ]; then
        error "Found $replication_issues replication issues"
        send_notification "WARNING" "MinIO replication issues detected" "Multiple buckets" "$replication_issues issues" "0"
    else
        success "All replication checks passed"
    fi
}

# Create backup metadata file
create_backup_metadata() {
    local metadata_file="$1"
    local backup_type="$2"
    local backup_file="$3"
    local backup_size="$4"
    local checksum="$5"
    shift 5
    local buckets=("$@")
    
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
        "compression": "gzip",
        "minio_endpoint": "$MINIO_ENDPOINT",
        "replication_enabled": $([ "$ENABLE_REPLICATION" = "true" ] && echo "true" || echo "false")
    },
    "buckets": [
EOF
    
    local first=true
    for bucket in "${buckets[@]}"; do
        local name=$(echo "$bucket" | cut -d: -f1)
        local objects=$(echo "$bucket" | cut -d: -f2)
        local size=$(echo "$bucket" | cut -d: -f3)
        
        if [ "$first" = true ]; then
            first=false
        else
            echo "," >> "$metadata_file"
        fi
        
        cat >> "$metadata_file" << EOF
        {
            "name": "$name",
            "object_count": $objects,
            "size_bytes": $size,
            "size_human": "$(numfmt --to=iec $size)"
        }
EOF
    done
    
    cat >> "$metadata_file" << EOF
    ],
    "environment": {
        "hostname": "$(hostname)",
        "user": "$(whoami)",
        "retention_days": $RETENTION_DAYS,
        "s3_backup_bucket": "${S3_BACKUP_BUCKET:-null}",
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
    
    log "Uploading to S3: s3://$S3_BACKUP_BUCKET/${s3_prefix}${file_name}"
    
    if aws s3 cp "$file_path" "s3://$S3_BACKUP_BUCKET/${s3_prefix}${file_name}" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256; then
        success "Upload to S3 completed"
        
        # Cross-region replication if configured
        if [ -n "$REMOTE_REGION" ]; then
            local remote_bucket="${S3_BACKUP_BUCKET}-${REMOTE_REGION}"
            log "Replicating to remote region: $remote_bucket"
            
            aws s3 cp "s3://$S3_BACKUP_BUCKET/${s3_prefix}${file_name}" "s3://$remote_bucket/${s3_prefix}${file_name}" \
                --source-region "$(aws configure get region)" \
                --region "$REMOTE_REGION" || warn "Cross-region replication failed"
        fi
    else
        error "Failed to upload to S3"
        return 1
    fi
}

# Restore from backup
restore_from_backup() {
    local backup_file="$1"
    local restore_alias="${2:-olgulve-restore}"
    local restore_endpoint="${3:-http://localhost:9003}"
    
    log "Restoring MinIO data from: $backup_file"
    
    if [ ! -f "$backup_file" ]; then
        error "Backup file not found: $backup_file"
        return 1
    fi
    
    # Configure restore MinIO instance
    log "Configuring restore MinIO instance..."
    if ! mc alias set "$restore_alias" "$restore_endpoint" "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" &>/dev/null; then
        error "Failed to configure restore MinIO instance"
        return 1
    fi
    
    # Decrypt if needed
    local working_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        if [ -z "$ENCRYPTION_KEY" ]; then
            error "Encryption key required for encrypted backup"
            return 1
        fi
        
        local temp_file="/tmp/restore_minio_$(date +%s).tar.gz"
        log "Decrypting backup..."
        
        if ! openssl enc -aes-256-cbc -d -in "$backup_file" -out "$temp_file" -pass pass:"$ENCRYPTION_KEY"; then
            error "Failed to decrypt backup"
            return 1
        fi
        
        working_file="$temp_file"
    fi
    
    # Extract archive
    local extract_dir="/tmp/minio_restore_$$"
    mkdir -p "$extract_dir"
    
    log "Extracting backup archive..."
    if tar -xzf "$working_file" -C "$extract_dir"; then
        log "Restoring buckets..."
        
        # Restore each bucket
        for bucket_dir in "$extract_dir"/*; do
            if [ -d "$bucket_dir" ]; then
                local bucket_name=$(basename "$bucket_dir")
                log "Restoring bucket: $bucket_name"
                
                # Create bucket if it doesn't exist
                ensure_bucket_exists "$bucket_name" "$restore_alias"
                
                # Upload contents
                if mc mirror "$bucket_dir" "$restore_alias/$bucket_name" --overwrite; then
                    success "Bucket restored: $bucket_name"
                else
                    error "Failed to restore bucket: $bucket_name"
                fi
            fi
        done
        
        # Clean up
        rm -rf "$extract_dir"
        [ -f "/tmp/restore_minio_*.tar.gz" ] && rm -f /tmp/restore_minio_*.tar.gz
        
        success "MinIO restore completed"
        return 0
    else
        error "MinIO restore failed"
        rm -rf "$extract_dir"
        return 1
    fi
}

# Clean up old backups
cleanup_old_backups() {
    log "Cleaning up MinIO backups older than $RETENTION_DAYS days..."
    
    # Clean up local backups
    find "$BACKUP_DIR/full" -name "*.tar.gz*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/incremental" -name "*.tar.gz*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/metadata" -name "*.json" -mtime "+$RETENTION_DAYS" -delete
    
    # Clean up old temp files
    find "$BACKUP_DIR/temp" -type f -mtime +1 -delete
    
    success "MinIO backup cleanup completed"
}

# Send notification
send_notification() {
    local status="$1"
    local message="$2"
    local backup_path="$3"
    local backup_size="$4"
    local object_count="$5"
    
    local color=""
    local emoji=""
    
    case "$status" in
        SUCCESS)
            color="good"
            emoji="🪣"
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
            "title": "$emoji OLGulve MinIO Backup",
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
                    "title": "Objects",
                    "value": "$object_count",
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
    log "=== OLGulve MinIO Backup Status ==="
    
    # Show MinIO server info
    echo ""
    log "MinIO Server Information:"
    mc admin info olgulve 2>/dev/null || warn "Cannot connect to MinIO server"
    
    # Show buckets
    echo ""
    log "MinIO Buckets:"
    mc ls olgulve 2>/dev/null || warn "Cannot list buckets"
    
    # Show replication status if enabled
    if [ "$ENABLE_REPLICATION" = "true" ] && [ -n "$REPLICA_ENDPOINT" ]; then
        echo ""
        log "Replication Status:"
        monitor_replication
    fi
    
    # Show recent backups
    echo ""
    log "Recent Full Backups:"
    find "$BACKUP_DIR/full" -name "*.tar.gz*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    # Show disk usage
    echo ""
    log "Backup Directory Usage:"
    du -sh "$BACKUP_DIR"/* 2>/dev/null || true
    
    # Show S3 status if configured
    if [ -n "$S3_BACKUP_BUCKET" ]; then
        echo ""
        log "S3 MinIO Backup Status:"
        aws s3 ls "s3://$S3_BACKUP_BUCKET/minio/" --recursive --human-readable | tail -10 || warn "Failed to list S3 objects"
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  full-backup         Perform full MinIO backup"
    echo "  setup-replication   Setup bucket replication"
    echo "  monitor-replication Monitor replication status"
    echo "  restore             Restore from backup file"
    echo "  cleanup             Clean up old backups"
    echo "  status              Show backup and replication status"
    echo ""
    echo "Options:"
    echo "  --backup-file FILE      Backup file for restore command"
    echo "  --restore-endpoint URL  MinIO endpoint for restore"
    echo "  --retention-days DAYS   Backup retention period (default: 30)"
    echo "  --encryption-key KEY    Encryption key for backups"
    echo ""
    echo "Environment Variables:"
    echo "  MINIO_ENDPOINT          MinIO server endpoint"
    echo "  MINIO_ACCESS_KEY        MinIO access key"
    echo "  MINIO_SECRET_KEY        MinIO secret key"
    echo "  REPLICA_ENDPOINT        Replica MinIO endpoint"
    echo "  S3_BACKUP_BUCKET        S3 bucket for backups"
    echo "  SLACK_WEBHOOK           Slack webhook for notifications"
}

# Parse command line arguments
COMMAND=""
BACKUP_FILE=""
RESTORE_ENDPOINT=""

while [[ $# -gt 0 ]]; do
    case $1 in
        full-backup|setup-replication|monitor-replication|restore|cleanup|status)
            COMMAND="$1"
            shift
            ;;
        --backup-file)
            BACKUP_FILE="$2"
            shift 2
            ;;
        --restore-endpoint)
            RESTORE_ENDPOINT="$2"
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
            perform_full_backup
            cleanup_old_backups
            ;;
        setup-replication)
            setup_replication
            ;;
        monitor-replication)
            monitor_replication
            ;;
        restore)
            if [ -z "$BACKUP_FILE" ]; then
                error "Backup file required for restore command"
                usage
                exit 1
            fi
            restore_from_backup "$BACKUP_FILE" "olgulve-restore" "$RESTORE_ENDPOINT"
            ;;
        cleanup)
            cleanup_old_backups
            ;;
        status)
            show_status
            ;;
        "")
            log "No command specified, performing full backup..."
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