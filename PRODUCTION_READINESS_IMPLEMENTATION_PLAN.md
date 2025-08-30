# Production Readiness Implementation Plan
## OLGulve Project Manager System

---

## Executive Summary
**Current State**: Development prototype with critical security vulnerabilities  
**Target State**: Production-ready system with enterprise security  
**Timeline**: 15-20 working days (3-4 weeks)  
**Parallel Work Streams**: 4 concurrent tracks

---

## Priority Matrix & Timeline

### Phase 1: CRITICAL SECURITY (Days 1-3) 🔴
Must be completed before any other work proceeds.

### Phase 2: HIGH PRIORITY (Days 4-8) 🟠  
Can begin after security issues are addressed.

### Phase 3: INFRASTRUCTURE (Days 9-15) 🟡
Build and deploy production environment.

### Phase 4: VERIFICATION (Days 16-20) 🟢
Testing, monitoring, and final validation.

---

## Phase 1: CRITICAL SECURITY FIXES (Days 1-3)

### Task 1.1: Remove Sensitive Data from Git History
**Priority**: CRITICAL  
**Time**: 4 hours  
**Agent**: Security Specialist  
**Dependencies**: None  

#### Implementation Steps:
```bash
# 1. Create backup of current repository
cd /home/olgulve/OLGulveManager
tar -czf OLGulveProjektManager-backup-$(date +%Y%m%d).tar.gz OLGulveProjektManager/

# 2. Remove sensitive files from git history
cd OLGulveProjektManager
git filter-branch --force --index-filter \
  'git rm --cached --ignore-unmatch .env apps/api/.env apps/web/.env.local apps/ai-services/.env' \
  --prune-empty --tag-name-filter cat -- --all

# 3. Force push to remote (requires coordination)
git push origin --force --all
git push origin --force --tags

# 4. Clean up local repository
rm -rf .git/refs/original/
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

#### Verification:
```bash
# Verify files are not in history
git log --all --full-history -- .env
# Should return nothing
```

---

### Task 1.2: Implement Secure Credential Management
**Priority**: CRITICAL  
**Time**: 6 hours  
**Agent**: Security Specialist  
**Dependencies**: Task 1.1  

#### Implementation Steps:

1. **Generate new secure credentials**:
```bash
# Create credential generation script
cat > scripts/generate-credentials.sh << 'EOF'
#!/bin/bash

# Generate secure passwords
generate_password() {
    openssl rand -base64 32 | tr -d "=+/" | cut -c1-25
}

# Generate secrets
DB_PASSWORD=$(generate_password)
REDIS_PASSWORD=$(generate_password)
RABBITMQ_PASSWORD=$(generate_password)
MINIO_ROOT_PASSWORD=$(generate_password)
JWT_SECRET=$(openssl rand -base64 64)
NEXTAUTH_SECRET=$(openssl rand -base64 32)

# Output in secure format
cat << EOC
# Generated on $(date)
# STORE THESE IN A SECURE VAULT - DO NOT COMMIT TO GIT

DATABASE_URL="postgresql://olgulve:${DB_PASSWORD}@localhost:5433/olgulve_db"
REDIS_PASSWORD="${REDIS_PASSWORD}"
RABBITMQ_DEFAULT_PASS="${RABBITMQ_PASSWORD}"
MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASSWORD}"
JWT_SECRET="${JWT_SECRET}"
NEXTAUTH_SECRET="${NEXTAUTH_SECRET}"
EOC
EOF

chmod +x scripts/generate-credentials.sh
./scripts/generate-credentials.sh > credentials-$(date +%Y%m%d).secure
```

2. **Update all services with new credentials**:
```bash
# Update database
ALTER USER olgulve WITH PASSWORD 'new_secure_password';

# Update Redis
CONFIG SET requirepass "new_redis_password"

# Update RabbitMQ
rabbitmqctl change_password olgulve "new_rabbitmq_password"
```

3. **Create .env template files**:
```bash
# Create secure .env.example files
cat > .env.example << 'EOF'
# Database
DATABASE_URL=postgresql://username:password@host:port/database

# Redis
REDIS_URL=redis://:password@localhost:6379
REDIS_PASSWORD=

