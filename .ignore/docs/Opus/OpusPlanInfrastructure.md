# OpusPlan Infrastructure: Complete Infrastructure Setup Guide
## Docker, Database, CI/CD, and Production Deployment

## Executive Summary
This document provides comprehensive infrastructure setup instructions for the OL Gulve Project Manager, covering:
- Docker containerization and orchestration
- Database setup with migrations and backups
- Message queue and object storage configuration
- CI/CD pipeline with GitHub Actions
- Production deployment strategies
- Monitoring and observability

---

## Docker Infrastructure

### Complete Docker Compose Configuration
```yaml
# File: docker-compose.yml
version: '3.8'

services:
  # PostgreSQL Database
  postgres:
    image: postgres:16-alpine
    container_name: olgulve-postgres
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-olgulve}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-secure_password}
      POSTGRES_DB: ${POSTGRES_DB:-olgulve_db}
      POSTGRES_INITDB_ARGS: "--encoding=UTF8 --locale=en_US.UTF-8"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./scripts/init-db.sql:/docker-entrypoint-initdb.d/01-init.sql:ro
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-olgulve}"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - olgulve-network
    restart: unless-stopped

  # PgBouncer Connection Pooler
  pgbouncer:
    image: edoburu/pgbouncer:1.22.0
    container_name: olgulve-pgbouncer
    environment:
      DATABASES_HOST: postgres
      DATABASES_PORT: 5432
      DATABASES_DBNAME: ${POSTGRES_DB:-olgulve_db}
      DATABASES_USER: ${POSTGRES_USER:-olgulve}
      DATABASES_PASSWORD: ${POSTGRES_PASSWORD:-secure_password}
      POOL_MODE: transaction
      MAX_CLIENT_CONN: 1000
      DEFAULT_POOL_SIZE: 25
      MIN_POOL_SIZE: 5
      RESERVE_POOL_SIZE: 5
      RESERVE_POOL_TIMEOUT: 3
      SERVER_LIFETIME: 3600
      SERVER_IDLE_TIMEOUT: 600
    ports:
      - "6432:5432"
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - olgulve-network
    restart: unless-stopped

  # RabbitMQ Message Queue
  rabbitmq:
    image: rabbitmq:3.13-management-alpine
    container_name: olgulve-rabbitmq
    environment:
      RABBITMQ_DEFAULT_USER: ${RABBITMQ_USER:-admin}
      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_PASSWORD:-admin}
      RABBITMQ_DEFAULT_VHOST: /
    volumes:
      - rabbitmq_data:/var/lib/rabbitmq
      - ./config/rabbitmq/definitions.json:/etc/rabbitmq/definitions.json:ro
      - ./config/rabbitmq/rabbitmq.conf:/etc/rabbitmq/rabbitmq.conf:ro
    ports:
      - "5672:5672"   # AMQP port
      - "15672:15672" # Management UI
    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - olgulve-network
    restart: unless-stopped

  # MinIO Object Storage
  minio:
    image: minio/minio:latest
    container_name: olgulve-minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_ROOT_USER:-minioadmin}
      MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD:-minioadmin}
      MINIO_BROWSER_REDIRECT_URL: http://localhost:9001
    volumes:
      - minio_data:/data
    ports:
      - "9000:9000" # API port
      - "9001:9001" # Console port
    healthcheck:
      test: ["CMD", "mc", "ready", "local"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - olgulve-network
    restart: unless-stopped

  # Nginx Reverse Proxy
  nginx:
    image: nginx:alpine
    container_name: olgulve-nginx
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro
      - nginx_cache:/var/cache/nginx
    ports:
      - "80:80"
      - "443:443"
    depends_on:
      - web
      - api
    networks:
      - olgulve-network
    restart: unless-stopped

  # Redis Cache
  redis:
    image: redis:7-alpine
    container_name: olgulve-redis
    command: redis-server --appendonly yes --maxmemory 256mb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
    networks:
      - olgulve-network
    restart: unless-stopped

  # Next.js Web Application
  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
      args:
        NODE_ENV: production
    container_name: olgulve-web
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@pgbouncer:5432/${POSTGRES_DB}?schema=public
      NEXTAUTH_URL: ${NEXTAUTH_URL:-http://localhost:3000}
      NEXTAUTH_SECRET: ${NEXTAUTH_SECRET}
      API_URL: http://api:3333
    volumes:
      - ./apps/web/.next/cache:/app/.next/cache
    ports:
      - "3000:3000"
    depends_on:
      - api
      - redis
    networks:
      - olgulve-network
    restart: unless-stopped

  # Express API
  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    container_name: olgulve-api
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@pgbouncer:5432/${POSTGRES_DB}?schema=public&connection_limit=10
      REDIS_URL: redis://redis:6379
      RABBITMQ_URL: amqp://${RABBITMQ_USER}:${RABBITMQ_PASSWORD}@rabbitmq:5672
      MINIO_ENDPOINT: minio
      MINIO_PORT: 9000
      MINIO_ACCESS_KEY: ${MINIO_ROOT_USER}
      MINIO_SECRET_KEY: ${MINIO_ROOT_PASSWORD}
      JWT_SECRET: ${JWT_SECRET}
    ports:
      - "3333:3333"
    depends_on:
      postgres:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
      minio:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - olgulve-network
    restart: unless-stopped

  # Python AI Services
  ai-worker:
    build:
      context: .
      dockerfile: apps/ai-services/Dockerfile
    container_name: olgulve-ai-worker
    environment:
      RABBITMQ_URL: amqp://${RABBITMQ_USER}:${RABBITMQ_PASSWORD}@rabbitmq:5672
      MINIO_ENDPOINT: minio:9000
      MINIO_ACCESS_KEY: ${MINIO_ROOT_USER}
      MINIO_SECRET_KEY: ${MINIO_ROOT_PASSWORD}
      API_URL: http://api:3333
      PYTHONUNBUFFERED: 1
    volumes:
      - ./apps/ai-services/models:/app/models
    depends_on:
      rabbitmq:
        condition: service_healthy
      minio:
        condition: service_healthy
    networks:
      - olgulve-network
    restart: unless-stopped
    deploy:
      replicas: 2
      resources:
        limits:
          cpus: '2'
          memory: 2G

  # Backup Service
  backup:
    image: postgres:16-alpine
    container_name: olgulve-backup
    environment:
      PGHOST: postgres
      PGUSER: ${POSTGRES_USER:-olgulve}
      PGPASSWORD: ${POSTGRES_PASSWORD:-secure_password}
      PGDATABASE: ${POSTGRES_DB:-olgulve_db}
    volumes:
      - ./backups:/backups
      - ./scripts/backup.sh:/backup.sh:ro
    entrypoint: ["/bin/sh"]
    command: ["-c", "while true; do /backup.sh; sleep 86400; done"]
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - olgulve-network
    restart: unless-stopped

networks:
  olgulve-network:
    driver: bridge
    ipam:
      config:
        - subnet: 172.20.0.0/16

volumes:
  postgres_data:
  rabbitmq_data:
  minio_data:
  redis_data:
  nginx_cache:
```

