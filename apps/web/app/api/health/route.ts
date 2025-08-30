import { NextResponse } from 'next/server';

/**
 * Health check endpoint for the Next.js application
 * Used by Docker healthcheck and monitoring systems
 */
export async function GET() {
  try {
    // You can add additional health checks here if needed
    // For example, checking database connectivity, external services, etc.
    
    return NextResponse.json(
      {
        status: 'ok',
        service: 'web',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development'
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        status: 'unhealthy',
        service: 'web',
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      },
      { status: 503 }
    );
  }
}