#!/bin/bash

# Secure Credential Generation Script for OLGulve Project Manager
# This script generates cryptographically secure credentials for production use

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${GREEN}==========================================${NC}"
echo -e "${GREEN}Secure Credential Generation Script${NC}"
echo -e "${GREEN}==========================================${NC}"
echo ""

# Function to generate secure password
generate_password() {
    openssl rand -base64 32 | tr -d "=+/" | cut -c1-25
}

# Function to generate secure secret
generate_secret() {
    openssl rand -base64 $1 | tr -d "\n"
}

echo -e "${YELLOW}Generating secure credentials...${NC}"
echo ""

# Generate all credentials
DB_PASSWORD=$(generate_password)
REDIS_PASSWORD=$(generate_password)
RABBITMQ_PASSWORD=$(generate_password)
MINIO_ACCESS_KEY="olgulve_$(openssl rand -hex 8)"
MINIO_SECRET_KEY=$(generate_password)
JWT_SECRET=$(generate_secret 64)
NEXTAUTH_SECRET=$(generate_secret 32)

# Create production environment file
cat > .env.production << EOF
# Production Environment Configuration
# Generated on $(date)
# CRITICAL: Store these credentials in a secure vault (e.g., HashiCorp Vault, AWS Secrets Manager)
# NEVER commit this file to Git!

# Database Configuration
DATABASE_URL=postgresql://olgulve:${DB_PASSWORD}@postgres:5432/olgulve_db?schema=public
DIRECT_DATABASE_URL=postgresql://olgulve:${DB_PASSWORD}@postgres:5432/olgulve_db?schema=public

# Redis Configuration
REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379/0
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=${REDIS_PASSWORD}

# RabbitMQ Configuration
RABBITMQ_URL=amqp://admin:${RABBITMQ_PASSWORD}@rabbitmq:5672/olgulve
RABBITMQ_PASSWORD=${RABBITMQ_PASSWORD}

# MinIO S3 Configuration
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_USE_SSL=true
MINIO_ACCESS_KEY=${MINIO_ACCESS_KEY}
MINIO_SECRET_KEY=${MINIO_SECRET_KEY}
MINIO_REGION=us-east-1

# JWT and Authentication
JWT_SECRET=${JWT_SECRET}
AUTH_SECRET=${NEXTAUTH_SECRET}
NEXTAUTH_SECRET=${NEXTAUTH_SECRET}
NEXTAUTH_URL=https://app.olgulve.no

# API Configuration
NEXT_PUBLIC_API_URL=https://api.olgulve.no
NODE_ENV=production

# Security Settings
SECURE_COOKIES=true
CSRF_SECRET=$(generate_secret 32)
SESSION_SECRET=$(generate_secret 32)

# Feature Flags
ENABLE_AI_PROCESSING=true
ENABLE_WEBSOCKET=true
ENABLE_CACHE_WARMING=true

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
EOF

# Create development environment template
cat > .env.example << 'EOF'
# Development Environment Configuration Template
# Copy this file to .env and fill in your values
# NEVER commit .env file to Git!

# Database Configuration
DATABASE_URL=postgresql://username:password@localhost:5432/dbname?schema=public
DIRECT_DATABASE_URL=postgresql://username:password@localhost:5432/dbname?schema=public

# Redis Configuration
REDIS_URL=redis://:password@localhost:6379/0
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your_redis_password

# RabbitMQ Configuration
RABBITMQ_URL=amqp://admin:password@localhost:5672/vhost
RABBITMQ_PASSWORD=your_rabbitmq_password

# MinIO S3 Configuration
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_USE_SSL=false
MINIO_ACCESS_KEY=your_minio_access_key
MINIO_SECRET_KEY=your_minio_secret_key
MINIO_REGION=us-east-1

# JWT and Authentication
JWT_SECRET=your_jwt_secret_at_least_32_characters
AUTH_SECRET=your_auth_secret
NEXTAUTH_SECRET=your_nextauth_secret
NEXTAUTH_URL=http://localhost:3000

# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:3333
NODE_ENV=development
EOF

echo -e "${GREEN}✓ Credentials generated successfully!${NC}"
echo ""
echo -e "${YELLOW}IMPORTANT SECURITY NOTES:${NC}"
echo "1. The production credentials have been saved to .env.production"
echo "2. DO NOT commit .env.production to Git"
echo "3. Store these credentials in a secure vault immediately"
echo "4. Delete .env.production after saving credentials securely"
echo ""
echo -e "${GREEN}Database Credentials:${NC}"
echo "  Username: olgulve"
echo "  Password: ${DB_PASSWORD}"
echo ""
echo -e "${GREEN}To apply these credentials:${NC}"
echo "  1. Update your secret management system"
echo "  2. Update all services to use new credentials"
echo "  3. Restart all services"
echo ""
echo -e "${RED}Security Checklist:${NC}"
echo "  [ ] Credentials stored in secure vault"
echo "  [ ] .env.production deleted after secure storage"
echo "  [ ] All services updated with new credentials"
echo "  [ ] Old credentials rotated/disabled"
echo "  [ ] Git history cleaned of old credentials"