#!/bin/bash
# Encrypted Database Backup Script
# OLGulve Project Manager - Database Security Implementation
# Generated: 2025-08-26

set -euo pipefail

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_DB="${POSTGRES_DB:-olgulve_db}"
POSTGRES_USER="${POSTGRES_USER:-backup_user}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
ENCRYPTION_KEY_FILE="${ENCRYPTION_KEY_FILE:-/etc/ssl/postgresql/backup.key}"
COMPRESSION_LEVEL="${COMPRESSION_LEVEL:-9}"
PARALLEL_JOBS="${PARALLEL_JOBS:-4}"

# Timestamp for backup files
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DATE=$(date +"%Y-%m-%d")

# Backup file names
BACKUP_FILENAME="olgulve_db_${TIMESTAMP}"
SCHEMA_BACKUP_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}_schema.sql"
DATA_BACKUP_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}_data.backup"
FULL_BACKUP_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}_full.sql"
ENCRYPTED_BACKUP_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}_encrypted.tar.gz.enc"
MANIFEST_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}_manifest.json"

# Logging
LOG_FILE="${BACKUP_DIR}/backup.log"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1" | tee -a "$LOG_FILE"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1" | tee -a "$LOG_FILE"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1" | tee -a "$LOG_FILE"
}

print_header() {
    echo -e "${BLUE}[BACKUP]${NC} $1" | tee -a "$LOG_FILE"
}

# Function to check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."
    
    # Check if required tools are installed
    local required_tools=("pg_dump" "pg_dumpall" "gpg" "tar" "gzip")
    for tool in "${required_tools[@]}"; do
        if ! command -v "$tool" &> /dev/null; then
            print_error "$tool is not installed"
            exit 1
        fi
    done
    
    # Check backup directory
    if [ ! -d "$BACKUP_DIR" ]; then
        print_status "Creating backup directory: $BACKUP_DIR"
        mkdir -p "$BACKUP_DIR"
    fi
    
    # Check write permissions
    if [ ! -w "$BACKUP_DIR" ]; then
        print_error "No write permission for backup directory: $BACKUP_DIR"
        exit 1
    fi
    
    # Check encryption key
    if [ ! -f "$ENCRYPTION_KEY_FILE" ]; then
        print_warning "Encryption key not found, generating new one..."
        generate_encryption_key
    fi
    
    print_status "Prerequisites check completed"
}

# Generate encryption key if it doesn't exist
generate_encryption_key() {
    print_status "Generating encryption key..."
    
    # Generate 256-bit encryption key
    openssl rand -base64 32 > "$ENCRYPTION_KEY_FILE"
    chmod 600 "$ENCRYPTION_KEY_FILE"
    chown postgres:postgres "$ENCRYPTION_KEY_FILE"
    
    print_status "Encryption key generated: $ENCRYPTION_KEY_FILE"
}

# Function to test database connection
test_connection() {
    print_status "Testing database connection..."
    
    if ! PGPASSWORD="$PGPASSWORD" psql -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1;" > /dev/null 2>&1; then
        print_error "Failed to connect to database"
        exit 1
    fi
    
    print_status "Database connection successful"
}

# Function to create schema-only backup
backup_schema() {
    print_status "Creating schema backup..."
    
    PGPASSWORD="$PGPASSWORD" pg_dump \
        -h "$POSTGRES_HOST" \
        -p "$POSTGRES_PORT" \
        -U "$POSTGRES_USER" \
        -d "$POSTGRES_DB" \
        --schema-only \
        --no-owner \
        --no-privileges \
        --verbose \
        --file="$SCHEMA_BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        print_status "Schema backup completed: $SCHEMA_BACKUP_FILE"
    else
        print_error "Schema backup failed"
        exit 1
    fi
}

