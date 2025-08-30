#!/bin/bash

# Add New Shard Script
# This script adds a new shard to the existing sharding infrastructure

set -e  # Exit on any error

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="/var/log/shard-operations.log"
BACKUP_DIR="/backups/shard-setup"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging function
log() {
    echo -e "${2:-$NC}[$(date '+%Y-%m-%d %H:%M:%S')] $1${NC}" | tee -a "$LOG_FILE"
}

error() {
    log "ERROR: $1" "$RED"
}

success() {
    log "SUCCESS: $1" "$GREEN"
}

warning() {
    log "WARNING: $1" "$YELLOW"
}

info() {
    log "INFO: $1" "$BLUE"
}

# Parse command line arguments
SHARD_ID=""
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
DRY_RUN=false
SKIP_INDEXES=false
SKIP_REPLICATION=false

usage() {
    cat << EOF
Usage: $0 [OPTIONS]

Add a new shard to the multi-tenant database infrastructure.

OPTIONS:
    -s, --shard-id <ID>        New shard ID (required)
    -h, --host <HOST>          Database host (default: localhost)
    -p, --port <PORT>          Database port (default: 5432)
    -u, --user <USER>          Database user (default: postgres)
    --dry-run                  Show what would be done without executing
    --skip-indexes             Skip creating performance indexes
    --skip-replication         Skip setting up replication
    --help                     Show this help message

EXAMPLES:
    # Add shard 4 with default settings
    $0 --shard-id 4

    # Add shard 5 to remote host
    $0 --shard-id 5 --host db-cluster.example.com --port 5433

    # Dry run to see what would be created
    $0 --shard-id 6 --dry-run

ENVIRONMENT VARIABLES:
    DB_PASSWORD               Database password (required)
    DB_HOST                   Database host (default: localhost)
    DB_PORT                   Database port (default: 5432)
    DB_USER                   Database user (default: postgres)

EOF
}

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -s|--shard-id)
            SHARD_ID="$2"
            shift 2
            ;;
        -h|--host)
            DB_HOST="$2"
            shift 2
            ;;
        -p|--port)
            DB_PORT="$2"
            shift 2
            ;;
        -u|--user)
            DB_USER="$2"
            shift 2
            ;;
        --dry-run)
            DRY_RUN=true
            shift
            ;;
        --skip-indexes)
            SKIP_INDEXES=true
            shift
            ;;
        --skip-replication)
            SKIP_REPLICATION=true
            shift
            ;;
        --help)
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

# Validate arguments
if [[ -z "$SHARD_ID" ]]; then
    error "Shard ID is required"
    usage
    exit 1
fi

if [[ -z "$DB_PASSWORD" ]]; then
    error "DB_PASSWORD environment variable is required"
    exit 1
fi

if ! [[ "$SHARD_ID" =~ ^[0-9]+$ ]] || [[ "$SHARD_ID" -lt 0 ]] || [[ "$SHARD_ID" -gt 63 ]]; then
    error "Shard ID must be a number between 0 and 63"
    exit 1
fi

# Configuration
SHARD_NAME="olgulve_shard_${SHARD_ID}"
MAIN_DB_NAME="${MAIN_DB_NAME:-olgulve_db}"

info "Starting new shard setup..."
info "Shard ID: $SHARD_ID"
info "Shard Name: $SHARD_NAME"
info "Database Host: $DB_HOST:$DB_PORT"
info "Database User: $DB_USER"
if [[ "$DRY_RUN" == "true" ]]; then
    warning "DRY RUN MODE - No changes will be made"
fi

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Function to execute SQL command
execute_sql() {
    local database="$1"
    local sql_command="$2"
    local description="$3"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        info "[DRY RUN] Would execute: $description"
        info "[DRY RUN] SQL: $sql_command"
        return 0
    fi
    
    info "Executing: $description"
    
    if ! PGPASSWORD="$DB_PASSWORD" psql \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "$database" \
        -c "$sql_command" \
        2>>"$LOG_FILE"; then
        error "Failed to execute: $description"
        return 1
    fi
    
    success "Completed: $description"
    return 0
}

# Function to execute SQL file
execute_sql_file() {
    local database="$1"
    local sql_file="$2"
    local description="$3"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        info "[DRY RUN] Would execute file: $description"
        info "[DRY RUN] File: $sql_file"
        return 0
    fi
    
    info "Executing file: $description"
    
    if [[ ! -f "$sql_file" ]]; then
        error "SQL file not found: $sql_file"
        return 1
    fi
    
    if ! PGPASSWORD="$DB_PASSWORD" psql \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "$database" \
        -f "$sql_file" \
        2>>"$LOG_FILE"; then
        error "Failed to execute file: $description"
        return 1
    fi
    
    success "Completed file execution: $description"
    return 0
}

# Step 1: Check if shard already exists
check_existing_shard() {
    info "Checking if shard already exists..."
    
    local exists=$(PGPASSWORD="$DB_PASSWORD" psql \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "postgres" \
        -t \
        -c "SELECT 1 FROM pg_database WHERE datname = '$SHARD_NAME';" 2>/dev/null || echo "")
    
    if [[ -n "$exists" ]]; then
        error "Shard database '$SHARD_NAME' already exists"
        return 1
    fi
    
    success "Shard does not exist, proceeding with creation"
    return 0
}

