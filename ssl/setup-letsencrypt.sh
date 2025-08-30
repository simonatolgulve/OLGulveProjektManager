#!/bin/bash
set -euo pipefail

# Let's Encrypt SSL Setup Script for OLGulve Project Manager
# Supports both app.olgulve.no and api.olgulve.no domains

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
NGINX_CONF_DIR="$PROJECT_ROOT/nginx"
SSL_DIR="$SCRIPT_DIR"
CERTS_DIR="$SSL_DIR/certs"
PRIVATE_DIR="$SSL_DIR/private"

# Default configuration
DOMAINS="${DOMAINS:-app.olgulve.no,api.olgulve.no}"
EMAIL="${EMAIL:-admin@olgulve.no}"
STAGING="${STAGING:-false}"
WEBROOT_PATH="${WEBROOT_PATH:-/var/www/certbot}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-olgulve}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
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

# Check if running as root
check_root() {
    if [[ $EUID -eq 0 ]]; then
        error "This script should not be run as root. Please run as a regular user with sudo access."
        exit 1
    fi
}

# Check if required tools are installed
check_dependencies() {
    log "Checking dependencies..."
    
    local missing_deps=()
    
    # Check for Docker and Docker Compose
    if ! command -v docker &> /dev/null; then
        missing_deps+=("docker")
    fi
    
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        missing_deps+=("docker-compose")
    fi
    
    # Check for certbot
    if ! command -v certbot &> /dev/null; then
        missing_deps+=("certbot")
    fi
    
    if [ ${#missing_deps[@]} -ne 0 ]; then
        error "Missing required dependencies: ${missing_deps[*]}"
        echo ""
        echo "Please install the missing dependencies:"
        echo "  Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y ${missing_deps[*]}"
        echo "  CentOS/RHEL: sudo yum install -y ${missing_deps[*]}"
        echo ""
        echo "For Docker installation, visit: https://docs.docker.com/get-docker/"
        exit 1
    fi
    
    success "All dependencies are installed"
}

# Create necessary directories
setup_directories() {
    log "Setting up directories..."
    
    # Create SSL directories
    mkdir -p "$CERTS_DIR"
    mkdir -p "$PRIVATE_DIR"
    mkdir -p "$WEBROOT_PATH"
    
    # Set secure permissions
    chmod 755 "$CERTS_DIR"
    chmod 700 "$PRIVATE_DIR"
    chmod 755 "$WEBROOT_PATH"
    
    success "Directories created and secured"
}

# Create initial nginx configuration for ACME challenge
create_initial_nginx_config() {
    log "Creating initial NGINX configuration for ACME challenge..."
    
    local temp_config="$NGINX_CONF_DIR/conf.d/letsencrypt-temp.conf"
    
    cat > "$temp_config" << EOF
# Temporary configuration for Let's Encrypt ACME challenge
server {
    listen 80;
    server_name app.olgulve.no api.olgulve.no;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
    }
    
    # Health check
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
    
    # Redirect all other traffic to HTTPS (after certificate is obtained)
    location / {
        return 301 https://\$host\$request_uri;
    }
}
EOF
    
    success "Initial NGINX configuration created: $temp_config"
}

# Start nginx container for certificate validation
start_nginx_for_validation() {
    log "Starting NGINX container for certificate validation..."
    
    # Create a temporary docker-compose for nginx
    cat > "$PROJECT_ROOT/docker-compose.ssl-temp.yml" << EOF
version: '3.8'
services:
  nginx-temp:
    image: nginx:alpine
    container_name: ${COMPOSE_PROJECT}-nginx-temp
    ports:
      - "80:80"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - $WEBROOT_PATH:/var/www/certbot:ro
    restart: unless-stopped
    networks:
      - olgulve-network

networks:
  olgulve-network:
    external: true
EOF

    # Start the temporary nginx
    cd "$PROJECT_ROOT"
    docker-compose -f docker-compose.ssl-temp.yml up -d nginx-temp
    
    # Wait for nginx to be ready
    sleep 5
    
    success "NGINX container started for validation"
}

# Stop temporary nginx
stop_temp_nginx() {
    log "Stopping temporary NGINX container..."
    
    cd "$PROJECT_ROOT"
    if [ -f "docker-compose.ssl-temp.yml" ]; then
        docker-compose -f docker-compose.ssl-temp.yml down
        rm -f docker-compose.ssl-temp.yml
    fi
    
    success "Temporary NGINX container stopped"
}

# Obtain Let's Encrypt certificates
obtain_certificates() {
    log "Obtaining Let's Encrypt certificates..."
    
    local domain_args=""
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain_args="$domain_args -d $(echo "$domain" | xargs)"
    done
    
    local certbot_args="--webroot -w $WEBROOT_PATH"
    
    # Use staging environment if requested
    if [ "$STAGING" = "true" ]; then
        warn "Using Let's Encrypt staging environment"
        certbot_args="$certbot_args --staging"
    fi
    
    log "Requesting certificates for domains: $DOMAINS"
    
    # Request certificates
    sudo certbot certonly \
        $certbot_args \
        $domain_args \
        --email "$EMAIL" \
        --agree-tos \
        --no-eff-email \
        --non-interactive \
        --expand
    
    if [ $? -eq 0 ]; then
        success "Certificates obtained successfully"
        copy_certificates
    else
        error "Failed to obtain certificates"
        stop_temp_nginx
        exit 1
    fi
}

# Copy certificates to our SSL directory
copy_certificates() {
    log "Copying certificates to project SSL directory..."
    
    # Get the primary domain (first one in the list)
    local primary_domain
    primary_domain=$(echo "$DOMAINS" | cut -d',' -f1 | xargs)
    
    local le_cert_dir="/etc/letsencrypt/live/$primary_domain"
    
    # Copy certificates
    sudo cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/cert.pem"
    sudo cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/key.pem"
    
    # Fix ownership and permissions
    sudo chown "$(whoami):$(whoami)" "$CERTS_DIR/cert.pem" "$PRIVATE_DIR/key.pem"
    chmod 644 "$CERTS_DIR/cert.pem"
    chmod 600 "$PRIVATE_DIR/key.pem"
    
    # Create domain-specific copies
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        sudo cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/${domain}.pem"
        sudo cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/${domain}.key"
        sudo chown "$(whoami):$(whoami)" "$CERTS_DIR/${domain}.pem" "$PRIVATE_DIR/${domain}.key"
        chmod 644 "$CERTS_DIR/${domain}.pem"
        chmod 600 "$PRIVATE_DIR/${domain}.key"
    done
    
    success "Certificates copied to project directory"
}

# Create production nginx configuration
create_production_nginx_config() {
    log "Creating production NGINX configuration..."
    
    local prod_config="$NGINX_CONF_DIR/conf.d/ssl-production.conf"
    
    cat > "$prod_config" << EOF
# Production SSL Configuration for OLGulve Project Manager

# HTTP to HTTPS redirect
server {
    listen 80;
    server_name app.olgulve.no api.olgulve.no;
    
    # ACME challenge location for renewals
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
    }
    
    # Health check endpoint (allow for Docker health checks)
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
    
    # Redirect all other traffic to HTTPS
    location / {
        return 301 https://\$host\$request_uri;
    }
}

# Main application server (app.olgulve.no)
server {
    listen 443 ssl http2;
    server_name app.olgulve.no;
    
    # SSL Configuration
    ssl_certificate /etc/nginx/ssl/certs/app.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/app.olgulve.no.key;
    
    # Modern SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    
    # SSL session caching
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:10m;
    ssl_session_tickets off;
    
    # OCSP stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    ssl_trusted_certificate /etc/nginx/ssl/certs/app.olgulve.no.pem;
    resolver 8.8.8.8 8.8.4.4 valid=300s;
    resolver_timeout 5s;
    
    # Security headers
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://api.olgulve.no wss://api.olgulve.no; frame-ancestors 'none';" always;
    
    # Client body size for file uploads
    client_max_body_size 100M;
    client_body_buffer_size 1M;
    
    # Timeouts
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
    
    # Frontend application
    location / {
        proxy_pass http://web:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
    }
    
    # Static files caching
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot)\$ {
        proxy_pass http://web:3000;
        expires 30d;
        add_header Cache-Control "public, immutable";
        add_header Vary "Accept-Encoding";
    }
    
    # Deny access to hidden files
    location ~ /\. {
        deny all;
        access_log off;
        log_not_found off;
    }
}

