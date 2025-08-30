'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { RoomDetection, ObjectDetection, useAIWebSocket } from '../../hooks/useAIWebSocket';

// Types for canvas interactions
interface Point {
  x: number;
  y: number;
}

interface RoomBoundary {
  id: string;
  points: Point[];
  color: string;
  isSelected: boolean;
  isEditing: boolean;
}

interface CanvasObject {
  id: string;
  type: string;
  bbox: { x: number; y: number; width: number; height: number };
  color: string;
  isSelected: boolean;
}

interface MeasurementLine {
  id: string;
  roomId: string;
  start: Point;
  end: Point;
  length: number; // in meters
  label: string;
}

// Props interface
interface FloorPlanCanvasProps {
  documentId: string;
  projectId?: string;
  backgroundImageUrl?: string;
  initialRooms?: RoomDetection[];
  initialObjects?: ObjectDetection[];
  onRoomBoundariesChange?: (roomId: string, boundaries: Point[]) => void;
  onMeasurementChange?: (roomId: string, measurements: Record<string, number>) => void;
  className?: string;
}

export const FloorPlanCanvas: React.FC<FloorPlanCanvasProps> = ({
  documentId,
  projectId,
  backgroundImageUrl,
  initialRooms = [],
  initialObjects = [],
  onRoomBoundariesChange,
  onMeasurementChange,
  className = ''
}) => {
  // Canvas refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundImageRef = useRef<HTMLImageElement>(null);
  
  // WebSocket connection
  const {
    isConnected,
    roomDetections,
    objectDetections,
    processingProgress,
    subscribe,
    sendRoomBoundaryEdit,
    sendMeasurementUpdate
  } = useAIWebSocket();

  // Component state
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isDrawingMeasurement, setIsDrawingMeasurement] = useState(false);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [measurements, setMeasurements] = useState<MeasurementLine[]>([]);
  const [backgroundImageLoaded, setBackgroundImageLoaded] = useState(false);

  // Room type colors
  const roomColors = useMemo(() => ({
    'LIVING_ROOM': '#4CAF50',
    'BEDROOM': '#2196F3',
    'KITCHEN': '#FF9800',
    'BATHROOM': '#9C27B0',
    'HALLWAY': '#607D8B',
    'OTHER': '#795548',
    'living_room': '#4CAF50',
    'bedroom': '#2196F3',
    'kitchen': '#FF9800',
    'bathroom': '#9C27B0',
    'hallway': '#607D8B',
    'corridor': '#607D8B',
    'dining_room': '#FF5722',
    'office': '#3F51B5'
  }), []);

  // Object type colors
  const objectColors = useMemo(() => ({
    'door': '#FF6B6B',
    'window': '#4ECDC4',
    'fixture': '#45B7D1',
    'stairs': '#96CEB4',
    'elevator': '#FFEAA7'
  }), []);

  // Subscribe to WebSocket updates on mount
  useEffect(() => {
    if (documentId) {
      subscribe(documentId, projectId);
    }
  }, [documentId, projectId, subscribe]);

  // Combine initial rooms with WebSocket updates
  const currentRooms = useMemo(() => {
    return roomDetections.length > 0 ? roomDetections : initialRooms;
  }, [roomDetections, initialRooms]);

  // Combine initial objects with WebSocket updates
  const currentObjects = useMemo(() => {
    return objectDetections.length > 0 ? objectDetections : initialObjects;
  }, [objectDetections, initialObjects]);

  // Convert rooms to canvas boundaries
  const roomBoundaries = useMemo<RoomBoundary[]>(() => {
    return currentRooms.map(room => ({
      id: room.id,
      points: room.boundaries || [],
      color: roomColors[room.type as keyof typeof roomColors] || roomColors.OTHER,
      isSelected: selectedRoomId === room.id,
      isEditing: editingRoomId === room.id
    }));
  }, [currentRooms, roomColors, selectedRoomId, editingRoomId]);

  // Convert objects to canvas objects
  const canvasObjects = useMemo<CanvasObject[]>(() => {
    return currentObjects.map(obj => ({
      id: obj.id,
      type: obj.type,
      bbox: obj.bbox,
      color: objectColors[obj.type as keyof typeof objectColors] || '#999',
      isSelected: selectedObjectId === obj.id
    }));
  }, [currentObjects, objectColors, selectedObjectId]);

  // Load background image
  useEffect(() => {
    if (backgroundImageUrl && backgroundImageRef.current) {
      const img = backgroundImageRef.current;
      img.onload = () => {
        setBackgroundImageLoaded(true);
        // Adjust canvas size to match image
        const aspectRatio = img.naturalWidth / img.naturalHeight;
        const maxWidth = 800;
        const maxHeight = 600;
        
        let newWidth = maxWidth;
        let newHeight = maxWidth / aspectRatio;
        
        if (newHeight > maxHeight) {
          newHeight = maxHeight;
          newWidth = maxHeight * aspectRatio;
        }
        
        setCanvasSize({ width: newWidth, height: newHeight });
      };
      img.src = backgroundImageUrl;
    }
  }, [backgroundImageUrl]);

  // Canvas drawing function
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Apply transformations
    ctx.save();
    ctx.translate(offset.x, offset.y);
    ctx.scale(scale, scale);

    // Draw background image
    if (backgroundImageLoaded && backgroundImageRef.current) {
      ctx.drawImage(
        backgroundImageRef.current,
        0, 0,
        canvasSize.width, canvasSize.height
      );
    }

    // Draw room boundaries
    roomBoundaries.forEach(room => {
      if (room.points.length < 3) return;

      ctx.beginPath();
      ctx.moveTo(room.points[0].x, room.points[0].y);
      
      for (let i = 1; i < room.points.length; i++) {
        ctx.lineTo(room.points[i].x, room.points[i].y);
      }
      
      ctx.closePath();

      // Fill with semi-transparent color
      ctx.fillStyle = room.color + (room.isSelected ? '40' : '20');
      ctx.fill();

      // Draw border
      ctx.strokeStyle = room.color + (room.isSelected ? 'FF' : 'AA');
      ctx.lineWidth = room.isSelected ? 3 : 2;
      ctx.stroke();

      // Draw control points if editing
      if (room.isEditing) {
        room.points.forEach(point => {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 6 / scale, 0, 2 * Math.PI);
          ctx.fillStyle = '#FF0000';
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2 / scale;
          ctx.stroke();
        });
      }
    });

    // Draw objects
    canvasObjects.forEach(obj => {
      const { x, y, width, height } = obj.bbox;
      
      ctx.fillStyle = obj.color + (obj.isSelected ? '80' : '60');
      ctx.fillRect(x, y, width, height);
      
      ctx.strokeStyle = obj.color;
      ctx.lineWidth = obj.isSelected ? 3 : 2;
      ctx.strokeRect(x, y, width, height);

      // Draw object type label
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `${12 / scale}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(
        obj.type,
        x + width / 2,
        y + height / 2 + 4 / scale
      );
    });

    // Draw measurements
    measurements.forEach(measurement => {
      ctx.beginPath();
      ctx.moveTo(measurement.start.x, measurement.start.y);
      ctx.lineTo(measurement.end.x, measurement.end.y);
      ctx.strokeStyle = '#FF4444';
      ctx.lineWidth = 2 / scale;
      ctx.stroke();

      // Draw measurement points
      [measurement.start, measurement.end].forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 4 / scale, 0, 2 * Math.PI);
        ctx.fillStyle = '#FF4444';
        ctx.fill();
      });

      // Draw measurement label
      const midX = (measurement.start.x + measurement.end.x) / 2;
      const midY = (measurement.start.y + measurement.end.y) / 2;
      
      ctx.fillStyle = '#000000';
      ctx.font = `${14 / scale}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${measurement.length.toFixed(2)}m`,
        midX,
        midY - 10 / scale
      );
    });

    // Draw processing progress overlay
    if (processingProgress) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);
      
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '24px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Processing: ${processingProgress.stage}`,
        canvasSize.width / 2,
        canvasSize.height / 2
      );
      
      if (processingProgress.percentage !== undefined) {
        ctx.fillText(
          `${processingProgress.percentage}%`,
          canvasSize.width / 2,
          canvasSize.height / 2 + 40
        );
      }
    }

    ctx.restore();
  }, [
    canvasSize,
    scale,
    offset,
    backgroundImageLoaded,
    roomBoundaries,
    canvasObjects,
    measurements,
    processingProgress
  ]);

  // Redraw when dependencies change
  useEffect(() => {
    draw();
  }, [draw]);

  // Handle canvas resize
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = canvasSize.width;
    canvas.height = canvasSize.height;
    draw();
  }, [canvasSize, draw]);

  // Convert screen coordinates to canvas coordinates
  const screenToCanvas = useCallback((screenX: number, screenY: number): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const x = (screenX - rect.left - offset.x) / scale;
    const y = (screenY - rect.top - offset.y) / scale;
    
    return { x, y };
  }, [scale, offset]);

  // Handle mouse down
  const handleMouseDown = useCallback((event: React.MouseEvent<HTMLCanvasElement>) => {
    const point = screenToCanvas(event.clientX, event.clientY);
    
    // Check if clicking on a room control point (for editing)
    if (editingRoomId) {
      const room = roomBoundaries.find(r => r.id === editingRoomId);
      if (room) {
        const controlPointIndex = room.points.findIndex(p => 
          Math.abs(p.x - point.x) < 10 / scale && Math.abs(p.y - point.y) < 10 / scale
        );
        
        if (controlPointIndex !== -1) {
          // Start dragging control point
          setIsDragging(true);
          setDragStart({ x: point.x, y: point.y });
          return;
        }
      }
    }

    // Check if clicking on a room
    const clickedRoom = roomBoundaries.find(room => {
      // Simple point-in-polygon test
      const points = room.points;
      if (points.length < 3) return false;
      
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        if (((points[i].y > point.y) !== (points[j].y > point.y)) &&
            (point.x < (points[j].x - points[i].x) * (point.y - points[i].y) / (points[j].y - points[i].y) + points[i].x)) {
          inside = !inside;
        }
      }
      return inside;
    });

    if (clickedRoom) {
      setSelectedRoomId(clickedRoom.id);
      setSelectedObjectId(null);
      return;
    }

    // Check if clicking on an object
    const clickedObject = canvasObjects.find(obj => {
      const { x, y, width, height } = obj.bbox;
      return point.x >= x && point.x <= x + width &&
             point.y >= y && point.y <= y + height;
    });

    if (clickedObject) {
      setSelectedObjectId(clickedObject.id);
      setSelectedRoomId(null);
      return;
    }

    // Start panning
    setIsDragging(true);
    setDragStart(point);
    setSelectedRoomId(null);
    setSelectedObjectId(null);
  }, [screenToCanvas, editingRoomId, roomBoundaries, canvasObjects, scale]);

  // Handle mouse move
  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragStart) return;

    const point = screenToCanvas(event.clientX, event.clientY);

    if (editingRoomId) {
      // Handle control point dragging
      const room = roomBoundaries.find(r => r.id === editingRoomId);
      if (room) {
        const controlPointIndex = room.points.findIndex(p => 
          Math.abs(p.x - dragStart.x) < 10 / scale && Math.abs(p.y - dragStart.y) < 10 / scale
        );
        
        if (controlPointIndex !== -1) {
          const newPoints = [...room.points];
          newPoints[controlPointIndex] = point;
          
          // Update room boundaries locally
          setEditingRoomId(editingRoomId);
          
          // Send update via WebSocket
          sendRoomBoundaryEdit(documentId, editingRoomId, newPoints);
          
          // Trigger callback
          onRoomBoundariesChange?.(editingRoomId, newPoints);
          
          setDragStart(point);
          return;
        }
      }
    }

    // Handle panning
    const deltaX = (point.x - dragStart.x) * scale;
    const deltaY = (point.y - dragStart.y) * scale;
    
    setOffset(prev => ({
      x: prev.x + deltaX,
      y: prev.y + deltaY
    }));

    setDragStart(point);
  }, [isDragging, dragStart, screenToCanvas, editingRoomId, roomBoundaries, scale, documentId, sendRoomBoundaryEdit, onRoomBoundariesChange]);

  // Handle mouse up
  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
    setDragStart(null);
  }, []);

  // Handle mouse wheel for zooming
  const handleWheel = useCallback((event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    
    const zoomFactor = event.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.max(0.1, Math.min(5, scale * zoomFactor));
    
    // Zoom towards mouse position
    const point = screenToCanvas(event.clientX, event.clientY);
    const deltaX = (point.x * scale - point.x * newScale);
    const deltaY = (point.y * scale - point.y * newScale);
    
    setScale(newScale);
    setOffset(prev => ({
      x: prev.x + deltaX,
      y: prev.y + deltaY
    }));
  }, [scale, screenToCanvas]);

  // Toggle room editing mode
  const toggleRoomEditing = useCallback((roomId: string) => {
    setEditingRoomId(prev => prev === roomId ? null : roomId);
  }, []);

  // Add measurement
  const addMeasurement = useCallback((start: Point, end: Point, roomId: string) => {
    const length = Math.sqrt(
      Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2)
    ) * 0.01; // Convert pixels to meters (rough conversion)

    const newMeasurement: MeasurementLine = {
      id: `measurement_${Date.now()}`,
      roomId,
      start,
      end,
      length,
      label: `${length.toFixed(2)}m`
    };

    setMeasurements(prev => [...prev, newMeasurement]);
    
    // Send measurement update
    const measurements = { [newMeasurement.label]: length };
    sendMeasurementUpdate(documentId, roomId, measurements);
    onMeasurementChange?.(roomId, measurements);
  }, [documentId, sendMeasurementUpdate, onMeasurementChange]);

  return (
    <div className={`floor-plan-canvas ${className}`}>
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        width={canvasSize.width}
        height={canvasSize.height}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        className="border border-gray-300 cursor-grab active:cursor-grabbing"
        style={{ 
          width: `${canvasSize.width}px`,
          height: `${canvasSize.height}px`
        }}
      />

      {/* Hidden background image */}
      {backgroundImageUrl && (
        <img
          ref={backgroundImageRef}
          src={backgroundImageUrl}
          alt="Floor plan background"
          className="hidden"
          crossOrigin="anonymous"
        />
      )}

      {/* Controls */}
      <div className="flex flex-wrap gap-2 mt-4">
        <button
          onClick={() => setScale(1)}
          className="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Reset Zoom
        </button>
        
        <button
          onClick={() => setOffset({ x: 0, y: 0 })}
          className="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Center
        </button>

        {selectedRoomId && (
          <button
            onClick={() => toggleRoomEditing(selectedRoomId)}
            className={`px-3 py-1 rounded ${
              editingRoomId === selectedRoomId 
                ? 'bg-red-500 hover:bg-red-600' 
                : 'bg-green-500 hover:bg-green-600'
            } text-white`}
          >
            {editingRoomId === selectedRoomId ? 'Stop Editing' : 'Edit Room'}
          </button>
        )}

        <div className="flex items-center gap-2">
          <span className="text-sm">WebSocket:</span>
          <div className={`w-3 h-3 rounded-full ${
            isConnected ? 'bg-green-500' : 'bg-red-500'
          }`} />
          <span className="text-sm">
            {isConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
      </div>

      {/* Room info panel */}
      {selectedRoomId && (
        <div className="mt-4 p-4 border border-gray-300 rounded">
          <h3 className="font-bold mb-2">Room Information</h3>
          {(() => {
            const room = currentRooms.find(r => r.id === selectedRoomId);
            if (!room) return null;
            
            return (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>Type: {room.type}</div>
                <div>Area: {room.area_m2.toFixed(2)} m²</div>
                <div>Confidence: {(room.confidence * 100).toFixed(1)}%</div>
                <div>Page: {room.page}</div>
                {room.floorType && (
                  <>
                    <div>Floor: {room.floorType.type}</div>
                    <div>Floor Confidence: {(room.floorType.confidence * 100).toFixed(1)}%</div>
                  </>
                )}
                <div>Doors: {room.objectCounts.doors}</div>
                <div>Windows: {room.objectCounts.windows}</div>
                <div>Fixtures: {room.objectCounts.fixtures}</div>
                <div>Review Required: {room.requiresReview ? 'Yes' : 'No'}</div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};