# Function to create data-only backup
backup_data() {
    print_status "Creating data backup with compression..."
    
    PGPASSWORD="$PGPASSWORD" pg_dump \
        -h "$POSTGRES_HOST" \
        -p "$POSTGRES_PORT" \
        -U "$POSTGRES_USER" \
        -d "$POSTGRES_DB" \
        --data-only \
        --no-owner \
        --no-privileges \
        --format=custom \
        --compress="$COMPRESSION_LEVEL" \
        --jobs="$PARALLEL_JOBS" \
        --verbose \
        --file="$DATA_BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        print_status "Data backup completed: $DATA_BACKUP_FILE"
    else
        print_error "Data backup failed"
        exit 1
    fi
}

# Function to create full backup
backup_full() {
    print_status "Creating full database backup..."
    
    PGPASSWORD="$PGPASSWORD" pg_dump \
        -h "$POSTGRES_HOST" \
        -p "$POSTGRES_PORT" \
        -U "$POSTGRES_USER" \
        -d "$POSTGRES_DB" \
        --no-owner \
        --no-privileges \
        --verbose \
        --file="$FULL_BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        print_status "Full backup completed: $FULL_BACKUP_FILE"
    else
        print_error "Full backup failed"
        exit 1
    fi
}

# Function to backup global objects (roles, tablespaces, etc.)
backup_globals() {
    local globals_file="${BACKUP_DIR}/${BACKUP_FILENAME}_globals.sql"
    
    print_status "Creating global objects backup..."
    
    PGPASSWORD="$PGPASSWORD" pg_dumpall \
        -h "$POSTGRES_HOST" \
        -p "$POSTGRES_PORT" \
        -U "$POSTGRES_USER" \
        --globals-only \
        --no-role-passwords \
        --verbose \
        --file="$globals_file"
    
    if [ $? -eq 0 ]; then
        print_status "Global objects backup completed: $globals_file"
    else
        print_error "Global objects backup failed"
        exit 1
    fi
}

# Function to create backup manifest with metadata
create_manifest() {
    print_status "Creating backup manifest..."
    
    local db_version
    local db_size
    local backup_size
    local checksum_schema
    local checksum_data
    local checksum_full
    
    # Get database version
    db_version=$(PGPASSWORD="$PGPASSWORD" psql -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -c "SELECT version();" | xargs)
    
    # Get database size
    db_size=$(PGPASSWORD="$PGPASSWORD" psql -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -c "SELECT pg_size_pretty(pg_database_size('$POSTGRES_DB'));" | xargs)
    
    # Calculate checksums
    checksum_schema=$(sha256sum "$SCHEMA_BACKUP_FILE" | awk '{print $1}')
    checksum_data=$(sha256sum "$DATA_BACKUP_FILE" | awk '{print $1}')
    checksum_full=$(sha256sum "$FULL_BACKUP_FILE" | awk '{print $1}')
    
    # Get backup file sizes
    backup_size=$(du -sh "$BACKUP_DIR"/${BACKUP_FILENAME}* | awk '{sum+=$1} END {print sum"K"}')
    
    # Create manifest JSON
    cat > "$MANIFEST_FILE" << EOF
{
  "backup_info": {
    "timestamp": "$TIMESTAMP",
    "date": "$BACKUP_DATE",
    "database": "$POSTGRES_DB",
    "host": "$POSTGRES_HOST",
    "port": $POSTGRES_PORT,
    "user": "$POSTGRES_USER",
    "version": "$db_version",
    "database_size": "$db_size",
    "backup_size": "$backup_size"
  },
  "files": {
    "schema": {
      "filename": "$(basename "$SCHEMA_BACKUP_FILE")",
      "checksum": "$checksum_schema",
      "size": "$(du -sh "$SCHEMA_BACKUP_FILE" | awk '{print $1}')"
    },
    "data": {
      "filename": "$(basename "$DATA_BACKUP_FILE")",
      "checksum": "$checksum_data",
      "size": "$(du -sh "$DATA_BACKUP_FILE" | awk '{print $1}')"
    },
    "full": {
      "filename": "$(basename "$FULL_BACKUP_FILE")",
      "checksum": "$checksum_full",
      "size": "$(du -sh "$FULL_BACKUP_FILE" | awk '{print $1}')"
    }
  },
  "settings": {
    "compression_level": $COMPRESSION_LEVEL,
    "parallel_jobs": $PARALLEL_JOBS,
    "retention_days": $RETENTION_DAYS,
    "encrypted": true
  },
  "environment": {
    "hostname": "$(hostname)",
    "user": "$(whoami)",
    "script_version": "1.0.0"
  }
}
EOF
    
    print_status "Backup manifest created: $MANIFEST_FILE"
}

