#!/bin/bash

# Secure Environment Generator Script
# This script generates secure environment files with proper credentials

set -euo pipefail

echo "========================================="
echo "Secure Environment Generator"
echo "========================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if .secure-credentials directory exists
if [ ! -d ".secure-credentials" ]; then
    echo -e "${RED}Error: .secure-credentials directory not found${NC}"
    echo "Please run credential generation first"
    exit 1
fi

# Read generated credentials
cd .secure-credentials
POSTGRES_PASSWORD=$(cat postgres_password.txt | tr -d '\n')
REDIS_PASSWORD=$(cat redis_password.txt | tr -d '\n')
RABBITMQ_PASSWORD=$(cat rabbitmq_password.txt | tr -d '\n')
MINIO_PASSWORD=$(cat minio_password.txt | tr -d '\n')
GRAFANA_PASSWORD=$(cat grafana_password.txt | tr -d '\n')
WAZUH_PASSWORD=$(cat wazuh_password.txt | tr -d '\n')
HAPROXY_PASSWORD=$(cat haproxy_password.txt | tr -d '\n')
JWT_SECRET=$(cat jwt_secret.txt | tr -d '\n')
NEXTAUTH_SECRET=$(cat nextauth_secret.txt | tr -d '\n')
cd ..

echo -e "${GREEN}✓ Credentials loaded${NC}"

# Function to create secure .env file
create_env_file() {
    local file_path=$1
    local template_path=$2
    
    echo -e "${YELLOW}Creating secure environment file: $file_path${NC}"
    
    # Start with the template
    cp "$template_path" "$file_path"
    
    # Replace placeholders with actual values
    sed -i "s/\${VAULT_SECRET_POSTGRES_PASSWORD}/$POSTGRES_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_REDIS_PASSWORD}/$REDIS_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_RABBITMQ_PASSWORD}/$RABBITMQ_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_MINIO_PASSWORD}/$MINIO_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_MINIO_ACCESS_KEY}/minioadmin/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_MINIO_SECRET_KEY}/$MINIO_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_GRAFANA_PASSWORD}/$GRAFANA_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_WAZUH_PASSWORD}/$WAZUH_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_HAPROXY_PASSWORD}/$HAPROXY_PASSWORD/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_JWT_SECRET}/$JWT_SECRET/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_NEXTAUTH_SECRET}/$NEXTAUTH_SECRET/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_AUTH_SECRET}/$NEXTAUTH_SECRET/g" "$file_path"
    
    # Generate additional secrets
    GDPR_KEY=$(openssl rand -base64 32 | tr -d '\n')
    SESSION_SECRET=$(openssl rand -base64 32 | tr -d '\n')
    API_SERVICE_TOKEN=$(openssl rand -base64 32 | tr -d '\n')
    
    sed -i "s/\${VAULT_SECRET_GDPR_ENCRYPTION_KEY}/$GDPR_KEY/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_SESSION_SECRET}/$SESSION_SECRET/g" "$file_path"
    sed -i "s/\${VAULT_SECRET_AI_SERVICE_TOKEN}/$API_SERVICE_TOKEN/g" "$file_path"
    
    # Set empty values for optional fields
    sed -i "s/\${VAULT_SECRET_[A-Z_]*}//g" "$file_path"
    
    # Update database URLs with actual password
    sed -i "s/\${POSTGRES_USER}/olgulve/g" "$file_path"
    sed -i "s/\${POSTGRES_PASSWORD}/$POSTGRES_PASSWORD/g" "$file_path"
    sed -i "s/\${POSTGRES_PORT}/5433/g" "$file_path"
    sed -i "s/\${POSTGRES_DB}/olgulve_db/g" "$file_path"
    sed -i "s/\${REDIS_PASSWORD}/$REDIS_PASSWORD/g" "$file_path"
    
    echo -e "${GREEN}✓ Created $file_path${NC}"
}

# Create main .env.secure file
create_env_file ".env.secure" ".env.template"

# Create API-specific secure env
echo -e "${YELLOW}Creating API secure environment file${NC}"
cat > apps/api/.env.secure << EOF
# Database Configuration for Prisma
DATABASE_URL=postgresql://olgulve:${POSTGRES_PASSWORD}@localhost:5433/olgulve_db?schema=public

# Direct Database URL (for migrations - bypasses PgBouncer)
DIRECT_DATABASE_URL=postgresql://olgulve:${POSTGRES_PASSWORD}@localhost:5433/olgulve_db?schema=public

