import { Server as SocketIOServer } from 'socket.io';
import { Server as HttpServer } from 'http';
import { Socket } from 'socket.io';
import { consumeMessages, QUEUES } from '../lib/rabbitmq';

interface SocketIOClient extends Socket {
  userId?: string;
  subscribedTopics: Set<string>;
  diagnosticFilters?: Map<string, any>;
  lastHeartbeat?: Date;
  projectRooms: Set<string>; // Project IDs this client is subscribed to
  roomSubscriptions: Set<string>; // Room IDs this client is subscribed to
  sessionId?: string;
}

interface WebSocketMessage {
  type: string;
  topic?: string;
  data?: any;
}

export class WebSocketService {
  private io: SocketIOServer | null = null;
  private clients: Set<SocketIOClient> = new Set();
  private rabbitMQInitialized: boolean = false;

  constructor() {
    // Don't setup RabbitMQ consumers in constructor - wait for initialization
  }

  public initialize(server: HttpServer): void {
    this.io = new SocketIOServer(server, {
      cors: {
        origin: process.env.CORS_ORIGIN || "*",
        methods: ["GET", "POST"]
      },
      path: '/ws/socket.io',
      transports: ['websocket', 'polling']
    });

    // Main namespace for general WebSocket communication
    this.io.on('connection', (socket) => {
      const client = this.setupClient(socket);
      this.clients.add(client);

      console.log(`WebSocket client connected: ${client.id} (${this.clients.size} total)`);

      this.setupGeneralSocketHandlers(client);

      // Send welcome message
      client.emit('connected', {
        clientId: client.id,
        timestamp: new Date().toISOString()
      });
    });

    // Estimation namespace for real-time estimation updates
    const estimationNamespace = this.io.of('/estimation');
    estimationNamespace.on('connection', (socket) => {
      const client = this.setupClient(socket);
      this.clients.add(client);

      console.log(`Estimation client connected: ${client.id} (${this.clients.size} total)`);

      this.setupEstimationSocketHandlers(client);

      // Send welcome message
      client.emit('estimation:connected', {
        clientId: client.id,
        timestamp: new Date().toISOString()
      });
    });

    console.log('Socket.IO server initialized with /ws/socket.io path and /estimation namespace');
  }

  private setupClient(socket: Socket): SocketIOClient {
    const client = socket as SocketIOClient;
    client.subscribedTopics = new Set();
    client.projectRooms = new Set();
    client.roomSubscriptions = new Set();
    
    // Extract user ID from query parameters
    const userId = client.handshake.query?.userId as string;
    if (userId) {
      client.userId = userId;
    }

    return client;
  }


  private setupGeneralSocketHandlers(client: SocketIOClient): void {
    client.on('disconnect', () => {
      this.clients.delete(client);
      console.log(`WebSocket client disconnected: ${client.id} (${this.clients.size} total)`);
    });

    client.on('error', (error) => {
      console.error(`WebSocket client error (${client.id}):`, error);
      this.clients.delete(client);
    });

    client.on('subscribe', (data: { topic?: string }) => {
      if (data.topic) {
        client.subscribedTopics.add(data.topic);
        console.log(`Client ${client.id} subscribed to ${data.topic}`);
        client.emit('subscribed', { topic: data.topic });
      }
    });

    client.on('unsubscribe', (data: { topic?: string }) => {
      if (data.topic) {
        client.subscribedTopics.delete(data.topic);
        console.log(`Client ${client.id} unsubscribed from ${data.topic}`);
        client.emit('unsubscribed', { topic: data.topic });
      }
    });

    client.on('ping', () => {
      client.emit('pong');
    });

    // Diagnostic handlers
    client.on('diagnostic.subscribe', (data: { streamType?: string }) => {
      if (data.streamType) {
        const diagnosticTopic = `diagnostic.${data.streamType}`;
        client.subscribedTopics.add(diagnosticTopic);
        console.log(`Client ${client.id} subscribed to diagnostic stream: ${diagnosticTopic}`);
        client.emit('diagnostic.subscribed', {
          streamType: data.streamType,
          topic: diagnosticTopic
        });
      }
    });

    client.on('diagnostic.unsubscribe', (data: { streamType?: string }) => {
      if (data.streamType) {
        const diagnosticTopic = `diagnostic.${data.streamType}`;
        client.subscribedTopics.delete(diagnosticTopic);
        console.log(`Client ${client.id} unsubscribed from diagnostic stream: ${diagnosticTopic}`);
        client.emit('diagnostic.unsubscribed', {
          streamType: data.streamType,
          topic: diagnosticTopic
        });
      }
    });

    client.on('diagnostic.filter', (data: { streamId?: string; filter?: any }) => {
      if (data.streamId && data.filter) {
        client.diagnosticFilters = client.diagnosticFilters || new Map();
        client.diagnosticFilters.set(data.streamId, data.filter);
        console.log(`Client ${client.id} updated filter for stream ${data.streamId}`);
        client.emit('diagnostic.filter.updated', {
          streamId: data.streamId,
          filter: data.filter
        });
      }
    });
  }

