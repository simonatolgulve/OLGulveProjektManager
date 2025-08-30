import { Client } from 'pg';
import { webSocketService } from './websocket';
import { estimationEngine } from './estimation-engine';

interface EstimationUpdate {
  projectId?: string;
  roomId?: string;
  type: 'specification_change' | 'room_measurement' | 'pricing_update' | 'line_item_change';
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  timestamp: number;
  data?: any;
}

interface ProjectEstimationSummary {
  projectId: string;
  totalCost: number;
  totalItems: number;
  roomCount: number;
  lastUpdated: string;
  breakdown: {
    materials: number;
    labor: number;
    overhead: number;
  };
}

interface RoomEstimationUpdate {
  roomId: string;
  projectId: string;
  roomName: string;
  roomType: string;
  specifications: Array<{
    id: string;
    specType: string;
    material: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    unitOfMeasure: string;
  }>;
  totalCost: number;
  lastUpdated: string;
}

export class EstimationRealtimeService {
  private client: Client | null = null;
  private isListening = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 5000;

  constructor() {
    this.setupDatabaseListener();
  }

  /**
   * Setup PostgreSQL LISTEN connection for real-time estimation updates
   */
  private async setupDatabaseListener(): Promise<void> {
    try {
      this.client = new Client({
        connectionString: process.env.DATABASE_URL,
        application_name: 'estimation-realtime-service'
      });

      await this.client.connect();
      console.log('EstimationRealtimeService: Connected to PostgreSQL');

      // Listen for estimation cache invalidation notifications
      await this.client.query('LISTEN estimation_cache_invalidate');
      // Listen for line item changes
      await this.client.query('LISTEN estimation_line_item_changes');
      // Listen for project estimation changes
      await this.client.query('LISTEN estimation_project_changes');
      
      this.client.on('notification', this.handleEstimationUpdate.bind(this));
      this.client.on('error', this.handleConnectionError.bind(this));
      this.client.on('end', this.handleConnectionEnd.bind(this));

      this.isListening = true;
      this.reconnectAttempts = 0;
      
      console.log('EstimationRealtimeService: Started listening for estimation updates');

    } catch (error) {
      console.error('EstimationRealtimeService: Failed to setup database listener:', error);
      this.scheduleReconnect();
    }
  }

  /**
   * Handle estimation update notifications from database triggers
   */
  private async handleEstimationUpdate(msg: any): Promise<void> {
    try {
      console.log(`EstimationRealtimeService: Received notification on channel: ${msg.channel}`);
      
      if (msg.channel === 'estimation_cache_invalidate') {
        await this.handleCacheInvalidation(msg);
      } else if (msg.channel === 'estimation_line_item_changes') {
        await this.handleLineItemChange(msg);
      } else if (msg.channel === 'estimation_project_changes') {
        await this.handleProjectEstimationChange(msg);
      }

    } catch (error) {
      console.error('EstimationRealtimeService: Error handling estimation update:', error);
    }
  }

  /**
   * Handle cache invalidation notifications
   */
  private async handleCacheInvalidation(msg: any): Promise<void> {
    try {
      const payload = JSON.parse(msg.payload);
      const { roomId, action, timestamp } = payload;

      console.log(`EstimationRealtimeService: Cache invalidation for room ${roomId} (${action})`);

      // Get updated room estimation data
      const roomUpdate = await this.getRoomEstimationUpdate(roomId);
      if (!roomUpdate) {
        console.warn(`EstimationRealtimeService: Could not get room data for ${roomId}`);
        return;
      }

      // Broadcast room-specific update
      webSocketService.broadcastToRoom(roomId, {
        type: 'estimation:result',
        data: {
          ...roomUpdate,
          updateType: 'specification_change',
          action,
          timestamp: new Date().toISOString()
        }
      });

      // Get and broadcast project-level update
      const projectUpdate = await this.getProjectEstimationSummary(roomUpdate.projectId);
      if (projectUpdate) {
        webSocketService.broadcastToProject(roomUpdate.projectId, {
          type: 'estimation:broadcast_update',
          data: {
            ...projectUpdate,
            updateType: 'room_specification_change',
            affectedRoomId: roomId,
            action,
            timestamp: new Date().toISOString()
          }
        });
      }

      // Trigger cache invalidation in estimation engine
      await estimationEngine.handleRoomSpecificationChange(roomId);

    } catch (error) {
      console.error('EstimationRealtimeService: Error handling cache invalidation:', error);
    }
  }

