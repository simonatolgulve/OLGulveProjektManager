# OL Gulve Project Manager - Production Deployment Guide

## Overview

This guide provides comprehensive instructions for deploying the OL Gulve Project Manager system to production with optimized Docker containers, SSL termination, security hardening, and automated health monitoring.

## Production Architecture

The production deployment consists of the following optimized services:

### Application Services
- **Web Frontend**: Next.js application with standalone build and security hardening
- **API Backend**: Express.js with TypeScript, optimized for production performance
- **AI Services**: Python FastAPI with ML models and computer vision capabilities

### Infrastructure Services
- **NGINX**: Load balancer with SSL termination and security headers
- **PostgreSQL**: Database with production tuning and connection pooling
- **Redis**: Cache layer with memory optimization
- **RabbitMQ**: Message queue for async processing
- **MinIO**: Object storage for documents and files

### Security Features
- Non-root containers with minimal attack surface
- Multi-stage Docker builds for smaller image sizes
- SSL/TLS encryption with automatic certificate management
- Security headers and CORS protection
- Rate limiting and connection throttling

## Quick Start

### 1. Prerequisites

Ensure you have the following installed:
- Docker 20.10+ with BuildKit support
- Docker Compose 2.0+
- Git
- OpenSSL (for certificate generation)

### 2. Clone and Setup

```bash
git clone <repository-url>
cd OLGulveProjektManager
```

### 3. Configure Environment

```bash
# Copy and configure production environment
cp .env.production.example .env.production
# Edit .env.production with your production values
nano .env.production
```

### 4. Deploy to Production

```bash
# Run the automated deployment script
./scripts/deploy-production.sh
```

## Manual Deployment Steps

### Step 1: Environment Configuration

Create `.env.production` file with the following required variables:

```bash
# Database
POSTGRES_DB=olgulve_db
POSTGRES_USER=olgulve
POSTGRES_PASSWORD=your_secure_password

# Authentication
JWT_SECRET=your_jwt_secret_32_chars_minimum
NEXTAUTH_SECRET=your_nextauth_secret_32_chars

# Application URLs
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
NEXTAUTH_URL=https://app.yourdomain.com

# Storage and Messaging
REDIS_PASSWORD=your_redis_password
RABBITMQ_PASSWORD=your_rabbitmq_password
MINIO_ACCESS_KEY=your_minio_access_key
MINIO_SECRET_KEY=your_minio_secret_key
```

### Step 2: SSL Certificate Setup

#### Option A: Let's Encrypt (Recommended for Production)

```bash
# Initial certificate generation
docker run --rm -v /etc/letsencrypt:/etc/letsencrypt -v /var/www/certbot:/var/www/certbot certbot/certbot certonly --webroot -w /var/www/certbot -d yourdomain.com
```

#### Option B: Self-signed (Development/Testing)

```bash
# Generate self-signed certificates
mkdir -p ssl/{certs,private}
openssl req -x509 -nodes -days 365 -newkey rsa:4096 \
    -keyout ssl/private/key.pem \
    -out ssl/certs/cert.pem \
    -subj "/C=NO/ST=Oslo/L=Oslo/O=OL Gulve/CN=yourdomain.com"
```

### Step 3: Build Production Images

```bash
# Build all production images
docker-compose -f docker-compose.production.yml build --no-cache
```

### Step 4: Deploy Services

```bash
# Start infrastructure services first
docker-compose -f docker-compose.production.yml up -d postgres redis rabbitmq minio

# Wait for infrastructure to be ready (30 seconds)
sleep 30

# Start application services
docker-compose -f docker-compose.production.yml up -d pgbouncer api ai-services web nginx certbot
```

### Step 5: Run Database Migrations

```bash
# Run Prisma migrations
docker-compose -f docker-compose.production.yml exec api npx prisma migrate deploy
```

### Step 6: Verify Deployment

```bash
# Run health checks
./scripts/health-check.sh --report
```

## Production Dockerfiles

### Security Features

All production Dockerfiles include:

- **Multi-stage builds** for minimal image size
- **Non-root users** with proper UID/GID mapping
- **Security updates** applied during build
- **Minimal attack surface** with only essential packages
- **Health checks** for monitoring
- **Proper signal handling** with dumb-init/tini
- **Optimized caching** for faster builds

### Image Specifications

#### Web Frontend (`apps/web/Dockerfile.production`)
- Base: `node:20-alpine` with security updates
- Build optimizations: Standalone Next.js build
- Security: Non-root user (uid: 10001)
- Size: ~150MB (optimized from ~800MB)
- Health check: `/api/health` endpoint

#### API Backend (`apps/api/Dockerfile.production`)
- Base: `node:20-alpine` with build tools
- Features: TypeScript compilation, Prisma client generation
- Security: Non-root user, dependency validation
- Size: ~200MB (optimized from ~1GB)
- Health check: `/health` endpoint

#### AI Services (`apps/ai-services/Dockerfile.production`)
- Base: `python:3.11-slim-bookworm` with ML libraries
- Features: PyTorch, OpenCV, OCR capabilities
- Security: Virtual environment isolation, non-root
- Size: ~2GB (optimized for ML workloads)
- Health check: `/health` endpoint with model validation

#### NGINX Load Balancer (`nginx/Dockerfile.production`)
- Base: `nginx:1.25-alpine` with security modules
- Features: SSL termination, security headers, rate limiting
- Security: Custom user, certificate management
- Size: ~50MB
- Health check: Internal health endpoint

#### Redis Cache (`redis/Dockerfile.production`)
- Base: `redis:7-alpine` with custom configuration
- Features: Memory optimization, persistence options
- Security: Password auth, non-root execution
- Size: ~40MB
- Health check: Redis PING with memory validation

