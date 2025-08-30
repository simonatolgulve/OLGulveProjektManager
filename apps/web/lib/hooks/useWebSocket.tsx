'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

interface WebSocketMessage {
  type: string;
  data: any;
  timestamp: number;
}

interface UseWebSocketOptions {
  onMessage?: (message: WebSocketMessage) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: Event) => void;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
  topics?: string[];
}

interface UseWebSocketReturn {
  connected: boolean;
  error: string | null;
  sendMessage: (message: any) => void;
  subscribe: (topic: string) => void;
  unsubscribe: (topic: string) => void;
}

// For development, we'll simulate WebSocket functionality
// In production, this would connect to a real WebSocket server
const SIMULATE_WEBSOCKET = true;

export function useWebSocket(options: UseWebSocketOptions = {}): UseWebSocketReturn {
  const {
    onMessage,
    onConnect,
    onDisconnect,
    onError,
    reconnectInterval = 3000,
    maxReconnectAttempts = 10,
    topics = []
  } = options;

  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscribedTopics, setSubscribedTopics] = useState<Set<string>>(new Set(topics));
  
  const simulationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const messageCountRef = useRef(0);

  // Simulate WebSocket connection for development
  const simulateConnection = useCallback(() => {
    setConnected(true);
    setError(null);
    onConnect?.();
    
    // Simulate periodic messages
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current);
    }
    
    simulationIntervalRef.current = setInterval(() => {
      messageCountRef.current++;
      
      // Simulate different types of messages
      const messageTypes = [
        'processing.progress',
        'processing.complete',
        'document.updated'
      ];
      
      const randomType = messageTypes[Math.floor(Math.random() * messageTypes.length)];
      
      if (subscribedTopics.has(randomType)) {
        const simulatedMessage: WebSocketMessage = {
          type: randomType,
          data: generateSimulatedData(randomType),
          timestamp: Date.now()
        };
        
        onMessage?.(simulatedMessage);
      }
    }, 5000 + Math.random() * 10000); // Random interval between 5-15 seconds
  }, [onMessage, onConnect, subscribedTopics]);

  const generateSimulatedData = (type: string) => {
    switch (type) {
      case 'processing.progress':
        return {
          documentId: `doc-${Math.random().toString(36).substr(2, 9)}`,
          stage: ['segmentation', 'ocr', 'measurement'][Math.floor(Math.random() * 3)],
          progress: Math.floor(Math.random() * 100),
          message: 'Processing document...'
        };
      case 'processing.complete':
        return {
          documentId: `doc-${Math.random().toString(36).substr(2, 9)}`,
          results: {
            confidence: 75 + Math.random() * 25,
            analysisResults: {
              totalArea: 50 + Math.random() * 100,
              roomCount: 3 + Math.floor(Math.random() * 5),
              detectedMaterials: ['Wood', 'Tile', 'Carpet']
            }
          }
        };
      case 'document.updated':
        return {
          id: `doc-${Math.random().toString(36).substr(2, 9)}`,
          status: 'COMPLETED',
          metadata: {
            confidence: 80 + Math.random() * 20
          }
        };
      default:
        return {};
    }
  };

  const disconnect = useCallback(() => {
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current);
      simulationIntervalRef.current = null;
    }
    
    setConnected(false);
    onDisconnect?.();
  }, [onDisconnect]);

  const sendMessage = useCallback((message: any) => {
    if (connected) {
      console.log('Simulated WebSocket send:', message);
    } else {
      console.warn('WebSocket not connected. Message ignored in simulation.');
    }
  }, [connected]);

  const subscribe = useCallback((topic: string) => {
    setSubscribedTopics(prev => {
      const updated = new Set(prev);
      updated.add(topic);
      return updated;
    });
    console.log('Subscribed to topic:', topic);
  }, []);

  const unsubscribe = useCallback((topic: string) => {
    setSubscribedTopics(prev => {
      const updated = new Set(prev);
      updated.delete(topic);
      return updated;
    });
    console.log('Unsubscribed from topic:', topic);
  }, []);

  // Connect on mount
  useEffect(() => {
    if (SIMULATE_WEBSOCKET) {
      // Simulate connection after a short delay
      const timeout = setTimeout(() => {
        simulateConnection();
      }, 1000);
      
      return () => {
        clearTimeout(timeout);
        disconnect();
      };
    }
  }, [simulateConnection, disconnect]);

  return {
    connected,
    error,
    sendMessage,
    subscribe,
    unsubscribe
  };
}