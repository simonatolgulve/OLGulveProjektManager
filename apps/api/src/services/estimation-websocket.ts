import { Server } from 'socket.io';
import { Server as HttpServer } from 'http';
import { estimationEngine, EstimationContext, EstimationResult } from './estimation-engine';
import { z } from 'zod';

// Message schemas for type safety
const estimationRequestSchema = z.object({
  projectId: z.string().cuid(),
  roomId: z.string().cuid().optional(),
  sessionId: z.string(),
  triggerType: z.enum(['specification_change', 'room_update', 'manual_refresh']).default('manual_refresh'),
  changeContext: z.object({
    specificationId: z.string().optional(),
    changedFields: z.array(z.string()).optional(),
    previousValues: z.record(z.any()).optional()
  }).optional()
});

const subscriptionRequestSchema = z.object({
  projectId: z.string().cuid(),
  roomId: z.string().cuid().optional(),
  sessionId: z.string()
});

type EstimationRequest = z.infer<typeof estimationRequestSchema>;
type SubscriptionRequest = z.infer<typeof subscriptionRequestSchema>;

interface ClientSubscription {
  projectId: string;
  roomId?: string;
  sessionId: string;
}

interface EstimationClient {
  id: string;
  userId?: string;
  subscriptions: Set<string>;
  lastActivity: Date;
  debounceTimers: Map<string, NodeJS.Timeout>;
}

export class EstimationWebSocketService {
  private io: Server | null = null;
  private clients = new Map<string, EstimationClient>();
  private subscriptionsByProject = new Map<string, Set<string>>(); // projectId -> clientIds
  private debounceDelay = 500; // ms to debounce rapid changes

  /**
   * Initialize Socket.IO server
   */
  initialize(server: HttpServer): void {
    this.io = new Server(server, {
      path: '/ws/estimation',
      cors: {
        origin: process.env.NODE_ENV === 'production' 
          ? process.env.FRONTEND_URL || false
          : ['http://localhost:3000', 'http://127.0.0.1:3000'],
        credentials: true
      },
      pingTimeout: 60000,
      pingInterval: 25000
    });

    this.setupEventHandlers();
    console.log('✅ Estimation WebSocket service initialized on /ws/estimation');
  }

  /**
   * Setup Socket.IO event handlers
   */
  private setupEventHandlers(): void {
    if (!this.io) return;

    this.io.on('connection', (socket) => {
      const client: EstimationClient = {
        id: socket.id,
        userId: socket.handshake.query.userId as string || undefined,
        subscriptions: new Set(),
        lastActivity: new Date(),
        debounceTimers: new Map()
      };

      this.clients.set(socket.id, client);
      console.log(`EstimationWS: Client connected ${socket.id} (${this.clients.size} total)`);

      // Send welcome message
      socket.emit('estimation:connected', {
        clientId: socket.id,
        timestamp: new Date().toISOString()
      });

      // Handle subscription to project estimations
      socket.on('estimation:subscribe', async (data: any) => {
        try {
          const request = subscriptionRequestSchema.parse(data);
          await this.handleSubscription(socket.id, request);
        } catch (error) {
          socket.emit('estimation:error', {
            message: 'Invalid subscription request',
            error: error.message
          });
        }
      });

      // Handle unsubscription
      socket.on('estimation:unsubscribe', async (data: any) => {
        try {
          const request = subscriptionRequestSchema.parse(data);
          await this.handleUnsubscription(socket.id, request);
        } catch (error) {
          socket.emit('estimation:error', {
            message: 'Invalid unsubscription request',
            error: error.message
          });
        }
      });

      // Handle real-time estimation requests
      socket.on('estimation:calculate', async (data: any) => {
        try {
          const request = estimationRequestSchema.parse(data);
          await this.handleEstimationRequest(socket.id, request);
        } catch (error) {
          socket.emit('estimation:error', {
            message: 'Invalid estimation request',
            error: error.message
          });
        }
      });

      // Handle specification changes (triggers real-time updates)
      socket.on('specification:changed', async (data: any) => {
        try {
          const request = estimationRequestSchema.parse({
            ...data,
            triggerType: 'specification_change'
          });
          await this.handleEstimationUpdate(socket.id, request);
        } catch (error) {
          console.error('Specification change handling error:', error);
        }
      });

      // Handle room dimension changes
      socket.on('room:changed', async (data: any) => {
        try {
          const request = estimationRequestSchema.parse({
            ...data,
            triggerType: 'room_update'
          });
          await this.handleEstimationUpdate(socket.id, request);
        } catch (error) {
          console.error('Room change handling error:', error);
        }
      });

      // Handle client disconnect
      socket.on('disconnect', () => {
        this.handleClientDisconnect(socket.id);
      });

      // Handle errors
      socket.on('error', (error) => {
        console.error(`EstimationWS: Socket error for client ${socket.id}:`, error);
      });
    });
  }