# RabbitMQ
RABBITMQ_URL=amqp://user:password@localhost:5672

# MinIO
MINIO_ROOT_USER=
MINIO_ROOT_PASSWORD=
MINIO_ENDPOINT=

# Security
JWT_SECRET=
NEXTAUTH_SECRET=
NEXTAUTH_URL=

# Application
NODE_ENV=production
API_URL=
NEXT_PUBLIC_API_URL=
EOF
```

#### Verification:
- [ ] All .env files removed from git
- [ ] New credentials generated and stored securely
- [ ] Services authenticate with new credentials
- [ ] No hardcoded secrets in codebase

---

### Task 1.3: Set Up Secrets Management System
**Priority**: CRITICAL  
**Time**: 4 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Task 1.2  

#### Implementation Using Docker Secrets (for initial implementation):
```bash
# 1. Create Docker secrets
echo "new_db_password" | docker secret create db_password -
echo "new_redis_password" | docker secret create redis_password -
echo "new_jwt_secret" | docker secret create jwt_secret -

# 2. Update docker-compose.production.yml
cat > docker-compose.production.yml << 'EOF'
version: '3.8'

services:
  api:
    image: olgulve-api:prod
    secrets:
      - db_password
      - jwt_secret
    environment:
      DATABASE_URL_FILE: /run/secrets/db_password
      JWT_SECRET_FILE: /run/secrets/jwt_secret

secrets:
  db_password:
    external: true
  jwt_secret:
    external: true
EOF
```

#### Alternative: HashiCorp Vault Setup (recommended for production):
```bash
# Install Vault
docker run -d --cap-add=IPC_LOCK \
  -e 'VAULT_DEV_ROOT_TOKEN_ID=myroot' \
  -p 8200:8200 \
  --name=vault \
  vault:latest

# Store secrets in Vault
vault kv put secret/olgulve/production \
  db_password="secure_password" \
  jwt_secret="secure_jwt"
```

---

## Phase 2: HIGH PRIORITY FIXES (Days 4-8)

### Task 2.1: Fix Database Migration State
**Priority**: HIGH  
**Time**: 4 hours  
**Agent**: Database Specialist  
**Dependencies**: Phase 1 complete  
**Can run in parallel with**: Tasks 2.2, 2.3  

#### Implementation:
```bash
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/api

# 1. Backup current database
pg_dump -h localhost -p 5433 -U olgulve olgulve_db > backup_$(date +%Y%m%d).sql

# 2. Apply existing migrations
npx prisma migrate resolve --applied "20250817001022_initial_schema"
npx prisma migrate resolve --applied "20250818_time_tracking"
# ... apply all 10 migrations

# 3. Create baseline for current state
npx prisma migrate dev --name production_baseline --create-only

# 4. Deploy to production
npx prisma migrate deploy
```

#### Verification:
```bash
npx prisma migrate status
# Should show "Database schema is up to date!"
```

---

### Task 2.2: Implement JWT Refresh Token Mechanism
**Priority**: HIGH  
**Time**: 8 hours  
**Agent**: Backend Specialist  
**Dependencies**: Phase 1 complete  
**Can run in parallel with**: Tasks 2.1, 2.3  

#### Implementation:

1. **Update auth service**:
```typescript
// apps/api/src/services/auth.service.ts
import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

class AuthService {
  private refreshTokens = new Map<string, string>(); // Use Redis in production

  generateTokenPair(userId: string): TokenPair {
    const accessToken = jwt.sign(
      { userId, type: 'access' },
      process.env.JWT_SECRET!,
      { expiresIn: '15m' }
    );

    const refreshToken = randomBytes(32).toString('hex');
    this.refreshTokens.set(refreshToken, userId);

    return { accessToken, refreshToken };
  }

  async refreshAccessToken(refreshToken: string): Promise<string | null> {
    const userId = this.refreshTokens.get(refreshToken);
    if (!userId) return null;

    return jwt.sign(
      { userId, type: 'access' },
      process.env.JWT_SECRET!,
      { expiresIn: '15m' }
    );
  }

