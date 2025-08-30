import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session, token) => {
    try {
      const params = await context.params;
      const { id } = params;

      // Forward request to backend API
      const response = await fetch(`${API_BASE_URL}/api/review-items/${id}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        console.error(`Get Review Item API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to fetch review item',
            message: errorData.message || 'Unable to retrieve review item',
            details: errorData.error || `Backend API error: ${response.status}`,
            status: response.status,
            itemId: id
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      return NextResponse.json(data);

    } catch (error) {
      console.error('Get review item proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while fetching review item',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-item-get-proxy'
        },
        { status: 500 }
      );
    }
  });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session, token) => {
    try {
      const params = await context.params;
      const { id } = params;
      const body = await request.json();

      // Forward request to backend API
      const response = await fetch(`${API_BASE_URL}/api/review-items/${id}`, {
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
        console.error(`Update Review Item API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to update review item',
            message: errorData.message || 'Unable to update review item',
            details: errorData.error || `Backend API error: ${response.status}`,
            validationErrors: errorData.details || [],
            status: response.status,
            itemId: id
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      return NextResponse.json(data);

    } catch (error) {
      console.error('Update review item proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while updating review item',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-item-update-proxy'
        },
        { status: 500 }
      );
    }
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session, token) => {
    try {
      const params = await context.params;
      const { id } = params;

      // Forward request to backend API
      const response = await fetch(`${API_BASE_URL}/api/review-items/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        console.error(`Delete Review Item API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to delete review item',
            message: errorData.message || 'Unable to delete review item',
            details: errorData.error || `Backend API error: ${response.status}`,
            status: response.status,
            itemId: id
          },
          { status: response.status }
        );
      }

      return new NextResponse(null, { status: 204 });

    } catch (error) {
      console.error('Delete review item proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while deleting review item',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-item-delete-proxy'
        },
        { status: 500 }
      );
    }
  });
}
