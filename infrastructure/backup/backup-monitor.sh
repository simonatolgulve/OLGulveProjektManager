#!/bin/bash
set -euo pipefail

# Enterprise Backup Monitoring and Alerting System for OLGulve
# Monitors all backup systems and sends alerts on failures or issues

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="${LOG_DIR:-/var/log/olgulve/backups}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/olgulve}"

# Monitoring configuration
CHECK_INTERVAL="${CHECK_INTERVAL:-300}"  # 5 minutes
ALERT_THRESHOLD_HOURS="${ALERT_THRESHOLD_HOURS:-25}"  # Alert if backup older than 25 hours
CRITICAL_THRESHOLD_HOURS="${CRITICAL_THRESHOLD_HOURS:-49}"  # Critical if older than 49 hours
MAX_DISK_USAGE="${MAX_DISK_USAGE:-85}"  # Alert if disk usage > 85%
CRITICAL_DISK_USAGE="${CRITICAL_DISK_USAGE:-95}"  # Critical if disk usage > 95%

# Notification settings
SLACK_WEBHOOK="${SLACK_WEBHOOK:-}"
WEBHOOK_URL="${WEBHOOK_URL:-}"
EMAIL_RECIPIENTS="${EMAIL_RECIPIENTS:-admin@olgulve.no}"
PAGERDUTY_KEY="${PAGERDUTY_KEY:-}"

# Health check endpoints
HEALTH_CHECK_URL="${HEALTH_CHECK_URL:-}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${BLUE}[$timestamp]${NC} $1"
    echo "[$timestamp] $1" >> "$LOG_DIR/monitor.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_DIR/monitor.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_DIR/monitor.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_DIR/monitor.log"
}

# Initialize monitoring environment
initialize_monitor() {
    log "Initializing backup monitoring system..."
    
    # Create directories
    mkdir -p "$LOG_DIR"
    mkdir -p /var/lib/olgulve/backup-monitor
    
    # Check required tools
    local missing_tools=()
    for tool in jq curl df; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        exit 1
    fi
    
    success "Backup monitoring system initialized"
}

# Check PostgreSQL backup status
check_postgresql_backups() {
    local status="healthy"
    local issues=()
    local last_backup=""
    local backup_age=0
    
    log "Checking PostgreSQL backup status..."
    
    # Find latest full backup
    local latest_backup
    latest_backup=$(find "$BACKUP_DIR/postgres/full" -name "*.sql.gz*" -type f -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | awk '{print $2}' || echo "")
    
    if [ -n "$latest_backup" ]; then
        last_backup=$(basename "$latest_backup")
        local backup_timestamp
        backup_timestamp=$(stat -c %Y "$latest_backup")
        local current_timestamp
        current_timestamp=$(date +%s)
        backup_age=$(( (current_timestamp - backup_timestamp) / 3600 ))
        
        if [ "$backup_age" -gt "$CRITICAL_THRESHOLD_HOURS" ]; then
            status="critical"
            issues+=("PostgreSQL backup is $backup_age hours old (critical threshold: $CRITICAL_THRESHOLD_HOURS hours)")
        elif [ "$backup_age" -gt "$ALERT_THRESHOLD_HOURS" ]; then
            status="warning"
            issues+=("PostgreSQL backup is $backup_age hours old (warning threshold: $ALERT_THRESHOLD_HOURS hours)")
        fi
        
        # Check backup file integrity
        if [[ "$latest_backup" == *.sha256 ]]; then
            local checksum_file="$latest_backup"
            local backup_file="${latest_backup%.sha256}"
            
            if [ -f "$backup_file" ]; then
                local calculated_checksum
                calculated_checksum=$(sha256sum "$backup_file" | awk '{print $1}')
                local stored_checksum
                stored_checksum=$(cat "$checksum_file" | awk '{print $1}')
                
                if [ "$calculated_checksum" != "$stored_checksum" ]; then
                    status="critical"
                    issues+=("PostgreSQL backup checksum mismatch")
                fi
            fi
        fi
        
        success "PostgreSQL backup check: $last_backup ($backup_age hours old)"
    else
        status="critical"
        issues+=("No PostgreSQL backups found")
        error "No PostgreSQL backups found"
    fi
    
    # Check WAL archiving status
    local wal_pid_file="/tmp/pg_receivewal.pid"
    if [ -f "$wal_pid_file" ]; then
        local wal_pid
        wal_pid=$(cat "$wal_pid_file")
        if ! kill -0 "$wal_pid" 2>/dev/null; then
            status="warning"
            issues+=("PostgreSQL WAL archiving process not running")
            warn "PostgreSQL WAL archiving process not running"
        fi
    else
        status="warning"
        issues+=("PostgreSQL WAL archiving not configured")
        warn "PostgreSQL WAL archiving not configured"
    fi
    
    echo "$status|PostgreSQL|$last_backup|${backup_age}h|${issues[*]:-OK}"
}

