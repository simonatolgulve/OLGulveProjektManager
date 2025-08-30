'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Stage, Layer, Image as KonvaImage, Line, Circle, Group, Text } from 'react-konva';
import { KonvaEventObject } from 'konva/lib/Node';
import { Vector2d } from 'konva/lib/types';
import Konva from 'konva';
import { ToolPanel } from './ToolPanel';
import { PropertyPanel } from './PropertyPanel';
import { LayerPanel } from './LayerPanel';
import { RoomData as BaseRoomData, DetectedObject as BaseDetectedObject, RoomType, Point } from './types';

// Extend the base types to work with Konva's Vector2d
export interface RoomData extends Omit<BaseRoomData, 'points' | 'type'> {
  points: Vector2d[];
  type: RoomType | string; // Allow string for backward compatibility
}

export interface DetectedObject extends BaseDetectedObject {}

export interface FloorPlanEditorProps {
  documentId: string;
  rooms: RoomData[];
  objects?: DetectedObject[];
  backgroundImageUrl?: string;
  onRoomsUpdate?: (rooms: RoomData[]) => void;
  onObjectsUpdate?: (objects: DetectedObject[]) => void;
  readOnly?: boolean;
  width?: number;
  height?: number;
}

// Editor modes
type EditorMode = 'select' | 'draw' | 'edit' | 'delete' | 'measure' | 'split' | 'merge' | 'ai-review';

// Command pattern for undo/redo
interface Command {
  execute(): void;
  undo(): void;
  description: string;
}

// Background Image Component
const BackgroundImage: React.FC<{ src: string; stageRef: React.RefObject<Konva.Stage | null> }> = ({ 
  src, 
  stageRef 
}) => {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImage(img);
      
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
    img.src = src;

    return () => {
      img.onload = null;
    };
  }, [src, stageRef]);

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

// Room Component with drag handles
const Room: React.FC<{
  room: RoomData;
  isSelected: boolean;
  isEditMode: boolean;
  onUpdate: (room: RoomData) => void;
  onClick: () => void;
  snapToGrid: boolean;
  gridSize: number;
}> = ({ room, isSelected, isEditMode, onUpdate, onClick, snapToGrid, gridSize }) => {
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

  const handleVertexDrag = useCallback((index: number, newPos: Vector2d) => {
    const snappedPos = snapPosition(newPos);
    const newPoints = [...room.points];
    newPoints[index] = snappedPos;
    
    const updatedRoom = {
      ...room,
      points: newPoints,
      area: calculatePolygonArea(newPoints)
    };
    
    onUpdate(updatedRoom);
  }, [room, onUpdate, snapPosition]);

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
      points: newPoints
    });
    
    setIsDragging(false);
  }, [room, onUpdate, snapPosition]);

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
        stroke={isSelected ? '#007bff' : roomColor}
        strokeWidth={isSelected ? 3 : 2}
        listening={!isEditMode}
      />
      
      {/* Room label */}
      <Text
        x={getCentroid(room.points).x - 20}
        y={getCentroid(room.points).y - 10}
        text={room.name}
        fontSize={12}
        fill="#000"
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
                area: calculatePolygonArea(newPoints)
              });
            }}
          />
        );
      })}
    </Group>
  );
};

// Measurement Tool Component
const MeasurementTool: React.FC<{
  points: Vector2d[];
  onComplete: (distance: number) => void;
}> = ({ points, onComplete }) => {
  useEffect(() => {
    if (points.length === 2) {
      const distance = Math.sqrt(
        Math.pow(points[1].x - points[0].x, 2) + 
        Math.pow(points[1].y - points[0].y, 2)
      );
      onComplete(distance * 0.1); // Convert pixels to approximate meters
    }
  }, [points, onComplete]);

  if (points.length < 2) return null;

  const distance = Math.sqrt(
    Math.pow(points[1].x - points[0].x, 2) + 
    Math.pow(points[1].y - points[0].y, 2)
  ) * 0.1; // Convert to meters

  return (
    <Group>
      <Line
        points={[points[0].x, points[0].y, points[1].x, points[1].y]}
        stroke="#ff6b6b"
        strokeWidth={2}
        dash={[5, 5]}
      />
      <Text
        x={(points[0].x + points[1].x) / 2}
        y={(points[0].y + points[1].y) / 2 - 10}
        text={`${distance.toFixed(2)} m`}
        fontSize={12}
        fill="#ff6b6b"
      />
    </Group>
  );
};

