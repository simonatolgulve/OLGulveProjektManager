# Phase 4 Security Architecture - OLGulve Project Manager

## Executive Summary

This document outlines the comprehensive security infrastructure for Phase 4 of the OLGulve Project Manager, covering GDPR compliance, API security, rate limiting, and multi-tenant architecture with complete data isolation.

---

## 1. GDPR Compliance Features (Task 061)

### 1.1 Consent Management System

#### Architecture
```
┌─────────────────────────────────────────────────┐
│                 Consent Manager                  │
├─────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐            │
│  │   Consent    │  │   Version    │            │
│  │   Registry   │  │   Control    │            │
│  └──────────────┘  └──────────────┘            │
│  ┌──────────────┐  ┌──────────────┐            │
│  │   Consent    │  │   Consent    │            │
│  │   Collector  │  │   Validator  │            │
│  └──────────────┘  └──────────────┘            │
│  ┌──────────────────────────────────┐          │
│  │      Audit Trail Manager         │          │
│  └──────────────────────────────────┘          │
└─────────────────────────────────────────────────┘
```

#### Consent Types
- **Marketing Communications**: Email, SMS, push notifications
- **Analytics & Performance**: Usage tracking, performance monitoring
- **Essential Cookies**: Session management, security
- **Functional Cookies**: User preferences, language settings
- **Third-Party Integration**: External services, data sharing
- **Profiling & Personalization**: User behavior analysis
- **Automated Decision Making**: AI-based features

#### Implementation Requirements
```typescript
interface ConsentRecord {
  id: string;
  userId: string;
  tenantId: string;
  type: ConsentType;
  version: string;
  granted: boolean;
  grantedAt?: Date;
  withdrawnAt?: Date;
  ipAddress: string;
  userAgent: string;
  legalBasis: 'consent' | 'contract' | 'legal_obligation' | 'vital_interests' | 'public_task' | 'legitimate_interests';
  purpose: string;
  dataCategories: string[];
  retention: number; // days
  thirdParties?: string[];
  childConsent?: boolean;
  parentalConsent?: {
    parentId: string;
    verificationMethod: string;
    verifiedAt: Date;
  };
}
```

### 1.2 Data Subject Rights Implementation

#### Right to Access (Article 15)
```typescript
class DataAccessService {
  async generateDataReport(userId: string, format: 'json' | 'pdf' | 'csv'): Promise<DataReport> {
    // Collect all user data
    const userData = await this.collectUserData(userId);
    
    // Include:
    // - Personal identification data
    // - Contact information
    // - Project data
    // - Documents and uploads
    // - Activity logs
    // - Consent records
    // - Processing purposes
    // - Data recipients
    // - Retention periods
    // - Data sources
    
    return this.formatReport(userData, format);
  }
}
```

#### Right to Rectification (Article 16)
```typescript
class DataRectificationService {
  async updateUserData(userId: string, updates: DataUpdates): Promise<void> {
    // Validate update request
    await this.validateUpdates(updates);
    
    // Apply updates with audit trail
    await this.applyUpdates(userId, updates);
    
    // Notify data processors
    await this.notifyProcessors(userId, updates);
    
    // Log rectification
    await this.logRectification(userId, updates);
  }
}
```

#### Right to Erasure (Article 17)
```typescript
class DataErasureService {
  async processErasureRequest(userId: string, verification: VerificationData): Promise<void> {
    // Verify request authenticity
    await this.verifyRequest(userId, verification);
    
    // Check legal obligations
    const obligations = await this.checkLegalObligations(userId);
    
    if (!obligations.canDelete) {
      throw new Error(`Cannot delete: ${obligations.reason}`);
    }
    
    // Anonymize or delete data
    await this.performErasure(userId, obligations.strategy);
    
    // Notify third parties
    await this.notifyThirdParties(userId);
    
    // Generate certificate of deletion
    return this.generateCertificate(userId);
  }
}
```

#### Right to Data Portability (Article 20)
```typescript
class DataPortabilityService {
  async exportUserData(userId: string, format: ExportFormat): Promise<ExportedData> {
    const data = await this.collectPortableData(userId);
    
    // Format according to standard (JSON by default)
    const formatted = this.formatData(data, format);
    
    // Sign and encrypt if required
    const secured = await this.secureData(formatted);
    
    return {
      data: secured,
      format: format,
      schema: this.getDataSchema(),
      timestamp: new Date(),
      signature: this.generateSignature(secured)
    };
  }
}
```

### 1.3 Privacy by Design Principles

#### Data Minimization
```typescript
class DataMinimizationMiddleware {
  async filterResponse(data: any, userPermissions: Permission[]): Promise<any> {
    // Remove fields user doesn't need to see
    const filtered = this.applyFieldLevelSecurity(data, userPermissions);
    
    // Remove null/empty fields
    const minimized = this.removeEmptyFields(filtered);
    
    // Apply data retention rules
    const aged = await this.applyRetentionRules(minimized);
    
    return aged;
  }
}
```