### Production Docker Compose
```yaml
# File: docker-compose.prod.yml
version: '3.8'

services:
  web:
    image: ${DOCKER_REGISTRY}/olgulve-web:${VERSION:-latest}
    deploy:
      replicas: 2
      update_config:
        parallelism: 1
        delay: 10s
        order: start-first
      restart_policy:
        condition: on-failure
        delay: 5s
        max_attempts: 3
    environment:
      NODE_ENV: production
      
  api:
    image: ${DOCKER_REGISTRY}/olgulve-api:${VERSION:-latest}
    deploy:
      replicas: 3
      update_config:
        parallelism: 1
        delay: 10s
        order: start-first
      restart_policy:
        condition: on-failure
        delay: 5s
        max_attempts: 3
    environment:
      NODE_ENV: production

  ai-worker:
    deploy:
      replicas: 4
      placement:
        constraints:
          - node.labels.gpu == true
```

### Dockerfile for Web Application
```dockerfile
# File: apps/web/Dockerfile
# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY apps/web/package*.json ./apps/web/
COPY libs/shared/package*.json ./libs/shared/

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY . .

# Build application
RUN npm run build:web

# Production stage
FROM node:20-alpine AS runner

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nextjs -u 1001

# Copy built application
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next ./apps/web/.next
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json

USER nextjs

EXPOSE 3000

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

CMD ["npm", "run", "start:web"]
```

