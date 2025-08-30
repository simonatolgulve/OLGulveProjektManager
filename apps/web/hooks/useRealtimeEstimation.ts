'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

// Types
export interface EstimationUpdate {
  projectId: string;
  updateType: 'room' | 'material' | 'labor' | 'total';
  action: 'add' | 'update' | 'delete';
  timestamp: Date;
  data: any;
}

export interface ProjectEstimationSummary {
  projectId: string;
  totalCost: number;
  materialsCost: number;
  laborCost: number;
  roomCount: number;
  totalArea: number;
  lastUpdated: Date;
  updateType?: string;
  action?: string;
  timestamp?: Date;
}

export interface UseRealtimeEstimationOptions {
  projectId?: string;
  autoReconnect?: boolean;
  reconnectInterval?: number;
  onError?: (error: Error) => void;
}

export interface UseRealtimeEstimationReturn {
  projectEstimation: ProjectEstimationSummary | null;
  connectionStatus: ConnectionStatus;
  lastUpdate: EstimationUpdate | null;
  error: Error | null;
  isConnected: boolean;
  reconnect: () => void;
  refreshEstimation: () => void;
}

type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

interface WebSocketMessage {
  type: string;
  data?: any;
  error?: string;
}

// WebSocket connection URL
const WS_BASE_URL = 
  process.env.NEXT_PUBLIC_WS_URL || 
  (typeof window !== 'undefined' && window.location.protocol === 'https:')
  ? `wss://${window.location.hostname}/ws`
  : `ws://${window.location.hostname}:3001/ws`;

export function useRealtimeEstimation(options: UseRealtimeEstimationOptions): UseRealtimeEstimationReturn {
  const { projectId, autoReconnect = true, reconnectInterval = 5000, onError } = options;
  
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [projectEstimation, setProjectEstimation] = useState<ProjectEstimationSummary | null>(null);
  const [lastUpdate, setLastUpdate] = useState<EstimationUpdate | null>(null);
  const [error, setError] = useState<Error | null>(null);
  
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 10;
  
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return; // Already connected
    }
    
    setConnectionStatus('connecting');
    setError(null);
    
    try {
      const ws = new WebSocket(WS_BASE_URL);
      wsRef.current = ws;
      
      ws.onopen = () => {
        console.log('WebSocket connected for estimation updates');
        setConnectionStatus('connected');
        reconnectAttempts.current = 0;
        
        // Join project room if projectId is provided
        if (projectId) {
          ws.send(JSON.stringify({
            type: 'estimation.join_project',
            data: { projectId }
          }));
        }
      };
      
      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          
          switch (message.type) {
            case 'estimation.project.updated':
              if (message.data) {
                setProjectEstimation(message.data as ProjectEstimationSummary);
                setLastUpdate({
                  projectId: message.data.projectId,
                  updateType: message.data.updateType,
                  action: message.data.action,
                  timestamp: message.data.timestamp,
                  data: message.data
                });
              }
              break;
              
            case 'estimation.joined_project':
              console.log(`Joined estimation updates for project: ${message.data?.projectId}`);
              break;
              
            case 'estimation.left_project':
              console.log(`Left estimation updates for project: ${message.data?.projectId}`);
              break;
              
            case 'connected':
              console.log('WebSocket connection established');
              break;
              
            case 'error':
              const wsError = new Error(message.data?.message || 'WebSocket error');
              setError(wsError);
              onError?.(wsError);
              break;
              
            default:
              // Ignore other message types
              break;
          }
        } catch (err) {
          console.error('Error parsing WebSocket message:', err);
          const parseError = new Error('Failed to parse WebSocket message');
          setError(parseError);
          onError?.(parseError);
        }
      };
      
      ws.onerror = (event) => {
        console.error('WebSocket error:', event);
        const wsError = new Error('WebSocket connection error');
        setError(wsError);
        setConnectionStatus('error');
        onError?.(wsError);
      };
      
      ws.onclose = (event) => {
        console.log('WebSocket connection closed:', event.code, event.reason);
        setConnectionStatus('disconnected');
        wsRef.current = null;
        
        // Auto-reconnect if enabled and not a clean close
        if (autoReconnect && event.code !== 1000 && reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current++;
          const delay = Math.min(reconnectInterval * Math.pow(1.5, reconnectAttempts.current - 1), 30000);
          
          console.log(`Attempting to reconnect in ${delay}ms (attempt ${reconnectAttempts.current}/${maxReconnectAttempts})`);
          
          reconnectTimeoutRef.current = setTimeout(() => {
            connect();
          }, delay);
        }
      };
      
    } catch (err) {
      console.error('Failed to create WebSocket connection:', err);
      const connectionError = new Error('Failed to establish WebSocket connection');
      setError(connectionError);
      setConnectionStatus('error');
      onError?.(connectionError);
    }
  }, [projectId, autoReconnect, reconnectInterval, onError]);
  
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      // Leave project room before disconnecting
      if (projectId && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'estimation.leave_project',
          data: { projectId }
        }));
      }
      
      wsRef.current.close(1000, 'Component unmounting');
      wsRef.current = null;
    }
    
    setConnectionStatus('disconnected');
  }, [projectId]);
  
  const reconnect = useCallback(() => {
    disconnect();
    reconnectAttempts.current = 0;
    setTimeout(connect, 100);
  }, [connect, disconnect]);
  
  const refreshEstimation = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && projectId) {
      // Request a manual refresh of estimation data
      wsRef.current.send(JSON.stringify({
        type: 'estimation.refresh_project',
        data: { projectId }
      }));
    }
  }, [projectId]);
  
  // Connect when hook is first used or projectId changes
  useEffect(() => {
    if (projectId) {
      connect();
    }
    
    return () => {
      disconnect();
    };
  }, [projectId, connect, disconnect]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);
  
  return {
    projectEstimation,
    connectionStatus,
    lastUpdate,
    error,
    isConnected: connectionStatus === 'connected',
    reconnect,
    refreshEstimation
  };
}