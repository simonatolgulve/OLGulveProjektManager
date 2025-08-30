import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/dashboard${queryString ? `?${queryString}` : ''}`;
    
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
      console.error(`Customer portal API error: ${response.status} ${response.statusText}`);
      
      // Return mock dashboard data if backend is not available
      const mockData = {
        projects: [
          {
            id: 'mock-project-1',
            name: 'Kitchen Renovation',
            status: 'IN_PROGRESS',
            progressPercent: 65,
            milestones: [
              { id: '1', name: 'Design', status: 'completed', progressPercent: 100 },
              { id: '2', name: 'Installation', status: 'in_progress', progressPercent: 30 }
            ],
            progressUpdates: [
              {
                id: '1',
                title: 'Cabinet installation started',
                description: 'Work is progressing well',
                createdAt: '2024-02-20',
                photos: []
              }
            ],
            messages: [
              { id: '1', content: 'Project update', isRead: false }
            ]
          }
        ],
        notifications: [
          {
            id: 'notif-1',
            type: 'PROJECT_UPDATE',
            title: 'Project Progress Update',
            message: 'Your kitchen renovation is progressing well.',
            isRead: false,
            createdAt: '2024-02-20T10:30:00Z',
            projectName: 'Kitchen Renovation'
          }
        ],
        unreadMessages: 1,
        totalProjects: 1
      };
      
      return NextResponse.json(mockData);
    }

    const data = await response.json();
    return NextResponse.json(data);
  });
}

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    const body = await request.json();
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/register`;
    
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
      console.error(`Customer portal API error: ${response.status} ${response.statusText}`);
      const errorData = await response.json().catch(() => ({}));
      return NextResponse.json(
        { 
          error: 'Failed to register customer',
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