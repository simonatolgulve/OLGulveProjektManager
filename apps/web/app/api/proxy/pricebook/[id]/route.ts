import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session) => {
    try {
      // Await params for Next.js 15 compatibility
      const { id } = await params;

      // Forward request to backend API
      const apiUrl = `${API_BASE_URL}/api/pricebook/${id}`;
      
      const response = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
        },
      });

      if (!response.ok) {
        console.error(`API Error: ${response.status} ${response.statusText}`);
        return NextResponse.json(
          { 
            error: 'Failed to fetch pricebook item',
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
  });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session) => {
    try {
      // Await params for Next.js 15 compatibility
      const { id } = await params;

      // Get request body
      const body = await request.json();

      // Forward request to backend API
      const apiUrl = `${API_BASE_URL}/api/pricebook/${id}`;
      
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
            error: 'Failed to update pricebook item',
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
  });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session) => {
    try {
      // Await params for Next.js 15 compatibility
      const { id } = await params;

      // Forward request to backend API
      const apiUrl = `${API_BASE_URL}/api/pricebook/${id}`;
      
      const response = await fetch(apiUrl, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
        },
      });

      if (!response.ok) {
        console.error(`API Error: ${response.status} ${response.statusText}`);
        return NextResponse.json(
          { 
            error: 'Failed to delete pricebook item',
            details: `Backend API error: ${response.status}` 
          },
          { status: response.status }
        );
      }

      return NextResponse.json({ success: true }, { status: 200 });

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
  });
}