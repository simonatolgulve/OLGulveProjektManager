import { EventEmitter } from 'events';
import { queueManager } from '../lib/queue';
import { getRabbitMQHealth, getQueueMetrics } from '../lib/rabbitmq';
import { bullRedis } from '../lib/redis';

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  condition: AlertCondition;
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
  cooldownMinutes: number;
  channels: AlertChannel[];
  metadata?: any;
}

export interface AlertCondition {
  type: 'threshold' | 'rate' | 'anomaly' | 'health';
  metric: string;
  operator: '>' | '<' | '=' | '!=' | 'contains' | 'not_contains';
  value: number | string | boolean;
  timeWindow: number; // minutes
  evaluationInterval: number; // seconds
}

export interface AlertChannel {
  type: 'webhook' | 'email' | 'slack' | 'sms' | 'log';
  config: {
    url?: string;
    recipients?: string[];
    apiKey?: string;
    template?: string;
  };
}

export interface Alert {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: string;
  message: string;
  timestamp: Date;
  resolved: boolean;
  resolvedAt?: Date;
  metadata: any;
  acknowledgments: Array<{
    userId: string;
    timestamp: Date;
    note?: string;
  }>;
}

export interface SystemMetrics {
  timestamp: Date;
  system: {
    uptime: number;
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
    cpu: {
      percentage: number;
      loadAverage: number[];
    };
    disk: {
      used: number;
      total: number;
      percentage: number;
    };
  };
  database: {
    connected: boolean;
    connections: number;
    queryTime: number;
    deadlocks: number;
  };
  queues: {
    totalJobs: number;
    failedJobs: number;
    processingJobs: number;
    waitingJobs: number;
    averageWaitTime: number;
    throughput: number;
  };
  rabbitmq: {
    connected: boolean;
    queues: number;
    exchanges: number;
    totalMessages: number;
    deadLetterMessages: number;
  };
  redis: {
    connected: boolean;
    memory: number;
    keyspace: number;
    hitRate: number;
  };
  minio: {
    connected: boolean;
    buckets: number;
    objects: number;
    storage: number;
  };
}

export class MonitoringAlertingService extends EventEmitter {
  private alerts: Map<string, Alert> = new Map();
  private alertRules: Map<string, AlertRule> = new Map();
  private metrics: SystemMetrics[] = [];
  private metricsRetentionHours = 24;
  private monitoringTimer?: NodeJS.Timeout;
  private alertCooldowns: Map<string, Date> = new Map();

  constructor() {
    super();
    this.setupDefaultAlertRules();
  }

  /**
   * Initialize monitoring and alerting service
   */
  public async initialize(): Promise<void> {
    try {
      await this.loadAlertRules();
      await this.loadAlerts();
      this.startMonitoring();
      
      console.log('📊 Monitoring & Alerting Service initialized');
    } catch (error) {
      console.error('❌ Failed to initialize Monitoring & Alerting Service:', error);
      throw error;
    }
  }

  /**
   * Add or update alert rule
   */
  public addAlertRule(rule: AlertRule): void {
    this.alertRules.set(rule.id, rule);
    console.log(`🚨 Alert rule added: ${rule.name}`);
    this.emit('ruleAdded', rule);
  }

  /**
   * Remove alert rule
   */
  public removeAlertRule(ruleId: string): boolean {
    const rule = this.alertRules.get(ruleId);
    if (rule) {
      this.alertRules.delete(ruleId);
      console.log(`🗑️ Alert rule removed: ${rule.name}`);
      this.emit('ruleRemoved', rule);
      return true;
    }
    return false;
  }

  /**
   * Get all alert rules
   */
  public getAlertRules(): AlertRule[] {
    return Array.from(this.alertRules.values());
  }

  /**
   * Get active alerts
   */
  public getActiveAlerts(): Alert[] {
    return Array.from(this.alerts.values()).filter(alert => !alert.resolved);
  }

