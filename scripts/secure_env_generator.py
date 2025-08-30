#!/usr/bin/env python3
"""
Secure Environment Generator
Generates secure environment files with proper credential handling
"""

import os
import sys
from pathlib import Path

# Colors for output
RED = '\033[0;31m'
GREEN = '\033[0;32m'
YELLOW = '\033[1;33m'
NC = '\033[0m'  # No Color

def read_credential(filename):
    """Read and clean credential from file"""
    cred_path = Path('.secure-credentials') / filename
    if not cred_path.exists():
        print(f"{RED}Error: {filename} not found{NC}")
        sys.exit(1)
    return cred_path.read_text().strip()

def main():
    print("=" * 50)
    print("Secure Environment Generator")
    print("=" * 50)
    
    # Check if credentials directory exists
    if not Path('.secure-credentials').exists():
        print(f"{RED}Error: .secure-credentials directory not found{NC}")
        print("Please run credential generation first")
        sys.exit(1)
    
    # Read all credentials
    credentials = {
        'POSTGRES_PASSWORD': read_credential('postgres_password.txt'),
        'REDIS_PASSWORD': read_credential('redis_password.txt'),
        'RABBITMQ_PASSWORD': read_credential('rabbitmq_password.txt'),
        'MINIO_PASSWORD': read_credential('minio_password.txt'),
        'GRAFANA_PASSWORD': read_credential('grafana_password.txt'),
        'WAZUH_PASSWORD': read_credential('wazuh_password.txt'),
        'HAPROXY_PASSWORD': read_credential('haproxy_password.txt'),
        'JWT_SECRET': read_credential('jwt_secret.txt'),
        'NEXTAUTH_SECRET': read_credential('nextauth_secret.txt'),
    }
    
    print(f"{GREEN}✓ Credentials loaded{NC}")
    
    # Create main .env.secure file
    main_env = f"""# OLGulve Project - Secure Environment Configuration
# Generated with secure credentials
# NEVER commit this file to version control

# ============================================================================
# Core Database Configuration
# ============================================================================
POSTGRES_USER=olgulve
POSTGRES_PASSWORD={credentials['POSTGRES_PASSWORD']}
POSTGRES_DB=olgulve_db
POSTGRES_PORT=5433

# PgBouncer Configuration
PGBOUNCER_PORT=6433

# Database URLs for applications
DATABASE_URL=postgresql://olgulve:{credentials['POSTGRES_PASSWORD']}@localhost:5433/olgulve_db?schema=public
DIRECT_DATABASE_URL=postgresql://olgulve:{credentials['POSTGRES_PASSWORD']}@localhost:5433/olgulve_db?schema=public

# ============================================================================
# Redis Configuration
# ============================================================================
REDIS_PASSWORD={credentials['REDIS_PASSWORD']}
REDIS_PORT=6380
REDIS_URL=redis://:{credentials['REDIS_PASSWORD']}@localhost:6380

# ============================================================================
# RabbitMQ Configuration
# ============================================================================
RABBITMQ_USER=admin
RABBITMQ_PASSWORD={credentials['RABBITMQ_PASSWORD']}
RABBITMQ_VHOST=olgulve
RABBITMQ_PORT=5673
RABBITMQ_MGMT_PORT=15673

# ============================================================================
# MinIO Object Storage Configuration
# ============================================================================
MINIO_ROOT_USER=minioadmin
MINIO_ROOT_PASSWORD={credentials['MINIO_PASSWORD']}
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY={credentials['MINIO_PASSWORD']}
MINIO_DOMAIN=localhost
MINIO_PORT=9002
MINIO_CONSOLE_PORT=9003
MINIO_ENDPOINT=http://localhost:9002
MINIO_REGION=us-east-1

# ============================================================================
# Web Server Configuration
# ============================================================================
NGINX_HTTP_PORT=80
NGINX_HTTPS_PORT=443

# ============================================================================
# Application Configuration
# ============================================================================
NODE_ENV=development
API_PORT=3333
WEB_PORT=3000
API_BASE_URL=http://localhost:3333
API_URL=http://localhost:3333
WEB_URL=http://localhost:3000

# ============================================================================
# Authentication Configuration
# ============================================================================
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET={credentials['NEXTAUTH_SECRET']}
AUTH_SECRET={credentials['NEXTAUTH_SECRET']}
JWT_SECRET={credentials['JWT_SECRET']}
NEXT_PUBLIC_API_URL=http://localhost:3333

# ============================================================================
# HAProxy Load Balancer Configuration
# ============================================================================
HAPROXY_STATS_PASSWORD={credentials['HAPROXY_PASSWORD']}

# ============================================================================
# Monitoring Configuration
# ============================================================================
# Prometheus
PROMETHEUS_PORT=9090

# Grafana
GRAFANA_PORT=3001
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD={credentials['GRAFANA_PASSWORD']}

# AlertManager
ALERTMANAGER_PORT=9093

# ============================================================================
# Security & Compliance Configuration
# ============================================================================
# GDPR Compliance
GDPR_ENCRYPTION_KEY=secure-gdpr-encryption-key-32-chars-minimum
GDPR_API_KEY=secure-gdpr-api-key-for-production

# Wazuh Security Monitoring
WAZUH_API_PASSWORD={credentials['WAZUH_PASSWORD']}

# Security Alert Webhooks (configure in production)
SECURITY_ALERT_WEBHOOK=
SECURITY_SLACK_WEBHOOK=

# ============================================================================
# Logging & Backup Configuration
# ============================================================================
# Log Archive S3 Bucket
LOG_ARCHIVE_S3_BUCKET=

# Compliance Reporting
COMPLIANCE_REPORT_SCHEDULE=0 6 * * 1
COMPLIANCE_S3_BUCKET=
COMPLIANCE_WEBHOOK_URL=

# Backup Configuration
BACKUP_RETENTION_DAYS=30
BACKUP_SCHEDULE_FULL=0 2 * * *
BACKUP_SCHEDULE_INCREMENTAL=0 */6 * * *
BACKUP_WEBHOOK_URL=

# ============================================================================
# AI Services Configuration
# ============================================================================
ENABLE_CONSUMER=false

# ============================================================================
# Docker Compose Configuration
# ============================================================================
COMPOSE_PROJECT_NAME=olgulveprojektmanager
COMPOSE_FILE=docker-compose.yml

# Container Registry (for production)
REGISTRY=ghcr.io
IMAGE_PREFIX=olgulve/olgulveprojektmanager
VERSION=latest

# GitHub Repository
GITHUB_REPOSITORY_OWNER=olgulve
"""
    
    # Write main .env.secure
    with open('.env.secure', 'w') as f:
        f.write(main_env)
    print(f"{GREEN}✓ Created .env.secure{NC}")
    
    # Create API .env.secure
    api_env = f"""# Database Configuration for Prisma
DATABASE_URL=postgresql://olgulve:{credentials['POSTGRES_PASSWORD']}@localhost:5433/olgulve_db?schema=public

# Direct Database URL (for migrations - bypasses PgBouncer)
DIRECT_DATABASE_URL=postgresql://olgulve:{credentials['POSTGRES_PASSWORD']}@localhost:5433/olgulve_db?schema=public

# JWT Secret for authentication
JWT_SECRET={credentials['JWT_SECRET']}

# MinIO S3 Configuration for API
MINIO_ENDPOINT=localhost
MINIO_PORT=9002
MINIO_USE_SSL=false
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY={credentials['MINIO_PASSWORD']}
MINIO_REGION=us-east-1

# RabbitMQ Configuration
RABBITMQ_URL=amqp://admin:{credentials['RABBITMQ_PASSWORD']}@localhost:5673/olgulve

# Redis Configuration for Bull Queues
REDIS_URL=redis://:{credentials['REDIS_PASSWORD']}@localhost:6380/0
REDIS_HOST=localhost
REDIS_PORT=6380
REDIS_PASSWORD={credentials['REDIS_PASSWORD']}

# NextAuth Configuration
AUTH_SECRET={credentials['NEXTAUTH_SECRET']}
NEXTAUTH_URL=http://localhost:3000

# API Configuration
API_BASE_URL=http://localhost:3333
NODE_ENV=development

# Security Configuration
RATE_LIMIT_ENABLED=true
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
AUTH_RATE_LIMIT_MAX_ATTEMPTS=5
"""
    
    with open('apps/api/.env.secure', 'w') as f:
        f.write(api_env)
    print(f"{GREEN}✓ Created apps/api/.env.secure{NC}")
    
    # Create Web .env.secure
    web_env = f"""# NextAuth Configuration
AUTH_SECRET={credentials['NEXTAUTH_SECRET']}
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET={credentials['NEXTAUTH_SECRET']}

# Database Configuration (for NextAuth)
DATABASE_URL=postgresql://olgulve:{credentials['POSTGRES_PASSWORD']}@localhost:5433/olgulve_db?schema=public

# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:3333
API_BASE_URL=http://localhost:3333
API_URL=http://localhost:3333
NODE_ENV=development
JWT_SECRET={credentials['JWT_SECRET']}

# Security Headers
NEXT_PUBLIC_CSP_ENABLED=true
NEXT_PUBLIC_HSTS_ENABLED=true
"""
    
    with open('apps/web/.env.secure', 'w') as f:
        f.write(web_env)
    print(f"{GREEN}✓ Created apps/web/.env.secure{NC}")
    
    # Create AI Services .env.secure
    ai_env = f"""# AI Services Environment Configuration
# Secure credentials

# RabbitMQ Configuration
RABBITMQ_HOST=localhost
RABBITMQ_PORT=5672
RABBITMQ_USER=admin
RABBITMQ_PASSWORD={credentials['RABBITMQ_PASSWORD']}
RABBITMQ_VHOST=olgulve
RABBITMQ_QUEUE=document_processing

# MinIO S3 Configuration
MINIO_ENDPOINT=localhost:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY={credentials['MINIO_PASSWORD']}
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
API_SERVICE_TOKEN=secure-ai-service-token
"""
    
    with open('apps/ai-services/.env.secure', 'w') as f:
        f.write(ai_env)
    print(f"{GREEN}✓ Created apps/ai-services/.env.secure{NC}")
    
    print()
    print("=" * 50)
    print(f"{GREEN}✓ All secure environment files created{NC}")
    print("=" * 50)
    print()
    print(f"{YELLOW}Next steps:{NC}")
    print("1. Review the generated .env.secure files")
    print("2. Replace the current .env files when ready:")
    print("   mv .env.secure .env")
    print("   mv apps/api/.env.secure apps/api/.env")
    print("   mv apps/web/.env.secure apps/web/.env.local")
    print("   mv apps/ai-services/.env.secure apps/ai-services/.env")
    print()
    print(f"{RED}IMPORTANT: Never commit these files to git!{NC}")
    print("Use the .env.template file for version control instead")

if __name__ == "__main__":
    main()