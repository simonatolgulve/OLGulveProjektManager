#!/bin/bash
set -euo pipefail

# Enterprise Log Aggregation and Analysis System for OLGulve
# Centralizes logs from all services and provides analysis capabilities

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_BASE_DIR="${LOG_BASE_DIR:-/var/log/olgulve}"
AGGREGATED_DIR="${AGGREGATED_DIR:-/var/log/olgulve/aggregated}"
ARCHIVE_DIR="${ARCHIVE_DIR:-/var/backups/olgulve/logs}"

# Configuration
RETENTION_DAYS="${RETENTION_DAYS:-90}"
COMPRESSION_LEVEL="${COMPRESSION_LEVEL:-6}"
ELASTICSEARCH_URL="${ELASTICSEARCH_URL:-http://elasticsearch:9200}"
KIBANA_URL="${KIBANA_URL:-http://kibana:5601}"
ALERT_WEBHOOK="${ALERT_WEBHOOK:-}"

# Log analysis patterns
SECURITY_PATTERNS=(
  "failed.*login"
  "unauthorized"
  "forbidden"
  "authentication.*fail"
  "brute.*force"
  "suspicious.*activity"
  "malicious.*request"
  "sql.*injection"
  "xss.*attack"
  "csrf.*token.*invalid"
)

ERROR_PATTERNS=(
  "ERROR"
  "FATAL"
  "Exception"
  "Stack trace"
  "Database.*error"
  "Connection.*failed"
  "Timeout"
  "Out of memory"
  "Disk.*full"
  "Service.*unavailable"
)

PERFORMANCE_PATTERNS=(
  "slow.*query"
  "response.*time.*[5-9][0-9][0-9][0-9]" # Response time > 5000ms
  "memory.*usage.*high"
  "cpu.*usage.*high"
  "disk.*usage.*high"
  "queue.*full"
  "rate.*limit.*exceeded"
)

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${BLUE}[$timestamp]${NC} $1"
    echo "[$timestamp] $1" >> "$LOG_BASE_DIR/aggregator.log"
}

warn() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${YELLOW}[WARN $timestamp]${NC} $1"
    echo "[WARN $timestamp] $1" >> "$LOG_BASE_DIR/aggregator.log"
}

error() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${RED}[ERROR $timestamp]${NC} $1"
    echo "[ERROR $timestamp] $1" >> "$LOG_BASE_DIR/aggregator.log"
}

success() {
    local timestamp=$(date +'%Y-%m-%d %H:%M:%S')
    echo -e "${GREEN}[SUCCESS $timestamp]${NC} $1"
    echo "[SUCCESS $timestamp] $1" >> "$LOG_BASE_DIR/aggregator.log"
}

# Initialize log aggregation environment
initialize_aggregator() {
    log "Initializing log aggregation environment..."
    
    # Create directories
    mkdir -p "$AGGREGATED_DIR"/{daily,hourly,alerts,reports}
    mkdir -p "$ARCHIVE_DIR"
    mkdir -p "$LOG_BASE_DIR"/{api,web,ai-services,nginx,postgres,redis,rabbitmq,audit,compliance}
    
    # Set permissions
    chmod 755 "$AGGREGATED_DIR"
    chmod 755 "$ARCHIVE_DIR"
    chmod 755 "$LOG_BASE_DIR"
    
    # Check required tools
    local missing_tools=()
    for tool in jq grep awk sed gzip find; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        exit 1
    fi
    
    success "Log aggregation environment initialized"
}

# Collect logs from all services
collect_logs() {
    local collection_date=$(date +'%Y-%m-%d')
    local collection_hour=$(date +'%H')
    local output_file="$AGGREGATED_DIR/daily/logs_${collection_date}.jsonl"
    local hourly_file="$AGGREGATED_DIR/hourly/logs_${collection_date}_${collection_hour}.jsonl"
    
    log "Starting log collection for $collection_date $collection_hour:00"
    
    # Create temporary file for processing
    local temp_file="/tmp/log_collection_$$"
    
    # Collect Docker container logs
    collect_docker_logs "$temp_file"
    
    # Collect system logs
    collect_system_logs "$temp_file"
    
    # Collect application-specific logs
    collect_application_logs "$temp_file"
    
    # Collect audit logs
    collect_audit_logs "$temp_file"
    
    # Process and normalize logs
    normalize_logs "$temp_file" "$output_file"
    
    # Create hourly aggregation
    create_hourly_aggregation "$temp_file" "$hourly_file"
    
    # Clean up
    rm -f "$temp_file"
    
    success "Log collection completed: $output_file"
}