// Main FloorPlanEditor component
const FloorPlanEditor: React.FC<FloorPlanEditorProps> = ({
  documentId,
  rooms = [],
  objects = [],
  backgroundImageUrl,
  onRoomsUpdate,
  onObjectsUpdate,
  readOnly = false,
  width = 1200,
  height = 800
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
  const [layerVisibility, setLayerVisibility] = useState({
    background: true,
    rooms: true,
    objects: true,
    measurements: true
  });

  // Command history for undo/redo
  const [commandHistory, setCommandHistory] = useState<Command[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Command execution
  const executeCommand = useCallback((command: Command) => {
    // Remove any commands after current index (when branching history)
    const newHistory = commandHistory.slice(0, historyIndex + 1);
    
    // Add new command
    newHistory.push(command);
    
    // Limit history size
    if (newHistory.length > 50) {
      newHistory.shift();
    }
    
    // Execute command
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
        // Check if clicked on empty area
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
      points: drawingPoints
    };

    const addRoomCommand: Command = {
      execute: () => {
        const updatedRooms = [...rooms, newRoom];
        onRoomsUpdate?.(updatedRooms);
      },
      undo: () => {
        const updatedRooms = rooms.filter(r => r.id !== newRoom.id);
        onRoomsUpdate?.(updatedRooms);
      },
      description: 'Add room'
    };

    executeCommand(addRoomCommand);

    setDrawingPoints([]);
    setIsDrawing(false);
    setMode('select');
  }, [drawingPoints, rooms, onRoomsUpdate, executeCommand]);

  // Cancel drawing
  const cancelDrawing = useCallback(() => {
    setDrawingPoints([]);
    setIsDrawing(false);
    setMode('select');
  }, []);

  // Handle room updates
  const handleRoomUpdate = useCallback((updatedRoom: BaseRoomData | RoomData) => {
    const oldRoom = rooms.find(r => r.id === updatedRoom.id);
    if (!oldRoom) return;

    // Convert BaseRoomData to our local RoomData format
    const convertedRoom: RoomData = {
      ...updatedRoom,
      points: updatedRoom.points.map(p => ({ x: p.x, y: p.y } as Vector2d)),
      type: updatedRoom.type
    };

    const modifyRoomCommand: Command = {
      execute: () => {
        const updatedRooms = rooms.map(room => 
          room.id === convertedRoom.id ? convertedRoom : room
        );
        onRoomsUpdate?.(updatedRooms);
      },
      undo: () => {
        const restoredRooms = rooms.map(room => 
          room.id === oldRoom.id ? oldRoom : room
        );
        onRoomsUpdate?.(restoredRooms);
      },
      description: 'Modify room'
    };

    executeCommand(modifyRoomCommand);
  }, [rooms, onRoomsUpdate, executeCommand]);

  // Handle room deletion
  const handleRoomDelete = useCallback(() => {
    if (!selectedRoomId) return;
    
    const roomToDelete = rooms.find(r => r.id === selectedRoomId);
    if (!roomToDelete) return;

    if (confirm(`Are you sure you want to delete "${roomToDelete.name}"?`)) {
      const deleteRoomCommand: Command = {
        execute: () => {
          const updatedRooms = rooms.filter(r => r.id !== selectedRoomId);
          onRoomsUpdate?.(updatedRooms);
        },
        undo: () => {
          const restoredRooms = [...rooms, roomToDelete];
          onRoomsUpdate?.(restoredRooms);
        },
        description: 'Delete room'
      };

      executeCommand(deleteRoomCommand);
      setSelectedRoomId(null);
    }
  }, [selectedRoomId, rooms, onRoomsUpdate, executeCommand]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (readOnly) return;

      // Prevent default for our shortcuts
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

  return (
    <div className="floor-plan-editor-container" style={{ display: 'flex', gap: '20px' }}>
      {/* Left Panel - Tools */}
      <div style={{ width: '250px' }}>
        <ToolPanel
          mode={mode}
          onModeChange={(newMode) => setMode(newMode)}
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
          visibility={layerVisibility}
          onVisibilityChange={setLayerVisibility}
        />
      </div>

      {/* Center - Canvas */}
      <div style={{ flex: 1 }}>
        <Stage
          ref={stageRef}
          width={width}
          height={height}
          onClick={handleStageClick}
          style={{ border: '1px solid #ccc' }}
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
              {rooms.map(room => (
                <Room
                  key={room.id}
                  room={room}
                  isSelected={selectedRoomId === room.id}
                  isEditMode={mode === 'edit'}
                  onUpdate={handleRoomUpdate}
                  onClick={() => setSelectedRoomId(room.id)}
                  snapToGrid={snapToGrid}
                  gridSize={gridSize}
                />
              ))}

              {/* Drawing preview */}
              {isDrawing && drawingPoints.length > 0 && (
                <Group>
                  {/* Current drawing line */}
                  {drawingPoints.length > 1 && (
                    <Line
                      points={drawingPoints.flatMap(p => [p.x, p.y])}
                      stroke="#007bff"
                      strokeWidth={2}
                      dash={[5, 5]}
                    />
                  )}
                  
                  {/* Drawing points */}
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
                  />
                  <Text
                    x={obj.bbox.x}
                    y={obj.bbox.y - 15}
                    text={`${obj.type} (${Math.round(obj.confidence || 0)}%)`}
                    fontSize={10}
                    fill={getObjectColor(obj.type)}
                  />
                </Group>
              ))}
            </Layer>
          )}

          {/* Measurements Layer */}
          {layerVisibility.measurements && mode === 'measure' && (
            <Layer>
              <MeasurementTool
                points={measurementPoints}
                onComplete={(distance) => {
                  console.log(`Measured distance: ${distance.toFixed(2)} m`);
                }}
              />
            </Layer>
          )}
        </Stage>
      </div>

      {/* Right Panel - Properties */}
      <div style={{ width: '300px' }}>
        <PropertyPanel
          selectedRoom={selectedRoom ? {
            ...selectedRoom,
            type: selectedRoom.type as RoomType,
            points: selectedRoom.points.map(p => ({ x: p.x, y: p.y }))
          } as BaseRoomData : null}
          onRoomUpdate={handleRoomUpdate}
          onRoomDelete={handleRoomDelete}
          readOnly={readOnly}
        />
      </div>
    </div>
  );
};

// Utility functions
function getRoomTypeColor(type: RoomType | string): string {
  const colors: Record<string, string> = {
    LIVING_ROOM: '#4CAF50',
    BEDROOM: '#2196F3',
    KITCHEN: '#FF9800',
    BATHROOM: '#9C27B0',
    HALLWAY: '#607D8B',
    DINING_ROOM: '#E91E63',
    OFFICE: '#795548',
    UTILITY: '#009688',
    GARAGE: '#455A64',
    BALCONY: '#8BC34A',
    STORAGE: '#90A4AE',
    OTHER: '#9E9E9E'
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

export default FloorPlanEditor;