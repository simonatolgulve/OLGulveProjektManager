import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

// WebSocket handler for collaborative floor plan editing
// This is a basic implementation - for production, consider using Socket.io or similar

interface CollaborativeSession {
  id: string;
  floorPlanId: string;
  userId: string;
  userName: string;
  lastActivity: Date;
  cursor?: { x: number; y: number };
  selectedRoom?: string;
}

// In-memory store for active sessions
const activeSessions = new Map<string, CollaborativeSession>();
const floorPlanSessions = new Map<string, Set<string>>(); // floorPlanId -> Set<sessionId>

// WebSocket connections would be handled here in a real implementation
// For now, we'll provide HTTP endpoints for collaboration metadata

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

    const floorPlanId = params.id;
    const sessionIds = floorPlanSessions.get(floorPlanId) || new Set();
    
    const activeUsers = Array.from(sessionIds)
      .map(sessionId => activeSessions.get(sessionId))
      .filter(session => session && session.lastActivity > new Date(Date.now() - 5 * 60 * 1000)) // 5 minutes
      .map(session => ({
        userId: session!.userId,
        userName: session!.userName,
        cursor: session!.cursor,
        selectedRoom: session!.selectedRoom,
        lastActivity: session!.lastActivity
      }));

    return NextResponse.json({ activeUsers });
  } catch (error) {
    console.error('Error fetching collaborative session:', error);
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

    const { action, data } = await request.json();
    const floorPlanId = params.id;
    const userId = session.user.email || session.user.id || 'anonymous';
    const userName = session.user.name || 'Unknown User';

    // Create or update session
    const sessionId = `${userId}_${floorPlanId}`;
    const collaborativeSession: CollaborativeSession = {
      id: sessionId,
      floorPlanId,
      userId,
      userName,
      lastActivity: new Date(),
      ...data
    };

    activeSessions.set(sessionId, collaborativeSession);
    
    // Add to floor plan sessions
    if (!floorPlanSessions.has(floorPlanId)) {
      floorPlanSessions.set(floorPlanId, new Set());
    }
    floorPlanSessions.get(floorPlanId)!.add(sessionId);

    // Handle different collaborative actions
    switch (action) {
      case 'join':
        return NextResponse.json({ 
          message: 'Joined collaborative session',
          sessionId 
        });

      case 'updateCursor':
        collaborativeSession.cursor = data.cursor;
        break;

      case 'selectRoom':
        collaborativeSession.selectedRoom = data.roomId;
        break;

      case 'leave':
        activeSessions.delete(sessionId);
        floorPlanSessions.get(floorPlanId)?.delete(sessionId);
        return NextResponse.json({ message: 'Left collaborative session' });

      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    activeSessions.set(sessionId, collaborativeSession);

    return NextResponse.json({ 
      message: 'Session updated',
      sessionId,
      activeUsers: Array.from(floorPlanSessions.get(floorPlanId) || []).length
    });
  } catch (error) {
    console.error('Error handling collaborative action:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Cleanup inactive sessions periodically
setInterval(() => {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes
  
  for (const [sessionId, session] of activeSessions.entries()) {
    if (session.lastActivity < cutoff) {
      activeSessions.delete(sessionId);
      floorPlanSessions.get(session.floorPlanId)?.delete(sessionId);
    }
  }
}, 60 * 1000); // Run cleanup every minute