### Dockerfile for API
```dockerfile
# File: apps/api/Dockerfile
FROM node:20-alpine AS builder

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache python3 make g++

# Copy package files
COPY package*.json ./
COPY apps/api/package*.json ./apps/api/
COPY libs/shared/package*.json ./libs/shared/

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Generate Prisma client
RUN cd apps/api && npx prisma generate

# Build application
RUN npm run build:api

# Production stage
FROM node:20-alpine AS runner

WORKDIR /app

# Install runtime dependencies
RUN apk add --no-cache postgresql-client

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S api -u 1001

# Copy built application
COPY --from=builder --chown=api:nodejs /app/dist/apps/api ./
COPY --from=builder --chown=api:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=api:nodejs /app/apps/api/prisma ./prisma

USER api

EXPOSE 3333

ENV NODE_ENV production

CMD ["node", "main.js"]
```

---

## Database Setup

### Initial Database Setup Script
```sql
-- File: scripts/init-db.sql
-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- Create custom types
CREATE TYPE user_role AS ENUM ('USER', 'ADMIN', 'MANAGER');
CREATE TYPE project_status AS ENUM ('PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'CANCELLED', 'ARCHIVED');
CREATE TYPE lead_status AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST');
CREATE TYPE document_status AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'ARCHIVED');

-- Create audit function
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create indexes for performance
CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_user_id ON projects(user_id);
CREATE INDEX idx_documents_project_id ON documents(project_id);
CREATE INDEX idx_documents_status ON documents(status);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_assignee_id ON leads(assignee_id);

-- Full-text search indexes
CREATE INDEX idx_kb_articles_search ON kb_articles USING gin(to_tsvector('english', title || ' ' || content));

-- Add check constraints
ALTER TABLE projects ADD CONSTRAINT check_dates CHECK (end_date > start_date);
ALTER TABLE leads ADD CONSTRAINT check_estimated_value CHECK (estimated_value >= 0);
ALTER TABLE time_entries ADD CONSTRAINT check_hours CHECK (hours > 0 AND hours <= 24);
```

### Database Migration Strategy
```bash
#!/bin/bash
# File: scripts/migrate.sh

# Development migrations
migrate_dev() {
    echo "Running development migrations..."
    cd apps/api
    npx prisma migrate dev
    npx prisma generate
}

# Production migrations
migrate_prod() {
    echo "Running production migrations..."
    cd apps/api
    
    # Create backup before migration
    pg_dump $DATABASE_URL > backups/pre-migration-$(date +%Y%m%d-%H%M%S).sql
    
    # Run migrations
    npx prisma migrate deploy
    
    # Verify migration
    npx prisma migrate status
}

# Rollback migrations
rollback() {
    echo "Rolling back to previous migration..."
    cd apps/api
    npx prisma migrate reset --skip-seed
}
```

