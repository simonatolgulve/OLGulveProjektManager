#!/bin/bash
set -euo pipefail

# Enterprise File Backup System for OLGulve
# Handles file storage, uploads, and document versioning with S3 integration

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/olgulve/files}"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"

# Source directories to backup
UPLOAD_DIR="${UPLOAD_DIR:-/app/uploads}"
MINIO_DATA_DIR="${MINIO_DATA_DIR:-/var/lib/docker/volumes/olgulve-minio-data/_data}"
DOCUMENTS_DIR="${DOCUMENTS_DIR:-/app/documents}"
CONFIG_DIR="${CONFIG_DIR:-/app/config}"

# Backup configuration
RETENTION_DAYS="${RETENTION_DAYS:-90}"
COMPRESSION_LEVEL="${COMPRESSION_LEVEL:-6}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:-}"
S3_BUCKET="${S3_BUCKET:-olgulve-file-backups}"
REMOTE_REGION="${REMOTE_REGION:-}"
VERSIONING_ENABLED="${VERSIONING_ENABLED:-true}"

# Exclusions
EXCLUDE_PATTERNS="${EXCLUDE_PATTERNS:-*.tmp,*.log,*.cache,node_modules,*/.git}"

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
    echo "[$timestamp] $1" >> "$LOG_DIR/file-backup.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/file-backup.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/file-backup.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/file-backup.log"
}

# Initialize backup environment
initialize_backup_env() {
    log "Initializing file backup environment..."
    
    # Create directories
    mkdir -p "$BACKUP_DIR"/{full,incremental,temp,metadata}
    mkdir -p "$LOG_DIR"
    
    # Set permissions
    chmod 700 "$BACKUP_DIR"
    chmod 755 "$LOG_DIR"
    
    # Check required tools
    local missing_tools=()
    for tool in tar gzip rsync find; do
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
    
    success "File backup environment initialized"
}

# Create exclusion file for tar/rsync
create_exclusion_file() {
    local exclusion_file="/tmp/file_backup_exclusions_$$"
    
    # Convert comma-separated patterns to newline-separated
    echo "$EXCLUDE_PATTERNS" | tr ',' '\n' > "$exclusion_file"
    
    # Add common exclusions
    cat >> "$exclusion_file" << EOF
*.swp
*.swo
*~
.DS_Store
Thumbs.db
*.pid
*.lock
*/lost+found
*/tmp/*
*/.tmp
EOF
    
    echo "$exclusion_file"
}

# Calculate directory size and file count
calculate_directory_stats() {
    local dir="$1"
    
    if [ ! -d "$dir" ]; then
        echo "0 0 0"  # size files dirs
        return
    fi
    
    local size=$(du -sb "$dir" 2>/dev/null | awk '{print $1}' || echo "0")
    local file_count=$(find "$dir" -type f 2>/dev/null | wc -l || echo "0")
    local dir_count=$(find "$dir" -type d 2>/dev/null | wc -l || echo "0")
    
    echo "$size $file_count $dir_count"
}

# Perform full file backup
perform_full_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/full/olgulve_files_${backup_date}.tar.gz"
    local metadata_file="$BACKUP_DIR/metadata/olgulve_files_${backup_date}.json"
    
    log "Starting full file backup to: $backup_file"
    
    # Create exclusion file
    local exclusion_file
    exclusion_file=$(create_exclusion_file)
    
    # Create temporary directory for staging
    local temp_dir="$BACKUP_DIR/temp/staging_$$"
    mkdir -p "$temp_dir"
    
    # Backup each source directory
    local total_size=0
    local total_files=0
    local backup_sources=()
    
    for source_dir in "$UPLOAD_DIR" "$MINIO_DATA_DIR" "$DOCUMENTS_DIR" "$CONFIG_DIR"; do
        if [ -d "$source_dir" ]; then
            local source_name=$(basename "$source_dir")
            local stats
            stats=$(calculate_directory_stats "$source_dir")
            local size=$(echo "$stats" | awk '{print $1}')
            local files=$(echo "$stats" | awk '{print $2}')
            
            log "Backing up $source_dir ($files files, $(numfmt --to=iec $size))"
            
            # Copy to staging area
            rsync -av \
                --exclude-from="$exclusion_file" \
                "$source_dir/" "$temp_dir/$source_name/" \
                >> "$LOG_DIR/rsync.log" 2>&1
            
            backup_sources+=("$source_name:$size:$files")
            total_size=$((total_size + size))
            total_files=$((total_files + files))
        else
            warn "Source directory does not exist: $source_dir"
        fi
    done
    
    log "Creating archive for $total_files files ($(numfmt --to=iec $total_size))..."
    
    # Create compressed archive
    if tar -czf "$backup_file" \
        --directory="$temp_dir" \
        --exclude-from="$exclusion_file" \
        --verbose \
        . >> "$LOG_DIR/tar.log" 2>&1; then
        
        # Clean up staging area
        rm -rf "$temp_dir"
        rm -f "$exclusion_file"
        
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
        create_backup_metadata "$metadata_file" "full" "$backup_file" "$backup_bytes" "$checksum" "${backup_sources[@]}"
        
        success "Full file backup completed: $backup_file ($backup_size)"
        
        # Upload to S3 if configured
        if [ -n "$S3_BUCKET" ]; then
            upload_to_s3 "$backup_file" "files/full/"
            upload_to_s3 "${backup_file}.sha256" "files/full/"
            upload_to_s3 "$metadata_file" "files/metadata/"
        fi
        
        # Send notification
        send_notification "SUCCESS" "Full file backup completed" "$backup_file" "$backup_size" "$total_files"
        
        return 0
    else
        error "Full file backup failed"
        rm -rf "$temp_dir"
        rm -f "$exclusion_file"
        send_notification "ERROR" "Full file backup failed" "$backup_file" "N/A" "0"
        return 1
    fi
}