#### Pseudonymization
```typescript
class PseudonymizationService {
  async pseudonymize(data: any, strategy: PseudonymizationStrategy): Promise<any> {
    const pseudonymized = { ...data };
    
    // Replace identifiers with pseudonyms
    for (const field of strategy.fields) {
      pseudonymized[field] = await this.generatePseudonym(data[field], strategy.salt);
    }
    
    // Store mapping securely (if reversible)
    if (strategy.reversible) {
      await this.storeMappings(data, pseudonymized, strategy);
    }
    
    return pseudonymized;
  }
}
```

### 1.4 Breach Notification System

```typescript
class BreachNotificationService {
  async detectAndNotify(breach: DataBreach): Promise<void> {
    // Assess severity and impact
    const assessment = await this.assessBreach(breach);
    
    // Within 72 hours to supervisory authority
    if (assessment.requiresAuthorityNotification) {
      await this.notifyAuthority(breach, assessment);
    }
    
    // Without undue delay to data subjects
    if (assessment.requiresUserNotification) {
      await this.notifyAffectedUsers(breach, assessment);
    }
    
    // Document in breach register
    await this.documentBreach(breach, assessment);
    
    // Initiate remediation
    await this.initiateRemediation(breach);
  }
}
```

---

## 2. API Security and Rate Limiting (Task 062)

### 2.1 JWT/OAuth 2.0 Implementation

#### Token Architecture
```
┌─────────────────────────────────────────────────┐
│              Auth Service                        │
├─────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐            │
│  │    OAuth     │  │     JWT      │            │
│  │   Provider   │  │   Issuer     │            │
│  └──────────────┘  └──────────────┘            │
│  ┌──────────────┐  ┌──────────────┐            │
│  │   Token      │  │   Refresh    │            │
│  │  Validator   │  │   Handler    │            │
│  └──────────────┘  └──────────────┘            │
│  ┌──────────────────────────────────┐          │
│  │        Token Blacklist           │          │
│  └──────────────────────────────────┘          │
└─────────────────────────────────────────────────┘
```

#### Enhanced JWT Implementation
```typescript
interface EnhancedJWTPayload {
  // Standard claims
  sub: string;          // Subject (user ID)
  iat: number;          // Issued at
  exp: number;          // Expiration
  iss: string;          // Issuer
  aud: string[];        // Audience
  jti: string;          // JWT ID (for revocation)
  
  // Custom claims
  tenantId: string;     // Multi-tenant isolation
  roles: string[];      // User roles
  permissions: string[]; // Granular permissions
  sessionId: string;    // Session tracking
  deviceId?: string;    // Device binding
  ipAddress?: string;   // IP binding
  mfa?: {
    verified: boolean;
    method: string;
    timestamp: number;
  };
}

class EnhancedJWTService {
  private readonly algorithm = 'RS256'; // Use RSA for better security
  private readonly accessTokenTTL = 15 * 60; // 15 minutes
  private readonly refreshTokenTTL = 7 * 24 * 60 * 60; // 7 days
  
  async generateTokenPair(user: User, device?: DeviceInfo): Promise<TokenPair> {
    const jti = generateSecureId();
    const sessionId = generateSecureId();
    
    const payload: EnhancedJWTPayload = {
      sub: user.id,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + this.accessTokenTTL,
      iss: process.env.JWT_ISSUER!,
      aud: [process.env.JWT_AUDIENCE!],
      jti,
      tenantId: user.tenantId,
      roles: user.roles,
      permissions: await this.getUserPermissions(user),
      sessionId,
      deviceId: device?.id,
      ipAddress: device?.ipAddress,
      mfa: user.mfaEnabled ? {
        verified: user.mfaVerified,
        method: user.mfaMethod,
        timestamp: user.mfaTimestamp
      } : undefined
    };
    
    const accessToken = await this.signToken(payload);
    const refreshToken = await this.generateRefreshToken(user, sessionId, jti);
    
    // Store token metadata for tracking
    await this.storeTokenMetadata(jti, user.id, sessionId, device);
    
    return { accessToken, refreshToken, expiresIn: this.accessTokenTTL };
  }
  
  async validateToken(token: string, options?: ValidationOptions): Promise<EnhancedJWTPayload> {
    // Verify signature
    const payload = await this.verifySignature(token);
    
    // Check blacklist
    if (await this.isBlacklisted(payload.jti)) {
      throw new UnauthorizedError('Token has been revoked');
    }
    
    // Validate claims
    this.validateClaims(payload, options);
    
    // Check device/IP binding if configured
    if (options?.validateBinding) {
      await this.validateBinding(payload, options);
    }
    
    // Check MFA requirements
    if (options?.requireMFA && (!payload.mfa?.verified)) {
      throw new UnauthorizedError('MFA verification required');
    }
    
    return payload;
  }
}
```

