#!/bin/bash
set -euo pipefail

# REAL Let's Encrypt SSL Setup Script for Production
# This script sets up REAL SSL certificates for OLGulve Project Manager
# Domains: app.olgulve.no and api.olgulve.no

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
NGINX_CONF_DIR="$PROJECT_ROOT/nginx"
SSL_DIR="$SCRIPT_DIR"
CERTS_DIR="$SSL_DIR/certs"
PRIVATE_DIR="$SSL_DIR/private"

# Production configuration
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

# Pre-flight checks
pre_flight_checks() {
    log "Running pre-flight checks..."
    
    # Check if running as root
    if [[ $EUID -eq 0 ]]; then
        error "This script should not be run as root. Please run as a regular user with sudo access."
        exit 1
    fi
    
    # Check sudo access
    if ! sudo -n true 2>/dev/null; then
        error "This script requires sudo access. Please run: sudo -v"
        exit 1
    fi
    
    # Check DNS resolution for domains
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        if ! nslookup "$domain" > /dev/null 2>&1; then
            error "DNS resolution failed for $domain. Please check your DNS configuration."
            exit 1
        fi
    done
    
    success "Pre-flight checks passed"
}

# Check if required tools are installed
check_dependencies() {
    log "Checking dependencies..."
    
    local missing_deps=()
    
    # Check for Docker and Docker Compose
    if ! command -v docker &> /dev/null; then
        missing_deps+=("docker.io")
    fi
    
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        missing_deps+=("docker-compose")
    fi
    
    # Check for certbot
    if ! command -v certbot &> /dev/null; then
        missing_deps+=("certbot")
    fi
    
    # Check for snapd (for certbot installation)
    if ! command -v snap &> /dev/null; then
        missing_deps+=("snapd")
    fi
    
    if [ ${#missing_deps[@]} -ne 0 ]; then
        error "Missing required dependencies: ${missing_deps[*]}"
        echo ""
        echo "Installing missing dependencies..."
        sudo apt-get update
        sudo apt-get install -y "${missing_deps[@]}"
        
        # Install certbot via snap if not available
        if ! command -v certbot &> /dev/null; then
            log "Installing certbot via snap..."
            sudo snap install core; sudo snap refresh core
            sudo snap install --classic certbot
            sudo ln -sf /snap/bin/certbot /usr/bin/certbot
        fi
    fi
    
    success "All dependencies are installed"
}

# Create necessary directories with proper permissions
setup_directories() {
    log "Setting up directories..."
    
    # Create SSL directories
    mkdir -p "$CERTS_DIR"
    mkdir -p "$PRIVATE_DIR"
    mkdir -p "$WEBROOT_PATH"
    mkdir -p "$NGINX_CONF_DIR/sites-available"
    mkdir -p "$NGINX_CONF_DIR/conf.d"
    
    # Set secure permissions
    chmod 755 "$CERTS_DIR"
    chmod 700 "$PRIVATE_DIR" 
    chmod 755 "$WEBROOT_PATH"
    
    # Create webroot for each domain
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        sudo mkdir -p "$WEBROOT_PATH/$domain"
        sudo chown -R www-data:www-data "$WEBROOT_PATH/$domain" 2>/dev/null || true
    done
    
    success "Directories created and secured"
}

# Backup existing certificates
backup_existing_certs() {
    log "Backing up existing certificates..."
    
    local backup_dir="$SSL_DIR/backup-$(date +%Y%m%d-%H%M%S)"
    
    if [ -f "$CERTS_DIR/cert.pem" ] || [ -f "$PRIVATE_DIR/key.pem" ]; then
        mkdir -p "$backup_dir"
        cp -r "$CERTS_DIR"/* "$backup_dir/" 2>/dev/null || true
        cp -r "$PRIVATE_DIR"/* "$backup_dir/" 2>/dev/null || true
        success "Existing certificates backed up to $backup_dir"
    else
        log "No existing certificates to backup"
    fi
}

# Create NGINX configuration for ACME challenge
create_acme_nginx_config() {
    log "Creating NGINX configuration for ACME challenge..."
    
    local acme_config="$NGINX_CONF_DIR/sites-available/acme-challenge.conf"
    
    cat > "$acme_config" << EOF
# ACME Challenge Configuration for Let's Encrypt
server {
    listen 80;
    server_name $DOMAINS;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
        try_files \$uri =404;
    }
    
    # Health check for monitoring
    location /health {
        access_log off;
        return 200 "healthy\\n";
        add_header Content-Type text/plain;
    }
    
    # Temporary: allow all traffic during certificate acquisition
    location / {
        root $WEBROOT_PATH;
        index index.html;
        try_files \$uri \$uri/ =404;
    }
}
EOF
    
    success "ACME NGINX configuration created: $acme_config"
}

# Create production SSL NGINX configuration
create_production_ssl_config() {
    log "Creating production SSL NGINX configuration..."
    
    local ssl_config="$NGINX_CONF_DIR/sites-available/olgulve-ssl.conf"
    
    cat > "$ssl_config" << EOF
# Production SSL Configuration for OLGulve Project Manager
# Generated by setup-letsencrypt-real.sh on $(date)

# Rate limiting zones
limit_req_zone \$binary_remote_addr zone=api_limit:10m rate=10r/s;
limit_req_zone \$binary_remote_addr zone=auth_limit:10m rate=1r/s;
limit_conn_zone \$binary_remote_addr zone=addr:10m;

# HTTP to HTTPS redirect for all domains
server {
    listen 80;
    server_name app.olgulve.no api.olgulve.no;
    
    # ACME challenge location for certificate renewals
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
        try_files \$uri =404;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\\n";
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
    
    # SSL Certificate Configuration
    ssl_certificate /etc/nginx/ssl/certs/app.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/app.olgulve.no.key;
    ssl_trusted_certificate /etc/nginx/ssl/certs/app.olgulve.no.pem;
    
    # Modern SSL Security Configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_ecdh_curve secp384r1;
    
    # SSL Performance Optimization
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:10m;
    ssl_session_tickets off;
    
    # OCSP Stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    resolver 8.8.8.8 8.8.4.4 1.1.1.1 valid=300s;
    resolver_timeout 5s;
    
    # Security Headers (HSTS and more)
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), interest-cohort=()" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https: blob:; connect-src 'self' https://api.olgulve.no wss://api.olgulve.no; frame-ancestors 'none'; base-uri 'self'; form-action 'self';" always;
    
    # Client Configuration
    client_max_body_size 100M;
    client_body_buffer_size 1M;
    client_body_timeout 60s;
    client_header_timeout 60s;
    
    # Proxy Timeouts
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;
    proxy_buffering on;
    proxy_buffer_size 128k;
    proxy_buffers 4 256k;
    proxy_busy_buffers_size 256k;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
        try_files \$uri =404;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\\n";
        add_header Content-Type text/plain;
    }
    
    # Frontend application proxy
    location / {
        proxy_pass http://web:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_cache_bypass \$http_upgrade;
        
        # WebSocket support
        proxy_set_header Sec-WebSocket-Extensions \$http_sec_websocket_extensions;
        proxy_set_header Sec-WebSocket-Key \$http_sec_websocket_key;
        proxy_set_header Sec-WebSocket-Version \$http_sec_websocket_version;
    }
    
    # Static assets with aggressive caching
    location ~* \\.(jpg|jpeg|png|gif|ico|svg|webp|css|js|woff|woff2|ttf|eot|otf)\$ {
        proxy_pass http://web:3000;
        expires 1y;
        add_header Cache-Control "public, immutable";
        add_header Vary "Accept-Encoding";
        access_log off;
    }
    
    # Next.js specific optimizations
    location /_next/static/ {
        proxy_pass http://web:3000;
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }
    
    # API proxy for frontend requests
    location /api/ {
        proxy_pass http://web:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    
    # Security: Deny access to sensitive files
    location ~ /\\. {
        deny all;
        access_log off;
        log_not_found off;
    }
    
    location ~ \\.(env|config|ini|log|bak|backup|old|tmp|temp)\$ {
        deny all;
        access_log off;
        log_not_found off;
    }
}

# API server (api.olgulve.no)
server {
    listen 443 ssl http2;
    server_name api.olgulve.no;
    
    # SSL Certificate Configuration
    ssl_certificate /etc/nginx/ssl/certs/api.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/api.olgulve.no.key;
    ssl_trusted_certificate /etc/nginx/ssl/certs/api.olgulve.no.pem;
    
    # Modern SSL Security Configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_ecdh_curve secp384r1;
    
    # SSL Performance Optimization
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:10m;
    ssl_session_tickets off;
    
    # OCSP Stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    resolver 8.8.8.8 8.8.4.4 1.1.1.1 valid=300s;
    resolver_timeout 5s;
    
    # Security Headers for API
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), interest-cohort=()" always;
    
    # API-specific client configuration
    client_max_body_size 100M;
    client_body_buffer_size 1M;
    client_body_timeout 60s;
    client_header_timeout 60s;
    
    # Proxy timeouts for API
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
    proxy_read_timeout 300s; # Longer read timeout for API operations
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root $WEBROOT_PATH;
        try_files \$uri =404;
    }
    
    # API health check endpoint
    location /health {
        access_log off;
        return 200 "api-healthy\\n";
        add_header Content-Type text/plain;
    }
    
    # Authentication endpoints with strict rate limiting
    location ~ ^/auth/ {
        limit_req zone=auth_limit burst=2 nodelay;
        limit_conn addr 5;
        
        proxy_pass http://api:3333;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        
        # CORS headers
        add_header 'Access-Control-Allow-Origin' 'https://app.olgulve.no' always;
        add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;
        add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization,X-CSRF-Token' always;
        add_header 'Access-Control-Allow-Credentials' 'true' always;
    }
    
    # Main API endpoints with rate limiting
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
        proxy_set_header X-Forwarded-Port \$server_port;
        
        # CORS headers
        add_header 'Access-Control-Allow-Origin' 'https://app.olgulve.no' always;
        add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;
        add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization,X-CSRF-Token' always;
        add_header 'Access-Control-Expose-Headers' 'Content-Length,Content-Range,X-Total-Count' always;
        add_header 'Access-Control-Allow-Credentials' 'true' always;
        add_header 'Vary' 'Origin' always;
        
        # Handle preflight requests
        if (\$request_method = 'OPTIONS') {
            add_header 'Access-Control-Allow-Origin' 'https://app.olgulve.no' always;
            add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;
            add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization,X-CSRF-Token' always;
            add_header 'Access-Control-Max-Age' 1728000;
            add_header 'Content-Type' 'text/plain; charset=utf-8';
            add_header 'Content-Length' 0;
            return 204;
        }
    }
    
    # Security: Deny access to sensitive files
    location ~ /\\. {
        deny all;
        access_log off;
        log_not_found off;
    }
    
    location ~ \\.(env|config|ini|log|bak|backup|old|tmp|temp)\$ {
        deny all;
        access_log off;
        log_not_found off;
    }
}
EOF
    
    success "Production SSL configuration created: $ssl_config"
}

# Start temporary NGINX container for certificate validation
start_validation_nginx() {
    log "Starting NGINX container for certificate validation..."
    
    # Ensure network exists
    docker network create olgulve-network 2>/dev/null || true
    
    # Stop any existing nginx containers
    docker stop olgulve-nginx-temp 2>/dev/null || true
    docker rm olgulve-nginx-temp 2>/dev/null || true
    
    # Start temporary nginx for validation
    docker run -d \
        --name olgulve-nginx-temp \
        --network olgulve-network \
        -p 80:80 \
        -v "$NGINX_CONF_DIR/sites-available/acme-challenge.conf:/etc/nginx/conf.d/default.conf:ro" \
        -v "$WEBROOT_PATH:$WEBROOT_PATH:ro" \
        nginx:alpine
    
    # Wait for nginx to be ready
    sleep 5
    
    # Test if nginx is responding
    if ! curl -f http://localhost/health >/dev/null 2>&1; then
        error "NGINX validation container is not responding"
        docker logs olgulve-nginx-temp
        exit 1
    fi
    
    success "NGINX container started for validation"
}

# Stop temporary NGINX container
stop_validation_nginx() {
    log "Stopping temporary NGINX container..."
    
    docker stop olgulve-nginx-temp 2>/dev/null || true
    docker rm olgulve-nginx-temp 2>/dev/null || true
    
    success "Temporary NGINX container stopped"
}

# Obtain real Let's Encrypt certificates
obtain_real_certificates() {
    log "Obtaining REAL Let's Encrypt certificates..."
    
    # Prepare domain arguments
    local domain_args=""
    local primary_domain=""
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for i, domain in "${!DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        domain_args="$domain_args -d $domain"
        if [ $i -eq 0 ]; then
            primary_domain="$domain"
        fi
    done
    
    # Set certbot arguments
    local certbot_args="--webroot -w $WEBROOT_PATH"
    
    # Use staging environment if requested
    if [ "$STAGING" = "true" ]; then
        warn "Using Let's Encrypt STAGING environment (NOT for production)"
        certbot_args="$certbot_args --staging"
    else
        log "Using Let's Encrypt PRODUCTION environment"
    fi
    
    log "Requesting certificates for domains: $DOMAINS"
    log "Primary domain: $primary_domain"
    
    # Request certificates with enhanced options
    if sudo certbot certonly \
        $certbot_args \
        $domain_args \
        --email "$EMAIL" \
        --agree-tos \
        --no-eff-email \
        --non-interactive \
        --expand \
        --key-type ecdsa \
        --elliptic-curve secp256r1 \
        --must-staple \
        --force-renewal; then
        
        success "Certificates obtained successfully"
        copy_certificates "$primary_domain"
    else
        error "Failed to obtain certificates"
        stop_validation_nginx
        exit 1
    fi
}

# Copy certificates to project SSL directory
copy_certificates() {
    local primary_domain="$1"
    log "Copying certificates to project SSL directory..."
    
    local le_cert_dir="/etc/letsencrypt/live/$primary_domain"
    
    if [ ! -d "$le_cert_dir" ]; then
        error "Let's Encrypt certificate directory not found: $le_cert_dir"
        exit 1
    fi
    
    # Copy main certificates
    sudo cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/cert.pem"
    sudo cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/key.pem"
    
    # Copy domain-specific certificates
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        sudo cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/${domain}.pem"
        sudo cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/${domain}.key"
    done
    
    # Fix ownership and permissions
    sudo chown -R "$(whoami):$(whoami)" "$CERTS_DIR" "$PRIVATE_DIR"
    find "$CERTS_DIR" -type f -exec chmod 644 {} \;
    find "$PRIVATE_DIR" -type f -exec chmod 600 {} \;
    
    # Verify certificates
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        if openssl x509 -in "$CERTS_DIR/${domain}.pem" -text -noout | grep -q "$domain"; then
            success "Certificate for $domain verified"
        else
            error "Certificate verification failed for $domain"
            exit 1
        fi
    done
    
    success "Certificates copied and verified"
}

# Create Docker Compose SSL configuration
create_docker_compose_ssl() {
    log "Creating Docker Compose SSL configuration..."
    
    local docker_ssl_config="$PROJECT_ROOT/docker-compose.ssl.yml"
    
    cat > "$docker_ssl_config" << EOF
# Docker Compose SSL Configuration for OLGulve Project Manager
# Generated by setup-letsencrypt-real.sh on $(date)

version: '3.8'

services:
  nginx:
    image: nginx:alpine
    container_name: olgulve-nginx-ssl
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      # SSL certificates
      - ./ssl/certs:/etc/nginx/ssl/certs:ro
      - ./ssl/private:/etc/nginx/ssl/private:ro
      
      # NGINX configuration
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/sites-available/olgulve-ssl.conf:/etc/nginx/conf.d/default.conf:ro
      
      # ACME challenge webroot
      - $WEBROOT_PATH:/var/www/certbot:ro
      
      # Logs
      - ./nginx/logs:/var/log/nginx
    networks:
      - olgulve-network
    depends_on:
      - web
      - api
    healthcheck:
      test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
    labels:
      - "traefik.enable=false"

  # Certbot for certificate renewal
  certbot:
    image: certbot/certbot:latest
    container_name: olgulve-certbot
    volumes:
      - /etc/letsencrypt:/etc/letsencrypt
      - /var/lib/letsencrypt:/var/lib/letsencrypt
      - $WEBROOT_PATH:/var/www/certbot
    command: /bin/sh -c "trap exit TERM; while :; do certbot renew --webroot -w /var/www/certbot --quiet; sleep 12h & wait; done;"
    restart: unless-stopped
    labels:
      - "traefik.enable=false"

networks:
  olgulve-network:
    external: true

EOF
    
    success "Docker Compose SSL configuration created: $docker_ssl_config"
}

# Setup automated certificate renewal
setup_automated_renewal() {
    log "Setting up automated certificate renewal..."
    
    local renewal_script="$SSL_DIR/renew-certificates.sh"
    
    cat > "$renewal_script" << 'EOF'
#!/bin/bash
# Automated certificate renewal script for OLGulve Project Manager
# Generated by setup-letsencrypt-real.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
CERTS_DIR="$SCRIPT_DIR/certs"
PRIVATE_DIR="$SCRIPT_DIR/private"
WEBROOT_PATH="/var/www/certbot"
LOG_FILE="/var/log/letsencrypt-renewal.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error() {
    echo "[ERROR $(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

success() {
    echo "[SUCCESS $(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

# Function to copy renewed certificates
copy_renewed_certificates() {
    local domain="$1"
    local le_cert_dir="/etc/letsencrypt/live/$domain"
    
    log "Copying renewed certificates for $domain..."
    
    # Copy certificates
    cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/cert.pem"
    cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/key.pem"
    cp "$le_cert_dir/fullchain.pem" "$CERTS_DIR/${domain}.pem"
    cp "$le_cert_dir/privkey.pem" "$PRIVATE_DIR/${domain}.key"
    
    # Fix permissions
    chown -R $(whoami):$(whoami) "$CERTS_DIR" "$PRIVATE_DIR"
    find "$CERTS_DIR" -type f -exec chmod 644 {} \;
    find "$PRIVATE_DIR" -type f -exec chmod 600 {} \;
    
    success "Certificates copied for $domain"
}

# Function to reload nginx
reload_nginx() {
    log "Reloading NGINX..."
    
    cd "$PROJECT_ROOT"
    
    # Check if nginx container is running
    if docker-compose -f docker-compose.ssl.yml ps nginx | grep -q "Up"; then
        if docker-compose -f docker-compose.ssl.yml exec nginx nginx -t; then
            docker-compose -f docker-compose.ssl.yml exec nginx nginx -s reload
            success "NGINX reloaded successfully"
        else
            error "NGINX configuration test failed"
            return 1
        fi
    else
        error "NGINX container is not running"
        return 1
    fi
}

# Function to send notification
send_notification() {
    local status="$1"
    local message="$2"
    
    # Log the notification
    log "NOTIFICATION [$status]: $message"
    
    # Here you can add email/Slack/webhook notifications
    # Example: curl -X POST -H 'Content-type: application/json' --data "{\"text\":\"SSL Renewal $status: $message\"}" YOUR_WEBHOOK_URL
}

# Main renewal process
log "Starting certificate renewal process..."

# Try to renew certificates
if certbot renew --webroot -w "$WEBROOT_PATH" --deploy-hook "$0 deploy" --quiet; then
    success "Certificate renewal completed successfully"
    send_notification "SUCCESS" "All certificates renewed successfully"
else
    error "Certificate renewal failed"
    send_notification "FAILED" "Certificate renewal failed - manual intervention required"
    exit 1
fi
EOF
    
    chmod +x "$renewal_script"
    
    # Create log file
    sudo touch /var/log/letsencrypt-renewal.log
    sudo chown "$(whoami):$(whoami)" /var/log/letsencrypt-renewal.log
    
    # Add cron job for daily renewal check
    local cron_job="0 2 * * * $renewal_script >> /var/log/letsencrypt-renewal.log 2>&1"
    
    if ! crontab -l 2>/dev/null | grep -q "$renewal_script"; then
        (crontab -l 2>/dev/null; echo "$cron_job") | crontab -
        success "Automated renewal cron job added (daily at 2 AM)"
    else
        warn "Renewal cron job already exists"
    fi
    
    # Test renewal process (dry run)
    log "Testing renewal process (dry run)..."
    if sudo certbot renew --webroot -w "$WEBROOT_PATH" --dry-run; then
        success "Renewal test passed"
    else
        error "Renewal test failed"
        exit 1
    fi
    
    success "Automated renewal setup completed"
}

# Validate SSL configuration
validate_ssl_setup() {
    log "Validating SSL setup..."
    
    # Check certificate files
    local validation_errors=0
    
    IFS=',' read -ra DOMAIN_ARRAY <<< "$DOMAINS"
    for domain in "${DOMAIN_ARRAY[@]}"; do
        domain=$(echo "$domain" | xargs)
        
        # Check certificate file exists and is valid
        if [ -f "$CERTS_DIR/${domain}.pem" ]; then
            if openssl x509 -in "$CERTS_DIR/${domain}.pem" -text -noout | grep -q "$domain"; then
                success "Certificate for $domain is valid"
            else
                error "Certificate for $domain is invalid"
                ((validation_errors++))
            fi
        else
            error "Certificate file missing for $domain"
            ((validation_errors++))
        fi
        
        # Check private key file exists
        if [ -f "$PRIVATE_DIR/${domain}.key" ]; then
            success "Private key for $domain exists"
        else
            error "Private key missing for $domain"
            ((validation_errors++))
        fi
    done
    
    # Check certificate expiration
    local cert_expiry
    cert_expiry=$(openssl x509 -in "$CERTS_DIR/cert.pem" -noout -dates | grep "notAfter" | cut -d= -f2)
    log "Certificate expires: $cert_expiry"
    
    if [ $validation_errors -eq 0 ]; then
        success "SSL setup validation passed"
        return 0
    else
        error "SSL setup validation failed with $validation_errors errors"
        return 1
    fi
}

# Cleanup function
cleanup() {
    log "Cleaning up..."
    
    # Stop temporary nginx if running
    stop_validation_nginx 2>/dev/null || true
    
    # Remove temporary configurations
    rm -f "$NGINX_CONF_DIR/sites-available/acme-challenge.conf"
    
    success "Cleanup completed"
}

# Show usage information
usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "REAL Let's Encrypt SSL Setup for Production"
    echo ""
    echo "Options:"
    echo "  --domains DOMAINS       Comma-separated list of domains (default: app.olgulve.no,api.olgulve.no)"
    echo "  --email EMAIL          Email for Let's Encrypt (default: admin@olgulve.no)"
    echo "  --staging              Use Let's Encrypt staging environment (for testing)"
    echo "  --webroot PATH         Webroot path for ACME challenge (default: /var/www/certbot)"
    echo "  --project PROJECT      Docker Compose project name (default: olgulve)"
    echo "  -h, --help             Show this help message"
    echo ""
    echo "Environment variables:"
    echo "  DOMAINS                Comma-separated list of domains"
    echo "  EMAIL                  Email address for Let's Encrypt"
    echo "  STAGING                Set to 'true' to use staging environment"
    echo "  WEBROOT_PATH           Webroot path for ACME challenge"
    echo ""
    echo "Examples:"
    echo "  $0 --email admin@olgulve.no"
    echo "  $0 --domains app.olgulve.no,api.olgulve.no"
    echo "  STAGING=false $0 --email admin@olgulve.no"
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

# Main execution function
main() {
    log "=== REAL Let's Encrypt SSL Setup for OLGulve Project Manager ==="
    log "Domains: $DOMAINS"
    log "Email: $EMAIL"
    log "Environment: $([ "$STAGING" = "true" ] && echo "STAGING" || echo "PRODUCTION")"
    log "Webroot: $WEBROOT_PATH"
    
    # Set trap for cleanup
    trap cleanup EXIT
    
    # Run setup steps
    pre_flight_checks
    check_dependencies
    setup_directories
    backup_existing_certs
    create_acme_nginx_config
    start_validation_nginx
    obtain_real_certificates
    stop_validation_nginx
    create_production_ssl_config
    create_docker_compose_ssl
    setup_automated_renewal
    validate_ssl_setup
    
    success "=== REAL Let's Encrypt SSL setup completed successfully! ==="
    echo ""
    echo "🔒 SSL Certificates Status:"
    echo "   ✅ Real Let's Encrypt certificates obtained"
    echo "   ✅ Production-grade SSL configuration created"
    echo "   ✅ Automated renewal configured (daily checks at 2 AM)"
    echo "   ✅ Security headers and HSTS implemented"
    echo ""
    echo "📁 Certificate files location:"
    echo "   Certificates: $CERTS_DIR/"
    echo "   Private keys: $PRIVATE_DIR/"
    echo ""
    echo "🚀 Next steps to deploy:"
    echo "   1. Update DNS A records to point to this server"
    echo "   2. Start production with SSL:"
    echo "      docker-compose -f docker-compose.yml -f docker-compose.ssl.yml up -d"
    echo "   3. Test SSL configuration:"
    echo "      https://www.ssllabs.com/ssltest/analyze.html?d=app.olgulve.no"
    echo "      https://www.ssllabs.com/ssltest/analyze.html?d=api.olgulve.no"
    echo ""
    echo "📊 Monitoring:"
    echo "   Renewal logs: /var/log/letsencrypt-renewal.log"
    echo "   Certificate expiry: $(openssl x509 -in "$CERTS_DIR/cert.pem" -noout -dates | grep "notAfter" | cut -d= -f2)"
    echo ""
    success "Production SSL setup is now READY!"
}

# Execute main function
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    main "$@"
fi