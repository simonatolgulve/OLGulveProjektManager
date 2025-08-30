#!/bin/bash
set -euo pipefail

# SSL Manager Script for OLGulve Project Manager
# Comprehensive SSL certificate management for production deployment

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Configuration
DOMAINS="${DOMAINS:-app.olgulve.no,api.olgulve.no}"
STAGING_DOMAINS="${STAGING_DOMAINS:-staging.olgulve.no,staging-api.olgulve.no}"
EMAIL="${EMAIL:-admin@olgulve.no}"
WEBROOT_PATH="${WEBROOT_PATH:-/var/www/certbot}"
ENVIRONMENT="${ENVIRONMENT:-development}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m'

log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

info() {
    echo -e "${PURPLE}[INFO]${NC} $1"
}

# Display banner
show_banner() {
    echo ""
    echo -e "${BLUE}============================================================${NC}"
    echo -e "${BLUE}            OLGulve SSL Certificate Manager${NC}"
    echo -e "${BLUE}============================================================${NC}"
    echo ""
}

# Check prerequisites
check_prerequisites() {
    log "Checking prerequisites..."
    
    local missing_tools=()
    
    # Check for required tools
    for tool in docker docker-compose openssl certbot curl; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [ ${#missing_tools[@]} -ne 0 ]; then
        error "Missing required tools: ${missing_tools[*]}"
        echo ""
        echo "Please install missing tools:"
        echo "  Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y ${missing_tools[*]}"
        echo "  CentOS/RHEL: sudo yum install -y ${missing_tools[*]}"
        exit 1
    fi
    
    # Check Docker daemon
    if ! docker info &> /dev/null; then
        error "Docker daemon is not running"
        echo "Please start Docker daemon: sudo systemctl start docker"
        exit 1
    fi
    
    # Check if running as non-root
    if [[ $EUID -eq 0 ]]; then
        error "This script should not be run as root"
        echo "Please run as a regular user with sudo access"
        exit 1
    fi
    
    success "All prerequisites are met"
}

# Create directory structure
setup_directories() {
    log "Setting up SSL directory structure..."
    
    mkdir -p "$SCRIPT_DIR/certs"
    mkdir -p "$SCRIPT_DIR/private"
    mkdir -p "$WEBROOT_PATH"
    mkdir -p "$PROJECT_ROOT/nginx/conf.d"
    
    # Set secure permissions
    chmod 755 "$SCRIPT_DIR/certs"
    chmod 700 "$SCRIPT_DIR/private"
    chmod 755 "$WEBROOT_PATH"
    
    success "Directory structure created"
}

# Generate self-signed certificates for development
generate_dev_certificates() {
    log "Generating self-signed certificates for development..."
    
    "$SCRIPT_DIR/generate-certs.sh" self-signed \
        --domain "localhost" \
        --key-size 2048 \
        --cert-days 365
    
    # Copy certificates to expected locations
    cp "$SCRIPT_DIR/certs/localhost.pem" "$SCRIPT_DIR/certs/cert.pem"
    cp "$SCRIPT_DIR/private/localhost.key" "$SCRIPT_DIR/private/key.pem"
    
    success "Development certificates generated"
}

# Setup production certificates
setup_production_certificates() {
    log "Setting up production SSL certificates..."
    
    if [ "$ENVIRONMENT" = "staging" ]; then
        info "Setting up staging certificates with Let's Encrypt staging environment"
        "$SCRIPT_DIR/setup-letsencrypt.sh" \
            --domains "$STAGING_DOMAINS" \
            --email "$EMAIL" \
            --staging
    else
        info "Setting up production certificates with Let's Encrypt"
        "$SCRIPT_DIR/setup-letsencrypt.sh" \
            --domains "$DOMAINS" \
            --email "$EMAIL"
    fi
    
    success "Production certificates setup completed"
}

# Test SSL configuration
test_ssl_config() {
    log "Testing SSL configuration..."
    
    # Test nginx configuration syntax
    if docker run --rm -v "$PROJECT_ROOT/nginx/nginx.conf:/etc/nginx/nginx.conf:ro" \
                        -v "$PROJECT_ROOT/nginx/conf.d:/etc/nginx/conf.d:ro" \
                        nginx:alpine nginx -t; then
        success "NGINX configuration is valid"
    else
        error "NGINX configuration has errors"
        return 1
    fi
    
    # Test certificate files exist
    local cert_files=(
        "$SCRIPT_DIR/certs/cert.pem"
        "$SCRIPT_DIR/private/key.pem"
    )
    
    for cert_file in "${cert_files[@]}"; do
        if [ ! -f "$cert_file" ]; then
            error "Certificate file not found: $cert_file"
            return 1
        fi
    done
    
    # Test certificate validity
    if openssl x509 -in "$SCRIPT_DIR/certs/cert.pem" -noout -checkend 86400; then
        success "SSL certificates are valid"
    else
        warn "SSL certificates will expire within 24 hours"
    fi
}

# Show certificate information
show_certificate_info() {
    log "Certificate Information:"
    echo ""
    
    local cert_file="$SCRIPT_DIR/certs/cert.pem"
    
    if [ -f "$cert_file" ]; then
        echo "Certificate Details:"
        openssl x509 -in "$cert_file" -text -noout | grep -A 1 "Subject:" || true
        echo ""
        echo "Validity Period:"
        openssl x509 -in "$cert_file" -noout -dates || true
        echo ""
        echo "Subject Alternative Names:"
        openssl x509 -in "$cert_file" -text -noout | grep -A 1 "Subject Alternative Name" || true
        echo ""
        
        # Check expiration
        local expiry_date
        expiry_date=$(openssl x509 -in "$cert_file" -noout -enddate | cut -d= -f2)
        local expiry_epoch
        expiry_epoch=$(date -d "$expiry_date" +%s 2>/dev/null || echo "0")
        local current_epoch
        current_epoch=$(date +%s)
        local days_to_expiry
        days_to_expiry=$(( (expiry_epoch - current_epoch) / 86400 ))
        
        if [ $days_to_expiry -lt 0 ]; then
            error "Certificate has expired"
        elif [ $days_to_expiry -lt 30 ]; then
            warn "Certificate expires in $days_to_expiry days - renewal recommended"
        else
            success "Certificate is valid for $days_to_expiry days"
        fi
    else
        warn "No certificate found at $cert_file"
    fi
}

# Backup current certificates
backup_certificates() {
    log "Creating certificate backup..."
    
    local backup_dir="$SCRIPT_DIR/backup/$(date +%Y%m%d_%H%M%S)"
    mkdir -p "$backup_dir"
    
    if [ -d "$SCRIPT_DIR/certs" ] && [ "$(ls -A "$SCRIPT_DIR/certs")" ]; then
        cp -r "$SCRIPT_DIR/certs" "$backup_dir/"
    fi
    
    if [ -d "$SCRIPT_DIR/private" ] && [ "$(ls -A "$SCRIPT_DIR/private")" ]; then
        cp -r "$SCRIPT_DIR/private" "$backup_dir/"
    fi
    
    success "Certificates backed up to: $backup_dir"
}

# Restart services
restart_services() {
    log "Restarting SSL-dependent services..."
    
    cd "$PROJECT_ROOT"
    
    if [ -f "docker-compose.yml" ]; then
        if docker-compose ps | grep -q "Up"; then
            log "Reloading NGINX configuration..."
            if docker-compose exec nginx nginx -s reload 2>/dev/null; then
                success "NGINX reloaded successfully"
            else
                warn "NGINX reload failed, attempting restart..."
                docker-compose restart nginx
            fi
        else
            info "Docker services are not running"
        fi
    else
        info "docker-compose.yml not found, skipping service restart"
    fi
}

# Monitor certificate expiration
monitor_certificates() {
    log "Setting up certificate monitoring..."
    
    cat > "$SCRIPT_DIR/check-expiry.sh" << 'EOF'
#!/bin/bash
# Certificate expiry monitoring script

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERT_FILE="$SCRIPT_DIR/certs/cert.pem"
ALERT_DAYS=30

if [ ! -f "$CERT_FILE" ]; then
    echo "Certificate file not found: $CERT_FILE"
    exit 1
fi

expiry_date=$(openssl x509 -in "$CERT_FILE" -noout -enddate | cut -d= -f2)
expiry_epoch=$(date -d "$expiry_date" +%s)
current_epoch=$(date +%s)
days_to_expiry=$(( (expiry_epoch - current_epoch) / 86400 ))

if [ $days_to_expiry -le 0 ]; then
    echo "CRITICAL: SSL certificate has expired!"
    exit 2
elif [ $days_to_expiry -le $ALERT_DAYS ]; then
    echo "WARNING: SSL certificate expires in $days_to_expiry days"
    exit 1
else
    echo "OK: SSL certificate is valid for $days_to_expiry days"
    exit 0
fi
EOF
    
    chmod +x "$SCRIPT_DIR/check-expiry.sh"
    
    # Add cron job for monitoring
    local cron_job="0 6 * * * $SCRIPT_DIR/check-expiry.sh >> /var/log/ssl-monitor.log 2>&1"
    
    if ! crontab -l 2>/dev/null | grep -q "$SCRIPT_DIR/check-expiry.sh"; then
        (crontab -l 2>/dev/null; echo "$cron_job") | crontab -
        success "Certificate monitoring cron job added"
    else
        info "Certificate monitoring cron job already exists"
    fi
}

# Show usage information
usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  init                 Initialize SSL setup (first-time setup)"
    echo "  dev                  Generate self-signed certificates for development"
    echo "  staging              Setup staging environment with Let's Encrypt staging"
    echo "  production           Setup production environment with Let's Encrypt"
    echo "  renew                Renew existing certificates"
    echo "  test                 Test SSL configuration"
    echo "  info                 Show certificate information"
    echo "  backup               Create certificate backup"
    echo "  monitor              Setup certificate monitoring"
    echo "  restart              Restart SSL-dependent services"
    echo ""
    echo "Options:"
    echo "  --domains DOMAINS    Comma-separated list of domains"
    echo "  --email EMAIL        Email for Let's Encrypt registration"
    echo "  --environment ENV    Environment (development/staging/production)"
    echo "  --webroot PATH       Webroot path for ACME challenge"
    echo "  -h, --help           Show this help message"
    echo ""
    echo "Environment Variables:"
    echo "  DOMAINS              Comma-separated list of production domains"
    echo "  STAGING_DOMAINS      Comma-separated list of staging domains"
    echo "  EMAIL                Email address for Let's Encrypt"
    echo "  ENVIRONMENT          deployment environment"
    echo "  WEBROOT_PATH         Webroot path for ACME challenge"
    echo ""
    echo "Examples:"
    echo "  $0 init --environment development"
    echo "  $0 staging --email admin@olgulve.no"
    echo "  $0 production --domains app.olgulve.no,api.olgulve.no --email admin@olgulve.no"
    echo "  $0 renew"
    echo "  $0 test"
}

# Parse command line arguments
COMMAND=""
while [[ $# -gt 0 ]]; do
    case $1 in
        init|dev|staging|production|renew|test|info|backup|monitor|restart)
            COMMAND="$1"
            shift
            ;;
        --domains)
            DOMAINS="$2"
            shift 2
            ;;
        --email)
            EMAIL="$2"
            shift 2
            ;;
        --environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        --webroot)
            WEBROOT_PATH="$2"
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

