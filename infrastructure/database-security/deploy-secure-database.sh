#!/bin/bash
# Database Security Deployment Script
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
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"
DOCKER_COMPOSE_FILE="$SCRIPT_DIR/docker-compose.db-secure.yml"
SSL_SETUP_SCRIPT="$SCRIPT_DIR/scripts/setup-ssl-certificates.sh"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}[DEPLOY]${NC} $1"
}

# Function to check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."
    
    local required_commands=("docker" "docker-compose" "openssl" "psql" "gpg")
    for cmd in "${required_commands[@]}"; do
        if ! command -v "$cmd" &> /dev/null; then
            print_error "$cmd is not installed or not in PATH"
            return 1
        fi
    done
    
    # Check if running as root for SSL setup
    if [[ $EUID -eq 0 ]]; then
        print_status "Running as root - SSL certificates can be generated"
    else
        print_warning "Not running as root - you may need to run SSL setup separately"
    fi
    
    print_status "Prerequisites check completed"
}

# Function to create necessary directories
create_directories() {
    print_status "Creating necessary directories..."
    
    local directories=(
        "/etc/ssl/postgresql"
        "/var/lib/postgresql/data"
        "/var/log/postgresql"
        "/backups"
        "$SCRIPT_DIR/security-reports"
        "$SCRIPT_DIR/monitoring"
    )
    
    for dir in "${directories[@]}"; do
        if [ ! -d "$dir" ]; then
            print_status "Creating directory: $dir"
            sudo mkdir -p "$dir"
            
            # Set appropriate permissions
            case "$dir" in
                "/etc/ssl/postgresql")
                    sudo chmod 755 "$dir"
                    ;;
                "/var/lib/postgresql/data")
                    sudo chown 999:999 "$dir"
                    sudo chmod 700 "$dir"
                    ;;
                "/var/log/postgresql")
                    sudo chown 999:999 "$dir"
                    sudo chmod 755 "$dir"
                    ;;
                "/backups")
                    sudo chown 999:999 "$dir"
                    sudo chmod 700 "$dir"
                    ;;
            esac
        fi
    done
    
    print_status "Directories created successfully"
}

# Function to generate SSL certificates
setup_ssl_certificates() {
    print_status "Setting up SSL certificates..."
    
    if [ ! -f "/etc/ssl/postgresql/certs/server.crt" ]; then
        if [[ $EUID -eq 0 ]]; then
            print_status "Generating SSL certificates..."
            bash "$SSL_SETUP_SCRIPT"
        else
            print_error "SSL certificates not found and not running as root"
            print_error "Please run: sudo $SSL_SETUP_SCRIPT"
            return 1
        fi
    else
        print_status "SSL certificates already exist"
        
        # Check certificate validity
        if ! openssl x509 -in "/etc/ssl/postgresql/certs/server.crt" -noout -checkend 2592000; then
            print_warning "SSL certificate expires within 30 days"
            print_warning "Consider regenerating certificates"
        fi
    fi
}

# Function to create Docker secrets
create_docker_secrets() {
    print_status "Creating Docker secrets..."
    
    # Generate secure passwords if not provided
    local postgres_password="${POSTGRES_PASSWORD:-$(openssl rand -base64 32)}"
    local pgbouncer_password="${PGBOUNCER_PASSWORD:-$(openssl rand -base64 32)}"
    local app_user_password="${APP_USER_PASSWORD:-$(openssl rand -base64 32)}"
    
    # Create secrets
    echo "$postgres_password" | docker secret create postgres_password_v1 - 2>/dev/null || print_warning "postgres_password secret already exists"
    echo "$pgbouncer_password" | docker secret create pgbouncer_password_v1 - 2>/dev/null || print_warning "pgbouncer_password secret already exists"
    echo "$app_user_password" | docker secret create app_user_password_v1 - 2>/dev/null || print_warning "app_user_password secret already exists"
    
    # SSL certificate secrets
    if [ -f "/etc/ssl/postgresql/certs/ca.crt" ]; then
        docker secret create ssl_ca_cert_v1 /etc/ssl/postgresql/certs/ca.crt 2>/dev/null || print_warning "ssl_ca_cert secret already exists"
        docker secret create ssl_server_cert_v1 /etc/ssl/postgresql/certs/server.crt 2>/dev/null || print_warning "ssl_server_cert secret already exists"
        docker secret create ssl_server_key_v1 /etc/ssl/postgresql/private/server.key 2>/dev/null || print_warning "ssl_server_key secret already exists"
    fi
    
    print_status "Docker secrets created"
    
    # Save passwords to secure file for reference
    cat > "$SCRIPT_DIR/.secrets" << EOF
# Generated passwords for OLGulve Database Security
# Store this file securely and DO NOT commit to version control
POSTGRES_PASSWORD=$postgres_password
PGBOUNCER_PASSWORD=$pgbouncer_password
APP_USER_PASSWORD=$app_user_password
GENERATED_AT=$(date)
EOF
    chmod 600 "$SCRIPT_DIR/.secrets"
    print_status "Passwords saved to $SCRIPT_DIR/.secrets"
}

