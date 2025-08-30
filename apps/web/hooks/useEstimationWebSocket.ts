import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';

// Types for estimation data
export interface EstimationResult {
  context: {
    projectId: string;
    roomId?: string;
    sessionId: string;
    userId?: string;
  };
  materials: Array<{
    materialId: string;
    materialName: string;
    category: string;
    quantity: number;
    unitOfMeasure: string;
    unitPrice: number;
    wasteFactor: number;
    actualQuantity: number;
    subtotal: number;
  }>;
  labor: Array<{
    category: string;
    description: string;
    hours: number;
    hourlyRate: number;
    total: number;
  }>;
  subtotal: number;
  wasteCost: number;
  laborCost: number;
  totalBeforeMarkup: number;
  markupPercentage: number;
  markupAmount: number;
  totalAfterMarkup: number;
  marginPercentage: number;
  finalTotal: number;
  timestamp: Date;
  calculationTime: number;
}

export interface EstimationWebSocketHook {
  isConnected: boolean;
  isCalculating: boolean;
  currentEstimation: EstimationResult | null;
  error: string | null;
  subscribe: (projectId: string, roomId?: string) => void;
  unsubscribe: (projectId: string, roomId?: string) => void;
  triggerCalculation: (projectId: string, roomId?: string) => void;
  connectionStats: {
    connectedAt?: Date;
    reconnectAttempts: number;
    lastError?: string;
  };
}

interface UseEstimationWebSocketOptions {
  autoConnect?: boolean;
  reconnectAttempts?: number;
  reconnectDelay?: number;
  userId?: string;
}

export function useEstimationWebSocket(
  options: UseEstimationWebSocketOptions = {}
): EstimationWebSocketHook {
  const {
    autoConnect = true,
    reconnectAttempts = 5,
    reconnectDelay = 3000,
    userId
  } = options;

  // Socket instance ref
  const socketRef = useRef<Socket | null>(null);
  
  // Component state
  const [isConnected, setIsConnected] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [currentEstimation, setCurrentEstimation] = useState<EstimationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectionStats, setConnectionStats] = useState({
    reconnectAttempts: 0,
    lastError: undefined as string | undefined,
    connectedAt: undefined as Date | undefined
  });

  // Generate session ID
  const sessionId = useRef<string>(
    `session_${Math.random().toString(36).substr(2, 9)}_${Date.now()}`
  ).current;

  // Initialize socket connection
  const initializeSocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const serverUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
    
    const socket = io(`${serverUrl}/estimation`, {
      path: '/ws/socket.io',
      query: { userId },
      reconnection: true,
      reconnectionAttempts: reconnectAttempts,
      reconnectionDelay: reconnectDelay,
      timeout: 20000,
    });

    socketRef.current = socket;

    // Connection event handlers
    socket.on('connect', () => {
      console.log('EstimationWS: Connected to server');
      setIsConnected(true);
      setError(null);
      setConnectionStats(prev => ({
        ...prev,
        connectedAt: new Date(),
        reconnectAttempts: 0,
        lastError: undefined
      }));
    });

    socket.on('disconnect', (reason) => {
      console.log('EstimationWS: Disconnected from server:', reason);
      setIsConnected(false);
      setIsCalculating(false);
    });

    socket.on('connect_error', (error) => {
      console.error('EstimationWS: Connection error:', error);
      setError(`Connection error: ${error.message}`);
      setConnectionStats(prev => ({
        ...prev,
        reconnectAttempts: prev.reconnectAttempts + 1,
        lastError: error.message
      }));
    });

    // Estimation event handlers
    socket.on('estimation:connected', (data) => {
      console.log('EstimationWS: Service connected:', data);
    });

    socket.on('estimation:initial', (result: EstimationResult) => {
      console.log('EstimationWS: Received initial estimation:', result);
      setCurrentEstimation(result);
      setIsCalculating(false);
    });

    socket.on('estimation:result', (result: EstimationResult) => {
      console.log('EstimationWS: Received estimation result:', result);
      setCurrentEstimation(result);
      setIsCalculating(false);
    });

    socket.on('estimation:broadcast_update', (result: EstimationResult & { triggerType?: string }) => {
      console.log('EstimationWS: Received broadcast update:', result.triggerType);
      setCurrentEstimation(result);
      setIsCalculating(false);
    });

    socket.on('estimation:calculating', (data) => {
      console.log('EstimationWS: Calculation started:', data);
      setIsCalculating(true);
    });

    socket.on('estimation:change_detected', (data) => {
      console.log('EstimationWS: Change detected:', data);
      setIsCalculating(true);
    });

    socket.on('estimation:error', (error) => {
      console.error('EstimationWS: Estimation error:', error);
      setError(error.message || 'Estimation calculation failed');
      setIsCalculating(false);
    });

    return socket;
  }, [userId, reconnectAttempts, reconnectDelay]);

  // Subscribe to project/room estimation updates
  const subscribe = useCallback((projectId: string, roomId?: string) => {
    if (!socketRef.current || !isConnected) {
      console.warn('EstimationWS: Cannot subscribe - not connected');
      return;
    }

    const subscriptionData = {
      projectId,
      roomId,
      sessionId
    };

    console.log('EstimationWS: Subscribing to:', subscriptionData);
    socketRef.current.emit('estimation:subscribe', subscriptionData);
  }, [isConnected, sessionId]);

  // Unsubscribe from estimation updates
  const unsubscribe = useCallback((projectId: string, roomId?: string) => {
    if (!socketRef.current || !isConnected) {
      console.warn('EstimationWS: Cannot unsubscribe - not connected');
      return;
    }

    const subscriptionData = {
      projectId,
      roomId,
      sessionId
    };

    console.log('EstimationWS: Unsubscribing from:', subscriptionData);
    socketRef.current.emit('estimation:unsubscribe', subscriptionData);
  }, [isConnected, sessionId]);

  // Trigger manual calculation
  const triggerCalculation = useCallback((projectId: string, roomId?: string) => {
    if (!socketRef.current || !isConnected) {
      console.warn('EstimationWS: Cannot trigger calculation - not connected');
      return;
    }

    const calculationData = {
      projectId,
      roomId,
      sessionId,
      triggerType: 'manual_refresh'
    };

    console.log('EstimationWS: Triggering calculation:', calculationData);
    setIsCalculating(true);
    socketRef.current.emit('estimation:calculate', calculationData);
  }, [isConnected, sessionId]);

  // Initialize socket on mount
  useEffect(() => {
    if (autoConnect) {
      initializeSocket();
    }

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [autoConnect, initializeSocket]);

  // Clear error after some time
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => {
        setError(null);
      }, 10000); // Clear error after 10 seconds

      return () => clearTimeout(timer);
    }
  }, [error]);

  return {
    isConnected,
    isCalculating,
    currentEstimation,
    error,
    subscribe,
    unsubscribe,
    triggerCalculation,
    connectionStats
  };
}