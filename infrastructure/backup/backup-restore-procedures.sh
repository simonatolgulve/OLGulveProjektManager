#!/bin/bash

# OLGulve Backup and Disaster Recovery Procedures
# Purpose: Automated backup and restore operations for production environment

set -euo pipefail

# ============================================================================
# CONFIGURATION
# ============================================================================

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Environment variables
ENVIRONMENT="${ENVIRONMENT:-production}"
BACKUP_DIR="${BACKUP_DIR:-/backup/olgulve}"
S3_BUCKET="${S3_BUCKET:-olgulve-backups-prod}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:-}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
RETENTION_WEEKS="${RETENTION_WEEKS:-12}"
RETENTION_MONTHS="${RETENTION_MONTHS:-12}"

# Database configuration
DB_HOST="${DB_HOST:-postgres.olgulve.internal}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-olgulve_production}"
DB_USER="${DB_USER:-olgulve_prod}"
DB_PASSWORD="${DB_PASSWORD:-}"

# Redis configuration
REDIS_HOST="${REDIS_HOST:-redis.olgulve.internal}"
REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_PASSWORD="${REDIS_PASSWORD:-}"

# MinIO configuration
MINIO_HOST="${MINIO_HOST:-minio.olgulve.internal}"
MINIO_PORT="${MINIO_PORT:-9000}"
MINIO_ACCESS_KEY="${MINIO_ACCESS_KEY:-}"
MINIO_SECRET_KEY="${MINIO_SECRET_KEY:-}"

# Kubernetes configuration
K8S_NAMESPACE="${K8S_NAMESPACE:-olgulve-production}"
K8S_CLUSTER="${K8S_CLUSTER:-olgulve-production-cluster}"

# ============================================================================
# FUNCTIONS
# ============================================================================

# Logging function
log() {
    local level=$1
    shift
    local message="$*"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    
    case $level in
        INFO)
            echo -e "${BLUE}[INFO]${NC} ${timestamp} - ${message}"
            ;;
        SUCCESS)
            echo -e "${GREEN}[SUCCESS]${NC} ${timestamp} - ${message}"
            ;;
        WARNING)
            echo -e "${YELLOW}[WARNING]${NC} ${timestamp} - ${message}"
            ;;
        ERROR)
            echo -e "${RED}[ERROR]${NC} ${timestamp} - ${message}"
            ;;
    esac
    
    # Also log to file
    echo "[${level}] ${timestamp} - ${message}" >> "${BACKUP_DIR}/backup.log"
}

# Create backup directory structure
create_backup_dirs() {
    log INFO "Creating backup directory structure..."
    
    mkdir -p "${BACKUP_DIR}"/{database,redis,minio,configs,logs,temp}
    chmod 700 "${BACKUP_DIR}"
    
    log SUCCESS "Backup directories created"
}

# ============================================================================
# DATABASE BACKUP FUNCTIONS
# ============================================================================

# Backup PostgreSQL database
backup_postgres() {
    log INFO "Starting PostgreSQL backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="${BACKUP_DIR}/database/postgres_${ENVIRONMENT}_${timestamp}.sql"
    local compressed_file="${backup_file}.gz"
    local encrypted_file="${compressed_file}.enc"
    
    # Set PGPASSWORD for authentication
    export PGPASSWORD="${DB_PASSWORD}"
    
    # Create backup with custom format for faster restore
    log INFO "Dumping database ${DB_NAME}..."
    pg_dump \
        -h "${DB_HOST}" \
        -p "${DB_PORT}" \
        -U "${DB_USER}" \
        -d "${DB_NAME}" \
        --format=custom \
        --verbose \
        --no-owner \
        --no-acl \
        --clean \
        --if-exists \
        --compress=9 \
        --file="${backup_file}"
    
    if [ $? -eq 0 ]; then
        log SUCCESS "Database backup created: ${backup_file}"
        
        # Encrypt backup if encryption key is provided
        if [ -n "${ENCRYPTION_KEY}" ]; then
            log INFO "Encrypting backup..."
            openssl enc -aes-256-cbc -salt \
                -in "${backup_file}" \
                -out "${encrypted_file}" \
                -pass pass:"${ENCRYPTION_KEY}"
            
            rm "${backup_file}"
            backup_file="${encrypted_file}"
            log SUCCESS "Backup encrypted"
        fi
        
        # Upload to S3
        log INFO "Uploading backup to S3..."
        aws s3 cp "${backup_file}" \
            "s3://${S3_BUCKET}/database/$(basename ${backup_file})" \
            --storage-class STANDARD_IA \
            --server-side-encryption AES256 \
            --metadata "timestamp=${timestamp},environment=${ENVIRONMENT}"
        
        if [ $? -eq 0 ]; then
            log SUCCESS "Backup uploaded to S3"
        else
            log ERROR "Failed to upload backup to S3"
            return 1
        fi
        
        # Create backup metadata
        cat > "${BACKUP_DIR}/database/metadata_${timestamp}.json" <<EOF
{
    "timestamp": "${timestamp}",
    "environment": "${ENVIRONMENT}",
    "database": "${DB_NAME}",
    "size": $(stat -c%s "${backup_file}"),
    "checksum": "$(sha256sum ${backup_file} | cut -d' ' -f1)",
    "encrypted": $([ -n "${ENCRYPTION_KEY}" ] && echo "true" || echo "false"),
    "s3_location": "s3://${S3_BUCKET}/database/$(basename ${backup_file})"
}
EOF
        
    else
        log ERROR "Database backup failed"
        return 1
    fi
    
    unset PGPASSWORD
}

