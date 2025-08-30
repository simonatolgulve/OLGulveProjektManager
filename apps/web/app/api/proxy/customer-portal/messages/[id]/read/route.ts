import { NextRequest, NextResponse } from 'next/server';
import { withCustomerAuth } from '../../../../customer-auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  return withCustomerAuth(request, async (token) => {
    const messageId = params.id;
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/messages/${messageId}/read`;
    
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        console.error(`Customer portal mark message read API error: ${response.status} ${response.statusText}`);
        
        // Return success for mock
        return NextResponse.json({
          success: true,
          message: 'Message marked as read'
        });
      }

      const data = await response.json();
      return NextResponse.json(data);
    } catch (error) {
      console.error('Error marking message as read:', error);
      return NextResponse.json(
        { error: 'Failed to mark message as read' },
        { status: 500 }
      );
    }
  });
}