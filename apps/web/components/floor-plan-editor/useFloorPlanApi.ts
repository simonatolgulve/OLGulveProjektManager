import { useState, useEffect, useCallback } from 'react';
import { RoomData, DetectedObject } from './types';

interface FloorPlanData {
  id: string;
  documentId: string;
  backgroundImageUrl?: string;
  rooms: RoomData[];
  objects: DetectedObject[];
  createdAt: string;
  updatedAt: string;
}

interface UseFloorPlanApiResult {
  floorPlan: FloorPlanData | null;
  loading: boolean;
  error: string | null;
  saving: boolean;
  saveRooms: (rooms: RoomData[]) => Promise<void>;
  saveObjects: (objects: DetectedObject[]) => Promise<void>;
  refetch: () => Promise<void>;
  lastSaved: Date | null;
}

export const useFloorPlanApi = (floorPlanId: string): UseFloorPlanApiResult => {
  const [floorPlan, setFloorPlan] = useState<FloorPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  // Fetch floor plan data
  const fetchFloorPlan = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // First try the floor-plans endpoint (maps to processed documents)
      let response = await fetch(`/api/floor-plans/${floorPlanId}`);
      
      if (!response.ok) {
        // Fallback: try documents processed endpoint
        response = await fetch(`/api/documents/${floorPlanId}/processed?includeImage=true`);
      }
      
      if (!response.ok) {
        if (response.status === 202) {
          // Document is still processing
          const processingData = await response.json();
          setError(`Document is still processing (${processingData.processingStatus}). Please wait...`);
          return;
        }
        throw new Error(`Failed to load floor plan: ${response.statusText}`);
      }

      const data = await response.json();
      
      // Transform the response to match FloorPlanData interface
      const transformedData: FloorPlanData = {
        id: data.id || data.documentId,
        documentId: data.documentId,
        backgroundImageUrl: data.backgroundImageUrl || data.originalImageUrl || data.processedImageUrl,
        rooms: data.rooms || data.results?.rooms || [],
        objects: data.objects || data.results?.objects || [],
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: data.updatedAt || new Date().toISOString()
      };
      
      setFloorPlan(transformedData);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An error occurred';
      setError(errorMessage);
      console.error('Error fetching floor plan:', err);
    } finally {
      setLoading(false);
    }
  }, [floorPlanId]);

  // Save rooms data
  const saveRooms = useCallback(async (rooms: RoomData[]) => {
    if (!floorPlan) return;

    try {
      setSaving(true);
      setError(null);
      
      // Try floor-plans endpoint first, fallback to documents
      let response = await fetch(`/api/floor-plans/${floorPlanId}/rooms`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rooms }),
      });

      if (!response.ok) {
        // Fallback to documents endpoint
        response = await fetch(`/api/documents/${floorPlanId}/rooms`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ 
            documentId: floorPlanId,
            rooms,
            objects: floorPlan.objects,
            timestamp: Date.now()
          }),
        });
      }

      if (!response.ok) {
        throw new Error(`Failed to save rooms: ${response.statusText}`);
      }

      const result = await response.json();
      
      // Update local state
      setFloorPlan(prev => prev ? {
        ...prev,
        rooms: result.rooms || rooms,
        updatedAt: new Date().toISOString()
      } : prev);
      
      setLastSaved(new Date());
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save rooms';
      setError(errorMessage);
      console.error('Error saving rooms:', err);
      throw err; // Re-throw to allow caller to handle
    } finally {
      setSaving(false);
    }
  }, [floorPlan, floorPlanId]);

  // Save objects data
  const saveObjects = useCallback(async (objects: DetectedObject[]) => {
    if (!floorPlan) return;

    try {
      setSaving(true);
      setError(null);
      
      // Try floor-plans endpoint first
      let response = await fetch(`/api/floor-plans/${floorPlanId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          rooms: floorPlan.rooms,
          objects
        }),
      });

      if (!response.ok) {
        // Fallback to documents endpoint
        response = await fetch(`/api/documents/${floorPlanId}/rooms`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ 
            documentId: floorPlanId,
            rooms: floorPlan.rooms,
            objects,
            timestamp: Date.now()
          }),
        });
      }

      if (!response.ok) {
        throw new Error(`Failed to save objects: ${response.statusText}`);
      }

      const result = await response.json();
      setFloorPlan(prev => prev ? {
        ...prev,
        objects: result.objects || objects,
        updatedAt: new Date().toISOString()
      } : prev);
      setLastSaved(new Date());
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save objects';
      setError(errorMessage);
      console.error('Error saving objects:', err);
      throw err; // Re-throw to allow caller to handle
    } finally {
      setSaving(false);
    }
  }, [floorPlan, floorPlanId]);

  // Refetch data
  const refetch = useCallback(async () => {
    await fetchFloorPlan();
  }, [fetchFloorPlan]);

  // Initial load
  useEffect(() => {
    if (floorPlanId) {
      fetchFloorPlan();
    }
  }, [fetchFloorPlan, floorPlanId]);

  return {
    floorPlan,
    loading,
    error,
    saving,
    saveRooms,
    saveObjects,
    refetch,
    lastSaved
  };
};

// Hook for collaborative editing features
interface UseCollaborativeEditingResult {
  activeUsers: Array<{
    userId: string;
    userName: string;
    cursor?: { x: number; y: number };
    selectedRoom?: string;
    lastActivity: Date;
  }>;
  joinSession: () => Promise<void>;
  leaveSession: () => Promise<void>;
  updateCursor: (cursor: { x: number; y: number }) => Promise<void>;
  selectRoom: (roomId: string) => Promise<void>;
}

export const useCollaborativeEditing = (floorPlanId: string): UseCollaborativeEditingResult => {
  const [activeUsers, setActiveUsers] = useState<any[]>([]);

  // Join collaborative session
  const joinSession = useCallback(async () => {
    try {
      const response = await fetch(`/api/floor-plans/${floorPlanId}/websocket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'join' }),
      });

      if (!response.ok) {
        throw new Error('Failed to join collaborative session');
      }
    } catch (error) {
      console.error('Error joining collaborative session:', error);
    }
  }, [floorPlanId]);

  // Leave collaborative session
  const leaveSession = useCallback(async () => {
    try {
      const response = await fetch(`/api/floor-plans/${floorPlanId}/websocket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'leave' }),
      });

      if (!response.ok) {
        throw new Error('Failed to leave collaborative session');
      }
    } catch (error) {
      console.error('Error leaving collaborative session:', error);
    }
  }, [floorPlanId]);

  // Update cursor position
  const updateCursor = useCallback(async (cursor: { x: number; y: number }) => {
    try {
      const response = await fetch(`/api/floor-plans/${floorPlanId}/websocket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          action: 'updateCursor',
          data: { cursor }
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update cursor');
      }
    } catch (error) {
      console.error('Error updating cursor:', error);
    }
  }, [floorPlanId]);

  // Select room
  const selectRoom = useCallback(async (roomId: string) => {
    try {
      const response = await fetch(`/api/floor-plans/${floorPlanId}/websocket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          action: 'selectRoom',
          data: { roomId }
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to select room');
      }
    } catch (error) {
      console.error('Error selecting room:', error);
    }
  }, [floorPlanId]);

  // Poll for active users
  useEffect(() => {
    const fetchActiveUsers = async () => {
      try {
        const response = await fetch(`/api/floor-plans/${floorPlanId}/websocket`);
        if (response.ok) {
          const data = await response.json();
          setActiveUsers(data.activeUsers || []);
        }
      } catch (error) {
        console.error('Error fetching active users:', error);
      }
    };

    // Join session on mount
    joinSession();

    // Poll for active users every 5 seconds
    const interval = setInterval(fetchActiveUsers, 5000);
    
    // Initial fetch
    fetchActiveUsers();

    return () => {
      clearInterval(interval);
      leaveSession();
    };
  }, [floorPlanId, joinSession, leaveSession]);

  return {
    activeUsers,
    joinSession,
    leaveSession,
    updateCursor,
    selectRoom
  };
};