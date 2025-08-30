import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const apiUrl = `${API_BASE_URL}/api/financial-reporting/kpis${queryString ? `?${queryString}` : ''}`;
    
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
      console.error(`Financial reporting API error: ${response.status} ${response.statusText}`);
      return NextResponse.json(
        { error: `Failed to fetch financial data: ${response.statusText}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  });
}