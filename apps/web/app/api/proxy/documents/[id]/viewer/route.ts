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
      
      // Extract optional parameters
      const userId = searchParams.get('userId') || session.user?.id;
      const sessionToken = searchParams.get('sessionToken');
      const theme = searchParams.get('theme') || 'light';
      const embed = searchParams.get('embed') === 'true';

      // Build API URL for document viewer
      const apiUrl = new URL(`${API_BASE_URL}/api/document-viewer/${id}`);
      if (userId) apiUrl.searchParams.set('userId', userId);
      if (sessionToken) apiUrl.searchParams.set('sessionToken', sessionToken);

      // Forward request to backend document viewer API
      const response = await fetch(apiUrl.toString(), {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'Content-Type': 'application/json',
        },
      });

      if (response.status === 404) {
        return NextResponse.json(
          { 
            error: 'Document Not Found',
            message: 'The requested document does not exist or has been deleted',
            details: `Document ID: ${id}`,
            documentId: id,
            suggestions: [
              'Verify the document ID is correct',
              'Check if the document was moved to a different project',
              'Contact support if you believe this is an error'
            ],
            status: 404
          },
          { status: 404 }
        );
      }

      if (response.status === 403) {
        return NextResponse.json(
          { 
            error: 'Access Denied',
            message: 'You do not have permission to view this document',
            details: 'Document access is restricted',
            documentId: id,
            suggestions: [
              'Request access from the document owner',
              'Check if you are logged in with the correct account',
              'Contact your administrator for permission'
            ],
            status: 403
          },
          { status: 403 }
        );
      }

      if (!response.ok) {
        console.error(`Document viewer API error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        
        return NextResponse.json(
          { 
            error: errorData.error || 'Document Viewer Error',
            message: errorData.message || 'Failed to load document viewer',
            details: errorData.details || `Backend API error: ${response.status}`,
            documentId: id,
            status: response.status,
            apiEndpoint: 'document-viewer'
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      
      // Enhance response for document viewer
      const enhancedResponse = {
        ...data,
        viewer: {
          theme,
          embed,
          requestedAt: new Date().toISOString(),
          requestedBy: {
            userId: session.user?.id,
            email: session.user?.email,
            name: session.user?.name
          },
          capabilities: {
            canDownload: data.permissions?.canDownload || false,
            canShare: data.permissions?.canShare || false,
            canEdit: data.permissions?.canEdit || false,
            hasAnnotations: !!(data.analysisResults?.rooms?.length || data.analysisResults?.objects?.length),
            hasPreview: !!data.previews,
            isProcessed: data.document?.status === 'COMPLETED'
          },
          troubleshooting: data.document?.status !== 'COMPLETED' ? {
            status: data.document?.status || 'UNKNOWN',
            message: getStatusMessage(data.document?.status),
            estimatedWaitTime: getEstimatedWaitTime(data.document?.status),
            actions: getAvailableActions(data.document?.status)
          } : undefined
        }
      };

      return NextResponse.json(enhancedResponse);

    } catch (error) {
      console.error('Document viewer proxy error:', error);
      
      return NextResponse.json(
        { 
          error: 'Internal Server Error',
          message: 'An unexpected error occurred while loading the document viewer',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'document-viewer-proxy'
        },
        { status: 500 }
      );
    }
  });
}

// Helper functions for better error messages and user guidance
function getStatusMessage(status?: string): string {
  switch (status) {
    case 'PENDING':
      return 'Document is queued for AI processing';
    case 'PROCESSING':
      return 'Document is being analyzed by AI systems';
    case 'FAILED':
      return 'Document processing failed - manual review may be needed';
    case 'COMPLETED':
      return 'Document processing completed successfully';
    default:
      return 'Document status is unknown';
  }
}

function getEstimatedWaitTime(status?: string): string {
  switch (status) {
    case 'PENDING':
      return '1-5 minutes (depending on queue)';
    case 'PROCESSING':
      return '30 seconds - 2 minutes';
    case 'FAILED':
      return 'Manual intervention required';
    case 'COMPLETED':
      return 'Ready to view';
    default:
      return 'Unknown';
  }
}

function getAvailableActions(status?: string): string[] {
  switch (status) {
    case 'PENDING':
      return ['Wait for processing to start', 'Refresh page in 30 seconds'];
    case 'PROCESSING':
      return ['Wait for processing to complete', 'Monitor WebSocket updates'];
    case 'FAILED':
      return ['Contact support', 'Try re-uploading the document', 'Check document format'];
    case 'COMPLETED':
      return ['View document', 'Download original', 'Share with team'];
    default:
      return ['Refresh page', 'Contact support if issue persists'];
  }
}