  /**
   * Handle line item change notifications  
   */
  private async handleLineItemChange(msg: any): Promise<void> {
    try {
      const payload = JSON.parse(msg.payload);
      const { estimateId, projectId, lineItemId, action, timestamp } = payload;

      console.log(`EstimationRealtimeService: Line item change for estimate ${estimateId} (${action})`);

      // Get updated project estimation
      const projectUpdate = await this.getProjectEstimationSummary(projectId);
      if (projectUpdate) {
        webSocketService.broadcastToProject(projectId, {
          type: 'estimation:broadcast_update',
          data: {
            ...projectUpdate,
            updateType: 'line_item_change',
            affectedEstimateId: estimateId,
            affectedLineItemId: lineItemId,
            action,
            timestamp: new Date().toISOString()
          }
        });
      }

    } catch (error) {
      console.error('EstimationRealtimeService: Error handling line item change:', error);
    }
  }

  /**
   * Handle project estimation change notifications
   */
  private async handleProjectEstimationChange(msg: any): Promise<void> {
    try {
      const payload = JSON.parse(msg.payload);
      const { projectId, estimateId, action, timestamp } = payload;

      console.log(`EstimationRealtimeService: Project estimation change for project ${projectId} (${action})`);

      // Get updated project estimation
      const projectUpdate = await this.getProjectEstimationSummary(projectId);
      if (projectUpdate) {
        webSocketService.broadcastToProject(projectId, {
          type: 'estimation:broadcast_update',
          data: {
            ...projectUpdate,
            updateType: 'project_estimation_change',
            affectedEstimateId: estimateId,
            action,
            timestamp: new Date().toISOString()
          }
        });
      }

    } catch (error) {
      console.error('EstimationRealtimeService: Error handling project estimation change:', error);
    }
  }

  /**
   * Get detailed room estimation update data
   */
  private async getRoomEstimationUpdate(roomId: string): Promise<RoomEstimationUpdate | null> {
    try {
      // Use a separate client for queries to avoid interfering with notifications
      const queryClient = new Client({
        connectionString: process.env.DATABASE_URL
      });
      
      await queryClient.connect();

      const result = await queryClient.query(`
        SELECT 
          r.id as room_id,
          r.name as room_name,
          r.room_type,
          r.project_id,
          COALESCE(
            json_agg(
              json_build_object(
                'id', rs.id,
                'specType', rs.spec_type,
                'material', rs.material,
                'quantity', rs.quantity,
                'unitPrice', rs.unit_price,
                'totalPrice', rs.total_price,
                'unitOfMeasure', rs.unit_of_measure
              )
            ) FILTER (WHERE rs.id IS NOT NULL),
            '[]'
          ) as specifications,
          COALESCE(SUM(rs.total_price), 0) as total_cost
        FROM rooms r
        LEFT JOIN room_specifications rs ON r.id = rs.room_id
        WHERE r.id = $1
        GROUP BY r.id, r.name, r.room_type, r.project_id
      `, [roomId]);

      await queryClient.end();

      if (result.rows.length === 0) {
        return null;
      }

      const row = result.rows[0];
      return {
        roomId: row.room_id,
        projectId: row.project_id,
        roomName: row.room_name,
        roomType: row.room_type,
        specifications: row.specifications || [],
        totalCost: parseFloat(row.total_cost) || 0,
        lastUpdated: new Date().toISOString()
      };

    } catch (error) {
      console.error('EstimationRealtimeService: Error getting room estimation data:', error);
      return null;
    }
  }