### 2.2 Rate Limiting Strategy

#### Redis-based Rate Limiter
```typescript
class AdvancedRateLimiter {
  private strategies: Map<string, RateLimitStrategy> = new Map([
    ['default', { windowMs: 60000, max: 100 }],
    ['auth', { windowMs: 900000, max: 5 }], // 5 attempts per 15 min
    ['api', { windowMs: 60000, max: 1000 }],
    ['upload', { windowMs: 3600000, max: 100 }],
    ['export', { windowMs: 86400000, max: 10 }],
    ['ai-processing', { windowMs: 3600000, max: 50 }]
  ]);
  
  async checkLimit(
    key: string, 
    strategy: string = 'default',
    options?: RateLimitOptions
  ): Promise<RateLimitResult> {
    const config = this.strategies.get(strategy)!;
    const identifier = this.getIdentifier(key, options);
    
    // Use sliding window with Redis sorted sets
    const now = Date.now();
    const windowStart = now - config.windowMs;
    
    // Remove old entries
    await redis.zremrangebyscore(identifier, '-inf', windowStart);
    
    // Count requests in window
    const count = await redis.zcard(identifier);
    
    if (count >= config.max) {
      // Calculate retry-after
      const oldestRequest = await redis.zrange(identifier, 0, 0, 'WITHSCORES');
      const retryAfter = oldestRequest[1] + config.windowMs - now;
      
      return {
        allowed: false,
        limit: config.max,
        remaining: 0,
        retryAfter: Math.ceil(retryAfter / 1000),
        resetAt: new Date(oldestRequest[1] + config.windowMs)
      };
    }
    
    // Add current request
    await redis.zadd(identifier, now, `${now}-${crypto.randomBytes(4).toString('hex')}`);
    await redis.expire(identifier, Math.ceil(config.windowMs / 1000));
    
    return {
      allowed: true,
      limit: config.max,
      remaining: config.max - count - 1,
      retryAfter: null,
      resetAt: new Date(now + config.windowMs)
    };
  }
  
  // Distributed rate limiting across multiple instances
  async checkDistributedLimit(
    key: string,
    globalLimit: number,
    windowMs: number
  ): Promise<boolean> {
    const script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local window = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      
      redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
      local count = redis.call('ZCARD', key)
      
      if count < limit then
        redis.call('ZADD', key, now, now)
        redis.call('EXPIRE', key, window / 1000)
        return 1
      else
        return 0
      end
    `;
    
    const result = await redis.eval(
      script,
      1,
      key,
      globalLimit,
      windowMs,
      Date.now()
    );
    
    return result === 1;
  }
}
```

### 2.3 DDoS Protection

```typescript
class DDoSProtection {
  private readonly thresholds = {
    requestsPerSecond: 100,
    connectionsPerIP: 50,
    bandwidthMbps: 100,
    cpuUsagePercent: 80,
    memoryUsagePercent: 85
  };
  
  async detectAndMitigate(): Promise<void> {
    // Monitor incoming traffic patterns
    const metrics = await this.collectMetrics();
    
    // Detect anomalies
    const anomalies = this.detectAnomalies(metrics);
    
    if (anomalies.length > 0) {
      // Activate protection measures
      await this.activateProtection(anomalies);
      
      // Alert operations team
      await this.alertOperations(anomalies);
      
      // Log incident
      await this.logIncident(anomalies);
    }
  }
  
