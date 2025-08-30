import { NextRequest, NextResponse } from 'next/server';
import { proxyCustomerRequest } from '../../customer-auth-wrapper';

export async function GET(request: NextRequest) {
  return proxyCustomerRequest(request, 'customer-portal/messages');
}

export async function POST(request: NextRequest) {
  return proxyCustomerRequest(request, 'customer-portal/messages', 'POST');
}

// Legacy implementation with mock data for fallback
export async function GET_LEGACY(request: NextRequest) {
  const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';
  const authHeader = request.headers.get('Authorization');
  
  if (!authHeader) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  
  const token = authHeader.replace('Bearer ', '');
  
  try {
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/messages${queryString ? `?${queryString}` : ''}`;
    
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      console.error(`Customer portal messages API error: ${response.status} ${response.statusText}`);
      
      // Return mock data if backend is not available
      const mockData = {
        messages: [
          {
            id: 'msg-1',
            subject: 'Project Update - Kitchen Renovation',
            content: 'Dear Customer,\n\nI wanted to provide you with an update on your kitchen renovation project. We have successfully completed the cabinet installation phase and are now moving on to the flooring installation.\n\nThe work is progressing well and we are on schedule to complete the project by March 15th as planned.\n\nIf you have any questions or concerns, please don\'t hesitate to reach out.\n\nBest regards,\nLars Nielsen',
            senderId: 'user-1',
            senderName: 'Lars Nielsen',
            senderRole: 'Project Manager',
            recipientId: 'customer-1',
            recipientName: 'Customer',
            projectId: 'mock-project-1',
            projectName: 'Kitchen Renovation',
            isRead: false,
            priority: 'medium',
            createdAt: '2024-02-20T10:30:00Z',
            attachments: [
              {
                id: 'att-1',
                name: 'Progress_Photos.zip',
                type: 'application/zip',
                size: 5242880,
                url: 'https://example.com/attachments/progress-photos.zip'
              }
            ]
          },
          {
            id: 'msg-2',
            subject: 'Schedule Confirmation',
            content: 'Hi,\n\nThis is to confirm that we will be starting the flooring installation on Monday, February 26th at 8:00 AM.\n\nPlease ensure the kitchen area is cleared of all items and that someone is available to provide access to the property.\n\nThank you for your cooperation.\n\nBest regards,\nMaria Hansen',
            senderId: 'user-2',
            senderName: 'Maria Hansen',
            senderRole: 'Site Supervisor',
            recipientId: 'customer-1',
            recipientName: 'Customer',
            projectId: 'mock-project-1',
            projectName: 'Kitchen Renovation',
            isRead: true,
            priority: 'high',
            createdAt: '2024-02-18T14:15:00Z',
            attachments: []
          }
        ]
      };
      
      return NextResponse.json(mockData);
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching customer messages:', error);
    
    // Return empty messages on error
    const mockData = {
      messages: []
    };
    
    return NextResponse.json(mockData);
  } catch (error) {
    console.error('Error in fallback messages handler:', error);
    return NextResponse.json({ messages: [] });
  }
}