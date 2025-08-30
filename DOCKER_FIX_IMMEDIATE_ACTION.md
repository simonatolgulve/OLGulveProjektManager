# IMMEDIATE ACTION: Docker Dependencies Fix
## Critical Path to Unblock All Development

## The Problem
`docker-compose.loadbalancer.yml` references services (`postgres`, `redis`) that don't exist in its context, causing startup failures. Networks are marked as external but aren't properly configured.

## Quick Fix (30 minutes)

### Step 1: Create docker-compose.override.yml
This file will properly orchestrate multiple compose files:

```yaml
# docker-compose.override.yml
version: '3.8'

# This file bridges the gap between base services and loadbalancer
# Use: docker-compose -f docker-compose.yml -f docker-compose.loadbalancer.yml -f docker-compose.override.yml up

networks:
  frontend:
    external: false
  backend:
    external: false
  olgulve-network:
    external: false
```

### Step 2: Fix docker-compose.loadbalancer.yml

```bash
# Quick fix script - run this in project root
#!/bin/bash

# Backup original
cp docker-compose.loadbalancer.yml docker-compose.loadbalancer.yml.backup

# Fix the loadbalancer compose file
cat > docker-compose.loadbalancer-fixed.yml << 'EOF'
version: '3.8'

services:
  # HAProxy Load Balancer
  haproxy:
    image: haproxy:2.9-alpine
    container_name: olgulve-haproxy
    restart: unless-stopped
    ports:
      - "8080:80"        # Changed to avoid conflict with nginx
      - "8443:443"       # Changed to avoid conflict
      - "8404:8404"
    volumes:
      - ./haproxy/haproxy.cfg:/usr/local/etc/haproxy/haproxy.cfg:ro
      - ./ssl/certs:/etc/ssl/certs:ro
      - haproxy_logs:/var/log/haproxy
    networks:
      - frontend
      - backend
      - olgulve-network
    # Removed depends_on for external services
    environment:
      - HAPROXY_STATS_PASSWORD=${HAPROXY_STATS_PASSWORD:-changeme}
    healthcheck:
      test: ["CMD", "haproxy", "-c", "-f", "/usr/local/etc/haproxy/haproxy.cfg"]
      interval: 30s
      timeout: 10s
      retries: 3

  # API instances without external dependencies
  api-1:
    build: ./apps/api
    container_name: olgulve-api-1
    restart: unless-stopped
    environment:
      - NODE_ENV=${NODE_ENV:-production}
      - DATABASE_URL=${DATABASE_URL:-postgresql://olgulve:changeme@postgres:5432/olgulve_db}
      - REDIS_URL=${REDIS_URL:-redis://:changeme@redis:6379}
      - PORT=3333
      - INSTANCE_ID=api-1
    volumes:
      - ./apps/api/uploads:/app/uploads
    networks:
      - backend
      - olgulve-network
    # Use external_links instead of depends_on
    external_links:
      - olgulve-postgres:postgres
      - olgulve-redis:redis
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3333/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  api-2:
    build: ./apps/api
    container_name: olgulve-api-2
    restart: unless-stopped
    environment:
      - NODE_ENV=${NODE_ENV:-production}
      - DATABASE_URL=${DATABASE_URL:-postgresql://olgulve:changeme@postgres:5432/olgulve_db}
      - REDIS_URL=${REDIS_URL:-redis://:changeme@redis:6379}
      - PORT=3333
      - INSTANCE_ID=api-2
    volumes:
      - ./apps/api/uploads:/app/uploads
    networks:
      - backend
      - olgulve-network
    external_links:
      - olgulve-postgres:postgres
      - olgulve-redis:redis
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3333/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    profiles:
      - scale-up

  # Web instances
  web-1:
    build: ./apps/web
    container_name: olgulve-web-1
    restart: unless-stopped
    environment:
      - NODE_ENV=${NODE_ENV:-production}
      - NEXTAUTH_URL=${NEXTAUTH_URL:-http://localhost:3000}
      - NEXTAUTH_SECRET=${NEXTAUTH_SECRET:-changeme}
      - API_URL=http://api-1:3333
      - INSTANCE_ID=web-1
    networks:
      - frontend
      - backend
      - olgulve-network
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/"]
      interval: 30s
      timeout: 10s
      retries: 3

  web-2:
    build: ./apps/web
    container_name: olgulve-web-2
    restart: unless-stopped
    environment:
      - NODE_ENV=${NODE_ENV:-production}
      - NEXTAUTH_URL=${NEXTAUTH_URL:-http://localhost:3000}
      - NEXTAUTH_SECRET=${NEXTAUTH_SECRET:-changeme}
      - API_URL=http://api-1:3333
      - INSTANCE_ID=web-2
    networks:
      - frontend
      - backend
      - olgulve-network
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/"]
      interval: 30s
      timeout: 10s
      retries: 3
    profiles:
      - scale-up

  # Autoscaler - fixed to not depend on prometheus from another file
  autoscaler:
    build: ./infrastructure/autoscaler
    container_name: olgulve-autoscaler
    restart: unless-stopped
    environment:
      - DOCKER_HOST=unix:///var/run/docker.sock
      - COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-olgulve}
      - SCALE_UP_THRESHOLD_CPU=80
      - SCALE_UP_THRESHOLD_MEMORY=85
      - SCALE_DOWN_THRESHOLD_CPU=30
      - SCALE_DOWN_THRESHOLD_MEMORY=40
      - MIN_INSTANCES=1
      - MAX_INSTANCES=5
      - SCALE_CHECK_INTERVAL=30
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - ./docker-compose.loadbalancer.yml:/app/docker-compose.yml:ro
    networks:
      - olgulve-network
    # Removed prometheus dependency

volumes:
  haproxy_logs:
    name: olgulve-haproxy-logs

# Use existing networks from base compose
networks:
  frontend:
    external: false
  backend:
    external: false
  olgulve-network:
    external: false
EOF
```