  private setupEstimationSocketHandlers(client: SocketIOClient): void {
    client.on('disconnect', () => {
      this.clients.delete(client);
      console.log(`Estimation client disconnected: ${client.id} (${this.clients.size} total)`);
    });

    client.on('error', (error) => {
      console.error(`Estimation client error (${client.id}):`, error);
      this.clients.delete(client);
    });

    // Estimation-specific handlers matching the frontend expectations
    client.on('estimation:subscribe', (data: { projectId?: string; roomId?: string; sessionId?: string }) => {
      console.log(`Client ${client.id} subscribing to estimation:`, data);
      
      if (data.sessionId) {
        client.sessionId = data.sessionId;
      }
      
      if (data.projectId) {
        client.projectRooms.add(data.projectId);
        client.subscribedTopics.add(`estimation.project.${data.projectId}`);
        client.join(`project:${data.projectId}`);
        console.log(`Client ${client.id} joined project room: ${data.projectId}`);
      }
      
      if (data.roomId) {
        client.roomSubscriptions.add(data.roomId);
        client.subscribedTopics.add(`estimation.room.${data.roomId}`);
        client.join(`room:${data.roomId}`);
        console.log(`Client ${client.id} joined room: ${data.roomId}`);
      }
      
      client.emit('estimation:subscribed', {
        projectId: data.projectId,
        roomId: data.roomId,
        timestamp: new Date().toISOString()
      });
    });

    client.on('estimation:unsubscribe', (data: { projectId?: string; roomId?: string; sessionId?: string }) => {
      console.log(`Client ${client.id} unsubscribing from estimation:`, data);
      
      if (data.projectId) {
        client.projectRooms.delete(data.projectId);
        client.subscribedTopics.delete(`estimation.project.${data.projectId}`);
        client.leave(`project:${data.projectId}`);
        console.log(`Client ${client.id} left project room: ${data.projectId}`);
      }
      
      if (data.roomId) {
        client.roomSubscriptions.delete(data.roomId);
        client.subscribedTopics.delete(`estimation.room.${data.roomId}`);
        client.leave(`room:${data.roomId}`);
        console.log(`Client ${client.id} left room: ${data.roomId}`);
      }
      
      client.emit('estimation:unsubscribed', {
        projectId: data.projectId,
        roomId: data.roomId,
        timestamp: new Date().toISOString()
      });
    });

    client.on('estimation:calculate', (data: { projectId?: string; roomId?: string; sessionId?: string; triggerType?: string }) => {
      console.log(`Client ${client.id} requesting calculation:`, data);
      
      // Emit calculating state
      client.emit('estimation:calculating', {
        projectId: data.projectId,
        roomId: data.roomId,
        triggerType: data.triggerType,
        timestamp: new Date().toISOString()
      });
      
      // This would trigger the actual calculation process
      // For now, we'll just acknowledge the request
      // The actual calculation results should come from the estimation engine
    });
  }

