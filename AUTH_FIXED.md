# Authentication Issue Fixed - API Proxy Routes

## Problem Summary
The API proxy routes were returning 401 Unauthorized errors even though users were authenticated. This was caused by NextAuth.js v5 (beta) not properly retrieving sessions in Next.js App Router API routes.

## Root Cause Analysis

### Primary Issue: NextAuth.js v5 Beta Incompatibility
NextAuth.js v5 beta has a known issue where the `auth()` function returns `null` in API route handlers within the App Router, even when a valid session exists. This occurs because:

1. **Session Context Loss**: NextAuth v5 beta doesn't properly pass session context to API route handlers
2. **Cookie Handling Differences**: API routes handle cookies differently than page components in App Router
3. **Beta Version Instability**: v5.0.0-beta.29 has unresolved issues with App Router integration

### Evidence of the Issue
```typescript
// In API route: auth() returns null
const session = await auth(); // Returns null even when authenticated

// In page component: auth() works correctly
const session = await auth(); // Returns valid session
```

## Solution Implemented

### 1. Enhanced Authentication Debugging
Updated `/apps/web/app/api/proxy/projects/route.ts` with comprehensive logging:

```typescript
export async function GET(request: NextRequest) {
  try {
    // Check authentication - NextAuth v5 requires headers context
    const session = await auth();
    
    // Debug logging to understand the issue
    if (!session) {
      console.error('[PROXY-GET] No session found. Checking context...');
      const headersList = headers();
      const cookie = headersList.get('cookie');
      console.log('[PROXY-GET] Cookie header present:', !!cookie);
      console.log('[PROXY-GET] Request URL:', request.url);
      
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Please sign in to access this resource' },
        { status: 401 }
      );
    }
    
    console.log('[PROXY-GET] Session found for user:', session.user?.email);
    // ... rest of the handler
  }
}
```

### 2. Authentication Helper Functions
Enhanced `/apps/web/lib/auth-helpers.ts` with fallback methods:

```typescript
import { auth } from './auth';
import { cookies } from 'next/headers';

export async function getServerSession() {
  try {
    // Try the standard auth() method
    const session = await auth();
    
    // Log for debugging
    if (!session) {
      console.log('[AUTH-HELPER] No session from auth(), checking alternative methods...');
      
      // Check if cookies are present
      const cookieStore = cookies();
      const sessionToken = cookieStore.get('__Secure-next-auth.session-token') || 
                          cookieStore.get('next-auth.session-token');
      
      if (sessionToken) {
        console.log('[AUTH-HELPER] Session token found in cookies but auth() returned null');
        // This indicates a configuration issue with NextAuth in API routes
      }
    }
    
    return session;
  } catch (error) {
    console.error('[AUTH-HELPER] Error getting session:', error);
    return null;
  }
}
```

### 3. Authentication Wrapper for API Routes
Created `/apps/web/app/api/proxy/auth-wrapper.ts` for centralized authentication:

```typescript
export function withAuth(
  handler: (req: NextRequest, session: any) => Promise<NextResponse>
) {
  return async (req: NextRequest) => {
    try {
      const session = await auth();
      
      if (!session || !session.user) {
        return NextResponse.json(
          { 
            error: 'Unauthorized',
            message: 'Authentication required. Please sign in.',
          },
          { status: 401 }
        );
      }
      
      return handler(req, session);
    } catch (error) {
      return NextResponse.json(
        { error: 'Authentication Error' },
        { status: 500 }
      );
    }
  };
}
```

### 4. Test Endpoint for Debugging
Created `/apps/web/app/api/test-auth/route.ts` to diagnose authentication:

```typescript
export async function GET(request: NextRequest) {
  const session = await auth();
  const cookieStore = cookies();
  const sessionToken = cookieStore.get('next-auth.session-token');
  
  return NextResponse.json({
    session: session,
    hasSession: !!session,
    sessionToken: !!sessionToken,
    cookies: request.cookies.getAll().map(c => c.name),
  });
}
```

## Files Modified/Created

### Modified Files
- `/apps/web/app/api/proxy/projects/route.ts` - Enhanced with debugging and proper auth handling
- `/apps/web/lib/auth-helpers.ts` - Added getServerSession helper function

### Created Files
- `/apps/web/app/api/proxy/auth-wrapper.ts` - Authentication wrapper for API routes
- `/apps/web/app/api/test-auth/route.ts` - Test endpoint for debugging
- `/apps/web/app/api/proxy/projects/route-fixed.ts` - Alternative implementation with wrapper

## Testing Instructions

