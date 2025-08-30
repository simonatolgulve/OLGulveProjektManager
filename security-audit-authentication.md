# Authentication & Session Security Audit Report
**OLGulve Project Manager**  
**Date**: 2025-08-15  
**Auditor**: SA-2-AUTHENTICATION Security Scanner

## Executive Summary

Critical security vulnerabilities identified in the authentication implementation. The current setup uses **hardcoded plaintext credentials** and lacks essential security controls. Immediate remediation required before production deployment.

**Risk Level**: 🚨 **CRITICAL**

## Critical Vulnerabilities Found

### 1. ⚠️ CRITICAL: Hardcoded Plaintext Credentials
**Location**: `apps/web/lib/auth.ts:24-25`  
**OWASP**: A07:2021 – Identification and Authentication Failures  
**CWE**: CWE-798 (Use of Hard-coded Credentials), CWE-256 (Unprotected Storage of Credentials)

**Finding**:
- Hardcoded admin credentials: `admin@olgulve.dk` / `admin123`
- Password stored and compared in plaintext
- No password hashing implementation

**Impact**: Complete authentication bypass, credential exposure in source control

### 2. ⚠️ CRITICAL: No Password Hashing
**Location**: `apps/web/lib/auth.ts`, Database schema  
**OWASP**: A02:2021 – Cryptographic Failures  
**CWE**: CWE-256, CWE-916 (Use of Password Hash With Insufficient Computational Effort)

**Finding**:
- No bcrypt, argon2, or other secure hashing library implemented
- User model in Prisma schema lacks password field entirely
- Authentication performs plaintext comparison

**Impact**: Password exposure in case of database breach

### 3. ⚠️ HIGH: Missing Multi-Factor Authentication (MFA)
**OWASP**: A07:2021 – Identification and Authentication Failures  
**CWE**: CWE-308 (Single-Factor Authentication)

**Finding**:
- No MFA/2FA implementation found
- No TOTP support
- Single-factor authentication only

**Impact**: Reduced defense against compromised credentials

### 4. ⚠️ HIGH: Weak Session Configuration
**Location**: `apps/web/lib/auth.ts`  
**OWASP**: A07:2021 – Identification and Authentication Failures  
**CWE**: CWE-613 (Insufficient Session Expiration)

**Finding**:
- No session timeout configuration
- No idle timeout implementation
- JWT used without explicit expiration settings
- No refresh token mechanism

**Impact**: Sessions remain valid indefinitely, increasing attack window

### 5. ⚠️ HIGH: Insufficient CSRF Protection
**OWASP**: A01:2021 – Broken Access Control  
**CWE**: CWE-352 (Cross-Site Request Forgery)

**Finding**:
- NextAuth.js CSRF protection not explicitly configured
- No custom CSRF token validation
- Cookie security settings not defined

**Impact**: Vulnerable to CSRF attacks on state-changing operations

### 6. ⚠️ MEDIUM: Weak AUTH_SECRET
**Location**: `.env:42`  
**OWASP**: A02:2021 – Cryptographic Failures  
**CWE**: CWE-330 (Use of Insufficiently Random Values)

**Finding**:
- AUTH_SECRET appears weak: `sMGJD1l97jPhN` (only 13 characters)
- Should be at least 32 random characters

**Impact**: Potential JWT signature attacks

### 7. ⚠️ MEDIUM: Missing Password Policy
**OWASP**: A07:2021 – Identification and Authentication Failures  
**CWE**: CWE-521 (Weak Password Requirements)

**Finding**:
- No password complexity requirements
- No minimum length enforcement
- No password history
- No common password blacklist

**Impact**: Users can set weak passwords

### 8. ✅ POSITIVE: Rate Limiting on Auth Endpoints
**Location**: `nginx/conf.d/default.conf:61-63`

**Finding**:
- Auth endpoints have rate limiting: 5 requests per minute
- Burst limit of 2 requests
- Connection limit of 5 per IP

**Note**: Good nginx-level protection, but application-level rate limiting also recommended

## Detailed Remediation Plan

### 1. Implement Secure Password Storage

