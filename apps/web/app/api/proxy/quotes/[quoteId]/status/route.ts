import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth-helpers';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ quoteId: string }> }
) {
  try {
    // Check authentication
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params for Next.js 15 compatibility
    const { quoteId } = await params;

    // Get request body
    const body = await request.json();

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/quotes/${quoteId}/status`;
    
    const response = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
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
          error: 'Failed to update quote status',
          details: errorData.error || `Backend API error: ${response.status}`,
          validationErrors: errorData.errors || []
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