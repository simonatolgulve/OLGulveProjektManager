import { EventEmitter } from 'events';
import { ShardManager, ShardStatus, ShardMetrics } from '../lib/shard-manager';
import { redisPool } from '../lib/redis-cluster';

export interface MonitoringConfig {
  checkInterval: number;
  metricsRetention: number;
  alertThresholds: AlertThresholds;
  enableAutoRecovery: boolean;
  enableAlerts: boolean;
}

export interface AlertThresholds {
  cpuUsage: number;
  memoryUsage: number;
  connectionUtilization: number;
  queryLatency: number;
  replicationLag: number;
  diskUsage: number;
  errorRate: number;
}

export interface ShardHealthReport {
  shardId: string;
  status: HealthStatus;
  score: number;
  metrics: ShardMetrics;
  alerts: Alert[];
  recommendations: string[];
  timestamp: Date;
}

export enum HealthStatus {
  HEALTHY = 'healthy',
  WARNING = 'warning',
  CRITICAL = 'critical',
  FAILED = 'failed'
}

export interface Alert {
  id: string;
  shardId: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  type: AlertType;
  message: string;
  value: number;
  threshold: number;
  timestamp: Date;
  acknowledged: boolean;
}

export enum AlertType {
  HIGH_CPU = 'high_cpu',
  HIGH_MEMORY = 'high_memory',
  HIGH_CONNECTIONS = 'high_connections',
  SLOW_QUERIES = 'slow_queries',
  REPLICATION_LAG = 'replication_lag',
  DISK_SPACE = 'disk_space',
  CONNECTION_FAILURE = 'connection_failure',
  QUERY_ERRORS = 'query_errors'
}

export interface PerformanceMetrics {
  timestamp: Date;
  shardId: string;
  qps: number;
  avgLatency: number;
  p50Latency: number;
  p95Latency: number;
  p99Latency: number;
  errorRate: number;
  throughput: number;
}

export interface CapacityMetrics {
  shardId: string;
  totalStorage: number;
  usedStorage: number;
  freeStorage: number;
  totalConnections: number;
  activeConnections: number;
  tenantCount: number;
  documentCount: number;
  growthRate: number;
  estimatedCapacityDays: number;
}

export class ShardMonitoringService extends EventEmitter {
  private shardManager: ShardManager;
  private config: MonitoringConfig;
  private healthReports: Map<string, ShardHealthReport[]> = new Map();
  private alerts: Map<string, Alert[]> = new Map();
  private performanceHistory: Map<string, PerformanceMetrics[]> = new Map();
  private monitoringInterval: NodeJS.Timeout | null = null;
  private metricsBuffer: Map<string, any[]> = new Map();

  constructor(shardManager: ShardManager, config?: Partial<MonitoringConfig>) {
    super();
    this.shardManager = shardManager;
    this.config = {
      checkInterval: 30000, // 30 seconds
      metricsRetention: 86400000, // 24 hours
      alertThresholds: {
        cpuUsage: 80,
        memoryUsage: 85,
        connectionUtilization: 90,
        queryLatency: 1000, // 1 second
        replicationLag: 60000, // 1 minute
        diskUsage: 90,
        errorRate: 5 // 5%
      },
      enableAutoRecovery: true,
      enableAlerts: true,
      ...config
    };
  }

  /**
   * Start monitoring service
   */
  start(): void {
    if (this.monitoringInterval) {
      console.log('Monitoring service is already running');
      return;
    }

    console.log('🚀 Starting shard monitoring service...');
    
    // Initial check
    this.performHealthCheck();
    
    // Schedule periodic checks
    this.monitoringInterval = setInterval(
      () => this.performHealthCheck(),
      this.config.checkInterval
    );

    // Setup event handlers
    this.setupEventHandlers();
    
    this.emit('monitoringStarted');
  }

  /**
   * Stop monitoring service
   */
  stop(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
    
    this.emit('monitoringStopped');
    console.log('🛑 Shard monitoring service stopped');
  }