### Backup and Restore Scripts
```bash
#!/bin/bash
# File: scripts/backup.sh

# Configuration
BACKUP_DIR="/backups"
DB_NAME="${POSTGRES_DB:-olgulve_db}"
RETENTION_DAYS=30

# Create backup
backup() {
    TIMESTAMP=$(date +%Y%m%d-%H%M%S)
    BACKUP_FILE="${BACKUP_DIR}/backup-${TIMESTAMP}.sql.gz"
    
    echo "Starting backup at ${TIMESTAMP}..."
    
    # Dump database
    pg_dump -Fc -Z9 ${DB_NAME} > ${BACKUP_FILE}
    
    # Upload to MinIO
    mc cp ${BACKUP_FILE} minio/backups/
    
    # Clean old backups
    find ${BACKUP_DIR} -name "*.sql.gz" -mtime +${RETENTION_DAYS} -delete
    
    echo "Backup completed: ${BACKUP_FILE}"
}

# Restore from backup
restore() {
    BACKUP_FILE=$1
    
    if [ -z "${BACKUP_FILE}" ]; then
        echo "Usage: restore <backup-file>"
        exit 1
    fi
    
    echo "Restoring from ${BACKUP_FILE}..."
    
    # Drop existing connections
    psql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid <> pg_backend_pid();"
    
    # Restore database
    pg_restore -d ${DB_NAME} -c ${BACKUP_FILE}
    
    echo "Restore completed"
}
```

---

## Message Queue Configuration

### RabbitMQ Configuration
```json
// File: config/rabbitmq/definitions.json
{
  "exchanges": [
    {
      "name": "documents",
      "type": "topic",
      "durable": true,
      "auto_delete": false
    },
    {
      "name": "dlx",
      "type": "direct",
      "durable": true,
      "auto_delete": false
    }
  ],
  "queues": [
    {
      "name": "pdf.uploaded",
      "durable": true,
      "arguments": {
        "x-dead-letter-exchange": "dlx",
        "x-dead-letter-routing-key": "failed"
      }
    },
    {
      "name": "images.ready",
      "durable": true,
      "arguments": {
        "x-dead-letter-exchange": "dlx",
        "x-dead-letter-routing-key": "failed"
      }
    },
    {
      "name": "processing.complete",
      "durable": true
    },
    {
      "name": "failed-jobs",
      "durable": true,
      "arguments": {
        "x-message-ttl": 604800000
      }
    }
  ],
  "bindings": [
    {
      "source": "documents",
      "destination": "pdf.uploaded",
      "routing_key": "pdf.uploaded"
    },
    {
      "source": "documents",
      "destination": "images.ready",
      "routing_key": "images.ready"
    },
    {
      "source": "dlx",
      "destination": "failed-jobs",
      "routing_key": "failed"
    }
  ],
  "policies": [
    {
      "name": "ha-policy",
      "pattern": ".*",
      "definition": {
        "ha-mode": "exactly",
        "ha-params": 2,
        "ha-sync-mode": "automatic"
      }
    }
  ]
}
```

### RabbitMQ Config File
```ini
# File: config/rabbitmq/rabbitmq.conf
# Network Configuration
listeners.tcp.default = 5672
management.tcp.port = 15672

# Memory Management
vm_memory_high_watermark.relative = 0.6
disk_free_limit.absolute = 5GB

# Connection Limits
channel_max = 2047
heartbeat = 60

# Message TTL
message_ttl = 3600000

# Management Plugin
management.load_definitions = /etc/rabbitmq/definitions.json

# Clustering (for production)
cluster_formation.peer_discovery_backend = rabbit_peer_discovery_classic_config
cluster_formation.classic_config.nodes.1 = rabbit@rabbitmq1
cluster_formation.classic_config.nodes.2 = rabbit@rabbitmq2
```

---

## CI/CD Pipeline

