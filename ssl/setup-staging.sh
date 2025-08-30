#!/bin/bash
set -euo pipefail

# Staging SSL Certificate Setup for OLGulve Project Manager
# This script sets up SSL certificates for staging environment

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Staging configuration
STAGING_DOMAINS="${STAGING_DOMAINS:-staging.olgulve.no,staging-api.olgulve.no}"
EMAIL="${EMAIL:-admin@olgulve.no}"
WEBROOT_PATH="${WEBROOT_PATH:-/var/www/certbot}"

# Colors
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

# Create staging nginx configuration
create_staging_config() {
    log "Creating staging NGINX configuration..."
    
    local staging_config="$PROJECT_ROOT/nginx/conf.d/staging-ssl.conf"
    
    cat > "$staging_config" << 'EOF'
# Staging SSL Configuration for OLGulve Project Manager

# HTTP to HTTPS redirect for staging domains
server {
    listen 80;
    server_name staging.olgulve.no staging-api.olgulve.no;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        try_files $uri $uri/ =404;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "staging-healthy\n";
        add_header Content-Type text/plain;
    }
    
    # Redirect all other traffic to HTTPS
    location / {
        return 301 https://$host$request_uri;
    }
}

# HTTPS server for staging.olgulve.no (Frontend Application)
server {
    listen 443 ssl http2;
    server_name staging.olgulve.no;
    
    # SSL Configuration - staging certificates
    ssl_certificate /etc/nginx/ssl/certs/staging.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/staging.olgulve.no.key;
    
    # Modern SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers 'ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384';
    ssl_prefer_server_ciphers off;
    
    # SSL session configuration
    ssl_session_timeout 1d;
    ssl_session_cache shared:STAGING_SSL:10m;
    ssl_session_tickets off;
    
    # OCSP stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    ssl_trusted_certificate /etc/nginx/ssl/certs/staging.olgulve.no.pem;
    
    # Staging-specific security headers (less restrictive for testing)
    add_header Strict-Transport-Security "max-age=300; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Environment "staging" always;
    
    # More permissive CSP for staging
    add_header Content-Security-Policy "default-src 'self' 'unsafe-inline' 'unsafe-eval'; img-src 'self' data: https:; font-src 'self' data: https:; connect-src 'self' https://staging-api.olgulve.no wss://staging-api.olgulve.no ws: wss:; frame-ancestors 'none';" always;
    
    # Client configuration
    client_max_body_size 200M;
    client_body_buffer_size 1M;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        try_files $uri $uri/ =404;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "staging-healthy\n";
        add_header Content-Type text/plain;
        add_header X-Environment "staging" always;
    }
    
    # Root location - Frontend application
    location / {
        limit_req zone=general burst=100 nodelay;
        limit_conn addr 30;
        
        proxy_pass http://web:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Environment "staging";
    }
    
    # Static files - shorter cache for staging
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        proxy_pass http://web:3000;
        expires 1h;
        add_header Cache-Control "public";
        add_header X-Environment "staging" always;
    }
}