  revokeRefreshToken(refreshToken: string): void {
    this.refreshTokens.delete(refreshToken);
  }
}
```

2. **Add refresh endpoint**:
```typescript
// apps/api/src/routes/auth.ts
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  
  if (!refreshToken) {
    return res.status(401).json({ error: 'Refresh token required' });
  }

  const newAccessToken = await authService.refreshAccessToken(refreshToken);
  
  if (!newAccessToken) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }

  res.json({ accessToken: newAccessToken });
});
```

3. **Update frontend token management**:
```typescript
// apps/web/lib/auth-client.ts
class AuthClient {
  private refreshTimer: NodeJS.Timeout | null = null;

  async refreshToken(): Promise<void> {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      this.logout();
      return;
    }

    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });

      if (response.ok) {
        const { accessToken } = await response.json();
        localStorage.setItem('accessToken', accessToken);
        this.scheduleRefresh();
      } else {
        this.logout();
      }
    } catch (error) {
      console.error('Token refresh failed:', error);
      this.logout();
    }
  }

  scheduleRefresh(): void {
    // Refresh 1 minute before expiry
    this.refreshTimer = setTimeout(() => {
      this.refreshToken();
    }, 14 * 60 * 1000); // 14 minutes
  }
}
```

#### Verification:
- [ ] Access tokens expire after 15 minutes
- [ ] Refresh tokens successfully generate new access tokens
- [ ] Frontend automatically refreshes tokens
- [ ] Invalid refresh tokens are rejected

---

### Task 2.3: Implement SSL/TLS Configuration
**Priority**: HIGH  
**Time**: 4 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Phase 1 complete  
**Can run in parallel with**: Tasks 2.1, 2.2  

#### Implementation:

1. **Generate SSL certificates using Let's Encrypt**:
```bash
# Install certbot
sudo apt-get update
sudo apt-get install certbot

# Generate certificates (requires domain pointing to server)
sudo certbot certonly --standalone \
  -d app.olgulve.no \
  -d api.olgulve.no \
  --email admin@olgulve.no \
  --agree-tos \
  --non-interactive