## SSL and Certificate Management

### Automatic Certificate Renewal

The deployment includes automatic SSL certificate renewal via Certbot:

```bash
# Certificates are renewed daily and deployed automatically
# Check certificate status
docker-compose -f docker-compose.production.yml logs certbot
```

### Manual Certificate Management

```bash
# Force certificate renewal
docker-compose -f docker-compose.production.yml exec certbot certbot renew --force-renewal

# Check certificate expiration
openssl x509 -in ssl/certs/cert.pem -noout -dates
```

## Monitoring and Health Checks

### Automated Health Monitoring

```bash
# Run comprehensive health checks
./scripts/health-check.sh

# Generate detailed health report
./scripts/health-check.sh --report

# Monitor in real-time
watch -n 30 ./scripts/health-check.sh
```

### Service Health Endpoints

- **NGINX**: `http://localhost/health`
- **API**: `http://localhost:3333/health`
- **Web**: `http://localhost:3000/api/health`
- **AI Services**: `http://localhost:8000/health`

### Container Health Status

```bash
# Check Docker health status
docker-compose -f docker-compose.production.yml ps

# View resource usage
docker stats --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}"
```

## Backup and Recovery

### Automated Backups

```bash
# Run full backup
./scripts/backup-production.sh

# Run backup with detailed report
./scripts/backup-production.sh --report

# Set custom retention period
./scripts/backup-production.sh --retention 60
```

### Backup Contents

The backup script creates comprehensive backups including:
- PostgreSQL database (compressed)
- Redis data and configuration
- MinIO object storage
- RabbitMQ definitions
- SSL certificates and configuration
- Application logs
- Docker configurations

### Restore Procedure

```bash
# Stop services
docker-compose -f docker-compose.production.yml down

# Restore database
gunzip < backups/TIMESTAMP/database.sql.gz | docker-compose -f docker-compose.production.yml exec -T postgres psql -U olgulve -d olgulve_db

# Restore configurations
cp -r backups/TIMESTAMP/config/* .

# Restart services
docker-compose -f docker-compose.production.yml up -d
```

## Performance Optimization

### Database Tuning

PostgreSQL is configured with production optimizations:
- Max connections: 200
- Shared buffers: 256MB
- Effective cache size: 1GB
- Work memory optimized for concurrent queries

### Redis Configuration

- Memory limit: 1GB with LRU eviction
- Optimized for caching workloads
- No persistence for pure cache usage

### NGINX Optimization

- Worker processes: Auto-scaled to CPU cores
- Connection limits and rate limiting
- Gzip compression for static assets
- Browser caching headers

## Security Hardening

### Network Security

- Internal backend network for database communication
- CORS protection with strict origin validation
- Rate limiting on API endpoints
- SSL/TLS termination with modern ciphers

### Container Security

- All containers run as non-root users
- Minimal base images with security updates
- Read-only root filesystems where possible
- Resource limits to prevent DoS

### Application Security

- JWT token validation and rotation
- Input validation and sanitization
- SQL injection prevention with Prisma ORM
- XSS protection headers

## Troubleshooting

### Common Issues

#### Services Won't Start
```bash
# Check logs
docker-compose -f docker-compose.production.yml logs [service_name]

# Check resource usage
docker system df
docker system events

# Rebuild containers
docker-compose -f docker-compose.production.yml build --no-cache [service_name]
```

#### Database Connection Issues
```bash
# Check PostgreSQL status
docker-compose -f docker-compose.production.yml exec postgres pg_isready

# Check PgBouncer connections
docker-compose -f docker-compose.production.yml exec pgbouncer psql -h localhost -p 6432 -U olgulve -d olgulve_db
```

#### SSL Certificate Issues
```bash
# Check certificate validity
openssl x509 -in ssl/certs/cert.pem -text -noout

# Test SSL connection
openssl s_client -connect localhost:443 -servername yourdomain.com
```

#### High Memory Usage
```bash
# Check container memory usage
docker stats --no-stream

# Restart memory-intensive services
docker-compose -f docker-compose.production.yml restart ai-services
```

### Log Analysis

```bash
# View aggregated logs
docker-compose -f docker-compose.production.yml logs -f

# Filter logs by service
docker-compose -f docker-compose.production.yml logs -f api

# Export logs for analysis
docker-compose -f docker-compose.production.yml logs --no-color > application.log
```

## Scaling and Load Balancing

### Horizontal Scaling

```bash
# Scale API service
docker-compose -f docker-compose.production.yml up -d --scale api=3

# Scale AI services
docker-compose -f docker-compose.production.yml up -d --scale ai-services=2
```

### Load Balancer Configuration

NGINX is configured with:
- Upstream health checks
- Session affinity where needed
- Failover between replicas
- Circuit breaker patterns

## Maintenance

### Regular Maintenance Tasks

1. **Daily**: Automated backups and health checks
2. **Weekly**: Log rotation and cleanup
3. **Monthly**: Security updates and dependency updates
4. **Quarterly**: Performance review and optimization

### Update Procedure

```bash
# Pull latest code
git pull origin main

# Rebuild images
docker-compose -f docker-compose.production.yml build

# Rolling update
docker-compose -f docker-compose.production.yml up -d --no-deps api web ai-services

# Run health checks
./scripts/health-check.sh
```

## Support

For production deployment support:
- Review logs: `./scripts/health-check.sh --report`
- Check system status: `docker-compose -f docker-compose.production.yml ps`
- Monitor resources: `docker stats`
- Backup before changes: `./scripts/backup-production.sh`

## Security Considerations

- Change all default passwords before deployment
- Use strong SSL certificates from a trusted CA
- Regularly update container images
- Monitor for security vulnerabilities
- Implement proper network segmentation
- Enable audit logging for compliance