# Main execution function
main() {
    show_banner
    
    case "$COMMAND" in
        init)
            log "Initializing SSL setup for $ENVIRONMENT environment"
            check_prerequisites
            setup_directories
            
            case "$ENVIRONMENT" in
                development)
                    generate_dev_certificates
                    ;;
                staging)
                    ENVIRONMENT="staging"
                    DOMAINS="$STAGING_DOMAINS"
                    setup_production_certificates
                    ;;
                production)
                    setup_production_certificates
                    ;;
                *)
                    error "Unknown environment: $ENVIRONMENT"
                    exit 1
                    ;;
            esac
            
            test_ssl_config
            monitor_certificates
            ;;
        dev)
            log "Setting up development SSL certificates"
            check_prerequisites
            setup_directories
            generate_dev_certificates
            test_ssl_config
            ;;
        staging)
            log "Setting up staging SSL certificates"
            ENVIRONMENT="staging"
            DOMAINS="$STAGING_DOMAINS"
            check_prerequisites
            setup_directories
            setup_production_certificates
            test_ssl_config
            monitor_certificates
            ;;
        production)
            log "Setting up production SSL certificates"
            ENVIRONMENT="production"
            check_prerequisites
            setup_directories
            backup_certificates
            setup_production_certificates
            test_ssl_config
            monitor_certificates
            restart_services
            ;;
        renew)
            log "Renewing SSL certificates"
            check_prerequisites
            backup_certificates
            
            if [ -f "$SCRIPT_DIR/renew-certificates.sh" ]; then
                "$SCRIPT_DIR/renew-certificates.sh"
            else
                error "Renewal script not found. Please run 'init' or 'production' first."
                exit 1
            fi
            
            test_ssl_config
            restart_services
            ;;
        test)
            log "Testing SSL configuration"
            test_ssl_config
            ;;
        info)
            show_certificate_info
            ;;
        backup)
            backup_certificates
            ;;
        monitor)
            monitor_certificates
            ;;
        restart)
            restart_services
            ;;
        "")
            error "No command specified"
            usage
            exit 1
            ;;
        *)
            error "Unknown command: $COMMAND"
            usage
            exit 1
            ;;
    esac
    
    echo ""
    success "SSL management operation completed successfully!"
    echo ""
    
    case "$COMMAND" in
        init|staging|production)
            echo "Next steps:"
            echo "1. Ensure DNS records point to this server"
            echo "2. Start/restart your Docker services"
            echo "3. Test your SSL configuration: curl -I https://app.olgulve.no"
            echo "4. Check SSL rating: https://www.ssllabs.com/ssltest/"
            echo ""
            echo "Certificate files are located at:"
            echo "  Certificates: $SCRIPT_DIR/certs/"
            echo "  Private keys: $SCRIPT_DIR/private/"
            ;;
    esac
}

# Run main function
main "$@"