# Check MinIO backup status
check_minio_backups() {
    local status="healthy"
    local issues=()
    local last_backup=""
    local backup_age=0
    
    log "Checking MinIO backup status..."
    
    # Find latest MinIO backup
    local latest_backup
    latest_backup=$(find "$BACKUP_DIR/minio/full" -name "*.tar.gz*" -type f -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | awk '{print $2}' || echo "")
    
    if [ -n "$latest_backup" ]; then
        last_backup=$(basename "$latest_backup")
        local backup_timestamp
        backup_timestamp=$(stat -c %Y "$latest_backup")
        local current_timestamp
        current_timestamp=$(date +%s)
        backup_age=$(( (current_timestamp - backup_timestamp) / 3600 ))
        
        if [ "$backup_age" -gt "$CRITICAL_THRESHOLD_HOURS" ]; then
            status="critical"
            issues+=("MinIO backup is $backup_age hours old")
        elif [ "$backup_age" -gt "$ALERT_THRESHOLD_HOURS" ]; then
            status="warning"
            issues+=("MinIO backup is $backup_age hours old")
        fi
        
        success "MinIO backup check: $last_backup ($backup_age hours old)"
    else
        status="warning"
        issues+=("No MinIO backups found")
        warn "No MinIO backups found"
    fi
    
    # Check MinIO replication if configured
    if command -v mc &> /dev/null; then
        log "Checking MinIO replication status..."
        # This would require MinIO client configuration
        # For now, we'll just check if mc is available
    fi
    
    echo "$status|MinIO|$last_backup|${backup_age}h|${issues[*]:-OK}"
}

# Check Redis backup status
check_redis_backups() {
    local status="healthy"
    local issues=()
    local last_backup=""
    local backup_age=0
    
    log "Checking Redis backup status..."
    
    # Find latest Redis RDB backup
    local latest_backup
    latest_backup=$(find "$BACKUP_DIR/redis/rdb" -name "*.rdb*" -type f -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | awk '{print $2}' || echo "")
    
    if [ -n "$latest_backup" ]; then
        last_backup=$(basename "$latest_backup")
        local backup_timestamp
        backup_timestamp=$(stat -c %Y "$latest_backup")
        local current_timestamp
        current_timestamp=$(date +%s)
        backup_age=$(( (current_timestamp - backup_timestamp) / 3600 ))
        
        # Redis backups should be more frequent
        local redis_alert_threshold=$((ALERT_THRESHOLD_HOURS / 2))
        local redis_critical_threshold=$ALERT_THRESHOLD_HOURS
        
        if [ "$backup_age" -gt "$redis_critical_threshold" ]; then
            status="critical"
            issues+=("Redis backup is $backup_age hours old")
        elif [ "$backup_age" -gt "$redis_alert_threshold" ]; then
            status="warning"
            issues+=("Redis backup is $backup_age hours old")
        fi
        
        success "Redis backup check: $last_backup ($backup_age hours old)"
    else
        status="warning"
        issues+=("No Redis backups found")
        warn "No Redis backups found"
    fi
    
    echo "$status|Redis|$last_backup|${backup_age}h|${issues[*]:-OK}"
}

