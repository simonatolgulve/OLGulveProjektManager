import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { getSession } from '@/lib/auth-helpers';
import { headers, cookies } from 'next/headers';

export async function GET(request: NextRequest) {
  try {
    console.log('[TEST-AUTH] Starting authentication test...');
    
    // Method 1: Using getServerSession(authOptions) directly
    const session = await getServerSession(authOptions);
    console.log('[TEST-AUTH] Session from getServerSession(authOptions):', JSON.stringify(session, null, 2));
    
    // Method 2: Check cookies - MUST AWAIT in Next.js 15
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('__Secure-next-auth.session-token') || 
                        cookieStore.get('next-auth.session-token') ||
                        cookieStore.get('authjs.session-token');
    console.log('[TEST-AUTH] Session token from cookies:', sessionToken);
    
    // Method 3: Check headers - MUST AWAIT in Next.js 15
    const headersList = await headers();
    const authHeader = headersList.get('authorization');
    const cookieHeader = headersList.get('cookie');
    console.log('[TEST-AUTH] Authorization header:', authHeader);
    console.log('[TEST-AUTH] Cookie header:', cookieHeader);
    
    // Method 4: Check request directly
    const requestCookies = request.cookies.getAll();
    console.log('[TEST-AUTH] Request cookies:', requestCookies);
    
    // Method 5: Use our enhanced helper
    const enhancedSession = await getSession(request);
    console.log('[TEST-AUTH] Enhanced session:', enhancedSession);
    
    return NextResponse.json({
      session: session,
      enhancedSession: enhancedSession,
      hasSession: !!session,
      hasEnhancedSession: !!enhancedSession,
      sessionToken: !!sessionToken,
      cookies: requestCookies.map(c => c.name),
      authHeader: !!authHeader,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('[TEST-AUTH] Error:', error);
    return NextResponse.json({
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}