  private async activateProtection(anomalies: Anomaly[]): Promise<void> {
    for (const anomaly of anomalies) {
      switch (anomaly.type) {
        case 'high_request_rate':
          await this.enableRateLimiting();
          await this.enableCaptcha();
          break;
        case 'suspicious_pattern':
          await this.blockSuspiciousIPs(anomaly.sources);
          break;
        case 'resource_exhaustion':
          await this.enableCircuitBreaker();
          await this.scaleResources();
          break;
      }
    }
  }
}
```

### 2.4 Security Headers Configuration

```typescript
class SecurityHeadersConfig {
  static getProductionHeaders(): SecurityHeaders {
    return {
      // Content Security Policy
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' 'nonce-{NONCE}' https://trusted-cdn.com",
        "style-src 'self' 'nonce-{NONCE}' https://fonts.googleapis.com",
        "img-src 'self' data: https:",
        "font-src 'self' https://fonts.gstatic.com",
        "connect-src 'self' https://api.olgulve.no wss://ws.olgulve.no",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "upgrade-insecure-requests",
        "block-all-mixed-content",
        "report-uri /api/security/csp-report"
      ].join('; '),
      
      // Strict Transport Security (2 years, includeSubDomains, preload)
      'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
      
      // Prevent clickjacking
      'X-Frame-Options': 'DENY',
      
      // Prevent MIME sniffing
      'X-Content-Type-Options': 'nosniff',
      
      // XSS Protection (legacy)
      'X-XSS-Protection': '1; mode=block',
      
      // Referrer Policy
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      
      // Permissions Policy
      'Permissions-Policy': [
        'geolocation=()',
        'microphone=()',
        'camera=()',
        'payment=()',
        'usb=()',
        'magnetometer=()',
        'gyroscope=()',
        'accelerometer=()',
        'ambient-light-sensor=()',
        'autoplay=(self)',
        'encrypted-media=(self)',
        'picture-in-picture=(self)',
        'sync-xhr=(self)',
        'document-domain=()',
        'interest-cohort=()'
      ].join(', '),
      
      // CORS headers
      'Access-Control-Allow-Origin': process.env.FRONTEND_URL!,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Request-ID, X-Correlation-ID',
      'Access-Control-Max-Age': '86400',
      
      // Additional security headers
      'X-DNS-Prefetch-Control': 'off',
      'X-Download-Options': 'noopen',
      'X-Permitted-Cross-Domain-Policies': 'none',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin'
    };
  }
}
```

### 2.5 API Key Management

```typescript
class APIKeyManager {
  async generateAPIKey(
    clientId: string, 
    permissions: Permission[],
    options?: APIKeyOptions
  ): Promise<APIKey> {
    const key = this.generateSecureKey();
    const hashedKey = await this.hashKey(key);
    
    const apiKey: APIKey = {
      id: generateId(),
      clientId,
      keyHash: hashedKey,
      prefix: key.substring(0, 8),
      permissions,
      rateLimit: options?.rateLimit || 1000,
      expiresAt: options?.expiresAt,
      allowedIPs: options?.allowedIPs || [],
      allowedDomains: options?.allowedDomains || [],
      createdAt: new Date(),
      lastUsedAt: null,
      usageCount: 0
    };
    
    await this.storeAPIKey(apiKey);
    
    // Return the key only once
    return { ...apiKey, key };
  }
  
  async validateAPIKey(key: string, request: Request): Promise<APIKeyValidation> {
    const hashedKey = await this.hashKey(key);
    const apiKey = await this.findByHash(hashedKey);
    
    if (!apiKey) {
      throw new UnauthorizedError('Invalid API key');
    }
    
    // Check expiration
    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
      throw new UnauthorizedError('API key expired');
    }
    
    // Check IP restrictions
    if (apiKey.allowedIPs.length > 0 && !apiKey.allowedIPs.includes(request.ip)) {
      throw new UnauthorizedError('IP not allowed');
    }
    
    // Check domain restrictions
    if (apiKey.allowedDomains.length > 0) {
      const origin = request.headers.origin || request.headers.referer;
      if (!this.isDomainAllowed(origin, apiKey.allowedDomains)) {
        throw new UnauthorizedError('Domain not allowed');
      }
    }
    
    // Update usage statistics
    await this.updateUsageStats(apiKey.id);
    
    return {
      valid: true,
      clientId: apiKey.clientId,
      permissions: apiKey.permissions,
      rateLimit: apiKey.rateLimit
    };
  }
}
```

---

## 3. Multi-Tenant Architecture (Task 063)

### 3.1 Row-Level Security (RLS) in PostgreSQL

#### Database Schema with RLS
```sql
-- Enable RLS on all tenant-specific tables
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;