  private sendToClient(client: SocketIOClient, eventName: string, data: any): void {
    try {
      client.emit(eventName, {
        ...data,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error(`Error sending message to client ${client.id}:`, error);
    }
  }

  public broadcast(message: WebSocketMessage, topic?: string): void {
    if (!this.io) return;

    const eventName = message.type;
    const data = {
      ...message.data,
      timestamp: Date.now()
    };

    if (topic) {
      // Broadcast to clients subscribed to specific topic
      const targetClients = Array.from(this.clients).filter(client => client.subscribedTopics.has(topic));
      console.log(`Broadcasting ${eventName} to ${targetClients.length} clients (topic: ${topic})`);
      
      targetClients.forEach(client => {
        client.emit(eventName, data);
      });
    } else {
      // Broadcast to all connected clients
      console.log(`Broadcasting ${eventName} to all clients`);
      this.io.emit(eventName, data);
    }
  }

  public broadcastToUser(userId: string, message: WebSocketMessage): void {
    const userClients = Array.from(this.clients).filter(client => client.userId === userId);
    const eventName = message.type;
    const data = {
      ...message.data,
      timestamp: Date.now()
    };
    
    userClients.forEach(client => {
      client.emit(eventName, data);
    });
  }

  public broadcastToDiagnosticClients(streamType: string, message: WebSocketMessage): void {
    const diagnosticTopic = `diagnostic.${streamType}`;
    const targetClients = Array.from(this.clients).filter(client => 
      client.subscribedTopics.has(diagnosticTopic)
    );

    console.log(`Broadcasting diagnostic ${message.type} to ${targetClients.length} clients (topic: ${diagnosticTopic})`);

    const eventName = message.type;
    const data = {
      ...message.data,
      timestamp: Date.now()
    };

    targetClients.forEach(client => {
      // Apply client-specific filters if they exist
      let shouldSend = true;
      if (client.diagnosticFilters && message.data?.streamId) {
        const filter = client.diagnosticFilters.get(message.data.streamId);
        if (filter) {
          shouldSend = this.matchesDiagnosticFilter(message, filter);
        }
      }
      
      if (shouldSend) {
        client.emit(eventName, data);
      }
    });
  }

  /**
   * Broadcast estimation updates to clients subscribed to a project
   */
  public broadcastToProject(projectId: string, message: WebSocketMessage): void {
    if (!this.io) return;

    const eventName = message.type;
    const data = {
      ...message.data,
      projectId,
      timestamp: Date.now()
    };

    // Use Socket.IO rooms for efficient broadcasting
    const estimationNamespace = this.io.of('/estimation');
    const roomName = `project:${projectId}`;
    
    console.log(`Broadcasting estimation update to project ${projectId} room: ${roomName}`);
    estimationNamespace.to(roomName).emit(eventName, data);

    // Also broadcast to main namespace clients subscribed to the project
    const targetClients = Array.from(this.clients).filter(client => 
      client.projectRooms.has(projectId)
    );

    targetClients.forEach(client => {
      client.emit(eventName, data);
    });
  }

  /**
   * Broadcast room-specific estimation updates
   */
  public broadcastToRoom(roomId: string, message: WebSocketMessage): void {
    if (!this.io) return;

    const eventName = message.type;
    const data = {
      ...message.data,
      roomId,
      timestamp: Date.now()
    };

    // Use Socket.IO rooms for efficient broadcasting
    const estimationNamespace = this.io.of('/estimation');
    const roomName = `room:${roomId}`;
    
    console.log(`Broadcasting room estimation update to room ${roomId} room: ${roomName}`);
    estimationNamespace.to(roomName).emit(eventName, data);

    // Also broadcast to main namespace clients subscribed to the room
    const targetClients = Array.from(this.clients).filter(client => 
      client.roomSubscriptions.has(roomId)
    );

    targetClients.forEach(client => {
      client.emit(eventName, data);
    });
  }

  /**
   * Get estimation subscription statistics
   */
  public getEstimationStats(): {
    totalClients: number;
    projectSubscriptions: Record<string, number>;
    roomSubscriptions: Record<string, number>;
  } {
    const projectSubscriptions: Record<string, number> = {};
    const roomSubscriptions: Record<string, number> = {};
    
    this.clients.forEach(client => {
      client.projectRooms.forEach(projectId => {
        projectSubscriptions[projectId] = (projectSubscriptions[projectId] || 0) + 1;
      });
      
      client.roomSubscriptions.forEach(roomId => {
        roomSubscriptions[roomId] = (roomSubscriptions[roomId] || 0) + 1;
      });
    });

    return {
      totalClients: this.clients.size,
      projectSubscriptions,
      roomSubscriptions
    };
  }

  private matchesDiagnosticFilter(message: WebSocketMessage, filter: any): boolean {
    if (!filter) return true;

    const data = message.data;
    if (!data) return true;

    // Filter by job ID
    if (filter.jobId && data.job?.id !== filter.jobId) {
      return false;
    }

    // Filter by queue name
    if (filter.queue && data.job?.queue !== filter.queue) {
      return false;
    }

    // Filter by log level
    if (filter.level && data.level !== filter.level) {
      return false;
    }

    // Filter by keyword (case-insensitive search in message content)
    if (filter.keyword) {
      const searchText = JSON.stringify(data).toLowerCase();
      if (!searchText.includes(filter.keyword.toLowerCase())) {
        return false;
      }
    }

    return true;
  }

  public getDiagnosticStats(): {
    totalClients: number;
    diagnosticSubscriptions: Record<string, number>;
    activeStreams: number;
  } {
    const diagnosticSubscriptions: Record<string, number> = {};
    let activeStreams = 0;
    
    this.clients.forEach(client => {
      client.subscribedTopics.forEach(topic => {
        if (topic.startsWith('diagnostic.')) {
          const streamType = topic.replace('diagnostic.', '');
          diagnosticSubscriptions[streamType] = (diagnosticSubscriptions[streamType] || 0) + 1;
          activeStreams++;
        }
      });
    });

    return {
      totalClients: this.clients.size,
      diagnosticSubscriptions,
      activeStreams
    };
  }

  public async setupRabbitMQConsumers(): Promise<void> {
    if (this.rabbitMQInitialized) {
      console.log('⚠️ WebSocket RabbitMQ consumers already initialized');
      return;
    }

    try {
      // Listen for processing progress updates
      await consumeMessages(QUEUES.AI_RESULTS, async (message) => {
        this.broadcast({
          type: 'processing.progress',
          data: message
        }, 'processing.progress');
      });

      // Listen for processing completion
      await consumeMessages(QUEUES.PROCESSING_COMPLETE, async (message) => {
        this.broadcast({
          type: 'processing.complete',
          data: message
        }, 'processing.complete');
      });

      // Listen for other events as needed
      this.rabbitMQInitialized = true;
      console.log('✅ WebSocket RabbitMQ consumers set up');
    } catch (error) {
      console.error('❌ Failed to setup WebSocket RabbitMQ consumers (non-fatal):', error);
      console.log('⚠️ WebSocket will work without RabbitMQ integration');
    }
  }

  public async setupRabbitMQConsumersGracefully(): Promise<boolean> {
    if (this.rabbitMQInitialized) {
      console.log('⚠️ WebSocket RabbitMQ consumers already initialized');
      return true;
    }

    try {
      await this.setupRabbitMQConsumers();
      return true;
    } catch (error) {
      console.error('❌ Failed to setup WebSocket RabbitMQ consumers gracefully:', error);
      return false;
    }
  }

  public getStats(): { totalClients: number; topicSubscriptions: Record<string, number> } {
    const topicSubscriptions: Record<string, number> = {};
    
    this.clients.forEach(client => {
      client.subscribedTopics.forEach(topic => {
        topicSubscriptions[topic] = (topicSubscriptions[topic] || 0) + 1;
      });
    });

    return {
      totalClients: this.clients.size,
      topicSubscriptions
    };
  }

  public close(): void {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
    this.clients.clear();
    console.log('Socket.IO server closed');
  }
}

// Singleton instance
export const webSocketService = new WebSocketService();