# Function to encrypt and archive backup files
encrypt_backups() {
    print_status "Encrypting and archiving backup files..."
    
    # Create tar archive with all backup files
    local temp_archive="${BACKUP_DIR}/${BACKUP_FILENAME}_temp.tar.gz"
    
    tar -czf "$temp_archive" \
        -C "$BACKUP_DIR" \
        "$(basename "$SCHEMA_BACKUP_FILE")" \
        "$(basename "$DATA_BACKUP_FILE")" \
        "$(basename "$FULL_BACKUP_FILE")" \
        "${BACKUP_FILENAME}_globals.sql" \
        "$(basename "$MANIFEST_FILE")"
    
    # Encrypt the archive using GPG with symmetric encryption
    local encryption_key
    encryption_key=$(cat "$ENCRYPTION_KEY_FILE")
    
    gpg --cipher-algo AES256 \
        --compress-algo 2 \
        --s2k-mode 3 \
        --s2k-digest-algo SHA512 \
        --s2k-count 65011712 \
        --symmetric \
        --passphrase "$encryption_key" \
        --batch \
        --yes \
        --output "$ENCRYPTED_BACKUP_FILE" \
        "$temp_archive"
    
    if [ $? -eq 0 ]; then
        print_status "Backup encrypted successfully: $ENCRYPTED_BACKUP_FILE"
        
        # Remove temporary archive
        rm -f "$temp_archive"
        
        # Optionally remove unencrypted files
        if [ "${KEEP_UNENCRYPTED:-false}" != "true" ]; then
            print_status "Removing unencrypted backup files..."
            rm -f "$SCHEMA_BACKUP_FILE" "$DATA_BACKUP_FILE" "$FULL_BACKUP_FILE" \
                  "${BACKUP_DIR}/${BACKUP_FILENAME}_globals.sql"
        fi
    else
        print_error "Backup encryption failed"
        rm -f "$temp_archive"
        exit 1
    fi
}

# Function to verify encrypted backup
verify_backup() {
    print_status "Verifying encrypted backup..."
    
    local encryption_key
    encryption_key=$(cat "$ENCRYPTION_KEY_FILE")
    
    # Test decryption without extracting
    if gpg --decrypt \
           --passphrase "$encryption_key" \
           --batch \
           --quiet \
           "$ENCRYPTED_BACKUP_FILE" | tar -tzf - > /dev/null 2>&1; then
        print_status "Backup verification successful"
    else
        print_error "Backup verification failed"
        exit 1
    fi
}

# Function to clean up old backups
cleanup_old_backups() {
    print_status "Cleaning up backups older than $RETENTION_DAYS days..."
    
    local deleted_count=0
    
    # Find and delete old backup files
    find "$BACKUP_DIR" -name "olgulve_db_*" -type f -mtime +$RETENTION_DAYS -print0 | while IFS= read -r -d '' file; do
        print_status "Deleting old backup: $(basename "$file")"
        rm -f "$file"
        ((deleted_count++))
    done
    
    if [ $deleted_count -gt 0 ]; then
        print_status "Deleted $deleted_count old backup files"
    else
        print_status "No old backup files to delete"
    fi
}

# Function to send backup notification
send_notification() {
    local status="$1"
    local message="$2"
    
    # Log the notification
    echo "$(date): NOTIFICATION - $status: $message" >> "$LOG_FILE"
    
    # Here you can implement your notification method
    # Examples:
    # - Send email
    # - Post to Slack
    # - Send to monitoring system
    # - Write to system log
    
    logger -t "postgres-backup" "$status: $message"
}