  /**
   * Perform comprehensive health check
   */
  private async performHealthCheck(): Promise<void> {
    const shardIds = this.shardManager.getAllShards();
    const timestamp = new Date();
    
    for (const shardId of shardIds) {
      try {
        // Get current metrics
        const metrics = this.shardManager.getShardMetrics(shardId);
        if (!metrics) continue;

        // Calculate health score
        const healthScore = this.calculateHealthScore(metrics);
        const status = this.determineHealthStatus(healthScore);
        
        // Check for alerts
        const alerts = this.checkAlertConditions(shardId, metrics);
        
        // Generate recommendations
        const recommendations = this.generateRecommendations(metrics, alerts);
        
        // Create health report
        const report: ShardHealthReport = {
          shardId,
          status,
          score: healthScore,
          metrics,
          alerts,
          recommendations,
          timestamp
        };

        // Store report
        this.storeHealthReport(shardId, report);
        
        // Process alerts
        if (alerts.length > 0 && this.config.enableAlerts) {
          await this.processAlerts(alerts);
        }
        
        // Auto-recovery if enabled
        if (this.config.enableAutoRecovery && status === HealthStatus.CRITICAL) {
          await this.attemptAutoRecovery(shardId, report);
        }
        
        // Update performance metrics
        await this.updatePerformanceMetrics(shardId, metrics);
        
        // Emit health check result
        this.emit('healthCheckCompleted', report);
        
      } catch (error) {
        console.error(`Health check failed for shard ${shardId}:`, error);
        this.emit('healthCheckFailed', { shardId, error: error.message });
      }
    }
    
    // Cleanup old data
    this.cleanupOldData();
  }

  /**
   * Calculate health score (0-100)
   */
  private calculateHealthScore(metrics: ShardMetrics): number {
    const weights = {
      cpu: 0.2,
      memory: 0.2,
      connections: 0.2,
      latency: 0.2,
      replication: 0.1,
      errors: 0.1
    };

    const scores = {
      cpu: Math.max(0, 100 - metrics.cpuUsage),
      memory: Math.max(0, 100 - metrics.memoryUsage),
      connections: Math.max(0, 100 - (metrics.connectionCount / metrics.connections.maxConnections) * 100),
      latency: Math.max(0, 100 - (metrics.queryLatencyMs / 10)), // 1ms = 10 points
      replication: metrics.replicationLagMs 
        ? Math.max(0, 100 - (metrics.replicationLagMs / 1000)) 
        : 100,
      errors: 100 // Placeholder - would calculate from error rate
    };

    const weightedScore = Object.keys(weights).reduce((total, key) => {
      return total + (scores[key] * weights[key]);
    }, 0);

    return Math.round(weightedScore);
  }

  /**
   * Determine health status based on score
   */
  private determineHealthStatus(score: number): HealthStatus {
    if (score >= 80) return HealthStatus.HEALTHY;
    if (score >= 60) return HealthStatus.WARNING;
    if (score >= 40) return HealthStatus.CRITICAL;
    return HealthStatus.FAILED;
  }

