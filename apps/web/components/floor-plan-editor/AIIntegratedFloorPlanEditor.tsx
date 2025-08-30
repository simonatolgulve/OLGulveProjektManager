'use client';

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Stage, Layer, Image as KonvaImage, Group, Line, Circle, Text, Rect } from 'react-konva';
import { KonvaEventObject } from 'konva/lib/Node';
import { Vector2d } from 'konva/lib/types';
import Konva from 'konva';
import { Alert, Spinner, Modal, Button, ButtonGroup, Badge } from 'react-bootstrap';

// Import existing components
import { ToolPanel, EditorMode } from './ToolPanel';
import { PropertyPanel } from './PropertyPanel';
import { EnhancedLayerPanel } from './EnhancedLayerPanel';
import { AiIntegrationPanel } from './AiIntegrationPanel';
import { ConfidenceVisualization, ConfidenceLegend } from './ConfidenceVisualization';
import { useFloorPlanApi } from './useFloorPlanApi';

// Import types and utilities
import { RoomData, DetectedObject, Point } from './types';
import { AIToKonvaConverter, createAIConverter, mergeRoomData, AIDetectionResult, AIObjectDetection } from './utils/ai-to-konva-converter';
import { canvasUtils, generateId } from './utils';

export interface AIIntegratedFloorPlanEditorProps {
  documentId: string;
  backgroundImageUrl?: string;
  readOnly?: boolean;
  width?: number;
  height?: number;
  initialRooms?: RoomData[];
  initialObjects?: DetectedObject[];
  onDataChange?: (data: { rooms: RoomData[]; objects: DetectedObject[] }) => void;
}

// AI Integration state
interface AIState {
  processingStatus: 'idle' | 'processing' | 'completed' | 'error';
  lastResults?: {
    rooms: AIDetectionResult[];
    objects: AIObjectDetection[];
    processingTime?: number;
  };
  converter?: AIToKonvaConverter;
  showConfidence: boolean;
  confidenceThreshold: number;
  reviewMode: boolean;
  pendingRooms: RoomData[];
  pendingObjects: DetectedObject[];
}

// Background Image Component with loading state
const BackgroundImage: React.FC<{ 
  src: string; 
  stageRef: React.RefObject<Konva.Stage | null>;
  onLoad?: (dimensions: { width: number; height: number }) => void;
}> = ({ src, stageRef, onLoad }) => {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    setLoading(true);
    
    img.onload = () => {
      setImage(img);
      setLoading(false);
      onLoad?.({ width: img.width, height: img.height });
      
      if (stageRef.current) {
        const stage = stageRef.current;
        const stageWidth = stage.width();
        const stageHeight = stage.height();
        
        // Calculate scale to fit image in stage while maintaining aspect ratio
        const scaleX = stageWidth / img.width;
        const scaleY = stageHeight / img.height;
        const newScale = Math.min(scaleX, scaleY, 1);
        
        const newPosition = {
          x: (stageWidth - img.width * newScale) / 2,
          y: (stageHeight - img.height * newScale) / 2
        };
        
        setScale(newScale);
        setPosition(newPosition);
      }
    };
    
    img.onerror = () => {
      setLoading(false);
      console.error('Failed to load background image');
    };
    
    img.src = src;

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [src, stageRef, onLoad]);

  if (loading) {
    return null; // Let the parent component handle loading state
  }

  if (!image) return null;

  return (
    <KonvaImage
      image={image}
      x={position.x}
      y={position.y}
      scaleX={scale}
      scaleY={scale}
      listening={false}
    />
  );
};