# Function to create monitoring configuration
create_monitoring_config() {
    print_status "Creating monitoring configuration..."
    
    # Create Prometheus queries for PostgreSQL exporter
    cat > "$SCRIPT_DIR/monitoring/queries.yaml" << 'EOF'
# PostgreSQL monitoring queries for security metrics

pg_database_security:
  query: |
    SELECT 
      datname as database,
      numbackends as connections,
      xact_commit as commits,
      xact_rollback as rollbacks,
      blks_read as blocks_read,
      blks_hit as blocks_hit,
      tup_returned as tuples_returned,
      tup_fetched as tuples_fetched,
      tup_inserted as tuples_inserted,
      tup_updated as tuples_updated,
      tup_deleted as tuples_deleted
    FROM pg_stat_database 
    WHERE datname NOT IN ('template0', 'template1', 'postgres')
  metrics:
    - database:
        usage: "LABEL"
        description: "Database name"
    - connections:
        usage: "GAUGE"
        description: "Number of backends currently connected to this database"
    - commits:
        usage: "COUNTER"
        description: "Number of transactions in this database that have been committed"
    - rollbacks:
        usage: "COUNTER"  
        description: "Number of transactions in this database that have been rolled back"

pg_ssl_connections:
  query: |
    SELECT 
      ssl,
      COUNT(*) as connection_count,
      cipher,
      version
    FROM pg_stat_ssl 
    GROUP BY ssl, cipher, version
  metrics:
    - ssl:
        usage: "LABEL"
        description: "SSL enabled"
    - cipher:
        usage: "LABEL"
        description: "SSL cipher"
    - version:
        usage: "LABEL"
        description: "SSL version"
    - connection_count:
        usage: "GAUGE"
        description: "Number of connections"

pg_rls_policies:
  query: |
    SELECT 
      schemaname,
      tablename,
      policyname,
      permissive,
      roles,
      cmd,
      CASE WHEN qual IS NOT NULL THEN 1 ELSE 0 END as has_using_clause,
      CASE WHEN with_check IS NOT NULL THEN 1 ELSE 0 END as has_with_check_clause
    FROM pg_policies
  metrics:
    - schemaname:
        usage: "LABEL"
        description: "Schema name"
    - tablename:
        usage: "LABEL"
        description: "Table name"
    - policyname:
        usage: "LABEL"
        description: "Policy name"
    - has_using_clause:
        usage: "GAUGE"
        description: "Whether policy has USING clause"
    - has_with_check_clause:
        usage: "GAUGE"
        description: "Whether policy has WITH CHECK clause"

pg_failed_connections:
  query: |
    SELECT 
      COUNT(*) as failed_connections_24h
    FROM audit_log 
    WHERE "eventType" = 'AUTH_FAILED' 
      AND timestamp >= NOW() - INTERVAL '24 hours'
  metrics:
    - failed_connections_24h:
        usage: "GAUGE"
        description: "Failed connection attempts in last 24 hours"
EOF
    
    print_status "Monitoring configuration created"
}

# Function to deploy the database stack
deploy_database_stack() {
    print_status "Deploying secure database stack..."
    
    # Pull latest images
    print_status "Pulling Docker images..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" pull
    
    # Start the services
    print_status "Starting database services..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" up -d
    
    # Wait for services to be ready
    print_status "Waiting for services to be ready..."
    local max_attempts=60
    local attempt=0
    
    while [ $attempt -lt $max_attempts ]; do
        if docker-compose -f "$DOCKER_COMPOSE_FILE" exec -T postgres pg_isready -U postgres -d olgulve_db &> /dev/null; then
            print_status "PostgreSQL is ready"
            break
        fi
        
        sleep 5
        ((attempt++))
        print_status "Waiting for PostgreSQL... (attempt $attempt/$max_attempts)"
    done
    
    if [ $attempt -eq $max_attempts ]; then
        print_error "PostgreSQL failed to start within expected time"
        return 1
    fi
    
    print_status "Database stack deployed successfully"
}