# Perform incremental backup
perform_incremental_backup() {
    local backup_date=$(date +'%Y%m%d_%H%M%S')
    local backup_file="$BACKUP_DIR/incremental/olgulve_files_incr_${backup_date}.tar.gz"
    local metadata_file="$BACKUP_DIR/metadata/olgulve_files_incr_${backup_date}.json"
    local snapshot_file="$BACKUP_DIR/metadata/last_incremental_snapshot"
    
    log "Starting incremental file backup to: $backup_file"
    
    # Find the last full or incremental backup
    local reference_time
    if [ -f "$snapshot_file" ]; then
        reference_time=$(cat "$snapshot_file")
        log "Using incremental reference time: $reference_time"
    else
        # Find last full backup
        local last_full
        last_full=$(find "$BACKUP_DIR/full" -name "*.tar.gz*" -type f -printf "%T@ %p\n" | sort -nr | head -1 | awk '{print $2}')
        
        if [ -n "$last_full" ]; then
            reference_time=$(stat -c %Y "$last_full")
            log "Using full backup reference time: $reference_time"
        else
            warn "No reference backup found, performing full backup instead"
            perform_full_backup
            return $?
        fi
    fi
    
    # Create exclusion file
    local exclusion_file
    exclusion_file=$(create_exclusion_file)
    
    # Find changed files since reference time
    local temp_dir="$BACKUP_DIR/temp/incr_staging_$$"
    local changed_files_list="/tmp/changed_files_$$"
    mkdir -p "$temp_dir"
    
    local total_files=0
    local total_size=0
    local backup_sources=()
    
    for source_dir in "$UPLOAD_DIR" "$MINIO_DATA_DIR" "$DOCUMENTS_DIR" "$CONFIG_DIR"; do
        if [ -d "$source_dir" ]; then
            local source_name=$(basename "$source_dir")
            local source_temp="$temp_dir/$source_name"
            mkdir -p "$source_temp"
            
            log "Finding changed files in $source_dir since $(date -d @$reference_time)"
            
            # Find files newer than reference time
            find "$source_dir" -type f -newer "@$reference_time" \
                ! -path "*/.*" \
                ! -name "*.tmp" \
                ! -name "*.log" \
                > "$changed_files_list"
            
            local changed_count
            changed_count=$(wc -l < "$changed_files_list")
            
            if [ "$changed_count" -gt 0 ]; then
                log "Found $changed_count changed files in $source_dir"
                
                # Copy changed files preserving directory structure
                local files_size=0
                while IFS= read -r file; do
                    if [ -f "$file" ]; then
                        local rel_path="${file#$source_dir/}"
                        local target_dir="$source_temp/$(dirname "$rel_path")"
                        mkdir -p "$target_dir"
                        cp "$file" "$target_dir/"
                        
                        local file_size
                        file_size=$(du -b "$file" | awk '{print $1}')
                        files_size=$((files_size + file_size))
                    fi
                done < "$changed_files_list"
                
                backup_sources+=("$source_name:$files_size:$changed_count")
                total_size=$((total_size + files_size))
                total_files=$((total_files + changed_count))
            else
                log "No changed files found in $source_dir"
            fi
        fi
    done
    
    rm -f "$changed_files_list"
    
    if [ "$total_files" -eq 0 ]; then
        log "No changes detected, skipping incremental backup"
        rm -rf "$temp_dir"
        rm -f "$exclusion_file"
        return 0
    fi
    
    log "Creating incremental archive for $total_files files ($(numfmt --to=iec $total_size))..."
    
    # Create compressed archive
    if tar -czf "$backup_file" \
        --directory="$temp_dir" \
        --verbose \
        . >> "$LOG_DIR/tar_incremental.log" 2>&1; then
        
        # Clean up staging area
        rm -rf "$temp_dir"
        rm -f "$exclusion_file"
        
        # Update snapshot time
        echo "$(date +%s)" > "$snapshot_file"
        
        # Encrypt if key is provided
        if [ -n "$ENCRYPTION_KEY" ]; then
            log "Encrypting incremental backup..."
            local encrypted_file="${backup_file}.enc"
            
            if openssl enc -aes-256-cbc -salt -in "$backup_file" -out "$encrypted_file" -pass pass:"$ENCRYPTION_KEY"; then
                rm "$backup_file"
                backup_file="$encrypted_file"
            else
                error "Failed to encrypt incremental backup"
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
        create_backup_metadata "$metadata_file" "incremental" "$backup_file" "$backup_bytes" "$checksum" "${backup_sources[@]}"
        
        success "Incremental file backup completed: $backup_file ($backup_size)"
        
        # Upload to S3 if configured
        if [ -n "$S3_BUCKET" ]; then
            upload_to_s3 "$backup_file" "files/incremental/"
            upload_to_s3 "${backup_file}.sha256" "files/incremental/"
            upload_to_s3 "$metadata_file" "files/metadata/"
        fi
        
        # Send notification
        send_notification "SUCCESS" "Incremental file backup completed" "$backup_file" "$backup_size" "$total_files"
        
        return 0
    else
        error "Incremental file backup failed"
        rm -rf "$temp_dir"
        rm -f "$exclusion_file"
        send_notification "ERROR" "Incremental file backup failed" "$backup_file" "N/A" "0"
        return 1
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
    local sources=("$@")
    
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
        "compression_level": $COMPRESSION_LEVEL
    },
    "sources": [
EOF
    
    local first=true
    for source in "${sources[@]}"; do
        local name=$(echo "$source" | cut -d: -f1)
        local size=$(echo "$source" | cut -d: -f2)
        local files=$(echo "$source" | cut -d: -f3)
        
        if [ "$first" = true ]; then
            first=false
        else
            echo "," >> "$metadata_file"
        fi
        
        cat >> "$metadata_file" << EOF
        {
            "name": "$name",
            "size_bytes": $size,
            "size_human": "$(numfmt --to=iec $size)",
            "file_count": $files
        }
EOF
    done
    
    cat >> "$metadata_file" << EOF
    ],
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

