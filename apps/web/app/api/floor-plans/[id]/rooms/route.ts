import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

interface Room {
  id: string;
  name: string;
  type: string;
  area: number;
  points: Array<{ x: number; y: number }>;
  confidence?: number;
  color?: string;
}

// This would typically interact with a database
// For now, we'll use the same mock store as the main floor plan route
const mockFloorPlans = new Map();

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

    return NextResponse.json({ rooms: floorPlan.rooms || [] });
  } catch (error) {
    console.error('Error fetching rooms:', error);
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

    const { rooms }: { rooms: Room[] } = await request.json();
    const floorPlan = mockFloorPlans.get(params.id);
    
    if (!floorPlan) {
      return NextResponse.json({ error: 'Floor plan not found' }, { status: 404 });
    }

    // Validate room data
    const validatedRooms = rooms.map(room => ({
      ...room,
      area: typeof room.area === 'number' ? room.area : 0,
      points: Array.isArray(room.points) ? room.points : []
    }));

    const updatedFloorPlan = {
      ...floorPlan,
      rooms: validatedRooms,
      updatedAt: new Date().toISOString()
    };

    mockFloorPlans.set(params.id, updatedFloorPlan);

    // In a real implementation, you might also trigger AI reprocessing
    // or update related data structures

    return NextResponse.json({ 
      rooms: validatedRooms,
      message: 'Rooms updated successfully' 
    });
  } catch (error) {
    console.error('Error updating rooms:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const newRoom: Room = await request.json();
    const floorPlan = mockFloorPlans.get(params.id);
    
    if (!floorPlan) {
      return NextResponse.json({ error: 'Floor plan not found' }, { status: 404 });
    }

    // Generate ID if not provided
    if (!newRoom.id) {
      newRoom.id = `room_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    const updatedRooms = [...(floorPlan.rooms || []), newRoom];
    const updatedFloorPlan = {
      ...floorPlan,
      rooms: updatedRooms,
      updatedAt: new Date().toISOString()
    };

    mockFloorPlans.set(params.id, updatedFloorPlan);

    return NextResponse.json(newRoom, { status: 201 });
  } catch (error) {
    console.error('Error adding room:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}