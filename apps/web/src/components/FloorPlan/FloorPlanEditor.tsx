'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FloorPlanCanvas } from './FloorPlanCanvas';
import { RoomDetection, ObjectDetection, useAIWebSocket } from '../../hooks/useAIWebSocket';

// Types for floor plan data
interface FloorPlanData {
  id: string;
  documentId: string;
  projectId?: string;
  projectName?: string;
  backgroundImageUrl?: string;
  rooms: RoomDetection[];
  objects: ObjectDetection[];
  status: string;
  metadata: {
    aiGenerated: boolean;
    confidence: number;
    processingComplete: boolean;
    lastProcessed: string;
  };
  createdAt: string;
  updatedAt: string;
}

// Props interface
interface FloorPlanEditorProps {
  floorPlanId: string;
  className?: string;
  onSave?: (data: FloorPlanData) => void;
}

export const FloorPlanEditor: React.FC<FloorPlanEditorProps> = ({
  floorPlanId,
  className = '',
  onSave
}) => {
  // State
  const [floorPlan, setFloorPlan] = useState<FloorPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // WebSocket connection
  const {
    isConnected,
    roomDetections,
    objectDetections,
    processingProgress,
    processingComplete,
    lastMessage,
    subscribe,
    clearDetections
  } = useAIWebSocket();

  // Load floor plan data
  useEffect(() => {
    const loadFloorPlan = async () => {
      try {
        setLoading(true);
        setError(null);
        
        const response = await fetch(`/api/floor-plans/${floorPlanId}`);
        
        if (!response.ok) {
          throw new Error(`Failed to load floor plan: ${response.statusText}`);
        }
        
        const data = await response.json();
        setFloorPlan(data);
        
        // Subscribe to real-time updates
        if (data.documentId) {
          subscribe(data.documentId, data.projectId);
        }
        
      } catch (err) {
        console.error('Error loading floor plan:', err);
        setError(err instanceof Error ? err.message : 'Failed to load floor plan');
      } finally {
        setLoading(false);
      }
    };

    if (floorPlanId) {
      loadFloorPlan();
    }
  }, [floorPlanId, subscribe]);

  // Update floor plan with WebSocket data when available
  useEffect(() => {
    if (!floorPlan) return;

    if (roomDetections.length > 0 || objectDetections.length > 0) {
      setFloorPlan(prev => prev ? {
        ...prev,
        rooms: roomDetections.length > 0 ? roomDetections : prev.rooms,
        objects: objectDetections.length > 0 ? objectDetections : prev.objects,
        metadata: {
          ...prev.metadata,
          processingComplete: processingComplete !== null,
          lastProcessed: new Date().toISOString()
        }
      } : prev);
    }
  }, [roomDetections, objectDetections, processingComplete, floorPlan]);

  // Handle room boundaries change
  const handleRoomBoundariesChange = useCallback(async (roomId: string, boundaries: Array<{ x: number; y: number }>) => {
    if (!floorPlan) return;

    try {
      // Update local state immediately for responsive UI
      setFloorPlan(prev => prev ? {
        ...prev,
        rooms: prev.rooms.map(room => 
          room.id === roomId 
            ? { ...room, boundaries }
            : room
        )
      } : prev);

      setHasUnsavedChanges(true);

      // Send to API
      const response = await fetch(`/api/floor-plan/${floorPlan.id}/boundaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId,
          boundaries
        })
      });

      if (!response.ok) {
        throw new Error(`Failed to save room boundaries: ${response.statusText}`);
      }

      console.log(`Room ${roomId} boundaries saved successfully`);

    } catch (error) {
      console.error('Error saving room boundaries:', error);
      setError('Failed to save room boundaries');
    }
  }, [floorPlan]);

  // Handle measurement change
  const handleMeasurementChange = useCallback(async (roomId: string, measurements: Record<string, number>) => {
    if (!floorPlan) return;

    try {
      // Send to API
      const response = await fetch(`/api/floor-plan/${floorPlan.id}/measurements`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId,
          measurements
        })
      });

      if (!response.ok) {
        throw new Error(`Failed to save measurements: ${response.statusText}`);
      }

      console.log(`Room ${roomId} measurements saved successfully`);
      setHasUnsavedChanges(true);

    } catch (error) {
      console.error('Error saving measurements:', error);
      setError('Failed to save measurements');
    }
  }, [floorPlan]);

  // Save all changes
  const handleSave = useCallback(async () => {
    if (!floorPlan || !hasUnsavedChanges) return;

    try {
      setSaving(true);
      setError(null);

      const response = await fetch(`/api/floor-plans/${floorPlan.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rooms: floorPlan.rooms,
          objects: floorPlan.objects
        })
      });

      if (!response.ok) {
        throw new Error(`Failed to save floor plan: ${response.statusText}`);
      }

      const updatedData = await response.json();
      setFloorPlan(updatedData);
      setHasUnsavedChanges(false);
      
      // Trigger callback
      onSave?.(updatedData);

      console.log('Floor plan saved successfully');

    } catch (error) {
      console.error('Error saving floor plan:', error);
      setError('Failed to save floor plan');
    } finally {
      setSaving(false);
    }
  }, [floorPlan, hasUnsavedChanges, onSave]);

  // Reset to original data
  const handleReset = useCallback(() => {
    clearDetections();
    setHasUnsavedChanges(false);
    
    // Reload floor plan data
    if (floorPlanId) {
      window.location.reload();
    }
  }, [floorPlanId, clearDetections]);

  if (loading) {
    return (
      <div className={`floor-plan-editor ${className}`}>
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <p className="text-gray-600">Loading floor plan...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`floor-plan-editor ${className}`}>
        <div className="flex items-center justify-center h-96">
          <div className="text-center text-red-600">
            <p className="text-lg font-semibold mb-2">Error</p>
            <p>{error}</p>
            <button 
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!floorPlan) {
    return (
      <div className={`floor-plan-editor ${className}`}>
        <div className="flex items-center justify-center h-96">
          <p className="text-gray-600">Floor plan not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`floor-plan-editor ${className}`}>
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Floor Plan Editor
            </h1>
            {floorPlan.projectName && (
              <p className="text-gray-600">
                Project: {floorPlan.projectName}
              </p>
            )}
          </div>
          
          <div className="flex items-center gap-3">
            {/* Processing indicator */}
            {processingProgress && (
              <div className="flex items-center gap-2">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
                <span className="text-sm text-blue-600">
                  {processingProgress.stage}: {processingProgress.percentage}%
                </span>
              </div>
            )}
            
            {/* WebSocket status */}
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${
                isConnected ? 'bg-green-500' : 'bg-red-500'
              }`} />
              <span className="text-sm text-gray-600">
                {isConnected ? 'Live updates' : 'Offline'}
              </span>
            </div>
            
            {/* Save status */}
            {hasUnsavedChanges && (
              <span className="text-sm text-orange-600">
                Unsaved changes
              </span>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={!hasUnsavedChanges || saving}
            className={`px-4 py-2 rounded font-medium ${
              hasUnsavedChanges && !saving
                ? 'bg-blue-500 text-white hover:bg-blue-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          
          <button
            onClick={handleReset}
            disabled={!hasUnsavedChanges}
            className={`px-4 py-2 rounded font-medium ${
              hasUnsavedChanges
                ? 'bg-gray-500 text-white hover:bg-gray-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Error message */}
      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-red-800">{error}</p>
            </div>
            <div className="ml-auto pl-3">
              <button
                onClick={() => setError(null)}
                className="text-red-400 hover:text-red-600"
              >
                <span className="sr-only">Dismiss</span>
                <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Success message for processing complete */}
      {processingComplete && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-md">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-green-800">
                AI processing complete! Found {processingComplete.roomCount} rooms and {processingComplete.objectCount} objects.
                Overall confidence: {(processingComplete.confidence * 100).toFixed(1)}%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floor plan canvas */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <FloorPlanCanvas
          documentId={floorPlan.documentId}
          projectId={floorPlan.projectId}
          backgroundImageUrl={floorPlan.backgroundImageUrl}
          initialRooms={floorPlan.rooms}
          initialObjects={floorPlan.objects}
          onRoomBoundariesChange={handleRoomBoundariesChange}
          onMeasurementChange={handleMeasurementChange}
          className="w-full"
        />
      </div>

      {/* Statistics */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <h3 className="text-sm font-medium text-gray-900 mb-2">Rooms</h3>
          <p className="text-2xl font-bold text-blue-600">{floorPlan.rooms.length}</p>
          <p className="text-sm text-gray-500">
            Total area: {floorPlan.rooms.reduce((sum, room) => sum + room.area_m2, 0).toFixed(2)} m²
          </p>
        </div>
        
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <h3 className="text-sm font-medium text-gray-900 mb-2">Objects</h3>
          <p className="text-2xl font-bold text-green-600">{floorPlan.objects.length}</p>
          <p className="text-sm text-gray-500">
            Doors, windows, fixtures
          </p>
        </div>
        
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <h3 className="text-sm font-medium text-gray-900 mb-2">Confidence</h3>
          <p className="text-2xl font-bold text-orange-600">
            {(floorPlan.metadata.confidence * 100).toFixed(1)}%
          </p>
          <p className="text-sm text-gray-500">
            AI detection confidence
          </p>
        </div>
      </div>

      {/* Debug info (development only) */}
      {process.env.NODE_ENV === 'development' && lastMessage && (
        <div className="mt-6 p-4 bg-gray-50 rounded-lg">
          <h3 className="text-sm font-medium text-gray-900 mb-2">Last WebSocket Message</h3>
          <pre className="text-xs text-gray-600 overflow-auto">
            {JSON.stringify(lastMessage, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};