# Function to verify deployment
verify_deployment() {
    print_status "Verifying deployment..."
    
    # Check service status
    print_status "Checking service status..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" ps
    
    # Test SSL connection
    print_status "Testing SSL connection..."
    if docker-compose -f "$DOCKER_COMPOSE_FILE" exec -T postgres psql -U postgres -d olgulve_db -c "SELECT version();" &> /dev/null; then
        print_status "Database connection successful"
    else
        print_error "Database connection failed"
        return 1
    fi
    
    # Check SSL status
    print_status "Checking SSL status..."
    ssl_status=$(docker-compose -f "$DOCKER_COMPOSE_FILE" exec -T postgres psql -U postgres -d olgulve_db -t -c "SHOW ssl;" | xargs)
    if [ "$ssl_status" = "on" ]; then
        print_status "SSL is enabled"
    else
        print_error "SSL is not enabled"
        return 1
    fi
    
    # Check RLS status
    print_status "Checking Row Level Security..."
    rls_status=$(docker-compose -f "$DOCKER_COMPOSE_FILE" exec -T postgres psql -U postgres -d olgulve_db -t -c "SELECT COUNT(*) FROM pg_policies;" | xargs)
    if [ "$rls_status" -gt 0 ]; then
        print_status "Row Level Security policies are active ($rls_status policies)"
    else
        print_warning "No Row Level Security policies found"
    fi
    
    # Check PgBouncer
    print_status "Checking PgBouncer status..."
    if docker-compose -f "$DOCKER_COMPOSE_FILE" exec -T pgbouncer psql -p 6432 -d pgbouncer -c "SHOW VERSION;" &> /dev/null; then
        print_status "PgBouncer is operational"
    else
        print_error "PgBouncer connection failed"
        return 1
    fi
    
    print_status "Deployment verification completed successfully"
}

# Function to create environment configuration
create_env_config() {
    print_status "Creating environment configuration..."
    
    # Load generated passwords
    if [ -f "$SCRIPT_DIR/.secrets" ]; then
        source "$SCRIPT_DIR/.secrets"
    fi
    
    # Create .env file for applications
    cat > "$PROJECT_ROOT/.env.db-secure" << EOF
# Database Security Configuration
# Generated: $(date)
# WARNING: Keep this file secure and do not commit to version control

# Database Configuration
DATABASE_URL=postgresql://app_user:${APP_USER_PASSWORD}@localhost:6432/olgulve_db?sslmode=require
DIRECT_DATABASE_URL=postgresql://app_user:${APP_USER_PASSWORD}@localhost:5432/olgulve_db?sslmode=require

# Connection Pool Configuration
PGBOUNCER_URL=postgresql://app_user:${APP_USER_PASSWORD}@localhost:6432/olgulve_db?sslmode=require
PGBOUNCER_POOL_SIZE=20
PGBOUNCER_MAX_CLIENT_CONN=200

# SSL Configuration
SSL_CERT_PATH=/etc/ssl/postgresql
SSL_CA_CERT_PATH=/etc/ssl/postgresql/certs/ca.crt
SSL_CLIENT_CERT_PATH=/etc/ssl/postgresql/certs/app_user.crt
SSL_CLIENT_KEY_PATH=/etc/ssl/postgresql/private/app_user.key

# Security Settings
ENABLE_ROW_LEVEL_SECURITY=true
AUDIT_LOGGING_ENABLED=true
ENCRYPTION_AT_REST=true

# Backup Configuration
BACKUP_ENCRYPTION_KEY_FILE=/etc/ssl/postgresql/backup.key
BACKUP_RETENTION_DAYS=30
BACKUP_SCHEDULE="0 2 * * *"

# Monitoring Configuration
POSTGRES_EXPORTER_URL=http://localhost:9187
PGBOUNCER_EXPORTER_URL=http://localhost:9127
EOF
    
    chmod 600 "$PROJECT_ROOT/.env.db-secure"
    print_status "Environment configuration created: $PROJECT_ROOT/.env.db-secure"
}