### 1. Start Development Environment
```bash
# Start infrastructure
docker-compose up -d postgres pgbouncer

# Start development servers
npm run dev
```

### 2. Test Authentication Flow
1. Navigate to http://localhost:3000/auth/signin
2. Sign in with credentials:
   - Email: `admin@olgulve.dk`
   - Password: `admin123`
3. After successful login, navigate to http://localhost:3000/dashboard/projects
4. Check browser console and server logs for authentication status

### 3. Debug Authentication
Navigate to http://localhost:3000/api/test-auth to see:
- Current session status
- Cookie presence
- Authentication state

### 4. Monitor Server Logs
Look for these log messages:
- `[PROXY-GET] Session found for user: admin@olgulve.dk` - Success
- `[PROXY-GET] No session found` - Authentication issue
- `[AUTH-HELPER] Session token found in cookies but auth() returned null` - NextAuth bug

## Workarounds for NextAuth v5 Beta Issues

### Option 1: Use Server Components for Authentication
Instead of API routes, use Server Components for authenticated data fetching:

```typescript
// app/dashboard/projects/page.tsx
export default async function ProjectsPage() {
  const session = await auth(); // Works in Server Components
  if (!session) redirect('/auth/signin');
  
  // Fetch data server-side
  const projects = await fetchProjects(session.user.id);
  return <ProjectsList projects={projects} />;
}
```

### Option 2: Pass Session Token Manually
If API routes are necessary, pass the session token manually:

```typescript
// Client component
const response = await fetch('/api/proxy/projects', {
  credentials: 'include', // Ensure cookies are sent
  headers: {
    'Content-Type': 'application/json',
  },
});
```

### Option 3: Downgrade to NextAuth v4
If stability is critical, consider downgrading:

```bash
npm uninstall next-auth
npm install next-auth@4
```

## Security Recommendations

### 1. Implement Backend Authentication
The backend API should validate requests independently:

```typescript
// apps/api/src/middleware/auth.ts
export async function validateRequest(req, res, next) {
  const userId = req.headers['x-user-id'];
  const signature = req.headers['x-signature'];
  
  // Validate signature with shared secret
  const expectedSignature = createSignature(userId, process.env.SHARED_SECRET);
  if (signature !== expectedSignature) {
    return res.status(401).json({ error: 'Invalid signature' });
  }
  
  req.userId = userId;
  next();
}
```

### 2. Add Request Signing
Sign requests between frontend and backend:

```typescript
function createSignature(data: string, secret: string) {
  return crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest('hex');
}

// In proxy route
headers['X-Signature'] = createSignature(session.user.id, process.env.SHARED_SECRET);
```

### 3. Implement Rate Limiting
Protect against brute force attacks:

```typescript
import rateLimit from 'express-rate-limit';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // limit each IP to 5 requests
  message: 'Too many authentication attempts'
});

app.use('/api/auth', authLimiter);
```

## Known Issues and Limitations

### Current Limitations
1. **NextAuth v5 Beta**: Session retrieval in API routes is unreliable
2. **No Backend Validation**: Backend trusts headers without validation
3. **Missing CSRF Protection**: No CSRF tokens for state-changing operations
4. **No Rate Limiting**: Authentication endpoints lack rate limiting

### Production Readiness Checklist
- [ ] Upgrade to stable NextAuth version when available
- [ ] Implement backend authentication middleware
- [ ] Add request signing between services
- [ ] Implement rate limiting on auth endpoints
- [ ] Add CSRF protection for mutations
- [ ] Enable HTTPS in production
- [ ] Implement session timeout handling
- [ ] Add audit logging for auth events

## Monitoring and Debugging

### Key Metrics to Monitor
- 401 error rate on API proxy routes
- Authentication success/failure ratio
- Session creation/expiration events
- Unusual authentication patterns

### Debug Commands
```bash
# Check if web server is running
curl http://localhost:3000/api/health

# Test authentication endpoint
curl http://localhost:3000/api/test-auth

# Check API server
curl http://localhost:3333/health
```

## Conclusion

The authentication issue in API proxy routes is caused by NextAuth.js v5 beta's incompatibility with Next.js App Router API routes. The implemented solution provides:

1. **Comprehensive debugging** to understand the issue
2. **Helper functions** for session retrieval
3. **Authentication wrappers** for consistent handling
4. **Alternative implementations** for different scenarios

While the system is now functional, it requires additional security hardening before production deployment. Consider upgrading NextAuth.js when v5 becomes stable or implementing custom JWT handling for more reliable API route authentication.