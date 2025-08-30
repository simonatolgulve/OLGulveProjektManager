/**
 * Redis Monitoring and Metrics Service
 * Provides comprehensive monitoring, alerting, and performance tracking
 */

import { EventEmitter } from 'events';
import { redisCluster } from '../lib/redis-cluster-enhanced';
import * as os from 'os';
import { promises as fs } from 'fs';
import * as path from 'path';

// Metric types
interface MetricSnapshot {
  timestamp: Date;
  hitRate: number;
  missRate: number;
  avgResponseTime: number;
  p95ResponseTime: number;
  p99ResponseTime: number;
  totalRequests: number;
  requestsPerSecond: number;
  cacheSize: number;
  memoryUsage: number;
  evictions: number;
  errors: number;
  connections: number;
  cpuUsage: number;
  systemMemory: number;
}

interface HealthStatus {
  healthy: boolean;
  status: 'healthy' | 'degraded' | 'critical';
  issues: string[];
  recommendations: string[];
  lastCheck: Date;
}

interface PerformanceAlert {
  id: string;
  type: 'warning' | 'critical';
  metric: string;
  value: number;
  threshold: number;
  message: string;
  timestamp: Date;
  resolved: boolean;
}

// Thresholds for alerts
const ALERT_THRESHOLDS = {
  HIT_RATE_WARNING: 70,      // %
  HIT_RATE_CRITICAL: 50,      // %
  RESPONSE_TIME_WARNING: 100, // ms
  RESPONSE_TIME_CRITICAL: 500, // ms
  ERROR_RATE_WARNING: 1,      // %
  ERROR_RATE_CRITICAL: 5,     // %
  MEMORY_USAGE_WARNING: 80,   // %
  MEMORY_USAGE_CRITICAL: 90,  // %
  EVICTION_RATE_WARNING: 100, // per minute
  EVICTION_RATE_CRITICAL: 1000, // per minute
  CONNECTION_WARNING: 100,     // connections
  CONNECTION_CRITICAL: 500,    // connections
};

/**
 * Redis Monitoring Service
 */
export class RedisMonitoringService extends EventEmitter {
  private metricsHistory: MetricSnapshot[] = [];
  private alerts: Map<string, PerformanceAlert> = new Map();
  private healthStatus: HealthStatus;
  private monitoringInterval?: NodeJS.Timer;
  private metricsRetentionHours = 24;
  private lastMetrics?: MetricSnapshot;
  private metricsFilePath: string;

  constructor() {
    super();
    
    this.healthStatus = {
      healthy: true,
      status: 'healthy',
      issues: [],
      recommendations: [],
      lastCheck: new Date(),
    };
    
    this.metricsFilePath = path.join(
      process.cwd(),
      'logs',
      'redis-metrics.json'
    );
    
    this.initialize();
  }

  /**
   * Initialize monitoring
   */
  private async initialize(): Promise<void> {
    // Setup Redis event listeners
    this.setupEventListeners();
    
    // Load historical metrics
    await this.loadHistoricalMetrics();
    
    // Start monitoring
    this.startMonitoring();
    
    console.log('📊 Redis Monitoring Service initialized');
  }

  /**
   * Setup event listeners
   */
  private setupEventListeners(): void {
    // Listen to Redis events
    redisCluster.on('error', (error) => {
      this.handleRedisError(error);
    });
    
    redisCluster.on('connect', () => {
      this.updateHealthStatus('Connection established', 'healthy');
    });
    
    redisCluster.on('close', () => {
      this.updateHealthStatus('Connection closed', 'degraded');
    });
    
    redisCluster.on('cluster-degraded', (info) => {
      this.handleClusterDegradation(info);
    });
    
    redisCluster.on('high-latency', (latency) => {
      this.createAlert('high-latency', 'warning', 'response_time', latency, ALERT_THRESHOLDS.RESPONSE_TIME_WARNING);
    });
    
    redisCluster.on('high-memory', (memoryInfo) => {
      this.handleHighMemory(memoryInfo);
    });
  }

