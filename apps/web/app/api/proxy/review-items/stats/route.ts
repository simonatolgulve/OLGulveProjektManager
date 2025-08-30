import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      // Extract query parameters
      const searchParams = request.nextUrl.searchParams;
      const assignedToId = searchParams.get('assignedToId');
      const projectId = searchParams.get('projectId');

      // Build API URL with query parameters
      const apiUrl = new URL(`${API_BASE_URL}/api/review-items/stats`);
      if (assignedToId) apiUrl.searchParams.set('assignedToId', assignedToId);
      if (projectId) apiUrl.searchParams.set('projectId', projectId);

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
        console.error(`Review Items Stats API Error: ${response.status} ${response.statusText}`);
        
        // Return mock data for development when backend is not available
        if (response.status === 404 || response.status === 500) {
          const mockStats = {
            pending: 5,
            inReview: 3,
            completed: 12,
            rejected: 2,
            total: 22,
            trends: {
              daily: [
                { date: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 2 },
                { date: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 3 },
                { date: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 1 },
                { date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 4 },
                { date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 2 },
                { date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], count: 3 },
                { date: new Date().toISOString().split('T')[0], count: 2 }
              ]
            },
            averageReviewTime: 2.5,
            accuracyRate: 94.5,
            meta: {
              retrievedAt: new Date().toISOString(),
              retrievedBy: {
                userId: session.user?.id,
                email: session.user?.email
              },
              filters: {
                assignedToId,
                projectId
              },
              hasFilters: !!(assignedToId || projectId),
              isMockData: true
            }
          };
          
          return NextResponse.json(mockStats);
        }
        
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          {
            error: 'Failed to fetch review items stats',
            message: errorData.message || 'Unable to retrieve review items statistics',
            details: errorData.error || `Backend API error: ${response.status}`,
            status: response.status,
            apiEndpoint: 'review-items/stats'
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      
      // Enhance response with additional metadata
      return NextResponse.json({
        ...data,
        meta: {
          retrievedAt: new Date().toISOString(),
          retrievedBy: {
            userId: session.user?.id,
            email: session.user?.email
          },
          filters: {
            assignedToId,
            projectId
          },
          hasFilters: !!(assignedToId || projectId)
        }
      });

    } catch (error) {
      console.error('Review items stats proxy error:', error);
      return NextResponse.json(
        {
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while fetching review items statistics',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'review-items-stats-proxy'
        },
        { status: 500 }
      );
    }
  });
}
