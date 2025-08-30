// Performance Profiling Middleware for Node.js API
// Provides CPU profiling, memory tracking, and performance metrics

import { Request, Response, NextFunction } from 'express';
import * as os from 'os';
import * as v8 from 'v8';
import { performance, PerformanceObserver } from 'perf_hooks';
import { EventEmitter } from 'events';

// Performance metrics collector
export class PerformanceCollector extends EventEmitter {
  private metrics: Map<string, any[]> = new Map();
  private heapSnapshots: any[] = [];
  private cpuProfiles: any[] = [];
  
  constructor() {
    super();
    this.initializeObservers();
  }
  
  private initializeObservers() {
    // Monitor garbage collection
    const obs = new PerformanceObserver((items) => {
      items.getEntries().forEach((entry) => {
        if (entry.entryType === 'gc') {
          this.recordGC(entry);
        }
      });
    });
    
    obs.observe({ entryTypes: ['gc'] });
  }
  
  private recordGC(entry: any) {
    const gcMetrics = this.metrics.get('gc') || [];
    gcMetrics.push({
      timestamp: Date.now(),
      duration: entry.duration,
      type: entry.kind,
    });
    this.metrics.set('gc', gcMetrics);
  }
  
  public captureHeapSnapshot() {
    const snapshot = v8.getHeapSnapshot();
    const chunks: any[] = [];
    
    snapshot.on('data', (chunk) => chunks.push(chunk));
    snapshot.on('end', () => {
      this.heapSnapshots.push({
        timestamp: Date.now(),
        data: Buffer.concat(chunks).toString(),
      });
    });
  }
  
  public getMemoryUsage() {
    const memUsage = process.memoryUsage();
    const systemMem = {
      total: os.totalmem(),
      free: os.freemem(),
      used: os.totalmem() - os.freemem(),
    };
    
    return {
      process: {
        rss: memUsage.rss / 1024 / 1024, // MB
        heapTotal: memUsage.heapTotal / 1024 / 1024,
        heapUsed: memUsage.heapUsed / 1024 / 1024,
        external: memUsage.external / 1024 / 1024,
        arrayBuffers: memUsage.arrayBuffers / 1024 / 1024,
      },
      system: {
        total: systemMem.total / 1024 / 1024,
        free: systemMem.free / 1024 / 1024,
        used: systemMem.used / 1024 / 1024,
        usedPercent: (systemMem.used / systemMem.total) * 100,
      },
      v8: v8.getHeapStatistics(),
    };
  }
  
  public getCPUUsage() {
    const cpuUsage = process.cpuUsage();
    const cpus = os.cpus();
    
    return {
      process: {
        user: cpuUsage.user / 1000, // Convert to milliseconds
        system: cpuUsage.system / 1000,
      },
      system: cpus.map(cpu => ({
        model: cpu.model,
        speed: cpu.speed,
        times: cpu.times,
      })),
      loadAverage: os.loadavg(),
    };
  }
  
  public getMetrics() {
    return {
      memory: this.getMemoryUsage(),
      cpu: this.getCPUUsage(),
      gc: this.metrics.get('gc') || [],
      uptime: process.uptime(),
      pid: process.pid,
      platform: process.platform,
      nodeVersion: process.version,
    };
  }
  
  public reset() {
    this.metrics.clear();
    this.heapSnapshots = [];
    this.cpuProfiles = [];
  }
}

// Global performance collector instance
const performanceCollector = new PerformanceCollector();