  /**
   * Start monitoring
   */
  private startMonitoring(): void {
    // Collect metrics every 30 seconds
    this.monitoringInterval = setInterval(async () => {
      await this.collectMetrics();
    }, 30000);
    
    // Initial collection
    this.collectMetrics();
  }

  /**
   * Collect metrics
   */
  private async collectMetrics(): Promise<void> {
    try {
      const metrics = redisCluster.getMetrics();
      const connectionInfo = await redisCluster.getConnectionInfo();
      
      // Calculate rates
      const now = Date.now();
      const timeDiff = this.lastMetrics 
        ? (now - this.lastMetrics.timestamp.getTime()) / 1000 
        : 30;
      
      const requestsPerSecond = this.lastMetrics
        ? (metrics.totalRequests - this.lastMetrics.totalRequests) / timeDiff
        : 0;
      
      const evictionRate = this.lastMetrics
        ? (metrics.evictions - this.lastMetrics.evictions) / timeDiff * 60 // per minute
        : 0;
      
      // Get system metrics
      const cpuUsage = os.loadavg()[0] / os.cpus().length * 100;
      const systemMemory = (1 - os.freemem() / os.totalmem()) * 100;
      
      // Create snapshot
      const snapshot: MetricSnapshot = {
        timestamp: new Date(),
        hitRate: metrics.hitRate,
        missRate: 100 - metrics.hitRate,
        avgResponseTime: metrics.avgResponseTime,
        p95ResponseTime: metrics.p95ResponseTime,
        p99ResponseTime: metrics.p99ResponseTime,
        totalRequests: metrics.totalRequests,
        requestsPerSecond,
        cacheSize: metrics.cacheSize,
        memoryUsage: 0, // Will be updated from Redis info
        evictions: metrics.evictions,
        errors: metrics.errors,
        connections: metrics.connections,
        cpuUsage,
        systemMemory,
      };
      
      // Get Redis memory usage
      try {
        const detailedInfo = await redisCluster.getDetailedInfo();
        if (detailedInfo?.memory) {
          const used = parseInt(detailedInfo.memory.used?.replace(/[^\d]/g, '') || '0');
          const max = parseInt(detailedInfo.memory.peak?.replace(/[^\d]/g, '') || '1');
          snapshot.memoryUsage = (used / max) * 100;
        }
      } catch (error) {
        console.error('Error getting Redis memory info:', error);
      }
      
      // Store snapshot
      this.metricsHistory.push(snapshot);
      this.lastMetrics = snapshot;
      
      // Cleanup old metrics
      this.cleanupOldMetrics();
      
      // Check for issues
      this.checkMetricThresholds(snapshot, evictionRate);
      
      // Update health status
      this.performHealthCheck(snapshot);
      
      // Emit metrics event
      this.emit('metrics', snapshot);
      
      // Save metrics periodically
      if (this.metricsHistory.length % 10 === 0) {
        await this.saveMetrics();
      }
      
    } catch (error) {
      console.error('Error collecting metrics:', error);
      this.updateHealthStatus('Metrics collection failed', 'degraded');
    }
  }

