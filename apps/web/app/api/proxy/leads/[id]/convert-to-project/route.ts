import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session, token) => {
    try {
      // Await params for Next.js 15 compatibility
      const { id } = await params;

      // Get request body
      const body = await request.json().catch(() => ({}));

      // Forward request to backend API
      const apiUrl = `${API_BASE_URL}/api/leads/${id}/convert-to-project`;
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`, // Pass JWT token to backend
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
            error: errorData.error || errorData.message || 'Failed to convert lead to project',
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