# Check file backup status
check_file_backups() {
    local status="healthy"
    local issues=()
    local last_backup=""
    local backup_age=0
    
    log "Checking file backup status..."
    
    # Find latest file backup
    local latest_backup
    latest_backup=$(find "$BACKUP_DIR/files/full" -name "*.tar.gz*" -type f -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | awk '{print $2}' || echo "")
    
    if [ -n "$latest_backup" ]; then
        last_backup=$(basename "$latest_backup")
        local backup_timestamp
        backup_timestamp=$(stat -c %Y "$latest_backup")
        local current_timestamp
        current_timestamp=$(date +%s)
        backup_age=$(( (current_timestamp - backup_timestamp) / 3600 ))
        
        if [ "$backup_age" -gt "$CRITICAL_THRESHOLD_HOURS" ]; then
            status="critical"
            issues+=("File backup is $backup_age hours old")
        elif [ "$backup_age" -gt "$ALERT_THRESHOLD_HOURS" ]; then
            status="warning"
            issues+=("File backup is $backup_age hours old")
        fi
        
        success "File backup check: $last_backup ($backup_age hours old)"
    else
        status="warning"
        issues+=("No file backups found")
        warn "No file backups found"
    fi
    
    echo "$status|Files|$last_backup|${backup_age}h|${issues[*]:-OK}"
}

# Check backup disk space
check_disk_space() {
    local status="healthy"
    local issues=()
    
    log "Checking backup disk space..."
    
    # Check backup directory disk usage
    local backup_disk_usage
    backup_disk_usage=$(df "$BACKUP_DIR" | tail -1 | awk '{print $5}' | sed 's/%//')
    
    if [ "$backup_disk_usage" -gt "$CRITICAL_DISK_USAGE" ]; then
        status="critical"
        issues+=("Backup disk usage is ${backup_disk_usage}% (critical: ${CRITICAL_DISK_USAGE}%)")
    elif [ "$backup_disk_usage" -gt "$MAX_DISK_USAGE" ]; then
        status="warning"
        issues+=("Backup disk usage is ${backup_disk_usage}% (warning: ${MAX_DISK_USAGE}%)")
    fi
    
    # Check individual backup type usage
    for backup_type in postgres minio redis files; do
        if [ -d "$BACKUP_DIR/$backup_type" ]; then
            local type_size
            type_size=$(du -sh "$BACKUP_DIR/$backup_type" | awk '{print $1}')
            log "$backup_type backups: $type_size"
        fi
    done
    
    log "Backup disk usage: ${backup_disk_usage}%"
    
    echo "$status|Disk|${backup_disk_usage}%|N/A|${issues[*]:-OK}"
}

# Check backup job history
check_recent_jobs() {
    local status="healthy"
    local issues=()
    local failed_jobs=0
    
    log "Checking recent backup job history..."
    
    local job_dir="/var/lib/olgulve/backup-scheduler"
    if [ -d "$job_dir" ]; then
        # Check jobs from last 24 hours
        local recent_jobs
        recent_jobs=$(find "$job_dir" -name "*.job" -newermt "24 hours ago" -type f || true)
        
        local total_jobs=0
        for job_file in $recent_jobs; do
            if [ -f "$job_file" ]; then
                total_jobs=$((total_jobs + 1))
                local job_status
                job_status=$(jq -r '.status' "$job_file" 2>/dev/null || echo "unknown")
                
                if [ "$job_status" = "failed" ]; then
                    failed_jobs=$((failed_jobs + 1))
                    local job_name
                    job_name=$(jq -r '.job_name' "$job_file" 2>/dev/null || echo "unknown")
                    issues+=("Failed job: $job_name")
                fi
            fi
        done
        
        if [ "$failed_jobs" -gt 0 ]; then
            if [ "$failed_jobs" -gt 2 ]; then
                status="critical"
            else
                status="warning"
            fi
            warn "$failed_jobs of $total_jobs recent backup jobs failed"
        else
            log "All $total_jobs recent backup jobs completed successfully"
        fi
    else
        warn "Backup job directory not found: $job_dir"
    fi
    
    echo "$status|Jobs|${failed_jobs}/${total_jobs:-0}|N/A|${issues[*]:-OK}"
}

