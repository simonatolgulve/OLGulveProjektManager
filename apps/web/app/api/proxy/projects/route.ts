import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { getSession } from '@/lib/auth-helpers';
import * as jwt from 'jsonwebtoken';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  try {
    // Use enhanced authentication helper with fallback mechanisms
    const session = await getSession(request);
    
    // Check if session exists
    if (!session) {
      console.error('[PROXY-GET] No session found');
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Please sign in to access this resource' },
        { status: 401 }
      );
    }
    
    console.log('[PROXY-GET] Session found for user:', session.user?.email);

    // Create JWT token for backend
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      console.error('[PROXY-PROJECTS] JWT_SECRET not configured');
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }
    const token = jwt.sign(
      {
        userId: session.user?.id || '',
        email: session.user?.email || '',
        role: session.user?.role || 'USER',
        name: session.user?.name || ''
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Extract and forward all query parameters
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/projects${queryString ? `?${queryString}` : ''}`;
    
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-User-ID': session.user?.id || '',
        'X-User-Email': session.user?.email || '',
      },
    });

    if (!response.ok) {
      console.error(`API Error: ${response.status} ${response.statusText}`);
      return NextResponse.json(
        { 
          error: 'Failed to fetch projects',
          details: `Backend API error: ${response.status}` 
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error) {
    console.error('Proxy error:', error);
    return NextResponse.json(
      { 
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // Use enhanced authentication helper with fallback mechanisms
    const session = await getSession(request);
    
    // Check if session exists
    if (!session) {
      console.error('[PROXY-POST] No session found');
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Please sign in to access this resource' },
        { status: 401 }
      );
    }
    
    console.log('[PROXY-POST] Session found for user:', session.user?.email);

    // Create JWT token for backend
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      console.error('[PROXY-PROJECTS] JWT_SECRET not configured');
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }
    const token = jwt.sign(
      {
        userId: session.user?.id || '',
        email: session.user?.email || '',
        role: session.user?.role || 'USER',
        name: session.user?.name || ''
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Get request body
    const body = await request.json();

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/projects`;
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-User-ID': session.user?.id || '',
        'X-User-Email': session.user?.email || '',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      console.error(`API Error: ${response.status} ${response.statusText}`);
      const errorData = await response.json().catch(() => ({}));
      return NextResponse.json(
        { 
          error: 'Failed to create project',
          details: errorData.error || `Backend API error: ${response.status}`,
          validationErrors: errorData.errors || []
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, { status: 201 });

  } catch (error) {
    console.error('Proxy error:', error);
    return NextResponse.json(
      { 
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}