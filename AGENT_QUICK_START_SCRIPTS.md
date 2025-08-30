# Agent Quick-Start Scripts

## Agent 1: Security & Authentication Expert (Task-011)

### Quick Setup Commands
```bash
# Install required packages
cd /home/olgulve/OLGulveManager/OLGulveProjektManager
npm install uuid crypto-js @types/crypto-js

# Create necessary directories and files
mkdir -p apps/api/src/services
touch apps/api/src/services/token-service.ts
touch apps/api/src/routes/auth.ts

# Start Redis if not running
docker-compose up -d redis
```

### Files to Create/Modify
1. `/apps/api/src/services/token-service.ts` - New token management service
2. `/apps/api/src/middleware/auth.ts` - Update with refresh token logic
3. `/apps/api/src/routes/auth.ts` - New auth endpoints
4. `/apps/api/.env` - Add token TTL configurations

### Key Implementation Points
- Use Redis key pattern: `refresh_tokens:{userId}:{tokenId}`
- Implement token rotation on each refresh
- Add device fingerprinting using user-agent + IP
- Set access token TTL: 15 minutes, refresh token TTL: 7 days

---

## Agent 2: Infrastructure & DevOps Specialist (Task-034)

### Quick Setup Commands
```bash
# Install required packages
cd /home/olgulve/OLGulveManager/OLGulveProjektManager
npm install @sentry/node winston-transport-sentry-node correlation-id cls-hooked morgan

# Create necessary directories and files
mkdir -p apps/api/src/services
mkdir -p apps/api/logs
touch apps/api/src/services/logger.ts
touch apps/api/src/lib/errors.ts
touch apps/api/src/middleware/request-logger.ts
```

### Files to Create/Modify
1. `/apps/api/src/services/logger.ts` - Winston logger configuration
2. `/apps/api/src/lib/errors.ts` - Error class hierarchy
3. `/apps/api/src/middleware/error-handler.ts` - Enhanced error handler
4. `/apps/api/src/middleware/request-logger.ts` - Request/response logger
5. `/apps/api/src/services/monitoring.ts` - Sentry integration

### Key Implementation Points
- Use structured JSON logging format
- Implement log rotation (daily, max 14 days)
- Add correlation IDs to all requests
- Mask sensitive data (passwords, tokens, credit cards)
- Set up different log levels: error, warn, info, debug

---

## Agent 3: Documentation & API Design Expert (Task-041)

### Quick Setup Commands
```bash
# Install required packages
cd /home/olgulve/OLGulveManager/OLGulveProjektManager
npm install swagger-ui-express swagger-jsdoc @types/swagger-ui-express @types/swagger-jsdoc
npm install zod-to-openapi openapi-types redoc-express

# Create necessary directories and files
mkdir -p apps/api/src/config
mkdir -p apps/api/src/schemas
touch apps/api/src/config/swagger.ts
touch apps/api/src/schemas/index.ts
```

### Files to Create/Modify
1. `/apps/api/src/config/swagger.ts` - Swagger configuration
2. `/apps/api/src/schemas/*.ts` - OpenAPI schemas
3. `/apps/api/src/main.ts` - Add Swagger UI middleware
4. All route files - Add JSDoc comments

### Key Implementation Points
- Use OpenAPI 3.0 specification
- Document all status codes and error responses
- Add request/response examples
- Group endpoints using tags
- Include authentication requirements
- Serve docs at `/api/docs` and `/api/redoc`

### JSDoc Template for Routes
```typescript
/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Get user by ID
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User found
 *       404:
 *         description: User not found
 */
```

---

## Agent 4: Full-Stack Developer (Task-055)

### Quick Setup Commands
```bash
# Install required packages
cd /home/olgulve/OLGulveManager/OLGulveProjektManager
npm install express-rate-limit rate-limit-redis express-session connect-redis
npm install @sendgrid/mail email-templates nodemailer

# Create necessary directories and files
mkdir -p apps/api/src/services
mkdir -p apps/api/templates/emails
touch apps/api/src/services/password-reset.ts
touch apps/api/src/services/email-verification.ts
touch apps/api/src/services/session-manager.ts
touch apps/api/src/middleware/rate-limit.ts
```