### GitHub Actions Workflow
```yaml
# File: .github/workflows/ci-cd.yml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]
  release:
    types: [created]

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: ${{ github.repository }}

jobs:
  # Linting and Code Quality
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run linting
        run: npm run lint
      
      - name: Run type checking
        run: npm run type-check
      
      - name: Security audit
        run: npm audit --audit-level=moderate

  # Testing
  test:
    runs-on: ubuntu-latest
    needs: quality
    
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: test
          POSTGRES_DB: test_db
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 5432:5432
      
      redis:
        image: redis:7
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 6379:6379
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Setup database
        run: |
          cd apps/api
          npx prisma migrate deploy
          npx prisma db seed
        env:
          DATABASE_URL: postgresql://postgres:test@localhost:5432/test_db
      
      - name: Run unit tests
        run: npm run test:unit -- --coverage
        env:
          DATABASE_URL: postgresql://postgres:test@localhost:5432/test_db
          REDIS_URL: redis://localhost:6379
      
      - name: Run integration tests
        run: npm run test:integration
        env:
          DATABASE_URL: postgresql://postgres:test@localhost:5432/test_db
          REDIS_URL: redis://localhost:6379
      
      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info
          flags: unittests
          name: codecov-umbrella

  # E2E Testing
  e2e:
    runs-on: ubuntu-latest
    needs: test
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Install Playwright
        run: npx playwright install --with-deps
      
      - name: Start services
        run: |
          docker-compose up -d
          npm run dev &
          npx wait-on http://localhost:3000 http://localhost:3333/health
      
      - name: Run E2E tests
        run: npm run test:e2e
      
      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 30

  # Build and Push Docker Images
  build:
    runs-on: ubuntu-latest
    needs: [test, e2e]
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    
    permissions:
      contents: read
      packages: write
    
    strategy:
      matrix:
        service: [web, api, ai-worker]
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3
      
      - name: Log in to GitHub Container Registry
        uses: docker/login-action@v3
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      
      - name: Extract metadata
        id: meta
        uses: docker/metadata-action@v5
        with:
          images: ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}-${{ matrix.service }}
          tags: |
            type=ref,event=branch
            type=ref,event=pr
            type=semver,pattern={{version}}
            type=semver,pattern={{major}}.{{minor}}
            type=sha
      
      - name: Build and push Docker image
        uses: docker/build-push-action@v5
        with:
          context: .
          file: ./apps/${{ matrix.service }}/Dockerfile
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          build-args: |
            VERSION=${{ github.sha }}
            BUILD_DATE=${{ github.event.head_commit.timestamp }}

  # Deploy to Production
  deploy:
    runs-on: ubuntu-latest
    needs: build
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    environment: production
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Deploy to production
        run: |
          # SSH to production server
          ssh -o StrictHostKeyChecking=no ${{ secrets.PROD_USER }}@${{ secrets.PROD_HOST }} << 'EOF'
            cd /opt/olgulve
            git pull origin main
            docker-compose -f docker-compose.yml -f docker-compose.prod.yml pull
            docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps --scale api=3 --scale web=2
            docker system prune -f
          EOF
      
      - name: Run smoke tests
        run: |
          npm run test:smoke
        env:
          APP_URL: https://olgulve.dk
      
      - name: Notify deployment
        uses: 8398a7/action-slack@v3
        with:
          status: ${{ job.status }}
          text: 'Deployment to production completed'
          webhook_url: ${{ secrets.SLACK_WEBHOOK }}
        if: always()
```

---

## Nginx Configuration

### Main Nginx Config
```nginx
# File: nginx/nginx.conf
user nginx;
worker_processes auto;
error_log /var/log/nginx/error.log warn;
pid /var/run/nginx.pid;

events {
    worker_connections 1024;
    use epoll;
    multi_accept on;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    
    # Logging
    log_format main '$remote_addr - $remote_user [$time_local] "$request" '
                    '$status $body_bytes_sent "$http_referer" '
                    '"$http_user_agent" "$http_x_forwarded_for"';
    
    access_log /var/log/nginx/access.log main;
    
    # Performance
    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout 65;
    types_hash_max_size 2048;
    client_max_body_size 100M;
    
    # Gzip
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript 
               application/json application/javascript application/xml+rss 
               application/rss+xml application/atom+xml image/svg+xml 
               text/javascript application/x-javascript application/x-font-ttf 
               application/vnd.ms-fontobject font/opentype;
    
    # Rate limiting
    limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=web_limit:10m rate=30r/s;
    
    # Cache
    proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=api_cache:10m 
                     max_size=1g inactive=60m use_temp_path=off;
    
    # Include site configurations
    include /etc/nginx/conf.d/*.conf;
}
```

