import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001/api';

/**
 * Trigger AI processing for a document
 * POST /api/proxy/documents/[id]/process-ai
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    
    // Forward to backend API
    const response = await fetch(`${API_BASE_URL}/documents/${id}/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        documentId: id,
        projectId: body.projectId,
        forceReprocess: body.forceReprocess || false,
        processingOptions: {
          enableRoomDetection: true,
          enableObjectDetection: true,
          confidenceThreshold: 0.5,
          ...body.processingOptions
        }
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
      return NextResponse.json(
        { 
          error: 'AI Processing Failed',
          message: errorData.message || 'Failed to start AI processing',
          details: errorData
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    
    return NextResponse.json({
      message: 'AI processing started successfully',
      jobId: data.jobId,
      status: 'processing',
      estimatedTime: data.estimatedTime || '2-5 minutes'
    });
    
  } catch (error) {
    console.error('Error triggering AI processing:', error);
    return NextResponse.json(
      { 
        error: 'Internal Server Error',
        message: 'Failed to trigger AI processing',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}