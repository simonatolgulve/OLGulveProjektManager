# Environment Setup Guide

## Quick Start

### Development Setup
```bash
# Run the automated setup
./setup-environment.sh

# Or manually:
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
# Edit the .env files with your values

# Start development servers
npm run dev
```

### Production Setup
```bash
# Run the automated setup for production
./setup-environment.sh production

# Build for production
npm run build

# Start production servers
npm run start
```

## Environment Variables

### Required for Both Environments

#### API Server (`apps/api/.env`)
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - Secret for JWT tokens (must match web server)
- `PORT` - API server port (default: 3001)

#### Web Server (`apps/web/.env.local`)
- `NEXTAUTH_SECRET` - NextAuth.js secret key
- `NEXTAUTH_URL` - Full URL where app is hosted
- `JWT_SECRET` - Must match API server
- `API_BASE_URL` - Backend API URL
- `NEXT_PUBLIC_API_URL` - Public API URL for client-side

### Optional Services

#### Redis (for caching)
- `REDIS_HOST` - Redis server host
- `REDIS_PORT` - Redis server port
- `REDIS_PASSWORD` - Redis password (if auth enabled)

#### RabbitMQ (for message queue)
- `RABBITMQ_URL` - Full AMQP connection URL

## Key Differences: Development vs Production

### Development
- Uses local database (PostgreSQL on localhost)
- Redis and RabbitMQ are optional
- Includes test users in database seed
- More verbose logging
- Hot reload enabled

### Production
- Uses production database URL
- Should enable Redis for performance
- No test users - create real admin user
- Minimal logging
- Optimized builds

## Security Best Practices

1. **Never commit .env files** - They're in .gitignore
2. **Generate unique secrets** for each environment:
   ```bash
   openssl rand -base64 32
   ```
3. **JWT_SECRET must match** between API and Web servers
4. **Use HTTPS in production** - Update all URLs accordingly
5. **Set NODE_ENV=production** in production

## Database Setup

### Development
```bash
cd apps/api
npx prisma migrate dev        # Run migrations
npx prisma db seed            # Add test users
```

### Production
```bash
cd apps/api
npx prisma migrate deploy     # Run migrations only
# Create admin user manually or via script
```

## Creating Production Admin User

Since we don't use hardcoded users, create your first admin:

```sql
-- Connect to production database and run:
INSERT INTO "User" (id, email, password, name, role)
VALUES (
  gen_random_uuid(),
  'admin@yourdomain.com',
  '$2b$10$...', -- Bcrypt hashed password
  'Admin User',
  'ADMIN'
);
```

Or use the API endpoint (if implemented):
```bash
curl -X POST https://api.yourdomain.com/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@yourdomain.com","password":"secure-password","role":"ADMIN"}'
```

## Troubleshooting

### "JWT_SECRET not configured" error
- Ensure JWT_SECRET is set in both .env files
- Must be the same value in both API and Web

### "NEXTAUTH_SECRET is not configured" error
- Set NEXTAUTH_SECRET in apps/web/.env.local
- Generate with: `openssl rand -base64 32`

### Authentication fails
- Check DATABASE_URL is correct
- Ensure database has users (run seed in dev)
- Verify JWT_SECRET matches between services

### Redis/RabbitMQ connection errors
- These are optional in development
- Can be disabled by not setting their env vars
- In production, ensure services are running

## Environment File Templates

Example files are provided:
- `apps/api/.env.example`
- `apps/web/.env.example`

Copy these and update with your values.

## Zero Downtime Deployment

For production updates:
1. Build new version
2. Run database migrations
3. Start new instances
4. Switch load balancer
5. Stop old instances

## Monitoring

In production, consider setting:
- `ENABLE_MONITORING=true`
- `PROMETHEUS_PORT=9090`

This enables metrics collection for monitoring.