import { NextRequest, NextResponse } from 'next/server';
import { withAuthWrapper } from '../../auth-wrapper';

async function handler(request: NextRequest) {
  const { method, url } = request;
  const { searchParams } = new URL(url);
  
  // Build query string for GET request
  let apiUrl = `${process.env.API_BASE_URL}/annotations/projects`;
  if (method === 'GET') {
    const params = new URLSearchParams();
    searchParams.forEach((value, key) => {
      params.append(key, value);
    });
    if (params.toString()) {
      apiUrl += `?${params.toString()}`;
    }
  }

  const options: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': request.headers.get('Authorization') || '',
    }
  };

  // Add body for POST requests
  if (method === 'POST') {
    const body = await request.json();
    options.body = JSON.stringify(body);
  }

  try {
    const response = await fetch(apiUrl, options);
    const data = await response.json();

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('Annotation projects API error:', error);
    return NextResponse.json(
      { error: 'Failed to process annotation projects request' },
      { status: 500 }
    );
  }
}

export const GET = withAuthWrapper(handler);
export const POST = withAuthWrapper(handler);