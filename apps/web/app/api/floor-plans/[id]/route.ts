import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

// Mock data structure - replace with actual database integration
interface FloorPlanData {
  id: string;
  documentId: string;
  backgroundImageUrl?: string;
  rooms: Array<{
    id: string;
    name: string;
    type: string;
    area: number;
    points: Array<{ x: number; y: number }>;
    confidence?: number;
    color?: string;
  }>;
  objects: Array<{
    id: string;
    type: 'door' | 'window' | 'fixture';
    bbox: { x: number; y: number; width: number; height: number };
    confidence?: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

// In-memory store for demo - replace with database
const mockFloorPlans = new Map<string, FloorPlanData>();

// Initialize with sample data
mockFloorPlans.set('1', {
  id: '1',
  documentId: 'doc1',
  backgroundImageUrl: '/api/floor-plans/1/background',
  rooms: [
    {
      id: 'room_1',
      name: 'Living Room',
      type: 'LIVING_ROOM',
      area: 25.5,
      points: [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
        { x: 300, y: 200 },
        { x: 100, y: 200 }
      ],
      confidence: 85,
      color: '#4CAF50'
    },
    {
      id: 'room_2',
      name: 'Kitchen',
      type: 'KITCHEN',
      area: 15.2,
      points: [
        { x: 350, y: 100 },
        { x: 500, y: 100 },
        { x: 500, y: 180 },
        { x: 350, y: 180 }
      ],
      confidence: 92,
      color: '#FF9800'
    }
  ],
  objects: [
    {
      id: 'door_1',
      type: 'door',
      bbox: { x: 200, y: 200, width: 80, height: 10 },
      confidence: 88
    },
    {
      id: 'window_1',
      type: 'window',
      bbox: { x: 150, y: 100, width: 100, height: 10 },
      confidence: 75
    }
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const floorPlan = mockFloorPlans.get(params.id);
    if (!floorPlan) {
      return NextResponse.json({ error: 'Floor plan not found' }, { status: 404 });
    }

    return NextResponse.json(floorPlan);
  } catch (error) {
    console.error('Error fetching floor plan:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const existingFloorPlan = mockFloorPlans.get(params.id);
    
    if (!existingFloorPlan) {
      return NextResponse.json({ error: 'Floor plan not found' }, { status: 404 });
    }

    const updatedFloorPlan: FloorPlanData = {
      ...existingFloorPlan,
      ...body,
      id: params.id, // Ensure ID doesn't change
      updatedAt: new Date().toISOString()
    };

    mockFloorPlans.set(params.id, updatedFloorPlan);

    return NextResponse.json(updatedFloorPlan);
  } catch (error) {
    console.error('Error updating floor plan:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existed = mockFloorPlans.delete(params.id);
    if (!existed) {
      return NextResponse.json({ error: 'Floor plan not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting floor plan:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}