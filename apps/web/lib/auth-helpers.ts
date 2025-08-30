/**
 * Simplified authentication helper for Next.js 15 API routes
 * Compatible with NextAuth v4
 */

import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from './auth';

/**
 * Get the current session using NextAuth v4
 */
export async function getSession(request?: NextRequest) {
  try {
    // Use NextAuth v4's getServerSession with authOptions
    const session = await getServerSession(authOptions);
    
    if (session?.user) {
      console.log('[AUTH-HELPER] Session found:', session.user.email);
      return session;
    }
    
    console.log('[AUTH-HELPER] No session found');
    return null;
    
  } catch (error) {
    console.error('[AUTH-HELPER] Error retrieving session:', error);
    return null;
  }
}

/**
 * Create a session-aware API response helper
 */
export function createAuthenticatedResponse(data: any, session: any) {
  return {
    data,
    meta: {
      authenticated: !!session,
      userId: session?.user?.id,
      timestamp: new Date().toISOString()
    }
  };
}