-- Create tenant isolation policy
CREATE POLICY tenant_isolation ON projects
  FOR ALL
  TO application_role
  USING (tenant_id = current_setting('app.current_tenant')::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create read policy for shared data
CREATE POLICY shared_read ON pricebook_items
  FOR SELECT
  TO application_role
  USING (is_global = true OR tenant_id = current_setting('app.current_tenant')::uuid);

-- Create admin bypass policy
CREATE POLICY admin_bypass ON projects
  FOR ALL
  TO admin_role
  USING (true)
  WITH CHECK (true);

-- Function to set current tenant
CREATE OR REPLACE FUNCTION set_current_tenant(p_tenant_id uuid)
RETURNS void AS $$
BEGIN
  PERFORM set_config('app.current_tenant', p_tenant_id::text, false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Audit function for RLS violations
CREATE OR REPLACE FUNCTION audit_rls_violation()
RETURNS event_trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT * FROM pg_event_trigger_ddl_commands()
  LOOP
    INSERT INTO security_audit_log (
      event_type,
      table_name,
      user_name,
      tenant_id,
      details,
      timestamp
    ) VALUES (
      'rls_violation_attempt',
      r.object_identity,
      current_user,
      current_setting('app.current_tenant', true)::uuid,
      row_to_json(r),
      now()
    );
  END LOOP;
END;
$$ LANGUAGE plpgsql;

CREATE EVENT TRIGGER audit_rls_violations
  ON ddl_command_end
  EXECUTE FUNCTION audit_rls_violation();
```

#### Tenant Context Middleware
```typescript
class TenantContextMiddleware {
  async setTenantContext(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as AuthenticatedRequest).user;
      
      if (!user?.tenantId) {
        throw new UnauthorizedError('Tenant context required');
      }
      
      // Validate tenant exists and is active
      const tenant = await this.validateTenant(user.tenantId);
      
      if (!tenant.isActive) {
        throw new ForbiddenError('Tenant is inactive');
      }
      
      // Set tenant context for this request
      req.tenantContext = {
        tenantId: tenant.id,
        tenantName: tenant.name,
        plan: tenant.plan,
        limits: tenant.limits,
        features: tenant.features
      };
      
      // Set PostgreSQL session variable for RLS
      await prisma.$executeRaw`SELECT set_current_tenant(${tenant.id}::uuid)`;
      
      // Set tenant context for logging
      logger.setContext({ tenantId: tenant.id });
      
      next();
    } catch (error) {
      next(error);
    }
  }
}
```

### 3.2 Tenant Isolation Strategies

#### Data Isolation Levels
```typescript
enum IsolationLevel {
  SHARED_DATABASE_SHARED_SCHEMA = 'shared_db_shared_schema', // RLS only
  SHARED_DATABASE_SEPARATE_SCHEMA = 'shared_db_separate_schema', // Schema per tenant
  SEPARATE_DATABASE = 'separate_database', // Database per tenant
  SEPARATE_CLUSTER = 'separate_cluster' // Dedicated infrastructure
}

class TenantIsolationManager {
  async provisionTenant(
    tenant: TenantConfig,
    isolationLevel: IsolationLevel
  ): Promise<TenantProvisionResult> {
    switch (isolationLevel) {
      case IsolationLevel.SHARED_DATABASE_SHARED_SCHEMA:
        return this.provisionSharedSchema(tenant);
        
      case IsolationLevel.SHARED_DATABASE_SEPARATE_SCHEMA:
        return this.provisionSeparateSchema(tenant);
        
      case IsolationLevel.SEPARATE_DATABASE:
        return this.provisionSeparateDatabase(tenant);
        
      case IsolationLevel.SEPARATE_CLUSTER:
        return this.provisionSeparateCluster(tenant);
    }
  }
  
  private async provisionSeparateSchema(tenant: TenantConfig): Promise<TenantProvisionResult> {
    const schemaName = `tenant_${tenant.id}`;
    
    // Create schema
    await prisma.$executeRaw`CREATE SCHEMA IF NOT EXISTS ${Prisma.raw(schemaName)}`;
    
    // Set search path
    await prisma.$executeRaw`SET search_path TO ${Prisma.raw(schemaName)}, public`;
    
    // Run migrations in tenant schema
    await this.runMigrationsInSchema(schemaName);
    
    // Create tenant-specific roles
    await this.createTenantRoles(tenant.id);
    
    // Set up cross-tenant query restrictions
    await this.setupQueryRestrictions(schemaName);
    
    return {
      success: true,
      schemaName,
      connectionString: this.generateConnectionString(schemaName)
    };
  }
}
```

### 3.3 Encryption Per Tenant

```typescript
class TenantEncryptionService {
  private tenantKeys: Map<string, TenantKeySet> = new Map();
  
  async initializeTenantEncryption(tenantId: string): Promise<void> {
    // Generate tenant-specific keys
    const masterKey = await this.generateMasterKey();
    const dataKey = await this.deriveDataKey(masterKey, tenantId);
    
    const keySet: TenantKeySet = {
      tenantId,
      masterKey: await this.encryptMasterKey(masterKey),
      dataKey,
      rotationSchedule: this.getRotationSchedule(),
      createdAt: new Date(),
      version: 1
    };
    
    // Store in secure key management service
    await this.storeKeySet(keySet);
    
    // Cache for performance
    this.tenantKeys.set(tenantId, keySet);
  }
  
  async encryptTenantData(
    tenantId: string,
    data: any,
    classification: DataClassification
  ): Promise<EncryptedData> {
    const keySet = await this.getTenantKeySet(tenantId);
    
    // Select encryption method based on classification
    const method = this.getEncryptionMethod(classification);
    
    // Encrypt data
    const encrypted = await this.encrypt(data, keySet.dataKey, method);
    
    // Add integrity check
    const hmac = await this.generateHMAC(encrypted, keySet.dataKey);
    
    return {
      data: encrypted,
      hmac,
      tenantId,
      classification,
      keyVersion: keySet.version,
      algorithm: method.algorithm,
      timestamp: new Date()
    };
  }
  
