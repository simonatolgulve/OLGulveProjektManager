import { Client } from 'pg';
import { estimationEngine } from './estimation-engine';

export class EstimationCacheListener {
  private client: Client | null = null;
  private isListening = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 5000; // 5 seconds

  constructor() {
    this.setupDatabaseListener();
  }

  /**
   * Setup PostgreSQL LISTEN connection for cache invalidation
   */
  private async setupDatabaseListener(): Promise<void> {
    try {
      this.client = new Client({
        connectionString: process.env.DATABASE_URL,
        application_name: 'estimation-cache-listener'
      });

      await this.client.connect();
      console.log('EstimationCacheListener: Connected to PostgreSQL');

      // Listen for estimation cache invalidation notifications
      await this.client.query('LISTEN estimation_cache_invalidate');
      
      this.client.on('notification', this.handleCacheInvalidation.bind(this));
      this.client.on('error', this.handleConnectionError.bind(this));
      this.client.on('end', this.handleConnectionEnd.bind(this));

      this.isListening = true;
      this.reconnectAttempts = 0;
      
      console.log('EstimationCacheListener: Started listening for cache invalidation events');

    } catch (error) {
      console.error('EstimationCacheListener: Failed to setup database listener:', error);
      this.scheduleReconnect();
    }
  }

  /**
   * Handle cache invalidation notifications from database triggers
   */
  private async handleCacheInvalidation(msg: any): Promise<void> {
    try {
      if (msg.channel !== 'estimation_cache_invalidate') {
        return;
      }

      const payload = JSON.parse(msg.payload);
      const { roomId, action, timestamp } = payload;

      console.log(`EstimationCacheListener: Received ${action} notification for room ${roomId}`);

      // Handle the cache invalidation
      await estimationEngine.handleRoomSpecificationChange(roomId);

      // Log the action
      console.log(`EstimationCacheListener: Cache invalidated for room ${roomId} (${action})`);

    } catch (error) {
      console.error('EstimationCacheListener: Error handling cache invalidation:', error);
    }
  }

  /**
   * Handle connection errors
   */
  private handleConnectionError(error: Error): void {
    console.error('EstimationCacheListener: Database connection error:', error);
    this.isListening = false;
    this.scheduleReconnect();
  }

  /**
   * Handle connection end
   */
  private handleConnectionEnd(): void {
    console.warn('EstimationCacheListener: Database connection ended');
    this.isListening = false;
    this.scheduleReconnect();
  }

  /**
   * Schedule reconnection attempt
   */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('EstimationCacheListener: Max reconnection attempts reached. Stopping listener.');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;

    console.log(`EstimationCacheListener: Scheduling reconnection attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);

    setTimeout(async () => {
      console.log(`EstimationCacheListener: Attempting reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);
      await this.setupDatabaseListener();
    }, delay);
  }

  /**
   * Check if listener is active
   */
  public isActive(): boolean {
    return this.isListening && this.client !== null;
  }

  /**
   * Get connection status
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
   * Gracefully shutdown the listener
   */
  public async shutdown(): Promise<void> {
    console.log('EstimationCacheListener: Shutting down...');
    
    this.isListening = false;
    
    if (this.client) {
      try {
        await this.client.query('UNLISTEN estimation_cache_invalidate');
        await this.client.end();
        console.log('EstimationCacheListener: Database connection closed');
      } catch (error) {
        console.error('EstimationCacheListener: Error during shutdown:', error);
      }
      this.client = null;
    }
  }

  /**
   * Force reconnection (useful for testing)
   */
  public async forceReconnect(): Promise<void> {
    console.log('EstimationCacheListener: Forcing reconnection...');
    
    if (this.client) {
      try {
        await this.client.end();
      } catch (error) {
        console.warn('EstimationCacheListener: Error closing existing connection:', error);
      }
    }
    
    this.reconnectAttempts = 0;
    await this.setupDatabaseListener();
  }
}

// Singleton instance
export const estimationCacheListener = new EstimationCacheListener();

// Graceful shutdown handling
process.on('SIGTERM', async () => {
  await estimationCacheListener.shutdown();
});

process.on('SIGINT', async () => {
  await estimationCacheListener.shutdown();
});