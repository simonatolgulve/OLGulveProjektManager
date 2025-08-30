import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      const body = await request.json();
      
      const apiUrl = `${API_BASE_URL}/api/ai-estimation/apply-floor-codes`;
      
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
        const errorData = await response.json().catch(() => ({}));
        return NextResponse.json(
          { 
            error: 'Failed to apply floor codes',
            details: errorData.error || `Backend API error: ${response.status}`,
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      return NextResponse.json(data);
      
    } catch (error) {
      console.error('Apply floor codes error:', error);
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      );
    }
  });
}