  /**
   * Check metric thresholds and create alerts
   */
  private checkMetricThresholds(snapshot: MetricSnapshot, evictionRate: number): void {
    // Check hit rate
    if (snapshot.hitRate < ALERT_THRESHOLDS.HIT_RATE_CRITICAL) {
      this.createAlert('low-hit-rate', 'critical', 'hit_rate', snapshot.hitRate, ALERT_THRESHOLDS.HIT_RATE_CRITICAL);
    } else if (snapshot.hitRate < ALERT_THRESHOLDS.HIT_RATE_WARNING) {
      this.createAlert('low-hit-rate', 'warning', 'hit_rate', snapshot.hitRate, ALERT_THRESHOLDS.HIT_RATE_WARNING);
    } else {
      this.resolveAlert('low-hit-rate');
    }
    
    // Check response time
    if (snapshot.p95ResponseTime > ALERT_THRESHOLDS.RESPONSE_TIME_CRITICAL) {
      this.createAlert('high-response-time', 'critical', 'p95_response_time', snapshot.p95ResponseTime, ALERT_THRESHOLDS.RESPONSE_TIME_CRITICAL);
    } else if (snapshot.p95ResponseTime > ALERT_THRESHOLDS.RESPONSE_TIME_WARNING) {
      this.createAlert('high-response-time', 'warning', 'p95_response_time', snapshot.p95ResponseTime, ALERT_THRESHOLDS.RESPONSE_TIME_WARNING);
    } else {
      this.resolveAlert('high-response-time');
    }
    
    // Check error rate
    const errorRate = snapshot.totalRequests > 0 
      ? (snapshot.errors / snapshot.totalRequests) * 100 
      : 0;
    
    if (errorRate > ALERT_THRESHOLDS.ERROR_RATE_CRITICAL) {
      this.createAlert('high-error-rate', 'critical', 'error_rate', errorRate, ALERT_THRESHOLDS.ERROR_RATE_CRITICAL);
    } else if (errorRate > ALERT_THRESHOLDS.ERROR_RATE_WARNING) {
      this.createAlert('high-error-rate', 'warning', 'error_rate', errorRate, ALERT_THRESHOLDS.ERROR_RATE_WARNING);
    } else {
      this.resolveAlert('high-error-rate');
    }
    
    // Check memory usage
    if (snapshot.memoryUsage > ALERT_THRESHOLDS.MEMORY_USAGE_CRITICAL) {
      this.createAlert('high-memory', 'critical', 'memory_usage', snapshot.memoryUsage, ALERT_THRESHOLDS.MEMORY_USAGE_CRITICAL);
    } else if (snapshot.memoryUsage > ALERT_THRESHOLDS.MEMORY_USAGE_WARNING) {
      this.createAlert('high-memory', 'warning', 'memory_usage', snapshot.memoryUsage, ALERT_THRESHOLDS.MEMORY_USAGE_WARNING);
    } else {
      this.resolveAlert('high-memory');
    }
    
    // Check eviction rate
    if (evictionRate > ALERT_THRESHOLDS.EVICTION_RATE_CRITICAL) {
      this.createAlert('high-evictions', 'critical', 'eviction_rate', evictionRate, ALERT_THRESHOLDS.EVICTION_RATE_CRITICAL);
    } else if (evictionRate > ALERT_THRESHOLDS.EVICTION_RATE_WARNING) {
      this.createAlert('high-evictions', 'warning', 'eviction_rate', evictionRate, ALERT_THRESHOLDS.EVICTION_RATE_WARNING);
    } else {
      this.resolveAlert('high-evictions');
    }
    
    // Check connections
    if (snapshot.connections > ALERT_THRESHOLDS.CONNECTION_CRITICAL) {
      this.createAlert('high-connections', 'critical', 'connections', snapshot.connections, ALERT_THRESHOLDS.CONNECTION_CRITICAL);
    } else if (snapshot.connections > ALERT_THRESHOLDS.CONNECTION_WARNING) {
      this.createAlert('high-connections', 'warning', 'connections', snapshot.connections, ALERT_THRESHOLDS.CONNECTION_WARNING);
    } else {
      this.resolveAlert('high-connections');
    }
  }

  /**
   * Create or update alert
   */
  private createAlert(
    id: string,
    type: 'warning' | 'critical',
    metric: string,
    value: number,
    threshold: number
  ): void {
    const existing = this.alerts.get(id);
    
    if (existing && !existing.resolved) {
      // Update existing alert
      existing.value = value;
      existing.timestamp = new Date();
    } else {
      // Create new alert
      const alert: PerformanceAlert = {
        id,
        type,
        metric,
        value,
        threshold,
        message: this.getAlertMessage(id, metric, value, threshold),
        timestamp: new Date(),
        resolved: false,
      };
      
      this.alerts.set(id, alert);
      
      console.log(`🚨 ${type.toUpperCase()}: ${alert.message}`);
      this.emit('alert', alert);
    }
  }

