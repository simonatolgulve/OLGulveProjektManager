'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { Card, Button, ButtonGroup, Form, Dropdown } from 'react-bootstrap';
import { RoomData, DetectedObject, FloorPlanDocument, LayerSettings } from './types';

// Dynamic imports to avoid SSR issues
const Stage = dynamic(() => import('react-konva').then(mod => ({ default: mod.Stage })), { ssr: false });
const Layer = dynamic(() => import('react-konva').then(mod => ({ default: mod.Layer })), { ssr: false });
const KonvaImage = dynamic(() => import('react-konva').then(mod => ({ default: mod.Image })), { ssr: false });
const Line = dynamic(() => import('react-konva').then(mod => ({ default: mod.Line })), { ssr: false });
const Circle = dynamic(() => import('react-konva').then(mod => ({ default: mod.Circle })), { ssr: false });
const Text = dynamic(() => import('react-konva').then(mod => ({ default: mod.Text })), { ssr: false });
const Rect = dynamic(() => import('react-konva').then(mod => ({ default: mod.Rect })), { ssr: false });
const Group = dynamic(() => import('react-konva').then(mod => ({ default: mod.Group })), { ssr: false });

// Dynamic import for Konva
let Konva: any = null;
if (typeof window !== 'undefined') {
  import('konva').then(KonvaModule => {
    Konva = KonvaModule.default;
  });
}

interface CanvasPanelProps {
  selectedDocument: FloorPlanDocument | null;
  rooms: RoomData[];
  objects: DetectedObject[];
  selectedTool: 'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit';
  onRoomsUpdate: (rooms: RoomData[]) => void;
  onObjectsUpdate: (objects: DetectedObject[]) => void;
  width: number;
  height: number;
  selectedRoomId?: string | null;
  onRoomSelect?: (roomId: string | null) => void;
  layerSettings?: LayerSettings;
  onLayerSettingsChange?: (settings: LayerSettings) => void;
}

interface DrawingState {
  isDrawing: boolean;
  points: { x: number; y: number }[];
  tempLines: { x: number; y: number }[];
  selectedTool: 'polygon' | 'rectangle' | 'circle' | 'freehand';
}

interface HistoryState {
  rooms: RoomData[];
  objects: DetectedObject[];
  timestamp: number;
}

interface MeasurementState {
  isActive: boolean;
  startPoint: { x: number; y: number } | null;
  endPoint: { x: number; y: number } | null;
  distance: number;
  measurements: MeasurementLine[];
  totalMeasurements: number;
}

interface MeasurementLine {
  id: string;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
  distance: number;
  label?: string;
  color?: string;
}

interface AnnotationState {
  isActive: boolean;
  position: { x: number; y: number } | null;
  text: string;
  annotations: Annotation[];
}

interface Annotation {
  id: string;
  position: { x: number; y: number };
  text: string;
  color?: string;
  fontSize?: number;
  isEditing?: boolean;
}

interface GridSettings {
  enabled: boolean;
  size: number;
  snapToGrid: boolean;
  color: string;
  opacity: number;
}


interface ExportSettings {
  format: 'png' | 'svg' | 'pdf';
  quality: number;
  scale: number;
  includeBackground: boolean;
}

const roomTypeColors = {
  LIVING_ROOM: '#4CAF50',
  BEDROOM: '#2196F3',
  KITCHEN: '#FF9800',
  BATHROOM: '#9C27B0',
  HALLWAY: '#607D8B',
  OFFICE: '#795548',
  DINING_ROOM: '#E91E63',
  OTHER: '#9E9E9E'
};