// Enhanced Room Component with AI indicators
const EnhancedRoom: React.FC<{
  room: RoomData;
  isSelected: boolean;
  isEditMode: boolean;
  showConfidence: boolean;
  onUpdate: (room: RoomData) => void;
  onClick: () => void;
  onAccept?: () => void;
  onReject?: () => void;
}> = ({ 
  room, 
  isSelected, 
  isEditMode, 
  showConfidence,
  onUpdate, 
  onClick,
  onAccept,
  onReject
}) => {
  const points = room.points.flatMap(p => [p.x, p.y]);
  const color = room.color || '#4CAF50';
  const isAI = room.metadata?.aiGenerated || room.confidence !== undefined;

  // Calculate centroid for label positioning
  const centroid = canvasUtils.getBoundingBox(room.points);
  const centerX = centroid.x + centroid.width / 2;
  const centerY = centroid.y + centroid.height / 2;

  return (
    <Group onClick={onClick}>
      {/* Room polygon */}
      <Line
        points={points}
        closed
        fill={color + (isAI ? '30' : '40')}
        stroke={isSelected ? '#007bff' : color}
        strokeWidth={isSelected ? 3 : 2}
        dash={isAI && (room.confidence || 0) < 70 ? [5, 5] : []}
      />
      
      {/* Room label */}
      <Text
        x={centerX - 30}
        y={centerY - 8}
        text={room.name}
        fontSize={12}
        fill="#000"
        align="center"
        listening={false}
      />
      
      {/* AI confidence badge */}
      {isAI && showConfidence && room.confidence && (
        <Group>
          <Rect
            x={centroid.x + 5}
            y={centroid.y + 5}
            width={40}
            height={16}
            fill={room.confidence >= 80 ? '#4CAF50' : room.confidence >= 60 ? '#FF9800' : '#F44336'}
            cornerRadius={8}
          />
          <Text
            x={centroid.x + 8}
            y={centroid.y + 8}
            text={`${Math.round(room.confidence)}%`}
            fontSize={10}
            fill="#fff"
            listening={false}
          />
        </Group>
      )}
      
      {/* AI action buttons for low confidence rooms */}
      {isAI && isSelected && room.confidence && room.confidence < 70 && (onAccept || onReject) && (
        <Group>
          {onAccept && (
            <Group
              x={centroid.x + centroid.width - 50}
              y={centroid.y - 25}
              onClick={(e) => {
                e.cancelBubble = true;
                onAccept();
              }}
            >
              <Circle
                radius={10}
                fill="#4CAF50"
              />
              <Text
                x={-6}
                y={-6}
                text="✓"
                fontSize={12}
                fill="#fff"
              />
            </Group>
          )}
          
          {onReject && (
            <Group
              x={centroid.x + centroid.width - 25}
              y={centroid.y - 25}
              onClick={(e) => {
                e.cancelBubble = true;
                onReject();
              }}
            >
              <Circle
                radius={10}
                fill="#F44336"
              />
              <Text
                x={-6}
                y={-6}
                text="✗"
                fontSize={12}
                fill="#fff"
              />
            </Group>
          )}
        </Group>
      )}
    </Group>
  );
};