# Backup with WAL archiving for PITR
backup_postgres_wal() {
    log INFO "Setting up WAL archiving for PITR..."
    
    # Configure WAL archiving
    psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" <<EOF
ALTER SYSTEM SET archive_mode = on;
ALTER SYSTEM SET archive_command = 'aws s3 cp %p s3://${S3_BUCKET}/wal/%f';
ALTER SYSTEM SET archive_timeout = 300;
SELECT pg_reload_conf();
EOF
    
    # Create base backup for PITR
    pg_basebackup \
        -h "${DB_HOST}" \
        -p "${DB_PORT}" \
        -U "${DB_USER}" \
        -D "${BACKUP_DIR}/database/basebackup_$(date +%Y%m%d)" \
        --format=tar \
        --gzip \
        --checkpoint=fast \
        --progress \
        --verbose \
        --wal-method=stream
    
    log SUCCESS "WAL archiving configured for PITR"
}

# ============================================================================
# REDIS BACKUP FUNCTIONS
# ============================================================================

# Backup Redis data
backup_redis() {
    log INFO "Starting Redis backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="${BACKUP_DIR}/redis/redis_${ENVIRONMENT}_${timestamp}.rdb"
    
    # Trigger Redis backup
    log INFO "Creating Redis snapshot..."
    redis-cli -h "${REDIS_HOST}" -p "${REDIS_PORT}" -a "${REDIS_PASSWORD}" --no-auth-warning BGSAVE
    
    # Wait for backup to complete
    while [ $(redis-cli -h "${REDIS_HOST}" -p "${REDIS_PORT}" -a "${REDIS_PASSWORD}" --no-auth-warning LASTSAVE) -eq $(redis-cli -h "${REDIS_HOST}" -p "${REDIS_PORT}" -a "${REDIS_PASSWORD}" --no-auth-warning LASTSAVE) ]; do
        sleep 1
    done
    
    # Copy backup file
    log INFO "Retrieving Redis backup file..."
    kubectl cp "${K8S_NAMESPACE}/redis-0:/data/dump.rdb" "${backup_file}"
    
    if [ -f "${backup_file}" ]; then
        # Compress backup
        gzip "${backup_file}"
        backup_file="${backup_file}.gz"
        
        # Encrypt if needed
        if [ -n "${ENCRYPTION_KEY}" ]; then
            openssl enc -aes-256-cbc -salt \
                -in "${backup_file}" \
                -out "${backup_file}.enc" \
                -pass pass:"${ENCRYPTION_KEY}"
            rm "${backup_file}"
            backup_file="${backup_file}.enc"
        fi
        
        # Upload to S3
        aws s3 cp "${backup_file}" \
            "s3://${S3_BUCKET}/redis/$(basename ${backup_file})" \
            --storage-class STANDARD_IA \
            --server-side-encryption AES256
        
        log SUCCESS "Redis backup completed"
    else
        log ERROR "Redis backup failed"
        return 1
    fi
}

# ============================================================================
# MINIO/S3 BACKUP FUNCTIONS
# ============================================================================

