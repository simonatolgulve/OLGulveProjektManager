'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as fabric from 'fabric';
import { Button, ButtonGroup, Card, Form, Row, Col, Badge, Modal } from 'react-bootstrap';

// Types for room data
interface RoomData {
  id: string;
  name: string;
  type: string;
  area: number;
  points: { x: number; y: number }[];
  confidence?: number;
}

interface DetectedObject {
  id: string;
  type: 'door' | 'window' | 'fixture';
  bbox: { x: number; y: number; width: number; height: number };
  confidence?: number;
}

interface FloorPlanEditorProps {
  /** Document ID for loading background image */
  documentId: string;
  /** Existing rooms data */
  rooms: RoomData[];
  /** Detected objects (doors, windows) */
  objects?: DetectedObject[];
  /** Background image URL */
  backgroundImageUrl?: string;
  /** Callback when rooms are updated */
  onRoomsUpdate?: (rooms: RoomData[]) => void;
  /** Callback when objects are updated */
  onObjectsUpdate?: (objects: DetectedObject[]) => void;
  /** Whether the editor is read-only */
  readOnly?: boolean;
  /** Canvas dimensions */
  width?: number;
  height?: number;
}

interface UndoRedoState {
  canvasState: string;
  rooms: RoomData[];
  timestamp: number;
}