### Files to Create/Modify
1. `/apps/api/src/services/password-reset.ts` - Password reset logic
2. `/apps/api/src/services/email-verification.ts` - Email verification
3. `/apps/api/src/services/session-manager.ts` - Session management
4. `/apps/api/src/middleware/rate-limit.ts` - Rate limiting config
5. `/apps/api/src/routes/customer-portal.ts` - Update with new endpoints
6. `/apps/api/templates/emails/*.html` - Email templates

### Key Implementation Points
- Password reset tokens expire in 1 hour
- Email verification tokens expire in 24 hours
- Rate limits: 5 login attempts per 15 min, 100 requests per 15 min
- Store sessions in Redis with 24-hour TTL
- Implement CSRF protection for state-changing operations

### New Endpoints to Add
```typescript
POST /api/customer-portal/password-reset/request
POST /api/customer-portal/password-reset/confirm
POST /api/customer-portal/email-verification/verify
POST /api/customer-portal/email-verification/resend
GET  /api/customer-portal/sessions
DELETE /api/customer-portal/sessions/:sessionId
```

---

## Shared Resources

### Environment Variables to Add
```env
# JWT Settings
JWT_ACCESS_TOKEN_TTL=15m
JWT_REFRESH_TOKEN_TTL=7d
JWT_REFRESH_TOKEN_SECRET=your-refresh-secret-here

# Email Settings
SENDGRID_API_KEY=your-sendgrid-key
EMAIL_FROM=noreply@olgulve.com
EMAIL_VERIFICATION_URL=https://app.olgulve.com/verify

# Rate Limiting
RATE_LIMIT_WINDOW=15m
RATE_LIMIT_MAX_REQUESTS=100
RATE_LIMIT_LOGIN_ATTEMPTS=5

# Session Settings
SESSION_SECRET=your-session-secret
SESSION_TTL=86400

# Monitoring
SENTRY_DSN=your-sentry-dsn
LOG_LEVEL=info
```

### Redis Key Namespaces
```
Agent 1: refresh_tokens:*, refresh_token_lookup:*, user_active_tokens:*
Agent 2: logs:*, metrics:*, alerts:*
Agent 3: (no Redis usage)
Agent 4: sessions:*, rate_limit:*, reset_tokens:*, verify_tokens:*
```

### Testing Commands
```bash
# Run tests for specific areas
npm test -- --testPathPattern=auth      # Agent 1
npm test -- --testPathPattern=error     # Agent 2
npm test -- --testPathPattern=docs      # Agent 3
npm test -- --testPathPattern=customer  # Agent 4

# Integration testing
npm run test:integration

# Load testing
npm install -g autocannon
autocannon -c 100 -d 30 http://localhost:3001/api/health
```

---

## Communication Protocol

### Slack/Discord Channels
- #task-011-jwt-refresh
- #task-034-error-logging
- #task-041-api-docs
- #task-055-customer-portal
- #integration-testing

### Sync Points
1. **Hour 1**: Quick status check
2. **Hour 2**: Integration discussion
3. **Hour 3**: Final testing coordination

### Conflict Resolution
1. Create feature branches: `feature/task-XXX`
2. Regular commits with clear messages
3. Alert team before modifying shared files
4. Use PR reviews for final merge

---

## Success Validation Scripts

### Agent 1 Validation
```bash
# Test refresh token flow
curl -X POST http://localhost:3001/api/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken": "your-token"}'
```

### Agent 2 Validation
```bash
# Check logs are being written
tail -f apps/api/logs/error.log
tail -f apps/api/logs/combined.log

# Trigger error for testing
curl http://localhost:3001/api/test-error
```

### Agent 3 Validation
```bash
# Access Swagger UI
open http://localhost:3001/api/docs

# Validate OpenAPI spec
npx swagger-cli validate apps/api/openapi.json
```

### Agent 4 Validation
```bash
# Test password reset
curl -X POST http://localhost:3001/api/customer-portal/password-reset/request \
  -H "Content-Type: application/json" \
  -d '{"email": "customer@example.com"}'

# Test rate limiting
for i in {1..10}; do
  curl http://localhost:3001/api/customer-portal/login \
    -H "Content-Type: application/json" \
    -d '{"email": "test@test.com", "password": "wrong"}'
done
```