# Restore from backup
restore_from_backup() {
    local backup_file="$1"
    local restore_dir="${2:-/tmp/olgulve_restore_$(date +%s)}"
    
    log "Restoring files from: $backup_file to: $restore_dir"
    
    if [ ! -f "$backup_file" ]; then
        error "Backup file not found: $backup_file"
        return 1
    fi
    
    mkdir -p "$restore_dir"
    
    # Decrypt if needed
    local working_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        if [ -z "$ENCRYPTION_KEY" ]; then
            error "Encryption key required for encrypted backup"
            return 1
        fi
        
        local temp_file="/tmp/restore_files_$(date +%s).tar.gz"
        log "Decrypting backup..."
        
        if ! openssl enc -aes-256-cbc -d -in "$backup_file" -out "$temp_file" -pass pass:"$ENCRYPTION_KEY"; then
            error "Failed to decrypt backup"
            return 1
        fi
        
        working_file="$temp_file"
    fi
    
    # Extract archive
    log "Extracting archive to: $restore_dir"
    if tar -xzf "$working_file" -C "$restore_dir" --verbose > "$LOG_DIR/restore.log" 2>&1; then
        success "File restore completed to: $restore_dir"
        
        # Show restore contents
        log "Restored contents:"
        du -sh "$restore_dir"/*
        
        # Clean up temporary files
        [ -f "/tmp/restore_files_*.tar.gz" ] && rm -f /tmp/restore_files_*.tar.gz
        
        return 0
    else
        error "File restore failed"
        return 1
    fi
}

# Clean up old backups
cleanup_old_backups() {
    log "Cleaning up file backups older than $RETENTION_DAYS days..."
    
    # Clean up local backups
    find "$BACKUP_DIR/full" -name "*.tar.gz*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/incremental" -name "*.tar.gz*" -mtime "+$RETENTION_DAYS" -delete
    find "$BACKUP_DIR/metadata" -name "*.json" -mtime "+$RETENTION_DAYS" -delete
    
    # Clean up old temp files
    find "$BACKUP_DIR/temp" -type f -mtime +1 -delete
    
    success "File backup cleanup completed"
}

# Send notification
send_notification() {
    local status="$1"
    local message="$2"
    local backup_path="$3"
    local backup_size="$4"
    local file_count="$5"
    
    local color=""
    local emoji=""
    
    case "$status" in
        SUCCESS)
            color="good"
            emoji="📁"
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
            "title": "$emoji OLGulve File Backup",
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
                    "title": "Files",
                    "value": "$file_count",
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
    log "=== OLGulve File Backup Status ==="
    
    # Show recent backups
    echo ""
    log "Recent Full Backups:"
    find "$BACKUP_DIR/full" -name "*.tar.gz*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    echo ""
    log "Recent Incremental Backups:"
    find "$BACKUP_DIR/incremental" -name "*.tar.gz*" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    # Show disk usage
    echo ""
    log "Backup Directory Usage:"
    du -sh "$BACKUP_DIR"/* 2>/dev/null || true
    
    # Show source directory stats
    echo ""
    log "Source Directory Statistics:"
    for source_dir in "$UPLOAD_DIR" "$MINIO_DATA_DIR" "$DOCUMENTS_DIR" "$CONFIG_DIR"; do
        if [ -d "$source_dir" ]; then
            local stats
            stats=$(calculate_directory_stats "$source_dir")
            local size=$(echo "$stats" | awk '{print $1}')
            local files=$(echo "$stats" | awk '{print $2}')
            local dirs=$(echo "$stats" | awk '{print $3}')
            
            log "$source_dir: $files files, $dirs directories, $(numfmt --to=iec $size)"
        else
            warn "$source_dir: Directory not found"
        fi
    done
    
    # Show S3 status if configured
    if [ -n "$S3_BUCKET" ]; then
        echo ""
        log "S3 File Backup Status:"
        aws s3 ls "s3://$S3_BUCKET/files/" --recursive --human-readable | tail -10 || warn "Failed to list S3 objects"
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  full-backup         Perform full file backup"
    echo "  incremental-backup  Perform incremental file backup"
    echo "  restore             Restore from backup file"
    echo "  cleanup             Clean up old backups"
    echo "  status              Show backup status"
    echo ""
    echo "Options:"
    echo "  --backup-file FILE      Backup file for restore command"
    echo "  --restore-dir DIR       Target directory for restore"
    echo "  --retention-days DAYS   Backup retention period (default: 90)"
    echo "  --encryption-key KEY    Encryption key for backups"
    echo ""
    echo "Environment Variables:"
    echo "  UPLOAD_DIR              Upload directory to backup"
    echo "  MINIO_DATA_DIR          MinIO data directory"
    echo "  DOCUMENTS_DIR           Documents directory"
    echo "  CONFIG_DIR              Configuration directory"
    echo "  BACKUP_DIR              Backup destination directory"
    echo "  S3_BUCKET               S3 bucket for remote backups"
    echo "  SLACK_WEBHOOK           Slack webhook for notifications"
    echo "  EXCLUDE_PATTERNS        Comma-separated exclusion patterns"
}

# Parse command line arguments
COMMAND=""
BACKUP_FILE=""
RESTORE_DIR=""

while [[ $# -gt 0 ]]; do
    case $1 in
        full-backup|incremental-backup|restore|cleanup|status)
            COMMAND="$1"
            shift
            ;;
        --backup-file)
            BACKUP_FILE="$2"
            shift 2
            ;;
        --restore-dir)
            RESTORE_DIR="$2"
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
        incremental-backup)
            perform_incremental_backup
            cleanup_old_backups
            ;;
        restore)
            if [ -z "$BACKUP_FILE" ]; then
                error "Backup file required for restore command"
                usage
                exit 1
            fi
            restore_from_backup "$BACKUP_FILE" "$RESTORE_DIR"
            ;;
        cleanup)
            cleanup_old_backups
            ;;
        status)
            show_status
            ;;
        "")
            log "No command specified, performing incremental backup..."
            perform_incremental_backup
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