  /**
   * Handle subscription to project estimations
   */
  private async handleSubscription(clientId: string, request: SubscriptionRequest): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    const subscriptionKey = this.getSubscriptionKey(request.projectId, request.roomId);
    client.subscriptions.add(subscriptionKey);
    client.lastActivity = new Date();

    // Track project subscriptions
    if (!this.subscriptionsByProject.has(request.projectId)) {
      this.subscriptionsByProject.set(request.projectId, new Set());
    }
    this.subscriptionsByProject.get(request.projectId)!.add(clientId);

    // Send initial estimation
    const context: EstimationContext = {
      projectId: request.projectId,
      roomId: request.roomId,
      sessionId: request.sessionId,
      userId: client.userId
    };

    try {
      const result = await estimationEngine.calculateEstimation(context);
      this.emitToClient(clientId, 'estimation:initial', result);
      console.log(`EstimationWS: Client ${clientId} subscribed to ${subscriptionKey}`);
    } catch (error) {
      this.emitToClient(clientId, 'estimation:error', {
        message: 'Failed to calculate initial estimation',
        error: error.message
      });
    }
  }

  /**
   * Handle unsubscription
   */
  private async handleUnsubscription(clientId: string, request: SubscriptionRequest): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    const subscriptionKey = this.getSubscriptionKey(request.projectId, request.roomId);
    client.subscriptions.delete(subscriptionKey);

    // Remove from project subscriptions if no more subscriptions for this project
    const hasOtherProjectSubscriptions = Array.from(client.subscriptions).some(
      key => key.startsWith(`${request.projectId}:`)
    );
    
    if (!hasOtherProjectSubscriptions) {
      const projectSubscriptions = this.subscriptionsByProject.get(request.projectId);
      if (projectSubscriptions) {
        projectSubscriptions.delete(clientId);
        if (projectSubscriptions.size === 0) {
          this.subscriptionsByProject.delete(request.projectId);
        }
      }
    }

    console.log(`EstimationWS: Client ${clientId} unsubscribed from ${subscriptionKey}`);
  }

  /**
   * Handle immediate estimation request
   */
  private async handleEstimationRequest(clientId: string, request: EstimationRequest): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.lastActivity = new Date();

    const context: EstimationContext = {
      projectId: request.projectId,
      roomId: request.roomId,
      sessionId: request.sessionId,
      userId: client.userId
    };

    // Clear any pending debounced calculation for this context
    const contextKey = this.getSubscriptionKey(context.projectId, context.roomId);
    const existingTimer = client.debounceTimers.get(contextKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      client.debounceTimers.delete(contextKey);
    }

    try {
      // Send calculation start indicator
      this.emitToClient(clientId, 'estimation:calculating', { context });

      const result = await estimationEngine.calculateEstimation(context);
      
      // Save to history for significant changes
      if (request.triggerType === 'specification_change') {
        await estimationEngine.saveToHistory(result);
      }

      this.emitToClient(clientId, 'estimation:result', result);
      
    } catch (error) {
      this.emitToClient(clientId, 'estimation:error', {
        message: 'Failed to calculate estimation',
        error: error.message,
        context
      });
    }
  }

  /**
   * Handle debounced estimation updates (for rapid changes)
   */
  private async handleEstimationUpdate(clientId: string, request: EstimationRequest): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.lastActivity = new Date();
    
    const contextKey = this.getSubscriptionKey(request.projectId, request.roomId);
    
    // Clear existing timer for this context
    const existingTimer = client.debounceTimers.get(contextKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Set new debounced timer
    const timer = setTimeout(async () => {
      client.debounceTimers.delete(contextKey);
      await this.handleEstimationRequest(clientId, request);
    }, this.debounceDelay);

    client.debounceTimers.set(contextKey, timer);

    // Send immediate feedback that change was detected
    this.emitToClient(clientId, 'estimation:change_detected', {
      projectId: request.projectId,
      roomId: request.roomId,
      triggerType: request.triggerType,
      changeContext: request.changeContext
    });
  }

  /**
   * Broadcast estimation update to all subscribed clients
   */
  async broadcastEstimationUpdate(
    projectId: string, 
    roomId?: string, 
    triggerType: string = 'external_change'
  ): Promise<void> {
    const subscribedClients = this.getSubscribedClients(projectId, roomId);
    
    if (subscribedClients.length === 0) return;

    console.log(`EstimationWS: Broadcasting update to ${subscribedClients.length} clients for project ${projectId}${roomId ? `, room ${roomId}` : ''}`);

    // Clear cache for affected estimations
    await estimationEngine.clearCache(projectId, roomId);

    // Send updates to all subscribed clients
    await Promise.all(
      subscribedClients.map(async (clientId) => {
        const client = this.clients.get(clientId);
        if (!client) return;

        const context: EstimationContext = {
          projectId,
          roomId,
          sessionId: `broadcast_${Date.now()}`,
          userId: client.userId
        };

        try {
          const result = await estimationEngine.calculateEstimation(context);
          this.emitToClient(clientId, 'estimation:broadcast_update', {
            ...result,
            triggerType
          });
        } catch (error) {
          this.emitToClient(clientId, 'estimation:error', {
            message: 'Failed to calculate broadcasted estimation',
            error: error.message,
            context
          });
        }
      })
    );
  }

  /**
   * Get clients subscribed to a project/room
   */
  private getSubscribedClients(projectId: string, roomId?: string): string[] {
    const subscriptionKey = this.getSubscriptionKey(projectId, roomId);
    const allProjectClients = this.subscriptionsByProject.get(projectId) || new Set();
    
    return Array.from(allProjectClients).filter(clientId => {
      const client = this.clients.get(clientId);
      return client && client.subscriptions.has(subscriptionKey);
    });
  }

  /**
   * Handle client disconnect
   */
  private handleClientDisconnect(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    // Clear all debounce timers
    client.debounceTimers.forEach(timer => clearTimeout(timer));
    client.debounceTimers.clear();

    // Remove from project subscriptions
    client.subscriptions.forEach(subscriptionKey => {
      const projectId = subscriptionKey.split(':')[0];
      const projectSubscriptions = this.subscriptionsByProject.get(projectId);
      if (projectSubscriptions) {
        projectSubscriptions.delete(clientId);
        if (projectSubscriptions.size === 0) {
          this.subscriptionsByProject.delete(projectId);
        }
      }
    });

    this.clients.delete(clientId);
    console.log(`EstimationWS: Client disconnected ${clientId} (${this.clients.size} total)`);
  }

  /**
   * Helper methods
   */
  private getSubscriptionKey(projectId: string, roomId?: string): string {
    return roomId ? `${projectId}:${roomId}` : `${projectId}:all`;
  }

  private emitToClient(clientId: string, event: string, data: any): void {
    if (this.io) {
      this.io.to(clientId).emit(event, {
        ...data,
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get service statistics
   */
  getStats() {
    const subscriptionCounts = new Map<string, number>();
    
    this.clients.forEach(client => {
      client.subscriptions.forEach(subscription => {
        const count = subscriptionCounts.get(subscription) || 0;
        subscriptionCounts.set(subscription, count + 1);
      });
    });

    return {
      totalClients: this.clients.size,
      totalProjects: this.subscriptionsByProject.size,
      subscriptionCounts: Object.fromEntries(subscriptionCounts),
      activeDebounceTimers: Array.from(this.clients.values()).reduce(
        (total, client) => total + client.debounceTimers.size, 0
      )
    };
  }

  /**
   * Close the WebSocket service
   */
  close(): void {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
    
    // Clear all timers
    this.clients.forEach(client => {
      client.debounceTimers.forEach(timer => clearTimeout(timer));
    });
    
    this.clients.clear();
    this.subscriptionsByProject.clear();
    console.log('EstimationWS: Service closed');
  }
}

// Singleton instance
export const estimationWebSocketService = new EstimationWebSocketService();