import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth-helpers';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ quoteId: string }> }
) {
  try {
    // Check authentication
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params for Next.js 15 compatibility
    const { quoteId } = await params;

    // Forward request to backend API
    const apiUrl = `${API_BASE_URL}/api/quotes/${quoteId}/regenerate`;
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'X-User-ID': session.user?.id || '',
        'X-User-Email': session.user?.email || '',
      },
    });

    if (!response.ok) {
      console.error(`API Error: ${response.status} ${response.statusText}`);
      const errorData = await response.json().catch(() => ({}));
      return NextResponse.json(
        { 
          error: 'Failed to regenerate quote PDF',
          details: errorData.error || `Backend API error: ${response.status}`,
        },
        { status: response.status }
      );
    }

    // Stream the regenerated PDF response
    const pdfBuffer = await response.arrayBuffer();
    const contentDisposition = response.headers.get('content-disposition') || 'attachment; filename="quote.pdf"';

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': contentDisposition,
      },
    });

  } catch (error) {
    console.error('Proxy error:', error);
    return NextResponse.json(
      { 
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}