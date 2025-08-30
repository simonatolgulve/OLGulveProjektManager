import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function PUT(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      const body = await request.json();

      // Forward request to backend API
      const response = await fetch(`${API_BASE_URL}/api/review-items/bulk`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        console.error(`Bulk Update Review Items API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to bulk update review items',
            message: errorData.message || 'Unable to bulk update review items',
            details: errorData.error || `Backend API error: ${response.status}`,
            validationErrors: errorData.details || [],
            status: response.status
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      return NextResponse.json({
        ...data,
        meta: {
          operationTime: new Date().toISOString(),
          performedBy: {
            userId: session.user?.id,
            email: session.user?.email
          }
        }
      });

    } catch (error) {
      console.error('Bulk update review items proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while bulk updating review items',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-items-bulk-update-proxy'
        },
        { status: 500 }
      );
    }
  });
}
