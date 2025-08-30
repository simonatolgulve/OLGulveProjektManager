#!/bin/bash
set -euo pipefail

# Backup Scheduler and Monitoring for OLGulve
# Orchestrates all backup operations and monitors their status

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"

# Configuration
FULL_DB_BACKUP_SCHEDULE="${FULL_DB_BACKUP_SCHEDULE:-0 2 * * 0}"      # Weekly at 2 AM Sunday
INCREMENTAL_DB_BACKUP_SCHEDULE="${INCREMENTAL_DB_BACKUP_SCHEDULE:-0 2 * * 1-6}"  # Daily at 2 AM Mon-Sat
FULL_FILE_BACKUP_SCHEDULE="${FULL_FILE_BACKUP_SCHEDULE:-0 3 * * 0}"   # Weekly at 3 AM Sunday
INCREMENTAL_FILE_BACKUP_SCHEDULE="${INCREMENTAL_FILE_BACKUP_SCHEDULE:-0 3 * * 1-6}"  # Daily at 3 AM Mon-Sat
BACKUP_VERIFICATION_SCHEDULE="${BACKUP_VERIFICATION_SCHEDULE:-0 4 * * 0}"  # Weekly at 4 AM Sunday

# Notification settings
WEBHOOK_URL="${WEBHOOK_URL:-}"
SLACK_WEBHOOK="${SLACK_WEBHOOK:-}"
EMAIL_RECIPIENTS="${EMAIL_RECIPIENTS:-admin@olgulve.no}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${BLUE}[$timestamp]${NC} $1"
    echo "[$timestamp] $1" >> "$LOG_DIR/scheduler.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/scheduler.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/scheduler.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/scheduler.log"
}

# Initialize scheduler environment
initialize_scheduler() {
    log "Initializing backup scheduler..."
    
    mkdir -p "$LOG_DIR"
    mkdir -p /var/lib/olgulve/backup-scheduler
    
    # Check if required scripts exist
    local required_scripts=(
        "$SCRIPT_DIR/postgresql-backup.sh"
        "$SCRIPT_DIR/file-backup.sh"
    )
    
    for script in "${required_scripts[@]}"; do
        if [ ! -f "$script" ]; then
            error "Required script not found: $script"
            exit 1
        fi
        
        if [ ! -x "$script" ]; then
            chmod +x "$script"
        fi
    done
    
    success "Backup scheduler initialized"
}

# Execute backup job with error handling and logging
execute_backup_job() {
    local job_type="$1"
    local job_name="$2"
    local command="$3"
    local job_id="backup_${job_type}_$(date +%s)"
    local job_log="$LOG_DIR/${job_name}_$(date +%Y%m%d_%H%M%S).log"
    
    log "Starting backup job: $job_name (ID: $job_id)"
    
    # Create job tracking file
    local job_file="/var/lib/olgulve/backup-scheduler/${job_id}.job"
    cat > "$job_file" << EOF
{
    "job_id": "$job_id",
    "job_name": "$job_name",
    "job_type": "$job_type",
    "command": "$command",
    "start_time": "$(date -Iseconds)",
    "status": "running",
    "log_file": "$job_log"
}
EOF
    
    # Execute the backup command
    local start_time=$(date +%s)
    local exit_code=0
    
    if eval "$command" > "$job_log" 2>&1; then
        local end_time=$(date +%s)
        local duration=$((end_time - start_time))
        
        success "Backup job completed: $job_name (Duration: ${duration}s)"
        
        # Update job status
        jq '. + {
            "status": "completed",
            "end_time": "'$(date -Iseconds)'",
            "duration_seconds": '${duration}',
            "exit_code": 0
        }' "$job_file" > "${job_file}.tmp" && mv "${job_file}.tmp" "$job_file"
        
        send_job_notification "SUCCESS" "$job_name" "$duration" "$job_log"
        
    else
        exit_code=$?
        local end_time=$(date +%s)
        local duration=$((end_time - start_time))
        
        error "Backup job failed: $job_name (Exit code: $exit_code, Duration: ${duration}s)"
        
        # Update job status
        jq '. + {
            "status": "failed",
            "end_time": "'$(date -Iseconds)'",
            "duration_seconds": '${duration}',
            "exit_code": '${exit_code}'
        }' "$job_file" > "${job_file}.tmp" && mv "${job_file}.tmp" "$job_file"
        
        send_job_notification "ERROR" "$job_name" "$duration" "$job_log"
    fi
    
    return $exit_code
}