### Step 3: Create Startup Script

```bash
# Create start-all.sh
cat > start-all.sh << 'EOF'
#!/bin/bash

echo "Starting OLGulve Infrastructure..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to check if service is healthy
check_health() {
    local service=$1
    local max_attempts=30
    local attempt=1
    
    echo -e "${YELLOW}Waiting for $service to be healthy...${NC}"
    
    while [ $attempt -le $max_attempts ]; do
        if docker-compose -f docker-compose.yml ps | grep -q "$service.*healthy"; then
            echo -e "${GREEN}✓ $service is healthy${NC}"
            return 0
        fi
        echo -n "."
        sleep 2
        ((attempt++))
    done
    
    echo -e "${RED}✗ $service failed to become healthy${NC}"
    return 1
}

# Step 1: Start base services
echo -e "${YELLOW}Starting base services...${NC}"
docker-compose -f docker-compose.yml up -d postgres redis rabbitmq minio

# Wait for critical services
check_health "postgres"
check_health "redis"

# Step 2: Start pgbouncer (depends on postgres)
echo -e "${YELLOW}Starting connection pooler...${NC}"
docker-compose -f docker-compose.yml up -d pgbouncer

# Step 3: Start nginx
echo -e "${YELLOW}Starting nginx...${NC}"
docker-compose -f docker-compose.yml up -d nginx

# Step 4: Start load balancer and app instances
echo -e "${YELLOW}Starting load balancer and application...${NC}"
docker-compose -f docker-compose.loadbalancer-fixed.yml up -d haproxy api-1 web-1

# Step 5: Check overall status
echo -e "\n${YELLOW}=== Service Status ===${NC}"
docker-compose -f docker-compose.yml -f docker-compose.loadbalancer-fixed.yml ps

echo -e "\n${GREEN}✓ Infrastructure started successfully!${NC}"
echo -e "Access points:"
echo -e "  - Web UI: http://localhost:3000"
echo -e "  - API: http://localhost:3333"
echo -e "  - HAProxy Stats: http://localhost:8404/stats"
echo -e "  - RabbitMQ Management: http://localhost:15672"
echo -e "  - MinIO Console: http://localhost:9001"
EOF

chmod +x start-all.sh
```

### Step 4: Create Health Check Script