  /**
   * Get all alerts with filtering
   */
  public getAlerts(filters: {
    severity?: string[];
    resolved?: boolean;
    timeRange?: { start: Date; end: Date };
    ruleId?: string;
  } = {}): Alert[] {
    let alerts = Array.from(this.alerts.values());

    if (filters.severity && filters.severity.length > 0) {
      alerts = alerts.filter(alert => filters.severity!.includes(alert.severity));
    }

    if (filters.resolved !== undefined) {
      alerts = alerts.filter(alert => alert.resolved === filters.resolved);
    }

    if (filters.timeRange) {
      alerts = alerts.filter(alert => 
        alert.timestamp >= filters.timeRange!.start && 
        alert.timestamp <= filters.timeRange!.end
      );
    }

    if (filters.ruleId) {
      alerts = alerts.filter(alert => alert.ruleId === filters.ruleId);
    }

    return alerts.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  /**
   * Acknowledge alert
   */
  public acknowledgeAlert(alertId: string, userId: string, note?: string): boolean {
    const alert = this.alerts.get(alertId);
    if (alert && !alert.resolved) {
      alert.acknowledgments.push({
        userId,
        timestamp: new Date(),
        note,
      });
      console.log(`✅ Alert acknowledged: ${alert.ruleName} by ${userId}`);
      this.emit('alertAcknowledged', alert, userId, note);
      return true;
    }
    return false;
  }

  /**
   * Resolve alert
   */
  public resolveAlert(alertId: string, userId?: string): boolean {
    const alert = this.alerts.get(alertId);
    if (alert && !alert.resolved) {
      alert.resolved = true;
      alert.resolvedAt = new Date();
      console.log(`✅ Alert resolved: ${alert.ruleName}`);
      this.emit('alertResolved', alert, userId);
      return true;
    }
    return false;
  }

  /**
   * Get current system metrics
   */
  public async getCurrentMetrics(): Promise<SystemMetrics> {
    try {
      const metrics: SystemMetrics = {
        timestamp: new Date(),
        system: await this.getSystemMetrics(),
        database: await this.getDatabaseMetrics(),
        queues: await this.getQueueMetrics(),
        rabbitmq: await this.getRabbitMQMetrics(),
        redis: await this.getRedisMetrics(),
        minio: await this.getMinIOMetrics(),
      };

      return metrics;
    } catch (error) {
      console.error('❌ Failed to collect metrics:', error);
      throw error;
    }
  }

  /**
   * Get historical metrics
   */
  public getHistoricalMetrics(hours: number = 1): SystemMetrics[] {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - hours);
    
    return this.metrics.filter(metric => metric.timestamp >= cutoffTime);
  }

  /**
   * Get system health status
   */
  public async getHealthStatus(): Promise<{
    overall: 'healthy' | 'degraded' | 'critical';
    components: Array<{
      name: string;
      status: 'healthy' | 'degraded' | 'critical';
      lastCheck: Date;
      message?: string;
    }>;
    activeAlertsCount: number;
    criticalAlertsCount: number;
  }> {
    try {
      const components = [];
      let worstStatus: 'healthy' | 'degraded' | 'critical' = 'healthy';

      // Check database
      const dbMetrics = await this.getDatabaseMetrics();
      const dbStatus = dbMetrics.connected ? 'healthy' : 'critical';
      components.push({
        name: 'PostgreSQL',
        status: dbStatus,
        lastCheck: new Date(),
        message: dbMetrics.connected ? undefined : 'Database connection failed'
      });
      if (dbStatus === 'critical') worstStatus = 'critical';

      // Check RabbitMQ
      const rabbitmqHealth = getRabbitMQHealth();
      const rabbitmqStatus = rabbitmqHealth.connected ? 'healthy' : 'critical';
      components.push({
        name: 'RabbitMQ',
        status: rabbitmqStatus,
        lastCheck: new Date(),
        message: rabbitmqHealth.connected ? undefined : 'RabbitMQ connection failed'
      });
      if (rabbitmqStatus === 'critical') worstStatus = 'critical';

      // Check Redis
      const redisMetrics = await this.getRedisMetrics();
      const redisStatus = redisMetrics.connected ? 'healthy' : 'critical';
      components.push({
        name: 'Redis',
        status: redisStatus,
        lastCheck: new Date(),
        message: redisMetrics.connected ? undefined : 'Redis connection failed'
      });
      if (redisStatus === 'critical') worstStatus = 'critical';

      // Check Queue System
      const queueHealth = await queueManager.healthCheck();
      const queueStatus = queueHealth.healthy ? 'healthy' : 'degraded';
      components.push({
        name: 'Queue System',
        status: queueStatus,
        lastCheck: new Date(),
        message: queueHealth.healthy ? undefined : 'Some queues are unhealthy'
      });
      if (queueStatus === 'degraded' && worstStatus === 'healthy') worstStatus = 'degraded';

      const activeAlerts = this.getActiveAlerts();
      const criticalAlerts = activeAlerts.filter(alert => alert.severity === 'critical');

      if (criticalAlerts.length > 0) {
        worstStatus = 'critical';
      } else if (activeAlerts.length > 0 && worstStatus === 'healthy') {
        worstStatus = 'degraded';
      }

      return {
        overall: worstStatus,
        components,
        activeAlertsCount: activeAlerts.length,
        criticalAlertsCount: criticalAlerts.length,
      };

    } catch (error) {
      console.error('❌ Health check failed:', error);
      return {
        overall: 'critical',
        components: [{
          name: 'Health Check',
          status: 'critical',
          lastCheck: new Date(),
          message: 'Health check system failed'
        }],
        activeAlertsCount: 0,
        criticalAlertsCount: 0,
      };
    }
  }