# API server (api.olgulve.no)
server {
    listen 443 ssl http2;
    server_name api.olgulve.no;
    
    # SSL Configuration
    ssl_certificate /etc/nginx/ssl/certs/api.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/api.olgulve.no.key;
    
    # Modern SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    
    # SSL session caching
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:10m;
    ssl_session_tickets off;
    
    # OCSP stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    ssl_trusted_certificate /etc/nginx/ssl/certs/api.olgulve.no.pem;
    resolver 8.8.8.8 8.8.4.4 valid=300s;
    resolver_timeout 5s;
    
    # Security headers
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    
    # Rate limiting zones
    limit_req_zone \$binary_remote_addr zone=api_limit:10m rate=10r/s;
    limit_req_zone \$binary_remote_addr zone=auth_limit:10m rate=1r/s;
    limit_conn_zone \$binary_remote_addr zone=addr:10m;
    
    # Client body size for file uploads
    client_max_body_size 100M;
    client_body_buffer_size 1M;
    
    # Timeouts
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
    
    # API endpoints
    location / {
        limit_req zone=api_limit burst=20 nodelay;
        limit_conn addr 10;
        
        proxy_pass http://api:3333;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        
        # CORS headers for API
        add_header 'Access-Control-Allow-Origin' 'https://app.olgulve.no' always;
        add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;
        add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization' always;
        add_header 'Access-Control-Expose-Headers' 'Content-Length,Content-Range' always;
        add_header 'Access-Control-Allow-Credentials' 'true' always;
        add_header 'Vary' 'Origin' always;
        
        # Handle preflight requests
        if (\$request_method = 'OPTIONS') {
            add_header 'Access-Control-Allow-Origin' 'https://app.olgulve.no' always;
            add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;
            add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization' always;
            add_header 'Access-Control-Max-Age' 1728000;
            add_header 'Content-Type' 'text/plain; charset=utf-8';
            add_header 'Content-Length' 0;
            return 204;
        }
    }
    
    # Auth endpoints with stricter rate limiting
    location /auth {
        limit_req zone=auth_limit burst=2 nodelay;
        limit_conn addr 5;
        
        proxy_pass http://api:3333;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
    }
    
    # Deny access to hidden files
    location ~ /\. {
        deny all;
        access_log off;
        log_not_found off;
    }
}
EOF
    
    success "Production NGINX configuration created: $prod_config"
}