# Function to calculate backup metrics
calculate_metrics() {
    local start_time="$1"
    local end_time="$2"
    local backup_size
    local duration
    local throughput
    
    backup_size=$(du -b "$ENCRYPTED_BACKUP_FILE" | awk '{print $1}')
    duration=$((end_time - start_time))
    throughput=$((backup_size / duration))
    
    print_status "Backup metrics:"
    print_status "  Duration: ${duration}s"
    print_status "  Backup size: $(numfmt --to=iec "$backup_size")"
    print_status "  Throughput: $(numfmt --to=iec "$throughput")/s"
    
    # Update manifest with metrics
    local temp_manifest=$(mktemp)
    jq ".metrics = {\"duration_seconds\": $duration, \"backup_size_bytes\": $backup_size, \"throughput_bytes_per_second\": $throughput}" "$MANIFEST_FILE" > "$temp_manifest"
    mv "$temp_manifest" "$MANIFEST_FILE"
}

# Main backup function
main() {
    local start_time
    local end_time
    
    start_time=$(date +%s)
    
    print_header "Starting encrypted database backup for $POSTGRES_DB"
    print_status "Backup timestamp: $TIMESTAMP"
    
    # Initialize log
    echo "$(date): Starting backup process" >> "$LOG_FILE"
    
    # Check prerequisites
    check_prerequisites
    
    # Test database connection
    test_connection
    
    # Perform backups
    backup_schema
    backup_data
    backup_full
    backup_globals
    
    # Create manifest
    create_manifest
    
    # Encrypt backups
    encrypt_backups
    
    # Verify backup
    verify_backup
    
    # Calculate metrics
    end_time=$(date +%s)
    calculate_metrics "$start_time" "$end_time"
    
    # Cleanup old backups
    cleanup_old_backups
    
    # Send success notification
    send_notification "SUCCESS" "Database backup completed successfully: $ENCRYPTED_BACKUP_FILE"
    
    print_header "Backup completed successfully!"
    print_status "Encrypted backup file: $ENCRYPTED_BACKUP_FILE"
    print_status "Manifest file: $MANIFEST_FILE"
}

# Error handling
handle_error() {
    local line_number="$1"
    print_error "Backup failed on line $line_number"
    send_notification "ERROR" "Database backup failed on line $line_number"
    exit 1
}

# Trap errors
trap 'handle_error $LINENO' ERR

# Usage information
usage() {
    echo "Usage: $0 [OPTIONS]"
    echo "Options:"
    echo "  -h, --help          Show this help message"
    echo "  -d, --database      Database name (default: $POSTGRES_DB)"
    echo "  -u, --user          Database user (default: $POSTGRES_USER)"
    echo "  -H, --host          Database host (default: $POSTGRES_HOST)"
    echo "  -p, --port          Database port (default: $POSTGRES_PORT)"
    echo "  -o, --output        Backup directory (default: $BACKUP_DIR)"
    echo "  -r, --retention     Retention days (default: $RETENTION_DAYS)"
    echo "  -k, --key-file      Encryption key file (default: $ENCRYPTION_KEY_FILE)"
    echo ""
    echo "Environment variables:"
    echo "  PGPASSWORD          Database password (required)"
    echo ""
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -h|--help)
            usage
            exit 0
            ;;
        -d|--database)
            POSTGRES_DB="$2"
            shift 2
            ;;
        -u|--user)
            POSTGRES_USER="$2"
            shift 2
            ;;
        -H|--host)
            POSTGRES_HOST="$2"
            shift 2
            ;;
        -p|--port)
            POSTGRES_PORT="$2"
            shift 2
            ;;
        -o|--output)
            BACKUP_DIR="$2"
            shift 2
            ;;
        -r|--retention)
            RETENTION_DAYS="$2"
            shift 2
            ;;
        -k|--key-file)
            ENCRYPTION_KEY_FILE="$2"
            shift 2
            ;;
        *)
            print_error "Unknown option: $1"
            usage
            exit 1
            ;;
    esac
done

# Check if PGPASSWORD is set
if [ -z "${PGPASSWORD:-}" ]; then
    print_error "PGPASSWORD environment variable must be set"
    exit 1
fi

# Run main function
main "$@"