// Main AI Integrated Floor Plan Editor
const AIIntegratedFloorPlanEditor: React.FC<AIIntegratedFloorPlanEditorProps> = ({
  documentId,
  backgroundImageUrl,
  readOnly = false,
  width = 1200,
  height = 800,
  initialRooms = [],
  initialObjects = [],
  onDataChange
}) => {
  const stageRef = useRef<Konva.Stage>(null);
  const [mode, setMode] = useState<EditorMode>('select');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  
  // Floor plan data
  const { floorPlan, loading, error, saveRooms, saveObjects, refetch } = useFloorPlanApi(documentId);
  const [rooms, setRooms] = useState<RoomData[]>(initialRooms);
  const [objects, setObjects] = useState<DetectedObject[]>(initialObjects);
  
  // AI Integration state
  const [aiState, setAiState] = useState<AIState>({
    processingStatus: 'idle',
    showConfidence: true,
    confidenceThreshold: 70,
    reviewMode: false,
    pendingRooms: [],
    pendingObjects: []
  });

  // Layer visibility
  interface LayerVisibility {
    background: boolean;
    rooms: boolean;
    objects: boolean;
    measurements: boolean;
    aiConfidence: boolean;
    aiOverlay: boolean;
  }

  const [layerVisibility, setLayerVisibility] = useState<LayerVisibility>({
    background: true,
    rooms: true,
    objects: true,
    measurements: true,
    aiConfidence: true,
    aiOverlay: true
  });

  // Image dimensions for converter
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });

  // Create AI converter when image loads
  const aiConverter = useMemo(() => {
    if (imageDimensions.width && imageDimensions.height) {
      return createAIConverter(
        imageDimensions.width,
        imageDimensions.height,
        width,
        height,
        true
      );
    }
    return null;
  }, [imageDimensions.width, imageDimensions.height, width, height]);

  // Sync with floor plan API data
  useEffect(() => {
    if (floorPlan) {
      setRooms(floorPlan.rooms || []);
      setObjects(floorPlan.objects || []);
    }
  }, [floorPlan]);

  // Notify parent of data changes
  useEffect(() => {
    onDataChange?.({ rooms, objects });
  }, [rooms, objects, onDataChange]);

  // Handle AI processing trigger
  const handleTriggerAiProcessing = useCallback(async () => {
    setAiState(prev => ({ ...prev, processingStatus: 'processing' }));
    
    try {
      const response = await fetch(`/api/documents/${documentId}/ai-process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          includeRooms: true, 
          includeObjects: true,
          confidenceThreshold: aiState.confidenceThreshold / 100
        })
      });

      if (!response.ok) throw new Error('AI processing failed');

      // Poll for results
      const pollResults = async () => {
        const resultResponse = await fetch(`/api/documents/${documentId}/ai-results`);
        if (resultResponse.ok) {
          const aiResults = await resultResponse.json();
          await handleAiResultsReceived(aiResults);
        }
      };

      // Poll every 2 seconds for results
      const pollInterval = setInterval(pollResults, 2000);
      setTimeout(() => clearInterval(pollInterval), 30000); // Stop after 30 seconds
      
    } catch (error) {
      console.error('AI processing error:', error);
      setAiState(prev => ({ 
        ...prev, 
        processingStatus: 'error'
      }));
    }
  }, [documentId, aiState.confidenceThreshold]);

  // Handle AI results received
  const handleAiResultsReceived = useCallback(async (aiResults: {
    rooms: AIDetectionResult[];
    objects: AIObjectDetection[];
    processingTime?: number;
  }) => {
    if (!aiConverter) return;

    try {
      // Convert AI results to Konva format
      const convertedRooms = aiConverter.convertRooms(aiResults.rooms);
      const convertedObjects = aiConverter.convertObjects(aiResults.objects);

      // Store in AI state for review
      setAiState(prev => ({
        ...prev,
        processingStatus: 'completed',
        lastResults: aiResults,
        pendingRooms: convertedRooms,
        pendingObjects: convertedObjects,
        reviewMode: true
      }));

      // Auto-accept high confidence results
      const highConfidenceRooms = convertedRooms.filter(r => (r.confidence || 0) >= aiState.confidenceThreshold);
      if (highConfidenceRooms.length > 0) {
        const mergedRooms = mergeRoomData(rooms, highConfidenceRooms, 'merge');
        setRooms(mergedRooms);
        await saveRooms(mergedRooms);
      }

      const highConfidenceObjects = convertedObjects.filter(o => (o.confidence || 0) >= aiState.confidenceThreshold);
      if (highConfidenceObjects.length > 0) {
        const mergedObjects = [...objects, ...highConfidenceObjects];
        setObjects(mergedObjects);
        await saveObjects(mergedObjects);
      }

    } catch (error) {
      console.error('Error processing AI results:', error);
      setAiState(prev => ({ ...prev, processingStatus: 'error' }));
    }
  }, [aiConverter, rooms, objects, saveRooms, saveObjects, aiState.confidenceThreshold]);

  // Handle room acceptance
  const handleAcceptRoom = useCallback(async (roomId: string) => {
    const room = aiState.pendingRooms.find(r => r.id === roomId);
    if (!room) return;

    const updatedRooms = [...rooms, { ...room, confidence: 100 }];
    setRooms(updatedRooms);
    await saveRooms(updatedRooms);

    setAiState(prev => ({
      ...prev,
      pendingRooms: prev.pendingRooms.filter(r => r.id !== roomId)
    }));
  }, [rooms, saveRooms, aiState.pendingRooms]);

  // Handle room rejection
  const handleRejectRoom = useCallback((roomId: string) => {
    setAiState(prev => ({
      ...prev,
      pendingRooms: prev.pendingRooms.filter(r => r.id !== roomId)
    }));
  }, []);

  // Handle room updates
  const handleRoomUpdate = useCallback(async (updatedRoom: RoomData) => {
    const updatedRooms = rooms.map(room => 
      room.id === updatedRoom.id ? updatedRoom : room
    );
    setRooms(updatedRooms);
    await saveRooms(updatedRooms);
  }, [rooms, saveRooms]);

  // Get all rooms (including pending AI rooms for visualization)
  const allRooms = useMemo(() => {
    const displayRooms = [...rooms];
    if (aiState.reviewMode) {
      displayRooms.push(...aiState.pendingRooms);
    }
    return displayRooms;
  }, [rooms, aiState.reviewMode, aiState.pendingRooms]);

  // Selected room
  const selectedRoom = selectedRoomId ? (allRooms.find(r => r.id === selectedRoomId) || null) : null;

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
        <div className="text-center">
          <Spinner animation="border" role="status" />
          <div className="mt-2">Loading floor plan...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="danger">
        <Alert.Heading>Error Loading Floor Plan</Alert.Heading>
        <p>{error}</p>
        <Button variant="outline-danger" onClick={refetch}>
          Try Again
        </Button>
      </Alert>
    );
  }

  return (
    <div className="floor-plan-editor-container">
      {/* AI Review Modal */}
      <Modal
        show={aiState.reviewMode}
        onHide={() => setAiState(prev => ({ ...prev, reviewMode: false }))}
        size="lg"
        backdrop="static"
      >
        <Modal.Header closeButton>
          <Modal.Title>
            AI Detection Results Review
            <Badge bg="info" className="ms-2">
              {aiState.pendingRooms.length} rooms pending
            </Badge>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>AI has detected {aiState.lastResults?.rooms.length || 0} rooms. Please review the low-confidence detections:</p>
          
          {aiState.pendingRooms.map(room => (
            <div key={room.id} className="border rounded p-3 mb-2">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <strong>{room.name}</strong>
                  <div className="text-muted small">
                    {room.type} • {room.area.toFixed(1)} m² • Confidence: {room.confidence?.toFixed(1)}%
                  </div>
                </div>
                <ButtonGroup>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => handleAcceptRoom(room.id)}
                  >
                    Accept
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleRejectRoom(room.id)}
                  >
                    Reject
                  </Button>
                </ButtonGroup>
              </div>
            </div>
          ))}
        </Modal.Body>
        <Modal.Footer>
          <Button
            variant="success"
            onClick={() => {
              // Accept all remaining rooms
              aiState.pendingRooms.forEach(room => handleAcceptRoom(room.id));
              setAiState(prev => ({ ...prev, reviewMode: false }));
            }}
          >
            Accept All Remaining
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAiState(prev => ({ ...prev, reviewMode: false }))}
          >
            Close Review
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Main Editor Layout */}
      <div className="d-flex gap-3">
        {/* Left Panel */}
        <div style={{ width: '280px' }}>
          <ToolPanel
            mode={mode}
            onModeChange={setMode}
            readOnly={readOnly}
            isDrawing={false}
            drawingPointsCount={0}
            onFinishDrawing={() => {}}
            onCancelDrawing={() => {}}
            onUndo={() => {}}
            onRedo={() => {}}
            canUndo={false}
            canRedo={false}
            snapToGrid={true}
            onSnapToGridToggle={() => {}}
            showGrid={layerVisibility.background}
            onShowGridToggle={(show) => 
              setLayerVisibility(prev => ({ ...prev, background: show }))
            }
          />

          <div className="mt-3">
            <AiIntegrationPanel
              documentId={documentId}
              aiProcessingStatus={aiState.processingStatus}
              rooms={allRooms}
              objects={objects}
              onTriggerAiProcessing={handleTriggerAiProcessing}
              onRefreshAiResults={refetch}
              onRoomsUpdate={setRooms}
              onObjectsUpdate={setObjects}
              showAiConfidence={aiState.showConfidence}
              onToggleAiConfidence={(show) =>
                setAiState(prev => ({ ...prev, showConfidence: show }))
              }
              confidenceThreshold={aiState.confidenceThreshold}
              onConfidenceThresholdChange={(threshold) =>
                setAiState(prev => ({ ...prev, confidenceThreshold: threshold }))
              }
            />
          </div>

          <div className="mt-3">
            <EnhancedLayerPanel
              visibility={layerVisibility}
              onVisibilityChange={setLayerVisibility}
              aiProcessingStatus={aiState.processingStatus}
              aiRoomCount={allRooms.filter(r => r.metadata?.aiGenerated).length}
              aiObjectCount={objects.filter(o => o.metadata?.aiGenerated).length}
            />
          </div>
        </div>

        {/* Center - Canvas */}
        <div style={{ flex: 1, position: 'relative' }}>
          <Stage
            ref={stageRef}
            width={width}
            height={height}
            style={{ border: '1px solid #ddd', borderRadius: '8px' }}
          >
            {/* Background Image Layer */}
            {backgroundImageUrl && layerVisibility.background && (
              <Layer>
                <BackgroundImage
                  src={backgroundImageUrl}
                  stageRef={stageRef}
                  onLoad={setImageDimensions}
                />
              </Layer>
            )}

            {/* Rooms Layer */}
            {layerVisibility.rooms && (
              <Layer>
                {allRooms.map(room => (
                  <EnhancedRoom
                    key={room.id}
                    room={room}
                    isSelected={selectedRoomId === room.id}
                    isEditMode={mode === 'edit'}
                    showConfidence={aiState.showConfidence}
                    onUpdate={handleRoomUpdate}
                    onClick={() => setSelectedRoomId(room.id)}
                    onAccept={
                      aiState.pendingRooms.some(p => p.id === room.id)
                        ? () => handleAcceptRoom(room.id)
                        : undefined
                    }
                    onReject={
                      aiState.pendingRooms.some(p => p.id === room.id)
                        ? () => handleRejectRoom(room.id)
                        : undefined
                    }
                  />
                ))}
              </Layer>
            )}

            {/* AI Confidence Visualization Layer */}
            {layerVisibility.aiConfidence && aiState.showConfidence && (
              <Layer>
                <ConfidenceVisualization
                  rooms={allRooms}
                  objects={objects}
                  confidenceThreshold={aiState.confidenceThreshold}
                  opacity={0.6}
                  showLabels={true}
                />
                <ConfidenceLegend
                  confidenceThreshold={aiState.confidenceThreshold}
                  position={{ x: 20, y: 20 }}
                />
              </Layer>
            )}
          </Stage>
        </div>

        {/* Right Panel */}
        <div style={{ width: '300px' }}>
          <PropertyPanel
            selectedRoom={selectedRoom}
            onRoomUpdate={handleRoomUpdate}
            onRoomDelete={() => {
              if (selectedRoomId) {
                const updatedRooms = rooms.filter(r => r.id !== selectedRoomId);
                setRooms(updatedRooms);
                setSelectedRoomId(null);
              }
            }}
            readOnly={readOnly}
          />
        </div>
      </div>
    </div>
  );
};

export default AIIntegratedFloorPlanEditor;