# Setup auto-renewal
setup_auto_renewal() {
    log "Setting up automatic certificate renewal..."
    
    local renewal_script="$SSL_DIR/renew-certificates.sh"
    
    cat > "$renewal_script" << EOF
#!/bin/bash
# Auto-renewal script for Let's Encrypt certificates

set -euo pipefail

SCRIPT_DIR="\$(cd "\$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="\$(dirname "\$SCRIPT_DIR")"
CERTS_DIR="\$SCRIPT_DIR/certs"
PRIVATE_DIR="\$SCRIPT_DIR/private"
WEBROOT_PATH="$WEBROOT_PATH"
DOMAINS="$DOMAINS"

log() {
    echo "[\$(date +'%Y-%m-%d %H:%M:%S')] \$1" | tee -a /var/log/letsencrypt-renewal.log
}

# Function to copy certificates after renewal
copy_renewed_certificates() {
    local primary_domain
    primary_domain=\$(echo "\$DOMAINS" | cut -d',' -f1 | xargs)
    local le_cert_dir="/etc/letsencrypt/live/\$primary_domain"
    
    log "Copying renewed certificates..."
    
    # Copy main certificates
    cp "\$le_cert_dir/fullchain.pem" "\$CERTS_DIR/cert.pem"
    cp "\$le_cert_dir/privkey.pem" "\$PRIVATE_DIR/key.pem"
    
    # Fix permissions
    chown $(whoami):$(whoami) "\$CERTS_DIR/cert.pem" "\$PRIVATE_DIR/key.pem"
    chmod 644 "\$CERTS_DIR/cert.pem"
    chmod 600 "\$PRIVATE_DIR/key.pem"
    
    # Copy domain-specific certificates
    IFS=',' read -ra DOMAIN_ARRAY <<< "\$DOMAINS"
    for domain in "\${DOMAIN_ARRAY[@]}"; do
        domain=\$(echo "\$domain" | xargs)
        cp "\$le_cert_dir/fullchain.pem" "\$CERTS_DIR/\${domain}.pem"
        cp "\$le_cert_dir/privkey.pem" "\$PRIVATE_DIR/\${domain}.key"
        chown $(whoami):$(whoami) "\$CERTS_DIR/\${domain}.pem" "\$PRIVATE_DIR/\${domain}.key"
        chmod 644 "\$CERTS_DIR/\${domain}.pem"
        chmod 600 "\$PRIVATE_DIR/\${domain}.key"
    done
    
    log "Certificates copied successfully"
}

# Function to reload nginx
reload_nginx() {
    log "Reloading NGINX..."
    
    cd "\$PROJECT_ROOT"
    
    # Check if nginx container is running
    if docker-compose ps nginx | grep -q "Up"; then
        docker-compose exec nginx nginx -s reload
        log "NGINX reloaded successfully"
    else
        log "NGINX container is not running, skipping reload"
    fi
}

# Main renewal process
log "Starting certificate renewal process..."

# Renew certificates
if certbot renew --webroot -w "\$WEBROOT_PATH" --quiet; then
    log "Certificates renewed successfully"
    copy_renewed_certificates
    reload_nginx
    log "Certificate renewal completed successfully"
else
    log "Certificate renewal failed"
    exit 1
fi
EOF
    
    chmod +x "$renewal_script"
    
    # Create log file
    sudo touch /var/log/letsencrypt-renewal.log
    sudo chown "$(whoami):$(whoami)" /var/log/letsencrypt-renewal.log
    
    # Add cron job
    local cron_job="0 2 * * * $renewal_script >> /var/log/letsencrypt-renewal.log 2>&1"
    
    # Check if cron job already exists
    if ! crontab -l 2>/dev/null | grep -q "$renewal_script"; then
        (crontab -l 2>/dev/null; echo "$cron_job") | crontab -
        success "Auto-renewal cron job added"
    else
        warn "Auto-renewal cron job already exists"
    fi
    
    success "Auto-renewal setup completed"
}

