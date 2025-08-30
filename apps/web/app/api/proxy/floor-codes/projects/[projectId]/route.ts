import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import * as jwt from 'jsonwebtoken';

const API_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const params = await context.params;
  try {
    const session = await getServerSession(authOptions);
    
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Create JWT token for backend
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      console.error('[PROXY-FLOOR-CODES-PROJECT] JWT_SECRET not configured');
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }
    const token = jwt.sign(
      {
        userId: session.user?.id || '',
        email: session.user?.email || '',
        role: session.user?.role || 'USER',
        name: session.user?.name || ''
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Fetch real data from API
    const response = await fetch(`${API_URL}/api/floor-codes/projects/${params.projectId}`, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'x-user-id': session.user?.id || '',
        'x-user-email': session.user?.email || '',
        'x-user-role': session.user?.role || 'USER'
      }
    });

    if (!response.ok) {
      console.error('Failed to fetch floor codes:', response.status, await response.text());
      // Return empty array instead of error
      return NextResponse.json([]);
    }

    const floorCodes = await response.json();
    return NextResponse.json(floorCodes);

    // Old mock data commented out for reference
    /* const mockFloorCodes = [
      {
        id: '1',
        arkNumber: 'Ark 1',
        code: 'FC001',
        name: 'Badeværelse Epoxy',
        location: 'Badeværelse',
        category: 'SMALL_ROOM',
        templateType: 'EPOXY',
        totalSquareMeters: 125.5,
        averageRoomSize: 12.55,
        numberOfRooms: 10,
        layerDescription: '15mm CM420, 15mm CM20, 70mm PS100',
        pricePerSquareMeter: 450,
        totalPrice: 56475,
        materialCost: 31375,
        laborCost: 15687.5,
        dbPercentage: 28.57,
        dbAmount: 13112.5,
        status: 'ACTIVE'
      },
      {
        id: '2',
        arkNumber: 'Ark 2',
        code: 'FC002',
        name: 'Køkken Opretning',
        location: 'Køkken',
        category: 'STANDARD_ROOM',
        templateType: 'OPRETNING',
        totalSquareMeters: 85.3,
        averageRoomSize: 28.43,
        numberOfRooms: 3,
        layerDescription: '20mm CM920, 10mm Primer',
        pricePerSquareMeter: 380,
        totalPrice: 32414,
        materialCost: 18000,
        laborCost: 9000,
        dbPercentage: 28.57,
        dbAmount: 7714,
        status: 'ACTIVE'
      },
      {
        id: '3',
        arkNumber: 'Ark 3',
        code: 'FC003',
        name: 'Stue Isolering',
        location: 'Stue/Opholdsstue',
        category: 'LARGE_ROOM',
        templateType: 'ISOLERING',
        totalSquareMeters: 245.8,
        averageRoomSize: 35.11,
        numberOfRooms: 7,
        layerDescription: '50mm Rockwool, 20mm CM920',
        pricePerSquareMeter: 520,
        totalPrice: 127816,
        materialCost: 71000,
        laborCost: 35500,
        dbPercentage: 28.57,
        dbAmount: 30450,
        status: 'ACTIVE'
      }
    ]; */
  } catch (error) {
    console.error('Error in floor codes proxy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}