  /**
   * Resolve alert
   */
  private resolveAlert(id: string): void {
    const alert = this.alerts.get(id);
    if (alert && !alert.resolved) {
      alert.resolved = true;
      console.log(`✅ Alert resolved: ${id}`);
      this.emit('alert-resolved', alert);
    }
  }

  /**
   * Get alert message
   */
  private getAlertMessage(id: string, metric: string, value: number, threshold: number): string {
    const messages: Record<string, string> = {
      'low-hit-rate': `Cache hit rate is ${value.toFixed(1)}% (threshold: ${threshold}%)`,
      'high-response-time': `P95 response time is ${value.toFixed(0)}ms (threshold: ${threshold}ms)`,
      'high-error-rate': `Error rate is ${value.toFixed(2)}% (threshold: ${threshold}%)`,
      'high-memory': `Memory usage is ${value.toFixed(1)}% (threshold: ${threshold}%)`,
      'high-evictions': `Eviction rate is ${value.toFixed(0)}/min (threshold: ${threshold}/min)`,
      'high-connections': `Connection count is ${value} (threshold: ${threshold})`,
      'high-latency': `Response latency is ${value}ms (threshold: ${threshold}ms)`,
    };
    
    return messages[id] || `${metric} is ${value} (threshold: ${threshold})`;
  }

  /**
   * Perform health check
   */
  private performHealthCheck(snapshot: MetricSnapshot): void {
    const issues: string[] = [];
    const recommendations: string[] = [];
    
    // Check hit rate
    if (snapshot.hitRate < 50) {
      issues.push('Very low cache hit rate');
      recommendations.push('Review cache TTL settings and invalidation patterns');
    } else if (snapshot.hitRate < 70) {
      issues.push('Low cache hit rate');
      recommendations.push('Consider increasing cache TTL for frequently accessed data');
    }
    
    // Check response time
    if (snapshot.p95ResponseTime > 200) {
      issues.push('High response latency');
      recommendations.push('Check network latency and Redis server load');
    }
    
    // Check memory
    if (snapshot.memoryUsage > 90) {
      issues.push('Critical memory usage');
      recommendations.push('Increase Redis memory limit or enable eviction policies');
    } else if (snapshot.memoryUsage > 80) {
      issues.push('High memory usage');
      recommendations.push('Monitor memory usage and consider scaling');
    }
    
    // Check evictions
    if (snapshot.evictions > this.lastMetrics?.evictions ?? 0) {
      issues.push('Cache evictions occurring');
      recommendations.push('Increase memory allocation or optimize cache usage');
    }
    
    // Check errors
    const errorRate = snapshot.totalRequests > 0 
      ? (snapshot.errors / snapshot.totalRequests) * 100 
      : 0;
    
    if (errorRate > 5) {
      issues.push('High error rate');
      recommendations.push('Check Redis connection and server health');
    }
    
    // Determine overall status
    let status: 'healthy' | 'degraded' | 'critical' = 'healthy';
    
    if (issues.length > 3 || snapshot.hitRate < 30 || errorRate > 10) {
      status = 'critical';
    } else if (issues.length > 0) {
      status = 'degraded';
    }
    
    this.healthStatus = {
      healthy: status === 'healthy',
      status,
      issues,
      recommendations,
      lastCheck: new Date(),
    };
    
    // Emit health status
    this.emit('health-status', this.healthStatus);
  }

  /**
   * Handle Redis error
   */
  private handleRedisError(error: any): void {
    console.error('Redis error in monitoring:', error);
    this.updateHealthStatus(`Redis error: ${error.message}`, 'degraded');
  }

  /**
   * Handle cluster degradation
   */
  private handleClusterDegradation(info: any): void {
    const message = `Cluster degraded: ${info.healthPercentage}% healthy (${info.healthyNodes}/${info.totalNodes} nodes)`;
    this.updateHealthStatus(message, 'degraded');
    
    this.createAlert(
      'cluster-degraded',
      info.healthPercentage < 30 ? 'critical' : 'warning',
      'cluster_health',
      info.healthPercentage,
      50
    );
  }