  /**
   * Check alert conditions
   */
  private checkAlertConditions(shardId: string, metrics: ShardMetrics): Alert[] {
    const alerts: Alert[] = [];
    const thresholds = this.config.alertThresholds;
    const timestamp = new Date();

    // CPU usage alert
    if (metrics.cpuUsage > thresholds.cpuUsage) {
      alerts.push({
        id: `${shardId}_cpu_${timestamp.getTime()}`,
        shardId,
        severity: metrics.cpuUsage > 90 ? 'critical' : 'warning',
        type: AlertType.HIGH_CPU,
        message: `CPU usage ${metrics.cpuUsage}% exceeds threshold ${thresholds.cpuUsage}%`,
        value: metrics.cpuUsage,
        threshold: thresholds.cpuUsage,
        timestamp,
        acknowledged: false
      });
    }

    // Memory usage alert
    if (metrics.memoryUsage > thresholds.memoryUsage) {
      alerts.push({
        id: `${shardId}_memory_${timestamp.getTime()}`,
        shardId,
        severity: metrics.memoryUsage > 95 ? 'critical' : 'warning',
        type: AlertType.HIGH_MEMORY,
        message: `Memory usage ${metrics.memoryUsage}% exceeds threshold ${thresholds.memoryUsage}%`,
        value: metrics.memoryUsage,
        threshold: thresholds.memoryUsage,
        timestamp,
        acknowledged: false
      });
    }

    // Connection utilization alert
    const connectionUtilization = (metrics.connectionCount / metrics.connections.maxConnections) * 100;
    if (connectionUtilization > thresholds.connectionUtilization) {
      alerts.push({
        id: `${shardId}_connections_${timestamp.getTime()}`,
        shardId,
        severity: connectionUtilization > 95 ? 'critical' : 'warning',
        type: AlertType.HIGH_CONNECTIONS,
        message: `Connection utilization ${connectionUtilization.toFixed(1)}% exceeds threshold ${thresholds.connectionUtilization}%`,
        value: connectionUtilization,
        threshold: thresholds.connectionUtilization,
        timestamp,
        acknowledged: false
      });
    }

    // Query latency alert
    if (metrics.queryLatencyMs > thresholds.queryLatency) {
      alerts.push({
        id: `${shardId}_latency_${timestamp.getTime()}`,
        shardId,
        severity: metrics.queryLatencyMs > thresholds.queryLatency * 2 ? 'error' : 'warning',
        type: AlertType.SLOW_QUERIES,
        message: `Query latency ${metrics.queryLatencyMs}ms exceeds threshold ${thresholds.queryLatency}ms`,
        value: metrics.queryLatencyMs,
        threshold: thresholds.queryLatency,
        timestamp,
        acknowledged: false
      });
    }

    // Replication lag alert
    if (metrics.replicationLagMs && metrics.replicationLagMs > thresholds.replicationLag) {
      alerts.push({
        id: `${shardId}_replication_${timestamp.getTime()}`,
        shardId,
        severity: 'error',
        type: AlertType.REPLICATION_LAG,
        message: `Replication lag ${metrics.replicationLagMs}ms exceeds threshold ${thresholds.replicationLag}ms`,
        value: metrics.replicationLagMs,
        threshold: thresholds.replicationLag,
        timestamp,
        acknowledged: false
      });
    }

    // Disk usage alert
    const diskUsage = (metrics.storageUsedGB / metrics.storageUsedGB) * 100; // Would need max storage
    if (diskUsage > thresholds.diskUsage) {
      alerts.push({
        id: `${shardId}_disk_${timestamp.getTime()}`,
        shardId,
        severity: 'critical',
        type: AlertType.DISK_SPACE,
        message: `Disk usage ${diskUsage.toFixed(1)}% exceeds threshold ${thresholds.diskUsage}%`,
        value: diskUsage,
        threshold: thresholds.diskUsage,
        timestamp,
        acknowledged: false
      });
    }

    return alerts;
  }

  /**
   * Generate recommendations based on metrics and alerts
   */
  private generateRecommendations(metrics: ShardMetrics, alerts: Alert[]): string[] {
    const recommendations: string[] = [];

    // CPU recommendations
    const cpuAlert = alerts.find(a => a.type === AlertType.HIGH_CPU);
    if (cpuAlert) {
      recommendations.push('Consider scaling up the instance or optimizing queries');
      recommendations.push('Review and optimize expensive queries');
    }

    // Memory recommendations
    const memoryAlert = alerts.find(a => a.type === AlertType.HIGH_MEMORY);
    if (memoryAlert) {
      recommendations.push('Increase memory allocation or optimize memory usage');
      recommendations.push('Review connection pool settings and cache configuration');
    }

    // Connection recommendations
    const connectionAlert = alerts.find(a => a.type === AlertType.HIGH_CONNECTIONS);
    if (connectionAlert) {
      recommendations.push('Increase max_connections or implement connection pooling');
      recommendations.push('Review application connection management');
    }

    // Query performance recommendations
    const latencyAlert = alerts.find(a => a.type === AlertType.SLOW_QUERIES);
    if (latencyAlert) {
      recommendations.push('Analyze and optimize slow queries');
      recommendations.push('Consider adding indexes or query result caching');
    }

    // Replication recommendations
    const replicationAlert = alerts.find(a => a.type === AlertType.REPLICATION_LAG);
    if (replicationAlert) {
      recommendations.push('Check network connectivity between primary and replica');
      recommendations.push('Consider upgrading replica instance or network bandwidth');
    }

    // General recommendations based on metrics
    if (metrics.throughputQPS > 1000) {
      recommendations.push('Consider implementing read replicas for load distribution');
    }

    if (metrics.storageUsedGB > 400) { // Assuming 500GB limit
      recommendations.push('Plan for storage expansion or data archival');
    }

    return [...new Set(recommendations)]; // Remove duplicates
  }

  /**
   * Process alerts
   */
  private async processAlerts(alerts: Alert[]): Promise<void> {
    for (const alert of alerts) {
      // Store alert
      const shardAlerts = this.alerts.get(alert.shardId) || [];
      shardAlerts.push(alert);
      this.alerts.set(alert.shardId, shardAlerts);

      // Send notifications based on severity
      switch (alert.severity) {
        case 'critical':
          await this.sendCriticalAlert(alert);
          break;
        case 'error':
          await this.sendErrorAlert(alert);
          break;
        case 'warning':
          await this.sendWarningAlert(alert);
          break;
        case 'info':
          await this.sendInfoAlert(alert);
          break;
      }

      // Store in Redis for persistence
      if (redisPool.isConnected) {
        const alertKey = `shard:alert:${alert.id}`;
        await redisPool.setJSON(alertKey, alert, 86400); // 24 hour TTL
      }

      this.emit('alertCreated', alert);
    }
  }

