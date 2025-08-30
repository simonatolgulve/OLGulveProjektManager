import { EventEmitter } from 'events';
import { Job } from 'bull';
import { queueManager, JobType } from '../lib/queue';
import { cache } from '../lib/redis';
import { webSocketService } from './websocket';
import { jobManager } from './job-manager';
import { prisma } from '../lib/prisma';
import { sandboxRunner } from './sandbox-runner';

// Diagnostic data interfaces
export interface DiagnosticSnapshot {
  id: string;
  name: string;
  timestamp: Date;
  configuration: ConfigurationSnapshot;
  systemState: SystemStateSnapshot;
  metadata: any;
  createdBy: string;
}

export interface ConfigurationSnapshot {
  environment: Record<string, any>;
  queueConfiguration: Record<string, any>;
  applicationSettings: Record<string, any>;
  databaseStatus: any;
  redisStatus: any;
  rabbitmqStatus: any;
}

export interface SystemStateSnapshot {
  queues: Record<string, QueueMetrics>;
  performance: PerformanceMetrics;
  resources: ResourceMetrics;
  activeJobs: JobSnapshot[];
  recentErrors: ErrorSnapshot[];
}

export interface QueueMetrics {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  processingRate: number;
  avgProcessingTime: number;
  errorRate: number;
}

export interface PerformanceMetrics {
  cpu: number;
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  eventLoop: {
    lag: number;
    utilization: number;
  };
  database: {
    connectionCount: number;
    avgQueryTime: number;
    slowQueries: number;
  };
}

export interface ResourceMetrics {
  diskUsage: number;
  networkConnections: number;
  fileDescriptors: number;
  uptime: number;
}

export interface JobSnapshot {
  id: string;
  name: string;
  queue: string;
  state: string;
  progress: number;
  data: any;
  attempts: number;
  duration?: number;
  timestamp: Date;
}

export interface ErrorSnapshot {
  timestamp: Date;
  level: 'error' | 'warn' | 'fatal';
  message: string;
  stack?: string;
  context: any;
  jobId?: string;
  queue?: string;
}

export interface LogStream {
  id: string;
  type: 'job' | 'queue' | 'system' | 'error';
  filter?: {
    jobId?: string;
    queue?: string;
    level?: string;
    keyword?: string;
  };
  active: boolean;
  clientIds: Set<string>;
}

export interface JobReplayRequest {
  id: string;
  originalJobId: string;
  jobType: JobType;
  data: any;
  options?: any;
  status: 'pending' | 'running' | 'completed' | 'failed';
  results?: any;
  error?: string;
  timestamp: Date;
  requestedBy: string;
}

export interface WhatIfScenario {
  id: string;
  name: string;
  description: string;
  configurationChanges: Record<string, any>;
  status: 'pending' | 'running' | 'completed' | 'failed';
  results?: ScenarioResults;
  createdAt: Date;
  createdBy: string;
}

export interface ScenarioResults {
  performanceImpact: PerformanceComparison;
  resourceImpact: ResourceComparison;
  queueImpact: QueueComparison;
  errors: ErrorSnapshot[];
  duration: number;
  successful: boolean;
}

export interface PerformanceComparison {
  before: PerformanceMetrics;
  after: PerformanceMetrics;
  improvement: Record<string, number>;
  regression: Record<string, number>;
}

export interface ResourceComparison {
  before: ResourceMetrics;
  after: ResourceMetrics;
  changes: Record<string, number>;
}

export interface QueueComparison {
  before: Record<string, QueueMetrics>;
  after: Record<string, QueueMetrics>;
  throughputChanges: Record<string, number>;
  latencyChanges: Record<string, number>;
}

export interface BottleneckAnalysis {
  id: string;
  timestamp: Date;
  bottlenecks: Bottleneck[];
  recommendations: Recommendation[];
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface Bottleneck {
  type: 'queue' | 'database' | 'memory' | 'cpu' | 'network' | 'disk';
  location: string;
  severity: number;
  description: string;
  metrics: Record<string, number>;
  impact: string;
}

export interface Recommendation {
  type: 'configuration' | 'scaling' | 'optimization' | 'refactoring';
  priority: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  implementation: string;
  expectedImpact: string;
  effort: 'low' | 'medium' | 'high';
}

export class DiagnosticsService extends EventEmitter {
  private static instance: DiagnosticsService;
  private logStreams: Map<string, LogStream> = new Map();
  private activeReplays: Map<string, JobReplayRequest> = new Map();
  private activeScenarios: Map<string, WhatIfScenario> = new Map();
  private snapshots: Map<string, DiagnosticSnapshot> = new Map();
  private performanceHistory: PerformanceMetrics[] = [];
  private errorHistory: ErrorSnapshot[] = [];
  private isCollectingMetrics: boolean = false;
  private metricsInterval?: NodeJS.Timeout;

