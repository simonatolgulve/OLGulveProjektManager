import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      // Extract query parameters
      const searchParams = request.nextUrl.searchParams;
      const projectId = searchParams.get('projectId');
      const page = searchParams.get('page') || '1';
      const limit = searchParams.get('limit') || '20';
      const status = searchParams.get('status');
      const search = searchParams.get('search');

      // Build API URL with query parameters
      const apiUrl = new URL(`${API_BASE_URL}/api/uploads`);
      if (projectId) apiUrl.searchParams.set('projectId', projectId);
      if (status) apiUrl.searchParams.set('status', status);
      if (search) apiUrl.searchParams.set('search', search);
      apiUrl.searchParams.set('page', page);
      apiUrl.searchParams.set('limit', limit);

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
        console.error(`Documents API Error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          { 
            error: 'Failed to fetch documents',
            message: errorData.message || 'Unable to retrieve document list',
            details: errorData.error || `Backend API error: ${response.status}`,
            validationErrors: errorData.errors || [],
            status: response.status,
            apiEndpoint: 'uploads'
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
            projectId,
            status,
            search,
            page: parseInt(page),
            limit: parseInt(limit)
          },
          totalDocuments: data.pagination?.total || 0,
          hasFilters: !!(projectId || status || search)
        }
      });

    } catch (error) {
      console.error('Documents list proxy error:', error);
      return NextResponse.json(
        { 
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while fetching documents',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'documents-list-proxy'
        },
        { status: 500 }
      );
    }
  });
}