# Perform comprehensive backup health check
perform_health_check() {
    log "=== OLGulve Backup System Health Check ==="
    
    local overall_status="healthy"
    local all_issues=()
    local check_results=()
    
    # Run all checks
    local postgres_result
    postgres_result=$(check_postgresql_backups)
    check_results+=("$postgres_result")
    
    local minio_result
    minio_result=$(check_minio_backups)
    check_results+=("$minio_result")
    
    local redis_result
    redis_result=$(check_redis_backups)
    check_results+=("$redis_result")
    
    local files_result
    files_result=$(check_file_backups)
    check_results+=("$files_result")
    
    local disk_result
    disk_result=$(check_disk_space)
    check_results+=("$disk_result")
    
    local jobs_result
    jobs_result=$(check_recent_jobs)
    check_results+=("$jobs_result")
    
    # Analyze results
    local critical_count=0
    local warning_count=0
    
    for result in "${check_results[@]}"; do
        local status
        status=$(echo "$result" | cut -d'|' -f1)
        local component
        component=$(echo "$result" | cut -d'|' -f2)
        local issues
        issues=$(echo "$result" | cut -d'|' -f5)
        
        case "$status" in
            critical)
                overall_status="critical"
                critical_count=$((critical_count + 1))
                if [ "$issues" != "OK" ]; then
                    all_issues+=("CRITICAL [$component]: $issues")
                fi
                ;;
            warning)
                if [ "$overall_status" != "critical" ]; then
                    overall_status="warning"
                fi
                warning_count=$((warning_count + 1))
                if [ "$issues" != "OK" ]; then
                    all_issues+=("WARNING [$component]: $issues")
                fi
                ;;
            healthy)
                log "✓ $component: Healthy"
                ;;
        esac
    done
    
    # Generate health check report
    local report_file="/var/lib/olgulve/backup-monitor/health_check_$(date +%Y%m%d_%H%M%S).json"
    cat > "$report_file" << EOF
{
    "timestamp": "$(date -Iseconds)",
    "overall_status": "$overall_status",
    "summary": {
        "critical_issues": $critical_count,
        "warnings": $warning_count,
        "total_checks": ${#check_results[@]}
    },
    "checks": [
EOF
    
    local first=true
    for result in "${check_results[@]}"; do
        local status component backup_file age issues
        IFS='|' read -r status component backup_file age issues <<< "$result"
        
        if [ "$first" = true ]; then
            first=false
        else
            echo "," >> "$report_file"
        fi
        
        cat >> "$report_file" << EOF
        {
            "component": "$component",
            "status": "$status",
            "last_backup": "$backup_file",
            "age": "$age",
            "issues": "$issues"
        }
EOF
    done
    
    cat >> "$report_file" << EOF
    ],
    "issues": [
EOF
    
    first=true
    for issue in "${all_issues[@]}"; do
        if [ "$first" = true ]; then
            first=false
        else
            echo "," >> "$report_file"
        fi
        echo "        \"$issue\"" >> "$report_file"
    done
    
    cat >> "$report_file" << EOF
    ]
}
EOF
    
    # Display summary
    case "$overall_status" in
        healthy)
            success "Backup system health: ALL SYSTEMS OPERATIONAL"
            ;;
        warning)
            warn "Backup system health: $warning_count WARNING(S) DETECTED"
            for issue in "${all_issues[@]}"; do
                warn "$issue"
            done
            ;;
        critical)
            error "Backup system health: $critical_count CRITICAL ISSUE(S) DETECTED"
            for issue in "${all_issues[@]}"; do
                error "$issue"
            done
            ;;
    esac
    
    # Send notifications if needed
    if [ "$overall_status" != "healthy" ]; then
        send_health_alert "$overall_status" "$critical_count" "$warning_count" "${all_issues[@]}"
    fi
    
    # Send health check ping if configured
    if [ -n "$HEALTH_CHECK_URL" ]; then
        if [ "$overall_status" = "healthy" ]; then
            curl -fsS --retry 3 "$HEALTH_CHECK_URL" &> /dev/null || true
        fi
    fi
    
    log "Health check completed. Report saved to: $report_file"
    
    return $([ "$overall_status" = "healthy" ] && echo 0 || echo 1)
}