# Send job completion notification
send_job_notification() {
    local status="$1"
    local job_name="$2"
    local duration="$3"
    local log_file="$4"
    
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
    esac
    
    # Get log summary
    local log_summary=""
    if [ -f "$log_file" ]; then
        log_summary=$(tail -10 "$log_file" | head -5)
    fi
    
    # Slack notification
    if [ -n "$SLACK_WEBHOOK" ]; then
        local payload=$(cat << EOF
{
    "attachments": [
        {
            "color": "$color",
            "title": "$emoji OLGulve Backup Scheduler",
            "fields": [
                {
                    "title": "Job",
                    "value": "$job_name",
                    "short": true
                },
                {
                    "title": "Status",
                    "value": "$status",
                    "short": true
                },
                {
                    "title": "Duration",
                    "value": "${duration}s",
                    "short": true
                },
                {
                    "title": "Time",
                    "value": "$(date)",
                    "short": true
                },
                {
                    "title": "Log Summary",
                    "value": "\`\`\`$log_summary\`\`\`",
                    "short": false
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
    
    # Email notification for failures
    if [ "$status" = "ERROR" ] && command -v mail &> /dev/null; then
        {
            echo "Subject: OLGulve Backup Failed: $job_name"
            echo ""
            echo "Backup job failed: $job_name"
            echo "Duration: ${duration}s"
            echo "Time: $(date)"
            echo ""
            echo "Log output:"
            echo "==========="
            tail -50 "$log_file" 2>/dev/null || echo "Log file not available"
        } | mail -s "OLGulve Backup Failed: $job_name" "$EMAIL_RECIPIENTS" || true
    fi
}

# Run database backup jobs
run_database_backups() {
    local backup_type="$1"  # full or incremental
    
    case "$backup_type" in
        full)
            execute_backup_job "database" "postgresql_full_backup" \
                "$SCRIPT_DIR/postgresql-backup.sh full-backup"
            ;;
        incremental)
            execute_backup_job "database" "postgresql_incremental_backup" \
                "$SCRIPT_DIR/postgresql-backup.sh base-backup"
            ;;
        *)
            error "Invalid database backup type: $backup_type"
            return 1
            ;;
    esac
}

# Run file backup jobs
run_file_backups() {
    local backup_type="$1"  # full or incremental
    
    case "$backup_type" in
        full)
            execute_backup_job "files" "file_full_backup" \
                "$SCRIPT_DIR/file-backup.sh full-backup"
            ;;
        incremental)
            execute_backup_job "files" "file_incremental_backup" \
                "$SCRIPT_DIR/file-backup.sh incremental-backup"
            ;;
        *)
            error "Invalid file backup type: $backup_type"
            return 1
            ;;
    esac
}

# Verify backup integrity
verify_backups() {
    log "Starting backup verification..."
    
    # Verify database backups
    execute_backup_job "verification" "database_backup_verification" \
        "$SCRIPT_DIR/postgresql-backup.sh status"
    
    # Verify file backups
    execute_backup_job "verification" "file_backup_verification" \
        "$SCRIPT_DIR/file-backup.sh status"
    
    # Test restore functionality (weekly)
    local day_of_week=$(date +%u)
    if [ "$day_of_week" = "7" ]; then  # Sunday
        log "Performing weekly restore test..."
        
        # Find latest database backup
        local latest_db_backup
        latest_db_backup=$(find /var/backups/olgulve/postgres/full -name "*.sql.gz*" -type f | sort | tail -1)
        
        if [ -n "$latest_db_backup" ]; then
            execute_backup_job "verification" "database_restore_test" \
                "$SCRIPT_DIR/postgresql-backup.sh restore --backup-file '$latest_db_backup' --restore-db 'olgulve_test_restore'"
        else
            warn "No database backup found for restore test"
        fi
        
        # Find latest file backup
        local latest_file_backup
        latest_file_backup=$(find /var/backups/olgulve/files/full -name "*.tar.gz*" -type f | sort | tail -1)
        
        if [ -n "$latest_file_backup" ]; then
            execute_backup_job "verification" "file_restore_test" \
                "$SCRIPT_DIR/file-backup.sh restore --backup-file '$latest_file_backup' --restore-dir '/tmp/olgulve_file_restore_test'"
        else
            warn "No file backup found for restore test"
        fi
    fi
    
    success "Backup verification completed"
}

# Clean up old job files
cleanup_job_files() {
    log "Cleaning up old job files..."
    
    # Remove job files older than 30 days
    find /var/lib/olgulve/backup-scheduler -name "*.job" -mtime +30 -delete
    
    # Remove log files older than 90 days
    find "$LOG_DIR" -name "*.log" -mtime +90 -delete
    
    success "Job file cleanup completed"
}