export default function CanvasPanel({
  selectedDocument,
  rooms,
  objects,
  selectedTool,
  onRoomsUpdate,
  onObjectsUpdate,
  width,
  height,
  selectedRoomId,
  onRoomSelect,
  layerSettings: propLayerSettings,
  onLayerSettingsChange: propOnLayerSettingsChange
}: CanvasPanelProps) {
  const stageRef = useRef<any>(null);
  const [isClient, setIsClient] = useState(false);
  
  useEffect(() => {
    setIsClient(true);
    // Optimize for device pixel ratio
    setPixelRatio(window.devicePixelRatio || 1);
    
    // Enable high performance mode on mobile/tablet
    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    setIsHighPerformanceMode(isMobile);
  }, []);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  // Use selectedRoomId from props or fall back to internal state
  const selectedId = selectedRoomId;
  const setSelectedId = onRoomSelect || (() => {});
  const [drawingState, setDrawingState] = useState<DrawingState>({
    isDrawing: false,
    points: [],
    tempLines: [],
    selectedTool: 'polygon'
  });
  
  // Undo/Redo state
  const [history, setHistory] = useState<HistoryState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [isSaving, setIsSaving] = useState(false);
  
  // Measurement state
  const [measurementState, setMeasurementState] = useState<MeasurementState>({
    isActive: false,
    startPoint: null,
    endPoint: null,
    distance: 0,
    measurements: [],
    totalMeasurements: 0
  });
  
  // Annotation state
  const [annotationState, setAnnotationState] = useState<AnnotationState>({
    isActive: false,
    position: null,
    text: '',
    annotations: []
  });
  
  // Room editing state
  const [editingRoom, setEditingRoom] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [editingMode, setEditingMode] = useState<'move' | 'resize' | 'rotate' | null>(null);
  const [selectedCorners, setSelectedCorners] = useState<number[]>([]);
  
  // Advanced shape tools state
  const [shapeState, setShapeState] = useState({
    selectedShape: 'rectangle' as 'rectangle' | 'circle' | 'polygon',
    startPoint: null as { x: number; y: number } | null,
    endPoint: null as { x: number; y: number } | null,
    isDrawingShape: false
  });
  
  // Multi-select state
  const [multiSelectState, setMultiSelectState] = useState({
    isActive: false,
    selectedRooms: [] as string[],
    selectionBox: null as { startX: number; startY: number; endX: number; endY: number } | null
  });
  
  // Enhanced features state
  const [gridSettings, setGridSettings] = useState<GridSettings>({
    enabled: false,
    size: 20,
    snapToGrid: true,
    color: '#e0e0e0',
    opacity: 0.5
  });
  
  const [internalLayerSettings, setInternalLayerSettings] = useState<LayerSettings>({
    showRooms: true,
    showObjects: true,
    showMeasurements: true,
    showAnnotations: true,
    showGrid: false,
    showDimensions: true
  });
  
  // Use prop layer settings if provided, otherwise use internal state
  const layerSettings = propLayerSettings || internalLayerSettings;
  const setLayerSettings = useCallback((newSettings: LayerSettings | ((prev: LayerSettings) => LayerSettings)) => {
    if (propOnLayerSettingsChange) {
      // If using prop callback, we need to compute the new value
      const actualSettings = typeof newSettings === 'function' 
        ? newSettings(layerSettings)
        : newSettings;
      propOnLayerSettingsChange(actualSettings);
    } else {
      // Use internal state setter which can handle both value and callback
      setInternalLayerSettings(newSettings);
    }
  }, [propOnLayerSettingsChange, layerSettings]);
  
  // Performance optimization
  const [pixelRatio, setPixelRatio] = useState(1);
  const [isHighPerformanceMode, setIsHighPerformanceMode] = useState(false);
  
  // Touch interaction state
  const [touchState, setTouchState] = useState({
    isMultiTouch: false,
    lastDistance: 0,
    lastCenter: { x: 0, y: 0 }
  });

  // Load background image when document changes
  useEffect(() => {
    if (selectedDocument?.backgroundImageUrl) {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        setBackgroundImage(img);
        
        // Auto-fit image to canvas
        const scaleX = (width * 0.8) / img.width;
        const scaleY = (height * 0.8) / img.height;
        const autoScale = Math.min(scaleX, scaleY);
        setScale(autoScale);
        
        // Center the image
        setPosition({
          x: (width - img.width * autoScale) / 2,
          y: (height - img.height * autoScale) / 2
        });
      };
      img.src = selectedDocument.backgroundImageUrl;
    } else {
      setBackgroundImage(null);
      setScale(1);
      setPosition({ x: 0, y: 0 });
    }
  }, [selectedDocument, width, height]);

  // Save history state
  const saveHistoryState = useCallback(() => {
    const newState: HistoryState = {
      rooms: [...rooms],
      objects: [...objects],
      timestamp: Date.now()
    };
    
    setHistory(prev => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push(newState);
      // Keep max 50 history states
      return newHistory.slice(-50);
    });
    
    setHistoryIndex(prev => prev + 1);
  }, [rooms, objects, historyIndex]);

  // Undo function
  const undo = useCallback(() => {
    if (historyIndex > 0) {
      const prevState = history[historyIndex - 1];
      onRoomsUpdate([...prevState.rooms]);
      onObjectsUpdate([...prevState.objects]);
      setHistoryIndex(prev => prev - 1);
    }
  }, [history, historyIndex, onRoomsUpdate, onObjectsUpdate]);

  // Redo function
  const redo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const nextState = history[historyIndex + 1];
      onRoomsUpdate([...nextState.rooms]);
      onObjectsUpdate([...nextState.objects]);
      setHistoryIndex(prev => prev + 1);
    }
  }, [history, historyIndex, onRoomsUpdate, onObjectsUpdate]);

  // Auto-save functionality with debounce
  const autoSave = useCallback(async () => {
    if (!selectedDocument || isSaving) return;
    
    setIsSaving(true);
    try {
      const payload = {
        documentId: selectedDocument.id,
        rooms: rooms,
        objects: objects,
        timestamp: Date.now()
      };
      
      const response = await fetch(`/api/proxy/documents/${selectedDocument.id}/rooms`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      
      if (!response.ok) {
        throw new Error('Failed to save floor plan data');
      }
    } catch (error) {
      console.error('Auto-save failed:', error);
    } finally {
      setIsSaving(false);
    }
  }, [selectedDocument, rooms, objects, isSaving]);

  // Debounced auto-save
  useEffect(() => {
    const timer = setTimeout(autoSave, 2000); // Save 2 seconds after last change
    return () => clearTimeout(timer);
  }, [rooms, objects, autoSave]);

  // Enhanced mouse interaction handlers
  const handleStageMouseDown = useCallback((e: any) => {
    const stage = e.target.getStage();
    if (!stage) return;
    
    const pos = stage.getPointerPosition();
    if (!pos) return;
    
    // Convert to local coordinates and snap to grid if enabled
    const rawLocalPos = {
      x: pos.x / scale - position.x / scale,
      y: pos.y / scale - position.y / scale
    };
    const localPos = snapToGrid(rawLocalPos);
    
    if (selectedTool === 'select') {
      // Check for multi-select with Ctrl/Cmd key
      if (e.evt?.ctrlKey || e.evt?.metaKey) {
        setMultiSelectState(prev => ({ ...prev, isActive: true }));
      }
      
      // Check if we clicked on empty space
      if (e.target === e.target.getStage()) {
        if (!e.evt?.ctrlKey && !e.evt?.metaKey) {
          setSelectedId(null);
          setEditingRoom(null);
          setMultiSelectState({ isActive: false, selectedRooms: [], selectionBox: null });
        }
      }
    } else if (selectedTool === 'measure') {
      if (!measurementState.startPoint) {
        setMeasurementState(prev => ({
          ...prev,
          isActive: true,
          startPoint: localPos,
          endPoint: null,
          distance: 0
        }));
      } else {
        const distance = calculateDistance(measurementState.startPoint, localPos);
        const newMeasurement: MeasurementLine = {
          id: `measurement_${Date.now()}`,
          startPoint: measurementState.startPoint,
          endPoint: localPos,
          distance,
          label: `${(distance * 0.01).toFixed(2)}m`,
          color: '#FF5722'
        };
        
        setMeasurementState(prev => ({
          ...prev,
          isActive: false,
          measurements: [...prev.measurements, newMeasurement],
          totalMeasurements: prev.totalMeasurements + distance,
          startPoint: null,
          endPoint: null,
          distance: 0
        }));
      }
    } else if (selectedTool === 'annotate') {
      const newAnnotation: Annotation = {
        id: `annotation_${Date.now()}`,
        position: localPos,
        text: 'Ny note',
        color: '#FFC107',
        fontSize: 12,
        isEditing: true
      };
      
      setAnnotationState(prev => ({
        ...prev,
        annotations: [...prev.annotations, newAnnotation],
        isActive: true,
        position: localPos,
        text: 'Ny note'
      }));
    } else if (selectedTool === 'draw') {
      handleDrawingInteraction(localPos);
    } else if (selectedTool === 'shape') {
      handleShapeInteraction(localPos, e.evt?.shiftKey || false);
    }
  }, [selectedTool, drawingState.isDrawing, measurementState, position, scale]);
  
  // Enhanced drawing interaction
  const handleDrawingInteraction = useCallback((localPos: { x: number; y: number }) => {
    if (drawingState.selectedTool === 'polygon') {
      if (drawingState.isDrawing) {
        // Add point to current drawing
        setDrawingState(prev => ({
          ...prev,
          points: [...prev.points, localPos]
        }));
      } else {
        // Start new drawing
        setDrawingState(prev => ({
          ...prev,
          isDrawing: true,
          points: [localPos],
          tempLines: []
        }));
      }
    }
  }, [drawingState]);
  
  // Shape tool interaction
  const handleShapeInteraction = useCallback((localPos: { x: number; y: number }, shiftKey: boolean) => {
    if (!shapeState.isDrawingShape) {
      // Start shape drawing
      setShapeState({
        ...shapeState,
        startPoint: localPos,
        endPoint: null,
        isDrawingShape: true
      });
    } else {
      // Complete shape drawing
      if (shapeState.startPoint) {
        const newRoom = createShapeRoom(shapeState.startPoint, localPos, shapeState.selectedShape, shiftKey);
        if (newRoom) {
          saveHistoryState();
          onRoomsUpdate([...rooms, newRoom]);
        }
      }
      
      setShapeState({
        ...shapeState,
        startPoint: null,
        endPoint: null,
        isDrawingShape: false
      });
    }
  }, [shapeState, rooms, onRoomsUpdate, saveHistoryState]);
  
  // Calculate polygon area
  const calculatePolygonArea = useCallback((points: { x: number; y: number }[]): number => {
    if (points.length < 3) return 0;
    
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area / 2) * 0.01; // Convert to m² (rough conversion)
  }, []);
  
  // Create room from shape
  const createShapeRoom = useCallback((start: { x: number; y: number }, end: { x: number; y: number }, shape: string, constrain: boolean): RoomData | null => {
    let points: { x: number; y: number }[] = [];
    
    switch (shape) {
      case 'rectangle':
        points = [
          { x: start.x, y: start.y },
          { x: end.x, y: start.y },
          { x: end.x, y: end.y },
          { x: start.x, y: end.y }
        ];
        
        // Square constraint
        if (constrain) {
          const size = Math.min(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
          const dirX = end.x > start.x ? 1 : -1;
          const dirY = end.y > start.y ? 1 : -1;
          points = [
            { x: start.x, y: start.y },
            { x: start.x + (size * dirX), y: start.y },
            { x: start.x + (size * dirX), y: start.y + (size * dirY) },
            { x: start.x, y: start.y + (size * dirY) }
          ];
        }
        break;
        
      case 'circle':
        const centerX = (start.x + end.x) / 2;
        const centerY = (start.y + end.y) / 2;
        let radius = calculateDistance(start, end) / 2;
        
        // Perfect circle constraint
        if (constrain) {
          radius = Math.min(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) / 2;
        }
        
        // Create circle as polygon with 32 points
        for (let i = 0; i < 32; i++) {
          const angle = (i / 32) * Math.PI * 2;
          points.push({
            x: centerX + Math.cos(angle) * radius,
            y: centerY + Math.sin(angle) * radius
          });
        }
        break;
        
      default:
        return null;
    }
    
    if (points.length < 3) return null;
    
    return {
      id: `room_${Date.now()}`,
      name: `Rum ${rooms.length + 1}`,
      type: 'OTHER',
      area: calculatePolygonArea(points),
      points,
      color: roomTypeColors.OTHER
    };
  }, [rooms.length, calculatePolygonArea]);
  
  // Calculate distance between two points
  // Enhanced calculation utilities
  const calculateDistance = useCallback((p1: { x: number; y: number }, p2: { x: number; y: number }): number => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }, []);
  
  // Calculate angle between three points
  const calculateAngle = useCallback((p1: { x: number; y: number }, center: { x: number; y: number }, p3: { x: number; y: number }): number => {
    const angle1 = Math.atan2(p1.y - center.y, p1.x - center.x);
    const angle2 = Math.atan2(p3.y - center.y, p3.x - center.x);
    let angle = angle2 - angle1;
    
    // Normalize to [0, 2π]
    while (angle < 0) angle += Math.PI * 2;
    while (angle > Math.PI * 2) angle -= Math.PI * 2;
    
    return angle;
  }, []);
  
  // Check if point is inside polygon
  const isPointInPolygon = useCallback((point: { x: number; y: number }, polygon: { x: number; y: number }[]): boolean => {
    let inside = false;
    
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x, yi = polygon[i].y;
      const xj = polygon[j].x, yj = polygon[j].y;
      
      if (((yi > point.y) !== (yj > point.y)) && 
          (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    
    return inside;
  }, []);
  
  // Snap point to grid if enabled
  const snapToGrid = useCallback((point: { x: number; y: number }): { x: number; y: number } => {
    if (!gridSettings.enabled || !gridSettings.snapToGrid) {
      return point;
    }
    
    return {
      x: Math.round(point.x / gridSettings.size) * gridSettings.size,
      y: Math.round(point.y / gridSettings.size) * gridSettings.size
    };
  }, [gridSettings]);
  
  // Get touch center point for multi-touch
  const getTouchCenter = useCallback((touches: TouchList): { x: number; y: number } => {
    if (touches.length === 1) {
      return { x: touches[0].clientX, y: touches[0].clientY };
    }
    
    let x = 0, y = 0;
    for (let i = 0; i < touches.length; i++) {
      x += touches[i].clientX;
      y += touches[i].clientY;
    }
    
    return {
      x: x / touches.length,
      y: y / touches.length
    };
  }, []);
  
  // Get touch distance for pinch zoom
  const getTouchDistance = useCallback((touches: TouchList): number => {
    if (touches.length < 2) return 0;
    
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    
    return Math.sqrt(dx * dx + dy * dy);
  }, []);

  // Enhanced mouse move handler
  const handleStageMouseMove = useCallback((e: any) => {
    const stage = e.target.getStage();
    if (!stage) return;
    
    const pos = stage.getPointerPosition();
    if (!pos) return;
    
    const rawLocalPos = {
      x: (pos.x - position.x) / scale,
      y: (pos.y - position.y) / scale
    };
    const localPos = snapToGrid(rawLocalPos);
    
    if (selectedTool === 'draw' && drawingState.isDrawing && drawingState.points.length > 0) {
      // Create preview line from last point to current mouse position
      const lastPoint = drawingState.points[drawingState.points.length - 1];
      setDrawingState(prev => ({
        ...prev,
        tempLines: [lastPoint, localPos]
      }));
    } else if (selectedTool === 'measure' && measurementState.startPoint && measurementState.isActive) {
      // Update measurement preview
      const distance = calculateDistance(measurementState.startPoint, localPos);
      setMeasurementState(prev => ({
        ...prev,
        endPoint: localPos,
        distance: distance
      }));
    } else if (selectedTool === 'shape' && shapeState.isDrawingShape && shapeState.startPoint) {
      // Update shape preview
      setShapeState(prev => ({
        ...prev,
        endPoint: localPos
      }));
    } else if (selectedTool === 'select' && multiSelectState.isActive && multiSelectState.selectionBox) {
      // Update multi-select box
      setMultiSelectState(prev => ({
        ...prev,
        selectionBox: prev.selectionBox ? {
          ...prev.selectionBox,
          endX: localPos.x,
          endY: localPos.y
        } : null
      }));
    }
  }, [selectedTool, drawingState.isDrawing, drawingState.points, measurementState, shapeState, multiSelectState, position, scale, snapToGrid]);
  
  // Enhanced touch handling for tablets
  const handleTouchStart = useCallback((e: any) => {
    const touches = e.evt.touches;
    
    if (touches.length === 2) {
      // Multi-touch gesture (zoom)
      const distance = getTouchDistance(touches);
      const center = getTouchCenter(touches);
      
      setTouchState({
        isMultiTouch: true,
        lastDistance: distance,
        lastCenter: center
      });
    } else {
      // Single touch - same as mouse down
      setTouchState({
        isMultiTouch: false,
        lastDistance: 0,
        lastCenter: { x: 0, y: 0 }
      });
      handleStageMouseDown(e);
    }
  }, [handleStageMouseDown, getTouchDistance, getTouchCenter]);
  
  const handleTouchMove = useCallback((e: any) => {
    const touches = e.evt.touches;
    
    if (touches.length === 2 && touchState.isMultiTouch) {
      // Handle pinch zoom
      const distance = getTouchDistance(touches);
      const center = getTouchCenter(touches);
      
      if (touchState.lastDistance > 0) {
        const scaleBy = distance / touchState.lastDistance;
        const newScale = Math.max(0.1, Math.min(5, scale * scaleBy));
        
        // Calculate new position to zoom towards center
        const dx = center.x - touchState.lastCenter.x;
        const dy = center.y - touchState.lastCenter.y;
        
        setScale(newScale);
        setPosition(prev => ({
          x: prev.x + dx,
          y: prev.y + dy
        }));
      }
      
      setTouchState({
        isMultiTouch: true,
        lastDistance: distance,
        lastCenter: center
      });
    } else if (touches.length === 1) {
      // Single touch move
      handleStageMouseMove(e);
    }
  }, [touchState, scale, handleStageMouseMove, getTouchDistance, getTouchCenter]);
  
  const handleTouchEnd = useCallback((e: any) => {
    setTouchState({
      isMultiTouch: false,
      lastDistance: 0,
      lastCenter: { x: 0, y: 0 }
    });
  }, []);

  // Enhanced drawing completion
  const finishDrawing = useCallback(() => {
    if (drawingState.points.length >= 3) {
      saveHistoryState(); // Save state before change
      
      // Optimize polygon points (remove redundant points)
      const optimizedPoints = optimizePolygonPoints(drawingState.points);
      
      const newRoom: RoomData = {
        id: `room_${Date.now()}`,
        name: `Rum ${rooms.length + 1}`,
        type: 'OTHER',
        area: calculatePolygonArea(optimizedPoints),
        points: optimizedPoints,
        color: roomTypeColors.OTHER
      };
      
      onRoomsUpdate([...rooms, newRoom]);
    }
    
    setDrawingState({
      isDrawing: false,
      points: [],
      tempLines: [],
      selectedTool: 'polygon'
    });
  }, [drawingState.points, rooms, onRoomsUpdate, saveHistoryState]);
  
  // Optimize polygon points by removing collinear and close points
  const optimizePolygonPoints = useCallback((points: { x: number; y: number }[]): { x: number; y: number }[] => {
    if (points.length <= 3) return points;
    
    const optimized: { x: number; y: number }[] = [];
    const minDistance = gridSettings.enabled ? gridSettings.size : 5; // Minimum distance between points
    
    for (let i = 0; i < points.length; i++) {
      const current = points[i];
      const prev = points[(i - 1 + points.length) % points.length];
      const next = points[(i + 1) % points.length];
      
      // Check if point is too close to previous
      if (optimized.length > 0 && calculateDistance(current, optimized[optimized.length - 1]) < minDistance) {
        continue;
      }
      
      // Check if point is collinear with neighbors (within tolerance)
      const angle1 = Math.atan2(current.y - prev.y, current.x - prev.x);
      const angle2 = Math.atan2(next.y - current.y, next.x - current.x);
      const angleDiff = Math.abs(angle1 - angle2);
      
      if (angleDiff < 0.1 || angleDiff > Math.PI - 0.1) {
        continue; // Skip collinear points
      }
      
      optimized.push(current);
    }
    
    return optimized.length >= 3 ? optimized : points;
  }, [gridSettings, calculateDistance]);

  // Cancel drawing
  const cancelDrawing = useCallback(() => {
    setDrawingState(prev => ({
      ...prev,
      isDrawing: false,
      points: [],
      tempLines: []
    }));
  }, []);
  
  // Enhanced delete functionality
  const deleteSelectedRoom = useCallback(() => {
    if (multiSelectState.selectedRooms.length > 0) {
      // Delete multiple selected rooms
      saveHistoryState();
      const updatedRooms = rooms.filter(room => !multiSelectState.selectedRooms.includes(room.id));
      onRoomsUpdate(updatedRooms);
      setMultiSelectState({ isActive: false, selectedRooms: [], selectionBox: null });
      setSelectedId(null);
      setEditingRoom(null);
    } else if (selectedId) {
      // Delete single selected room
      saveHistoryState();
      const updatedRooms = rooms.filter(room => room.id !== selectedId);
      onRoomsUpdate(updatedRooms);
      setSelectedId(null);
      setEditingRoom(null);
    }
  }, [selectedId, rooms, multiSelectState, onRoomsUpdate, saveHistoryState]);
  
  // Clear all measurements
  const clearMeasurements = useCallback(() => {
    setMeasurementState(prev => ({
      ...prev,
      measurements: [],
      totalMeasurements: 0
    }));
  }, []);
  
  // Clear all annotations
  const clearAnnotations = useCallback(() => {
    setAnnotationState(prev => ({
      ...prev,
      annotations: []
    }));
  }, []);
  
  // Update annotation text
  const updateAnnotation = useCallback((id: string, text: string) => {
    setAnnotationState(prev => ({
      ...prev,
      annotations: prev.annotations.map(ann => 
        ann.id === id ? { ...ann, text, isEditing: false } : ann
      )
    }));
  }, []);
  
  // Delete annotation
  const deleteAnnotation = useCallback((id: string) => {
    setAnnotationState(prev => ({
      ...prev,
      annotations: prev.annotations.filter(ann => ann.id !== id)
    }));
  }, []);
  
  // Update room properties
  const updateRoomProperties = useCallback((roomId: string, updates: Partial<RoomData>) => {
    saveHistoryState(); // Save state before change
    const updatedRooms = rooms.map(room => 
      room.id === roomId ? { ...room, ...updates } : room
    );
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, saveHistoryState]);
  
  // Enhanced room manipulation
  const moveRoom = useCallback((roomId: string, offset: { x: number; y: number }) => {
    const updatedRooms = rooms.map(room => {
      if (room.id === roomId) {
        const newPoints = room.points.map(point => snapToGrid({
          x: point.x + offset.x,
          y: point.y + offset.y
        }));
        return {
          ...room,
          points: newPoints,
          area: calculatePolygonArea(newPoints)
        };
      }
      return room;
    });
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, snapToGrid, calculatePolygonArea]);
  
  // Resize room corner
  const resizeRoomCorner = useCallback((roomId: string, cornerIndex: number, newPosition: { x: number; y: number }) => {
    const updatedRooms = rooms.map(room => {
      if (room.id === roomId) {
        const newPoints = [...room.points];
        newPoints[cornerIndex] = snapToGrid(newPosition);
        return {
          ...room,
          points: newPoints,
          area: calculatePolygonArea(newPoints)
        };
      }
      return room;
    });
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, snapToGrid, calculatePolygonArea]);
  
  // Add corner to room
  const addRoomCorner = useCallback((roomId: string, edgeIndex: number, position: { x: number; y: number }) => {
    saveHistoryState();
    const updatedRooms = rooms.map(room => {
      if (room.id === roomId) {
        const newPoints = [...room.points];
        newPoints.splice(edgeIndex + 1, 0, snapToGrid(position));
        return {
          ...room,
          points: newPoints,
          area: calculatePolygonArea(newPoints)
        };
      }
      return room;
    });
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, snapToGrid, calculatePolygonArea, saveHistoryState]);
  
  // Remove corner from room
  const removeRoomCorner = useCallback((roomId: string, cornerIndex: number) => {
    const room = rooms.find(r => r.id === roomId);
    if (!room || room.points.length <= 3) return; // Don't allow removal if less than 3 points
    
    saveHistoryState();
    const updatedRooms = rooms.map(room => {
      if (room.id === roomId) {
        const newPoints = room.points.filter((_, index) => index !== cornerIndex);
        return {
          ...room,
          points: newPoints,
          area: calculatePolygonArea(newPoints)
        };
      }
      return room;
    });
    onRoomsUpdate(updatedRooms);
  }, [rooms, onRoomsUpdate, calculatePolygonArea, saveHistoryState]);

  
  // Calculate polygon perimeter
  const calculatePolygonPerimeter = useCallback((points: { x: number; y: number }[]): number => {
    if (points.length < 2) return 0;
    
    let perimeter = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      perimeter += calculateDistance(points[i], points[j]);
    }
    return perimeter * 0.01; // Convert to meters
  }, [calculateDistance]);
  
  // Get room centroid
  const getRoomCentroid = useCallback((points: { x: number; y: number }[]): { x: number; y: number } => {
    if (points.length === 0) return { x: 0, y: 0 };
    
    let cx = 0, cy = 0, area = 0;
    
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const cross = points[i].x * points[j].y - points[j].x * points[i].y;
      cx += (points[i].x + points[j].x) * cross;
      cy += (points[i].y + points[j].y) * cross;
      area += cross;
    }
    
    area *= 0.5;
    if (Math.abs(area) < 1e-10) {
      // Fallback to simple average for degenerate polygons
      cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
      cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    } else {
      cx /= (6 * area);
      cy /= (6 * area);
    }
    
    return { x: cx, y: cy };
  }, []);

  // Handle zoom
  const handleWheel = useCallback((e: any) => {
    e.evt.preventDefault();
    
    const scaleBy = 1.02;
    const stage = e.target.getStage();
    if (!stage) return;
    
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    
    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    
    const newScale = e.evt.deltaY > 0 ? oldScale * scaleBy : oldScale / scaleBy;
    
    // Limit zoom
    const clampedScale = Math.max(0.1, Math.min(5, newScale));
    
    setScale(clampedScale);
    setPosition({
      x: pointer.x - mousePointTo.x * clampedScale,
      y: pointer.y - mousePointTo.y * clampedScale,
    });
  }, []);

  // Render room shape
  // Enhanced room rendering with advanced interactions
  const renderRoom = (room: RoomData) => {
    if (!layerSettings.showRooms) return null;
    
    const flatPoints = room.points.flatMap(p => [p.x, p.y]);
    const isSelected = selectedId === room.id || multiSelectState.selectedRooms.includes(room.id);
    const isMultiSelected = multiSelectState.selectedRooms.includes(room.id);
    const centerPoint = getRoomCentroid(room.points);
    const perimeter = calculatePolygonPerimeter(room.points);
    
    return (
      <Group key={room.id}>
        {/* Room polygon */}
        <Line
          points={flatPoints}
          closed
          fill={room.color + '40'}
          stroke={isMultiSelected ? '#ff6b6b' : room.color}
          strokeWidth={isSelected ? 3 : 2}
          shadowEnabled={isSelected}
          shadowBlur={isSelected ? 5 : 0}
          shadowColor={isSelected ? room.color : 'transparent'}
          onClick={(e) => {
            e.cancelBubble = true;
            
            if (e.evt?.ctrlKey || e.evt?.metaKey) {
              // Multi-select mode
              setMultiSelectState(prev => ({
                ...prev,
                selectedRooms: prev.selectedRooms.includes(room.id)
                  ? prev.selectedRooms.filter(id => id !== room.id)
                  : [...prev.selectedRooms, room.id]
              }));
            } else {
              // Single select
              setSelectedId(room.id);
              if (selectedTool === 'select') {
                setEditingRoom(room.id);
              }
              setMultiSelectState({ isActive: false, selectedRooms: [], selectionBox: null });
            }
          }}
          onTap={(e) => {
            e.cancelBubble = true;
            setSelectedId(room.id);
            if (selectedTool === 'select') {
              setEditingRoom(room.id);
            }
          }}
          draggable={selectedTool === 'select' && isSelected && !isMultiSelected}
          onDragStart={() => setIsDragging(true)}
          onDragEnd={(e) => {
            setIsDragging(false);
            const dx = e.target.x();
            const dy = e.target.y();
            if (dx !== 0 || dy !== 0) {
              saveHistoryState();
              moveRoom(room.id, { x: dx, y: dy });
            }
            e.target.x(0);
            e.target.y(0);
          }}
        />
        
        {/* Room label with enhanced styling */}
        <Text
          x={centerPoint.x}
          y={centerPoint.y - 15}
          text={room.name}
          fontSize={Math.max(12 / scale, 10)}
          fontStyle="bold"
          fill={isSelected ? '#007bff' : '#333'}
          align="center"
          offsetX={room.name.length * 3}
          listening={false}
          shadowEnabled
          shadowColor="white"
          shadowBlur={2}
          shadowOffsetX={1}
          shadowOffsetY={1}
        />
        
        {/* Area and perimeter labels */}
        <Text
          x={centerPoint.x}
          y={centerPoint.y}
          text={`${room.area.toFixed(1)} m²`}
          fontSize={Math.max(10 / scale, 8)}
          fill={isSelected ? '#007bff' : '#666'}
          align="center"
          offsetX={15}
          listening={false}
          shadowEnabled
          shadowColor="white"
          shadowBlur={1}
        />
        
        {isSelected && (
          <Text
            x={centerPoint.x}
            y={centerPoint.y + 12}
            text={`⌘ ${perimeter.toFixed(1)} m`}
            fontSize={Math.max(8 / scale, 6)}
            fill="#999"
            align="center"
            offsetX={20}
            listening={false}
            shadowEnabled
            shadowColor="white"
            shadowBlur={1}
          />
        )}
        
        {/* Enhanced dimension display */}
        {layerSettings.showDimensions && isSelected && room.points.length > 2 && 
          room.points.map((point, index) => {
            const nextPoint = room.points[(index + 1) % room.points.length];
            const distance = calculateDistance(point, nextPoint);
            const midX = (point.x + nextPoint.x) / 2;
            const midY = (point.y + nextPoint.y) / 2;
            
            // Calculate perpendicular offset for dimension label
            const angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x);
            const offset = 15 / scale;
            const offsetX = Math.cos(angle + Math.PI/2) * offset;
            const offsetY = Math.sin(angle + Math.PI/2) * offset;
            
            return distance * scale > 20 ? (
              <Group key={`dim-${index}`}>
                {/* Dimension line */}
                <Line
                  points={[
                    point.x + offsetX, point.y + offsetY,
                    nextPoint.x + offsetX, nextPoint.y + offsetY
                  ]}
                  stroke="#007bff"
                  strokeWidth={1 / scale}
                  dash={[2 / scale, 2 / scale]}
                  listening={false}
                />
                
                {/* Extension lines */}
                <Line
                  points={[
                    point.x, point.y,
                    point.x + offsetX, point.y + offsetY
                  ]}
                  stroke="#007bff"
                  strokeWidth={1 / scale}
                  listening={false}
                />
                <Line
                  points={[
                    nextPoint.x, nextPoint.y,
                    nextPoint.x + offsetX, nextPoint.y + offsetY
                  ]}
                  stroke="#007bff"
                  strokeWidth={1 / scale}
                  listening={false}
                />
                
                {/* Dimension text */}
                <Text
                  x={midX + offsetX}
                  y={midY + offsetY - 6 / scale}
                  text={`${(distance * 0.01).toFixed(2)}m`}
                  fontSize={Math.max(9 / scale, 6)}
                  fill="#007bff"
                  align="center"
                  offsetX={15}
                  listening={false}
                  shadowEnabled
                  shadowColor="white"
                  shadowBlur={2}
                />
              </Group>
            ) : null;
          })
        }
        
        {/* Enhanced selection handles */}
        {isSelected && selectedTool === 'select' && room.points.map((point, index) => {
          const isCornerSelected = selectedCorners.includes(index);
          
          return (
            <Group key={`handle-${index}`}>
              {/* Corner handle */}
              <Circle
                x={point.x}
                y={point.y}
                radius={isCornerSelected ? 8 / scale : 6 / scale}
                fill={isCornerSelected ? '#ff6b6b' : '#fff'}
                stroke="#007bff"
                strokeWidth={2 / scale}
                draggable
                onMouseEnter={(e) => {
                  e.target.getStage()!.container().style.cursor = 'move';
                }}
                onMouseLeave={(e) => {
                  e.target.getStage()!.container().style.cursor = 'default';
                }}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (e.evt?.ctrlKey || e.evt?.metaKey) {
                    setSelectedCorners(prev => 
                      prev.includes(index) 
                        ? prev.filter(i => i !== index)
                        : [...prev, index]
                    );
                  } else {
                    setSelectedCorners([index]);
                  }
                }}
                onDragEnd={(e) => {
                  const newX = e.target.x();
                  const newY = e.target.y();
                  
                  saveHistoryState();
                  resizeRoomCorner(room.id, index, { x: newX, y: newY });
                  e.target.x(point.x);
                  e.target.y(point.y);
                }}
                onDblClick={() => {
                  // Double-click to remove corner (if more than 3 points)
                  if (room.points.length > 3) {
                    removeRoomCorner(room.id, index);
                  }
                }}
              />
              
              {/* Edge midpoint handles for adding new corners */}
              {(() => {
                const nextPoint = room.points[(index + 1) % room.points.length];
                const midX = (point.x + nextPoint.x) / 2;
                const midY = (point.y + nextPoint.y) / 2;
                
                return (
                  <Circle
                    x={midX}
                    y={midY}
                    radius={4 / scale}
                    fill="#28a745"
                    stroke="#fff"
                    strokeWidth={1 / scale}
                    opacity={0.7}
                    onMouseEnter={(e) => {
                      e.target.opacity(1);
                      e.target.getStage()!.container().style.cursor = 'crosshair';
                    }}
                    onMouseLeave={(e) => {
                      e.target.opacity(0.7);
                      e.target.getStage()!.container().style.cursor = 'default';
                    }}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      addRoomCorner(room.id, index, { x: midX, y: midY });
                    }}
                  />
                );
              })()}
            </Group>
          );
        })}
        
        {/* Room type icon */}
        {isSelected && (
          <Text
            x={centerPoint.x - 50}
            y={centerPoint.y - 30}
            text={roomTypeColors[room.type as keyof typeof roomTypeColors] ? '🏠' : '📦'}
            fontSize={16 / scale}
            listening={false}
          />
        )}
      </Group>
    );
  };
  
  // Get polygon center point
  const getPolygonCenter = useCallback((points: { x: number; y: number }[]): { x: number; y: number } => {
    if (points.length === 0) return { x: 0, y: 0 };
    
    let centerX = 0;
    let centerY = 0;
    
    for (const point of points) {
      centerX += point.x;
      centerY += point.y;
    }
    
    return {
      x: centerX / points.length,
      y: centerY / points.length
    };
  }, []);

  // Render detected object
  const renderObject = (obj: DetectedObject) => {
    if (!layerSettings.showObjects) return null;
    
    const colors: Record<string, string> = {
      door: '#8BC34A',
      window: '#2196F3',
      fixture: '#FF5722',
      stairs: '#9C27B0',
      elevator: '#795548'
    };
    
    return (
      <Rect
        key={obj.id}
        x={obj.bbox.x}
        y={obj.bbox.y}
        width={obj.bbox.width}
        height={obj.bbox.height}
        fill={colors[obj.type] + '60'}
        stroke={colors[obj.type]}
        strokeWidth={2 / scale}
        onClick={() => setSelectedId(obj.id)}
        onTap={() => setSelectedId(obj.id)}
      />
    );
  };

  // Render current drawing
  const renderCurrentDrawing = () => {
    if (!drawingState.isDrawing) return null;
    
    const elements: React.ReactElement[] = [];
    
    // Drawing points
    drawingState.points.forEach((point, index) => {
      elements.push(
        <Circle
          key={`point-${index}`}
          x={point.x}
          y={point.y}
          radius={4 / scale}
          fill="#FF5722"
        />
      );
    });
    
    // Lines between points
    if (drawingState.points.length > 1) {
      const flatPoints = drawingState.points.flatMap(p => [p.x, p.y]);
      elements.push(
        <Line
          key="drawing-line"
          points={flatPoints}
          stroke="#FF5722"
          strokeWidth={2 / scale}
          dash={[5 / scale, 5 / scale]}
        />
      );
    }
    
    // Preview line to mouse
    if (drawingState.tempLines.length === 2) {
      const flatTempPoints = drawingState.tempLines.flatMap(p => [p.x, p.y]);
      elements.push(
        <Line
          key="temp-line"
          points={flatTempPoints}
          stroke="#FF5722"
          strokeWidth={1 / scale}
          dash={[2 / scale, 2 / scale]}
        />
      );
    }
    
    return elements;
  };
  
  // Enhanced measurement rendering
  const renderMeasurements = () => {
    if (!layerSettings.showMeasurements) return null;
    
    const elements: React.ReactElement[] = [];
    
    // Render existing measurements
    measurementState.measurements.forEach((measurement) => {
      elements.push(
        <Group key={measurement.id}>
          {/* Start point */}
          <Circle
            x={measurement.startPoint.x}
            y={measurement.startPoint.y}
            radius={4 / scale}
            fill={measurement.color || '#FF5722'}
            stroke="#fff"
            strokeWidth={1 / scale}
          />
          
          {/* End point */}
          <Circle
            x={measurement.endPoint.x}
            y={measurement.endPoint.y}
            radius={4 / scale}
            fill={measurement.color || '#FF5722'}
            stroke="#fff"
            strokeWidth={1 / scale}
          />
          
          {/* Measurement line */}
          <Line
            points={[
              measurement.startPoint.x,
              measurement.startPoint.y,
              measurement.endPoint.x,
              measurement.endPoint.y
            ]}
            stroke={measurement.color || '#FF5722'}
            strokeWidth={2 / scale}
            dash={[5 / scale, 3 / scale]}
          />
          
          {/* Distance label with background */}
          {(() => {
            const midX = (measurement.startPoint.x + measurement.endPoint.x) / 2;
            const midY = (measurement.startPoint.y + measurement.endPoint.y) / 2;
            const angle = Math.atan2(
              measurement.endPoint.y - measurement.startPoint.y,
              measurement.endPoint.x - measurement.startPoint.x
            );
            const textOffset = 15 / scale;
            const labelX = midX + Math.cos(angle + Math.PI/2) * textOffset;
            const labelY = midY + Math.sin(angle + Math.PI/2) * textOffset;
            
            return (
              <Group>
                {/* Label background */}
                <Rect
                  x={labelX - 25}
                  y={labelY - 8}
                  width={50}
                  height={16}
                  fill="white"
                  stroke={measurement.color || '#FF5722'}
                  strokeWidth={1 / scale}
                  cornerRadius={3}
                  opacity={0.9}
                />
                
                {/* Label text */}
                <Text
                  x={labelX}
                  y={labelY - 3}
                  text={measurement.label || `${(measurement.distance * 0.01).toFixed(2)}m`}
                  fontSize={Math.max(10 / scale, 8)}
                  fill={measurement.color || '#FF5722'}
                  fontStyle="bold"
                  align="center"
                  offsetX={25}
                />
                
                {/* Delete button */}
                <Circle
                  x={labelX + 20}
                  y={labelY - 8}
                  radius={6 / scale}
                  fill="#dc3545"
                  opacity={0.8}
                  onClick={() => {
                    setMeasurementState(prev => ({
                      ...prev,
                      measurements: prev.measurements.filter(m => m.id !== measurement.id)
                    }));
                  }}
                  onMouseEnter={(e) => {
                    e.target.opacity(1);
                    e.target.getStage()!.container().style.cursor = 'pointer';
                  }}
                  onMouseLeave={(e) => {
                    e.target.opacity(0.8);
                    e.target.getStage()!.container().style.cursor = 'default';
                  }}
                />
                
                <Text
                  x={labelX + 20}
                  y={labelY - 8}
                  text="×"
                  fontSize={8 / scale}
                  fill="white"
                  align="center"
                  offsetX={3}
                  offsetY={3}
                  listening={false}
                />
              </Group>
            );
          })}
        </Group>
      );
    });
    
    // Render current measurement being drawn
    if (measurementState.startPoint) {
      elements.push(
        <Circle
          key="measure-start"
          x={measurementState.startPoint.x}
          y={measurementState.startPoint.y}
          radius={6 / scale}
          fill="#FF5722"
          stroke="#fff"
          strokeWidth={2 / scale}
        />
      );
      
      if (measurementState.endPoint && measurementState.isActive) {
        elements.push(
          <Circle
            key="measure-end"
            x={measurementState.endPoint.x}
            y={measurementState.endPoint.y}
            radius={6 / scale}
            fill="#FF5722"
            stroke="#fff"
            strokeWidth={2 / scale}
          />
        );
        
        elements.push(
          <Line
            key="measure-preview"
            points={[
              measurementState.startPoint.x,
              measurementState.startPoint.y,
              measurementState.endPoint.x,
              measurementState.endPoint.y
            ]}
            stroke="#FF5722"
            strokeWidth={2 / scale}
            dash={[3 / scale, 3 / scale]}
          />
        );
        
        const midX = (measurementState.startPoint.x + measurementState.endPoint.x) / 2;
        const midY = (measurementState.startPoint.y + measurementState.endPoint.y) / 2;
        
        elements.push(
          <Text
            key="measure-preview-label"
            x={midX}
            y={midY - 15 / scale}
            text={`${(measurementState.distance * 0.01).toFixed(2)} m`}
            fontSize={12 / scale}
            fill="#FF5722"
            fontStyle="bold"
            align="center"
            offsetX={30 / scale}
            shadowEnabled
            shadowColor="white"
            shadowBlur={2}
          />
        );
      }
    }
    
    return elements;
  };
  
  // Enhanced annotation rendering
  const renderAnnotations = () => {
    if (!layerSettings.showAnnotations) return null;
    
    const elements: React.ReactElement[] = [];
    
    // Render existing annotations
    annotationState.annotations.forEach((annotation) => {
      elements.push(
        <Group key={annotation.id}>
          {/* Annotation pin */}
          <Circle
            x={annotation.position.x}
            y={annotation.position.y}
            radius={8 / scale}
            fill={annotation.color || '#FFC107'}
            stroke="#FF8F00"
            strokeWidth={2 / scale}
            shadowEnabled
            shadowBlur={3}
            shadowColor="rgba(0,0,0,0.3)"
          />
          
          {/* Annotation number/icon */}
          <Text
            x={annotation.position.x}
            y={annotation.position.y}
            text="💬"
            fontSize={8 / scale}
            align="center"
            offsetX={4}
            offsetY={4}
            listening={false}
          />
          
          {/* Annotation text with background */}
          {(() => {
            const textX = annotation.position.x + 15 / scale;
            const textY = annotation.position.y - 6 / scale;
            const textWidth = annotation.text.length * 8;
            
            return (
              <Group>
                {/* Text background */}
                <Rect
                  x={textX - 5}
                  y={textY - 8}
                  width={Math.max(textWidth, 60)}
                  height={20}
                  fill="white"
                  stroke={annotation.color || '#FFC107'}
                  strokeWidth={1 / scale}
                  cornerRadius={4}
                  shadowEnabled
                  shadowBlur={2}
                  shadowColor="rgba(0,0,0,0.2)"
                />
                
                {/* Annotation text */}
                <Text
                  x={textX}
                  y={textY}
                  text={annotation.text}
                  fontSize={annotation.fontSize || 12 / scale}
                  fill="#333"
                  fontStyle="bold"
                  onClick={() => {
                    // Enable editing
                    setAnnotationState(prev => ({
                      ...prev,
                      annotations: prev.annotations.map(ann => 
                        ann.id === annotation.id ? { ...ann, isEditing: true } : ann
                      )
                    }));
                  }}
                />
                
                {/* Delete button */}
                <Circle
                  x={textX + Math.max(textWidth, 60) - 8}
                  y={textY - 5}
                  radius={6 / scale}
                  fill="#dc3545"
                  opacity={0.8}
                  onClick={() => deleteAnnotation(annotation.id)}
                  onMouseEnter={(e) => {
                    e.target.opacity(1);
                    e.target.getStage()!.container().style.cursor = 'pointer';
                  }}
                  onMouseLeave={(e) => {
                    e.target.opacity(0.8);
                    e.target.getStage()!.container().style.cursor = 'default';
                  }}
                />
                
                <Text
                  x={textX + Math.max(textWidth, 60) - 8}
                  y={textY - 5}
                  text="×"
                  fontSize={8 / scale}
                  fill="white"
                  align="center"
                  offsetX={3}
                  offsetY={3}
                  listening={false}
                />
              </Group>
            );
          })}
        </Group>
      );
    });
    
    return elements;
  };
  
  // Render current shape being drawn
  const renderCurrentShape = () => {
    if (!shapeState.isDrawingShape || !shapeState.startPoint || !shapeState.endPoint) return null;
    
    const elements: React.ReactElement[] = [];
    
    if (shapeState.selectedShape === 'rectangle') {
      elements.push(
        <Rect
          key="shape-preview"
          x={Math.min(shapeState.startPoint.x, shapeState.endPoint.x)}
          y={Math.min(shapeState.startPoint.y, shapeState.endPoint.y)}
          width={Math.abs(shapeState.endPoint.x - shapeState.startPoint.x)}
          height={Math.abs(shapeState.endPoint.y - shapeState.startPoint.y)}
          fill={roomTypeColors.OTHER + '40'}
          stroke={roomTypeColors.OTHER}
          strokeWidth={2 / scale}
          dash={[5 / scale, 5 / scale]}
        />
      );
    } else if (shapeState.selectedShape === 'circle') {
      const radius = calculateDistance(shapeState.startPoint, shapeState.endPoint) / 2;
      const centerX = (shapeState.startPoint.x + shapeState.endPoint.x) / 2;
      const centerY = (shapeState.startPoint.y + shapeState.endPoint.y) / 2;
      
      elements.push(
        <Circle
          key="shape-preview"
          x={centerX}
          y={centerY}
          radius={radius}
          fill={roomTypeColors.OTHER + '40'}
          stroke={roomTypeColors.OTHER}
          strokeWidth={2 / scale}
          dash={[5 / scale, 5 / scale]}
        />
      );
    }
    
    return elements;
  };
  
  // Render multi-selection box
  const renderSelectionBox = () => {
    if (!multiSelectState.selectionBox) return null;
    
    const { startX, startY, endX, endY } = multiSelectState.selectionBox;
    
    return (
      <Rect
        x={Math.min(startX, endX)}
        y={Math.min(startY, endY)}
        width={Math.abs(endX - startX)}
        height={Math.abs(endY - startY)}
        fill="rgba(0, 123, 255, 0.1)"
        stroke="#007bff"
        strokeWidth={1 / scale}
        dash={[3 / scale, 3 / scale]}
        listening={false}
      />
    );
  };
  
  // Render grid
  const renderGrid = () => {
    if (!gridSettings.enabled || !layerSettings.showGrid) return null;
    
    const lines = [];
    const gridSize = gridSettings.size;
    const viewWidth = width / scale;
    const viewHeight = height / scale;
    const offsetX = -position.x / scale;
    const offsetY = -position.y / scale;
    
    const startX = Math.floor(offsetX / gridSize) * gridSize;
    const startY = Math.floor(offsetY / gridSize) * gridSize;
    const endX = Math.ceil((offsetX + viewWidth) / gridSize) * gridSize;
    const endY = Math.ceil((offsetY + viewHeight) / gridSize) * gridSize;
    
    // Vertical lines
    for (let x = startX; x <= endX; x += gridSize) {
      lines.push(
        <Line
          key={`v-${x}`}
          points={[x, offsetY, x, offsetY + viewHeight]}
          stroke={gridSettings.color}
          strokeWidth={1 / scale}
          opacity={gridSettings.opacity}
          listening={false}
        />
      );
    }
    
    // Horizontal lines
    for (let y = startY; y <= endY; y += gridSize) {
      lines.push(
        <Line
          key={`h-${y}`}
          points={[offsetX, y, offsetX + viewWidth, y]}
          stroke={gridSettings.color}
          strokeWidth={1 / scale}
          opacity={gridSettings.opacity}
          listening={false}
        />
      );
    }
    
    return lines;
  };
  
  // Export functionality
  const exportFloorPlan = useCallback(async (format: 'png' | 'svg' | 'pdf') => {
    if (!stageRef.current) return;
    
    const stage = stageRef.current;
    
    try {
      let dataUrl: string;
      let filename: string;
      
      switch (format) {
        case 'png':
          dataUrl = stage.toDataURL({ pixelRatio: 2 });
          filename = `floor-plan-${selectedDocument?.name || 'export'}.png`;
          break;
        case 'svg':
          // Note: Konva doesn't directly support SVG export
          // We'll export as high-quality PNG for now
          dataUrl = stage.toDataURL({ pixelRatio: 3 });
          filename = `floor-plan-${selectedDocument?.name || 'export'}.png`;
          break;
        case 'pdf':
          // For PDF, we'll export as PNG and let the browser handle it
          dataUrl = stage.toDataURL({ pixelRatio: 2 });
          filename = `floor-plan-${selectedDocument?.name || 'export'}.png`;
          break;
        default:
          dataUrl = stage.toDataURL({ pixelRatio: 2 });
          filename = `floor-plan-${selectedDocument?.name || 'export'}.png`;
      }
      
      // Create download link
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Export failed:', error);
    }
  }, [selectedDocument]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedTool === 'draw' && drawingState.isDrawing) {
        switch (e.key) {
          case 'Enter':
            e.preventDefault();
            finishDrawing();
            break;
          case 'Escape':
            e.preventDefault();
            cancelDrawing();
            break;
        }
      }
      
      // Zoom shortcuts
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case '=':
          case '+':
            e.preventDefault();
            setScale(prev => Math.min(5, prev * 1.2));
            break;
          case '-':
            e.preventDefault();
            setScale(prev => Math.max(0.1, prev / 1.2));
            break;
          case '0':
            e.preventDefault();
            setScale(1);
            setPosition({ x: 0, y: 0 });
            break;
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
      
      // Delete key
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedRoom();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTool, drawingState.isDrawing, finishDrawing, cancelDrawing, undo, redo, deleteSelectedRoom]);
  
  // Grid size adjustment with keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'g':
            e.preventDefault();
            setGridSettings(prev => ({ ...prev, enabled: !prev.enabled }));
            break;
          case 'h':
            e.preventDefault();
            setGridSettings(prev => ({ ...prev, snapToGrid: !prev.snapToGrid }));
            break;
          case 'e':
            e.preventDefault();
            exportFloorPlan('png');
            break;
        }
      }
      
      // Grid size adjustment
      if (gridSettings.enabled && (e.key === '+' || e.key === '-')) {
        e.preventDefault();
        setGridSettings(prev => ({
          ...prev,
          size: e.key === '+' 
            ? Math.min(100, prev.size + 5)
            : Math.max(5, prev.size - 5)
        }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gridSettings, exportFloorPlan]);

  return (
    <div className="h-100 d-flex flex-column">
      {/* Canvas Toolbar */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Body className="p-2">
          <div className="d-flex justify-content-between align-items-center">
            <div className="d-flex align-items-center gap-3">
              <ButtonGroup size="sm">
                <Button
                  variant="outline-secondary"
                  onClick={() => setScale(prev => Math.min(5, prev * 1.2))}
                  title="Zoom ind (Ctrl/Cmd + +)"
                >
                  🔍+
                </Button>
                <Button
                  variant="outline-secondary"
                  onClick={() => setScale(prev => Math.max(0.1, prev / 1.2))}
                  title="Zoom ud (Ctrl/Cmd + -)"
                >
                  🔍-
                </Button>
                <Button
                  variant="outline-secondary"
                  onClick={() => {
                    setScale(1);
                    setPosition({ x: 0, y: 0 });
                  }}
                  title="Reset zoom (Ctrl/Cmd + 0)"
                >
                  🎯
                </Button>
              </ButtonGroup>
              
              {/* Grid Controls */}
              <ButtonGroup size="sm">
                <Button
                  variant={gridSettings.enabled ? 'secondary' : 'outline-secondary'}
                  onClick={() => setGridSettings(prev => ({ ...prev, enabled: !prev.enabled }))}
                  title="Vis/skjul gitter"
                >
                  📐
                </Button>
                <Button
                  variant={gridSettings.snapToGrid ? 'secondary' : 'outline-secondary'}
                  onClick={() => setGridSettings(prev => ({ ...prev, snapToGrid: !prev.snapToGrid }))}
                  title="Snap til gitter"
                  disabled={!gridSettings.enabled}
                >
                  🧲
                </Button>
              </ButtonGroup>
              
              {/* Layer Controls */}
              <Dropdown>
                <Dropdown.Toggle variant="outline-secondary" size="sm" title="Lag indstillinger">
                  👁️ Lag
                </Dropdown.Toggle>
                <Dropdown.Menu>
                  <div className="px-3 py-2">
                    <Form.Check
                      type="checkbox"
                      id="show-rooms"
                      label="Rum"
                      checked={layerSettings.showRooms}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showRooms: e.target.checked }))}
                    />
                    <Form.Check
                      type="checkbox"
                      id="show-objects"
                      label="Døre & vinduer"
                      checked={layerSettings.showObjects}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showObjects: e.target.checked }))}
                    />
                    <Form.Check
                      type="checkbox"
                      id="show-measurements"
                      label="Målinger"
                      checked={layerSettings.showMeasurements}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showMeasurements: e.target.checked }))}
                    />
                    <Form.Check
                      type="checkbox"
                      id="show-dimensions"
                      label="Dimensioner"
                      checked={layerSettings.showDimensions}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showDimensions: e.target.checked }))}
                    />
                    <Form.Check
                      type="checkbox"
                      id="show-annotations"
                      label="Noter"
                      checked={layerSettings.showAnnotations}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showAnnotations: e.target.checked }))}
                    />
                    <Form.Check
                      type="checkbox"
                      id="show-grid"
                      label="Gitter"
                      checked={layerSettings.showGrid}
                      onChange={(e) => setLayerSettings((prev: LayerSettings) => ({ ...prev, showGrid: e.target.checked }))}
                    />
                  </div>
                </Dropdown.Menu>
              </Dropdown>
              
              {/* Export Controls */}
              <Dropdown>
                <Dropdown.Toggle variant="outline-success" size="sm" title="Eksporter">
                  💾 Eksporter
                </Dropdown.Toggle>
                <Dropdown.Menu>
                  <Dropdown.Item onClick={() => exportFloorPlan('png')}>📷 PNG billede</Dropdown.Item>
                  <Dropdown.Item onClick={() => exportFloorPlan('svg')}>📐 SVG vektor</Dropdown.Item>
                  <Dropdown.Item onClick={() => exportFloorPlan('pdf')}>📄 PDF dokument</Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown>
              
              <span className="text-muted small">
                Zoom: {Math.round(scale * 100)}%
                {gridSettings.enabled && ` | Gitter: ${gridSettings.size}px`}
              </span>
            </div>
            
            {/* Undo/Redo buttons */}
            <div className="d-flex align-items-center gap-2">
              <ButtonGroup size="sm">
                <Button
                  variant="outline-secondary"
                  onClick={undo}
                  disabled={historyIndex <= 0}
                  title="Fortryd (Ctrl/Cmd + Z)"
                >
                  ↶ Fortryd
                </Button>
                <Button
                  variant="outline-secondary"
                  onClick={redo}
                  disabled={historyIndex >= history.length - 1}
                  title="Gentag (Ctrl/Cmd + Y)"
                >
                  ↷ Gentag
                </Button>
              </ButtonGroup>
              
              {/* Auto-save indicator */}
              {isSaving && (
                <span className="text-muted small">
                  💾 Gemmer...
                </span>
              )}
            </div>
            
            {/* Drawing controls */}
            {drawingState.isDrawing && (
              <div className="d-flex align-items-center gap-2">
                <span className="text-muted small">
                  Punkter: {drawingState.points.length}
                </span>
                <ButtonGroup size="sm">
                  <Button
                    variant="success"
                    onClick={finishDrawing}
                    disabled={drawingState.points.length < 3}
                  >
                    ✓ Færdig
                  </Button>
                  <Button
                    variant="outline-secondary"
                    onClick={cancelDrawing}
                  >
                    ✕ Annuller
                  </Button>
                </ButtonGroup>
              </div>
            )}
            
            {/* Measurement display */}
            {selectedTool === 'measure' && measurementState.distance > 0 && (
              <div className="text-primary small">
                📏 {(measurementState.distance * 0.01).toFixed(2)} m
              </div>
            )}
            
            {selectedTool === 'draw' && !drawingState.isDrawing && (
              <div className="text-muted small">
                💡 Klik for at starte tegning af nyt rum
                {gridSettings.enabled && gridSettings.snapToGrid && " | Snapper til gitter"}
              </div>
            )}
            
            {/* Performance indicator */}
            {isHighPerformanceMode && (
              <div className="text-warning small">
                ⚡ Høj ydelse tilstand aktiv
              </div>
            )}
            
            {/* Touch instructions for mobile/tablet */}
            {isHighPerformanceMode && (
              <div className="text-info small d-none d-sm-block">
                📱 Touch: Pinch for zoom | To fingre for pan | Enkelt touch for valg
              </div>
            )}
          </div>
        </Card.Body>
      </Card>

      {/* Canvas Area */}
      <div className="flex-fill position-relative overflow-hidden bg-light">
        {isClient ? (
          <Stage
            ref={stageRef}
            width={width}
            height={height - 60} // Account for toolbar
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onWheel={handleWheel}
            draggable={selectedTool === 'select' && !isDragging && !touchState.isMultiTouch}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            pixelRatio={isHighPerformanceMode ? 1 : pixelRatio}
            scaleX={scale}
            scaleY={scale}
            x={position.x}
            y={position.y}
          >
            <Layer>
              {/* Background Image */}
              {backgroundImage && (
                <KonvaImage
                  image={backgroundImage}
                  x={0}
                  y={0}
                  scaleX={1}
                  scaleY={1}
                  listening={false}
                />
              )}
              
              {/* Grid */}
              {renderGrid()}
              
              {/* Rooms */}
              {layerSettings.showRooms && rooms.map(renderRoom)}
              
              {/* Objects */}
              {layerSettings.showObjects && objects.map(renderObject)}
              
              {/* Current Drawing */}
              {renderCurrentDrawing()}
              
              {/* Current Shape */}
              {renderCurrentShape()}
              
              {/* Measurements */}
              {renderMeasurements()}
              
              {/* Annotations */}
              {renderAnnotations()}
              
              {/* Selection Box */}
              {renderSelectionBox()}
            </Layer>
          </Stage>
        ) : (
          <div className="d-flex align-items-center justify-content-center h-100">
            <div className="text-muted">Indlæser canvas...</div>
          </div>
        )}
        
        {/* Empty state */}
        {!selectedDocument && (
          <div className="position-absolute top-50 start-50 translate-middle text-center">
            <div className="text-muted">
              <div className="fs-1 mb-3">📐</div>
              <h5>Vælg et dokument</h5>
              <p>Vælg en plantegning fra værktøjspanelet for at starte</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}