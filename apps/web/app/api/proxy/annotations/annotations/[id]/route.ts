import { NextRequest, NextResponse } from 'next/server';
import { withAuthWrapper } from '../../../auth-wrapper';

async function handler(request: NextRequest, { params }: { params: { id: string } }) {
  const { method } = request;
  const { id } = params;

  const apiUrl = `${process.env.API_BASE_URL}/annotations/annotations/${id}`;

  const options: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': request.headers.get('Authorization') || '',
    }
  };

  // Add body for PUT requests
  if (method === 'PUT') {
    const body = await request.json();
    options.body = JSON.stringify(body);
  }

  try {
    const response = await fetch(apiUrl, options);
    
    if (method === 'DELETE' && response.ok) {
      return NextResponse.json({ success: true }, { status: 200 });
    }
    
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

export const PUT = withAuthWrapper(handler);
export const DELETE = withAuthWrapper(handler);