### Site Configuration
```nginx
# File: nginx/conf.d/default.conf
upstream web_backend {
    least_conn;
    server web:3000 max_fails=3 fail_timeout=30s;
}

upstream api_backend {
    least_conn;
    server api:3333 max_fails=3 fail_timeout=30s;
}

server {
    listen 80;
    server_name olgulve.dk www.olgulve.dk;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name olgulve.dk www.olgulve.dk;
    
    # SSL Configuration
    ssl_certificate /etc/nginx/ssl/cert.pem;
    ssl_certificate_key /etc/nginx/ssl/key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;
    
    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    
    # Web Application
    location / {
        proxy_pass http://web_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Rate limiting
        limit_req zone=web_limit burst=20 nodelay;
    }
    
    # API
    location /api {
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass http://api_backend;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Rate limiting
        limit_req zone=api_limit burst=5 nodelay;
        
        # Caching for GET requests
        proxy_cache api_cache;
        proxy_cache_valid 200 1m;
        proxy_cache_key "$scheme$request_method$host$request_uri";
        proxy_cache_use_stale error timeout invalid_header updating;
    }
    
    # WebSocket
    location /ws {
        proxy_pass http://api_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    
    # Static files
    location /static {
        alias /var/www/static;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

---

## Monitoring & Observability

### Prometheus Configuration
```yaml
# File: monitoring/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'node-exporter'
    static_configs:
      - targets: ['node-exporter:9100']
  
  - job_name: 'postgres-exporter'
    static_configs:
      - targets: ['postgres-exporter:9187']
  
  - job_name: 'redis-exporter'
    static_configs:
      - targets: ['redis-exporter:9121']
  
  - job_name: 'rabbitmq-exporter'
    static_configs:
      - targets: ['rabbitmq:15692']
  
  - job_name: 'nginx-exporter'
    static_configs:
      - targets: ['nginx-exporter:9113']
  
  - job_name: 'api-metrics'
    static_configs:
      - targets: ['api:3333']
    metrics_path: '/metrics'
```

### Docker Compose for Monitoring
```yaml
# File: docker-compose.monitoring.yml
version: '3.8'

services:
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
    ports:
      - "9090:9090"
    networks:
      - olgulve-network

  grafana:
    image: grafana/grafana:latest
    container_name: grafana
    environment:
      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_PASSWORD}
      GF_INSTALL_PLUGINS: grafana-piechart-panel
    volumes:
      - grafana_data:/var/lib/grafana
      - ./monitoring/grafana/dashboards:/etc/grafana/provisioning/dashboards
      - ./monitoring/grafana/datasources:/etc/grafana/provisioning/datasources
    ports:
      - "3001:3000"
    networks:
      - olgulve-network

  node-exporter:
    image: prom/node-exporter:latest
    container_name: node-exporter
    volumes:
      - /proc:/host/proc:ro
      - /sys:/host/sys:ro
      - /:/rootfs:ro
    command:
      - '--path.procfs=/host/proc'
      - '--path.sysfs=/host/sys'
      - '--collector.filesystem.mount-points-exclude=^/(sys|proc|dev|host|etc)($$|/)'
    ports:
      - "9100:9100"
    networks:
      - olgulve-network

  postgres-exporter:
    image: prometheuscommunity/postgres-exporter:latest
    container_name: postgres-exporter
    environment:
      DATA_SOURCE_NAME: "postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}?sslmode=disable"
    ports:
      - "9187:9187"
    networks:
      - olgulve-network

