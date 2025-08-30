import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-database';
import * as jwt from 'jsonwebtoken';

// Helper to create authenticated API handlers
export async function withAuth(
  request: NextRequest,
  handler: (session: any, token: string) => Promise<NextResponse>
) {
  try {
    // Get the session using NextAuth
    const session = await getServerSession(authOptions);
    
    if (!session) {
      console.log('[AUTH-WRAPPER] No session found - unauthorized');
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in' },
        { status: 401 }
      );
    }
    
    // Create a JWT token that the backend API expects
    // This bridges the gap between NextAuth sessions and backend JWT auth
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      console.error('[AUTH-WRAPPER] JWT_SECRET not configured');
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }
    
    const backendToken = jwt.sign(
      {
        userId: session.user?.id || '',
        email: session.user?.email || '',
        role: session.user?.role || 'USER',
        name: session.user?.name || ''
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    
    console.log('[AUTH-WRAPPER] Session found:', session.user?.email);
    return handler(session, backendToken);
    
  } catch (error) {
    console.error('[AUTH-WRAPPER] Error in auth wrapper:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Alias for backward compatibility
export const authWrapper = withAuth;

// Helper function to proxy requests to backend API
export async function proxyRequest(
  request: NextRequest,
  endpoint: string,
  method: string = 'GET'
) {
  return withAuth(request, async (session, token) => {
    const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';
    const url = `${API_BASE_URL}/api/${endpoint}`;
    
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'X-User-ID': session.user?.id || '',
      'X-User-Email': session.user?.email || '',
    };
    
    let body = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      try {
        body = await request.text();
      } catch (e) {
        // No body
      }
    }
    
    const response = await fetch(url, {
      method,
      headers,
      body: body || undefined,
    });
    
    const responseText = await response.text();
    
    try {
      const data = JSON.parse(responseText);
      return NextResponse.json(data, { status: response.status });
    } catch {
      return new NextResponse(responseText, { 
        status: response.status,
        headers: { 'Content-Type': response.headers.get('Content-Type') || 'text/plain' }
      });
    }
  });
}