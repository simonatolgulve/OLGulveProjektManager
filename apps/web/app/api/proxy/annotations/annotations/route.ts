import { NextRequest, NextResponse } from 'next/server';
import { withAuthWrapper } from '../../auth-wrapper';

async function handler(request: NextRequest) {
  const { method } = request;
  
  const apiUrl = `${process.env.API_BASE_URL}/annotations/annotations`;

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
    console.error('Annotation API error:', error);
    return NextResponse.json(
      { error: 'Failed to process annotation request' },
      { status: 500 }
    );
  }
}

export const POST = withAuthWrapper(handler);