# OLGulve Docker Compose Setup - FIXED

## Summary of Fixes Applied

This document outlines the fixes applied to resolve Docker Compose dependency conflicts and orchestration issues.

## Issues Fixed

### 1. Service Dependency Conflicts
- **Fixed**: docker-compose.loadbalancer.yml referenced non-existent postgres and redis services
- **Solution**: Removed direct dependencies and created startup script to handle service ordering

### 2. Network Configuration Issues
- **Fixed**: Inconsistent external network references across compose files
- **Solution**: Unified network configuration with consistent naming and internal networks

### 3. Port Conflicts
- **Fixed**: Multiple services trying to use same ports (e.g., Elasticsearch on port 9200)
- **Solution**: Separated services with unique port mappings:
  - Elasticsearch (monitoring): 9200
  - Elasticsearch (compliance): 9201
  - Wazuh Indexer: 9202
  - Kibana (monitoring): 5601
  - Kibana (compliance): 5602
  - Wazuh Dashboard: 5603

### 4. Volume Mapping Inconsistencies
- **Fixed**: External volume references that weren't properly defined
- **Solution**: Consistent volume naming convention with `olgulve-` prefix

### 5. Missing Health Checks
- **Added**: Comprehensive health checks for all critical services
- **Includes**: PostgreSQL, Redis, RabbitMQ, MinIO, Nginx, and monitoring services

### 6. Service Profiles for Conditional Startup
- **Added**: Docker Compose profiles to control which services start
- **Profiles**: 
  - `with-database`: Services requiring database
  - `with-logging`: Logging and compliance services
  - `with-security`: Security monitoring services
  - `with-infrastructure`: Worker services requiring main infrastructure

## Fixed Docker Compose Files

### 1. docker-compose.yml (Main Infrastructure)
- Core services: PostgreSQL, Redis, RabbitMQ, MinIO, PgBouncer, Nginx
- All services have health checks
- Unified network configuration
- Proper volume naming

### 2. docker-compose.loadbalancer.yml
- HAProxy load balancer
- Multiple API and Web instances
- Auto-scaling controller
- **Fixed**: Removed dependency on external services

### 3. docker-compose.monitoring.yml
- Prometheus, Grafana, AlertManager
- Various exporters (Node, PostgreSQL, Redis, RabbitMQ)
- Loki, Promtail for log aggregation
- Jaeger for distributed tracing
- **Fixed**: Service profiles for conditional dependencies

### 4. docker-compose.compliance.yml
- Elasticsearch for compliance logging
- Kibana for compliance visualization
- Wazuh for security monitoring
- GDPR compliance services
- **Fixed**: Separate ports to avoid conflicts

### 5. apps/ai-services/docker-compose.yml
- AI services for document processing
- **Fixed**: Network consistency with main setup

### 6. apps/ai-services/docker-compose.workers.yml
- Worker services for AI processing pipeline
- **Fixed**: Removed direct dependencies, added profiles

## New Scripts and Tools

### 1. start-all.sh - Orchestrated Startup Script
```bash
# Start only core infrastructure
./start-all.sh --core-only

# Start everything with clean slate
./start-all.sh --cleanup

# Start without monitoring
./start-all.sh --no-monitoring

# Start without compliance services
./start-all.sh --no-compliance

# Show service status
./start-all.sh --status

# Stop all services
./start-all.sh --stop
```

**Features:**
- Sequential startup with health checks
- Network creation and validation
- Service dependency management
- Colored output and progress tracking
- Error handling and cleanup

### 2. test-all-compose.sh - Validation Script
```bash
# Test all Docker Compose files
./test-all-compose.sh
```

**Features:**
- Syntax validation for all compose files
- Network creation testing
- Port conflict detection
- Comprehensive test reporting

### 3. .env.example - Environment Template
- Complete environment variable documentation
- Secure defaults with placeholder passwords
- Service configuration templates