  public static getInstance(): DiagnosticsService {
    if (!DiagnosticsService.instance) {
      DiagnosticsService.instance = new DiagnosticsService();
    }
    return DiagnosticsService.instance;
  }

  constructor() {
    super();
    this.startMetricsCollection();
    this.setupEventListeners();
  }

  private startMetricsCollection(): void {
    if (this.isCollectingMetrics) return;

    this.isCollectingMetrics = true;
    
    // Collect metrics every 30 seconds
    this.metricsInterval = setInterval(() => {
      this.collectPerformanceMetrics();
    }, 30 * 1000);

    console.log('📊 Diagnostics metrics collection started');
  }

  private setupEventListeners(): void {
    // Listen to job events for real-time diagnostics
    this.on('job.started', (job: JobSnapshot) => {
      this.broadcastToStreams('job', {
        type: 'job.started',
        timestamp: new Date().toISOString(),
        data: job
      });
    });

    this.on('job.completed', (job: JobSnapshot) => {
      this.broadcastToStreams('job', {
        type: 'job.completed',
        timestamp: new Date().toISOString(),
        data: job
      });
    });

    this.on('job.failed', (job: JobSnapshot, error: any) => {
      const errorSnapshot: ErrorSnapshot = {
        timestamp: new Date(),
        level: 'error',
        message: `Job ${job.name} failed`,
        stack: error.stack,
        context: { job, error: error.message },
        jobId: job.id,
        queue: job.queue
      };

      this.errorHistory.push(errorSnapshot);
      this.keepErrorHistoryLimit();

      this.broadcastToStreams('error', {
        type: 'job.failed',
        timestamp: new Date().toISOString(),
        data: { job, error: errorSnapshot }
      });
    });

    this.on('system.bottleneck', (analysis: BottleneckAnalysis) => {
      this.broadcastToStreams('system', {
        type: 'bottleneck.detected',
        timestamp: new Date().toISOString(),
        data: analysis
      });
    });
  }