export const FloorPlanEditor: React.FC<FloorPlanEditorProps> = ({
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvas, setCanvas] = useState<fabric.Canvas | null>(null);
  const [mode, setMode] = useState<'select' | 'draw' | 'delete'>('select');
  const [selectedObject, setSelectedObject] = useState<fabric.Object | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<{ x: number; y: number }[]>([]);
  const [showPropertiesModal, setShowPropertiesModal] = useState(false);
  const [roomProperties, setRoomProperties] = useState({ name: '', type: 'OTHER' });
  
  // Undo/Redo functionality
  const [history, setHistory] = useState<UndoRedoState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  
  // Debounce timer for API updates
  const updateTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  // Room type configuration
  const roomTypes = {
    LIVING_ROOM: { label: 'Stue', color: '#4CAF50' },
    BEDROOM: { label: 'Soveværelse', color: '#2196F3' },
    KITCHEN: { label: 'Køkken', color: '#FF9800' },
    BATHROOM: { label: 'Badeværelse', color: '#9C27B0' },
    HALLWAY: { label: 'Gang', color: '#607D8B' },
    OTHER: { label: 'Andet', color: '#795548' }
  };

  // Initialize Fabric.js canvas
  useEffect(() => {
    if (!canvasRef.current) return;

    const fabricCanvas = new fabric.Canvas(canvasRef.current, {
      width,
      height,
      selection: !readOnly,
      interactive: !readOnly,
    });

    // Load background image
    if (backgroundImageUrl) {
      fabric.Image.fromURL(backgroundImageUrl, {} as any, (img: any) => {
        if (!img) return;
        
        // Scale image to fit canvas while maintaining aspect ratio
        const scale = Math.min(width / img.width!, height / img.height!);
        img.scale(scale);
        img.set({
          left: (width - img.width! * scale) / 2,
          top: (height - img.height! * scale) / 2,
          selectable: false,
          evented: false,
        });
        
        fabricCanvas.backgroundImage = img;
        fabricCanvas.renderAll();
      });
    }

    // Load existing rooms
    rooms.forEach(room => {
      const polygon = createRoomPolygon(room);
      fabricCanvas.add(polygon);
    });

    // Load existing objects
    objects.forEach(obj => {
      const objectRect = createObjectMarker(obj);
      fabricCanvas.add(objectRect);
    });

    // Event listeners
    fabricCanvas.on('object:modified', handleObjectModified);
    fabricCanvas.on('selection:created', handleSelectionCreated);
    fabricCanvas.on('selection:cleared', handleSelectionCleared);
    fabricCanvas.on('mouse:down', handleMouseDown);
    fabricCanvas.on('mouse:move', handleMouseMove);

    setCanvas(fabricCanvas);
    saveState(fabricCanvas, rooms);

    return () => {
      fabricCanvas.dispose();
    };
  }, [documentId, backgroundImageUrl, width, height]);

  // Create room polygon from room data
  const createRoomPolygon = useCallback((room: RoomData): fabric.Polygon => {
    const roomConfig = roomTypes[room.type as keyof typeof roomTypes] || roomTypes.OTHER;
    
    const polygon = new fabric.Polygon(room.points, {
      fill: roomConfig.color + '40',
      stroke: roomConfig.color,
      strokeWidth: 2,
      selectable: !readOnly,
      hasControls: !readOnly,
      hasBorders: !readOnly,
      transparentCorners: false,
      cornerColor: roomConfig.color,
      cornerSize: 8,
      cornerStyle: 'circle',
      hoverCursor: readOnly ? 'default' : 'move',
      moveCursor: readOnly ? 'default' : 'move',
    });

    // Store room data in the fabric object
    polygon.set('roomData', room);
    polygon.set('objectType', 'room');

    return polygon;
  }, [readOnly]);

  // Create object marker (door, window, etc.)
  const createObjectMarker = useCallback((obj: DetectedObject): fabric.Rect => {
    const colors = {
      door: '#8BC34A',
      window: '#2196F3',
      fixture: '#FF5722'
    };

    const rect = new fabric.Rect({
      left: obj.bbox.x,
      top: obj.bbox.y,
      width: obj.bbox.width,
      height: obj.bbox.height,
      fill: colors[obj.type] + '60',
      stroke: colors[obj.type],
      strokeWidth: 2,
      selectable: !readOnly,
      hasControls: false,
      hasBorders: !readOnly,
    });

    rect.set('objectData', obj);
    rect.set('objectType', 'detected');

    return rect;
  }, [readOnly]);

  // Handle object modifications
  const handleObjectModified = useCallback((options: any) => {
    if (!canvas || readOnly) return;

    const obj = options.target as fabric.Object;
    
    if (obj.get('objectType') === 'room') {
      const roomData = obj.get('roomData') as RoomData;
      
      if (obj instanceof fabric.Polygon) {
        // Calculate new area
        const points = obj.points!.map((point, index) => ({
          x: point.x + obj.left!,
          y: point.y + obj.top!
        }));
        
        const area = calculatePolygonArea(points);
        
        // Update room data
        const updatedRoom = {
          ...roomData,
          points,
          area
        };
        
        obj.set('roomData', updatedRoom);
        
        // Debounced API update
        debouncedUpdate();
      }
    }
    
    saveState(canvas, getCurrentRooms());
  }, [canvas, readOnly]);

  // Handle selection events
  const handleSelectionCreated = useCallback((options: any) => {
    const obj = options.selected?.[0];
    if (obj) {
      setSelectedObject(obj);
    }
  }, []);

  const handleSelectionCleared = useCallback(() => {
    setSelectedObject(null);
  }, []);

  // Mouse event handlers for drawing mode
  const handleMouseDown = useCallback((options: any) => {
    if (!canvas || mode !== 'draw' || readOnly) return;

    const pointer = canvas.getPointer(options.e);
    const newPoint = { x: pointer.x, y: pointer.y };
    
    if (isDrawing) {
      // Add point to current drawing
      setDrawingPoints(prev => [...prev, newPoint]);
      
      // Visual feedback for drawing
      const circle = new fabric.Circle({
        left: pointer.x - 3,
        top: pointer.y - 3,
        radius: 3,
        fill: '#FF5722',
        selectable: false,
        evented: false,
      });
      
      circle.set('isDrawingPoint', true);
      canvas.add(circle);
      
    } else {
      // Start new drawing
      setIsDrawing(true);
      setDrawingPoints([newPoint]);
      
      const circle = new fabric.Circle({
        left: pointer.x - 3,
        top: pointer.y - 3,
        radius: 3,
        fill: '#FF5722',
        selectable: false,
        evented: false,
      });
      
      circle.set('isDrawingPoint', true);
      canvas.add(circle);
    }
  }, [canvas, mode, isDrawing, readOnly]);

  const handleMouseMove = useCallback((options: any) => {
    if (!canvas || !isDrawing || mode !== 'draw') return;

    const pointer = canvas.getPointer(options.e);
    
    // Remove existing preview line
    const objects = canvas.getObjects();
    const previewLine = objects.find(obj => obj.get('isPreviewLine'));
    if (previewLine) {
      canvas.remove(previewLine);
    }
    
    // Draw preview line to current mouse position
    if (drawingPoints.length > 0) {
      const lastPoint = drawingPoints[drawingPoints.length - 1];
      const line = new fabric.Line([lastPoint.x, lastPoint.y, pointer.x, pointer.y], {
        stroke: '#FF5722',
        strokeWidth: 2,
        selectable: false,
        evented: false,
        strokeDashArray: [5, 5],
      });
      
      line.set('isPreviewLine', true);
      canvas.add(line);
    }
  }, [canvas, isDrawing, drawingPoints, mode]);

  // Finish drawing a room
  const finishDrawing = useCallback(() => {
    if (!canvas || drawingPoints.length < 3) return;

    // Clean up drawing artifacts
    const objects = canvas.getObjects();
    objects.forEach(obj => {
      if (obj.get('isDrawingPoint') || obj.get('isPreviewLine')) {
        canvas.remove(obj);
      }
    });

    // Show properties modal for the new room
    setRoomProperties({ name: '', type: 'OTHER' });
    setShowPropertiesModal(true);
    
    setIsDrawing(false);
  }, [canvas, drawingPoints]);

  // Cancel drawing
  const cancelDrawing = useCallback(() => {
    if (!canvas) return;

    // Clean up drawing artifacts
    const objects = canvas.getObjects();
    objects.forEach(obj => {
      if (obj.get('isDrawingPoint') || obj.get('isPreviewLine')) {
        canvas.remove(obj);
      }
    });

    setIsDrawing(false);
    setDrawingPoints([]);
    setMode('select');
  }, [canvas]);

  // Save new room
  const saveNewRoom = useCallback(() => {
    if (!canvas || drawingPoints.length < 3) return;

    const area = calculatePolygonArea(drawingPoints);
    const newRoom: RoomData = {
      id: `room_${Date.now()}`,
      name: roomProperties.name || `Room ${rooms.length + 1}`,
      type: roomProperties.type,
      area,
      points: drawingPoints
    };

    const polygon = createRoomPolygon(newRoom);
    canvas.add(polygon);

    setDrawingPoints([]);
    setIsDrawing(false);
    setShowPropertiesModal(false);
    setMode('select');
    
    // Update rooms
    const updatedRooms = [...rooms, newRoom];
    onRoomsUpdate?.(updatedRooms);
    
    saveState(canvas, updatedRooms);
  }, [canvas, drawingPoints, roomProperties, rooms, createRoomPolygon, onRoomsUpdate]);

  // Delete selected object
  const deleteSelected = useCallback(() => {
    if (!canvas || !selectedObject || readOnly) return;

    if (confirm('Er du sikker på at du vil slette dette element?')) {
      canvas.remove(selectedObject);
      setSelectedObject(null);
      
      const updatedRooms = getCurrentRooms();
      onRoomsUpdate?.(updatedRooms);
      
      saveState(canvas, updatedRooms);
    }
  }, [canvas, selectedObject, readOnly, onRoomsUpdate]);

  // Calculate polygon area
  const calculatePolygonArea = useCallback((points: { x: number; y: number }[]): number => {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area / 2) * 0.01; // Convert to m² (rough conversion)
  }, []);

  // Get current rooms from canvas
  const getCurrentRooms = useCallback((): RoomData[] => {
    if (!canvas) return [];
    
    return canvas.getObjects()
      .filter(obj => obj.get('objectType') === 'room')
      .map(obj => obj.get('roomData') as RoomData);
  }, [canvas]);

  // Save state for undo/redo
  const saveState = useCallback((canvas: fabric.Canvas, rooms: RoomData[]) => {
    const state: UndoRedoState = {
      canvasState: JSON.stringify(canvas.toObject(['roomData', 'objectData', 'objectType'])),
      rooms: [...rooms],
      timestamp: Date.now()
    };
    
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(state);
    
    // Limit history size
    if (newHistory.length > 20) {
      newHistory.shift();
    }
    
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  }, [history, historyIndex]);

  // Undo/Redo functionality
  const undo = useCallback(() => {
    if (!canvas || historyIndex <= 0) return;
    
    const prevState = history[historyIndex - 1];
    canvas.loadFromJSON(prevState.canvasState, () => {
      canvas.renderAll();
      onRoomsUpdate?.(prevState.rooms);
      setHistoryIndex(historyIndex - 1);
    });
  }, [canvas, history, historyIndex, onRoomsUpdate]);

  const redo = useCallback(() => {
    if (!canvas || historyIndex >= history.length - 1) return;
    
    const nextState = history[historyIndex + 1];
    canvas.loadFromJSON(nextState.canvasState, () => {
      canvas.renderAll();
      onRoomsUpdate?.(nextState.rooms);
      setHistoryIndex(historyIndex + 1);
    });
  }, [canvas, history, historyIndex, onRoomsUpdate]);

  // Debounced API update
  const debouncedUpdate = useCallback(() => {
    if (updateTimerRef.current) {
      clearTimeout(updateTimerRef.current);
    }
    
    updateTimerRef.current = setTimeout(() => {
      const updatedRooms = getCurrentRooms();
      onRoomsUpdate?.(updatedRooms);
    }, 500);
  }, [getCurrentRooms, onRoomsUpdate]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (readOnly) return;
      
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) {
              redo();
            } else {
              undo();
            }
            break;
          case 'y':
            e.preventDefault();
            redo();
            break;
        }
      }
      
      switch (e.key) {
        case 'Delete':
        case 'Backspace':
          if (selectedObject) {
            deleteSelected();
          }
          break;
        case 'Escape':
          if (isDrawing) {
            cancelDrawing();
          }
          break;
        case 'Enter':
          if (isDrawing) {
            finishDrawing();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedObject, isDrawing, deleteSelected, cancelDrawing, finishDrawing, undo, redo, readOnly]);

  return (
    <div className="floor-plan-editor">
      {/* Toolbar */}
      {!readOnly && (
        <Card className="mb-3">
          <Card.Body className="py-2">
            <Row className="align-items-center">
              <Col>
                <ButtonGroup size="sm">
                  <Button 
                    variant={mode === 'select' ? 'primary' : 'outline-primary'}
                    onClick={() => setMode('select')}
                    disabled={isDrawing}
                  >
                    👆 Vælg
                  </Button>
                  <Button 
                    variant={mode === 'draw' ? 'primary' : 'outline-primary'}
                    onClick={() => setMode('draw')}
                    disabled={isDrawing}
                  >
                    ✏️ Tegn rum
                  </Button>
                </ButtonGroup>
                
                <ButtonGroup size="sm" className="ms-2">
                  <Button 
                    variant="outline-danger"
                    onClick={deleteSelected}
                    disabled={!selectedObject || isDrawing}
                  >
                    🗑️ Slet
                  </Button>
                </ButtonGroup>
                
                <ButtonGroup size="sm" className="ms-2">
                  <Button 
                    variant="outline-secondary"
                    onClick={undo}
                    disabled={historyIndex <= 0 || isDrawing}
                  >
                    ↶ Fortryd
                  </Button>
                  <Button 
                    variant="outline-secondary"
                    onClick={redo}
                    disabled={historyIndex >= history.length - 1 || isDrawing}
                  >
                    ↷ Gendan
                  </Button>
                </ButtonGroup>
              </Col>
              
              <Col xs="auto">
                {isDrawing && (
                  <div className="d-flex gap-2">
                    <Badge bg="info">
                      Punkter: {drawingPoints.length}
                    </Badge>
                    <Button 
                      size="sm" 
                      variant="success"
                      onClick={finishDrawing}
                      disabled={drawingPoints.length < 3}
                    >
                      ✓ Færdig
                    </Button>
                    <Button 
                      size="sm" 
                      variant="outline-secondary"
                      onClick={cancelDrawing}
                    >
                      ✕ Annuller
                    </Button>
                  </div>
                )}
                
                {mode === 'draw' && !isDrawing && (
                  <div className="text-muted small">
                    Klik for at starte tegning af nyt rum
                  </div>
                )}
              </Col>
            </Row>
          </Card.Body>
        </Card>
      )}

      {/* Canvas */}
      <div style={{ border: '1px solid #dee2e6', borderRadius: '0.375rem', overflow: 'hidden' }}>
        <canvas ref={canvasRef} />
      </div>

      {/* Properties panel for selected object */}
      {selectedObject && selectedObject.get('objectType') === 'room' && (
        <Card className="mt-3">
          <Card.Header>
            <h6 className="mb-0">Rum egenskaber</h6>
          </Card.Header>
          <Card.Body>
            {(() => {
              const roomData = selectedObject.get('roomData') as RoomData;
              const roomConfig = roomTypes[roomData.type as keyof typeof roomTypes] || roomTypes.OTHER;
              
              return (
                <div>
                  <p><strong>Navn:</strong> {roomData.name}</p>
                  <p><strong>Type:</strong> {roomConfig.label}</p>
                  <p><strong>Areal:</strong> {roomData.area.toFixed(2)} m²</p>
                  {roomData.confidence && (
                    <p><strong>AI tillid:</strong> {Math.round(roomData.confidence)}%</p>
                  )}
                </div>
              );
            })()}
          </Card.Body>
        </Card>
      )}

      {/* New room properties modal */}
      <Modal show={showPropertiesModal} onHide={() => setShowPropertiesModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Nyt rum</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form>
            <Form.Group className="mb-3">
              <Form.Label>Rum navn</Form.Label>
              <Form.Control
                type="text"
                value={roomProperties.name}
                onChange={(e) => setRoomProperties(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Indtast rum navn"
              />
            </Form.Group>
            
            <Form.Group className="mb-3">
              <Form.Label>Rum type</Form.Label>
              <Form.Select
                value={roomProperties.type}
                onChange={(e) => setRoomProperties(prev => ({ ...prev, type: e.target.value }))}
              >
                {Object.entries(roomTypes).map(([key, config]) => (
                  <option key={key} value={key}>{config.label}</option>
                ))}
              </Form.Select>
            </Form.Group>
            
            <div className="text-muted small">
              Område: {drawingPoints.length > 2 ? calculatePolygonArea(drawingPoints).toFixed(2) : '0'} m²
            </div>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setShowPropertiesModal(false)}>
            Annuller
          </Button>
          <Button variant="primary" onClick={saveNewRoom}>
            Gem rum
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default FloorPlanEditor;