  async rotateTenantKeys(tenantId: string): Promise<void> {
    const oldKeySet = await this.getTenantKeySet(tenantId);
    
    // Generate new keys
    const newKeySet = await this.generateNewKeySet(tenantId, oldKeySet.version + 1);
    
    // Re-encrypt existing data
    await this.reencryptTenantData(tenantId, oldKeySet, newKeySet);
    
    // Update key storage
    await this.updateKeySet(newKeySet);
    
    // Archive old keys (for decryption of old data)
    await this.archiveKeySet(oldKeySet);
  }
}
```

### 3.4 Resource Quotas and Limits

```typescript
interface TenantQuota {
  storage: {
    maxBytes: number;
    currentBytes: number;
    fileCount: number;
    maxFileSize: number;
  };
  api: {
    requestsPerMinute: number;
    requestsPerDay: number;
    concurrentRequests: number;
  };
  users: {
    maxUsers: number;
    maxConcurrentSessions: number;
  };
  compute: {
    maxCPUSeconds: number;
    maxMemoryMB: number;
    maxAIProcessingJobs: number;
  };
  data: {
    maxProjects: number;
    maxDocuments: number;
    maxLeads: number;
    retentionDays: number;
  };
}

class TenantQuotaEnforcer {
  async checkQuota(
    tenantId: string,
    resource: string,
    requested: number
  ): Promise<QuotaCheckResult> {
    const quota = await this.getTenantQuota(tenantId);
    const usage = await this.getCurrentUsage(tenantId, resource);
    
    const available = this.getAvailable(quota, usage, resource);
    
    if (requested > available) {
      // Log quota exceeded attempt
      await this.logQuotaExceeded(tenantId, resource, requested, available);
      
      return {
        allowed: false,
        available,
        requested,
        reason: `Quota exceeded for ${resource}`,
        upgradeOptions: await this.getUpgradeOptions(tenantId)
      };
    }
    
    // Reserve quota
    await this.reserveQuota(tenantId, resource, requested);
    
    return {
      allowed: true,
      available: available - requested,
      requested
    };
  }
  
  async enforceRateLimit(
    tenantId: string,
    endpoint: string
  ): Promise<RateLimitResult> {
    const limits = await this.getTenantRateLimits(tenantId);
    const key = `${tenantId}:${endpoint}`;
    
    // Use token bucket algorithm
    const bucket = await this.getTokenBucket(key, limits);
    
    if (bucket.tokens < 1) {
      return {
        allowed: false,
        retryAfter: bucket.refillTime,
        limit: limits.requestsPerMinute,
        remaining: 0
      };
    }
    
    // Consume token
    await this.consumeToken(bucket);
    
    return {
      allowed: true,
      limit: limits.requestsPerMinute,
      remaining: bucket.tokens - 1
    };
  }
}
```

### 3.5 Performance Isolation

```typescript
class TenantPerformanceIsolation {
  async executeQuery(
    query: string,
    params: any[],
    tenantId: string
  ): Promise<QueryResult> {
    // Get tenant's connection pool
    const pool = await this.getTenantPool(tenantId);
    
    // Set statement timeout based on tenant plan
    const timeout = await this.getQueryTimeout(tenantId);
    
    // Set work_mem based on tenant plan
    const workMem = await this.getWorkMem(tenantId);
    
    // Execute with resource limits
    const client = await pool.connect();
    try {
      await client.query(`SET statement_timeout = ${timeout}`);
      await client.query(`SET work_mem = '${workMem}'`);
      await client.query(`SET app.current_tenant = '${tenantId}'`);
      
      // Monitor query performance
      const startTime = Date.now();
      const result = await client.query(query, params);
      const duration = Date.now() - startTime;
      
      // Track resource usage
      await this.trackResourceUsage(tenantId, {
        queryCount: 1,
        queryTime: duration,
        rowsReturned: result.rowCount
      });
      
      return result;
    } finally {
      client.release();
    }
  }
  
