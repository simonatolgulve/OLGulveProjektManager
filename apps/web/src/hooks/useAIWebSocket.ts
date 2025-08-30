import { useEffect, useRef, useState, useCallback } from 'react';

// Types for WebSocket messages
export interface RoomDetection {
  id: string;
  type: string;
  area_m2: number;
  confidence: number;
  boundaries: Array<{ x: number; y: number }>;
  bbox: { x: number; y: number; width: number; height: number };
  floorType?: {
    type: string;
    confidence: number;
  };
  objectCounts: {
    doors: number;
    windows: number;
    fixtures: number;
    total: number;
  };
  page: number;
  requiresReview: boolean;
  confidenceLevel: string;
  timestamp: string;
}

export interface ObjectDetection {
  id: string;
  type: 'door' | 'window' | 'fixture' | 'stairs' | 'elevator';
  subtype?: string;
  confidence: number;
  bbox: { x: number; y: number; width: number; height: number };
  room_id?: string;
  page: number;
  requiresReview: boolean;
  timestamp: string;
}

export interface ProcessingProgress {
  stage: string;
  percentage: number;
  currentTask?: string;
  eta?: string;
}

export interface ProcessingComplete {
  statistics: {
    rooms: {
      total: number;
      totalArea: number;
      averageConfidence: number;
    };
    objects: {
      total: number;
      averageConfidence: number;
    };
    quality: {
      overallConfidence: number;
      requiresReview: boolean;
    };
  };
  roomCount: number;
  objectCount: number;
  confidence: number;
  timestamp: string;
}

// WebSocket message types
export type WebSocketMessage =
  | { type: 'connection_established'; clientId: string; timestamp: string }
  | { type: 'subscription_confirmed'; documentId?: string; projectId?: string; timestamp: string }
  | { type: 'room_detection'; documentId: string; projectId?: string; rooms: RoomDetection[]; timestamp: string }
  | { type: 'object_detection'; documentId: string; projectId?: string; objects: ObjectDetection[]; timestamp: string }
  | { type: 'processing_progress'; documentId: string; projectId?: string; progress: ProcessingProgress; timestamp: string }
  | { type: 'processing_complete'; documentId: string; projectId?: string; result: ProcessingComplete; timestamp: string }
  | { type: 'room_boundary_edit'; documentId: string; roomId: string; boundaries: Array<{ x: number; y: number }>; editedBy: string; timestamp: string }
  | { type: 'measurement_update'; documentId: string; roomId: string; measurements: Record<string, number>; editedBy: string; timestamp: string }
  | { type: 'error'; error: string; timestamp: string };

// Hook state
interface AIWebSocketState {
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  clientId: string | null;
  roomDetections: RoomDetection[];
  objectDetections: ObjectDetection[];
  processingProgress: ProcessingProgress | null;
  processingComplete: ProcessingComplete | null;
  lastMessage: WebSocketMessage | null;
}

interface AIWebSocketActions {
  subscribe: (documentId?: string, projectId?: string) => void;
  unsubscribe: (documentId?: string, projectId?: string) => void;
  sendRoomBoundaryEdit: (documentId: string, roomId: string, boundaries: Array<{ x: number; y: number }>) => void;
  sendMeasurementUpdate: (documentId: string, roomId: string, measurements: Record<string, number>) => void;
  clearDetections: () => void;
  reconnect: () => void;
}

interface UseAIWebSocketOptions {
  url?: string;
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectInterval?: number;
}

