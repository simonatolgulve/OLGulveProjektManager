// Types for the Floor Plan Editor

export interface Point {
  x: number;
  y: number;
}

export interface RoomData {
  id: string;
  name: string;
  type: RoomType;
  area: number;
  points: Point[];
  confidence?: number;
  color?: string;
  metadata?: Record<string, any>;
}

export interface DetectedObject {
  id: string;
  type: ObjectType;
  bbox: BoundingBox;
  confidence?: number;
  metadata?: Record<string, any>;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloorPlanDocument {
  id: string;
  name: string;
  originalName: string;
  status: DocumentStatus;
  uploadedAt: string;
  aiResults?: AIResults;
  backgroundImageUrl?: string;
  metadata?: Record<string, any>;
}

export interface AIResults {
  roomCount: number;
  totalArea: number;
  confidence: number;
  rooms: RoomData[];
  objects: DetectedObject[];
  processingTime?: number;
  version?: string;
}

export interface CaseData {
  id: string;
  type: 'lead' | 'project';
  title: string;
  status: string;
  customer: {
    name: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  projectData?: any;
}

export interface MeasurementData {
  id: string;
  startPoint: Point;
  endPoint: Point;
  distance: number;
  unit: 'px' | 'm' | 'cm' | 'mm';
  label?: string;
}

export interface AnnotationData {
  id: string;
  position: Point;
  text: string;
  type: 'note' | 'warning' | 'info';
  color?: string;
  fontSize?: number;
}

export interface CanvasState {
  scale: number;
  position: Point;
  selectedId: string | null;
  tool: ToolType;
  layerVisibility: LayerVisibility;
}

export interface LayerVisibility {
  rooms: boolean;
  objects: boolean;
  measurements: boolean;
  annotations: boolean;
  grid: boolean;
}

// Enums
export type RoomType = 'LIVING_ROOM' | 'BEDROOM' | 'KITCHEN' | 'BATHROOM' | 'HALLWAY' | 'OFFICE' | 'DINING_ROOM' | 'UTILITY' | 'GARAGE' | 'BALCONY' | 'STORAGE' | 'OTHER';

export type ObjectType = 'door' | 'window' | 'fixture' | 'stairs' | 'elevator';

export interface LayerSettings {
  showRooms: boolean;
  showObjects: boolean;
  showMeasurements: boolean;
  showAnnotations: boolean;
  showGrid: boolean;
  showDimensions: boolean;
}

export enum DocumentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED'
}

export enum ToolType {
  SELECT = 'select',
  DRAW = 'draw',
  MEASURE = 'measure',
  ANNOTATE = 'annotate',
  PAN = 'pan',
  ZOOM = 'zoom'
}

// Configuration objects
export const ROOM_TYPE_CONFIG: Record<RoomType, { label: string; color: string; icon: string; description: string }> = {
  LIVING_ROOM: {
    label: 'Stue',
    color: '#4CAF50',
    icon: '🛋️',
    description: 'Opholdsstue eller dagligstue'
  },
  BEDROOM: {
    label: 'Soveværelse',
    color: '#2196F3',
    icon: '🛏️',
    description: 'Soveværelse eller gæsteværelse'
  },
  KITCHEN: {
    label: 'Køkken',
    color: '#FF9800',
    icon: '🍳',
    description: 'Køkken eller køkkenalrum'
  },
  BATHROOM: {
    label: 'Badeværelse',
    color: '#9C27B0',
    icon: '🚿',
    description: 'Badeværelse eller toilet'
  },
  HALLWAY: {
    label: 'Gang',
    color: '#607D8B',
    icon: '🚪',
    description: 'Gang, entre eller korridor'
  },
  OFFICE: {
    label: 'Kontor',
    color: '#795548',
    icon: '💼',
    description: 'Kontor eller arbejdsværelse'
  },
  DINING_ROOM: {
    label: 'Spisestue',
    color: '#E91E63',
    icon: '🍽️',
    description: 'Spisestue eller spiseområde'
  },
  UTILITY: {
    label: 'Bryggers',
    color: '#009688',
    icon: '🧺',
    description: 'Bryggers eller vaskerum'
  },
  GARAGE: {
    label: 'Garage',
    color: '#455A64',
    icon: '🚗',
    description: 'Garage eller carport'
  },
  BALCONY: {
    label: 'Altan',
    color: '#8BC34A',
    icon: '🌿',
    description: 'Altan, terrasse eller veranda'
  },
  STORAGE: {
    label: 'Lager',
    color: '#90A4AE',
    icon: '📦',
    description: 'Lagerrum eller skab'
  },
  OTHER: {
    label: 'Andet',
    color: '#9E9E9E',
    icon: '📋',
    description: 'Andet rum eller område'
  }
};

export const OBJECT_TYPE_CONFIG: Record<ObjectType, { label: string; color: string; icon: string; description: string }> = {
  door: {
    label: 'Dør',
    color: '#8BC34A',
    icon: '🚪',
    description: 'Dør eller døråbning'
  },
  window: {
    label: 'Vindue',
    color: '#2196F3',
    icon: '🪟',
    description: 'Vindue eller glasparti'
  },
  fixture: {
    label: 'Inventar',
    color: '#FF5722',
    icon: '🔧',
    description: 'Fast inventar eller installation'
  },
  stairs: {
    label: 'Trappe',
    color: '#9C27B0',
    icon: '🪜',
    description: 'Trappe eller trappeopgang'
  },
  elevator: {
    label: 'Elevator',
    color: '#607D8B',
    icon: '🏢',
    description: 'Elevator eller lift'
  }
};

// Utility type guards
export const isRoomData = (obj: any): obj is RoomData => {
  return obj && typeof obj.id === 'string' && Array.isArray(obj.points);
};

export const isDetectedObject = (obj: any): obj is DetectedObject => {
  return obj && typeof obj.id === 'string' && obj.bbox && typeof obj.type === 'string';
};

export const isMeasurementData = (obj: any): obj is MeasurementData => {
  return obj && typeof obj.id === 'string' && obj.startPoint && obj.endPoint;
};

export const isAnnotationData = (obj: any): obj is AnnotationData => {
  return obj && typeof obj.id === 'string' && obj.position && typeof obj.text === 'string';
};

// Canvas utilities
export interface CanvasUtils {
  calculatePolygonArea: (points: Point[]) => number;
  calculateDistance: (p1: Point, p2: Point) => number;
  isPointInPolygon: (point: Point, polygon: Point[]) => boolean;
  getBoundingBox: (points: Point[]) => BoundingBox;
  scalePoints: (points: Point[], scale: number) => Point[];
  translatePoints: (points: Point[], offset: Point) => Point[];
}