// Performance profiling middleware
export function performanceProfilingMiddleware(options: {
  enabled?: boolean;
  sampleRate?: number;
  slowRequestThreshold?: number;
  captureHeapSnapshot?: boolean;
} = {}) {
  const {
    enabled = process.env.PERFORMANCE_PROFILING === 'true',
    sampleRate = 0.1, // Sample 10% of requests
    slowRequestThreshold = 1000, // 1 second
    captureHeapSnapshot = false,
  } = options;
  
  return (req: Request, res: Response, next: NextFunction) => {
    if (!enabled) {
      return next();
    }
    
    // Sample based on rate
    if (Math.random() > sampleRate) {
      return next();
    }
    
    const startTime = performance.now();
    const startMemory = process.memoryUsage();
    const startCPU = process.cpuUsage();
    
    // Mark for distributed tracing
    const traceId = req.headers['x-trace-id'] || 
                   `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    (req as any).performanceMetrics = {
      traceId,
      startTime,
      startMemory,
      startCPU,
      endpoint: `${req.method} ${req.path}`,
    };
    
    // Override response.end to capture metrics
    const originalEnd = res.end;
    res.end = function(...args: any[]) {
      const endTime = performance.now();
      const duration = endTime - startTime;
      const endMemory = process.memoryUsage();
      const endCPU = process.cpuUsage(startCPU);
      
      const metrics = {
        traceId,
        endpoint: `${req.method} ${req.path}`,
        statusCode: res.statusCode,
        duration,
        memory: {
          rssChange: (endMemory.rss - startMemory.rss) / 1024 / 1024,
          heapUsedChange: (endMemory.heapUsed - startMemory.heapUsed) / 1024 / 1024,
        },
        cpu: {
          user: endCPU.user / 1000,
          system: endCPU.system / 1000,
        },
        timestamp: new Date().toISOString(),
      };
      
      // Log slow requests
      if (duration > slowRequestThreshold) {
        console.warn('Slow request detected:', metrics);
        
        if (captureHeapSnapshot) {
          performanceCollector.captureHeapSnapshot();
        }
      }
      
      // Add performance headers
      res.setHeader('X-Response-Time', `${duration.toFixed(2)}ms`);
      res.setHeader('X-Trace-Id', traceId);
      
      // Emit metrics event
      performanceCollector.emit('request', metrics);
      
      // Call original end
      return originalEnd.apply(res, args);
    };
    
    next();
  };
}

// CPU profiling middleware
export function cpuProfilingMiddleware(options: {
  enabled?: boolean;
  duration?: number;
  endpoint?: string;
} = {}) {
  const {
    enabled = process.env.CPU_PROFILING === 'true',
    duration = 10000, // 10 seconds
    endpoint = '/debug/cpu-profile',
  } = options;
  
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!enabled || req.path !== endpoint) {
      return next();
    }
    
    try {
      const inspector = await import('inspector');
      const session = new inspector.Session();
      session.connect();
      
      // Start CPU profiling
      session.post('Profiler.enable', () => {
        session.post('Profiler.start', () => {
          setTimeout(() => {
            // Stop profiling after duration
            session.post('Profiler.stop', (err, { profile }) => {
              if (err) {
                console.error('Profiling error:', err);
                res.status(500).json({ error: 'Profiling failed' });
                return;
              }
              
              // Return profile data
              res.json({
                profile,
                metadata: {
                  duration,
                  timestamp: new Date().toISOString(),
                  system: performanceCollector.getMetrics(),
                },
              });
              
              session.disconnect();
            });
          }, duration);
        });
      });
      
      // Respond immediately that profiling has started
      res.status(202).json({
        message: `CPU profiling started for ${duration}ms`,
        checkBackIn: duration,
      });
    } catch (error) {
      console.error('Failed to start CPU profiling:', error);
      res.status(500).json({ error: 'CPU profiling not available' });
    }
  };
}

// Memory leak detection middleware
export function memoryLeakDetectionMiddleware(options: {
  enabled?: boolean;
  threshold?: number;
  checkInterval?: number;
} = {}) {
  const {
    enabled = process.env.MEMORY_LEAK_DETECTION === 'true',
    threshold = 100, // MB
    checkInterval = 60000, // 1 minute
  } = options;
  
  if (!enabled) {
    return (req: Request, res: Response, next: NextFunction) => next();
  }
  
  let lastHeapUsed = 0;
  let consecutiveIncreases = 0;
  
  setInterval(() => {
    const memUsage = process.memoryUsage();
    const heapUsed = memUsage.heapUsed / 1024 / 1024;
    
    if (heapUsed > lastHeapUsed + threshold) {
      consecutiveIncreases++;
      
      if (consecutiveIncreases >= 3) {
        console.error('Potential memory leak detected!', {
          heapUsed,
          increase: heapUsed - lastHeapUsed,
          consecutiveIncreases,
        });
        
        // Take heap snapshot for analysis
        performanceCollector.captureHeapSnapshot();
        
        // Reset counter
        consecutiveIncreases = 0;
      }
    } else {
      consecutiveIncreases = 0;
    }
    
    lastHeapUsed = heapUsed;
  }, checkInterval);
  
  return (req: Request, res: Response, next: NextFunction) => next();
}

// Database query performance tracking
export function databaseQueryTracking(queryFunction: Function) {
  return async function(...args: any[]) {
    const startTime = performance.now();
    const startMemory = process.memoryUsage();
    
    try {
      const result = await queryFunction.apply(this, args);
      const duration = performance.now() - startTime;
      const memoryDelta = process.memoryUsage().heapUsed - startMemory.heapUsed;
      
      // Log slow queries
      if (duration > 100) {
        console.warn('Slow database query:', {
          query: args[0],
          duration,
          memoryDelta: memoryDelta / 1024 / 1024,
        });
      }
      
      return result;
    } catch (error) {
      const duration = performance.now() - startTime;
      console.error('Database query failed:', {
        query: args[0],
        duration,
        error,
      });
      throw error;
    }
  };
}

// Export performance metrics endpoint handler
export function performanceMetricsHandler(req: Request, res: Response) {
  const metrics = performanceCollector.getMetrics();
  res.json(metrics);
}

// Export heap snapshot endpoint handler
export function heapSnapshotHandler(req: Request, res: Response) {
  performanceCollector.captureHeapSnapshot();
  res.json({ message: 'Heap snapshot captured', timestamp: Date.now() });
}

export { performanceCollector };