  // WebSocket Live Log Streaming
  public createLogStream(
    type: 'job' | 'queue' | 'system' | 'error',
    clientId: string,
    filter?: LogStream['filter']
  ): string {
    const streamId = `${type}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const stream: LogStream = {
      id: streamId,
      type,
      filter,
      active: true,
      clientIds: new Set([clientId])
    };

    this.logStreams.set(streamId, stream);
    console.log(`📡 Created log stream: ${streamId} for client ${clientId}`);
    
    // Send initial data
    this.sendInitialStreamData(stream);
    
    return streamId;
  }

  public subscribeToStream(streamId: string, clientId: string): boolean {
    const stream = this.logStreams.get(streamId);
    if (!stream) return false;

    stream.clientIds.add(clientId);
    console.log(`📡 Client ${clientId} subscribed to stream ${streamId}`);
    return true;
  }

  public unsubscribeFromStream(streamId: string, clientId: string): boolean {
    const stream = this.logStreams.get(streamId);
    if (!stream) return false;

    stream.clientIds.delete(clientId);
    
    // Clean up stream if no clients
    if (stream.clientIds.size === 0) {
      stream.active = false;
      this.logStreams.delete(streamId);
      console.log(`📡 Stream ${streamId} cleaned up (no active clients)`);
    }

    return true;
  }

  private sendInitialStreamData(stream: LogStream): void {
    let initialData: any = {};

    switch (stream.type) {
      case 'job':
        initialData = {
          type: 'initial.jobs',
          data: this.getActiveJobs()
        };
        break;
      case 'queue':
        initialData = {
          type: 'initial.queues',
          data: this.getQueueMetrics()
        };
        break;
      case 'system':
        initialData = {
          type: 'initial.system',
          data: this.getSystemMetrics()
        };
        break;
      case 'error':
        initialData = {
          type: 'initial.errors',
          data: this.getRecentErrors()
        };
        break;
    }

    this.broadcastToStream(stream, initialData);
  }

  private broadcastToStreams(type: LogStream['type'], data: any): void {
    for (const stream of this.logStreams.values()) {
      if (stream.type === type && stream.active) {
        if (this.matchesFilter(data, stream.filter)) {
          this.broadcastToStream(stream, data);
        }
      }
    }
  }

  private broadcastToStream(stream: LogStream, data: any): void {
    const message = {
      streamId: stream.id,
      timestamp: Date.now(),
      ...data
    };

    // Send to all subscribed clients
    for (const clientId of stream.clientIds) {
      webSocketService.broadcast(
        {
          type: 'diagnostic.stream',
          data: message
        },
        `diagnostic.${stream.type}`
      );
    }
  }

  private matchesFilter(data: any, filter?: LogStream['filter']): boolean {
    if (!filter) return true;

    if (filter.jobId && data.data?.job?.id !== filter.jobId) return false;
    if (filter.queue && data.data?.job?.queue !== filter.queue) return false;
    if (filter.level && data.data?.error?.level !== filter.level) return false;
    if (filter.keyword && !JSON.stringify(data).toLowerCase().includes(filter.keyword.toLowerCase())) return false;

    return true;
  }

  // Job Replay Functionality
  public async replayJob(
    originalJobId: string,
    jobType: JobType,
    requestedBy: string,
    options?: any
  ): Promise<string> {
    try {
      // Get original job data
      const originalJob = await this.getJobById(jobType, originalJobId);
      if (!originalJob) {
        throw new Error(`Original job ${originalJobId} not found`);
      }

      const replayId = `replay_${originalJobId}_${Date.now()}`;
      
      const replayRequest: JobReplayRequest = {
        id: replayId,
        originalJobId,
        jobType,
        data: originalJob.data,
        options: { ...originalJob.opts, ...options },
        status: 'pending',
        timestamp: new Date(),
        requestedBy
      };

      this.activeReplays.set(replayId, replayRequest);

      // Queue the replay job
      const newJob = await queueManager.addJob(jobType, originalJob.data, replayRequest.options);
      
      replayRequest.status = 'running';
      
      // Track the new job
      this.trackReplayJob(replayId, newJob);

      console.log(`🔄 Job replay initiated: ${replayId} (original: ${originalJobId})`);
      
      return replayId;
    } catch (error) {
      console.error(`❌ Failed to replay job ${originalJobId}:`, error);
      throw error;
    }
  }

  public getReplayStatus(replayId: string): JobReplayRequest | null {
    return this.activeReplays.get(replayId) || null;
  }

  public async getReplayHistory(limit: number = 50): Promise<JobReplayRequest[]> {
    const cacheKey = 'diagnostics:replay_history';
    let history = await cache.getJSON<JobReplayRequest[]>(cacheKey) || [];
    
    // Add current active replays
    const activeReplays = Array.from(this.activeReplays.values());
    history = [...history, ...activeReplays];
    
    // Sort by timestamp and limit
    return history
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, limit);
  }

  private async trackReplayJob(replayId: string, job: Job): Promise<void> {
    const replay = this.activeReplays.get(replayId);
    if (!replay) return;

    try {
      // Monitor job progress
      const checkInterval = setInterval(async () => {
        try {
          const state = await job.getState();
          
          if (state === 'completed') {
            replay.status = 'completed';
            replay.results = job.returnvalue;
            clearInterval(checkInterval);
            this.finalizeReplay(replayId);
          } else if (state === 'failed') {
            replay.status = 'failed';
            replay.error = job.failedReason;
            clearInterval(checkInterval);
            this.finalizeReplay(replayId);
          }
        } catch (error) {
          console.error(`Error checking replay job ${replayId}:`, error);
          clearInterval(checkInterval);
        }
      }, 1000);

      // Cleanup after 10 minutes if still running
      setTimeout(() => {
        clearInterval(checkInterval);
        if (replay.status === 'running') {
          replay.status = 'failed';
          replay.error = 'Timeout after 10 minutes';
          this.finalizeReplay(replayId);
        }
      }, 10 * 60 * 1000);

    } catch (error) {
      replay.status = 'failed';
      replay.error = error.message;
      this.finalizeReplay(replayId);
    }
  }

  private async finalizeReplay(replayId: string): Promise<void> {
    const replay = this.activeReplays.get(replayId);
    if (!replay) return;

    // Save to history
    const cacheKey = 'diagnostics:replay_history';
    const history = await cache.getJSON<JobReplayRequest[]>(cacheKey) || [];
    history.push(replay);
    
    // Keep only last 100 replays
    const trimmedHistory = history.slice(-100);
    await cache.setJSON(cacheKey, trimmedHistory, 24 * 60 * 60); // 24 hours

    // Remove from active
    this.activeReplays.delete(replayId);

    // Broadcast completion
    this.broadcastToStreams('job', {
      type: 'job.replay.completed',
      timestamp: new Date().toISOString(),
      data: replay
    });

    console.log(`✅ Job replay finalized: ${replayId} (${replay.status})`);
  }

  // Configuration Snapshots
  public async createSnapshot(name: string, createdBy: string, metadata?: any): Promise<string> {
    const snapshotId = `snapshot_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const configuration = await this.captureConfiguration();
    const systemState = await this.captureSystemState();

    const snapshot: DiagnosticSnapshot = {
      id: snapshotId,
      name,
      timestamp: new Date(),
      configuration,
      systemState,
      metadata: metadata || {},
      createdBy
    };

    this.snapshots.set(snapshotId, snapshot);
    
    // Persist to cache
    await cache.setJSON(`diagnostics:snapshot:${snapshotId}`, snapshot, 7 * 24 * 60 * 60); // 7 days

    console.log(`📸 Configuration snapshot created: ${snapshotId} (${name})`);
    
    return snapshotId;
  }

