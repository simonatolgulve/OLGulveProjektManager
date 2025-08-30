import { Job } from 'bull';
import { diagnosticsService } from '../services/diagnostics';
import { webSocketService } from '../services/websocket';

/**
 * Diagnostics middleware for job processing
 * Tracks job lifecycle events and broadcasts real-time updates
 */
export class DiagnosticsMiddleware {
  private static instance: DiagnosticsMiddleware;

  public static getInstance(): DiagnosticsMiddleware {
    if (!DiagnosticsMiddleware.instance) {
      DiagnosticsMiddleware.instance = new DiagnosticsMiddleware();
    }
    return DiagnosticsMiddleware.instance;
  }

  constructor() {
    console.log('🔍 Diagnostics middleware initialized');
  }

  /**
   * Track job start event
   */
  public trackJobStart(job: Job): void {
    const jobSnapshot = {
      id: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      state: 'active',
      progress: 0,
      data: this.sanitizeJobData(job.data),
      attempts: job.attemptsMade,
      timestamp: new Date(job.timestamp)
    };

    // Emit to diagnostics service
    diagnosticsService.emit('job.started', jobSnapshot);

    // Broadcast via WebSocket
    webSocketService.broadcastToDiagnosticClients('job', {
      type: 'job.started',
      data: {
        job: jobSnapshot,
        timestamp: new Date().toISOString()
      }
    });

    console.log(`🔍 Job started tracked: ${job.name} (${job.id})`);
  }

  /**
   * Track job progress updates
   */
  public trackJobProgress(job: Job, progress: number): void {
    const progressData = {
      jobId: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      progress,
      timestamp: new Date().toISOString()
    };

    // Broadcast progress via WebSocket
    webSocketService.broadcastToDiagnosticClients('job', {
      type: 'job.progress',
      data: progressData
    });

    // Update progress in diagnostics service
    diagnosticsService.emit('job.progress', progressData);
  }

  /**
   * Track job completion
   */
  public trackJobCompletion(job: Job, result?: any): void {
    const duration = job.processedOn ? job.processedOn - job.timestamp : 0;
    
    const jobSnapshot = {
      id: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      state: 'completed',
      progress: 100,
      data: this.sanitizeJobData(job.data),
      attempts: job.attemptsMade,
      duration,
      result: this.sanitizeJobData(result),
      timestamp: new Date(job.timestamp),
      completedAt: job.processedOn ? new Date(job.processedOn) : new Date()
    };

    // Emit to diagnostics service
    diagnosticsService.emit('job.completed', jobSnapshot);

    // Broadcast via WebSocket
    webSocketService.broadcastToDiagnosticClients('job', {
      type: 'job.completed',
      data: {
        job: jobSnapshot,
        timestamp: new Date().toISOString()
      }
    });

    console.log(`✅ Job completion tracked: ${job.name} (${job.id}) - Duration: ${duration}ms`);
  }

  /**
   * Track job failure
   */
  public trackJobFailure(job: Job, error: Error): void {
    const duration = job.processedOn ? job.processedOn - job.timestamp : 0;
    
    const jobSnapshot = {
      id: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      state: 'failed',
      progress: job.progress(),
      data: this.sanitizeJobData(job.data),
      attempts: job.attemptsMade,
      duration,
      error: {
        message: error.message,
        stack: error.stack,
        name: error.name
      },
      timestamp: new Date(job.timestamp),
      failedAt: job.processedOn ? new Date(job.processedOn) : new Date()
    };

    // Emit to diagnostics service
    diagnosticsService.emit('job.failed', jobSnapshot, error);

    // Broadcast via WebSocket
    webSocketService.broadcastToDiagnosticClients('job', {
      type: 'job.failed',
      data: {
        job: jobSnapshot,
        error: {
          message: error.message,
          stack: error.stack
        },
        timestamp: new Date().toISOString()
      }
    });

    // Also broadcast to error stream
    webSocketService.broadcastToDiagnosticClients('error', {
      type: 'job.error',
      data: {
        job: jobSnapshot,
        error: {
          message: error.message,
          stack: error.stack,
          level: 'error'
        },
        timestamp: new Date().toISOString()
      }
    });

    console.error(`❌ Job failure tracked: ${job.name} (${job.id}) - Error: ${error.message}`);
  }

  /**
   * Track job retry
   */
  public trackJobRetry(job: Job): void {
    const retryData = {
      jobId: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      attempts: job.attemptsMade,
      maxAttempts: job.opts.attempts || 1,
      timestamp: new Date().toISOString()
    };

    // Broadcast retry via WebSocket
    webSocketService.broadcastToDiagnosticClients('job', {
      type: 'job.retry',
      data: retryData
    });

    diagnosticsService.emit('job.retry', retryData);

    console.log(`🔄 Job retry tracked: ${job.name} (${job.id}) - Attempt ${job.attemptsMade}`);
  }