# Backup MinIO buckets
backup_minio() {
    log INFO "Starting MinIO backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_dir="${BACKUP_DIR}/minio/backup_${timestamp}"
    
    mkdir -p "${backup_dir}"
    
    # Configure MinIO client
    mc alias set backup "http://${MINIO_HOST}:${MINIO_PORT}" \
        "${MINIO_ACCESS_KEY}" "${MINIO_SECRET_KEY}"
    
    # List and backup all buckets
    for bucket in $(mc ls backup | awk '{print $5}'); do
        log INFO "Backing up bucket: ${bucket}"
        
        # Mirror bucket to local directory
        mc mirror --preserve "backup/${bucket}" "${backup_dir}/${bucket}"
        
        # Create tar archive
        tar -czf "${backup_dir}/${bucket}.tar.gz" -C "${backup_dir}" "${bucket}"
        
        # Upload to S3
        aws s3 cp "${backup_dir}/${bucket}.tar.gz" \
            "s3://${S3_BUCKET}/minio/${timestamp}/${bucket}.tar.gz" \
            --storage-class GLACIER \
            --server-side-encryption AES256
    done
    
    log SUCCESS "MinIO backup completed"
}

# ============================================================================
# KUBERNETES RESOURCES BACKUP
# ============================================================================

# Backup Kubernetes resources
backup_kubernetes() {
    log INFO "Starting Kubernetes resources backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_dir="${BACKUP_DIR}/configs/k8s_${timestamp}"
    
    mkdir -p "${backup_dir}"
    
    # Backup namespace resources
    for resource in deployment statefulset service configmap secret ingress pvc; do
        log INFO "Backing up ${resource} resources..."
        kubectl get "${resource}" -n "${K8S_NAMESPACE}" -o yaml > "${backup_dir}/${resource}.yaml"
    done
    
    # Backup Helm releases
    log INFO "Backing up Helm releases..."
    helm list -n "${K8S_NAMESPACE}" -o json > "${backup_dir}/helm-releases.json"
    
    for release in $(helm list -n "${K8S_NAMESPACE}" -q); do
        helm get values "${release}" -n "${K8S_NAMESPACE}" > "${backup_dir}/helm-${release}-values.yaml"
    done
    
    # Create archive
    tar -czf "${backup_dir}.tar.gz" -C "$(dirname ${backup_dir})" "$(basename ${backup_dir})"
    
    # Upload to S3
    aws s3 cp "${backup_dir}.tar.gz" \
        "s3://${S3_BUCKET}/kubernetes/$(basename ${backup_dir}.tar.gz)" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256
    
    log SUCCESS "Kubernetes resources backup completed"
}

# ============================================================================
# VAULT SECRETS BACKUP
# ============================================================================

# Backup Vault secrets
backup_vault() {
    log INFO "Starting Vault backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="${BACKUP_DIR}/configs/vault_${timestamp}.snap"
    
    # Take Vault snapshot
    vault operator raft snapshot save "${backup_file}"
    
    # Encrypt snapshot
    if [ -n "${ENCRYPTION_KEY}" ]; then
        openssl enc -aes-256-cbc -salt \
            -in "${backup_file}" \
            -out "${backup_file}.enc" \
            -pass pass:"${ENCRYPTION_KEY}"
        rm "${backup_file}"
        backup_file="${backup_file}.enc"
    fi
    
    # Upload to S3
    aws s3 cp "${backup_file}" \
        "s3://${S3_BUCKET}/vault/$(basename ${backup_file})" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256
    
    log SUCCESS "Vault backup completed"
}

# ============================================================================
# RESTORE FUNCTIONS
# ============================================================================