# Cleanup temporary configurations
cleanup() {
    log "Cleaning up temporary configurations..."
    
    # Remove temporary nginx config
    local temp_config="$NGINX_CONF_DIR/conf.d/letsencrypt-temp.conf"
    if [ -f "$temp_config" ]; then
        rm -f "$temp_config"
    fi
    
    stop_temp_nginx
    
    success "Cleanup completed"
}

# Show usage information
usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --domains DOMAINS       Comma-separated list of domains (default: app.olgulve.no,api.olgulve.no)"
    echo "  --email EMAIL          Email for Let's Encrypt (default: admin@olgulve.no)"
    echo "  --staging              Use Let's Encrypt staging environment"
    echo "  --webroot PATH         Webroot path for ACME challenge (default: /var/www/certbot)"
    echo "  --project PROJECT      Docker Compose project name (default: olgulve)"
    echo "  -h, --help             Show this help message"
    echo ""
    echo "Environment variables:"
    echo "  DOMAINS                Comma-separated list of domains"
    echo "  EMAIL                  Email address for Let's Encrypt"
    echo "  STAGING                Set to 'true' to use staging environment"
    echo "  WEBROOT_PATH           Webroot path for ACME challenge"
    echo "  COMPOSE_PROJECT        Docker Compose project name"
    echo ""
    echo "Examples:"
    echo "  $0 --email admin@olgulve.no"
    echo "  $0 --domains app.olgulve.no,api.olgulve.no --staging"
    echo "  STAGING=true $0 --email test@olgulve.no"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --domains)
            DOMAINS="$2"
            shift 2
            ;;
        --email)
            EMAIL="$2"
            shift 2
            ;;
        --staging)
            STAGING="true"
            shift
            ;;
        --webroot)
            WEBROOT_PATH="$2"
            shift 2
            ;;
        --project)
            COMPOSE_PROJECT="$2"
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
    log "Let's Encrypt SSL Setup for OLGulve Project Manager"
    log "Domains: $DOMAINS"
    log "Email: $EMAIL"
    log "Staging: $STAGING"
    log "Webroot: $WEBROOT_PATH"
    
    # Trap to ensure cleanup on exit
    trap cleanup EXIT
    
    check_root
    check_dependencies
    setup_directories
    create_initial_nginx_config
    start_nginx_for_validation
    obtain_certificates
    create_production_nginx_config
    setup_auto_renewal
    
    success "Let's Encrypt SSL setup completed successfully!"
    echo ""
    echo "Next steps:"
    echo "1. Update your DNS records to point to this server"
    echo "2. Replace the temporary nginx config with the production config"
    echo "3. Restart your Docker containers: docker-compose down && docker-compose up -d"
    echo "4. Test your SSL configuration: https://www.ssllabs.com/ssltest/"
    echo ""
    echo "Certificate files are located in:"
    echo "  Certificates: $CERTS_DIR"
    echo "  Private keys: $PRIVATE_DIR"
    echo ""
    echo "Auto-renewal is configured to run daily at 2 AM"
    echo "Renewal logs: /var/log/letsencrypt-renewal.log"
}

# Run main function
main "$@"