  /**
   * Handle high memory
   */
  private handleHighMemory(memoryInfo: any): void {
    const usage = (memoryInfo.usedMemoryRss / memoryInfo.maxMemory) * 100;
    this.createAlert('high-memory', 'warning', 'memory_usage', usage, ALERT_THRESHOLDS.MEMORY_USAGE_WARNING);
  }

  /**
   * Update health status
   */
  private updateHealthStatus(message: string, status: 'healthy' | 'degraded' | 'critical'): void {
    if (!this.healthStatus.issues.includes(message)) {
      this.healthStatus.issues.push(message);
    }
    
    this.healthStatus.status = status;
    this.healthStatus.healthy = status === 'healthy';
    this.healthStatus.lastCheck = new Date();
  }

  /**
   * Cleanup old metrics
   */
  private cleanupOldMetrics(): void {
    const cutoffTime = Date.now() - (this.metricsRetentionHours * 60 * 60 * 1000);
    
    this.metricsHistory = this.metricsHistory.filter(
      m => m.timestamp.getTime() > cutoffTime
    );
  }

  /**
   * Save metrics to file
   */
  private async saveMetrics(): Promise<void> {
    try {
      const dir = path.dirname(this.metricsFilePath);
      await fs.mkdir(dir, { recursive: true });
      
      const data = {
        timestamp: new Date().toISOString(),
        metrics: this.metricsHistory.slice(-100), // Save last 100 entries
        alerts: Array.from(this.alerts.values()),
        healthStatus: this.healthStatus,
      };
      
      await fs.writeFile(
        this.metricsFilePath,
        JSON.stringify(data, null, 2),
        'utf-8'
      );
    } catch (error) {
      console.error('Error saving metrics:', error);
    }
  }