  async isolateCPUUsage(tenantId: string, task: () => Promise<any>): Promise<any> {
    // Use worker threads with CPU limits
    const worker = await this.getWorker(tenantId);
    
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        worker.terminate();
        reject(new Error('CPU quota exceeded'));
      }, this.getCPUTimeout(tenantId));
      
      worker.postMessage({ task: task.toString(), tenantId });
      
      worker.on('message', (result) => {
        clearTimeout(timeout);
        resolve(result);
      });
      
      worker.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }
}
```

---

## 4. Security Architecture Diagrams

### 4.1 Overall Security Architecture
```
┌─────────────────────────────────────────────────────────────┐
│                     External Clients                         │
└─────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                      WAF / DDoS Protection                   │
├─────────────────────────────────────────────────────────────┤
│                          Rate Limiter                        │
├─────────────────────────────────────────────────────────────┤
│                         API Gateway                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │   Auth      │  │   CORS      │  │   Security  │        │
│  │   Service   │  │   Handler   │  │   Headers   │        │
│  └─────────────┘  └─────────────┘  └─────────────┘        │
├─────────────────────────────────────────────────────────────┤
│                     Application Layer                        │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │   Tenant    │  │   GDPR      │  │   Audit     │        │
│  │   Context   │  │   Service   │  │   Logger    │        │
│  └─────────────┘  └─────────────┘  └─────────────┘        │
├─────────────────────────────────────────────────────────────┤
│                       Data Layer                             │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │     RLS     │  │  Encryption │  │   Backup    │        │
│  │   Policies  │  │   at Rest   │  │   Service   │        │
│  └─────────────┘  └─────────────┘  └─────────────┘        │
└─────────────────────────────────────────────────────────────┘
```

### 4.2 Authentication Flow
```
┌──────────┐      ┌──────────┐      ┌──────────┐      ┌──────────┐
│  Client  │      │   API    │      │   Auth   │      │Database  │
└────┬─────┘      └────┬─────┘      └────┬─────┘      └────┬─────┘
     │                  │                  │                  │
     │  1. Login Request│                  │                  │
     │─────────────────▶│                  │                  │
     │                  │  2. Validate     │                  │
     │                  │─────────────────▶│                  │
     │                  │                  │  3. Check User   │
     │                  │                  │─────────────────▶│
     │                  │                  │◀─────────────────│
     │                  │                  │  4. Generate JWT │
     │                  │◀─────────────────│                  │
     │  5. Return Token │                  │                  │
     │◀─────────────────│                  │                  │
     │                  │                  │                  │
     │  6. API Request  │                  │                  │
     │  with JWT        │                  │                  │
     │─────────────────▶│  7. Verify Token │                  │
     │                  │─────────────────▶│                  │
     │                  │◀─────────────────│                  │
     │                  │  8. Set Tenant   │                  │
     │                  │  Context         │                  │
     │                  │──────────────────────────────────▶│
     │  9. Response     │                  │                  │
     │◀─────────────────│                  │                  │