# Collect Docker container logs
collect_docker_logs() {
    local output_file="$1"
    
    log "Collecting Docker container logs..."
    
    # Get list of running containers
    local containers
    containers=$(docker ps --format "{{.Names}}" | grep -E "^olgulve-")
    
    for container in $containers; do
        log "Collecting logs from container: $container"
        
        # Get logs from last hour
        docker logs --since="1h" --timestamps "$container" 2>/dev/null | while IFS= read -r line; do
            if [ -n "$line" ]; then
                # Parse Docker log format: timestamp log_message
                local timestamp=$(echo "$line" | awk '{print $1}')
                local message=$(echo "$line" | cut -d' ' -f2-)
                
                # Create structured log entry
                create_log_entry "$container" "docker" "$timestamp" "INFO" "$message" >> "$output_file"
            fi
        done
    done
}

# Collect system logs
collect_system_logs() {
    local output_file="$1"
    
    log "Collecting system logs..."
    
    # Collect from journalctl (last hour)
    journalctl --since="1 hour ago" --output=json 2>/dev/null | while IFS= read -r line; do
        if [ -n "$line" ]; then
            local timestamp=$(echo "$line" | jq -r '.__REALTIME_TIMESTAMP // now')
            local message=$(echo "$line" | jq -r '.MESSAGE // ""')
            local unit=$(echo "$line" | jq -r '._SYSTEMD_UNIT // "system"')
            local priority=$(echo "$line" | jq -r '.PRIORITY // "6"')
            
            # Convert priority to level
            local level="INFO"
            case "$priority" in
                0|1|2) level="ERROR" ;;
                3) level="WARN" ;;
                4) level="INFO" ;;
                *) level="DEBUG" ;;
            esac
            
            if [ -n "$message" ] && [ "$message" != "null" ]; then
                create_log_entry "$unit" "system" "$timestamp" "$level" "$message" >> "$output_file"
            fi
        fi
    done
}

