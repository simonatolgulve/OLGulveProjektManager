import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

// Helper to create authenticated customer portal API handlers
export async function withCustomerAuth(
  request: NextRequest,
  handler: (token: string) => Promise<NextResponse>
) {
  try {
    // Get the customer token from Authorization header
    const authHeader = request.headers.get('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.log('[CUSTOMER-AUTH] No valid authorization header found');
      return NextResponse.json(
        { error: 'Unauthorized - Customer token required' },
        { status: 401 }
      );
    }
    
    const token = authHeader.replace('Bearer ', '');
    
    if (!token) {
      console.log('[CUSTOMER-AUTH] No token found in authorization header');
      return NextResponse.json(
        { error: 'Unauthorized - Customer token required' },
        { status: 401 }
      );
    }
    
    console.log('[CUSTOMER-AUTH] Customer token found, proceeding with request');
    return handler(token);
    
  } catch (error) {
    console.error('[CUSTOMER-AUTH] Error in customer auth wrapper:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper function to proxy requests to backend API with customer authentication
export async function proxyCustomerRequest(
  request: NextRequest,
  endpoint: string,
  method?: string
) {
  return withCustomerAuth(request, async (token) => {
    const requestMethod = method || request.method;
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const url = `${API_BASE_URL}/api/${endpoint}${queryString ? `?${queryString}` : ''}`;
    
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    };
    
    let body = undefined;
    if (requestMethod !== 'GET' && requestMethod !== 'HEAD') {
      try {
        const requestBody = await request.text();
        if (requestBody) {
          body = requestBody;
        }
      } catch (e) {
        console.log('No body in request');
      }
    }
    
    console.log(`[CUSTOMER-PROXY] ${requestMethod} ${url}`);
    
    try {
      const response = await fetch(url, {
        method: requestMethod,
        headers,
        body: body || undefined,
      });
      
      const responseText = await response.text();
      
      try {
        const data = JSON.parse(responseText);
        return NextResponse.json(data, { status: response.status });
      } catch {
        return new NextResponse(responseText, { 
          status: response.status,
          headers: { 'Content-Type': response.headers.get('Content-Type') || 'text/plain' }
        });
      }
    } catch (error) {
      console.error(`[CUSTOMER-PROXY] Error proxying to ${url}:`, error);
      
      // Return appropriate error response
      if (error instanceof TypeError && error.message.includes('fetch')) {
        return NextResponse.json(
          { error: 'Backend service unavailable' },
          { status: 503 }
        );
      }
      
      return NextResponse.json(
        { error: 'Failed to process request' },
        { status: 500 }
      );
    }
  });
}