# Monitor backup health
monitor_backup_health() {
    log "Monitoring backup health..."
    
    local health_status="healthy"
    local issues=()
    
    # Check for recent successful backups
    local db_backup_age
    db_backup_age=$(find /var/backups/olgulve/postgres/full -name "*.sql.gz*" -type f -printf "%T@\n" | sort -n | tail -1)
    
    if [ -n "$db_backup_age" ]; then
        local current_time=$(date +%s)
        local age_days=$(( (current_time - ${db_backup_age%.*}) / 86400 ))
        
        if [ "$age_days" -gt 7 ]; then
            health_status="unhealthy"
            issues+=("Database backup is $age_days days old")
        fi
    else
        health_status="unhealthy"
        issues+=("No database backups found")
    fi
    
    # Check for recent file backups
    local file_backup_age
    file_backup_age=$(find /var/backups/olgulve/files -name "*.tar.gz*" -type f -printf "%T@\n" | sort -n | tail -1)
    
    if [ -n "$file_backup_age" ]; then
        local current_time=$(date +%s)
        local age_days=$(( (current_time - ${file_backup_age%.*}) / 86400 ))
        
        if [ "$age_days" -gt 7 ]; then
            health_status="unhealthy"
            issues+=("File backup is $age_days days old")
        fi
    else
        health_status="unhealthy"
        issues+=("No file backups found")
    fi
    
    # Check disk space
    local backup_disk_usage
    backup_disk_usage=$(df /var/backups/olgulve | tail -1 | awk '{print $5}' | sed 's/%//')
    
    if [ "$backup_disk_usage" -gt 80 ]; then
        health_status="warning"
        issues+=("Backup disk usage is ${backup_disk_usage}%")
    fi
    
    # Report health status
    if [ "$health_status" = "healthy" ]; then
        success "Backup system health: OK"
    else
        if [ "$health_status" = "warning" ]; then
            warn "Backup system health: WARNING"
        else
            error "Backup system health: CRITICAL"
        fi
        
        for issue in "${issues[@]}"; do
            error "Health issue: $issue"
        done
        
        # Send health alert
        send_health_alert "$health_status" "${issues[@]}"
    fi
}