  /**
   * Send critical alert
   */
  private async sendCriticalAlert(alert: Alert): Promise<void> {
    console.error(`🚨 CRITICAL ALERT: ${alert.message}`);
    // Here you would integrate with alerting systems like PagerDuty, Slack, etc.
  }

  /**
   * Send error alert
   */
  private async sendErrorAlert(alert: Alert): Promise<void> {
    console.error(`❌ ERROR ALERT: ${alert.message}`);
  }

  /**
   * Send warning alert
   */
  private async sendWarningAlert(alert: Alert): Promise<void> {
    console.warn(`⚠️ WARNING ALERT: ${alert.message}`);
  }

  /**
   * Send info alert
   */
  private async sendInfoAlert(alert: Alert): Promise<void> {
    console.info(`ℹ️ INFO ALERT: ${alert.message}`);
  }

  /**
   * Attempt auto-recovery for critical shard
   */
  private async attemptAutoRecovery(shardId: string, report: ShardHealthReport): Promise<void> {
    console.log(`🔧 Attempting auto-recovery for shard ${shardId}...`);
    
    try {
      // Recovery strategies based on the issues
      const alerts = report.alerts;
      
      // High connection count - close idle connections
      if (alerts.some(a => a.type === AlertType.HIGH_CONNECTIONS)) {
        await this.closeIdleConnections(shardId);
      }

      // Slow queries - kill long-running queries
      if (alerts.some(a => a.type === AlertType.SLOW_QUERIES)) {
        await this.killLongRunningQueries(shardId);
      }

      // High memory - clear caches
      if (alerts.some(a => a.type === AlertType.HIGH_MEMORY)) {
        await this.clearShardCaches(shardId);
      }

      // Connection failure - attempt reconnection
      if (report.status === HealthStatus.FAILED) {
        await this.reconnectShard(shardId);
      }

      this.emit('autoRecoveryCompleted', { shardId, success: true });
      console.log(`✅ Auto-recovery completed for shard ${shardId}`);
      
    } catch (error) {
      this.emit('autoRecoveryFailed', { shardId, error: error.message });
      console.error(`❌ Auto-recovery failed for shard ${shardId}:`, error);
    }
  }

  /**
   * Close idle connections on a shard
   */
  private async closeIdleConnections(shardId: string): Promise<void> {
    const connection = this.shardManager.getConnection(shardId);
    if (!connection) return;

    try {
      // Terminate idle connections older than 5 minutes
      await connection.query(`
        SELECT pg_terminate_backend(pid)
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> pg_backend_pid()
          AND state = 'idle'
          AND state_change < now() - interval '5 minutes'
      `);
    } catch (error) {
      console.error(`Failed to close idle connections:`, error);
    }
  }

  /**
   * Kill long-running queries
   */
  private async killLongRunningQueries(shardId: string): Promise<void> {
    const connection = this.shardManager.getConnection(shardId);
    if (!connection) return;

    try {
      // Terminate queries running longer than 5 minutes
      await connection.query(`
        SELECT pg_cancel_backend(pid)
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> pg_backend_pid()
          AND state = 'active'
          AND query_start < now() - interval '5 minutes'
      `);
    } catch (error) {
      console.error(`Failed to kill long-running queries:`, error);
    }
  }

  /**
   * Clear shard caches
   */
  private async clearShardCaches(shardId: string): Promise<void> {
    // Clear application-level caches for this shard
    this.emit('clearShardCache', { shardId });
  }

  /**
   * Attempt to reconnect to a shard
   */
  private async reconnectShard(shardId: string): Promise<void> {
    // This would trigger reconnection logic in the shard manager
    await this.shardManager.checkShardHealth(shardId);
  }