```

---

## 5. GDPR Compliance Checklist

### 5.1 Technical Measures
- [ ] Encryption at rest implemented for all personal data
- [ ] Encryption in transit (TLS 1.3) for all communications
- [ ] Pseudonymization capabilities implemented
- [ ] Data minimization controls in place
- [ ] Access controls and authentication implemented
- [ ] Audit logging for all data access
- [ ] Automated data retention and deletion
- [ ] Secure backup and recovery procedures
- [ ] Regular security testing and penetration testing
- [ ] Vulnerability management process

### 5.2 Organizational Measures
- [ ] Privacy Impact Assessments (PIA) conducted
- [ ] Data Protection Officer (DPO) appointed
- [ ] Privacy by Design principles adopted
- [ ] Staff training on data protection
- [ ] Incident response plan created
- [ ] Breach notification procedures documented
- [ ] Third-party processor agreements in place
- [ ] Data transfer agreements for international transfers
- [ ] Regular compliance audits scheduled
- [ ] Privacy policy and notices updated

### 5.3 Data Subject Rights
- [ ] Right to access mechanism implemented
- [ ] Right to rectification functionality
- [ ] Right to erasure (deletion) process
- [ ] Right to restrict processing controls
- [ ] Data portability export formats
- [ ] Right to object handling process
- [ ] Automated decision-making opt-out
- [ ] Consent management system
- [ ] Age verification for minors
- [ ] Identity verification procedures

---

## 6. API Security Middleware Specifications

### 6.1 Security Middleware Stack
```typescript
// Middleware execution order is critical for security
app.use(helmet()); // Basic security headers
app.use(corsMiddleware); // CORS configuration
app.use(rateLimiter); // Rate limiting
app.use(securityHeaders); // Advanced security headers
app.use(requestValidator); // Input validation
app.use(authMiddleware); // Authentication
app.use(tenantContext); // Multi-tenant isolation
app.use(permissionChecker); // Authorization
app.use(auditLogger); // Audit logging
app.use(encryptionMiddleware); // Field-level encryption
app.use(responseFilter); // Output filtering
```

### 6.2 Input Validation and Sanitization
```typescript
class InputValidator {
  private validators = {
    sql: /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION|FROM|WHERE)\b)/gi,
    xss: /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    pathTraversal: /\.\.[\/\\]/g,
    commandInjection: /[;&|`$()]/g,
    ldapInjection: /[*()\\\/\0]/g,
    xmlInjection: /<!DOCTYPE|<!ENTITY|SYSTEM|PUBLIC/gi,
    noSqlInjection: /[$ne|$gt|$lt|$gte|$lte|$in|$nin|$and|$or|$not|$nor]/g
  };
  
  async validateInput(data: any, schema: ValidationSchema): Promise<ValidatedData> {
    // Type validation
    const typeValidated = await this.validateTypes(data, schema);
    
    // Pattern validation
    const patternValidated = await this.validatePatterns(typeValidated, schema);
    
    // Business logic validation
    const businessValidated = await this.validateBusinessRules(patternValidated, schema);
    
    // Sanitization
    const sanitized = await this.sanitize(businessValidated, schema);
    
    // Check for injection attempts
    await this.checkInjectionAttempts(sanitized);
    
    return sanitized;
  }
  
  private async checkInjectionAttempts(data: any): Promise<void> {
    const stringData = JSON.stringify(data);
    
    for (const [type, pattern] of Object.entries(this.validators)) {
      if (pattern.test(stringData)) {
        // Log potential attack
        await this.logSecurityEvent({
          type: `${type}_injection_attempt`,
          data: data,
          timestamp: new Date()
        });
        
        throw new SecurityError(`Potential ${type} injection detected`);
      }
    }
  }
}
```

---

## 7. Penetration Testing Plan

### 7.1 Testing Scope
- **Authentication & Authorization**: JWT validation, session management, MFA
- **Input Validation**: SQL injection, XSS, XXE, command injection
- **Business Logic**: Privilege escalation, tenant isolation bypass
- **API Security**: Rate limiting bypass, CORS misconfiguration
- **Cryptography**: Weak encryption, insecure random generation
- **Infrastructure**: Network segmentation, firewall rules

### 7.2 Testing Methodology
1. **Reconnaissance**: Information gathering, subdomain enumeration
2. **Scanning**: Port scanning, vulnerability scanning
3. **Enumeration**: Service enumeration, user enumeration
4. **Exploitation**: Exploit identified vulnerabilities
5. **Post-Exploitation**: Privilege escalation, lateral movement
6. **Reporting**: Document findings with severity ratings

### 7.3 Security Test Cases
```typescript
describe('Security Test Suite', () => {
  describe('Authentication', () => {
    test('should prevent JWT token reuse after logout');
    test('should enforce MFA for sensitive operations');
    test('should rate limit login attempts');
    test('should prevent session fixation');
  });
  
  describe('Tenant Isolation', () => {
    test('should prevent cross-tenant data access');
    test('should isolate tenant resources');
    test('should enforce tenant quotas');
    test('should prevent tenant ID manipulation');
  });
  
  describe('Input Validation', () => {
    test('should prevent SQL injection');
    test('should prevent XSS attacks');
    test('should prevent path traversal');
    test('should prevent XXE attacks');
  });
  
  describe('GDPR Compliance', () => {
    test('should allow data export');
    test('should process deletion requests');
    test('should track consent');
    test('should anonymize data properly');
  });
});
```

---

## 8. Compliance Documentation Templates

### 8.1 Data Processing Agreement Template
```markdown
# Data Processing Agreement

This Data Processing Agreement ("DPA") forms part of the Contract for Services...

## 1. Definitions
- "Data Controller" means...
- "Data Processor" means...
- "Personal Data" means...

## 2. Processing of Personal Data
The Processor shall:
- Process Personal Data only on documented instructions
- Ensure confidentiality of persons processing data
- Implement appropriate technical and organizational measures
- Assist the Controller with data subject requests
- Delete or return Personal Data at end of services
```

### 8.2 Privacy Impact Assessment Template
```markdown
# Privacy Impact Assessment

## Project Details
- Project Name:
- Date:
- Data Protection Officer:

## Data Flow Analysis
1. What personal data is collected?
2. How is it collected?
3. Where is it stored?
4. Who has access?
5. How long is it retained?

## Risk Assessment
| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Data breach | Medium | High | Encryption, access controls |
| Unauthorized access | Low | High | MFA, audit logging |
```

---

## Implementation Priority

### Phase 1: Foundation (Week 1-2)
1. Enhanced JWT implementation with refresh tokens
2. Basic rate limiting with Redis
3. Security headers configuration
4. Input validation framework

### Phase 2: GDPR Core (Week 3-4)
1. Consent management system
2. Data subject rights APIs
3. Audit logging enhancement
4. Data retention automation

### Phase 3: Multi-tenancy (Week 5-6)
1. PostgreSQL RLS implementation
2. Tenant context middleware
3. Per-tenant encryption
4. Resource quota enforcement

### Phase 4: Advanced Security (Week 7-8)
1. DDoS protection
2. Advanced rate limiting strategies
3. API key management
4. Security monitoring and alerting

---

## Monitoring and Metrics

### Security KPIs
- Authentication success/failure rate
- API response times by tenant
- Rate limit violations per endpoint
- Data access audit trail completeness
- GDPR request processing time
- Security incident response time
- Vulnerability remediation time

### Compliance Metrics
- Consent collection rate
- Data retention compliance percentage
- Breach notification time
- Data subject request response time
- Third-party processor compliance
- Security training completion rate

---

## Conclusion

This comprehensive security architecture provides defense-in-depth protection for the OLGulve Project Manager, ensuring GDPR compliance, robust API security, and complete tenant isolation. Regular security assessments and updates will be necessary to maintain this security posture.