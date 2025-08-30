import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

// File validation constants
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg', 
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/tiff'
];

export async function POST(request: NextRequest) {
  return withAuth(request, async (session, token) => {
    try {
      // Get FormData from request
      const formData = await request.formData();
      const file = formData.get('file') as File;
      const projectId = formData.get('projectId') as string;
      
      // Validate file presence
      if (!file) {
        return NextResponse.json(
          { 
            error: 'Validation Error',
            message: 'No file provided',
            details: 'A file must be selected for upload'
          },
          { status: 400 }
        );
      }
      
      // Validate project ID
      if (!projectId) {
        return NextResponse.json(
          { 
            error: 'Validation Error',
            message: 'Project ID is required',
            details: 'A valid project ID must be provided'
          },
          { status: 400 }
        );
      }
      
      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { 
            error: 'File Too Large',
            message: 'File exceeds maximum size limit',
            details: `File size: ${Math.round(file.size / 1024 / 1024)}MB. Maximum allowed: 50MB`,
            maxSizeBytes: MAX_FILE_SIZE,
            fileSizeBytes: file.size
          },
          { status: 413 }
        );
      }
      
      // Validate file type
      if (!ALLOWED_TYPES.includes(file.type)) {
        return NextResponse.json(
          { 
            error: 'Invalid File Type',
            message: 'File type not supported',
            details: `File type: ${file.type}. Allowed types: PDF, JPG, PNG, GIF, WebP, BMP, TIFF`,
            allowedTypes: ALLOWED_TYPES,
            providedType: file.type
          },
          { status: 415 }
        );
      }
      
      // Create form data with additional metadata
      const enhancedFormData = new FormData();
      enhancedFormData.append('file', file);
      enhancedFormData.append('projectId', projectId);
      enhancedFormData.append('uploadSource', 'web-interface');
      enhancedFormData.append('uploaderUserId', session.user?.id || '');
      enhancedFormData.append('uploadTimestamp', new Date().toISOString());
      
      // Forward request to document upload endpoint
      const apiUrl = `${API_BASE_URL}/api/documents/upload`;
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-ID': session.user?.id || '',
          'X-User-Email': session.user?.email || '',
          'X-Upload-Source': 'web-proxy',
          // Don't set Content-Type - let fetch handle it for FormData
        },
        body: enhancedFormData,
      });

      if (!response.ok) {
        console.error(`Document upload API error: ${response.status} ${response.statusText}`);
        const errorData = await response.json().catch(() => ({}));
        
        return NextResponse.json(
          { 
            error: errorData.error || 'Upload Failed',
            message: errorData.message || 'Failed to upload document',
            details: errorData.details || `Backend API error: ${response.status}`,
            validationErrors: errorData.validationErrors || [],
            status: response.status,
            apiEndpoint: 'documents/upload'
          },
          { status: response.status }
        );
      }

      const data = await response.json();
      
      // Return enhanced response with additional metadata
      return NextResponse.json({
        ...data,
        upload: {
          source: 'web-interface',
          proxyVersion: '2.0',
          timestamp: new Date().toISOString(),
          user: {
            id: session.user?.id,
            email: session.user?.email,
            name: session.user?.name
          },
          file: {
            originalName: file.name,
            size: file.size,
            type: file.type,
            lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null
          }
        },
        message: data.message || 'Document uploaded successfully and processing started',
        processingStatus: data.status || 'PENDING',
        nextSteps: [
          'Document is being processed by AI pipeline',
          'You will receive updates via WebSocket notifications',
          'Processing typically takes 30-120 seconds depending on file size'
        ]
      }, { status: 201 });

    } catch (error) {
      console.error('Document upload proxy error:', error);
      
      return NextResponse.json(
        { 
          error: 'Internal Server Error',
          message: 'An unexpected error occurred during upload',
          details: error instanceof Error ? error.message : 'Unknown error occurred',
          timestamp: new Date().toISOString(),
          service: 'document-upload-proxy'
        },
        { status: 500 }
      );
    }
  });
}