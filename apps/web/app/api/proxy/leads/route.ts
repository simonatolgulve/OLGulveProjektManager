import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';


export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {

    // Extract query parameters
    const { searchParams } = new URL(request.url);
    const page = searchParams.get('page') || '1';
    const limit = searchParams.get('limit') || '10';

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/leads?page=${page}&limit=${limit}`;
    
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
        { error: `Failed to fetch leads: ${response.statusText}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  });
}

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {

    // Get request body
    const body = await request.json();

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/leads`;
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`, // Pass JWT token to backend
        // Forward user context if needed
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
          error: 'Failed to create lead',
          details: errorData.error || `Backend API error: ${response.status}`,
          validationErrors: errorData.errors || []
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, { status: 201 });
  });
}