'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Alert, Toast, ToastContainer } from 'react-bootstrap';
import EnhancedFloorPlanEditor from './EnhancedFloorPlanEditor';
import { RoomData, DetectedObject } from './types';
import { useFloorPlanApi } from './useFloorPlanApi';

export interface AiFloorPlanEditorProps {
  documentId: string;
  projectId?: string;
  readOnly?: boolean;
  width?: number;
  height?: number;
  // Event handlers
  onRoomsChange?: (rooms: RoomData[]) => void;
  onObjectsChange?: (objects: DetectedObject[]) => void;
  onProcessingComplete?: (results: { rooms: RoomData[]; objects: DetectedObject[] }) => void;
  onError?: (error: string) => void;
}

interface ProcessingToast {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  timestamp: number;
}

/**
 * AI-Integrated Floor Plan Editor
 * 
 * This component provides a complete floor plan editing experience with:
 * - Real SAM-based AI room detection
 * - Confidence visualization and review workflows
 * - Interactive editing tools
 * - Auto-save functionality
 * - Processing status tracking
 */
export const AiFloorPlanEditor: React.FC<AiFloorPlanEditorProps> = ({
  documentId,
  projectId,
  readOnly = false,
  width = 1200,
  height = 800,
  onRoomsChange,
  onObjectsChange,
  onProcessingComplete,
  onError
}) => {
  // AI Processing state
  const [aiProcessingStatus, setAiProcessingStatus] = useState<'idle' | 'processing' | 'completed' | 'error'>('idle');
  const [processingProgress, setProcessingProgress] = useState(0);
  const [processingStage, setProcessingStage] = useState('');
  const [toasts, setToasts] = useState<ProcessingToast[]>([]);

  // Floor plan API integration
  const {
    floorPlan,
    loading,
    error,
    saving,
    saveRooms,
    saveObjects,
    refetch,
    lastSaved
  } = useFloorPlanApi(documentId);

  // Local state for editor data
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [objects, setObjects] = useState<DetectedObject[]>([]);

  // Update local state when API data loads
  useEffect(() => {
    if (floorPlan) {
      setRooms(floorPlan.rooms || []);
      setObjects(floorPlan.objects || []);
      
      // Update AI processing status based on data
      const hasAiData = (floorPlan.rooms || []).some(room => room.confidence !== undefined);
      if (hasAiData && aiProcessingStatus === 'idle') {
        setAiProcessingStatus('completed');
      }
    }
  }, [floorPlan, aiProcessingStatus]);

  // Notify parent components of changes
  useEffect(() => {
    onRoomsChange?.(rooms);
  }, [rooms, onRoomsChange]);

  useEffect(() => {
    onObjectsChange?.(objects);
  }, [objects, onObjectsChange]);

  // Error handling
  useEffect(() => {
    if (error) {
      onError?.(error);
      addToast(`Error: ${error}`, 'error');
    }
  }, [error, onError]);

  // Toast management
  const addToast = useCallback((message: string, type: ProcessingToast['type']) => {
    const newToast: ProcessingToast = {
      id: `toast_${Date.now()}`,
      message,
      type,
      timestamp: Date.now()
    };
    setToasts(prev => [...prev, newToast]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  // Auto-remove toasts after 5 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setToasts(prev => prev.filter(toast => now - toast.timestamp < 5000));
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Trigger AI processing
  const handleTriggerAiProcessing = useCallback(async () => {
    try {
      setAiProcessingStatus('processing');
      setProcessingProgress(0);
      setProcessingStage('Initializing AI processing...');
      addToast('Starting AI room detection...', 'info');

      // Call AI processing endpoint
      const response = await fetch(`/api/proxy/documents/${documentId}/process-ai`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          documentId,
          projectId,
          forceReprocess: true
        })
      });

      if (!response.ok) {
        throw new Error(`AI processing failed: ${response.statusText}`);
      }

      // Poll for results
      const pollForResults = async () => {
        let attempts = 0;
        const maxAttempts = 60; // 5 minutes max

        while (attempts < maxAttempts) {
          try {
            setProcessingProgress(Math.min(95, (attempts / maxAttempts) * 100));
            
            const statusResponse = await fetch(`/api/proxy/documents/${documentId}/processing-status`);
            if (statusResponse.ok) {
              const statusData = await statusResponse.json();
              
              if (statusData.status === 'completed') {
                setProcessingStage('Finalizing results...');
                setProcessingProgress(100);
                
                // Refresh data
                await refetch();
                setAiProcessingStatus('completed');
                addToast('AI room detection completed successfully!', 'success');
                
                // Notify completion
                if (statusData.results) {
                  onProcessingComplete?.({
                    rooms: statusData.results.rooms || [],
                    objects: statusData.results.objects || []
                  });
                }
                return;
              }
              
              if (statusData.status === 'error') {
                throw new Error(statusData.error || 'AI processing failed');
              }
              
              // Update progress
              if (statusData.stage) {
                setProcessingStage(statusData.stage);
              }
              if (statusData.progress) {
                setProcessingProgress(statusData.progress);
              }
            }
            
            await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
            attempts++;
          } catch (pollError) {
            console.error('Polling error:', pollError);
            attempts++;
          }
        }
        
        throw new Error('AI processing timed out');
      };

      await pollForResults();

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'AI processing failed';
      setAiProcessingStatus('error');
      addToast(errorMessage, 'error');
      console.error('AI processing error:', err);
    }
  }, [documentId, projectId, refetch, onProcessingComplete, addToast]);

  // Refresh AI results
  const handleRefreshAiResults = useCallback(async () => {
    try {
      addToast('Refreshing AI results...', 'info');
      await refetch();
      addToast('AI results refreshed', 'success');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to refresh results';
      addToast(errorMessage, 'error');
    }
  }, [refetch, addToast]);

  // Handle room updates with auto-save
  const handleRoomsUpdate = useCallback(async (updatedRooms: RoomData[]) => {
    setRooms(updatedRooms);
    
    // Auto-save if not in read-only mode
    if (!readOnly && !saving) {
      try {
        await saveRooms(updatedRooms);
        // Don't show toast for every auto-save to avoid spam
      } catch (err) {
        addToast('Failed to save changes', 'error');
      }
    }
  }, [readOnly, saving, saveRooms, addToast]);

  // Handle object updates with auto-save
  const handleObjectsUpdate = useCallback(async (updatedObjects: DetectedObject[]) => {
    setObjects(updatedObjects);
    
    // Auto-save if not in read-only mode
    if (!readOnly && !saving) {
      try {
        await saveObjects(updatedObjects);
      } catch (err) {
        addToast('Failed to save changes', 'error');
      }
    }
  }, [readOnly, saving, saveObjects, addToast]);

  if (loading && !floorPlan) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
        <div className="text-center">
          <div className="spinner-border mb-3" role="status"></div>
          <div>Loading floor plan editor...</div>
        </div>
      </div>
    );
  }

  if (error && !floorPlan) {
    return (
      <Alert variant="danger">
        <Alert.Heading>Failed to Load Floor Plan</Alert.Heading>
        <p>{error}</p>
        <hr />
        <div className="d-flex justify-content-end">
          <button 
            className="btn btn-outline-danger"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </Alert>
    );
  }

  return (
    <div className="ai-floor-plan-editor">
      {/* Processing Status Alert */}
      {aiProcessingStatus === 'processing' && (
        <Alert variant="info" className="mb-3">
          <div className="d-flex align-items-center">
            <div className="spinner-border spinner-border-sm me-2" role="status"></div>
            <div className="flex-grow-1">
              <strong>AI Processing in Progress</strong>
              <div className="small">{processingStage}</div>
              <div className="progress mt-2" style={{ height: '6px' }}>
                <div 
                  className="progress-bar" 
                  role="progressbar" 
                  style={{ width: `${processingProgress}%` }}
                ></div>
              </div>
            </div>
          </div>
        </Alert>
      )}

      {/* Enhanced Floor Plan Editor */}
      <EnhancedFloorPlanEditor
        documentId={documentId}
        rooms={rooms}
        objects={objects}
        backgroundImageUrl={floorPlan?.backgroundImageUrl}
        onRoomsUpdate={handleRoomsUpdate}
        onObjectsUpdate={handleObjectsUpdate}
        readOnly={readOnly}
        width={width}
        height={height}
        aiProcessingStatus={aiProcessingStatus}
        onTriggerAiProcessing={handleTriggerAiProcessing}
        onRefreshAiResults={handleRefreshAiResults}
        showAiConfidence={true}
      />

      {/* Toast Notifications */}
      <ToastContainer position="top-end" className="p-3">
        {toasts.map(toast => (
          <Toast 
            key={toast.id}
            onClose={() => removeToast(toast.id)}
            show={true}
            delay={5000}
            autohide
            bg={toast.type === 'error' ? 'danger' : toast.type}
          >
            <Toast.Header>
              <strong className="me-auto">
                {toast.type === 'info' && '🔄'}
                {toast.type === 'success' && '✅'}
                {toast.type === 'warning' && '⚠️'}
                {toast.type === 'error' && '❌'}
                {' '}
                Floor Plan Editor
              </strong>
              <small>just now</small>
            </Toast.Header>
            <Toast.Body className={toast.type === 'error' ? 'text-white' : ''}>
              {toast.message}
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>
    </div>
  );
};

export default AiFloorPlanEditor;