export function useAIWebSocket(
  options: UseAIWebSocketOptions = {}
): AIWebSocketState & AIWebSocketActions {
  const {
    url = process.env.NEXT_PUBLIC_WEBSOCKET_URL || 'ws://localhost:8765',
    autoReconnect = true,
    maxReconnectAttempts = 5,
    reconnectInterval = 3000
  } = options;

  // State
  const [state, setState] = useState<AIWebSocketState>({
    isConnected: false,
    isConnecting: false,
    error: null,
    clientId: null,
    roomDetections: [],
    objectDetections: [],
    processingProgress: null,
    processingComplete: null,
    lastMessage: null
  });

  // Refs
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const subscriptionsRef = useRef<{ documentIds: Set<string>; projectIds: Set<string> }>({
    documentIds: new Set(),
    projectIds: new Set()
  });

  // Message handler
  const handleMessage = useCallback((event: MessageEvent) => {
    try {
      const message: WebSocketMessage = JSON.parse(event.data);
      
      setState(prev => ({ ...prev, lastMessage: message }));

      switch (message.type) {
        case 'connection_established':
          setState(prev => ({
            ...prev,
            isConnected: true,
            isConnecting: false,
            error: null,
            clientId: message.clientId
          }));
          
          // Re-subscribe to previous subscriptions
          const { documentIds, projectIds } = subscriptionsRef.current;
          documentIds.forEach(docId => {
            wsRef.current?.send(JSON.stringify({
              type: 'subscribe',
              documentId: docId
            }));
          });
          projectIds.forEach(projId => {
            wsRef.current?.send(JSON.stringify({
              type: 'subscribe',
              projectId: projId
            }));
          });
          break;

        case 'room_detection':
          setState(prev => ({
            ...prev,
            roomDetections: message.rooms
          }));
          break;

        case 'object_detection':
          setState(prev => ({
            ...prev,
            objectDetections: message.objects
          }));
          break;

        case 'processing_progress':
          setState(prev => ({
            ...prev,
            processingProgress: message.progress
          }));
          break;

        case 'processing_complete':
          setState(prev => ({
            ...prev,
            processingComplete: message.result,
            processingProgress: null
          }));
          break;

        case 'room_boundary_edit':
          // Handle real-time boundary edits from other clients
          setState(prev => ({
            ...prev,
            roomDetections: prev.roomDetections.map(room =>
              room.id === message.roomId
                ? { ...room, boundaries: message.boundaries }
                : room
            )
          }));
          break;

        case 'measurement_update':
          // Handle real-time measurement updates from other clients
          console.log('Measurement update received:', message);
          break;

        case 'error':
          setState(prev => ({
            ...prev,
            error: message.error
          }));
          break;

        default:
          console.log('Unknown WebSocket message type:', message);
      }
    } catch (error) {
      console.error('Error parsing WebSocket message:', error);
      setState(prev => ({
        ...prev,
        error: 'Failed to parse WebSocket message'
      }));
    }
  }, []);

  // Connection handlers
  const handleOpen = useCallback(() => {
    console.log('WebSocket connected');
    reconnectAttemptsRef.current = 0;
  }, []);

  const handleClose = useCallback((event: CloseEvent) => {
    console.log('WebSocket disconnected:', event.code, event.reason);
    
    setState(prev => ({
      ...prev,
      isConnected: false,
      isConnecting: false
    }));

    // Auto-reconnect if enabled and not manually closed
    if (autoReconnect && event.code !== 1000 && reconnectAttemptsRef.current < maxReconnectAttempts) {
      reconnectAttemptsRef.current += 1;
      
      setState(prev => ({
        ...prev,
        error: `Connection lost. Reconnecting... (${reconnectAttemptsRef.current}/${maxReconnectAttempts})`
      }));

      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, reconnectInterval);
    } else if (reconnectAttemptsRef.current >= maxReconnectAttempts) {
      setState(prev => ({
        ...prev,
        error: 'Max reconnection attempts reached. Please refresh the page.'
      }));
    }
  }, [autoReconnect, maxReconnectAttempts, reconnectInterval]);

  const handleError = useCallback((event: Event) => {
    console.error('WebSocket error:', event);
    setState(prev => ({
      ...prev,
      error: 'WebSocket connection error',
      isConnecting: false
    }));
  }, []);

  // Connect function
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.CONNECTING || 
        wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    setState(prev => ({
      ...prev,
      isConnecting: true,
      error: null
    }));

    try {
      const ws = new WebSocket(url);
      
      ws.addEventListener('open', handleOpen);
      ws.addEventListener('message', handleMessage);
      ws.addEventListener('close', handleClose);
      ws.addEventListener('error', handleError);
      
      wsRef.current = ws;
    } catch (error) {
      console.error('Failed to create WebSocket connection:', error);
      setState(prev => ({
        ...prev,
        isConnecting: false,
        error: 'Failed to create WebSocket connection'
      }));
    }
  }, [url, handleOpen, handleMessage, handleClose, handleError]);

  // Disconnect function
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.removeEventListener('open', handleOpen);
      wsRef.current.removeEventListener('message', handleMessage);
      wsRef.current.removeEventListener('close', handleClose);
      wsRef.current.removeEventListener('error', handleError);
      
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close(1000, 'Component unmounting');
      }
      
      wsRef.current = null;
    }

    setState(prev => ({
      ...prev,
      isConnected: false,
      isConnecting: false
    }));
  }, [handleOpen, handleMessage, handleClose, handleError]);

  // Public actions
  const subscribe = useCallback((documentId?: string, projectId?: string) => {
    if (documentId) {
      subscriptionsRef.current.documentIds.add(documentId);
    }
    if (projectId) {
      subscriptionsRef.current.projectIds.add(projectId);
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'subscribe',
        documentId,
        projectId
      }));
    }
  }, []);

  const unsubscribe = useCallback((documentId?: string, projectId?: string) => {
    if (documentId) {
      subscriptionsRef.current.documentIds.delete(documentId);
    }
    if (projectId) {
      subscriptionsRef.current.projectIds.delete(projectId);
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'unsubscribe',
        documentId,
        projectId
      }));
    }
  }, []);

  const sendRoomBoundaryEdit = useCallback((
    documentId: string,
    roomId: string,
    boundaries: Array<{ x: number; y: number }>
  ) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'room_boundary_edit',
        documentId,
        roomId,
        boundaries
      }));
    }
  }, []);

  const sendMeasurementUpdate = useCallback((
    documentId: string,
    roomId: string,
    measurements: Record<string, number>
  ) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'measurement_update',
        documentId,
        roomId,
        measurements
      }));
    }
  }, []);

  const clearDetections = useCallback(() => {
    setState(prev => ({
      ...prev,
      roomDetections: [],
      objectDetections: [],
      processingProgress: null,
      processingComplete: null
    }));
  }, []);

  const reconnect = useCallback(() => {
    disconnect();
    reconnectAttemptsRef.current = 0;
    setTimeout(connect, 100);
  }, [disconnect, connect]);

  // Effect for initial connection
  useEffect(() => {
    connect();
    return disconnect;
  }, [connect, disconnect]);

  return {
    ...state,
    subscribe,
    unsubscribe,
    sendRoomBoundaryEdit,
    sendMeasurementUpdate,
    clearDetections,
    reconnect
  };
}