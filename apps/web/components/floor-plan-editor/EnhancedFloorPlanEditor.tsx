'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Stage, Layer, Image as KonvaImage, Line, Circle, Group, Text, Rect } from 'react-konva';
import { KonvaEventObject } from 'konva/lib/Node';
import { Vector2d } from 'konva/lib/types';
import Konva from 'konva';
import { Alert, Spinner } from 'react-bootstrap';
import { ToolPanel } from './ToolPanel';
import { PropertyPanel } from './PropertyPanel';
import { LayerPanel } from './LayerPanel';
import { AiIntegrationPanel } from './AiIntegrationPanel';
import { ConfidenceVisualization, ConfidenceLegend } from './ConfidenceVisualization';
import { useFloorPlanApi } from './useFloorPlanApi';
import { RoomData as BaseRoomData, DetectedObject as BaseDetectedObject, Point } from './types';

// Extend the base types to work with Konva's Vector2d
export interface RoomData extends Omit<BaseRoomData, 'points'> {
  points: Vector2d[];
  aiGenerated?: boolean;
  lastModified?: Date;
}

export interface DetectedObject extends BaseDetectedObject {
  aiGenerated?: boolean;
}

export interface EnhancedFloorPlanEditorProps {
  documentId: string;
  rooms?: RoomData[];
  objects?: DetectedObject[];
  backgroundImageUrl?: string;
  onRoomsUpdate?: (rooms: RoomData[]) => void;
  onObjectsUpdate?: (objects: DetectedObject[]) => void;
  readOnly?: boolean;
  width?: number;
  height?: number;
  // AI Integration props
  aiProcessingStatus?: 'idle' | 'processing' | 'completed' | 'error';
  onTriggerAiProcessing?: () => Promise<void>;
  onRefreshAiResults?: () => Promise<void>;
  showAiConfidence?: boolean;
}

// Editor modes including AI review
type EditorMode = 'select' | 'draw' | 'edit' | 'delete' | 'measure' | 'split' | 'merge' | 'ai-review';

// Command pattern for undo/redo
interface Command {
  execute(): void;
  undo(): void;
  description: string;
}