# Send health alert
send_health_alert() {
    local status="$1"
    shift
    local issues=("$@")
    
    local color="warning"
    local emoji="⚠️"
    
    if [ "$status" = "unhealthy" ]; then
        color="danger"
        emoji="🚨"
    fi
    
    local issue_list=""
    for issue in "${issues[@]}"; do
        issue_list="${issue_list}\n• $issue"
    done
    
    # Slack notification
    if [ -n "$SLACK_WEBHOOK" ]; then
        local payload=$(cat << EOF
{
    "attachments": [
        {
            "color": "$color",
            "title": "$emoji OLGulve Backup Health Alert",
            "fields": [
                {
                    "title": "Status",
                    "value": "$status",
                    "short": true
                },
                {
                    "title": "Issues Detected",
                    "value": "$issue_list",
                    "short": false
                },
                {
                    "title": "Time",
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

# Install cron jobs
install_cron_jobs() {
    log "Installing backup cron jobs..."
    
    local crontab_content=$(cat << EOF
# OLGulve Backup Scheduler
# Database backups
$FULL_DB_BACKUP_SCHEDULE $SCRIPT_DIR/backup-scheduler.sh run-database-backup full >> $LOG_DIR/cron.log 2>&1
$INCREMENTAL_DB_BACKUP_SCHEDULE $SCRIPT_DIR/backup-scheduler.sh run-database-backup incremental >> $LOG_DIR/cron.log 2>&1

# File backups
$FULL_FILE_BACKUP_SCHEDULE $SCRIPT_DIR/backup-scheduler.sh run-file-backup full >> $LOG_DIR/cron.log 2>&1
$INCREMENTAL_FILE_BACKUP_SCHEDULE $SCRIPT_DIR/backup-scheduler.sh run-file-backup incremental >> $LOG_DIR/cron.log 2>&1

# Backup verification and health monitoring
$BACKUP_VERIFICATION_SCHEDULE $SCRIPT_DIR/backup-scheduler.sh verify-backups >> $LOG_DIR/cron.log 2>&1
0 12 * * * $SCRIPT_DIR/backup-scheduler.sh monitor-health >> $LOG_DIR/cron.log 2>&1

# Cleanup
0 5 * * 0 $SCRIPT_DIR/backup-scheduler.sh cleanup >> $LOG_DIR/cron.log 2>&1
EOF
    )
    
    # Install cron jobs
    (crontab -l 2>/dev/null | grep -v "OLGulve Backup Scheduler" | grep -v "$SCRIPT_DIR/backup-scheduler.sh"; echo "$crontab_content") | crontab -
    
    success "Cron jobs installed successfully"
}

# Remove cron jobs
remove_cron_jobs() {
    log "Removing backup cron jobs..."
    
    crontab -l 2>/dev/null | grep -v "$SCRIPT_DIR/backup-scheduler.sh" | crontab - || true
    
    success "Cron jobs removed"
}

# Show backup schedule status
show_schedule() {
    log "=== OLGulve Backup Schedule ==="
    
    echo ""
    log "Scheduled Jobs:"
    echo "Full Database Backup: $FULL_DB_BACKUP_SCHEDULE"
    echo "Incremental Database Backup: $INCREMENTAL_DB_BACKUP_SCHEDULE"
    echo "Full File Backup: $FULL_FILE_BACKUP_SCHEDULE"
    echo "Incremental File Backup: $INCREMENTAL_FILE_BACKUP_SCHEDULE"
    echo "Backup Verification: $BACKUP_VERIFICATION_SCHEDULE"
    
    echo ""
    log "Current Cron Jobs:"
    crontab -l 2>/dev/null | grep "$SCRIPT_DIR/backup-scheduler.sh" || echo "No cron jobs installed"
    
    echo ""
    log "Recent Job History:"
    if [ -d "/var/lib/olgulve/backup-scheduler" ]; then
        find /var/lib/olgulve/backup-scheduler -name "*.job" -type f | head -10 | while read -r job_file; do
            local job_name
            job_name=$(jq -r '.job_name' "$job_file" 2>/dev/null || echo "unknown")
            local status
            status=$(jq -r '.status' "$job_file" 2>/dev/null || echo "unknown")
            local start_time
            start_time=$(jq -r '.start_time' "$job_file" 2>/dev/null || echo "unknown")
            
            echo "  $job_name: $status at $start_time"
        done
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  run-database-backup TYPE    Run database backup (full|incremental)"
    echo "  run-file-backup TYPE        Run file backup (full|incremental)"
    echo "  verify-backups              Verify backup integrity"
    echo "  monitor-health              Monitor backup system health"
    echo "  cleanup                     Clean up old job files and logs"
    echo "  install-cron               Install backup cron jobs"
    echo "  remove-cron                Remove backup cron jobs"
    echo "  show-schedule              Show backup schedule status"
    echo ""
    echo "Environment Variables:"
    echo "  FULL_DB_BACKUP_SCHEDULE           Cron schedule for full database backups"
    echo "  INCREMENTAL_DB_BACKUP_SCHEDULE    Cron schedule for incremental database backups"
    echo "  FULL_FILE_BACKUP_SCHEDULE         Cron schedule for full file backups"
    echo "  INCREMENTAL_FILE_BACKUP_SCHEDULE  Cron schedule for incremental file backups"
    echo "  SLACK_WEBHOOK                     Slack webhook for notifications"
    echo "  EMAIL_RECIPIENTS                  Email recipients for alerts"
}

# Parse command line arguments
COMMAND=""
BACKUP_TYPE=""

while [[ $# -gt 0 ]]; do
    case $1 in
        run-database-backup)
            COMMAND="run-database-backup"
            BACKUP_TYPE="$2"
            shift 2
            ;;
        run-file-backup)
            COMMAND="run-file-backup"
            BACKUP_TYPE="$2"
            shift 2
            ;;
        verify-backups|monitor-health|cleanup|install-cron|remove-cron|show-schedule)
            COMMAND="$1"
            shift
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
    initialize_scheduler
    
    case "$COMMAND" in
        run-database-backup)
            if [ -z "$BACKUP_TYPE" ]; then
                error "Backup type required for database backup"
                usage
                exit 1
            fi
            run_database_backups "$BACKUP_TYPE"
            ;;
        run-file-backup)
            if [ -z "$BACKUP_TYPE" ]; then
                error "Backup type required for file backup"
                usage
                exit 1
            fi
            run_file_backups "$BACKUP_TYPE"
            ;;
        verify-backups)
            verify_backups
            ;;
        monitor-health)
            monitor_backup_health
            ;;
        cleanup)
            cleanup_job_files
            ;;
        install-cron)
            install_cron_jobs
            ;;
        remove-cron)
            remove_cron_jobs
            ;;
        show-schedule)
            show_schedule
            ;;
        "")
            log "No command specified. Use --help for usage information."
            show_schedule
            ;;
        *)
            error "Invalid command: $COMMAND"
            usage
            exit 1
            ;;
    esac
}

# Check if jq is available
if ! command -v jq &> /dev/null; then
    error "jq is required for JSON processing. Please install it."
    exit 1
fi

# Run main function
main "$@"