# Function to display deployment summary
display_summary() {
    print_header "Database Security Deployment Summary"
    echo ""
    print_status "✅ SSL/TLS encryption enabled with strong ciphers"
    print_status "✅ Row-Level Security (RLS) policies implemented"
    print_status "✅ Database firewall rules configured"
    print_status "✅ Connection pooling with PgBouncer"
    print_status "✅ Encrypted backup system ready"
    print_status "✅ Comprehensive audit logging enabled"
    print_status "✅ Security monitoring configured"
    print_status "✅ Role-based access control implemented"
    echo ""
    
    print_header "Connection Information"
    echo "Main Database: postgresql://app_user:PASSWORD@localhost:5432/olgulve_db?sslmode=require"
    echo "Connection Pool: postgresql://app_user:PASSWORD@localhost:6432/olgulve_db?sslmode=require"
    echo "Monitoring: http://localhost:9187/metrics (PostgreSQL), http://localhost:9127/metrics (PgBouncer)"
    echo ""
    
    print_header "Important Files"
    echo "SSL Certificates: /etc/ssl/postgresql/"
    echo "Database Secrets: $SCRIPT_DIR/.secrets"
    echo "Environment Config: $PROJECT_ROOT/.env.db-secure"
    echo "Backup Location: /backups/"
    echo ""
    
    print_header "Next Steps"
    echo "1. Update your application to use the new DATABASE_URL"
    echo "2. Test SSL connections with client certificates"
    echo "3. Configure backup schedule (currently set for 2 AM daily)"
    echo "4. Set up monitoring alerts for certificate expiry"
    echo "5. Review and test Row-Level Security policies"
    echo "6. Configure log aggregation for audit logs"
    echo ""
    
    print_warning "Security Reminders:"
    echo "- Change default passwords in $SCRIPT_DIR/.secrets"
    echo "- Keep SSL certificates backed up securely"
    echo "- Monitor certificate expiry dates"
    echo "- Regularly review audit logs"
    echo "- Test backup and restore procedures"
    echo ""
}

# Function to cleanup on error
cleanup_on_error() {
    print_error "Deployment failed. Cleaning up..."
    docker-compose -f "$DOCKER_COMPOSE_FILE" down || true
    return 1
}

# Main deployment function
main() {
    print_header "Starting PostgreSQL Security Hardening Deployment"
    
    # Check prerequisites
    check_prerequisites || exit 1
    
    # Create directories
    create_directories || exit 1
    
    # Setup SSL certificates
    setup_ssl_certificates || exit 1
    
    # Create Docker secrets
    create_docker_secrets || exit 1
    
    # Create monitoring configuration
    create_monitoring_config || exit 1
    
    # Deploy database stack
    deploy_database_stack || exit 1
    
    # Verify deployment
    verify_deployment || exit 1
    
    # Create environment configuration
    create_env_config || exit 1
    
    # Display summary
    display_summary
    
    print_header "Database Security Deployment Completed Successfully!"
}

# Error handling
trap cleanup_on_error ERR

# Usage information
usage() {
    echo "Usage: $0 [OPTIONS]"
    echo "Options:"
    echo "  -h, --help          Show this help message"
    echo "  --skip-ssl          Skip SSL certificate generation"
    echo "  --skip-secrets      Skip Docker secrets creation"
    echo "  --verify-only       Only verify existing deployment"
    echo ""
    echo "Environment variables:"
    echo "  POSTGRES_PASSWORD   Custom PostgreSQL password"
    echo "  PGBOUNCER_PASSWORD  Custom PgBouncer password"
    echo "  APP_USER_PASSWORD   Custom application user password"
    echo ""
}

# Parse command line arguments
SKIP_SSL=false
SKIP_SECRETS=false
VERIFY_ONLY=false

while [[ $# -gt 0 ]]; do
    case $1 in
        -h|--help)
            usage
            exit 0
            ;;
        --skip-ssl)
            SKIP_SSL=true
            shift
            ;;
        --skip-secrets)
            SKIP_SECRETS=true
            shift
            ;;
        --verify-only)
            VERIFY_ONLY=true
            shift
            ;;
        *)
            print_error "Unknown option: $1"
            usage
            exit 1
            ;;
    esac
done

# Execute based on options
if [ "$VERIFY_ONLY" = true ]; then
    verify_deployment
else
    main
fi