'use client';

import React, { useState, useCallback } from 'react';
import { Card, Button, Badge, ProgressBar, Alert, Form, ButtonGroup } from 'react-bootstrap';
import { RoomData, DetectedObject } from './types';

interface AiIntegrationPanelProps {
  documentId: string;
  aiProcessingStatus: 'idle' | 'processing' | 'completed' | 'error';
  rooms: RoomData[];
  objects: DetectedObject[];
  onTriggerAiProcessing?: () => Promise<void>;
  onRefreshAiResults?: () => Promise<void>;
  onRoomsUpdate?: (rooms: RoomData[]) => void;
  onObjectsUpdate?: (objects: DetectedObject[]) => void;
  showAiConfidence: boolean;
  onToggleAiConfidence: (show: boolean) => void;
  confidenceThreshold: number;
  onConfidenceThresholdChange: (threshold: number) => void;
}

interface AiProcessingProgress {
  stage: 'preprocessing' | 'object_detection' | 'room_segmentation' | 'post_processing';
  progress: number;
  message: string;
}

export const AiIntegrationPanel: React.FC<AiIntegrationPanelProps> = ({
  documentId,
  aiProcessingStatus,
  rooms,
  objects,
  onTriggerAiProcessing,
  onRefreshAiResults,
  onRoomsUpdate,
  onObjectsUpdate,
  showAiConfidence,
  onToggleAiConfidence,
  confidenceThreshold,
  onConfidenceThresholdChange
}) => {
  const [processingProgress, setProcessingProgress] = useState<AiProcessingProgress>({
    stage: 'preprocessing',
    progress: 0,
    message: 'Starting AI processing...'
  });
  const [error, setError] = useState<string | null>(null);
  const [lastProcessingTime, setLastProcessingTime] = useState<Date | null>(null);

  // Calculate AI statistics
  const aiStats = {
    totalRooms: rooms.length,
    roomsWithConfidence: rooms.filter(r => r.confidence !== undefined).length,
    avgConfidence: rooms.length > 0 
      ? rooms.reduce((sum, r) => sum + (r.confidence || 0), 0) / rooms.length 
      : 0,
    lowConfidenceRooms: rooms.filter(r => (r.confidence || 0) < confidenceThreshold).length,
    totalObjects: objects.length,
    objectsWithConfidence: objects.filter(o => o.confidence !== undefined).length
  };

  const handleTriggerProcessing = useCallback(async () => {
    if (!onTriggerAiProcessing) return;
    
    setError(null);
    setProcessingProgress({
      stage: 'preprocessing',
      progress: 0,
      message: 'Initializing AI processing...'
    });

    try {
      await onTriggerAiProcessing();
      setLastProcessingTime(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI processing failed');
    }
  }, [onTriggerAiProcessing]);

  const handleRefreshResults = useCallback(async () => {
    if (!onRefreshAiResults) return;
    
    setError(null);
    try {
      await onRefreshAiResults();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh AI results');
    }
  }, [onRefreshAiResults]);

  const handleAcceptLowConfidenceRoom = useCallback((roomId: string) => {
    if (!onRoomsUpdate) return;
    
    const updatedRooms = rooms.map(room => 
      room.id === roomId 
        ? { ...room, confidence: Math.max(room.confidence || 0, confidenceThreshold + 10) }
        : room
    );
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, confidenceThreshold]);

  const handleRejectRoom = useCallback((roomId: string) => {
    if (!onRoomsUpdate) return;
    
    const updatedRooms = rooms.filter(room => room.id !== roomId);
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate]);

  const getStatusBadge = () => {
    switch (aiProcessingStatus) {
      case 'idle':
        return <Badge bg="secondary">Ready</Badge>;
      case 'processing':
        return <Badge bg="warning">Processing...</Badge>;
      case 'completed':
        return <Badge bg="success">Completed</Badge>;
      case 'error':
        return <Badge bg="danger">Error</Badge>;
      default:
        return <Badge bg="secondary">Unknown</Badge>;
    }
  };

  const getConfidenceBadge = (confidence?: number) => {
    if (!confidence) return <Badge bg="secondary">N/A</Badge>;
    
    if (confidence >= 80) return <Badge bg="success">{Math.round(confidence)}%</Badge>;
    if (confidence >= 60) return <Badge bg="warning">{Math.round(confidence)}%</Badge>;
    return <Badge bg="danger">{Math.round(confidence)}%</Badge>;
  };

  return (
    <div>
      {/* AI Status Card */}
      <Card className="mb-3">
        <Card.Header className="d-flex justify-content-between align-items-center">
          <h6 className="mb-0">🤖 AI Room Detection</h6>
          {getStatusBadge()}
        </Card.Header>
        <Card.Body>
          {/* Processing Status */}
          {aiProcessingStatus === 'processing' && (
            <div className="mb-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <small className="text-muted">{processingProgress.message}</small>
                <small className="text-muted">{processingProgress.progress}%</small>
              </div>
              <ProgressBar now={processingProgress.progress} />
            </div>
          )}

          {/* Error Display */}
          {error && (
            <Alert variant="danger" className="mb-3">
              <small>{error}</small>
            </Alert>
          )}

          {/* AI Controls */}
          <div className="d-grid gap-2 mb-3">
            <Button
              variant="primary"
              size="sm"
              onClick={handleTriggerProcessing}
              disabled={aiProcessingStatus === 'processing'}
            >
              {aiProcessingStatus === 'processing' ? '🔄 Processing...' : '🚀 Run AI Detection'}
            </Button>
            
            <Button
              variant="outline-primary"
              size="sm"
              onClick={handleRefreshResults}
              disabled={aiProcessingStatus === 'processing'}
            >
              🔄 Refresh Results
            </Button>
          </div>

          {/* Last Processing Time */}
          {lastProcessingTime && (
            <div className="text-muted small">
              Last processed: {lastProcessingTime.toLocaleString()}
            </div>
          )}
        </Card.Body>
      </Card>

      {/* AI Statistics */}
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">📊 AI Statistics</h6>
        </Card.Header>
        <Card.Body>
          <div className="row g-2 mb-3">
            <div className="col-6">
              <div className="text-center">
                <div className="h5 mb-1">{aiStats.totalRooms}</div>
                <div className="text-muted small">Total Rooms</div>
              </div>
            </div>
            <div className="col-6">
              <div className="text-center">
                <div className="h5 mb-1">{Math.round(aiStats.avgConfidence)}%</div>
                <div className="text-muted small">Avg Confidence</div>
              </div>
            </div>
          </div>

          <div className="row g-2">
            <div className="col-6">
              <div className="text-center">
                <div className="h6 mb-1">{aiStats.lowConfidenceRooms}</div>
                <div className="text-muted small">Low Confidence</div>
              </div>
            </div>
            <div className="col-6">
              <div className="text-center">
                <div className="h6 mb-1">{aiStats.totalObjects}</div>
                <div className="text-muted small">Objects</div>
              </div>
            </div>
          </div>
        </Card.Body>
      </Card>

      {/* Confidence Controls */}
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">🎯 Confidence Settings</h6>
        </Card.Header>
        <Card.Body>
          <Form.Group className="mb-3">
            <Form.Label className="small fw-semibold">
              Confidence Threshold: {confidenceThreshold}%
            </Form.Label>
            <Form.Range
              value={confidenceThreshold}
              onChange={(e) => onConfidenceThresholdChange(Number(e.target.value))}
              min={0}
              max={100}
              step={5}
            />
            <div className="d-flex justify-content-between">
              <small className="text-muted">0%</small>
              <small className="text-muted">100%</small>
            </div>
          </Form.Group>

          <Form.Check
            type="checkbox"
            id="show-confidence"
            label="Show confidence visualization"
            checked={showAiConfidence}
            onChange={(e) => onToggleAiConfidence(e.target.checked)}
          />
        </Card.Body>
      </Card>

      {/* Low Confidence Review */}
      {aiStats.lowConfidenceRooms > 0 && (
        <Card className="mb-3">
          <Card.Header className="d-flex justify-content-between align-items-center">
            <h6 className="mb-0">⚠️ Review Required</h6>
            <Badge bg="warning">{aiStats.lowConfidenceRooms}</Badge>
          </Card.Header>
          <Card.Body>
            <p className="small text-muted mb-3">
              {aiStats.lowConfidenceRooms} room(s) need manual review due to low AI confidence.
            </p>
            
            {rooms
              .filter(room => (room.confidence || 0) < confidenceThreshold)
              .slice(0, 3) // Show first 3
              .map(room => (
                <div key={room.id} className="border rounded p-2 mb-2">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <div className="fw-semibold">{room.name}</div>
                      <div className="text-muted small">{room.type}</div>
                    </div>
                    {getConfidenceBadge(room.confidence)}
                  </div>
                  
                  <div className="d-flex gap-1">
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => handleAcceptLowConfidenceRoom(room.id)}
                    >
                      ✓ Accept
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleRejectRoom(room.id)}
                    >
                      ✗ Reject
                    </Button>
                  </div>
                </div>
              ))}
              
            {aiStats.lowConfidenceRooms > 3 && (
              <div className="text-center">
                <small className="text-muted">
                  +{aiStats.lowConfidenceRooms - 3} more rooms require review
                </small>
              </div>
            )}
          </Card.Body>
        </Card>
      )}

      {/* AI Processing Queue Status */}
      <Card>
        <Card.Header>
          <h6 className="mb-0">🔄 Processing Queue</h6>
        </Card.Header>
        <Card.Body>
          <div className="d-flex justify-content-between align-items-center mb-2">
            <span className="small text-muted">Document ID:</span>
            <span className="small font-monospace">{documentId.slice(-8)}</span>
          </div>
          
          <div className="d-flex justify-content-between align-items-center">
            <span className="small text-muted">Queue Status:</span>
            {getStatusBadge()}
          </div>
        </Card.Body>
      </Card>
    </div>
  );
};