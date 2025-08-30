import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001/api';

/**
 * Get AI processing status for a document
 * GET /api/proxy/documents/[id]/processing-status
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    
    // Check processing status from backend
    const response = await fetch(`${API_BASE_URL}/documents/${id}/status`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
      return NextResponse.json(
        { 
          error: 'Status Check Failed',
          message: errorData.message || 'Failed to check processing status'
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    
    // Transform backend response to frontend format
    const statusResponse = {
      documentId: id,
      status: data.processingStatus || 'idle',
      stage: data.currentStage || '',
      progress: data.progress || 0,
      error: data.error || null,
      results: data.results || null,
      estimatedTimeRemaining: data.estimatedTimeRemaining || null,
      lastUpdated: data.lastUpdated || new Date().toISOString()
    };

    return NextResponse.json(statusResponse);
    
  } catch (error) {
    console.error('Error checking AI processing status:', error);
    return NextResponse.json(
      { 
        error: 'Internal Server Error',
        message: 'Failed to check processing status',
        status: 'error'
      },
      { status: 500 }
    );
  }
}