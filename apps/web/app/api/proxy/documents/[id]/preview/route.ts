import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(request, async (session, token) => {
    try {
      const params = await context.params;
      const { id } = params;
      const { searchParams } = request.nextUrl;
      const size = searchParams.get('size') || 'medium';

      // Validate size parameter
      const validSizes = ['small', 'medium', 'large'];
      if (!validSizes.includes(size)) {
        return NextResponse.json(
          { 
            error: 'Invalid Size',
            message: 'Preview size must be one of: small, medium, large',
            details: `Provided size: ${size}`,
            validSizes,
            status: 400
          },
          { status: 400 }
        );
      }

      // Build API URL for document preview
      const apiUrl = new URL(`${API_BASE_URL}/api/documents/${id}/preview`);
      apiUrl.searchParams.set('size', size);

      // Forward request to backend API
      const response = await fetch(apiUrl.toString(), {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
        },
      });

      if (response.status === 404) {
        return NextResponse.json(
          { 
            error: 'Preview Not Available',
            message: 'Document preview has not been generated yet',
            details: `Document ID: ${id}, Size: ${size}`,
            documentId: id,
            previewSize: size,
            suggestions: [
              'Wait for document processing to complete',
              'Try a different preview size',
              'Check if the document is a supported image format'
            ],
            status: 404
          },
          { status: 404 }
        );
      }

      if (response.status === 202) {
        const data = await response.json().catch(() => ({}));
        return NextResponse.json(
          { 
            ...data,
            message: 'Preview generation in progress',
            documentId: id,
            previewSize: size,
            estimatedTime: '30-60 seconds',
            status: 202
          },
          { status: 202 }
        );
      }

      if (!response.ok) {
        console.error(`Document preview API error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        
        return NextResponse.json(
          { 
            error: errorData.error || 'Preview Generation Error',
            message: errorData.message || 'Failed to generate document preview',
            details: errorData.details || `Backend API error: ${response.status}`,
            documentId: id,
            previewSize: size,
            status: response.status
          },
          { status: response.status }
        );
      }

      // For successful responses, handle both redirects and JSON
      const contentType = response.headers.get('content-type');
      
      if (contentType?.includes('application/json')) {
        const data = await response.json();
        return NextResponse.json({
          ...data,
          preview: {
            documentId: id,
            size,
            generatedAt: new Date().toISOString(),
            requestedBy: session.user?.email
          }
        });
      } else {
        // Handle binary/image response or redirect
        const responseBody = await response.arrayBuffer();
        return new NextResponse(responseBody, {
          status: response.status,
          headers: {
            'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
            'Content-Length': response.headers.get('Content-Length') || responseBody.byteLength.toString(),
            'Cache-Control': 'public, max-age=3600', // Cache for 1 hour
          }
        });
      }

    } catch (error) {
      console.error('Document preview proxy error:', error);
      
      return NextResponse.json(
        { 
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while generating preview',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'document-preview-proxy'
        },
        { status: 500 }
      );
    }
  });
}