  /**
   * Update performance metrics
   */
  private async updatePerformanceMetrics(shardId: string, metrics: ShardMetrics): Promise<void> {
    const perfMetrics: PerformanceMetrics = {
      timestamp: new Date(),
      shardId,
      qps: metrics.throughputQPS,
      avgLatency: metrics.queryLatencyMs,
      p50Latency: metrics.queryLatencyMs * 0.8, // Estimate
      p95Latency: metrics.queryLatencyMs * 1.5, // Estimate
      p99Latency: metrics.queryLatencyMs * 2, // Estimate
      errorRate: 0, // Would calculate from actual error tracking
      throughput: metrics.throughputQPS * 1024 // bytes/sec estimate
    };

    // Store in history
    const history = this.performanceHistory.get(shardId) || [];
    history.push(perfMetrics);
    this.performanceHistory.set(shardId, history);

    // Buffer for batch writing
    const buffer = this.metricsBuffer.get(shardId) || [];
    buffer.push(perfMetrics);
    this.metricsBuffer.set(shardId, buffer);

    // Flush buffer if it's large enough
    if (buffer.length >= 10) {
      await this.flushMetricsBuffer(shardId);
    }
  }

  /**
   * Flush metrics buffer to storage
   */
  private async flushMetricsBuffer(shardId: string): Promise<void> {
    const buffer = this.metricsBuffer.get(shardId);
    if (!buffer || buffer.length === 0) return;

    // Store in Redis
    if (redisPool.isConnected) {
      const key = `shard:metrics:${shardId}:${Date.now()}`;
      await redisPool.setJSON(key, buffer, 86400); // 24 hour TTL
    }

    // Clear buffer
    this.metricsBuffer.set(shardId, []);
  }

  /**
   * Store health report
   */
  private storeHealthReport(shardId: string, report: ShardHealthReport): void {
    const reports = this.healthReports.get(shardId) || [];
    reports.push(report);
    
    // Keep only recent reports
    const cutoff = Date.now() - this.config.metricsRetention;
    const recentReports = reports.filter(r => r.timestamp.getTime() > cutoff);
    
    this.healthReports.set(shardId, recentReports);
  }

  /**
   * Clean up old data
   */
  private cleanupOldData(): void {
    const cutoff = Date.now() - this.config.metricsRetention;
    
    // Clean health reports
    for (const [shardId, reports] of this.healthReports) {
      const recentReports = reports.filter(r => r.timestamp.getTime() > cutoff);
      this.healthReports.set(shardId, recentReports);
    }

    // Clean alerts
    for (const [shardId, alerts] of this.alerts) {
      const recentAlerts = alerts.filter(a => a.timestamp.getTime() > cutoff);
      this.alerts.set(shardId, recentAlerts);
    }

    // Clean performance history
    for (const [shardId, history] of this.performanceHistory) {
      const recentHistory = history.filter(h => h.timestamp.getTime() > cutoff);
      this.performanceHistory.set(shardId, recentHistory);
    }
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    this.shardManager.on('shardFailure', ({ shardId }) => {
      this.handleShardFailure(shardId);
    });

    this.shardManager.on('shardRegistered', (shardId) => {
      console.log(`📊 Starting monitoring for new shard ${shardId}`);
    });

    this.shardManager.on('shardUnregistered', (shardId) => {
      console.log(`📊 Stopping monitoring for removed shard ${shardId}`);
      this.healthReports.delete(shardId);
      this.alerts.delete(shardId);
      this.performanceHistory.delete(shardId);
    });
  }

  /**
   * Handle shard failure
   */
  private handleShardFailure(shardId: string): void {
    const alert: Alert = {
      id: `${shardId}_failure_${Date.now()}`,
      shardId,
      severity: 'critical',
      type: AlertType.CONNECTION_FAILURE,
      message: `Shard ${shardId} has failed`,
      value: 0,
      threshold: 0,
      timestamp: new Date(),
      acknowledged: false
    };

    this.processAlerts([alert]);
  }

  /**
   * Get current health status for all shards
   */
  getHealthStatus(): Map<string, ShardHealthReport> {
    const status = new Map<string, ShardHealthReport>();
    
    for (const [shardId, reports] of this.healthReports) {
      if (reports.length > 0) {
        status.set(shardId, reports[reports.length - 1]);
      }
    }
    
    return status;
  }

  /**
   * Get alerts for a shard
   */
  getAlerts(shardId?: string, acknowledged?: boolean): Alert[] {
    if (shardId) {
      const alerts = this.alerts.get(shardId) || [];
      if (acknowledged !== undefined) {
        return alerts.filter(a => a.acknowledged === acknowledged);
      }
      return alerts;
    }

    // Get all alerts
    const allAlerts: Alert[] = [];
    for (const alerts of this.alerts.values()) {
      allAlerts.push(...alerts);
    }
    
    if (acknowledged !== undefined) {
      return allAlerts.filter(a => a.acknowledged === acknowledged);
    }
    
    return allAlerts;
  }