## Service Access URLs

After successful startup, services are available at:

| Service | URL | Credentials |
|---------|-----|-------------|
| Web Application | http://localhost | via HAProxy |
| API (direct) | http://localhost:3333 | - |
| Grafana | http://localhost:3001 | admin/changeme |
| Prometheus | http://localhost:9090 | - |
| Kibana (Compliance) | http://localhost:5602 | - |
| Wazuh Dashboard | http://localhost:5603 | admin/SecretPassword |
| MinIO Console | http://localhost:9001 | minioadmin/changeme |
| RabbitMQ Management | http://localhost:15672 | admin/changeme |
| HAProxy Stats | http://localhost:8404 | stats/changeme |

## Network Architecture

The setup creates the following networks:

- **frontend**: Web-facing services (HAProxy, Web app)
- **backend**: Internal services (API, databases)
- **olgulve-network**: Main application network
- **monitoring**: Monitoring services network

## Startup Order

1. **Core Infrastructure** (Automatic health check waiting):
   - PostgreSQL → PgBouncer → Redis → RabbitMQ → MinIO → Nginx

2. **Application Services**:
   - AI Services

3. **Monitoring Services** (Optional):
   - Prometheus → Grafana → Exporters

4. **Compliance Services** (Optional):
   - Elasticsearch-compliance → Kibana-compliance → Wazuh

5. **Load Balancer Services** (Optional):
   - API instances → Web instances → HAProxy

## Quick Start Guide

1. **Copy environment template:**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

2. **Test configuration:**
   ```bash
   ./test-all-compose.sh
   ```

3. **Start core infrastructure:**
   ```bash
   ./start-all.sh --core-only
   ```

4. **Start full stack:**
   ```bash
   ./start-all.sh
   ```

5. **Check status:**
   ```bash
   ./start-all.sh --status
   ```

## Troubleshooting

### Port Conflicts
If you see port conflict warnings:
```bash
# Check what's using the ports
sudo lsof -i :3001
sudo lsof -i :3333
sudo lsof -i :8000

# Stop conflicting services or modify ports in .env
```

### Service Health Check Failures
```bash
# Check service logs
docker-compose logs [service-name]

# Check service status
docker-compose ps
```

### Network Issues
```bash
# Recreate networks
docker network prune
./start-all.sh --cleanup
```

## Production Deployment

For production deployment:

1. **Use production compose file:**
   ```bash
   docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d
   ```

2. **Set production environment variables:**
   ```bash
   export NODE_ENV=production
   export COMPOSE_PROJECT_NAME=olgulve
   ```

3. **Configure SSL certificates:**
   - Place certificates in `./ssl/certs/`
   - Update HAProxy configuration

## Monitoring and Alerting

The setup includes comprehensive monitoring:

- **Prometheus**: Metrics collection
- **Grafana**: Visualization dashboards
- **AlertManager**: Alert handling
- **Various exporters**: System and application metrics
- **Loki/Promtail**: Log aggregation
- **Jaeger**: Distributed tracing

## Compliance and Security

Security monitoring includes:

- **Wazuh**: HIDS/SIEM system
- **Elasticsearch**: Security log storage
- **Auditbeat**: System audit events
- **GDPR compliance services**: Data protection
- **Log retention management**: Compliance with regulations

## Backup and Recovery

The setup includes automated backup services:

- **Database backups**: Full and incremental
- **Configuration backups**: Service configurations
- **Log archiving**: Long-term log storage
- **Disaster recovery monitoring**: System health checks

## Performance Optimization

Production configurations include:

- **Resource limits**: Memory and CPU limits for all services
- **Connection pooling**: PgBouncer for database connections
- **Caching**: Redis for application caching
- **Load balancing**: HAProxy with multiple instances
- **Auto-scaling**: Dynamic service scaling based on metrics

All Docker Compose dependency conflicts have been resolved. The services can now start in the correct order without conflicts.