// Background Image Component with loading state
const BackgroundImage: React.FC<{ 
  src: string; 
  stageRef: React.RefObject<Konva.Stage | null>;
  onLoad?: () => void;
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
      onLoad?.();
      
      if (stageRef.current) {
        const stage = stageRef.current;
        const stageWidth = stage.width();
        const stageHeight = stage.height();
        
        // Calculate scale to fit image in stage while maintaining aspect ratio
        const scaleX = stageWidth / img.width;
        const scaleY = stageHeight / img.height;
        const newScale = Math.min(scaleX, scaleY, 1); // Don't scale up
        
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
    return (
      <Group>
        <Rect
          width={800}
          height={600}
          fill="rgba(0, 0, 0, 0.1)"
        />
        <Text
          x={400}
          y={300}
          text="Loading background image..."
          fontSize={14}
          fill="#666"
          align="center"
          offsetX={100}
        />
      </Group>
    );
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

// Enhanced Room Component with confidence visualization
const Room: React.FC<{
  room: RoomData;
  isSelected: boolean;
  isEditMode: boolean;
  isAiReviewMode: boolean;
  onUpdate: (room: RoomData) => void;
  onClick: () => void;
  snapToGrid: boolean;
  gridSize: number;
  confidenceThreshold: number;
}> = ({ 
  room, 
  isSelected, 
  isEditMode, 
  isAiReviewMode,
  onUpdate, 
  onClick, 
  snapToGrid, 
  gridSize, 
  confidenceThreshold 
}) => {
  const groupRef = useRef<Konva.Group>(null);
  const [isDragging, setIsDragging] = useState(false);

  const snapPosition = useCallback((pos: Vector2d): Vector2d => {
    if (!snapToGrid) return pos;
    return {
      x: Math.round(pos.x / gridSize) * gridSize,
      y: Math.round(pos.y / gridSize) * gridSize
    };
  }, [snapToGrid, gridSize]);

  const roomColor = room.color || getRoomTypeColor(room.type);
  const points = room.points.flatMap(p => [p.x, p.y]);
  const isLowConfidence = room.confidence !== undefined && room.confidence < confidenceThreshold;
  const isAiGenerated = room.aiGenerated || room.confidence !== undefined;

  const handleVertexDrag = useCallback((index: number, newPos: Vector2d) => {
    const snappedPos = snapPosition(newPos);
    const newPoints = [...room.points];
    newPoints[index] = snappedPos;
    
    const updatedRoom = {
      ...room,
      points: newPoints,
      area: calculatePolygonArea(newPoints),
      lastModified: new Date(),
      // Reduce confidence if manually edited AI room
      confidence: isAiGenerated && room.confidence ? room.confidence * 0.9 : room.confidence
    };
    
    onUpdate(updatedRoom);
  }, [room, onUpdate, snapPosition, isAiGenerated]);

  const handleGroupDragEnd = useCallback((e: KonvaEventObject<DragEvent>) => {
    const group = e.target as Konva.Group;
    const newPos = snapPosition({ x: group.x(), y: group.y() });
    
    group.position(newPos);
    
    const offset = {
      x: newPos.x - (room.points[0]?.x || 0),
      y: newPos.y - (room.points[0]?.y || 0)
    };
    
    const newPoints = room.points.map(p => ({
      x: p.x + offset.x,
      y: p.y + offset.y
    }));
    
    onUpdate({
      ...room,
      points: newPoints,
      lastModified: new Date(),
      // Reduce confidence if manually moved AI room
      confidence: isAiGenerated && room.confidence ? room.confidence * 0.95 : room.confidence
    });
    
    setIsDragging(false);
  }, [room, onUpdate, snapPosition, isAiGenerated]);

  return (
    <Group
      ref={groupRef}
      draggable={!isEditMode}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={handleGroupDragEnd}
      onClick={onClick}
    >
      {/* Room polygon */}
      <Line
        points={points}
        closed
        fill={roomColor + '40'}
        stroke={isSelected ? '#007bff' : (isLowConfidence ? '#F44336' : roomColor)}
        strokeWidth={isSelected ? 3 : (isLowConfidence ? 3 : 2)}
        dash={isLowConfidence ? [5, 5] : []}
        listening={!isEditMode}
      />
      
      {/* AI indicator badge */}
      {isAiGenerated && (
        <Group>
          <Circle
            x={room.points[0]?.x + 15 || 0}
            y={room.points[0]?.y + 15 || 0}
            radius={8}
            fill={isLowConfidence ? '#F44336' : '#4CAF50'}
            stroke="#fff"
            strokeWidth={2}
            listening={false}
          />
          <Text
            x={room.points[0]?.x + 12 || 0}
            y={room.points[0]?.y + 11 || 0}
            text="AI"
            fontSize={8}
            fill="#fff"
            fontStyle="bold"
            listening={false}
          />
        </Group>
      )}
      
      {/* Confidence percentage in AI review mode */}
      {isAiReviewMode && room.confidence !== undefined && (
        <Group>
          <Rect
            x={room.points[0]?.x + 30 || 0}
            y={room.points[0]?.y + 5 || 0}
            width={35}
            height={18}
            fill="rgba(0, 0, 0, 0.8)"
            cornerRadius={4}
            listening={false}
          />
          <Text
            x={room.points[0]?.x + 32 || 0}
            y={room.points[0]?.y + 9 || 0}
            text={`${Math.round(room.confidence)}%`}
            fontSize={10}
            fill="#fff"
            listening={false}
          />
        </Group>
      )}
      
      {/* Room label */}
      <Text
        x={getCentroid(room.points).x - 20}
        y={getCentroid(room.points).y - 10}
        text={room.name}
        fontSize={12}
        fill="#000"
        fontStyle={isAiGenerated ? 'italic' : 'normal'}
        listening={false}
      />
      
      {/* Vertex handles for editing */}
      {isSelected && isEditMode && room.points.map((point, index) => (
        <Circle
          key={index}
          x={point.x}
          y={point.y}
          radius={6}
          fill="#007bff"
          stroke="#fff"
          strokeWidth={2}
          draggable
          onDragMove={(e) => {
            const circle = e.target as Konva.Circle;
            handleVertexDrag(index, { x: circle.x(), y: circle.y() });
          }}
        />
      ))}
      
      {/* Add vertex handles */}
      {isSelected && isEditMode && room.points.map((point, index) => {
        const nextPoint = room.points[(index + 1) % room.points.length];
        const midPoint = {
          x: (point.x + nextPoint.x) / 2,
          y: (point.y + nextPoint.y) / 2
        };
        
        return (
          <Circle
            key={`add-${index}`}
            x={midPoint.x}
            y={midPoint.y}
            radius={4}
            fill="#28a745"
            stroke="#fff"
            strokeWidth={1}
            onClick={() => {
              const newPoints = [...room.points];
              newPoints.splice(index + 1, 0, midPoint);
              onUpdate({
                ...room,
                points: newPoints,
                area: calculatePolygonArea(newPoints),
                lastModified: new Date()
              });
            }}
          />
        );
      })}
    </Group>
  );
};

// Main Enhanced FloorPlanEditor component
const EnhancedFloorPlanEditor: React.FC<EnhancedFloorPlanEditorProps> = ({
  documentId,
  rooms: initialRooms = [],
  objects: initialObjects = [],
  backgroundImageUrl,
  onRoomsUpdate,
  onObjectsUpdate,
  readOnly = false,
  width = 1200,
  height = 800,
  aiProcessingStatus = 'idle',
  onTriggerAiProcessing,
  onRefreshAiResults,
  showAiConfidence = true
}) => {
  const stageRef = useRef<Konva.Stage>(null);
  const [mode, setMode] = useState<EditorMode>('select');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [drawingPoints, setDrawingPoints] = useState<Vector2d[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [gridSize] = useState(20);
  const [showGrid, setShowGrid] = useState(true);
  const [measurementPoints, setMeasurementPoints] = useState<Vector2d[]>([]);
  
  // Layer visibility state
  const [layerVisibility, setLayerVisibility] = useState({
    background: true,
    rooms: true,
    objects: true,
    measurements: true,
    aiConfidence: showAiConfidence,
    aiOverlay: true
  });

  // AI Integration state
  const [showLowConfidenceOnly, setShowLowConfidenceOnly] = useState(false);
  const [confidenceThreshold, setConfidenceThreshold] = useState(70);
  const [aiOverlayOpacity, setAiOverlayOpacity] = useState(0.6);
  const [showConfidenceLegend, setShowConfidenceLegend] = useState(true);

  // Command history for undo/redo
  const [commandHistory, setCommandHistory] = useState<Command[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  
  // Use the API hook for data management
  const {
    floorPlan,
    loading: apiLoading,
    error: apiError,
    saving,
    saveRooms,
    saveObjects,
    refetch,
    lastSaved
  } = useFloorPlanApi(documentId);

  // Current data state
  const [rooms, setRooms] = useState<RoomData[]>(initialRooms);
  const [objects, setObjects] = useState<DetectedObject[]>(initialObjects);

  // Update local state when API data changes
  useEffect(() => {
    if (floorPlan) {
      setRooms(floorPlan.rooms || []);
      setObjects(floorPlan.objects || []);
    }
  }, [floorPlan]);

  // Update parent components when local state changes
  useEffect(() => {
    onRoomsUpdate?.(rooms);
  }, [rooms, onRoomsUpdate]);

  useEffect(() => {
    onObjectsUpdate?.(objects);
  }, [objects, onObjectsUpdate]);

  // Command execution
  const executeCommand = useCallback((command: Command) => {
    const newHistory = commandHistory.slice(0, historyIndex + 1);
    newHistory.push(command);
    
    if (newHistory.length > 50) {
      newHistory.shift();
    }
    
    command.execute();
    
    setCommandHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  }, [commandHistory, historyIndex]);

  // Undo/Redo functionality
  const undo = useCallback(() => {
    if (historyIndex >= 0) {
      commandHistory[historyIndex].undo();
      setHistoryIndex(historyIndex - 1);
    }
  }, [commandHistory, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex < commandHistory.length - 1) {
      const newIndex = historyIndex + 1;
      commandHistory[newIndex].execute();
      setHistoryIndex(newIndex);
    }
  }, [commandHistory, historyIndex]);

  // Filter rooms based on confidence if needed
  const visibleRooms = showLowConfidenceOnly 
    ? rooms.filter(room => (room.confidence || 0) < confidenceThreshold)
    : rooms;

  // Handle stage click for drawing and selection
  const handleStageClick = useCallback((e: KonvaEventObject<MouseEvent>) => {
    if (readOnly) return;

    const stage = e.target.getStage();
    const pos = stage?.getPointerPosition();
    if (!pos) return;

    const snappedPos = snapToGrid ? {
      x: Math.round(pos.x / gridSize) * gridSize,
      y: Math.round(pos.y / gridSize) * gridSize
    } : pos;

    switch (mode) {
      case 'draw':
        if (isDrawing) {
          setDrawingPoints(prev => [...prev, snappedPos]);
        } else {
          setIsDrawing(true);
          setDrawingPoints([snappedPos]);
        }
        break;

      case 'measure':
        if (measurementPoints.length === 0) {
          setMeasurementPoints([snappedPos]);
        } else if (measurementPoints.length === 1) {
          setMeasurementPoints(prev => [...prev, snappedPos]);
        } else {
          setMeasurementPoints([snappedPos]);
        }
        break;

      case 'select':
        const clickedOnEmpty = e.target === stage;
        if (clickedOnEmpty) {
          setSelectedRoomId(null);
        }
        break;
    }
  }, [mode, isDrawing, snapToGrid, gridSize, measurementPoints, readOnly]);

  // Finish drawing room
  const finishDrawing = useCallback(() => {
    if (drawingPoints.length < 3) return;

    const newRoom: RoomData = {
      id: `room_${Date.now()}`,
      name: `Room ${rooms.length + 1}`,
      type: 'OTHER',
      area: calculatePolygonArea(drawingPoints),
      points: drawingPoints,
      aiGenerated: false,
      lastModified: new Date()
    };

    const addRoomCommand: Command = {
      execute: () => {
        const updatedRooms = [...rooms, newRoom];
        setRooms(updatedRooms);
      },
      undo: () => {
        const updatedRooms = rooms.filter(r => r.id !== newRoom.id);
        setRooms(updatedRooms);
      },
      description: 'Add room'
    };

    executeCommand(addRoomCommand);

    setDrawingPoints([]);
    setIsDrawing(false);
    setMode('select');
  }, [drawingPoints, rooms, executeCommand]);

  // Cancel drawing
  const cancelDrawing = useCallback(() => {
    setDrawingPoints([]);
    setIsDrawing(false);
    setMode('select');
  }, []);

  // Handle room updates
  const handleRoomUpdate = useCallback((updatedRoom: RoomData) => {
    const oldRoom = rooms.find(r => r.id === updatedRoom.id);
    if (!oldRoom) return;

    const modifyRoomCommand: Command = {
      execute: () => {
        const updatedRooms = rooms.map(room => 
          room.id === updatedRoom.id ? updatedRoom : room
        );
        setRooms(updatedRooms);
      },
      undo: () => {
        const restoredRooms = rooms.map(room => 
          room.id === oldRoom.id ? oldRoom : room
        );
        setRooms(restoredRooms);
      },
      description: 'Modify room'
    };

    executeCommand(modifyRoomCommand);
  }, [rooms, executeCommand]);

  // AI-enhanced room update handler that persists to backend
  const handleRoomUpdateWithSave = useCallback(async (updatedRoom: RoomData) => {
    handleRoomUpdate(updatedRoom);
    
    if (saving) return;
    
    try {
      const updatedRooms = rooms.map(room => 
        room.id === updatedRoom.id ? updatedRoom : room
      );
      await saveRooms(updatedRooms);
    } catch (err) {
      console.error('Failed to save room updates:', err);
    }
  }, [handleRoomUpdate, rooms, saveRooms, saving]);

  // Handle room deletion
  const handleRoomDelete = useCallback(() => {
    if (!selectedRoomId) return;
    
    const roomToDelete = rooms.find(r => r.id === selectedRoomId);
    if (!roomToDelete) return;

    if (confirm(`Are you sure you want to delete "${roomToDelete.name}"?`)) {
      const deleteRoomCommand: Command = {
        execute: () => {
          const updatedRooms = rooms.filter(r => r.id !== selectedRoomId);
          setRooms(updatedRooms);
        },
        undo: () => {
          const restoredRooms = [...rooms, roomToDelete];
          setRooms(restoredRooms);
        },
        description: 'Delete room'
      };

      executeCommand(deleteRoomCommand);
      setSelectedRoomId(null);
    }
  }, [selectedRoomId, rooms, executeCommand]);

  // Trigger AI processing
  const handleTriggerAiProcessing = useCallback(async () => {
    if (onTriggerAiProcessing) {
      await onTriggerAiProcessing();
      // Refresh the data after processing
      await refetch();
    }
  }, [onTriggerAiProcessing, refetch]);

  // Refresh AI results
  const handleRefreshAiResults = useCallback(async () => {
    if (onRefreshAiResults) {
      await onRefreshAiResults();
    }
    await refetch();
  }, [onRefreshAiResults, refetch]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (readOnly) return;

      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'Escape':
          if (isDrawing) {
            cancelDrawing();
          } else {
            setMode('select');
            setSelectedRoomId(null);
          }
          break;
        case 'Enter':
          if (isDrawing) {
            finishDrawing();
          }
          break;
        case 'Delete':
        case 'Backspace':
          if (selectedRoomId) {
            handleRoomDelete();
          }
          break;
        case 'r':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setMode('ai-review');
          }
          break;
      }

      // Undo/Redo
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'z':
            if (e.shiftKey) {
              redo();
            } else {
              undo();
            }
            break;
          case 'y':
            redo();
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readOnly, isDrawing, selectedRoomId, cancelDrawing, finishDrawing, handleRoomDelete, undo, redo]);

  // Grid component
  const GridLayer = () => {
    if (!showGrid) return null;

    const lines = [];

    // Vertical lines
    for (let i = 0; i < width; i += gridSize) {
      lines.push(
        <Line
          key={`v-${i}`}
          points={[i, 0, i, height]}
          stroke="#e0e0e0"
          strokeWidth={1}
          listening={false}
        />
      );
    }

    // Horizontal lines
    for (let i = 0; i < height; i += gridSize) {
      lines.push(
        <Line
          key={`h-${i}`}
          points={[0, i, width, i]}
          stroke="#e0e0e0"
          strokeWidth={1}
          listening={false}
        />
      );
    }

    return <>{lines}</>;
  };

  const selectedRoom = selectedRoomId ? (rooms.find(r => r.id === selectedRoomId) || null) : null;

  if (apiLoading && !floorPlan) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
        <div className="text-center">
          <Spinner animation="border" />
          <div className="mt-2">Loading floor plan...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="enhanced-floor-plan-editor-container" style={{ display: 'flex', gap: '20px' }}>
      {/* Left Panel - Tools and AI Integration */}
      <div style={{ width: '280px' }}>
        <ToolPanel
          mode={mode}
          onModeChange={setMode}
          isDrawing={isDrawing}
          drawingPointsCount={drawingPoints.length}
          onFinishDrawing={finishDrawing}
          onCancelDrawing={cancelDrawing}
          onUndo={undo}
          onRedo={redo}
          canUndo={historyIndex >= 0}
          canRedo={historyIndex < commandHistory.length - 1}
          snapToGrid={snapToGrid}
          onSnapToGridToggle={setSnapToGrid}
          showGrid={showGrid}
          onShowGridToggle={setShowGrid}
          readOnly={readOnly}
        />

        <LayerPanel
          visibility={{
            background: layerVisibility.background,
            rooms: layerVisibility.rooms,
            objects: layerVisibility.objects,
            measurements: layerVisibility.measurements
          }}
          onVisibilityChange={(newVisibility) => setLayerVisibility(prev => ({
            ...prev,
            ...newVisibility
          }))}
        />

        {/* AI Integration Panel */}
        <AiIntegrationPanel
          documentId={documentId}
          aiProcessingStatus={aiProcessingStatus}
          rooms={rooms}
          objects={objects}
          onTriggerAiProcessing={handleTriggerAiProcessing}
          onRefreshAiResults={handleRefreshAiResults}
          onRoomsUpdate={setRooms}
          onObjectsUpdate={setObjects}
          showAiConfidence={layerVisibility.aiConfidence}
          onToggleAiConfidence={(show) => {
            setLayerVisibility(prev => ({ ...prev, aiConfidence: show }));
          }}
          confidenceThreshold={confidenceThreshold}
          onConfidenceThresholdChange={setConfidenceThreshold}
        />
      </div>

      {/* Center - Canvas */}
      <div style={{ flex: 1 }}>
        {/* Processing status overlay */}
        {aiProcessingStatus === 'processing' && (
          <Alert variant="info" className="mb-2">
            <div className="d-flex align-items-center">
              <Spinner animation="border" size="sm" className="me-2" />
              AI is processing the floor plan. This may take a few minutes...
            </div>
          </Alert>
        )}

        <Stage
          ref={stageRef}
          width={width}
          height={height}
          onClick={handleStageClick}
          style={{ border: '1px solid #ccc', borderRadius: '8px' }}
        >
          {/* Grid Layer */}
          <Layer listening={false}>
            <GridLayer />
          </Layer>

          {/* Background Image Layer */}
          {layerVisibility.background && backgroundImageUrl && (
            <Layer listening={false}>
              <BackgroundImage src={backgroundImageUrl} stageRef={stageRef} />
            </Layer>
          )}

          {/* Rooms Layer */}
          {layerVisibility.rooms && (
            <Layer>
              {visibleRooms.map(room => (
                <Room
                  key={room.id}
                  room={room}
                  isSelected={selectedRoomId === room.id}
                  isEditMode={mode === 'edit'}
                  isAiReviewMode={mode === 'ai-review'}
                  onUpdate={handleRoomUpdateWithSave}
                  onClick={() => setSelectedRoomId(room.id)}
                  snapToGrid={snapToGrid}
                  gridSize={gridSize}
                  confidenceThreshold={confidenceThreshold}
                />
              ))}

              {/* Drawing preview */}
              {isDrawing && drawingPoints.length > 0 && (
                <Group>
                  {drawingPoints.length > 1 && (
                    <Line
                      points={drawingPoints.flatMap(p => [p.x, p.y])}
                      stroke="#007bff"
                      strokeWidth={2}
                      dash={[5, 5]}
                    />
                  )}
                  
                  {drawingPoints.map((point, index) => (
                    <Circle
                      key={index}
                      x={point.x}
                      y={point.y}
                      radius={4}
                      fill="#007bff"
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  ))}
                </Group>
              )}
            </Layer>
          )}

          {/* Objects Layer */}
          {layerVisibility.objects && (
            <Layer>
              {objects.map(obj => (
                <Group key={obj.id}>
                  <Line
                    points={[
                      obj.bbox.x, obj.bbox.y,
                      obj.bbox.x + obj.bbox.width, obj.bbox.y,
                      obj.bbox.x + obj.bbox.width, obj.bbox.y + obj.bbox.height,
                      obj.bbox.x, obj.bbox.y + obj.bbox.height
                    ]}
                    closed
                    fill={getObjectColor(obj.type) + '40'}
                    stroke={getObjectColor(obj.type)}
                    strokeWidth={2}
                    dash={obj.aiGenerated && obj.confidence && obj.confidence < confidenceThreshold ? [3, 3] : []}
                  />
                  <Text
                    x={obj.bbox.x}
                    y={obj.bbox.y - 15}
                    text={`${obj.type} ${obj.confidence ? `(${Math.round(obj.confidence)}%)` : ''}`}
                    fontSize={10}
                    fill={getObjectColor(obj.type)}
                    fontStyle={obj.aiGenerated ? 'italic' : 'normal'}
                  />
                  
                  {/* AI indicator for objects */}
                  {obj.aiGenerated && (
                    <Circle
                      x={obj.bbox.x + obj.bbox.width - 8}
                      y={obj.bbox.y + 8}
                      radius={6}
                      fill={obj.confidence && obj.confidence < confidenceThreshold ? '#F44336' : '#4CAF50'}
                      stroke="#fff"
                      strokeWidth={1}
                    />
                  )}
                </Group>
              ))}
            </Layer>
          )}

          {/* AI Confidence Visualization Layer */}
          {layerVisibility.aiConfidence && showAiConfidence && (
            <Layer>
              <ConfidenceVisualization
                rooms={visibleRooms}
                objects={objects}
                confidenceThreshold={confidenceThreshold}
                opacity={aiOverlayOpacity}
                showLabels={mode === 'ai-review'}
              />
              
              {/* Confidence Legend */}
              {showConfidenceLegend && (
                <ConfidenceLegend
                  confidenceThreshold={confidenceThreshold}
                  position={{ x: width - 220, y: 20 }}
                />
              )}
            </Layer>
          )}

          {/* Measurements Layer */}
          {layerVisibility.measurements && mode === 'measure' && (
            <Layer>
              {measurementPoints.length === 2 && (
                <Group>
                  <Line
                    points={[measurementPoints[0].x, measurementPoints[0].y, measurementPoints[1].x, measurementPoints[1].y]}
                    stroke="#ff6b6b"
                    strokeWidth={2}
                    dash={[5, 5]}
                  />
                  <Text
                    x={(measurementPoints[0].x + measurementPoints[1].x) / 2}
                    y={(measurementPoints[0].y + measurementPoints[1].y) / 2 - 10}
                    text={`${(Math.sqrt(
                      Math.pow(measurementPoints[1].x - measurementPoints[0].x, 2) + 
                      Math.pow(measurementPoints[1].y - measurementPoints[0].y, 2)
                    ) * 0.1).toFixed(2)} m`}
                    fontSize={12}
                    fill="#ff6b6b"
                  />
                </Group>
              )}
            </Layer>
          )}
        </Stage>
      </div>

      {/* Right Panel - Properties */}
      <div style={{ width: '320px' }}>
        <PropertyPanel
          selectedRoom={selectedRoom}
          onRoomUpdate={handleRoomUpdateWithSave}
          onRoomDelete={handleRoomDelete}
          readOnly={readOnly}
        />
        
        {/* Status indicators */}
        {(saving || apiLoading) && (
          <div className="mt-2 p-2 bg-light rounded text-center">
            <div className="spinner-border spinner-border-sm me-2" role="status"></div>
            <small className="text-muted">
              {saving ? 'Saving changes...' : 'Loading...'}
            </small>
          </div>
        )}
        
        {lastSaved && (
          <div className="mt-2 p-2 bg-success bg-opacity-10 rounded text-center">
            <small className="text-success">
              ✓ Saved at {lastSaved.toLocaleTimeString()}
            </small>
          </div>
        )}
        
        {apiError && (
          <div className="mt-2 p-2 bg-danger bg-opacity-10 rounded text-center">
            <small className="text-danger">
              ⚠ {apiError}
            </small>
          </div>
        )}
      </div>
    </div>
  );
};