  // Private methods

  private setupDefaultAlertRules(): void {
    const defaultRules: AlertRule[] = [
      {
        id: 'high-queue-failure-rate',
        name: 'High Queue Failure Rate',
        description: 'Queue failure rate exceeds 5%',
        condition: {
          type: 'threshold',
          metric: 'queues.failureRate',
          operator: '>',
          value: 5,
          timeWindow: 5,
          evaluationInterval: 30,
        },
        severity: 'high',
        enabled: true,
        cooldownMinutes: 10,
        channels: [
          { type: 'webhook', config: { url: process.env.ALERT_WEBHOOK_URL } },
          { type: 'log', config: {} },
        ],
      },
      {
        id: 'database-connection-lost',
        name: 'Database Connection Lost',
        description: 'Database connection is unavailable',
        condition: {
          type: 'health',
          metric: 'database.connected',
          operator: '=',
          value: false,
          timeWindow: 1,
          evaluationInterval: 10,
        },
        severity: 'critical',
        enabled: true,
        cooldownMinutes: 1,
        channels: [
          { type: 'webhook', config: { url: process.env.ALERT_WEBHOOK_URL } },
          { type: 'log', config: {} },
        ],
      },
      {
        id: 'high-memory-usage',
        name: 'High Memory Usage',
        description: 'System memory usage exceeds 85%',
        condition: {
          type: 'threshold',
          metric: 'system.memory.percentage',
          operator: '>',
          value: 85,
          timeWindow: 5,
          evaluationInterval: 60,
        },
        severity: 'medium',
        enabled: true,
        cooldownMinutes: 15,
        channels: [
          { type: 'log', config: {} },
        ],
      },
      {
        id: 'dead-letter-queue-buildup',
        name: 'Dead Letter Queue Buildup',
        description: 'Dead letter queue has more than 100 messages',
        condition: {
          type: 'threshold',
          metric: 'rabbitmq.deadLetterMessages',
          operator: '>',
          value: 100,
          timeWindow: 10,
          evaluationInterval: 300,
        },
        severity: 'medium',
        enabled: true,
        cooldownMinutes: 30,
        channels: [
          { type: 'webhook', config: { url: process.env.ALERT_WEBHOOK_URL } },
          { type: 'log', config: {} },
        ],
      },
    ];

    defaultRules.forEach(rule => this.addAlertRule(rule));
  }