  /**
   * Acknowledge an alert
   */
  acknowledgeAlert(alertId: string): boolean {
    for (const alerts of this.alerts.values()) {
      const alert = alerts.find(a => a.id === alertId);
      if (alert) {
        alert.acknowledged = true;
        this.emit('alertAcknowledged', alert);
        return true;
      }
    }
    return false;
  }

  /**
   * Get capacity metrics for a shard
   */
  async getCapacityMetrics(shardId: string): Promise<CapacityMetrics | null> {
    const connection = this.shardManager.getConnection(shardId);
    if (!connection) return null;

    try {
      // Get storage metrics
      const storageResult = await connection.query(`
        SELECT 
          pg_database_size(current_database()) as used_bytes,
          pg_tablespace_size('pg_default') as total_bytes
      `);

      // Get connection metrics
      const connectionResult = await connection.query(`
        SELECT 
          count(*) as active_connections,
          max_connections
        FROM pg_stat_activity, pg_settings
        WHERE name = 'max_connections'
        GROUP BY max_connections
      `);

      // Get tenant and document counts
      const tenantCount = 100; // Would query actual count
      const documentCount = 10000; // Would query actual count
      
      const usedStorage = parseInt(storageResult.rows[0]?.used_bytes || '0') / 1024 / 1024 / 1024; // GB
      const totalStorage = 500; // Assuming 500GB limit
      const freeStorage = totalStorage - usedStorage;
      
      // Calculate growth rate (simplified)
      const growthRate = 1.0; // GB per day estimate
      const estimatedCapacityDays = Math.floor(freeStorage / growthRate);

      return {
        shardId,
        totalStorage,
        usedStorage,
        freeStorage,
        totalConnections: parseInt(connectionResult.rows[0]?.max_connections || '100'),
        activeConnections: parseInt(connectionResult.rows[0]?.active_connections || '0'),
        tenantCount,
        documentCount,
        growthRate,
        estimatedCapacityDays
      };

    } catch (error) {
      console.error(`Failed to get capacity metrics for shard ${shardId}:`, error);
      return null;
    }
  }

  /**
   * Get performance trends
   */
  getPerformanceTrends(shardId: string, duration: number = 3600000): PerformanceMetrics[] {
    const history = this.performanceHistory.get(shardId) || [];
    const cutoff = Date.now() - duration;
    
    return history.filter(h => h.timestamp.getTime() > cutoff);
  }

  /**
   * Generate monitoring report
   */
  generateReport(): any {
    const report = {
      timestamp: new Date(),
      summary: {
        totalShards: this.shardManager.getAllShards().length,
        healthyShards: 0,
        warningShards: 0,
        criticalShards: 0,
        failedShards: 0
      },
      shards: [] as any[],
      alerts: {
        total: 0,
        critical: 0,
        error: 0,
        warning: 0,
        unacknowledged: 0
      },
      recommendations: [] as string[]
    };

    // Analyze health status
    const healthStatus = this.getHealthStatus();
    for (const [shardId, health] of healthStatus) {
      switch (health.status) {
        case HealthStatus.HEALTHY:
          report.summary.healthyShards++;
          break;
        case HealthStatus.WARNING:
          report.summary.warningShards++;
          break;
        case HealthStatus.CRITICAL:
          report.summary.criticalShards++;
          break;
        case HealthStatus.FAILED:
          report.summary.failedShards++;
          break;
      }

      report.shards.push({
        id: shardId,
        status: health.status,
        score: health.score,
        alerts: health.alerts.length
      });
    }

    // Analyze alerts
    const allAlerts = this.getAlerts();
    report.alerts.total = allAlerts.length;
    report.alerts.critical = allAlerts.filter(a => a.severity === 'critical').length;
    report.alerts.error = allAlerts.filter(a => a.severity === 'error').length;
    report.alerts.warning = allAlerts.filter(a => a.severity === 'warning').length;
    report.alerts.unacknowledged = allAlerts.filter(a => !a.acknowledged).length;

    // Generate overall recommendations
    if (report.summary.failedShards > 0) {
      report.recommendations.push('Immediate attention required for failed shards');
    }
    if (report.summary.criticalShards > 0) {
      report.recommendations.push('Review and address critical shard issues');
    }
    if (report.alerts.unacknowledged > 10) {
      report.recommendations.push('Review and acknowledge pending alerts');
    }

    return report;
  }
}

export default ShardMonitoringService;