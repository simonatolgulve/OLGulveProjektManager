import { NextRequest, NextResponse } from 'next/server';
import { withAuthWrapper } from '../../../../auth-wrapper';

async function handler(request: NextRequest, { params }: { params: { id: string } }) {
  const { id } = params;

  const apiUrl = `${process.env.API_BASE_URL}/annotations/assignments/${id}/complete`;

  const options: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': request.headers.get('Authorization') || '',
    }
  };

  // Add body for POST request
  const body = await request.json();
  options.body = JSON.stringify(body);

  try {
    const response = await fetch(apiUrl, options);
    const data = await response.json();

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('Assignment complete API error:', error);
    return NextResponse.json(
      { error: 'Failed to complete assignment' },
      { status: 500 }
    );
  }
}

export const POST = withAuthWrapper(handler);