# HTTPS server for staging-api.olgulve.no (API Server)
server {
    listen 443 ssl http2;
    server_name staging-api.olgulve.no;
    
    # SSL Configuration
    ssl_certificate /etc/nginx/ssl/certs/staging-api.olgulve.no.pem;
    ssl_certificate_key /etc/nginx/ssl/private/staging-api.olgulve.no.key;
    
    # Modern SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers 'ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384';
    ssl_prefer_server_ciphers off;
    
    # SSL session configuration
    ssl_session_timeout 1d;
    ssl_session_cache shared:STAGING_SSL:10m;
    ssl_session_tickets off;
    
    # OCSP stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    ssl_trusted_certificate /etc/nginx/ssl/certs/staging-api.olgulve.no.pem;
    
    # Staging-specific security headers
    add_header Strict-Transport-Security "max-age=300; includeSubDomains" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Environment "staging" always;
    
    # API configuration
    client_max_body_size 200M;
    client_body_buffer_size 1M;
    
    # ACME challenge location
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        try_files $uri $uri/ =404;
    }
    
    # Health check endpoint
    location /health {
        access_log off;
        return 200 "staging-api-healthy\n";
        add_header Content-Type text/plain;
        add_header X-Environment "staging" always;
    }
    
    # Root API endpoints - more permissive rate limits for testing
    location / {
        limit_req zone=api burst=120 nodelay;
        limit_conn addr 30;
        
        proxy_pass http://api:3333;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Environment "staging";
        
        # More permissive CORS for staging
        add_header 'Access-Control-Allow-Origin' 'https://staging.olgulve.no' always;
        add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS, PATCH' always;
        add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization,X-CSRF-Token,X-Environment' always;
        add_header 'Access-Control-Expose-Headers' 'Content-Length,Content-Range,X-Total-Count,X-Environment' always;
        add_header 'Access-Control-Allow-Credentials' 'true' always;
        add_header 'Vary' 'Origin' always;
        add_header 'X-Environment' 'staging' always;
        
        if ($request_method = 'OPTIONS') {
            add_header 'Access-Control-Allow-Origin' 'https://staging.olgulve.no' always;
            add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS, PATCH' always;
            add_header 'Access-Control-Allow-Headers' 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization,X-CSRF-Token,X-Environment' always;
            add_header 'Access-Control-Max-Age' 86400;
            add_header 'Content-Type' 'text/plain; charset=utf-8';
            add_header 'Content-Length' 0;
            add_header 'X-Environment' 'staging' always;
            return 204;
        }
    }
    
    # Authentication endpoints - slightly relaxed for staging
    location /auth {
        limit_req zone=auth burst=10 nodelay;
        limit_conn addr 10;
        
        proxy_pass http://api:3333;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Environment "staging";
        
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        add_header Pragma "no-cache" always;
        add_header Expires "0" always;
        add_header X-Environment "staging" always;
    }
}
EOF

    success "Staging NGINX configuration created: $staging_config"
}

# Setup staging Let's Encrypt certificates
setup_staging_certificates() {
    log "Setting up staging Let's Encrypt certificates..."
    
    # Use the main Let's Encrypt script but with staging flag
    "$SCRIPT_DIR/setup-letsencrypt.sh" \
        --domains "$STAGING_DOMAINS" \
        --email "$EMAIL" \
        --staging \
        --webroot "$WEBROOT_PATH"
    
    success "Staging certificates setup completed"
}

# Create staging environment file
create_staging_env() {
    log "Creating staging environment configuration..."
    
    local staging_env="$PROJECT_ROOT/.env.staging"
    
    cat > "$staging_env" << EOF
# Staging Environment Configuration for OLGulve Project Manager

# Environment
NODE_ENV=staging
ENVIRONMENT=staging

# SSL Configuration
SSL_ENABLED=true
SSL_CERT_PATH=/etc/nginx/ssl/certs
SSL_KEY_PATH=/etc/nginx/ssl/private

# Domain Configuration
FRONTEND_URL=https://staging.olgulve.no
API_URL=https://staging-api.olgulve.no
CORS_ORIGIN=https://staging.olgulve.no

# Database (staging database)
DATABASE_URL=postgresql://olgulve_staging:staging_password@postgres:5432/olgulve_staging

# Redis (separate staging instance)
REDIS_URL=redis://redis-staging:6379
REDIS_PREFIX=staging:

# RabbitMQ (staging queue)
RABBITMQ_URL=amqp://staging:staging@rabbitmq:5672/staging

# MinIO (staging bucket)
MINIO_ENDPOINT=minio:9000
MINIO_ACCESS_KEY=staging_access_key
MINIO_SECRET_KEY=staging_secret_key
MINIO_BUCKET_NAME=olgulve-staging

# JWT Configuration (different keys for staging)
JWT_SECRET=staging_jwt_secret_key_change_in_production
JWT_EXPIRES_IN=24h

# Rate Limiting (more permissive for testing)
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=1000

# Logging
LOG_LEVEL=debug
LOG_FORMAT=combined

# Feature Flags for staging
ENABLE_DEBUG_LOGS=true
ENABLE_PERFORMANCE_MONITORING=true
ENABLE_STAGING_FEATURES=true

# SSL Certificate Paths
SSL_CERT_FILE=/etc/nginx/ssl/certs/staging.olgulve.no.pem
SSL_KEY_FILE=/etc/nginx/ssl/private/staging.olgulve.no.key

# Let's Encrypt Configuration
LETSENCRYPT_STAGING=true
ACME_CHALLENGE_PATH=/var/www/certbot
EOF
    
    success "Staging environment file created: $staging_env"
}