```bash
# Create check-health.sh
cat > check-health.sh << 'EOF'
#!/bin/bash

echo "Checking service health..."

# Check base services
echo "=== Base Services ==="
docker-compose -f docker-compose.yml ps --services --filter "status=running" | while read service; do
    health=$(docker inspect --format='{{.State.Health.Status}}' "olgulve-$service" 2>/dev/null || echo "no health check")
    echo "$service: $health"
done

echo -e "\n=== Load Balancer Services ==="
docker-compose -f docker-compose.loadbalancer-fixed.yml ps --services --filter "status=running" | while read service; do
    health=$(docker inspect --format='{{.State.Health.Status}}' "olgulve-$service" 2>/dev/null || echo "no health check")
    echo "$service: $health"
done

echo -e "\n=== Network Connectivity ==="
# Test if api-1 can reach postgres
docker exec olgulve-api-1 nc -zv postgres 5432 2>&1 | grep -q succeeded && echo "✓ API -> Postgres" || echo "✗ API -> Postgres"

# Test if api-1 can reach redis
docker exec olgulve-api-1 nc -zv redis 6379 2>&1 | grep -q succeeded && echo "✓ API -> Redis" || echo "✗ API -> Redis"

# Test if haproxy can reach api-1
docker exec olgulve-haproxy nc -zv api-1 3333 2>&1 | grep -q succeeded && echo "✓ HAProxy -> API" || echo "✗ HAProxy -> API"
EOF

chmod +x check-health.sh
```

### Step 5: Emergency Rollback Script

```bash
# Create rollback.sh
cat > rollback.sh << 'EOF'
#!/bin/bash

echo "Rolling back to original configuration..."

# Stop all containers
docker-compose -f docker-compose.yml -f docker-compose.loadbalancer-fixed.yml down

# Restore original files
if [ -f docker-compose.loadbalancer.yml.backup ]; then
    mv docker-compose.loadbalancer.yml.backup docker-compose.loadbalancer.yml
    echo "✓ Restored original docker-compose.loadbalancer.yml"
fi

# Clean up
rm -f docker-compose.loadbalancer-fixed.yml
rm -f docker-compose.override.yml
rm -f start-all.sh
rm -f check-health.sh

echo "✓ Rollback complete"
EOF

chmod +x rollback.sh
```

## Testing Procedure

### 1. Basic Connectivity Test
```bash
# After running ./start-all.sh, test:

# Test API endpoint
curl http://localhost:3333/api/health

# Test Web UI
curl http://localhost:3000

# Test HAProxy stats
curl http://localhost:8404/stats

# Test database connection
docker exec -it olgulve-postgres psql -U olgulve -d olgulve_db -c "SELECT 1;"

# Test Redis
docker exec -it olgulve-redis redis-cli ping
```

### 2. Inter-Service Communication Test
```bash
# Test API can reach database
docker exec olgulve-api-1 node -e "
  const { Client } = require('pg');
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });
  client.connect()
    .then(() => console.log('✓ Connected to PostgreSQL'))
    .catch(err => console.error('✗ PostgreSQL connection failed:', err))
    .finally(() => client.end());
"

# Test API can reach Redis
docker exec olgulve-api-1 node -e "
  const redis = require('redis');
  const client = redis.createClient({
    url: process.env.REDIS_URL
  });
  client.connect()
    .then(() => console.log('✓ Connected to Redis'))
    .catch(err => console.error('✗ Redis connection failed:', err))
    .finally(() => client.quit());
"
```

## Troubleshooting Guide

### Issue: "Network olgulve-network not found"
```bash
docker network create olgulve-network
docker network create frontend
docker network create backend
```

### Issue: Port conflicts
```bash
# Check what's using ports
sudo lsof -i :80
sudo lsof -i :443
sudo lsof -i :3000
sudo lsof -i :3333

# Modify ports in compose files if needed
```

### Issue: "Container name already in use"
```bash
# Remove old containers
docker-compose -f docker-compose.yml down
docker-compose -f docker-compose.loadbalancer.yml down
docker rm -f $(docker ps -aq --filter name=olgulve)
```

### Issue: Services not communicating
```bash
# Check network configuration
docker network inspect olgulve-network
docker network inspect backend
docker network inspect frontend

# Verify containers are on correct networks
docker inspect olgulve-api-1 | grep -A 10 Networks
```

## Verification Checklist

- [ ] All containers start without errors
- [ ] No "depends_on" warnings for external services
- [ ] HAProxy stats page accessible
- [ ] API health endpoint responds
- [ ] Web UI loads successfully
- [ ] Database connections work
- [ ] Redis connections work
- [ ] Inter-service communication verified
- [ ] No port conflicts
- [ ] All health checks passing

## Next Steps

Once Docker is fixed:
1. Proceed with Frontend Integration (Phase 2)
2. Start MLflow setup in parallel (Phase 3)
3. Begin annotation tool development (Phase 4)
4. Configure CDN integration (Phase 5)

This immediate fix unblocks all other development work!