  private startMonitoring(): void {
    this.monitoringTimer = setInterval(async () => {
      try {
        const metrics = await this.getCurrentMetrics();
        this.metrics.push(metrics);
        
        // Clean up old metrics
        this.cleanupOldMetrics();
        
        // Evaluate alert rules
        await this.evaluateAlertRules(metrics);
        
      } catch (error) {
        console.error('❌ Monitoring cycle failed:', error);
      }
    }, 30000); // Every 30 seconds

    console.log('🔄 Monitoring started');
  }

  private cleanupOldMetrics(): void {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - this.metricsRetentionHours);
    
    this.metrics = this.metrics.filter(metric => metric.timestamp >= cutoffTime);
  }

  private async evaluateAlertRules(currentMetrics: SystemMetrics): Promise<void> {
    for (const rule of this.alertRules.values()) {
      if (!rule.enabled) continue;

      try {
        const shouldAlert = await this.evaluateRule(rule, currentMetrics);
        
        if (shouldAlert && !this.isInCooldown(rule.id)) {
          await this.triggerAlert(rule, currentMetrics);
          this.alertCooldowns.set(rule.id, new Date());
        }
      } catch (error) {
        console.error(`❌ Error evaluating rule ${rule.name}:`, error);
      }
    }
  }

  private async evaluateRule(rule: AlertRule, metrics: SystemMetrics): Promise<boolean> {
    const { condition } = rule;
    const metricValue = this.getMetricValue(metrics, condition.metric);
    
    if (metricValue === undefined) {
      console.warn(`Metric not found: ${condition.metric}`);
      return false;
    }

    switch (condition.operator) {
      case '>':
        return Number(metricValue) > Number(condition.value);
      case '<':
        return Number(metricValue) < Number(condition.value);
      case '=':
        return metricValue === condition.value;
      case '!=':
        return metricValue !== condition.value;
      case 'contains':
        return String(metricValue).includes(String(condition.value));
      case 'not_contains':
        return !String(metricValue).includes(String(condition.value));
      default:
        return false;
    }
  }

  private getMetricValue(metrics: SystemMetrics, metricPath: string): any {
    const parts = metricPath.split('.');
    let value: any = metrics;
    
    for (const part of parts) {
      if (value && typeof value === 'object' && part in value) {
        value = value[part];
      } else {
        return undefined;
      }
    }
    
    return value;
  }

  private isInCooldown(ruleId: string): boolean {
    const cooldownEnd = this.alertCooldowns.get(ruleId);
    if (!cooldownEnd) return false;
    
    const rule = this.alertRules.get(ruleId);
    if (!rule) return false;
    
    const cooldownDuration = rule.cooldownMinutes * 60 * 1000;
    return (Date.now() - cooldownEnd.getTime()) < cooldownDuration;
  }

  private async triggerAlert(rule: AlertRule, metrics: SystemMetrics): Promise<void> {
    const alert: Alert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      ruleId: rule.id,
      ruleName: rule.name,
      severity: rule.severity,
      message: `${rule.description} - Current value: ${this.getMetricValue(metrics, rule.condition.metric)}`,
      timestamp: new Date(),
      resolved: false,
      metadata: {
        condition: rule.condition,
        metricValue: this.getMetricValue(metrics, rule.condition.metric),
        metrics: metrics,
      },
      acknowledgments: [],
    };

    this.alerts.set(alert.id, alert);
    console.log(`🚨 Alert triggered: ${alert.ruleName} (${alert.severity})`);
    
    // Send notifications
    await this.sendAlertNotifications(alert, rule);
    
    this.emit('alertTriggered', alert);
  }

  private async sendAlertNotifications(alert: Alert, rule: AlertRule): Promise<void> {
    for (const channel of rule.channels) {
      try {
        switch (channel.type) {
          case 'webhook':
            await this.sendWebhookNotification(alert, channel);
            break;
          case 'email':
            await this.sendEmailNotification(alert, channel);
            break;
          case 'log':
            this.sendLogNotification(alert);
            break;
          default:
            console.warn(`Unknown alert channel type: ${channel.type}`);
        }
      } catch (error) {
        console.error(`❌ Failed to send alert via ${channel.type}:`, error);
      }
    }
  }

  private async sendWebhookNotification(alert: Alert, channel: AlertChannel): Promise<void> {
    if (!channel.config.url) return;

    const payload = {
      alert: {
        id: alert.id,
        rule: alert.ruleName,
        severity: alert.severity,
        message: alert.message,
        timestamp: alert.timestamp,
      },
      system: 'OLGulve Project Manager',
      environment: process.env.NODE_ENV || 'development',
    };

    const response = await fetch(channel.config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Webhook failed with status: ${response.status}`);
    }
  }

  private async sendEmailNotification(alert: Alert, channel: AlertChannel): Promise<void> {
    // TODO: Implement email notification
    console.log('📧 Email notification sent (simulated)');
  }

  private sendLogNotification(alert: Alert): void {
    console.log(`🚨 ALERT [${alert.severity.toUpperCase()}]: ${alert.message}`);
  }

  // Metrics collection methods

  private async getSystemMetrics(): Promise<SystemMetrics['system']> {
    // TODO: Implement actual system metrics collection
    // This would use libraries like 'os', 'process', or system monitoring tools
    return {
      uptime: process.uptime(),
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
        percentage: (process.memoryUsage().heapUsed / process.memoryUsage().heapTotal) * 100,
      },
      cpu: {
        percentage: Math.random() * 100, // Simulated
        loadAverage: [Math.random(), Math.random(), Math.random()],
      },
      disk: {
        used: 1000,
        total: 10000,
        percentage: 10,
      },
    };
  }

  private async getDatabaseMetrics(): Promise<SystemMetrics['database']> {
    // TODO: Implement actual database metrics
    return {
      connected: true,
      connections: 5,
      queryTime: 50,
      deadlocks: 0,
    };
  }

  private async getQueueMetrics(): Promise<SystemMetrics['queues']> {
    const stats = await queueManager.getAllQueueStats();
    
    const totalJobs = stats.reduce((sum, stat) => sum + stat.total, 0);
    const failedJobs = stats.reduce((sum, stat) => sum + stat.failed, 0);
    const processingJobs = stats.reduce((sum, stat) => sum + stat.active, 0);
    const waitingJobs = stats.reduce((sum, stat) => sum + stat.waiting, 0);

    return {
      totalJobs,
      failedJobs,
      processingJobs,
      waitingJobs,
      averageWaitTime: 0, // TODO: Calculate
      throughput: 0, // TODO: Calculate
    };
  }

  private async getRabbitMQMetrics(): Promise<SystemMetrics['rabbitmq']> {
    const health = getRabbitMQHealth();
    const queueMetrics = await getQueueMetrics();

    return {
      connected: health.connected,
      queues: queueMetrics.queues.length,
      exchanges: queueMetrics.exchanges.length,
      totalMessages: queueMetrics.queues.reduce((sum, q) => sum + q.messages, 0),
      deadLetterMessages: queueMetrics.deadLetterStats.totalMessages,
    };
  }

  private async getRedisMetrics(): Promise<SystemMetrics['redis']> {
    try {
      const info = await bullRedis.info('memory');
      const keyspace = await bullRedis.info('keyspace');
      
      return {
        connected: true,
        memory: 0, // Parse from info
        keyspace: 0, // Parse from keyspace
        hitRate: 0, // Calculate hit rate
      };
    } catch (error) {
      return {
        connected: false,
        memory: 0,
        keyspace: 0,
        hitRate: 0,
      };
    }
  }

  private async getMinIOMetrics(): Promise<SystemMetrics['minio']> {
    // TODO: Implement MinIO metrics collection
    return {
      connected: true,
      buckets: 0,
      objects: 0,
      storage: 0,
    };
  }

  private async loadAlertRules(): Promise<void> {
    // TODO: Load alert rules from database or file
    console.log('📋 Alert rules loaded from defaults');
  }

  private async loadAlerts(): Promise<void> {
    // TODO: Load active alerts from database
    console.log('🚨 Active alerts loaded');
  }

  public async shutdown(): Promise<void> {
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
    }
    console.log('📊 Monitoring & Alerting Service shutdown complete');
  }
}