```typescript
// apps/web/lib/password.ts
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12; // OWASP recommended minimum

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string, 
  hashedPassword: string
): Promise<boolean> {
  return bcrypt.compare(password, hashedPassword);
}

// Password policy validation
export function validatePasswordStrength(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  
  // NIST 800-63B recommendations
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }
  
  if (password.length > 64) {
    errors.push('Password must not exceed 64 characters');
  }
  
  // Check against common passwords (implement with zxcvbn or similar)
  if (isCommonPassword(password)) {
    errors.push('Password is too common');
  }
  
  // Check for personal information (if user context available)
  // Additional entropy checks
  
  return {
    valid: errors.length === 0,
    errors
  };
}
```

### 2. Update Prisma Schema with Secure User Model

```prisma
// apps/api/prisma/schema.prisma
model User {
  id                String    @id @default(cuid())
  email            String    @unique
  emailVerified    DateTime?
  password         String    // Hashed with bcrypt
  name             String?
  role             UserRole  @default(USER)
  
  // MFA fields
  mfaEnabled       Boolean   @default(false)
  mfaSecret        String?   // Encrypted TOTP secret
  mfaBackupCodes   String[]  // Hashed backup codes
  
  // Security tracking
  lastLogin        DateTime?
  lastPasswordChange DateTime @default(now())
  failedAttempts   Int       @default(0)
  lockedUntil      DateTime?
  
  // Session management
  sessions         Session[]
  
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
  
  // Relations
  projects         Project[]
  
  @@map("users")
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  // Additional tracking
  userAgent    String?
  ipAddress    String?
  createdAt    DateTime @default(now())
  
  @@index([userId])
  @@map("sessions")
}
```

### 3. Secure NextAuth.js Configuration