# Send health alert notification
send_health_alert() {
    local status="$1"
    local critical_count="$2"
    local warning_count="$3"
    shift 3
    local issues=("$@")
    
    local color="warning"
    local emoji="⚠️"
    local urgency="high"
    
    if [ "$status" = "critical" ]; then
        color="danger"
        emoji="🚨"
        urgency="high"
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
            "title": "$emoji OLGulve Backup System Alert",
            "fields": [
                {
                    "title": "Overall Status",
                    "value": "$status",
                    "short": true
                },
                {
                    "title": "Critical Issues",
                    "value": "$critical_count",
                    "short": true
                },
                {
                    "title": "Warnings",
                    "value": "$warning_count",
                    "short": true
                },
                {
                    "title": "Timestamp",
                    "value": "$(date)",
                    "short": true
                },
                {
                    "title": "Issues Detected",
                    "value": "$issue_list",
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
    
    # PagerDuty alert for critical issues
    if [ -n "$PAGERDUTY_KEY" ] && [ "$status" = "critical" ]; then
        local pd_payload=$(cat << EOF
{
    "routing_key": "$PAGERDUTY_KEY",
    "event_action": "trigger",
    "payload": {
        "summary": "OLGulve Backup System Critical Alert",
        "severity": "critical",
        "source": "backup-monitor",
        "custom_details": {
            "critical_count": $critical_count,
            "warning_count": $warning_count,
            "issues": "$issue_list"
        }
    }
}
EOF
        )
        
        curl -X POST \
            -H 'Content-Type: application/json' \
            -d "$pd_payload" \
            'https://events.pagerduty.com/v2/enqueue' &> /dev/null || true
    fi
    
    # Email notification for critical issues
    if [ "$status" = "critical" ] && command -v mail &> /dev/null; then
        {
            echo "Subject: OLGulve Backup System Critical Alert"
            echo ""
            echo "CRITICAL BACKUP SYSTEM ALERT"
            echo "============================="
            echo ""
            echo "Timestamp: $(date)"
            echo "Overall Status: $status"
            echo "Critical Issues: $critical_count"
            echo "Warnings: $warning_count"
            echo ""
            echo "Issues Detected:"
            for issue in "${issues[@]}"; do
                echo "• $issue"
            done
            echo ""
            echo "Please investigate immediately."
            echo ""
            echo "OLGulve Backup Monitor"
        } | mail -s "OLGulve Backup System Critical Alert" "$EMAIL_RECIPIENTS" || true
    fi
}

# Start monitoring daemon
start_daemon() {
    local pid_file="/var/run/olgulve-backup-monitor.pid"
    
    # Check if already running
    if [ -f "$pid_file" ]; then
        local existing_pid
        existing_pid=$(cat "$pid_file")
        if kill -0 "$existing_pid" 2>/dev/null; then
            warn "Backup monitor daemon is already running (PID: $existing_pid)"
            return 1
        else
            rm -f "$pid_file"
        fi
    fi
    
    log "Starting backup monitoring daemon..."
    
    # Start daemon
    (
        echo $$ > "$pid_file"
        
        while true; do
            perform_health_check
            log "Next health check in $CHECK_INTERVAL seconds..."
            sleep "$CHECK_INTERVAL"
        done
    ) &
    
    local daemon_pid=$!
    echo "$daemon_pid" > "$pid_file"
    
    success "Backup monitoring daemon started (PID: $daemon_pid)"
}

# Stop monitoring daemon
stop_daemon() {
    local pid_file="/var/run/olgulve-backup-monitor.pid"
    
    if [ -f "$pid_file" ]; then
        local daemon_pid
        daemon_pid=$(cat "$pid_file")
        
        if kill -0 "$daemon_pid" 2>/dev/null; then
            log "Stopping backup monitoring daemon (PID: $daemon_pid)..."
            kill -TERM "$daemon_pid"
            
            # Wait for graceful shutdown
            local count=0
            while kill -0 "$daemon_pid" 2>/dev/null && [ $count -lt 10 ]; do
                sleep 1
                ((count++))
            done
            
            if kill -0 "$daemon_pid" 2>/dev/null; then
                warn "Force killing daemon"
                kill -KILL "$daemon_pid"
            fi
            
            rm -f "$pid_file"
            success "Backup monitoring daemon stopped"
        else
            warn "Daemon process not running"
            rm -f "$pid_file"
        fi
    else
        warn "Daemon PID file not found"
    fi
}

# Show daemon status
show_daemon_status() {
    local pid_file="/var/run/olgulve-backup-monitor.pid"
    
    if [ -f "$pid_file" ]; then
        local daemon_pid
        daemon_pid=$(cat "$pid_file")
        
        if kill -0 "$daemon_pid" 2>/dev/null; then
            success "Backup monitoring daemon is running (PID: $daemon_pid)"
            
            # Show recent health checks
            log "Recent health check reports:"
            find /var/lib/olgulve/backup-monitor -name "health_check_*.json" -type f | sort | tail -3
        else
            warn "Daemon PID file exists but process is not running"
        fi
    else
        warn "Backup monitoring daemon is not running"
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  health-check        Perform one-time health check"
    echo "  start-daemon        Start monitoring daemon"
    echo "  stop-daemon         Stop monitoring daemon"
    echo "  daemon-status       Show daemon status"
    echo ""
    echo "Options:"
    echo "  --check-interval SEC    Check interval in seconds (default: 300)"
    echo "  --alert-threshold HRS   Alert threshold in hours (default: 25)"
    echo "  --critical-threshold HRS Critical threshold in hours (default: 49)"
    echo "  --max-disk-usage PCT    Max disk usage percentage (default: 85)"
    echo ""
    echo "Environment Variables:"
    echo "  SLACK_WEBHOOK           Slack webhook for alerts"
    echo "  PAGERDUTY_KEY          PagerDuty integration key"
    echo "  EMAIL_RECIPIENTS       Email recipients for critical alerts"
    echo "  HEALTH_CHECK_URL       Health check ping URL"
}

# Parse command line arguments
COMMAND=""

while [[ $# -gt 0 ]]; do
    case $1 in
        health-check|start-daemon|stop-daemon|daemon-status)
            COMMAND="$1"
            shift
            ;;
        --check-interval)
            CHECK_INTERVAL="$2"
            shift 2
            ;;
        --alert-threshold)
            ALERT_THRESHOLD_HOURS="$2"
            shift 2
            ;;
        --critical-threshold)
            CRITICAL_THRESHOLD_HOURS="$2"
            shift 2
            ;;
        --max-disk-usage)
            MAX_DISK_USAGE="$2"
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
    initialize_monitor
    
    case "$COMMAND" in
        health-check)
            perform_health_check
            ;;
        start-daemon)
            start_daemon
            ;;
        stop-daemon)
            stop_daemon
            ;;
        daemon-status)
            show_daemon_status
            ;;
        "")
            log "No command specified, performing health check..."
            perform_health_check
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