volumes:
  prometheus_data:
  grafana_data:
```

---

## Production Deployment

### Deployment Script
```bash
#!/bin/bash
# File: scripts/deploy.sh

set -e

# Configuration
ENVIRONMENT=${1:-production}
VERSION=${2:-latest}

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${GREEN}Starting deployment to ${ENVIRONMENT}...${NC}"

# Pre-deployment checks
pre_deploy_checks() {
    echo -e "${YELLOW}Running pre-deployment checks...${NC}"
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        echo -e "${RED}Docker is not installed${NC}"
        exit 1
    fi
    
    # Check database connectivity
    docker-compose exec -T postgres pg_isready || {
        echo -e "${RED}Database is not ready${NC}"
        exit 1
    }
    
    # Run tests
    npm run test:smoke || {
        echo -e "${RED}Smoke tests failed${NC}"
        exit 1
    }
}

# Backup database
backup_database() {
    echo -e "${YELLOW}Creating database backup...${NC}"
    ./scripts/backup.sh
}

# Deploy application
deploy() {
    echo -e "${YELLOW}Deploying version ${VERSION}...${NC}"
    
    # Pull latest images
    docker-compose -f docker-compose.yml -f docker-compose.prod.yml pull
    
    # Run database migrations
    docker-compose exec -T api npx prisma migrate deploy
    
    # Rolling update
    docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d \
        --no-deps \
        --scale api=3 \
        --scale web=2 \
        --scale ai-worker=4
    
    # Wait for health checks
    sleep 10
    
    # Verify deployment
    curl -f http://localhost:3000/health || {
        echo -e "${RED}Health check failed${NC}"
        rollback
        exit 1
    }
}

# Rollback on failure
rollback() {
    echo -e "${RED}Rolling back deployment...${NC}"
    docker-compose -f docker-compose.yml -f docker-compose.prod.yml \
        up -d --force-recreate
}

# Post-deployment tasks
post_deploy() {
    echo -e "${YELLOW}Running post-deployment tasks...${NC}"
    
    # Clear caches
    docker-compose exec -T redis redis-cli FLUSHALL
    
    # Warm up caches
    curl http://localhost:3000/ > /dev/null
    
    # Clean up old images
    docker system prune -f
}

# Main execution
main() {
    pre_deploy_checks
    backup_database
    deploy
    post_deploy
    
    echo -e "${GREEN}Deployment completed successfully!${NC}"
}

main
```

---

## Security Hardening

### Environment Variables Template
```env
# File: .env.production
# Database
POSTGRES_USER=olgulve_prod
POSTGRES_PASSWORD=<strong-password>
POSTGRES_DB=olgulve_production

# Redis
REDIS_PASSWORD=<strong-password>

# RabbitMQ
RABBITMQ_USER=admin
RABBITMQ_PASSWORD=<strong-password>

# MinIO
MINIO_ROOT_USER=admin
MINIO_ROOT_PASSWORD=<strong-password>

# Application
NODE_ENV=production
JWT_SECRET=<strong-secret>
NEXTAUTH_SECRET=<strong-secret>
NEXTAUTH_URL=https://olgulve.dk

# Monitoring
GRAFANA_PASSWORD=<strong-password>

# External Services
DROPBOX_ACCESS_TOKEN=<token>
GITHUB_TOKEN=<token>
SLACK_WEBHOOK=<webhook-url>
```

### Security Checklist
- [ ] All secrets in environment variables
- [ ] SSL certificates configured
- [ ] Rate limiting enabled
- [ ] CORS properly configured
- [ ] Security headers set
- [ ] Database connections use SSL
- [ ] Regular security updates
- [ ] Backup encryption enabled
- [ ] Audit logging enabled
- [ ] Intrusion detection configured