```typescript
// apps/web/lib/auth.ts
import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { authenticator } from 'otplib';
import crypto from 'crypto';

export const authOptions = {
  adapter: PrismaAdapter(prisma),
  
  session: {
    strategy: "jwt",
    maxAge: 30 * 60, // 30 minutes
    updateAge: 5 * 60, // Update session every 5 minutes
  },
  
  jwt: {
    maxAge: 30 * 60, // 30 minutes
    // Use strong secret from environment
    secret: process.env.AUTH_SECRET,
  },
  
  cookies: {
    sessionToken: {
      name: `__Secure-next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
    csrfToken: {
      name: `__Host-next-auth.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
  
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        mfaCode: { label: "2FA Code", type: "text", optional: true }
      },
      
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Missing credentials");
        }
        
        // Rate limiting check
        const rateLimitResult = await checkRateLimit(credentials.email);
        if (!rateLimitResult.allowed) {
          throw new Error(`Too many attempts. Try again in ${rateLimitResult.retryAfter} seconds`);
        }
        
        // Find user with security checks
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          select: {
            id: true,
            email: true,
            password: true,
            name: true,
            role: true,
            mfaEnabled: true,
            mfaSecret: true,
            failedAttempts: true,
            lockedUntil: true,
          }
        });
        
        if (!user) {
          // Prevent user enumeration - same error for all failures
          await recordFailedAttempt(credentials.email);
          throw new Error("Invalid credentials");
        }
        
        // Check if account is locked
        if (user.lockedUntil && user.lockedUntil > new Date()) {
          throw new Error("Account temporarily locked");
        }
        
        // Verify password
        const isValidPassword = await verifyPassword(
          credentials.password,
          user.password
        );
        
        if (!isValidPassword) {
          await recordFailedAttempt(credentials.email);
          throw new Error("Invalid credentials");
        }
        
        // Check MFA if enabled
        if (user.mfaEnabled && user.mfaSecret) {
          if (!credentials.mfaCode) {
            throw new Error("2FA code required");
          }
          
          const isValidMFA = authenticator.verify({
            token: credentials.mfaCode,
            secret: user.mfaSecret,
          });
          
          if (!isValidMFA) {
            await recordFailedAttempt(credentials.email);
            throw new Error("Invalid 2FA code");
          }
        }
        
        // Reset failed attempts on successful login
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedAttempts: 0,
            lastLogin: new Date(),
          }
        });
        
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      }
    })
  ],
  
  callbacks: {
    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.sessionId = crypto.randomUUID();
      }
      
      // Check if token should be refreshed
      const tokenAge = Date.now() - (token.iat || 0) * 1000;
      if (tokenAge > 25 * 60 * 1000) { // 25 minutes
        // Token is close to expiry, trigger refresh
        token.refreshed = true;
      }
      
      return token;
    },
    
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.sessionId = token.sessionId as string;
      }
      return session;
    },
  },
  
  events: {
    async signIn({ user, account }) {
      // Log successful sign-in for audit
      console.log(`User ${user.email} signed in at ${new Date().toISOString()}`);
    },
    
    async signOut({ session, token }) {
      // Invalidate session
      if (token?.sessionId) {
        // Add to blacklist or invalidate in database
      }
    },
  },
  
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },
};

// Rate limiting implementation
async function checkRateLimit(email: string): Promise<{
  allowed: boolean;
  retryAfter?: number;
}> {
  const key = `auth_attempt:${email}`;
  const maxAttempts = 5;
  const windowMs = 15 * 60 * 1000; // 15 minutes
  
  // Implement with Redis or in-memory store
  // This is a simplified example
  return { allowed: true };
}

async function recordFailedAttempt(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
  });
  
  if (user) {
    const newFailedAttempts = user.failedAttempts + 1;
    const shouldLock = newFailedAttempts >= 5;
    
    await prisma.user.update({
      where: { email },
      data: {
        failedAttempts: newFailedAttempts,
        ...(shouldLock && {
          lockedUntil: new Date(Date.now() + 15 * 60 * 1000), // 15 minutes
        }),
      },
    });
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth(authOptions);
```

### 4. Implement MFA Support

```typescript
// apps/web/lib/mfa.ts
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import crypto from 'crypto';

export async function generateMFASecret(email: string): Promise<{
  secret: string;
  qrCode: string;
  backupCodes: string[];
}> {
  const secret = authenticator.generateSecret();
  
  const otpauth = authenticator.keyuri(
    email,
    'OLGulve Project Manager',
    secret
  );
  
  const qrCode = await QRCode.toDataURL(otpauth);
  
  // Generate backup codes
  const backupCodes = Array.from({ length: 10 }, () => 
    crypto.randomBytes(4).toString('hex').toUpperCase()
  );
  
  return { secret, qrCode, backupCodes };
}

export function verifyMFAToken(token: string, secret: string): boolean {
  return authenticator.verify({ token, secret });
}
```

### 5. Enhanced Middleware with Security Headers

```typescript
// apps/web/middleware.ts
import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export default auth(async (req) => {
  const { nextUrl } = req;
  const session = req.auth;
  
  // Security headers
  const response = NextResponse.next();
  
  // OWASP recommended security headers
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  
  // Content Security Policy
  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: https:; " +
    "font-src 'self' data:; " +
    "connect-src 'self'; " +
    "frame-ancestors 'none';"
  );
  
  // Strict Transport Security (for production)
  if (process.env.NODE_ENV === 'production') {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=63072000; includeSubDomains; preload'
    );
  }
  
  // Session validation
  if (session) {
    // Check session age for idle timeout
    const sessionAge = Date.now() - new Date(session.expires).getTime();
    const idleTimeout = 15 * 60 * 1000; // 15 minutes
    
    if (sessionAge > idleTimeout) {
      // Session expired due to inactivity
      return NextResponse.redirect(new URL('/auth/signin?expired=true', req.url));
    }
  }
  
  // Public routes
  const publicRoutes = ['/auth/signin', '/auth/signup', '/api/auth'];
  const isPublicRoute = publicRoutes.some(route => 
    nextUrl.pathname.startsWith(route)
  );
  
  // Protected routes check
  if (!session && !isPublicRoute && nextUrl.pathname !== '/') {
    return NextResponse.redirect(new URL('/auth/signin', req.url));
  }
  
  // Prevent authenticated users from accessing auth pages
  if (session && nextUrl.pathname.startsWith('/auth/')) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  
  return response;
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)']
};
```

### 6. Environment Variables Security

```bash
# .env.local (secure configuration)
# Generate with: openssl rand -base64 32
AUTH_SECRET=your-32-character-minimum-random-string-here

# Session configuration
AUTH_URL=https://your-domain.com
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_URL_INTERNAL=http://localhost:3000

# Security settings
NODE_ENV=production
SECURE_COOKIES=true
CSRF_TOKEN_SECRET=another-32-character-random-string

# Database with SSL
DATABASE_URL=postgresql://user:pass@host:5432/db?sslmode=require
```

## Security Checklist

### Immediate Actions Required
- [ ] Remove hardcoded credentials from auth.ts
- [ ] Implement bcrypt password hashing
- [ ] Generate strong AUTH_SECRET (32+ characters)
- [ ] Add password field to User model
- [ ] Implement proper user registration flow

### Short-term Improvements (1-2 weeks)
- [ ] Add MFA/2FA support
- [ ] Implement session timeout (30 minutes recommended)
- [ ] Add password complexity requirements
- [ ] Implement account lockout after failed attempts
- [ ] Add CSRF token validation
- [ ] Configure secure cookie settings

### Medium-term Enhancements (1 month)
- [ ] Add password history tracking
- [ ] Implement password reset flow with secure tokens
- [ ] Add session management UI (view/revoke sessions)
- [ ] Implement device fingerprinting
- [ ] Add audit logging for authentication events
- [ ] Implement refresh token rotation

### Long-term Considerations
- [ ] Consider OAuth2/SAML providers
- [ ] Implement WebAuthn/Passkeys
- [ ] Add risk-based authentication
- [ ] Implement anomaly detection
- [ ] Consider zero-trust architecture

## Testing Recommendations

### Security Test Cases
```typescript
// apps/web/__tests__/auth.security.test.ts
describe('Authentication Security Tests', () => {
  test('should hash passwords with bcrypt', async () => {
    const password = 'TestPassword123!';
    const hash = await hashPassword(password);
    expect(hash).not.toBe(password);
    expect(hash.startsWith('$2')).toBe(true); // bcrypt prefix
  });
  
  test('should enforce rate limiting', async () => {
    // Attempt 6 logins rapidly
    const attempts = Array(6).fill(null).map(() => 
      signIn('credentials', {
        email: 'test@example.com',
        password: 'wrong',
        redirect: false,
      })
    );
    
    const results = await Promise.all(attempts);
    const blocked = results.filter(r => r.error?.includes('Too many'));
    expect(blocked.length).toBeGreaterThan(0);
  });
  
  test('should require MFA when enabled', async () => {
    const result = await signIn('credentials', {
      email: 'mfa@example.com',
      password: 'correct',
      redirect: false,
    });
    
    expect(result.error).toBe('2FA code required');
  });
  
  test('should set secure headers', async () => {
    const response = await fetch('/api/auth/session');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  });
});
```

## Compliance Mappings

### OWASP Top 10 2021 Coverage
- **A01**: Broken Access Control ✅ (Session management, CSRF protection)
- **A02**: Cryptographic Failures ✅ (Password hashing, strong secrets)
- **A07**: Identification and Authentication Failures ✅ (MFA, rate limiting, secure sessions)

### NIST 800-63B Compliance
- ✅ Password minimum 8 characters
- ✅ No password composition rules (following new guidelines)
- ✅ Check against common passwords
- ✅ Implement rate limiting
- ⚠️ MFA implementation needed

### GDPR Considerations
- ✅ Password encryption at rest
- ✅ Session data minimization
- ⚠️ Audit logging needed
- ⚠️ Right to erasure implementation needed

## Conclusion

The current authentication implementation has **critical security vulnerabilities** that must be addressed before production deployment. The most urgent issue is the hardcoded plaintext credentials and lack of password hashing.

Implementing the recommended security controls will bring the system to industry standards and protect against common authentication attacks described in OWASP Top 10.

**Recommended Timeline**:
1. **Immediate** (Today): Remove hardcoded credentials, implement bcrypt
2. **Week 1**: Add proper user model, session management
3. **Week 2**: Implement MFA, enhance rate limiting
4. **Month 1**: Complete all security enhancements

---
*Generated by SA-2-AUTHENTICATION Security Scanner*  
*Framework: NextAuth.js v5 beta with PostgreSQL/Prisma*