# Collect application-specific logs
collect_application_logs() {
    local output_file="$1"
    
    log "Collecting application logs..."
    
    # API logs
    if [ -f "$LOG_BASE_DIR/api/api.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/api/api.log" "api" "$output_file"
    fi
    
    # Web application logs
    if [ -f "$LOG_BASE_DIR/web/web.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/web/web.log" "web" "$output_file"
    fi
    
    # AI Services logs
    if [ -f "$LOG_BASE_DIR/ai-services/ai-services.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/ai-services/ai-services.log" "ai-services" "$output_file"
    fi
    
    # NGINX logs
    if [ -f "/var/log/nginx/access.log" ]; then
        collect_nginx_logs "/var/log/nginx/access.log" "$output_file"
    fi
    
    if [ -f "/var/log/nginx/error.log" ]; then
        collect_file_logs "/var/log/nginx/error.log" "nginx-error" "$output_file"
    fi
}

# Collect audit logs
collect_audit_logs() {
    local output_file="$1"
    
    log "Collecting audit logs..."
    
    # Audit logs
    if [ -f "$LOG_BASE_DIR/audit/audit-current.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/audit/audit-current.log" "audit" "$output_file"
    fi
    
    # Compliance logs
    if [ -f "$LOG_BASE_DIR/compliance/gdpr.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/compliance/gdpr.log" "compliance" "$output_file"
    fi
    
    # Backup logs
    if [ -f "$LOG_BASE_DIR/backups/backup.log" ]; then
        collect_file_logs "$LOG_BASE_DIR/backups/backup.log" "backup" "$output_file"
    fi
}

# Collect logs from a specific file
collect_file_logs() {
    local log_file="$1"
    local service="$2"
    local output_file="$3"
    
    # Get logs from last hour
    local since_time=$(date -d '1 hour ago' +'%Y-%m-%d %H:%M:%S')
    
    # Read file and filter by time
    while IFS= read -r line; do
        if [ -n "$line" ]; then
            # Try to extract timestamp and message
            local timestamp=$(echo "$line" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}' | head -1)
            local level=$(echo "$line" | grep -oE 'ERROR|WARN|INFO|DEBUG' | head -1)
            local message="$line"
            
            if [ -z "$timestamp" ]; then
                timestamp=$(date -Iseconds)
            fi
            
            if [ -z "$level" ]; then
                level="INFO"
            fi
            
            create_log_entry "$service" "file" "$timestamp" "$level" "$message" >> "$output_file"
        fi
    done < <(tail -1000 "$log_file" 2>/dev/null)
}

# Collect NGINX access logs with parsing
collect_nginx_logs() {
    local log_file="$1"
    local output_file="$2"
    
    # Parse NGINX access log format
    tail -1000 "$log_file" 2>/dev/null | while IFS= read -r line; do
        if [ -n "$line" ]; then
            # Parse NGINX log format: IP - - [timestamp] "method path protocol" status size "referer" "user-agent"
            local ip=$(echo "$line" | awk '{print $1}')
            local timestamp=$(echo "$line" | grep -oE '\[[^]]+\]' | sed 's/\[//g; s/\]//g')
            local method=$(echo "$line" | awk -F'"' '{print $2}' | awk '{print $1}')
            local path=$(echo "$line" | awk -F'"' '{print $2}' | awk '{print $2}')
            local status=$(echo "$line" | awk '{print $9}')
            local size=$(echo "$line" | awk '{print $10}')
            local user_agent=$(echo "$line" | awk -F'"' '{print $6}')
            
            # Convert timestamp format
            local iso_timestamp
            iso_timestamp=$(date -d "$timestamp" -Iseconds 2>/dev/null || date -Iseconds)
            
            # Determine log level based on status code
            local level="INFO"
            if [[ "$status" =~ ^[45] ]]; then
                level="WARN"
            elif [[ "$status" =~ ^[23] ]]; then
                level="INFO"
            fi
            
            # Create structured message
            local message="$method $path - $status $size - $ip - $user_agent"
            
            create_log_entry "nginx" "access" "$iso_timestamp" "$level" "$message" >> "$output_file"
        fi
    done
}

# Create structured log entry
create_log_entry() {
    local service="$1"
    local source="$2"
    local timestamp="$3"
    local level="$4"
    local message="$5"
    
    # Create JSON log entry
    jq -n \
        --arg service "$service" \
        --arg source "$source" \
        --arg timestamp "$timestamp" \
        --arg level "$level" \
        --arg message "$message" \
        --arg hostname "$(hostname)" \
        '{
            "@timestamp": $timestamp,
            "service": $service,
            "source": $source,
            "level": $level,
            "message": $message,
            "hostname": $hostname,
            "collected_at": (now | strftime("%Y-%m-%dT%H:%M:%S%Z"))
        }'
}

# Normalize and enrich logs
normalize_logs() {
    local input_file="$1"
    local output_file="$2"
    
    log "Normalizing and enriching logs..."
    
    # Process each log entry
    while IFS= read -r line; do
        if [ -n "$line" ]; then
            # Add enrichment data
            local enriched
            enriched=$(echo "$line" | jq '. + {
                "day": (.["@timestamp"] | strptime("%Y-%m-%dT%H:%M:%S%Z") | strftime("%Y-%m-%d")),
                "hour": (.["@timestamp"] | strptime("%Y-%m-%dT%H:%M:%S%Z") | strftime("%H")),
                "severity_score": (if .level == "ERROR" then 3 elif .level == "WARN" then 2 elif .level == "INFO" then 1 else 0 end)
            }')
            
            # Add security classification
            enriched=$(classify_log_entry "$enriched")
            
            echo "$enriched" >> "$output_file"
        fi
    done < "$input_file"
}

# Classify log entry for security and compliance
classify_log_entry() {
    local log_entry="$1"
    local message
    message=$(echo "$log_entry" | jq -r '.message')
    
    local tags=()
    local risk_score=0
    
    # Check security patterns
    for pattern in "${SECURITY_PATTERNS[@]}"; do
        if echo "$message" | grep -iE "$pattern" >/dev/null; then
            tags+=("security")
            risk_score=$((risk_score + 5))
            break
        fi
    done
    
    # Check error patterns
    for pattern in "${ERROR_PATTERNS[@]}"; do
        if echo "$message" | grep -iE "$pattern" >/dev/null; then
            tags+=("error")
            risk_score=$((risk_score + 2))
            break
        fi
    done
    
    # Check performance patterns
    for pattern in "${PERFORMANCE_PATTERNS[@]}"; do
        if echo "$message" | grep -iE "$pattern" >/dev/null; then
            tags+=("performance")
            risk_score=$((risk_score + 1))
            break
        fi
    done
    
    # Add GDPR classification
    if echo "$message" | grep -iE "(gdpr|privacy|consent|personal.*data)" >/dev/null; then
        tags+=("gdpr")
        risk_score=$((risk_score + 3))
    fi
    
    # Add financial classification
    if echo "$message" | grep -iE "(payment|financial|invoice|billing)" >/dev/null; then
        tags+=("financial")
        risk_score=$((risk_score + 4))
    fi
    
    # Add classification to log entry
    local tags_json
    tags_json=$(printf '%s\n' "${tags[@]}" | jq -R . | jq -s .)
    
    echo "$log_entry" | jq --argjson tags "$tags_json" --arg risk_score "$risk_score" \
        '. + { "tags": $tags, "risk_score": ($risk_score | tonumber) }'
}

# Create hourly aggregation
create_hourly_aggregation() {
    local input_file="$1"
    local output_file="$2"
    
    log "Creating hourly aggregation..."
    
    # Aggregate logs by service and level
    jq -s 'group_by(.service, .level) | map({
        service: .[0].service,
        level: .[0].level,
        count: length,
        hour: .[0].hour,
        sample_messages: map(.message) | .[0:3],
        risk_scores: map(.risk_score // 0),
        avg_risk_score: (map(.risk_score // 0) | add / length)
    })' "$input_file" > "$output_file"
}

# Analyze logs for patterns and anomalies
analyze_logs() {
    local log_file="$1"
    local analysis_date=$(date +'%Y-%m-%d')
    local report_file="$AGGREGATED_DIR/reports/analysis_${analysis_date}.json"
    
    log "Analyzing logs for patterns and anomalies..."
    
    if [ ! -f "$log_file" ]; then
        error "Log file not found: $log_file"
        return 1
    fi
    
    # Security analysis
    local security_events
    security_events=$(jq '[.[] | select(.tags[]? == "security")] | length' "$log_file")
    
    # Error analysis
    local error_events
    error_events=$(jq '[.[] | select(.level == "ERROR")] | length' "$log_file")
    
    # Performance analysis
    local performance_events
    performance_events=$(jq '[.[] | select(.tags[]? == "performance")] | length' "$log_file")
    
    # GDPR compliance analysis
    local gdpr_events
    gdpr_events=$(jq '[.[] | select(.tags[]? == "gdpr")] | length' "$log_file")
    
    # Top services by error rate
    local top_error_services
    top_error_services=$(jq -s 'flatten | group_by(.service) | map({
        service: .[0].service,
        total_events: length,
        error_events: [.[] | select(.level == "ERROR")] | length,
        error_rate: ([.[] | select(.level == "ERROR")] | length) / length
    }) | sort_by(-.error_rate) | .[0:5]' "$log_file")
    
    # Risk score analysis
    local avg_risk_score
    avg_risk_score=$(jq 'map(.risk_score // 0) | add / length' "$log_file")
    
    local high_risk_events
    high_risk_events=$(jq '[.[] | select(.risk_score > 5)] | length' "$log_file")
    
    # Create analysis report
    jq -n \
        --arg analysis_date "$analysis_date" \
        --argjson security_events "$security_events" \
        --argjson error_events "$error_events" \
        --argjson performance_events "$performance_events" \
        --argjson gdpr_events "$gdpr_events" \
        --argjson top_error_services "$top_error_services" \
        --argjson avg_risk_score "$avg_risk_score" \
        --argjson high_risk_events "$high_risk_events" \
        '{
            "analysis_date": $analysis_date,
            "summary": {
                "security_events": $security_events,
                "error_events": $error_events,
                "performance_events": $performance_events,
                "gdpr_events": $gdpr_events,
                "high_risk_events": $high_risk_events,
                "avg_risk_score": $avg_risk_score
            },
            "top_error_services": $top_error_services,
            "generated_at": (now | strftime("%Y-%m-%dT%H:%M:%S%Z"))
        }' > "$report_file"
    
    # Generate alerts if thresholds are exceeded
    check_alert_thresholds "$report_file"
    
    success "Log analysis completed: $report_file"
}

# Check alert thresholds and send notifications
check_alert_thresholds() {
    local report_file="$1"
    
    local security_events
    security_events=$(jq '.summary.security_events' "$report_file")
    
    local error_events
    error_events=$(jq '.summary.error_events' "$report_file")
    
    local high_risk_events
    high_risk_events=$(jq '.summary.high_risk_events' "$report_file")
    
    local alerts=()
    
    # Security event threshold
    if [ "$security_events" -gt 10 ]; then
        alerts+=("High security event count: $security_events events detected")
    fi
    
    # Error event threshold
    if [ "$error_events" -gt 100 ]; then
        alerts+=("High error rate: $error_events errors detected")
    fi
    
    # High risk event threshold
    if [ "$high_risk_events" -gt 5 ]; then
        alerts+=("High risk events detected: $high_risk_events events")
    fi
    
    # Send alerts if any thresholds exceeded
    if [ ${#alerts[@]} -gt 0 ]; then
        send_alerts "${alerts[@]}"
    fi
}

# Send alert notifications
send_alerts() {
    local alerts=("$@")
    local alert_file="$AGGREGATED_DIR/alerts/alert_$(date +'%Y-%m-%d_%H-%M-%S').json"
    
    log "Sending alerts for ${#alerts[@]} conditions"
    
    # Create alert payload
    local alert_payload
    alert_payload=$(printf '%s\n' "${alerts[@]}" | jq -R . | jq -s '{
        "timestamp": (now | strftime("%Y-%m-%dT%H:%M:%S%Z")),
        "service": "olgulve-log-aggregator",
        "severity": "high",
        "alerts": .
    }')
    
    # Save alert
    echo "$alert_payload" > "$alert_file"
    
    # Send webhook if configured
    if [ -n "$ALERT_WEBHOOK" ]; then
        curl -X POST -H "Content-Type: application/json" \
            -d "$alert_payload" \
            "$ALERT_WEBHOOK" >/dev/null 2>&1 || warn "Failed to send webhook alert"
    fi
    
    # Log alerts
    for alert in "${alerts[@]}"; do
        error "ALERT: $alert"
    done
}

# Send logs to Elasticsearch
send_to_elasticsearch() {
    local log_file="$1"
    
    if [ -z "$ELASTICSEARCH_URL" ]; then
        log "Elasticsearch URL not configured, skipping"
        return 0
    fi
    
    log "Sending logs to Elasticsearch: $ELASTICSEARCH_URL"
    
    local index_name="olgulve-logs-$(date +'%Y.%m.%d')"
    
    # Send logs in bulk
    while IFS= read -r line; do
        if [ -n "$line" ]; then
            # Create bulk index request
            local index_header='{"index":{"_index":"'$index_name'","_type":"_doc"}}'
            
            # Send to Elasticsearch
            {
                echo "$index_header"
                echo "$line"
            } | curl -s -X POST "$ELASTICSEARCH_URL/_bulk" \
                -H "Content-Type: application/x-ndjson" \
                -d @- >/dev/null || warn "Failed to send log to Elasticsearch"
        fi
    done < "$log_file"
    
    success "Logs sent to Elasticsearch index: $index_name"
}

# Archive old logs
archive_logs() {
    log "Archiving logs older than $RETENTION_DAYS days..."
    
    local archive_date=$(date -d "$RETENTION_DAYS days ago" +'%Y-%m-%d')
    
    # Create archive for the date
    local archive_file="$ARCHIVE_DIR/logs_${archive_date}.tar.gz"
    
    # Find logs to archive
    local logs_to_archive
    logs_to_archive=$(find "$AGGREGATED_DIR" -name "*.jsonl" -type f -mtime "+$RETENTION_DAYS")
    
    if [ -n "$logs_to_archive" ]; then
        log "Creating archive: $archive_file"
        
        # Create compressed archive
        tar -czf "$archive_file" $logs_to_archive
        
        # Remove archived files
        echo "$logs_to_archive" | xargs rm -f
        
        success "Archived logs to: $archive_file"
    else
        log "No logs to archive"
    fi
    
    # Clean up old reports and alerts
    find "$AGGREGATED_DIR/reports" -name "*.json" -mtime "+$RETENTION_DAYS" -delete
    find "$AGGREGATED_DIR/alerts" -name "*.json" -mtime "+$RETENTION_DAYS" -delete
}

# Show log statistics
show_statistics() {
    log "=== OLGulve Log Aggregation Statistics ==="
    
    # Current log files
    echo ""
    log "Current Log Files:"
    find "$LOG_BASE_DIR" -name "*.log" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -10
    
    # Aggregated logs
    echo ""
    log "Aggregated Logs:"
    find "$AGGREGATED_DIR" -name "*.jsonl" -type f -printf "%TY-%Tm-%Td %TH:%TM  %s bytes  %p\n" | sort -r | head -5
    
    # Recent alerts
    echo ""
    log "Recent Alerts:"
    find "$AGGREGATED_DIR/alerts" -name "*.json" -type f -printf "%TY-%Tm-%Td %TH:%TM  %p\n" | sort -r | head -5
    
    # Disk usage
    echo ""
    log "Disk Usage:"
    du -sh "$LOG_BASE_DIR"
    du -sh "$AGGREGATED_DIR"
    du -sh "$ARCHIVE_DIR" 2>/dev/null || echo "Archive directory not found"
    
    # Log analysis summary
    local latest_report
    latest_report=$(find "$AGGREGATED_DIR/reports" -name "analysis_*.json" -type f | sort | tail -1)
    
    if [ -n "$latest_report" ] && [ -f "$latest_report" ]; then
        echo ""
        log "Latest Analysis Summary ($(basename "$latest_report")):"
        jq -r '.summary | to_entries | .[] | "  \(.key): \(.value)"' "$latest_report"
    fi
}

# Usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  collect                 Collect logs from all services"
    echo "  analyze [LOG_FILE]      Analyze logs for patterns and anomalies"
    echo "  archive                 Archive old logs"
    echo "  send-elasticsearch      Send logs to Elasticsearch"
    echo "  statistics              Show log aggregation statistics"
    echo ""
    echo "Options:"
    echo "  --retention-days DAYS   Log retention period (default: 90)"
    echo "  --elasticsearch-url URL Elasticsearch URL for log shipping"
    echo "  --alert-webhook URL     Webhook URL for alerts"
    echo ""
    echo "Environment Variables:"
    echo "  LOG_BASE_DIR            Base directory for logs"
    echo "  AGGREGATED_DIR          Directory for aggregated logs"
    echo "  ARCHIVE_DIR             Directory for archived logs"
    echo "  ELASTICSEARCH_URL       Elasticsearch URL"
    echo "  ALERT_WEBHOOK           Alert webhook URL"
    echo "  RETENTION_DAYS          Log retention period in days"
}

# Parse command line arguments
COMMAND=""
LOG_FILE=""

while [[ $# -gt 0 ]]; do
    case $1 in
        collect|archive|send-elasticsearch|statistics)
            COMMAND="$1"
            shift
            ;;
        analyze)
            COMMAND="analyze"
            LOG_FILE="$2"
            shift 2
            ;;
        --retention-days)
            RETENTION_DAYS="$2"
            shift 2
            ;;
        --elasticsearch-url)
            ELASTICSEARCH_URL="$2"
            shift 2
            ;;
        --alert-webhook)
            ALERT_WEBHOOK="$2"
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
    initialize_aggregator
    
    case "$COMMAND" in
        collect)
            collect_logs
            ;;
        analyze)
            if [ -z "$LOG_FILE" ]; then
                # Use latest daily log if no file specified
                LOG_FILE=$(find "$AGGREGATED_DIR/daily" -name "logs_*.jsonl" -type f | sort | tail -1)
                if [ -z "$LOG_FILE" ]; then
                    error "No log file found to analyze"
                    exit 1
                fi
                log "Using latest log file: $LOG_FILE"
            fi
            analyze_logs "$LOG_FILE"
            ;;
        archive)
            archive_logs
            ;;
        send-elasticsearch)
            local latest_log
            latest_log=$(find "$AGGREGATED_DIR/daily" -name "logs_*.jsonl" -type f | sort | tail -1)
            if [ -n "$latest_log" ]; then
                send_to_elasticsearch "$latest_log"
            else
                warn "No logs found to send to Elasticsearch"
            fi
            ;;
        statistics)
            show_statistics
            ;;
        "")
            log "No command specified, running full collection and analysis cycle..."
            collect_logs
            local latest_log
            latest_log=$(find "$AGGREGATED_DIR/daily" -name "logs_*.jsonl" -type f | sort | tail -1)
            if [ -n "$latest_log" ]; then
                analyze_logs "$latest_log"
                if [ -n "$ELASTICSEARCH_URL" ]; then
                    send_to_elasticsearch "$latest_log"
                fi
            fi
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