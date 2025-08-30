import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      // Extract query parameters
      const searchParams = request.nextUrl.searchParams;
      const page = searchParams.get('page') || '1';
      const limit = searchParams.get('limit') || '20';
      const status = searchParams.get('status');
      const priority = searchParams.get('priority');
      const type = searchParams.get('type');
      const assignedToId = searchParams.get('assignedToId');
      const projectId = searchParams.get('projectId');
      const documentId = searchParams.get('documentId');

      // Build API URL with query parameters
      const apiUrl = new URL(`${API_BASE_URL}/api/review-items`);
      apiUrl.searchParams.set('page', page);
      apiUrl.searchParams.set('limit', limit);
      if (status) apiUrl.searchParams.set('status', status);
      if (priority) apiUrl.searchParams.set('priority', priority);
      if (type) apiUrl.searchParams.set('type', type);
      if (assignedToId) apiUrl.searchParams.set('assignedToId', assignedToId);
      if (projectId) apiUrl.searchParams.set('projectId', projectId);
      if (documentId) apiUrl.searchParams.set('documentId', documentId);

      // Forward request to backend API
      const response = await fetch(apiUrl.toString(), {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        console.error(`Review Items API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to fetch review items',
            message: errorData.message || 'Unable to retrieve review items',
            details: errorData.error || `Backend API error: ${response.status}`,
            status: response.status,
            apiEndpoint: 'review-items'
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      
      // Enhance response with additional metadata
      return NextResponse.json({
        ...data,
        meta: {
          requestedAt: new Date().toISOString(),
          requestedBy: {
            userId: session.user?.id,
            email: session.user?.email
          },
          filters: {
            status,
            priority,
            type,
            assignedToId,
            projectId,
            documentId,
            page: parseInt(page),
            limit: parseInt(limit)
          },
          hasFilters: !!(status || priority || type || assignedToId || projectId || documentId)
        }
      });

    } catch (error) {
      console.error('Review items proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while fetching review items',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-items-proxy'
        },
        { status: 500 }
      );
    }
  });
}

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      const body = await request.json();

      // Forward request to backend API
      const response = await fetch(`${API_BASE_URL}/api/review-items`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        console.error(`Create Review Item API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to create review item',
            message: errorData.message || 'Unable to create review item',
            details: errorData.error || `Backend API error: ${response.status}`,
            validationErrors: errorData.details || [],
            status: response.status
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      return NextResponse.json(data);

    } catch (error) {
      console.error('Create review item proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while creating review item',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-items-create-proxy'
        },
        { status: 500 }
      );
    }
  });
}
