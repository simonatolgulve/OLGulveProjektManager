#!/bin/bash
# PostgreSQL Backup Script for OLGulve Project
# Task 040 - Backup System Implementation

set -e

# Configuration
BACKUP_DIR="${BACKUP_DIR:-/home/olgulve/backups}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5433}"
DB_NAME="${DB_NAME:-olgulve_db}"
DB_USER="${DB_USER:-olgulve}"
DB_PASSWORD="${DB_PASSWORD:-MGJD1l97jPhN}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Export password for pg_dump
export PGPASSWORD="$DB_PASSWORD"

echo "Starting backup of database: $DB_NAME"

# Perform backup using Docker PostgreSQL container
docker exec olgulve-postgres pg_dump \
    -U "$DB_USER" \
    -d "$DB_NAME" \
    --no-password \
    --format=custom \
    --verbose \
    --file="/tmp/backup_${TIMESTAMP}.dump"

# Copy backup from container to host
docker cp "olgulve-postgres:/tmp/backup_${TIMESTAMP}.dump" "$BACKUP_DIR/backup_${TIMESTAMP}.dump"

# Clean up container temp file
docker exec olgulve-postgres rm "/tmp/backup_${TIMESTAMP}.dump"

# Compress backup
gzip "$BACKUP_DIR/backup_${TIMESTAMP}.dump"

echo "Backup completed: $BACKUP_DIR/backup_${TIMESTAMP}.dump.gz"

# Remove old backups
echo "Removing backups older than $RETENTION_DAYS days"
find "$BACKUP_DIR" -name "backup_*.dump.gz" -mtime +$RETENTION_DAYS -delete

# Upload to S3/MinIO if configured
if [ -n "$MINIO_ENDPOINT" ]; then
    echo "Uploading backup to MinIO..."
    docker run --rm \
        -v "$BACKUP_DIR:/backup" \
        --network olgulve-network \
        minio/mc sh -c "
            mc alias set backup http://$MINIO_ENDPOINT $MINIO_ACCESS_KEY $MINIO_SECRET_KEY &&
            mc cp /backup/backup_${TIMESTAMP}.dump.gz backup/backups/postgresql/
        "
    echo "Backup uploaded to MinIO"
fi

echo "Backup process completed successfully"