import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const apiUrl = `${API_BASE_URL}/api/nurturing-campaigns${queryString ? `?${queryString}` : ''}`;
    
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
      console.error(`Nurturing campaigns API error: ${response.status} ${response.statusText}`);
      return NextResponse.json(
        { error: `Failed to fetch nurturing campaigns: ${response.statusText}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  });
}

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    const body = await request.json();
    
    const apiUrl = `${API_BASE_URL}/api/nurturing-campaigns`;
    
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
      console.error(`Nurturing campaigns API error: ${response.status} ${response.statusText}`);
      const errorData = await response.json().catch(() => ({}));
      return NextResponse.json(
        { 
          error: 'Failed to create nurturing campaign',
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