# Step 2: Create new shard database
create_shard_database() {
    info "Creating new shard database..."
    
    local create_db_sql="
    CREATE DATABASE \"$SHARD_NAME\"
    WITH 
        ENCODING = 'UTF8'
        LC_COLLATE = 'en_US.UTF-8'
        LC_CTYPE = 'en_US.UTF-8'
        TEMPLATE = template0
        OWNER = $DB_USER;
    
    COMMENT ON DATABASE \"$SHARD_NAME\" IS 'Multi-tenant shard database - Shard ID: $SHARD_ID';
    "
    
    execute_sql "postgres" "$create_db_sql" "Create shard database"
    return $?
}

# Step 3: Apply schema from main database
apply_schema() {
    info "Applying database schema..."
    
    local schema_file="${BACKUP_DIR}/shard_${SHARD_ID}_schema.sql"
    
    if [[ "$DRY_RUN" == "false" ]]; then
        # Export schema from main database
        info "Exporting schema from main database..."
        PGPASSWORD="$DB_PASSWORD" pg_dump \
            -h "$DB_HOST" \
            -p "$DB_PORT" \
            -U "$DB_USER" \
            -d "$MAIN_DB_NAME" \
            --schema-only \
            --no-owner \
            --no-privileges \
            --exclude-table=shard_routing_metadata \
            --exclude-table=shard_health_metrics \
            --exclude-table=tenant_usage_statistics \
            > "$schema_file"
        
        if [[ $? -ne 0 ]]; then
            error "Failed to export schema"
            return 1
        fi
        
        success "Schema exported to $schema_file"
        
        # Apply schema to new shard
        execute_sql_file "$SHARD_NAME" "$schema_file" "Apply database schema"
        
        if [[ $? -ne 0 ]]; then
            return 1
        fi
    fi
    
    return 0
}

