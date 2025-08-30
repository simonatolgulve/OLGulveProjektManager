import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:4000';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const apiUrl = `${API_BASE_URL}/api/change-orders/${id}/generate-pdf`;
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Authorization': request.headers.get('Authorization') || '',
        'Cookie': request.headers.get('Cookie') || '',
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      return NextResponse.json(
        { error: errorData.error || 'Failed to generate change order PDF' },
        { status: response.status }
      );
    }

    // Stream the PDF response
    const pdfBuffer = await response.arrayBuffer();
    const contentDisposition = response.headers.get('content-disposition') || 'attachment; filename="change-order.pdf"';
    
    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': contentDisposition,
      },
    });
  } catch (error) {
    console.error('Error proxying change order PDF generation:', error);
    return NextResponse.json(
      { error: 'Failed to generate change order PDF' },
      { status: 500 }
    );
  }
}