# JWT Secret for authentication
JWT_SECRET=${JWT_SECRET}

# MinIO S3 Configuration for API
MINIO_ENDPOINT=localhost
MINIO_PORT=9002
MINIO_USE_SSL=false
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=${MINIO_PASSWORD}
MINIO_REGION=us-east-1

# RabbitMQ Configuration
RABBITMQ_URL=amqp://admin:${RABBITMQ_PASSWORD}@localhost:5673/olgulve

# Redis Configuration for Bull Queues
REDIS_URL=redis://:${REDIS_PASSWORD}@localhost:6380/0
REDIS_HOST=localhost
REDIS_PORT=6380
REDIS_PASSWORD=${REDIS_PASSWORD}

# NextAuth Configuration
AUTH_SECRET=${NEXTAUTH_SECRET}
NEXTAUTH_URL=http://localhost:3000

# API Configuration
API_BASE_URL=http://localhost:3333
NODE_ENV=development

# Security Configuration
RATE_LIMIT_ENABLED=true
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
AUTH_RATE_LIMIT_MAX_ATTEMPTS=5
EOF
echo -e "${GREEN}✓ Created apps/api/.env.secure${NC}"

# Create Web-specific secure env
echo -e "${YELLOW}Creating Web secure environment file${NC}"
cat > apps/web/.env.secure << EOF
# NextAuth Configuration
AUTH_SECRET=${NEXTAUTH_SECRET}
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=${NEXTAUTH_SECRET}

# Database Configuration (for NextAuth)
DATABASE_URL=postgresql://olgulve:${POSTGRES_PASSWORD}@localhost:5433/olgulve_db?schema=public

# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:3333
API_BASE_URL=http://localhost:3333
API_URL=http://localhost:3333
NODE_ENV=development
JWT_SECRET=${JWT_SECRET}

# Security Headers
NEXT_PUBLIC_CSP_ENABLED=true
NEXT_PUBLIC_HSTS_ENABLED=true
EOF
echo -e "${GREEN}✓ Created apps/web/.env.secure${NC}"

# Create AI Services secure env
echo -e "${YELLOW}Creating AI Services secure environment file${NC}"
cat > apps/ai-services/.env.secure << EOF
# AI Services Environment Configuration
# Secure credentials

# RabbitMQ Configuration
RABBITMQ_HOST=localhost
RABBITMQ_PORT=5672
RABBITMQ_USER=admin
RABBITMQ_PASSWORD=${RABBITMQ_PASSWORD}
RABBITMQ_VHOST=olgulve
RABBITMQ_QUEUE=document_processing

# MinIO S3 Configuration
MINIO_ENDPOINT=localhost:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=${MINIO_PASSWORD}
MINIO_BUCKET=documents
MINIO_USE_SSL=false
MINIO_VERIFY_SSL=false

# Processing Configuration
MAX_FILE_SIZE=50MB
SUPPORTED_FORMATS=pdf,png,jpg,jpeg

# Consumer Configuration
ENABLE_CONSUMER=true
USE_ENHANCED_CONSUMER=true
USE_RABBITMQ=true
ENABLE_ENHANCED_CONSUMER=true

# AI Model Configuration
USE_REAL_MODELS=true
CONFIDENCE_THRESHOLD=0.8
MODEL_DIR=/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services/models

# API Integration
API_URL=http://localhost:3333
API_SERVICE_TOKEN=$(openssl rand -base64 32 | tr -d '\n')
EOF
echo -e "${GREEN}✓ Created apps/ai-services/.env.secure${NC}"

echo ""
echo -e "${GREEN}=========================================${NC}"
echo -e "${GREEN}✓ All secure environment files created${NC}"
echo -e "${GREEN}=========================================${NC}"
echo ""
echo -e "${YELLOW}Next steps:${NC}"
echo "1. Review the generated .env.secure files"
echo "2. Replace the current .env files when ready:"
echo "   mv .env.secure .env"
echo "   mv apps/api/.env.secure apps/api/.env"
echo "   mv apps/web/.env.secure apps/web/.env.local"
echo "   mv apps/ai-services/.env.secure apps/ai-services/.env"
echo ""
echo -e "${RED}IMPORTANT: Never commit these files to git!${NC}"
echo "Use the .env.template file for version control instead"