  /**
   * Load historical metrics
   */
  private async loadHistoricalMetrics(): Promise<void> {
    try {
      const data = await fs.readFile(this.metricsFilePath, 'utf-8');
      const parsed = JSON.parse(data);
      
      if (parsed.metrics) {
        this.metricsHistory = parsed.metrics.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp),
        }));
        
        console.log(`📈 Loaded ${this.metricsHistory.length} historical metrics`);
      }
    } catch (error) {
      // File doesn't exist or is invalid, start fresh
      console.log('📊 Starting fresh metrics collection');
    }
  }

  /**
   * Get current metrics
   */
  getCurrentMetrics(): MetricSnapshot | undefined {
    return this.lastMetrics;
  }

  /**
   * Get metrics history
   */
  getMetricsHistory(hours: number = 1): MetricSnapshot[] {
    const cutoffTime = Date.now() - (hours * 60 * 60 * 1000);
    return this.metricsHistory.filter(
      m => m.timestamp.getTime() > cutoffTime
    );
  }

  /**
   * Get active alerts
   */
  getActiveAlerts(): PerformanceAlert[] {
    return Array.from(this.alerts.values()).filter(a => !a.resolved);
  }

  /**
   * Get health status
   */
  getHealthStatus(): HealthStatus {
    return { ...this.healthStatus };
  }

  /**
   * Get performance summary
   */
  getPerformanceSummary(hours: number = 1): any {
    const history = this.getMetricsHistory(hours);
    
    if (history.length === 0) {
      return null;
    }
    
    const summary = {
      period: `${hours} hour(s)`,
      samples: history.length,
      averageHitRate: 0,
      averageResponseTime: 0,
      p95ResponseTime: 0,
      p99ResponseTime: 0,
      totalRequests: 0,
      totalErrors: 0,
      maxConnections: 0,
      averageMemoryUsage: 0,
      totalEvictions: 0,
    };
    
    // Calculate averages
    for (const metric of history) {
      summary.averageHitRate += metric.hitRate;
      summary.averageResponseTime += metric.avgResponseTime;
      summary.p95ResponseTime += metric.p95ResponseTime;
      summary.p99ResponseTime += metric.p99ResponseTime;
      summary.averageMemoryUsage += metric.memoryUsage;
      summary.maxConnections = Math.max(summary.maxConnections, metric.connections);
    }
    
    summary.averageHitRate /= history.length;
    summary.averageResponseTime /= history.length;
    summary.p95ResponseTime /= history.length;
    summary.p99ResponseTime /= history.length;
    summary.averageMemoryUsage /= history.length;
    
    // Calculate totals
    const first = history[0];
    const last = history[history.length - 1];
    summary.totalRequests = last.totalRequests - first.totalRequests;
    summary.totalErrors = last.errors - first.errors;
    summary.totalEvictions = last.evictions - first.evictions;
    
    return summary;
  }

  /**
   * Generate performance report
   */
  generateReport(): string {
    const summary = this.getPerformanceSummary(24);
    const alerts = this.getActiveAlerts();
    const health = this.getHealthStatus();
    
    let report = '# Redis Cache Performance Report\n\n';
    report += `Generated: ${new Date().toISOString()}\n\n`;
    
    // Health Status
    report += `## Health Status\n`;
    report += `Status: ${health.status.toUpperCase()}\n`;
    
    if (health.issues.length > 0) {
      report += `\n### Issues:\n`;
      health.issues.forEach(issue => {
        report += `- ${issue}\n`;
      });
    }
    
    if (health.recommendations.length > 0) {
      report += `\n### Recommendations:\n`;
      health.recommendations.forEach(rec => {
        report += `- ${rec}\n`;
      });
    }
    
    // Performance Summary
    if (summary) {
      report += `\n## Performance Summary (24 hours)\n`;
      report += `- Average Hit Rate: ${summary.averageHitRate.toFixed(1)}%\n`;
      report += `- Average Response Time: ${summary.averageResponseTime.toFixed(2)}ms\n`;
      report += `- P95 Response Time: ${summary.p95ResponseTime.toFixed(2)}ms\n`;
      report += `- P99 Response Time: ${summary.p99ResponseTime.toFixed(2)}ms\n`;
      report += `- Total Requests: ${summary.totalRequests.toLocaleString()}\n`;
      report += `- Total Errors: ${summary.totalErrors.toLocaleString()}\n`;
      report += `- Average Memory Usage: ${summary.averageMemoryUsage.toFixed(1)}%\n`;
      report += `- Total Evictions: ${summary.totalEvictions.toLocaleString()}\n`;
      report += `- Max Connections: ${summary.maxConnections}\n`;
    }
    
    // Active Alerts
    if (alerts.length > 0) {
      report += `\n## Active Alerts\n`;
      alerts.forEach(alert => {
        report += `\n### ${alert.type.toUpperCase()}: ${alert.id}\n`;
        report += `- Message: ${alert.message}\n`;
        report += `- Metric: ${alert.metric}\n`;
        report += `- Value: ${alert.value}\n`;
        report += `- Threshold: ${alert.threshold}\n`;
        report += `- Since: ${alert.timestamp.toISOString()}\n`;
      });
    }
    
    return report;
  }

  /**
   * Stop monitoring
   */
  stop(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = undefined;
    }
    
    this.saveMetrics();
    this.removeAllListeners();
    
    console.log('📊 Redis Monitoring Service stopped');
  }
}

// Export singleton instance
let monitoringService: RedisMonitoringService | null = null;

export function getRedisMonitoringService(): RedisMonitoringService {
  if (!monitoringService) {
    monitoringService = new RedisMonitoringService();
  }
  return monitoringService;
}

// Export monitoring helpers
export const getMetrics = () => monitoringService?.getCurrentMetrics();
export const getHealthStatus = () => monitoringService?.getHealthStatus();
export const getActiveAlerts = () => monitoringService?.getActiveAlerts();
export const getPerformanceReport = () => monitoringService?.generateReport();