# Create staging docker-compose override
create_staging_docker_compose() {
    log "Creating staging Docker Compose configuration..."
    
    local staging_compose="$PROJECT_ROOT/docker-compose.staging.yml"
    
    cat > "$staging_compose" << 'EOF'
version: '3.8'

services:
  nginx:
    image: nginx:alpine
    container_name: olgulve-nginx-staging
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./ssl/certs:/etc/nginx/ssl/certs:ro
      - ./ssl/private:/etc/nginx/ssl/private:ro
      - /var/www/certbot:/var/www/certbot:ro
    environment:
      - SSL_CERT_PATH=/etc/nginx/ssl/certs
      - SSL_KEY_PATH=/etc/nginx/ssl/private
    depends_on:
      - web
      - api
    networks:
      - olgulve-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "nginx", "-t"]
      interval: 30s
      timeout: 10s
      retries: 3

  web:
    build:
      context: ./apps/web
      dockerfile: Dockerfile
    container_name: olgulve-web-staging
    environment:
      - NODE_ENV=staging
      - NEXT_PUBLIC_API_URL=https://staging-api.olgulve.no
      - NEXT_PUBLIC_ENVIRONMENT=staging
    env_file:
      - .env.staging
    volumes:
      - /app/node_modules
      - /app/.next
    networks:
      - olgulve-network
    restart: unless-stopped

  api:
    build:
      context: ./apps/api
      dockerfile: Dockerfile
    container_name: olgulve-api-staging
    environment:
      - NODE_ENV=staging
      - ENVIRONMENT=staging
    env_file:
      - .env.staging
    volumes:
      - ./apps/api/uploads:/app/uploads
    networks:
      - olgulve-network
    restart: unless-stopped
    depends_on:
      - postgres-staging
      - redis-staging
      - rabbitmq

  postgres-staging:
    image: postgres:15
    container_name: olgulve-postgres-staging
    environment:
      POSTGRES_DB: olgulve_staging
      POSTGRES_USER: olgulve_staging
      POSTGRES_PASSWORD: staging_password
    volumes:
      - postgres_staging_data:/var/lib/postgresql/data
      - ./apps/api/prisma/migrations:/docker-entrypoint-initdb.d
    networks:
      - olgulve-network
    restart: unless-stopped
    ports:
      - "5433:5432"

  redis-staging:
    image: redis:7-alpine
    container_name: olgulve-redis-staging
    command: redis-server --appendonly yes --requirepass staging_redis_password
    volumes:
      - redis_staging_data:/data
    networks:
      - olgulve-network
    restart: unless-stopped
    ports:
      - "6380:6379"

  # Certbot service for certificate management
  certbot:
    image: certbot/certbot
    container_name: olgulve-certbot-staging
    volumes:
      - /etc/letsencrypt:/etc/letsencrypt:rw
      - /var/lib/letsencrypt:/var/lib/letsencrypt:rw
      - /var/www/certbot:/var/www/certbot:rw
      - ./ssl:/ssl:rw
    command: >
      sh -c "while :; do
        certbot renew --webroot -w /var/www/certbot --quiet;
        sleep 86400;
      done"
    networks:
      - olgulve-network
    restart: unless-stopped

volumes:
  postgres_staging_data:
  redis_staging_data:

networks:
  olgulve-network:
    external: true
EOF
    
    success "Staging Docker Compose configuration created: $staging_compose"
}

# Show usage
usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --domains DOMAINS       Comma-separated list of staging domains"
    echo "  --email EMAIL          Email for Let's Encrypt"
    echo "  --webroot PATH         Webroot path for ACME challenge"
    echo "  -h, --help             Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 --email admin@olgulve.no"
    echo "  $0 --domains staging.olgulve.no,staging-api.olgulve.no"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --domains)
            STAGING_DOMAINS="$2"
            shift 2
            ;;
        --email)
            EMAIL="$2"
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

# Main execution
main() {
    log "Staging SSL Setup for OLGulve Project Manager"
    log "Staging domains: $STAGING_DOMAINS"
    log "Email: $EMAIL"
    
    create_staging_config
    create_staging_env
    create_staging_docker_compose
    
    warn "To complete staging setup:"
    echo "1. Update DNS records for staging domains to point to this server"
    echo "2. Run the staging certificate setup:"
    echo "   ./ssl/setup-letsencrypt.sh --domains $STAGING_DOMAINS --email $EMAIL --staging"
    echo "3. Start staging environment:"
    echo "   docker-compose -f docker-compose.staging.yml up -d"
    echo ""
    echo "Staging URLs:"
    echo "  Frontend: https://staging.olgulve.no"
    echo "  API: https://staging-api.olgulve.no"
    
    success "Staging SSL configuration completed!"
}

# Run main function
main "$@"