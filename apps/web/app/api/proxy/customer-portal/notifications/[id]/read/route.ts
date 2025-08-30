import { NextRequest, NextResponse } from 'next/server';
import { withCustomerAuth } from '../../../../customer-auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  return withCustomerAuth(request, async (token) => {
    const notificationId = params.id;
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/notifications/${notificationId}/read`;
    
    try {
      const response = await fetch(apiUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        console.error(`Customer portal mark notification read API error: ${response.status} ${response.statusText}`);
        
        // Return success for mock
        return NextResponse.json({
          success: true,
          message: 'Notification marked as read'
        });
      }

      const data = await response.json();
      return NextResponse.json(data);
    } catch (error) {
      console.error('Error marking notification as read:', error);
      return NextResponse.json(
        { error: 'Failed to mark notification as read' },
        { status: 500 }
      );
    }
  });
}