# Step 4: Create shard-specific indexes
create_shard_indexes() {
    if [[ "$SKIP_INDEXES" == "true" ]]; then
        warning "Skipping index creation as requested"
        return 0
    fi
    
    info "Creating performance indexes..."
    
    local index_sql="
    -- Core tenant identification indexes
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email_domain_${SHARD_ID}
    ON users (SPLIT_PART(email, '@', 2), id);
    
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_tenant_created_${SHARD_ID}
    ON users (SPLIT_PART(email, '@', 2), created_at DESC);
    
    -- Project indexes for tenant isolation
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_tenant_user_${SHARD_ID}
    ON projects ((SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = \"userId\"), \"userId\");
    
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_tenant_status_${SHARD_ID}
    ON projects ((SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = \"userId\"), status, created_at DESC);
    
    -- Lead indexes for tenant isolation  
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leads_tenant_status_${SHARD_ID}
    ON leads ((SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = COALESCE(\"assignedToId\", \"createdById\")), status);
    
    -- Document indexes for tenant isolation
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_documents_tenant_project_${SHARD_ID}
    ON documents ((SELECT SPLIT_PART(u.email, '@', 2) FROM users u JOIN projects p ON u.id = p.\"userId\" WHERE p.id = \"projectId\"), \"projectId\");
    
    -- Time entry indexes for tenant isolation
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_time_entries_tenant_date_${SHARD_ID}
    ON time_entries ((SELECT SPLIT_PART(email, '@', 2) FROM users WHERE id = \"userId\"), date DESC);
    
    -- Estimate indexes for tenant isolation
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_estimates_tenant_status_${SHARD_ID}
    ON estimates ((SELECT SPLIT_PART(u.email, '@', 2) FROM users u JOIN projects p ON u.id = p.\"userId\" WHERE p.id = \"projectId\"), status);
    
    -- Performance indexes for common queries
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_status_date_${SHARD_ID}
    ON projects (status, created_at DESC);
    
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leads_status_date_${SHARD_ID}
    ON leads (status, created_at DESC);
    
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_estimates_project_status_${SHARD_ID}
    ON estimates (\"projectId\", status);
    
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_documents_project_status_${SHARD_ID}
    ON documents (\"projectId\", status);
    "
    
    execute_sql "$SHARD_NAME" "$index_sql" "Create performance indexes"
    return $?
}

# Step 5: Update main database routing metadata
update_routing_metadata() {
    info "Updating routing metadata..."
    
    local routing_sql="
    -- Add shard to configuration if not exists
    INSERT INTO shard_routing_metadata (tenant_id, shard_id, shard_name, migration_status)
    SELECT 
        'shard_${SHARD_ID}_placeholder',
        $SHARD_ID,
        '$SHARD_NAME',
        'available'
    WHERE NOT EXISTS (
        SELECT 1 FROM shard_routing_metadata WHERE shard_id = $SHARD_ID
    );
    
    -- Initialize health metrics for new shard
    INSERT INTO shard_health_metrics (
        shard_id,
        shard_name,
        check_time,
        status,
        connection_count,
        max_connections,
        active_queries,
        avg_response_time_ms
    ) VALUES (
        $SHARD_ID,
        '$SHARD_NAME',
        NOW(),
        'healthy',
        0,
        50,
        0,
        0
    );
    "
    
    execute_sql "$MAIN_DB_NAME" "$routing_sql" "Update routing metadata"
    return $?
}

# Step 6: Create connection test
test_shard_connection() {
    info "Testing shard connection..."
    
    local test_sql="
    -- Test basic connectivity
    SELECT 
        current_database() as database_name,
        version() as postgres_version,
        NOW() as connection_time;
    
    -- Test table creation (will be rolled back)
    BEGIN;
    CREATE TEMP TABLE connection_test (id SERIAL PRIMARY KEY, test_data TEXT);
    INSERT INTO connection_test (test_data) VALUES ('Shard $SHARD_ID connection test');
    SELECT COUNT(*) as test_records FROM connection_test;
    ROLLBACK;
    "
    
    execute_sql "$SHARD_NAME" "$test_sql" "Test shard connection and basic operations"
    return $?
}

# Step 7: Setup replication (optional)
setup_replication() {
    if [[ "$SKIP_REPLICATION" == "true" ]]; then
        warning "Skipping replication setup as requested"
        return 0
    fi
    
    info "Setting up replication configuration..."
    
    # This would typically involve:
    # 1. Configure primary shard for replication
    # 2. Create replication slots
    # 3. Set up streaming replication
    # 4. Configure automatic failover
    
    warning "Replication setup requires manual configuration"
    info "Please refer to the replication setup documentation"
    
    return 0
}

# Step 8: Generate configuration
generate_config() {
    info "Generating shard configuration..."
    
    local config_file="${BACKUP_DIR}/shard_${SHARD_ID}_config.json"
    local config_content="{
  \"shardId\": $SHARD_ID,
  \"shardName\": \"$SHARD_NAME\",
  \"host\": \"$DB_HOST\",
  \"port\": $DB_PORT,
  \"database\": \"$SHARD_NAME\",
  \"primary\": true,
  \"weight\": 1.0,
  \"maxConnections\": 50,
  \"status\": \"active\",
  \"createdAt\": \"$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)\",
  \"replicas\": [],
  \"tenants\": []
}"
    
    if [[ "$DRY_RUN" == "false" ]]; then
        echo "$config_content" > "$config_file"
        success "Configuration saved to $config_file"
    else
        info "[DRY RUN] Would save configuration to $config_file"
    fi
    
    return 0
}

# Step 9: Validate setup
validate_setup() {
    info "Validating shard setup..."
    
    if [[ "$DRY_RUN" == "true" ]]; then
        info "[DRY RUN] Would validate shard setup"
        return 0
    fi
    
    # Test queries
    local validation_queries=(
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';"
        "SELECT COUNT(*) FROM pg_indexes WHERE schemaname = 'public';"
        "SELECT pg_database_size(current_database()) as size_bytes;"
    )
    
    for query in "${validation_queries[@]}"; do
        if ! PGPASSWORD="$DB_PASSWORD" psql \
            -h "$DB_HOST" \
            -p "$DB_PORT" \
            -U "$DB_USER" \
            -d "$SHARD_NAME" \
            -c "$query" \
            >>"$LOG_FILE" 2>&1; then
            error "Validation query failed: $query"
            return 1
        fi
    done
    
    success "Shard validation completed successfully"
    return 0
}

# Main execution
main() {
    info "===== NEW SHARD SETUP START ====="
    
    # Pre-flight checks
    if ! check_existing_shard; then
        return 1
    fi
    
    # Execute setup steps
    local steps=(
        create_shard_database
        apply_schema
        create_shard_indexes
        update_routing_metadata
        test_shard_connection
        setup_replication
        generate_config
        validate_setup
    )
    
    for step in "${steps[@]}"; do
        if ! $step; then
            error "Setup step failed: $step"
            info "===== NEW SHARD SETUP FAILED ====="
            return 1
        fi
    done
    
    success "===== NEW SHARD SETUP COMPLETED SUCCESSFULLY ====="
    
    # Summary
    info "Shard Summary:"
    info "  Shard ID: $SHARD_ID"
    info "  Shard Name: $SHARD_NAME"
    info "  Host: $DB_HOST:$DB_PORT"
    info "  Status: Active"
    info "  Configuration: ${BACKUP_DIR}/shard_${SHARD_ID}_config.json"
    info "  Logs: $LOG_FILE"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        warning "This was a dry run - no actual changes were made"
        info "Run without --dry-run to execute the setup"
    else
        info "Shard is ready to accept tenant data"
        info "Update your application configuration to include the new shard"
    fi
    
    return 0
}

# Trap errors and cleanup
cleanup() {
    if [[ $? -ne 0 ]]; then
        error "Script failed, check logs at: $LOG_FILE"
        
        if [[ "$DRY_RUN" == "false" ]]; then
            warning "You may need to manually clean up partially created resources"
            info "To remove the shard database: DROP DATABASE \"$SHARD_NAME\";"
        fi
    fi
}

trap cleanup EXIT

# Run main function
main
exit $?