```

2. **Update NGINX configuration**:
```nginx
# nginx/nginx.prod.conf
server {
    listen 80;
    server_name app.olgulve.no api.olgulve.no;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name app.olgulve.no;

    ssl_certificate /etc/letsencrypt/live/app.olgulve.no/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.olgulve.no/privkey.pem;
    
    # SSL Security Configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;
    
    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    location / {
        proxy_pass http://web:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 443 ssl http2;
    server_name api.olgulve.no;

    ssl_certificate /etc/letsencrypt/live/api.olgulve.no/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.olgulve.no/privkey.pem;
    
    location / {
        proxy_pass http://api:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

3. **Set up auto-renewal**:
```bash
# Add to crontab
echo "0 0,12 * * * root certbot renew --quiet --post-hook 'docker restart nginx'" | sudo tee -a /etc/crontab
```

#### Verification:
- [ ] HTTPS works on both domains
- [ ] HTTP redirects to HTTPS
- [ ] SSL Labs test shows A+ rating
- [ ] Certificate auto-renewal configured

---

### Task 2.4: Implement Password Policy & Security
**Priority**: HIGH  
**Time**: 4 hours  
**Agent**: Backend Specialist  
**Dependencies**: Phase 1 complete  
**Can run in parallel with**: Other Phase 2 tasks  

#### Implementation:

1. **Add password validation**:
```typescript
// apps/api/src/validators/password.validator.ts
import { z } from 'zod';

export const passwordSchema = z.string()
  .min(12, 'Password must be at least 12 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character')
  .refine((password) => {
    // Check for common patterns
    const commonPasswords = ['password', '12345678', 'qwerty'];
    return !commonPasswords.some(common => 
      password.toLowerCase().includes(common)
    );
  }, 'Password is too common');

export function checkPasswordStrength(password: string): {
  score: number;
  feedback: string[];
} {
  let score = 0;
  const feedback: string[] = [];

  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  if (score < 3) feedback.push('Password is weak');
  else if (score < 5) feedback.push('Password is moderate');
  else feedback.push('Password is strong');

  return { score, feedback };
}
```

2. **Implement rate limiting for auth endpoints**:
```typescript
// apps/api/src/middleware/rate-limit.ts
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { createClient } from 'redis';

const redisClient = createClient({
  url: process.env.REDIS_URL
});

export const authRateLimit = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:auth:'
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  message: 'Too many login attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply to auth routes
router.post('/login', authRateLimit, loginHandler);
router.post('/register', authRateLimit, registerHandler);
```

#### Verification:
- [ ] Password validation enforces strong passwords
- [ ] Rate limiting prevents brute force attacks
- [ ] Failed login attempts are logged
- [ ] Account lockout after repeated failures

---

## Phase 3: INFRASTRUCTURE SETUP (Days 9-15)

### Task 3.1: Build Production Docker Images
**Priority**: MEDIUM  
**Time**: 6 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Phase 2 complete  
**Can run in parallel with**: Tasks 3.2, 3.3  

#### Implementation:

1. **Optimize API Dockerfile**:
```dockerfile
# apps/api/Dockerfile.prod
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY apps/api/package*.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma

# Install dependencies
RUN npm ci --only=production

# Build application
COPY apps/api ./apps/api
WORKDIR /app/apps/api
RUN npx prisma generate
RUN npm run build

# Production stage
FROM node:20-alpine

RUN apk add --no-cache dumb-init

WORKDIR /app

# Copy built application
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/prisma ./prisma
COPY --from=builder /app/apps/api/node_modules/.prisma ./node_modules/.prisma

# Security: Run as non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001
USER nodejs

EXPOSE 5000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main.js"]
```

2. **Build and tag images**:
```bash
# Build images
docker build -t olgulve-api:prod -f apps/api/Dockerfile.prod .
docker build -t olgulve-web:prod -f apps/web/Dockerfile.prod .
docker build -t olgulve-ai:prod -f apps/ai-services/Dockerfile .

# Tag for registry
docker tag olgulve-api:prod registry.olgulve.no/api:latest
docker tag olgulve-web:prod registry.olgulve.no/web:latest
docker tag olgulve-ai:prod registry.olgulve.no/ai:latest

# Push to registry (after registry setup)
docker push registry.olgulve.no/api:latest
docker push registry.olgulve.no/web:latest
docker push registry.olgulve.no/ai:latest
```

#### Verification:
- [ ] Images build successfully
- [ ] Images are optimized (< 200MB each)
- [ ] Images run with non-root user
- [ ] Health checks pass

---

### Task 3.2: Set Up Production Environment Configuration
**Priority**: MEDIUM  
**Time**: 4 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Phase 2 complete  
**Can run in parallel with**: Tasks 3.1, 3.3  

#### Implementation:

1. **Create production docker-compose**:
```yaml
# docker-compose.production.yml
version: '3.8'

services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.prod.conf:/etc/nginx/nginx.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    depends_on:
      - web
      - api
    restart: unless-stopped
    networks:
      - olgulve-network

  web:
    image: registry.olgulve.no/web:latest
    environment:
      NODE_ENV: production
      NEXT_PUBLIC_API_URL: https://api.olgulve.no
    secrets:
      - nextauth_secret
    restart: unless-stopped
    networks:
      - olgulve-network

  api:
    image: registry.olgulve.no/api:latest
    environment:
      NODE_ENV: production
      DATABASE_URL_FILE: /run/secrets/db_url
      JWT_SECRET_FILE: /run/secrets/jwt_secret
    secrets:
      - db_url
      - jwt_secret
    depends_on:
      - postgres
      - redis
    restart: unless-stopped
    networks:
      - olgulve-network

  postgres:
    image: postgres:15-alpine
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./backup:/backup
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
      POSTGRES_USER: olgulve
      POSTGRES_DB: olgulve_db
    secrets:
      - db_password
    restart: unless-stopped
    networks:
      - olgulve-network

  redis:
    image: redis:7-alpine
    command: redis-server --requirepass ${REDIS_PASSWORD}
    volumes:
      - redis_data:/data
    restart: unless-stopped
    networks:
      - olgulve-network

volumes:
  postgres_data:
  redis_data:

networks:
  olgulve-network:
    driver: bridge

secrets:
  db_url:
    external: true
  db_password:
    external: true
  jwt_secret:
    external: true
  nextauth_secret:
    external: true
```

2. **Create deployment script**:
```bash
#!/bin/bash
# deploy.sh

set -e

echo "Starting deployment..."

# Pull latest images
docker-compose -f docker-compose.production.yml pull

# Run database migrations
docker-compose -f docker-compose.production.yml run --rm api npx prisma migrate deploy

# Start services with zero-downtime deployment
docker-compose -f docker-compose.production.yml up -d --no-deps --scale api=2 api
sleep 10
docker-compose -f docker-compose.production.yml up -d --no-deps api

docker-compose -f docker-compose.production.yml up -d --no-deps --scale web=2 web
sleep 10
docker-compose -f docker-compose.production.yml up -d --no-deps web

echo "Deployment complete!"
```

#### Verification:
- [ ] Production compose file is valid
- [ ] All services start correctly
- [ ] Environment variables are properly configured
- [ ] Secrets are not exposed

---

### Task 3.3: Implement Monitoring & Logging
**Priority**: MEDIUM  
**Time**: 8 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Phase 2 complete  
**Can run in parallel with**: Tasks 3.1, 3.2  

#### Implementation:

1. **Set up Prometheus monitoring**:
```yaml
# docker-compose.monitoring.yml
version: '3.8'

services:
  prometheus:
    image: prom/prometheus
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    ports:
      - "9090:9090"
    restart: unless-stopped

  grafana:
    image: grafana/grafana
    volumes:
      - grafana_data:/var/lib/grafana
      - ./monitoring/grafana/dashboards:/etc/grafana/provisioning/dashboards
    ports:
      - "3001:3000"
    environment:
      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_PASSWORD}
    restart: unless-stopped

  loki:
    image: grafana/loki
    ports:
      - "3100:3100"
    volumes:
      - ./monitoring/loki-config.yml:/etc/loki/loki-config.yml
      - loki_data:/loki
    restart: unless-stopped

  promtail:
    image: grafana/promtail
    volumes:
      - /var/log:/var/log:ro
      - /var/lib/docker/containers:/var/lib/docker/containers:ro
      - ./monitoring/promtail-config.yml:/etc/promtail/promtail-config.yml
    restart: unless-stopped

volumes:
  prometheus_data:
  grafana_data:
  loki_data:
```

2. **Add application metrics**:
```typescript
// apps/api/src/metrics/index.ts
import { register, Counter, Histogram, Gauge } from 'prom-client';

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_ms',
  help: 'Duration of HTTP requests in ms',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 5, 15, 50, 100, 500]
});

export const httpRequestTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code']
});

export const activeConnections = new Gauge({
  name: 'active_connections',
  help: 'Number of active connections'
});

// Middleware
export function metricsMiddleware(req, res, next) {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    httpRequestDuration
      .labels(req.method, req.route?.path || req.path, res.statusCode)
      .observe(duration);
    
    httpRequestTotal
      .labels(req.method, req.route?.path || req.path, res.statusCode)
      .inc();
  });
  
  next();
}

// Metrics endpoint
router.get('/metrics', (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(register.metrics());
});
```

3. **Set up error tracking with Sentry**:
```typescript
// apps/api/src/config/sentry.ts
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  integrations: [
    new Sentry.Integrations.Http({ tracing: true }),
    new Sentry.Integrations.Express({ app }),
  ],
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
});

// Error handler middleware
app.use(Sentry.Handlers.errorHandler());
```

#### Verification:
- [ ] Metrics are collected and visible in Prometheus
- [ ] Grafana dashboards show key metrics
- [ ] Logs are aggregated in Loki
- [ ] Errors are tracked in Sentry
- [ ] Alerts are configured for critical issues

---

### Task 3.4: Implement Backup & Recovery
**Priority**: MEDIUM  
**Time**: 4 hours  
**Agent**: DevOps Specialist  
**Dependencies**: Tasks 3.1-3.3  

#### Implementation:

1. **Create automated backup script**:
```bash
#!/bin/bash
# scripts/backup.sh

BACKUP_DIR="/backup/$(date +%Y/%m/%d)"
mkdir -p "$BACKUP_DIR"

# Backup PostgreSQL
docker exec postgres pg_dump -U olgulve olgulve_db | gzip > "$BACKUP_DIR/postgres_$(date +%H%M%S).sql.gz"

# Backup Redis
docker exec redis redis-cli --rdb "$BACKUP_DIR/redis_$(date +%H%M%S).rdb"

# Backup MinIO data
docker run --rm -v minio_data:/data -v "$BACKUP_DIR":/backup alpine tar czf /backup/minio_$(date +%H%M%S).tar.gz /data

# Upload to S3 (or other cloud storage)
aws s3 sync "$BACKUP_DIR" s3://olgulve-backups/$(date +%Y/%m/%d)/

# Keep only last 30 days locally
find /backup -type d -mtime +30 -exec rm -rf {} +
```

2. **Schedule backups**:
```bash
# Add to crontab
0 2 * * * /home/olgulve/scripts/backup.sh >> /var/log/backup.log 2>&1
```

3. **Create recovery procedure**:
```bash
#!/bin/bash
# scripts/restore.sh

if [ $# -ne 1 ]; then
    echo "Usage: $0 <backup-date>"
    exit 1
fi

BACKUP_DATE=$1
BACKUP_DIR="/backup/$BACKUP_DATE"

# Stop services
docker-compose -f docker-compose.production.yml down

# Restore PostgreSQL
gunzip < "$BACKUP_DIR"/postgres_*.sql.gz | docker exec -i postgres psql -U olgulve olgulve_db

# Restore Redis
docker cp "$BACKUP_DIR"/redis_*.rdb redis:/data/dump.rdb
docker restart redis

# Restore MinIO
docker run --rm -v minio_data:/data -v "$BACKUP_DIR":/backup alpine tar xzf /backup/minio_*.tar.gz -C /

# Start services
docker-compose -f docker-compose.production.yml up -d

echo "Restoration complete!"
```

#### Verification:
- [ ] Automated backups run daily
- [ ] Backups are stored in multiple locations
- [ ] Recovery procedure tested and documented
- [ ] Recovery time objective (RTO) < 1 hour

---

## Phase 4: VERIFICATION & TESTING (Days 16-20)

### Task 4.1: Security Audit
**Priority**: HIGH  
**Time**: 8 hours  
**Agent**: Security Specialist  
**Dependencies**: All previous phases complete  

#### Implementation:

1. **Run security scanning tools**:
```bash
# OWASP dependency check
npm audit
npm audit fix

# Security headers check
curl -I https://app.olgulve.no | grep -E "Strict-Transport|X-Frame|X-Content"

# SSL/TLS verification
nmap --script ssl-enum-ciphers -p 443 app.olgulve.no

# Container security scan
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image registry.olgulve.no/api:latest
```

2. **Penetration testing checklist**:
- [ ] SQL injection tests
- [ ] XSS vulnerability tests
- [ ] CSRF protection verification
- [ ] Authentication bypass attempts
- [ ] Session management tests
- [ ] API rate limiting tests
- [ ] File upload security
- [ ] Error handling (no stack traces)

#### Verification:
- [ ] No critical vulnerabilities found
- [ ] All security headers present
- [ ] SSL Labs rating A+
- [ ] Penetration tests passed

---

### Task 4.2: Load Testing & Performance Optimization
**Priority**: MEDIUM  
**Time**: 6 hours  
**Agent**: Performance Specialist  
**Dependencies**: Task 4.1  

#### Implementation:

1. **Create load test scenarios**:
```javascript
// k6-load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '5m', target: 100 },  // Ramp up
    { duration: '10m', target: 100 }, // Stay at 100 users
    { duration: '5m', target: 200 },  // Ramp to 200
    { duration: '10m', target: 200 }, // Stay at 200
    { duration: '5m', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
    http_req_failed: ['rate<0.1'],    // Error rate under 10%
  },
};

export default function () {
  // Test login
  const loginRes = http.post('https://api.olgulve.no/auth/login', 
    JSON.stringify({
      email: 'test@example.com',
      password: 'TestPassword123!'
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  
  check(loginRes, {
    'login successful': (r) => r.status === 200,
    'token received': (r) => JSON.parse(r.body).token !== undefined,
  });

  sleep(1);

  // Test API endpoints
  const token = JSON.parse(loginRes.body).token;
  const headers = { 
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  const projectsRes = http.get('https://api.olgulve.no/projects', { headers });
  check(projectsRes, {
    'projects loaded': (r) => r.status === 200,
    'response time OK': (r) => r.timings.duration < 500,
  });

  sleep(1);
}
```

2. **Run load tests**:
```bash
# Install k6
brew install k6  # or appropriate for your OS

# Run load test
k6 run k6-load-test.js --out json=results.json

# Analyze results
k6 run k6-load-test.js --out cloud
```

3. **Optimize based on results**:
- Add database indexes where needed
- Implement query result caching
- Optimize N+1 queries
- Add CDN for static assets
- Implement connection pooling

#### Verification:
- [ ] System handles 200+ concurrent users
- [ ] P95 response time < 500ms
- [ ] Error rate < 1%
- [ ] No memory leaks under load
- [ ] Database connections properly pooled

---

### Task 4.3: End-to-End Testing
**Priority**: HIGH  
**Time**: 6 hours  
**Agent**: QA Specialist  
**Dependencies**: Task 4.1  
**Can run in parallel with**: Task 4.2  

#### Implementation:

1. **Create E2E test suite**:
```typescript
// e2e/production-smoke.test.ts
import { test, expect } from '@playwright/test';

test.describe('Production Smoke Tests', () => {
  test('User can complete full workflow', async ({ page }) => {
    // 1. Login
    await page.goto('https://app.olgulve.no');
    await page.fill('[name="email"]', 'test@olgulve.no');
    await page.fill('[name="password"]', 'SecurePassword123!');
    await page.click('button[type="submit"]');
    
    await expect(page).toHaveURL(/.*dashboard/);
    
    // 2. Create project
    await page.click('text=New Project');
    await page.fill('[name="projectName"]', 'E2E Test Project');
    await page.click('text=Create');
    
    await expect(page.locator('text=E2E Test Project')).toBeVisible();
    
    // 3. Add estimation
    await page.click('text=Add Estimation');
    await page.fill('[name="area"]', '100');
    await page.selectOption('[name="floorType"]', 'wood');
    await page.click('text=Calculate');
    
    await expect(page.locator('.estimation-result')).toBeVisible();
    
    // 4. Generate quote
    await page.click('text=Generate Quote');
    await expect(page.locator('.pdf-preview')).toBeVisible();
    
    // 5. Logout
    await page.click('[data-testid="user-menu"]');
    await page.click('text=Logout');
    await expect(page).toHaveURL(/.*signin/);
  });

  test('API health checks pass', async ({ request }) => {
    const response = await request.get('https://api.olgulve.no/health');
    expect(response.status()).toBe(200);
    
    const data = await response.json();
    expect(data.status).toBe('healthy');
    expect(data.services.database).toBe('connected');
    expect(data.services.redis).toBe('connected');
  });

  test('Security headers are present', async ({ request }) => {
    const response = await request.get('https://app.olgulve.no');
    
    expect(response.headers()['strict-transport-security']).toBeDefined();
    expect(response.headers()['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
  });
});
```

2. **Run E2E tests**:
```bash
# Install Playwright
npm install -D @playwright/test

# Run tests
npx playwright test e2e/production-smoke.test.ts --reporter=html

# Run in CI/CD
npx playwright test --reporter=junit --reporter=html
```

#### Verification:
- [ ] All critical user flows work
- [ ] API endpoints respond correctly
- [ ] Security headers present
- [ ] No console errors in browser
- [ ] Performance metrics within limits

---

### Task 4.4: Documentation & Runbooks
**Priority**: MEDIUM  
**Time**: 4 hours  
**Agent**: Technical Writer  
**Dependencies**: All other tasks  

#### Implementation:

1. **Create operations runbook**:
```markdown
# Production Operations Runbook

## Deployment Procedures
1. Run pre-deployment checks
2. Create database backup
3. Deploy using blue-green strategy
4. Run smoke tests
5. Monitor for 15 minutes
6. Rollback if issues detected

## Common Issues & Solutions

### High Memory Usage
1. Check for memory leaks: `docker stats`
2. Review application logs
3. Restart affected service if needed
4. Scale horizontally if consistent

### Database Connection Errors
1. Check connection pool: `SELECT * FROM pg_stat_activity`
2. Review slow queries: `SELECT * FROM pg_stat_statements`
3. Restart connection pool if needed
4. Scale database if consistent

## Emergency Procedures

### Complete System Failure
1. Check infrastructure status
2. Restore from latest backup
3. Notify stakeholders
4. Post-mortem within 24 hours

### Security Breach
1. Isolate affected systems
2. Rotate all credentials
3. Review audit logs
4. Notify security team
5. File incident report
```

2. **Create deployment checklist**:
```markdown
# Deployment Checklist

## Pre-Deployment
- [ ] All tests passing in CI
- [ ] Security scan completed
- [ ] Database backup created
- [ ] Rollback plan prepared
- [ ] Team notified

## Deployment
- [ ] Deploy to staging first
- [ ] Run smoke tests on staging
- [ ] Deploy to production (blue-green)
- [ ] Run production smoke tests
- [ ] Monitor metrics for 15 minutes

## Post-Deployment
- [ ] Update status page
- [ ] Send deployment notification
- [ ] Monitor error rates
- [ ] Document any issues
```

#### Verification:
- [ ] All procedures documented
- [ ] Runbooks tested by team
- [ ] Emergency contacts listed
- [ ] Recovery procedures validated

---

## Parallel Work Streams

### Stream 1: Security Team
- Days 1-3: Tasks 1.1, 1.2, 1.3
- Days 16-18: Task 4.1

### Stream 2: Backend Team
- Days 4-6: Tasks 2.2, 2.4
- Days 7-8: Code review and testing

### Stream 3: DevOps Team
- Days 4-5: Task 2.3
- Days 9-12: Tasks 3.1, 3.2
- Days 13-15: Tasks 3.3, 3.4

### Stream 4: QA Team
- Days 16-18: Tasks 4.2, 4.3
- Days 19-20: Task 4.4

---

## Success Criteria

### Security
- [x] All credentials removed from repository
- [x] Secrets managed securely
- [x] SSL/TLS properly configured
- [x] Security audit passed

### Infrastructure
- [x] Production Docker images built
- [x] Monitoring & logging operational
- [x] Backup & recovery tested
- [x] Load testing passed

### Application
- [x] Database migrations working
- [x] JWT refresh implemented
- [x] Password policy enforced
- [x] All E2E tests passing

### Documentation
- [x] Runbooks complete
- [x] Deployment procedures documented
- [x] Emergency procedures defined
- [x] Team trained

---

## Risk Mitigation

### High Risk Items
1. **Data Loss**: Mitigated by automated backups and tested recovery
2. **Security Breach**: Mitigated by credential rotation and security hardening
3. **Performance Issues**: Mitigated by load testing and optimization
4. **Deployment Failures**: Mitigated by blue-green deployment and rollback procedures

### Contingency Plans
- Keep development environment running during initial production deployment
- Have database expert on-call during migration
- Security team available during credential rotation
- 24-hour monitoring after go-live

---

## Final Checklist Before Production

### Must Have (Day 1)
- [ ] All security vulnerabilities fixed
- [ ] SSL certificates installed
- [ ] Database migrations applied
- [ ] Production images deployed
- [ ] Monitoring operational
- [ ] Backups configured

### Should Have (Week 1)
- [ ] Load testing completed
- [ ] Documentation complete
- [ ] Team trained
- [ ] Disaster recovery tested

### Nice to Have (Month 1)
- [ ] CDN configured
- [ ] Advanced monitoring dashboards
- [ ] Automated scaling
- [ ] Compliance certifications

---

## Conclusion

This implementation plan provides a systematic approach to making the OLGulve Project Manager production-ready. By following this plan:

1. **Week 1**: All critical security issues resolved
2. **Week 2**: Core functionality hardened and optimized
3. **Week 3**: Infrastructure deployed and monitored
4. **Week 4**: Fully tested and documented

Total estimated time: **15-20 working days** with parallel work streams.

The system will be truly production-ready, not just appearing ready, with enterprise-grade security, monitoring, and operational procedures in place.

---

*Plan created: 2025-08-26*  
*Next milestone review: After Phase 1 completion*