  /**
   * Get project estimation summary
   */
  private async getProjectEstimationSummary(projectId: string): Promise<ProjectEstimationSummary | null> {
    try {
      const queryClient = new Client({
        connectionString: process.env.DATABASE_URL
      });
      
      await queryClient.connect();

      const result = await queryClient.query(`
        SELECT 
          p.id as project_id,
          COUNT(DISTINCT r.id) as room_count,
          COUNT(DISTINCT rs.id) as total_items,
          COALESCE(SUM(rs.total_price), 0) as total_cost,
          COALESCE(SUM(CASE WHEN rs.spec_type IN ('flooring', 'baseboard', 'trim', 'paint') THEN rs.total_price END), 0) as materials_cost,
          COALESCE(SUM(CASE WHEN rs.spec_type = 'labor' THEN rs.total_price END), 0) as labor_cost,
          COALESCE(SUM(CASE WHEN rs.spec_type = 'overhead' THEN rs.total_price END), 0) as overhead_cost
        FROM projects p
        LEFT JOIN rooms r ON p.id = r.project_id
        LEFT JOIN room_specifications rs ON r.id = rs.room_id
        WHERE p.id = $1
        GROUP BY p.id
      `, [projectId]);

      await queryClient.end();

      if (result.rows.length === 0) {
        return null;
      }

      const row = result.rows[0];
      const totalCost = parseFloat(row.total_cost) || 0;
      const materialsCost = parseFloat(row.materials_cost) || 0;
      const laborCost = parseFloat(row.labor_cost) || 0;
      const overheadCost = parseFloat(row.overhead_cost) || 0;

      return {
        projectId: row.project_id,
        totalCost,
        totalItems: parseInt(row.total_items) || 0,
        roomCount: parseInt(row.room_count) || 0,
        lastUpdated: new Date().toISOString(),
        breakdown: {
          materials: materialsCost,
          labor: laborCost,
          overhead: overheadCost
        }
      };

    } catch (error) {
      console.error('EstimationRealtimeService: Error getting project estimation summary:', error);
      return null;
    }
  }

  /**
   * Handle connection errors
   */
  private handleConnectionError(error: Error): void {
    console.error('EstimationRealtimeService: Database connection error:', error);
    this.isListening = false;
    this.scheduleReconnect();
  }

  /**
   * Handle connection end
   */
  private handleConnectionEnd(): void {
    console.warn('EstimationRealtimeService: Database connection ended');
    this.isListening = false;
    this.scheduleReconnect();
  }

  /**
   * Schedule reconnection attempt
   */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('EstimationRealtimeService: Max reconnection attempts reached. Stopping listener.');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;

    console.log(`EstimationRealtimeService: Scheduling reconnection attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);

    setTimeout(async () => {
      console.log(`EstimationRealtimeService: Attempting reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);
      await this.setupDatabaseListener();
    }, delay);
  }

  /**
   * Manually trigger estimation update broadcast (for testing or manual triggers)
   */
  public async broadcastEstimationUpdate(projectId: string): Promise<void> {
    try {
      const projectUpdate = await this.getProjectEstimationSummary(projectId);
      if (projectUpdate) {
        webSocketService.broadcastToProject(projectId, {
          type: 'estimation:broadcast_update',
          data: {
            ...projectUpdate,
            updateType: 'manual_refresh',
            timestamp: new Date().toISOString()
          }
        });
      }
    } catch (error) {
      console.error('EstimationRealtimeService: Error broadcasting manual update:', error);
    }
  }

  /**
   * Check if listener is active
   */
  public isActive(): boolean {
    return this.isListening && this.client !== null;
  }

  /**
   * Get service status
   */
  public getStatus(): {
    isListening: boolean;
    reconnectAttempts: number;
    hasClient: boolean;
  } {
    return {
      isListening: this.isListening,
      reconnectAttempts: this.reconnectAttempts,
      hasClient: this.client !== null
    };
  }

  /**
   * Gracefully shutdown the service
   */
  public async shutdown(): Promise<void> {
    console.log('EstimationRealtimeService: Shutting down...');
    
    this.isListening = false;
    
    if (this.client) {
      try {
        await this.client.query('UNLISTEN estimation_cache_invalidate');
        await this.client.query('UNLISTEN estimation_line_item_changes');
        await this.client.query('UNLISTEN estimation_project_changes');
        await this.client.end();
        console.log('EstimationRealtimeService: Database connection closed');
      } catch (error) {
        console.error('EstimationRealtimeService: Error during shutdown:', error);
      }
      this.client = null;
    }
  }

  /**
   * Force reconnection (useful for testing)
   */
  public async forceReconnect(): Promise<void> {
    console.log('EstimationRealtimeService: Forcing reconnection...');
    
    if (this.client) {
      try {
        await this.client.end();
      } catch (error) {
        console.warn('EstimationRealtimeService: Error closing existing connection:', error);
      }
    }
    
    this.reconnectAttempts = 0;
    await this.setupDatabaseListener();
  }
}

// Singleton instance
export const estimationRealtimeService = new EstimationRealtimeService();

// Graceful shutdown handling
process.on('SIGTERM', async () => {
  await estimationRealtimeService.shutdown();
});

process.on('SIGINT', async () => {
  await estimationRealtimeService.shutdown();
});