  public async getSnapshot(snapshotId: string): Promise<DiagnosticSnapshot | null> {
    let snapshot = this.snapshots.get(snapshotId);
    
    if (!snapshot) {
      snapshot = await cache.getJSON<DiagnosticSnapshot>(`diagnostics:snapshot:${snapshotId}`);
    }
    
    return snapshot || null;
  }

  public async listSnapshots(limit: number = 20): Promise<DiagnosticSnapshot[]> {
    const cachePattern = 'diagnostics:snapshot:*';
    const keys = await cache.keys(cachePattern);
    
    const snapshots: DiagnosticSnapshot[] = [];
    
    for (const key of keys.slice(0, limit)) {
      const snapshot = await cache.getJSON<DiagnosticSnapshot>(key);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }
    
    return snapshots.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  public async compareSnapshots(snapshot1Id: string, snapshot2Id: string): Promise<any> {
    const snapshot1 = await this.getSnapshot(snapshot1Id);
    const snapshot2 = await this.getSnapshot(snapshot2Id);
    
    if (!snapshot1 || !snapshot2) {
      throw new Error('One or both snapshots not found');
    }

    return {
      configuration: this.compareObjects(snapshot1.configuration, snapshot2.configuration),
      systemState: this.compareObjects(snapshot1.systemState, snapshot2.systemState),
      performance: this.comparePerformance(
        snapshot1.systemState.performance,
        snapshot2.systemState.performance
      ),
      queues: this.compareQueues(
        snapshot1.systemState.queues,
        snapshot2.systemState.queues
      )
    };
  }

  // What-If Scenario Runner
  public async createWhatIfScenario(
    name: string,
    description: string,
    configurationChanges: Record<string, any>,
    createdBy: string
  ): Promise<string> {
    const scenarioId = `scenario_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const scenario: WhatIfScenario = {
      id: scenarioId,
      name,
      description,
      configurationChanges,
      status: 'pending',
      createdAt: new Date(),
      createdBy
    };

    this.activeScenarios.set(scenarioId, scenario);
    
    // Start scenario execution
    this.executeScenario(scenarioId);
    
    console.log(`🧪 What-if scenario created: ${scenarioId} (${name})`);
    
    return scenarioId;
  }

  public getScenarioStatus(scenarioId: string): WhatIfScenario | null {
    return this.activeScenarios.get(scenarioId) || null;
  }

  private async executeScenario(scenarioId: string): Promise<void> {
    const scenario = this.activeScenarios.get(scenarioId);
    if (!scenario) return;

    let sandboxEnvId: string | undefined;

    try {
      scenario.status = 'running';
      const startTime = Date.now();
      
      // Capture before state
      const beforeConfiguration = await this.captureConfiguration();
      const beforeSystemState = await this.captureSystemState();
      
      // Apply configuration changes in sandbox environment
      sandboxEnvId = await this.applySandboxChanges(scenario.configurationChanges);
      
      // Wait for system to stabilize
      await this.sleep(30000); // 30 seconds
      
      // Run tests in sandbox environment
      const sandboxMetrics = await this.collectSandboxMetrics(sandboxEnvId);
      
      // Capture after state (from sandbox)
      const afterConfiguration = await this.captureSandboxConfiguration(sandboxEnvId);
      const afterSystemState = await this.captureSandboxSystemState(sandboxEnvId);
      
      // Calculate results
      const results: ScenarioResults = {
        performanceImpact: this.comparePerformance(beforeSystemState.performance, afterSystemState.performance),
        resourceImpact: this.compareResources(beforeSystemState.resources, afterSystemState.resources),
        queueImpact: this.compareQueues(beforeSystemState.queues, afterSystemState.queues),
        errors: [], // Would collect errors during scenario
        duration: Date.now() - startTime,
        successful: true
      };
      
      scenario.results = results;
      scenario.status = 'completed';
      
      console.log(`✅ Scenario completed: ${scenarioId}`);
      
    } catch (error) {
      scenario.status = 'failed';
      console.error(`❌ Scenario failed: ${scenarioId}:`, error);
    } finally {
      // Ensure cleanup
      if (sandboxEnvId) {
        await this.revertSandboxChanges(sandboxEnvId);
      }
      
      // Broadcast completion
      this.broadcastToStreams('system', {
        type: 'scenario.completed',
        timestamp: new Date().toISOString(),
        data: scenario
      });
    }
  }

  private async collectSandboxMetrics(envId: string): Promise<any> {
    try {
      const metrics = await sandboxRunner.getEnvironmentMetrics(envId);
      return metrics;
    } catch (error) {
      console.error(`Failed to collect sandbox metrics for ${envId}:`, error);
      return null;
    }
  }

  private async captureSandboxConfiguration(envId: string): Promise<ConfigurationSnapshot> {
    // For now, return the current configuration as the sandbox would have similar structure
    // In a real implementation, this would query the sandbox environment
    return await this.captureConfiguration();
  }

  private async captureSandboxSystemState(envId: string): Promise<SystemStateSnapshot> {
    // For now, return mock data representing sandbox state
    // In a real implementation, this would query the sandbox environment
    return {
      queues: {},
      performance: {
        cpu: 25.5, // Mock lower CPU usage in sandbox
        memory: {
          used: 50 * 1024 * 1024,
          total: 256 * 1024 * 1024,
          percentage: 19.5
        },
        eventLoop: {
          lag: 2.1,
          utilization: 15.8
        },
        database: {
          connectionCount: 5,
          avgQueryTime: 45.2,
          slowQueries: 0
        }
      },
      resources: {
        diskUsage: 15.2,
        networkConnections: 10,
        fileDescriptors: 25,
        uptime: 300
      },
      activeJobs: [],
      recentErrors: []
    };
  }

  // Bottleneck Detection
  public async analyzeBottlenecks(): Promise<BottleneckAnalysis> {
    const analysisId = `analysis_${Date.now()}`;
    const bottlenecks: Bottleneck[] = [];
    const recommendations: Recommendation[] = [];
    
    // Analyze queue bottlenecks
    const queueBottlenecks = await this.analyzeQueueBottlenecks();
    bottlenecks.push(...queueBottlenecks);
    
    // Analyze system resource bottlenecks
    const resourceBottlenecks = await this.analyzeResourceBottlenecks();
    bottlenecks.push(...resourceBottlenecks);
    
    // Analyze database bottlenecks
    const dbBottlenecks = await this.analyzeDatabaseBottlenecks();
    bottlenecks.push(...dbBottlenecks);
    
    // Generate recommendations
    const queueRecommendations = this.generateQueueRecommendations(queueBottlenecks);
    recommendations.push(...queueRecommendations);
    
    const resourceRecommendations = this.generateResourceRecommendations(resourceBottlenecks);
    recommendations.push(...resourceRecommendations);
    
    // Determine overall severity
    const maxSeverity = Math.max(...bottlenecks.map(b => b.severity), 0);
    const severity = maxSeverity >= 8 ? 'critical' : maxSeverity >= 6 ? 'high' : maxSeverity >= 4 ? 'medium' : 'low';
    
    const analysis: BottleneckAnalysis = {
      id: analysisId,
      timestamp: new Date(),
      bottlenecks,
      recommendations,
      severity
    };
    
    // Emit bottleneck event
    this.emit('system.bottleneck', analysis);
    
    return analysis;
  }

  private async analyzeQueueBottlenecks(): Promise<Bottleneck[]> {
    const bottlenecks: Bottleneck[] = [];
    const queueStats = await queueManager.getAllQueueStats();
    
    for (const stat of queueStats) {
      // Check for high waiting jobs
      if (stat.waiting > 50) {
        bottlenecks.push({
          type: 'queue',
          location: stat.name,
          severity: Math.min(10, Math.floor(stat.waiting / 10)),
          description: `Queue ${stat.name} has ${stat.waiting} waiting jobs`,
          metrics: { waiting: stat.waiting, active: stat.active },
          impact: 'High queue backlog may cause processing delays'
        });
      }
      
      // Check for stuck active jobs
      if (stat.active > 10) {
        bottlenecks.push({
          type: 'queue',
          location: stat.name,
          severity: Math.min(10, Math.floor(stat.active / 5)),
          description: `Queue ${stat.name} has ${stat.active} active jobs (possible stuck jobs)`,
          metrics: { active: stat.active },
          impact: 'Active jobs may be stuck or taking too long'
        });
      }
      
      // Check for high failure rate
      const totalJobs = stat.completed + stat.failed;
      if (totalJobs > 0) {
        const failureRate = (stat.failed / totalJobs) * 100;
        if (failureRate > 20) {
          bottlenecks.push({
            type: 'queue',
            location: stat.name,
            severity: Math.min(10, Math.floor(failureRate / 5)),
            description: `Queue ${stat.name} has high failure rate: ${failureRate.toFixed(1)}%`,
            metrics: { failureRate, failed: stat.failed, total: totalJobs },
            impact: 'High failure rate indicates system issues or data problems'
          });
        }
      }
    }
    
    return bottlenecks;
  }

  private async analyzeResourceBottlenecks(): Promise<Bottleneck[]> {
    const bottlenecks: Bottleneck[] = [];
    const metrics = await this.collectPerformanceMetrics();
    
    // Check memory usage
    if (metrics.memory.percentage > 85) {
      bottlenecks.push({
        type: 'memory',
        location: 'system',
        severity: Math.min(10, Math.floor(metrics.memory.percentage / 10)),
        description: `High memory usage: ${metrics.memory.percentage.toFixed(1)}%`,
        metrics: { usage: metrics.memory.percentage, used: metrics.memory.used },
        impact: 'High memory usage may cause performance degradation or crashes'
      });
    }
    
    // Check CPU usage
    if (metrics.cpu > 80) {
      bottlenecks.push({
        type: 'cpu',
        location: 'system',
        severity: Math.min(10, Math.floor(metrics.cpu / 10)),
        description: `High CPU usage: ${metrics.cpu.toFixed(1)}%`,
        metrics: { usage: metrics.cpu },
        impact: 'High CPU usage may slow down job processing'
      });
    }
    
    // Check event loop lag
    if (metrics.eventLoop.lag > 100) {
      bottlenecks.push({
        type: 'cpu',
        location: 'event_loop',
        severity: Math.min(10, Math.floor(metrics.eventLoop.lag / 20)),
        description: `High event loop lag: ${metrics.eventLoop.lag.toFixed(1)}ms`,
        metrics: { lag: metrics.eventLoop.lag },
        impact: 'Event loop lag indicates the server is overwhelmed'
      });
    }
    
    return bottlenecks;
  }

  private async analyzeDatabaseBottlenecks(): Promise<Bottleneck[]> {
    const bottlenecks: Bottleneck[] = [];
    
    try {
      // This would require database-specific metrics
      // For now, we'll use basic connection count
      const metrics = await this.collectPerformanceMetrics();
      
      if (metrics.database.connectionCount > 80) {
        bottlenecks.push({
          type: 'database',
          location: 'postgres',
          severity: Math.min(10, Math.floor(metrics.database.connectionCount / 10)),
          description: `High database connection count: ${metrics.database.connectionCount}`,
          metrics: { connections: metrics.database.connectionCount },
          impact: 'High connection count may indicate connection leaks'
        });
      }
      
      if (metrics.database.avgQueryTime > 1000) {
        bottlenecks.push({
          type: 'database',
          location: 'postgres',
          severity: Math.min(10, Math.floor(metrics.database.avgQueryTime / 200)),
          description: `Slow average query time: ${metrics.database.avgQueryTime.toFixed(1)}ms`,
          metrics: { avgQueryTime: metrics.database.avgQueryTime },
          impact: 'Slow queries may indicate missing indexes or complex operations'
        });
      }
    } catch (error) {
      console.error('Error analyzing database bottlenecks:', error);
    }
    
    return bottlenecks;
  }

  private generateQueueRecommendations(bottlenecks: Bottleneck[]): Recommendation[] {
    const recommendations: Recommendation[] = [];
    
    const queueBottlenecks = bottlenecks.filter(b => b.type === 'queue');
    
    for (const bottleneck of queueBottlenecks) {
      if (bottleneck.metrics.waiting > 50) {
        recommendations.push({
          type: 'scaling',
          priority: bottleneck.severity >= 7 ? 'high' : 'medium',
          description: `Increase concurrency for queue ${bottleneck.location}`,
          implementation: `Update QUEUE_CONFIG.${bottleneck.location}.concurrency to higher value`,
          expectedImpact: '30-50% improvement in queue processing time',
          effort: 'low'
        });
      }
      
      if (bottleneck.metrics.failureRate > 20) {
        recommendations.push({
          type: 'optimization',
          priority: 'high',
          description: `Investigate and fix failing jobs in queue ${bottleneck.location}`,
          implementation: 'Review failed job logs and fix underlying issues',
          expectedImpact: 'Reduced error rate and improved system stability',
          effort: 'medium'
        });
      }
    }
    
    return recommendations;
  }

  private generateResourceRecommendations(bottlenecks: Bottleneck[]): Recommendation[] {
    const recommendations: Recommendation[] = [];
    
    const resourceBottlenecks = bottlenecks.filter(b => ['memory', 'cpu'].includes(b.type));
    
    for (const bottleneck of resourceBottlenecks) {
      if (bottleneck.type === 'memory' && bottleneck.metrics.usage > 85) {
        recommendations.push({
          type: 'scaling',
          priority: 'high',
          description: 'Increase server memory allocation',
          implementation: 'Scale up server instance or optimize memory usage',
          expectedImpact: 'Better performance and reduced crash risk',
          effort: 'medium'
        });
      }
      
      if (bottleneck.type === 'cpu' && bottleneck.metrics.usage > 80) {
        recommendations.push({
          type: 'scaling',
          priority: 'medium',
          description: 'Increase CPU allocation or optimize processing',
          implementation: 'Scale up server instance or review CPU-intensive operations',
          expectedImpact: 'Faster job processing and reduced lag',
          effort: 'medium'
        });
      }
    }
    
    return recommendations;
  }

  // Helper methods
  private async getJobById(jobType: JobType, jobId: string): Promise<Job | null> {
    return await queueManager.getJob(jobType, jobId);
  }

  private async getActiveJobs(): Promise<JobSnapshot[]> {
    const activeJobs: JobSnapshot[] = [];
    
    for (const queue of queueManager.getAllQueues().values()) {
      try {
        const jobs = await queue.getActive();
        
        for (const job of jobs) {
          activeJobs.push({
            id: job.id!.toString(),
            name: job.name,
            queue: queue.name,
            state: 'active',
            progress: job.progress(),
            data: job.data,
            attempts: job.attemptsMade,
            timestamp: new Date(job.timestamp)
          });
        }
      } catch (error) {
        console.error(`Error getting active jobs from ${queue.name}:`, error);
      }
    }
    
    return activeJobs;
  }

  private async getQueueMetrics(): Promise<Record<string, QueueMetrics>> {
    const metrics: Record<string, QueueMetrics> = {};
    const stats = await queueManager.getAllQueueStats();
    
    for (const stat of stats) {
      metrics[stat.name] = {
        name: stat.name,
        waiting: stat.waiting,
        active: stat.active,
        completed: stat.completed,
        failed: stat.failed,
        delayed: stat.delayed,
        processingRate: 0, // Would calculate from historical data
        avgProcessingTime: 0, // Would calculate from historical data
        errorRate: stat.failed / (stat.completed + stat.failed || 1) * 100
      };
    }
    
    return metrics;
  }

  private getSystemMetrics(): any {
    if (this.performanceHistory.length > 0) {
      return this.performanceHistory[this.performanceHistory.length - 1];
    }
    return {};
  }

  private getRecentErrors(): ErrorSnapshot[] {
    return this.errorHistory.slice(-50);
  }

  private async collectPerformanceMetrics(): Promise<PerformanceMetrics> {
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    
    // Basic metrics - in production would use more sophisticated monitoring
    const metrics: PerformanceMetrics = {
      cpu: 0, // Would calculate actual CPU usage
      memory: {
        used: memoryUsage.heapUsed,
        total: memoryUsage.heapTotal,
        percentage: (memoryUsage.heapUsed / memoryUsage.heapTotal) * 100
      },
      eventLoop: {
        lag: 0, // Would measure actual event loop lag
        utilization: 0 // Would measure actual utilization
      },
      database: {
        connectionCount: 0, // Would get from connection pool
        avgQueryTime: 0, // Would calculate from query logs
        slowQueries: 0 // Would count slow queries
      }
    };

    this.performanceHistory.push(metrics);
    this.keepPerformanceHistoryLimit();
    
    return metrics;
  }

  private keepPerformanceHistoryLimit(): void {
    if (this.performanceHistory.length > 1000) {
      this.performanceHistory = this.performanceHistory.slice(-500);
    }
  }

  private keepErrorHistoryLimit(): void {
    if (this.errorHistory.length > 500) {
      this.errorHistory = this.errorHistory.slice(-250);
    }
  }

  private async captureConfiguration(): Promise<ConfigurationSnapshot> {
    return {
      environment: {
        NODE_ENV: process.env.NODE_ENV,
        PORT: process.env.PORT,
        DATABASE_URL: process.env.DATABASE_URL ? '[REDACTED]' : undefined,
        REDIS_URL: process.env.REDIS_URL ? '[REDACTED]' : undefined
      },
      queueConfiguration: Object.entries(queueManager.getAllQueues()).map(([name, queue]) => ({
        name,
        concurrency: (queue as any).concurrency,
        settings: (queue as any).settings
      })),
      applicationSettings: {
        uptime: process.uptime(),
        version: process.version,
        platform: process.platform,
        arch: process.arch
      },
      databaseStatus: {
        connected: true, // Would check actual connection
        version: 'unknown' // Would get from database
      },
      redisStatus: {
        connected: true, // Would check actual connection
        memory: 'unknown' // Would get from Redis
      },
      rabbitmqStatus: {
        connected: true, // Would check actual connection
        queues: [] // Would list RabbitMQ queues
      }
    };
  }

  private async captureSystemState(): Promise<SystemStateSnapshot> {
    return {
      queues: await this.getQueueMetrics(),
      performance: await this.collectPerformanceMetrics(),
      resources: {
        diskUsage: 0, // Would measure disk usage
        networkConnections: 0, // Would count network connections
        fileDescriptors: 0, // Would count file descriptors
        uptime: process.uptime()
      },
      activeJobs: await this.getActiveJobs(),
      recentErrors: this.getRecentErrors()
    };
  }

  private compareObjects(obj1: any, obj2: any): any {
    // Simple object comparison - would implement deep diff
    return {
      added: {},
      removed: {},
      changed: {}
    };
  }

  private comparePerformance(before: PerformanceMetrics, after: PerformanceMetrics): PerformanceComparison {
    return {
      before,
      after,
      improvement: {},
      regression: {}
    };
  }

  private compareResources(before: ResourceMetrics, after: ResourceMetrics): ResourceComparison {
    return {
      before,
      after,
      changes: {}
    };
  }

  private compareQueues(before: Record<string, QueueMetrics>, after: Record<string, QueueMetrics>): QueueComparison {
    return {
      before,
      after,
      throughputChanges: {},
      latencyChanges: {}
    };
  }

  private async applySandboxChanges(changes: Record<string, any>): Promise<string> {
    console.log('Creating sandbox environment with changes:', changes);
    
    const envId = await sandboxRunner.createEnvironment(
      'diagnostic-scenario',
      {}, // Base config would come from current system
      changes
    );
    
    console.log(`Sandbox environment created: ${envId}`);
    await sandboxRunner.startEnvironment(envId);
    
    return envId;
  }

  private async revertSandboxChanges(envId?: string): Promise<void> {
    if (envId) {
      console.log('Destroying sandbox environment:', envId);
      await sandboxRunner.destroyEnvironment(envId);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Public getters for external access
  public getSystemStatus() {
    return {
      metricsCollectionActive: this.isCollectingMetrics,
      activeStreams: this.logStreams.size,
      activeReplays: this.activeReplays.size,
      activeScenarios: this.activeScenarios.size,
      performanceHistorySize: this.performanceHistory.length,
      errorHistorySize: this.errorHistory.length
    };
  }

  public getActiveFeatures() {
    return {
      logStreaming: this.logStreams.size,
      jobReplay: this.activeReplays.size,
      scenarios: this.activeScenarios.size,
      snapshots: true,
      bottleneckAnalysis: true,
      configurationSnapshots: true,
      whatIfScenarios: true
    };
  }

  // Cleanup
  public async shutdown(): Promise<void> {
    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
      this.metricsInterval = undefined;
    }
    
    this.isCollectingMetrics = false;
    
    // Clean up active scenarios
    const scenarioIds = Array.from(this.activeScenarios.keys());
    for (const scenarioId of scenarioIds) {
      const scenario = this.activeScenarios.get(scenarioId);
      if (scenario && scenario.status === 'running') {
        scenario.status = 'failed';
        // Sandbox environments will be cleaned up by sandbox runner
      }
    }
    
    this.logStreams.clear();
    this.activeReplays.clear();
    this.activeScenarios.clear();
    this.snapshots.clear();
    
    console.log('📊 Diagnostics service shut down');
  }
}

// Export singleton instance
export const diagnosticsService = DiagnosticsService.getInstance();