  /**
   * Track job stalled event
   */
  public trackJobStalled(job: Job): void {
    const stalledData = {
      jobId: job.id!.toString(),
      name: job.name,
      queue: job.queue.name,
      timestamp: new Date().toISOString(),
      stalledAt: new Date().toISOString()
    };

    // Broadcast stalled event
    webSocketService.broadcastToDiagnosticClients('system', {
      type: 'job.stalled',
      data: stalledData
    });

    diagnosticsService.emit('job.stalled', stalledData);

    console.warn(`⚠️ Job stalled tracked: ${job.name} (${job.id})`);
  }

  /**
   * Track queue events
   */
  public trackQueueEvent(
    queueName: string, 
    eventType: 'paused' | 'resumed' | 'cleaned' | 'error',
    data?: any
  ): void {
    const queueEvent = {
      queue: queueName,
      eventType,
      data,
      timestamp: new Date().toISOString()
    };

    // Broadcast queue event
    webSocketService.broadcastToDiagnosticClients('queue', {
      type: `queue.${eventType}`,
      data: queueEvent
    });

    diagnosticsService.emit('queue.event', queueEvent);

    console.log(`📋 Queue event tracked: ${queueName} - ${eventType}`);
  }

  /**
   * Track system events
   */
  public trackSystemEvent(
    eventType: 'startup' | 'shutdown' | 'memory_warning' | 'performance_degradation',
    data?: any
  ): void {
    const systemEvent = {
      eventType,
      data,
      timestamp: new Date().toISOString(),
      systemInfo: {
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        cpuUsage: process.cpuUsage()
      }
    };

    // Broadcast system event
    webSocketService.broadcastToDiagnosticClients('system', {
      type: `system.${eventType}`,
      data: systemEvent
    });

    diagnosticsService.emit('system.event', systemEvent);

    console.log(`🖥️ System event tracked: ${eventType}`);
  }

  /**
   * Track custom diagnostic events
   */
  public trackCustomEvent(
    category: 'job' | 'queue' | 'system' | 'error',
    eventType: string,
    data: any
  ): void {
    const customEvent = {
      category,
      eventType,
      data,
      timestamp: new Date().toISOString()
    };

    // Broadcast custom event
    webSocketService.broadcastToDiagnosticClients(category, {
      type: `custom.${eventType}`,
      data: customEvent
    });

    diagnosticsService.emit('custom.event', customEvent);

    console.log(`🔧 Custom event tracked: ${category}.${eventType}`);
  }

  /**
   * Create job wrapper for automatic tracking
   */
  public wrapJobProcessor<T>(
    processor: (job: Job<T>) => Promise<any>
  ): (job: Job<T>) => Promise<any> {
    return async (job: Job<T>) => {
      try {
        // Track job start
        this.trackJobStart(job);

        // Execute original processor with progress tracking
        const result = await processor(job);

        // Track successful completion
        this.trackJobCompletion(job, result);

        return result;
      } catch (error) {
        // Track failure
        this.trackJobFailure(job, error as Error);
        throw error; // Re-throw the error
      }
    };
  }

  /**
   * Create queue wrapper for automatic event tracking
   */
  public wrapQueue(queue: any): any {
    const originalOn = queue.on.bind(queue);
    
    // Override the 'on' method to track events
    queue.on = (eventName: string, handler: Function) => {
      const wrappedHandler = (...args: any[]) => {
        // Track specific queue events
        switch (eventName) {
          case 'paused':
            this.trackQueueEvent(queue.name, 'paused');
            break;
          case 'resumed':
            this.trackQueueEvent(queue.name, 'resumed');
            break;
          case 'error':
            this.trackQueueEvent(queue.name, 'error', { error: args[0]?.message });
            break;
          case 'stalled':
            if (args[0]) {
              this.trackJobStalled(args[0]);
            }
            break;
        }
        
        // Call original handler
        return handler(...args);
      };
      
      return originalOn(eventName, wrappedHandler);
    };

    return queue;
  }

  /**
   * Sanitize job data for logging (remove sensitive information)
   */
  private sanitizeJobData(data: any): any {
    if (!data || typeof data !== 'object') {
      return data;
    }

    const sanitized = { ...data };
    
    // Remove common sensitive fields
    const sensitiveFields = [
      'password', 'token', 'apiKey', 'secret', 'privateKey',
      'authorization', 'auth', 'credentials', 'key'
    ];
    
    Object.keys(sanitized).forEach(key => {
      const lowerKey = key.toLowerCase();
      if (sensitiveFields.some(field => lowerKey.includes(field))) {
        sanitized[key] = '[REDACTED]';
      }
    });

    return sanitized;
  }

  /**
   * Get diagnostic statistics
   */
  public getStats(): {
    eventsTracked: number;
    activeStreams: number;
    lastEventTime: Date | null;
  } {
    return {
      eventsTracked: 0, // Would track this in real implementation
      activeStreams: 0, // Would get from diagnostics service
      lastEventTime: new Date()
    };
  }
}

// Export singleton instance
export const diagnosticsMiddleware = DiagnosticsMiddleware.getInstance();