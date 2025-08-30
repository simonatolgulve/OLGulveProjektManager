import { NextRequest, NextResponse } from 'next/server';
import { withAuthWrapper } from '../../../../auth-wrapper';

async function handler(request: NextRequest, { params }: { params: { id: string } }) {
  const { id } = params;

  const apiUrl = `${process.env.API_BASE_URL}/annotations/assignments/${id}/start`;

  const options: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': request.headers.get('Authorization') || '',
    }
  };

  try {
    const response = await fetch(apiUrl, options);
    const data = await response.json();

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('Assignment start API error:', error);
    return NextResponse.json(
      { error: 'Failed to start assignment' },
      { status: 500 }
    );
  }
}

export const POST = withAuthWrapper(handler);