# Restore PostgreSQL database
restore_postgres() {
    local backup_file=$1
    
    log INFO "Starting PostgreSQL restore from ${backup_file}..."
    
    # Download from S3 if needed
    if [[ ${backup_file} == s3://* ]]; then
        local local_file="${BACKUP_DIR}/temp/$(basename ${backup_file})"
        aws s3 cp "${backup_file}" "${local_file}"
        backup_file="${local_file}"
    fi
    
    # Decrypt if needed
    if [[ ${backup_file} == *.enc ]]; then
        log INFO "Decrypting backup..."
        openssl enc -aes-256-cbc -d \
            -in "${backup_file}" \
            -out "${backup_file%.enc}" \
            -pass pass:"${ENCRYPTION_KEY}"
        backup_file="${backup_file%.enc}"
    fi
    
    # Stop application pods to prevent connections
    log WARNING "Scaling down application pods..."
    kubectl scale deployment --all --replicas=0 -n "${K8S_NAMESPACE}"
    
    # Terminate existing connections
    export PGPASSWORD="${DB_PASSWORD}"
    psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d postgres <<EOF
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();
EOF
    
    # Restore database
    log INFO "Restoring database..."
    pg_restore \
        -h "${DB_HOST}" \
        -p "${DB_PORT}" \
        -U "${DB_USER}" \
        -d "${DB_NAME}" \
        --clean \
        --if-exists \
        --no-owner \
        --no-acl \
        --verbose \
        "${backup_file}"
    
    if [ $? -eq 0 ]; then
        log SUCCESS "Database restored successfully"
        
        # Scale up application pods
        log INFO "Scaling up application pods..."
        kubectl scale deployment olgulve-api --replicas=3 -n "${K8S_NAMESPACE}"
        kubectl scale deployment olgulve-web --replicas=3 -n "${K8S_NAMESPACE}"
        kubectl scale deployment olgulve-ai-service --replicas=2 -n "${K8S_NAMESPACE}"
    else
        log ERROR "Database restore failed"
        return 1
    fi
    
    unset PGPASSWORD
}

# Point-in-time recovery for PostgreSQL
restore_postgres_pitr() {
    local target_time=$1
    
    log INFO "Starting PostgreSQL PITR to ${target_time}..."
    
    # Find the appropriate base backup
    local base_backup=$(aws s3 ls "s3://${S3_BUCKET}/database/basebackup_" | \
        awk '{print $4}' | sort -r | head -1)
    
    # Download base backup
    aws s3 cp "s3://${S3_BUCKET}/database/${base_backup}" "${BACKUP_DIR}/temp/"
    
    # Extract base backup
    tar -xzf "${BACKUP_DIR}/temp/${base_backup}" -C "${BACKUP_DIR}/temp/restore"
    
    # Configure recovery
    cat > "${BACKUP_DIR}/temp/restore/recovery.conf" <<EOF
restore_command = 'aws s3 cp s3://${S3_BUCKET}/wal/%f %p'
recovery_target_time = '${target_time}'
recovery_target_action = 'promote'
EOF
    
    # Stop PostgreSQL
    systemctl stop postgresql
    
    # Replace data directory
    mv /var/lib/postgresql/data /var/lib/postgresql/data.old
    mv "${BACKUP_DIR}/temp/restore" /var/lib/postgresql/data
    chown -R postgres:postgres /var/lib/postgresql/data
    
    # Start PostgreSQL
    systemctl start postgresql
    
    log SUCCESS "PITR completed to ${target_time}"
}

# Restore Redis data
restore_redis() {
    local backup_file=$1
    
    log INFO "Starting Redis restore from ${backup_file}..."
    
    # Download from S3 if needed
    if [[ ${backup_file} == s3://* ]]; then
        local local_file="${BACKUP_DIR}/temp/$(basename ${backup_file})"
        aws s3 cp "${backup_file}" "${local_file}"
        backup_file="${local_file}"
    fi
    
    # Decrypt and decompress if needed
    if [[ ${backup_file} == *.enc ]]; then
        openssl enc -aes-256-cbc -d \
            -in "${backup_file}" \
            -out "${backup_file%.enc}" \
            -pass pass:"${ENCRYPTION_KEY}"
        backup_file="${backup_file%.enc}"
    fi
    
    if [[ ${backup_file} == *.gz ]]; then
        gunzip "${backup_file}"
        backup_file="${backup_file%.gz}"
    fi
    
    # Stop Redis
    log INFO "Stopping Redis..."
    kubectl scale statefulset redis --replicas=0 -n "${K8S_NAMESPACE}"
    
    # Copy backup file to Redis pod
    kubectl cp "${backup_file}" "${K8S_NAMESPACE}/redis-0:/data/dump.rdb"
    
    # Start Redis
    log INFO "Starting Redis..."
    kubectl scale statefulset redis --replicas=3 -n "${K8S_NAMESPACE}"
    
    log SUCCESS "Redis restored successfully"
}

# ============================================================================
# DISASTER RECOVERY PROCEDURES
# ============================================================================

# Complete disaster recovery
disaster_recovery() {
    log WARNING "Starting complete disaster recovery..."
    
    # Step 1: Restore infrastructure
    log INFO "Step 1: Restoring infrastructure with Terraform..."
    cd infrastructure/terraform
    terraform init
    terraform apply -auto-approve
    
    # Step 2: Configure Kubernetes cluster
    log INFO "Step 2: Configuring Kubernetes cluster..."
    aws eks update-kubeconfig --name "${K8S_CLUSTER}" --region eu-north-1
    
    # Step 3: Restore Kubernetes resources
    log INFO "Step 3: Restoring Kubernetes resources..."
    local k8s_backup=$(aws s3 ls "s3://${S3_BUCKET}/kubernetes/" | \
        awk '{print $4}' | sort -r | head -1)
    
    aws s3 cp "s3://${S3_BUCKET}/kubernetes/${k8s_backup}" "${BACKUP_DIR}/temp/"
    tar -xzf "${BACKUP_DIR}/temp/${k8s_backup}" -C "${BACKUP_DIR}/temp/"
    
    kubectl apply -f "${BACKUP_DIR}/temp/k8s_"*/
    
    # Step 4: Restore Vault
    log INFO "Step 4: Restoring Vault..."
    local vault_backup=$(aws s3 ls "s3://${S3_BUCKET}/vault/" | \
        awk '{print $4}' | sort -r | head -1)
    restore_vault "${vault_backup}"
    
    # Step 5: Restore database
    log INFO "Step 5: Restoring database..."
    local db_backup=$(aws s3 ls "s3://${S3_BUCKET}/database/" | \
        awk '{print $4}' | sort -r | head -1)
    restore_postgres "s3://${S3_BUCKET}/database/${db_backup}"
    
    # Step 6: Restore Redis
    log INFO "Step 6: Restoring Redis..."
    local redis_backup=$(aws s3 ls "s3://${S3_BUCKET}/redis/" | \
        awk '{print $4}' | sort -r | head -1)
    restore_redis "s3://${S3_BUCKET}/redis/${redis_backup}"
    
    # Step 7: Restore MinIO
    log INFO "Step 7: Restoring MinIO..."
    local minio_backup=$(aws s3 ls "s3://${S3_BUCKET}/minio/" | \
        awk '{print $4}' | sort -r | head -1)
    restore_minio "${minio_backup}"
    
    # Step 8: Deploy applications
    log INFO "Step 8: Deploying applications..."
    helm upgrade --install olgulve ./helm \
        --namespace "${K8S_NAMESPACE}" \
        --values helm/values/production.yaml \
        --wait
    
    # Step 9: Run validation tests
    log INFO "Step 9: Running validation tests..."
    npm run test:smoke -- --url https://app.olgulve.no
    
    log SUCCESS "Disaster recovery completed successfully"
}

# ============================================================================
# CLEANUP FUNCTIONS
# ============================================================================

# Clean old backups
cleanup_old_backups() {
    log INFO "Cleaning up old backups..."
    
    # Clean local backups
    find "${BACKUP_DIR}" -type f -mtime +${RETENTION_DAYS} -delete
    
    # Clean S3 backups (daily)
    aws s3api list-objects-v2 \
        --bucket "${S3_BUCKET}" \
        --query "Contents[?LastModified<='$(date -d "${RETENTION_DAYS} days ago" --iso-8601)'].Key" \
        --output text | \
    while read -r key; do
        if [[ ! ${key} =~ weekly|monthly ]]; then
            aws s3 rm "s3://${S3_BUCKET}/${key}"
        fi
    done
    
    # Clean weekly backups older than retention weeks
    aws s3api list-objects-v2 \
        --bucket "${S3_BUCKET}" \
        --prefix "weekly/" \
        --query "Contents[?LastModified<='$(date -d "${RETENTION_WEEKS} weeks ago" --iso-8601)'].Key" \
        --output text | \
    while read -r key; do
        aws s3 rm "s3://${S3_BUCKET}/${key}"
    done
    
    # Clean monthly backups older than retention months
    aws s3api list-objects-v2 \
        --bucket "${S3_BUCKET}" \
        --prefix "monthly/" \
        --query "Contents[?LastModified<='$(date -d "${RETENTION_MONTHS} months ago" --iso-8601)'].Key" \
        --output text | \
    while read -r key; do
        aws s3 rm "s3://${S3_BUCKET}/${key}"
    done
    
    log SUCCESS "Old backups cleaned up"
}

# ============================================================================
# VERIFICATION FUNCTIONS
# ============================================================================

# Verify backup integrity
verify_backup() {
    local backup_file=$1
    
    log INFO "Verifying backup integrity: ${backup_file}..."
    
    # Download if on S3
    if [[ ${backup_file} == s3://* ]]; then
        local local_file="${BACKUP_DIR}/temp/$(basename ${backup_file})"
        aws s3 cp "${backup_file}" "${local_file}"
        backup_file="${local_file}"
    fi
    
    # Check file exists
    if [ ! -f "${backup_file}" ]; then
        log ERROR "Backup file not found: ${backup_file}"
        return 1
    fi
    
    # Verify checksum
    local metadata_file="${backup_file%.sql.gz}.json"
    if [ -f "${metadata_file}" ]; then
        local expected_checksum=$(jq -r '.checksum' "${metadata_file}")
        local actual_checksum=$(sha256sum "${backup_file}" | cut -d' ' -f1)
        
        if [ "${expected_checksum}" = "${actual_checksum}" ]; then
            log SUCCESS "Backup integrity verified"
        else
            log ERROR "Backup checksum mismatch"
            return 1
        fi
    fi
    
    # Test restore to temporary database
    if [[ ${backup_file} == *postgres* ]]; then
        log INFO "Testing database restore..."
        createdb -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" test_restore
        
        if pg_restore -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" \
            -d test_restore "${backup_file}" 2>/dev/null; then
            log SUCCESS "Test restore successful"
            dropdb -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" test_restore
        else
            log ERROR "Test restore failed"
            dropdb -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" test_restore 2>/dev/null
            return 1
        fi
    fi
}

# ============================================================================
# MONITORING AND ALERTING
# ============================================================================

# Send alert notification
send_alert() {
    local level=$1
    local message=$2
    
    # Send to Slack
    if [ -n "${SLACK_WEBHOOK}" ]; then
        curl -X POST "${SLACK_WEBHOOK}" \
            -H 'Content-Type: application/json' \
            -d "{
                \"text\": \"Backup System Alert\",
                \"attachments\": [{
                    \"color\": \"$([ ${level} = 'ERROR' ] && echo 'danger' || echo 'good')\",
                    \"fields\": [{
                        \"title\": \"Environment\",
                        \"value\": \"${ENVIRONMENT}\",
                        \"short\": true
                    }, {
                        \"title\": \"Level\",
                        \"value\": \"${level}\",
                        \"short\": true
                    }, {
                        \"title\": \"Message\",
                        \"value\": \"${message}\",
                        \"short\": false
                    }]
                }]
            }"
    fi
    
    # Send to PagerDuty for critical alerts
    if [ "${level}" = "ERROR" ] && [ -n "${PAGERDUTY_KEY}" ]; then
        curl -X POST "https://events.pagerduty.com/v2/enqueue" \
            -H 'Content-Type: application/json' \
            -d "{
                \"routing_key\": \"${PAGERDUTY_KEY}\",
                \"event_action\": \"trigger\",
                \"payload\": {
                    \"summary\": \"Backup System Error: ${message}\",
                    \"severity\": \"error\",
                    \"source\": \"backup-system\",
                    \"custom_details\": {
                        \"environment\": \"${ENVIRONMENT}\"
                    }
                }
            }"
    fi
}

# ============================================================================
# MAIN EXECUTION
# ============================================================================

main() {
    local action=${1:-backup}
    
    case ${action} in
        backup)
            create_backup_dirs
            backup_postgres
            backup_postgres_wal
            backup_redis
            backup_minio
            backup_kubernetes
            backup_vault
            cleanup_old_backups
            send_alert "SUCCESS" "Backup completed successfully"
            ;;
        
        restore-db)
            restore_postgres "${2}"
            ;;
        
        restore-pitr)
            restore_postgres_pitr "${2}"
            ;;
        
        restore-redis)
            restore_redis "${2}"
            ;;
        
        disaster-recovery)
            disaster_recovery
            ;;
        
        verify)
            verify_backup "${2}"
            ;;
        
        cleanup)
            cleanup_old_backups
            ;;
        
        *)
            echo "Usage: $0 {backup|restore-db|restore-pitr|restore-redis|disaster-recovery|verify|cleanup} [backup_file|target_time]"
            exit 1
            ;;
    esac
}

# Trap errors
trap 'send_alert "ERROR" "Backup script failed at line $LINENO"' ERR

# Run main function
main "$@"