// Utility functions
function getRoomTypeColor(type: string): string {
  const colors: Record<string, string> = {
    LIVING_ROOM: '#4CAF50',
    BEDROOM: '#2196F3',
    KITCHEN: '#FF9800',
    BATHROOM: '#9C27B0',
    HALLWAY: '#607D8B',
    OFFICE: '#795548',
    DINING_ROOM: '#E91E63',
    UTILITY: '#009688',
    GARAGE: '#455A64',
    BALCONY: '#8BC34A',
    STORAGE: '#90A4AE',
    OTHER: '#795548'
  };
  return colors[type] || colors.OTHER;
}

function getObjectColor(type: 'door' | 'window' | 'fixture' | 'stairs' | 'elevator'): string {
  const colors = {
    door: '#8BC34A',
    window: '#2196F3',
    fixture: '#FF5722',
    stairs: '#9C27B0',
    elevator: '#607D8B'
  };
  return colors[type] || '#FF5722';
}

function calculatePolygonArea(points: Vector2d[]): number {
  if (points.length < 3) return 0;
  
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area / 2) * 0.01; // Convert to approximate square meters
}

function getCentroid(points: Vector2d[]): Vector2d {
  const sum = points.reduce((acc, point) => ({
    x: acc.x + point.x,
    y: acc.y + point.y
  }), { x: 0, y: 0 });

  return {
    x: sum.x / points.length,
    y: sum.y / points.length
  };
}

export default EnhancedFloorPlanEditor;