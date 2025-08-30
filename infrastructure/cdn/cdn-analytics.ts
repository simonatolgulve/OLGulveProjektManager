/**
 * CDN Analytics and Performance Monitoring
 * Tracks CDN performance metrics and provides insights
 */
import { CloudFlareManager } from './cloudflare-config.js';
import fs from 'fs/promises';
import path from 'path';

export interface PerformanceMetrics {
  timestamp: Date;
  cacheHitRate: number;
  bandwidth: number;
  requests: number;
  responseTime: number;
  errors: number;
  threats: number;
  uniqueVisitors: number;
  pageViews: number;
  countries: { [country: string]: number };
  topContent: { path: string; requests: number; bytes: number }[];
  deviceTypes: { desktop: number; mobile: number; tablet: number };
}

export interface PerformanceThresholds {
  cacheHitRate: { warning: number; critical: number };
  responseTime: { warning: number; critical: number };
  errorRate: { warning: number; critical: number };
  bandwidth: { warning: number; critical: number };
}

export interface Alert {
  type: 'warning' | 'critical';
  metric: string;
  current: number;
  threshold: number;
  timestamp: Date;
  message: string;
}

export class CDNAnalytics {
  private cloudflareManager: CloudFlareManager;
  private metricsHistory: PerformanceMetrics[] = [];
  private alerts: Alert[] = [];
  private thresholds: PerformanceThresholds;

  constructor() {
    this.cloudflareManager = new CloudFlareManager(require('./cloudflare-config.js').cloudflareConfig);
    this.thresholds = {
      cacheHitRate: { warning: 0.80, critical: 0.70 }, // 80% warning, 70% critical
      responseTime: { warning: 300, critical: 500 }, // 300ms warning, 500ms critical
      errorRate: { warning: 0.01, critical: 0.05 }, // 1% warning, 5% critical
      bandwidth: { warning: 1073741824, critical: 2147483648 }, // 1GB warning, 2GB critical
    };
  }

  /**
   * Collect current performance metrics from CloudFlare Analytics
   */
  async collectMetrics(timespan = 60): Promise<PerformanceMetrics> {
    const since = new Date(Date.now() - timespan * 60 * 1000).toISOString();
    const until = new Date().toISOString();

    try {
      // Fetch analytics data from CloudFlare
      const [analytics, firewallData, traffic] = await Promise.all([
        this.cloudflareManager.getAnalytics(since, until),
        this.fetchFirewallAnalytics(since, until),
        this.fetchTrafficAnalytics(since, until),
      ]);

      const metrics: PerformanceMetrics = {
        timestamp: new Date(),
        cacheHitRate: analytics.totals?.cached_requests / Math.max(analytics.totals?.requests || 1, 1),
        bandwidth: analytics.totals?.bytes || 0,
        requests: analytics.totals?.requests || 0,
        responseTime: analytics.totals?.responseTimeAvg || 0,
        errors: analytics.totals?.serverErrors || 0,
        threats: firewallData.threats || 0,
        uniqueVisitors: analytics.uniques?.uniques || 0,
        pageViews: analytics.totals?.pageViews || 0,
        countries: this.parseCountryData(analytics.timeseries),
        topContent: this.parseTopContent(traffic.queries),
        deviceTypes: this.parseDeviceTypes(analytics.timeseries),
      };

      // Add to history
      this.metricsHistory.push(metrics);
      
      // Keep only last 24 hours of data
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
      this.metricsHistory = this.metricsHistory.filter(m => m.timestamp >= cutoff);

      // Check for alerts
      this.checkAlerts(metrics);

      return metrics;
    } catch (error) {
      console.error('Failed to collect CDN metrics:', error);
      throw error;
    }
  }

  /**
   * Fetch firewall analytics from CloudFlare
   */
  private async fetchFirewallAnalytics(since: string, until: string): Promise<any> {
    try {
      return await this.cloudflareManager.makeRequest(
        'GET',
        `/zones/${process.env.CLOUDFLARE_ZONE_ID}/firewall/events`,
        null
      );
    } catch (error) {
      console.warn('Failed to fetch firewall analytics:', error.message);
      return { threats: 0 };
    }
  }

  /**
   * Fetch traffic analytics from CloudFlare
   */
  private async fetchTrafficAnalytics(since: string, until: string): Promise<any> {
    try {
      return await this.cloudflareManager.makeRequest(
        'GET',
        `/zones/${process.env.CLOUDFLARE_ZONE_ID}/dns_analytics/report`,
        null
      );
    } catch (error) {
      console.warn('Failed to fetch traffic analytics:', error.message);
      return { queries: [] };
    }
  }

  /**
   * Parse country data from analytics
   */
  private parseCountryData(timeseries: any[]): { [country: string]: number } {
    const countries: { [country: string]: number } = {};
    
    if (!timeseries) return countries;
    
    timeseries.forEach(entry => {
      if (entry.dimensions?.country) {
        countries[entry.dimensions.country] = (countries[entry.dimensions.country] || 0) + entry.requests;
      }
    });
    
    return countries;
  }

  /**
   * Parse top content from traffic data
   */
  private parseTopContent(queries: any[]): { path: string; requests: number; bytes: number }[] {
    if (!queries) return [];
    
    return queries
      .map(query => ({
        path: query.name || '/',
        requests: query.queryCount || 0,
        bytes: query.responseSize || 0,
      }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 10); // Top 10
  }

  /**
   * Parse device types from analytics
   */
  private parseDeviceTypes(timeseries: any[]): { desktop: number; mobile: number; tablet: number } {
    const deviceTypes = { desktop: 0, mobile: 0, tablet: 0 };
    
    if (!timeseries) return deviceTypes;
    
    timeseries.forEach(entry => {
      const deviceType = entry.dimensions?.deviceType;
      if (deviceType && deviceTypes.hasOwnProperty(deviceType)) {
        deviceTypes[deviceType] += entry.requests;
      }
    });
    
    return deviceTypes;
  }

  /**
   * Check performance metrics against thresholds and generate alerts
   */
  private checkAlerts(metrics: PerformanceMetrics): void {
    const newAlerts: Alert[] = [];

    // Cache hit rate alert
    if (metrics.cacheHitRate < this.thresholds.cacheHitRate.critical) {
      newAlerts.push({
        type: 'critical',
        metric: 'cacheHitRate',
        current: metrics.cacheHitRate,
        threshold: this.thresholds.cacheHitRate.critical,
        timestamp: new Date(),
        message: `Cache hit rate is critically low: ${(metrics.cacheHitRate * 100).toFixed(1)}%`,
      });
    } else if (metrics.cacheHitRate < this.thresholds.cacheHitRate.warning) {
      newAlerts.push({
        type: 'warning',
        metric: 'cacheHitRate',
        current: metrics.cacheHitRate,
        threshold: this.thresholds.cacheHitRate.warning,
        timestamp: new Date(),
        message: `Cache hit rate is below optimal: ${(metrics.cacheHitRate * 100).toFixed(1)}%`,
      });
    }

    // Response time alert
    if (metrics.responseTime > this.thresholds.responseTime.critical) {
      newAlerts.push({
        type: 'critical',
        metric: 'responseTime',
        current: metrics.responseTime,
        threshold: this.thresholds.responseTime.critical,
        timestamp: new Date(),
        message: `Response time is critically high: ${metrics.responseTime}ms`,
      });
    } else if (metrics.responseTime > this.thresholds.responseTime.warning) {
      newAlerts.push({
        type: 'warning',
        metric: 'responseTime',
        current: metrics.responseTime,
        threshold: this.thresholds.responseTime.warning,
        timestamp: new Date(),
        message: `Response time is elevated: ${metrics.responseTime}ms`,
      });
    }

    // Error rate alert
    const errorRate = metrics.errors / Math.max(metrics.requests, 1);
    if (errorRate > this.thresholds.errorRate.critical) {
      newAlerts.push({
        type: 'critical',
        metric: 'errorRate',
        current: errorRate,
        threshold: this.thresholds.errorRate.critical,
        timestamp: new Date(),
        message: `Error rate is critically high: ${(errorRate * 100).toFixed(2)}%`,
      });
    } else if (errorRate > this.thresholds.errorRate.warning) {
      newAlerts.push({
        type: 'warning',
        metric: 'errorRate',
        current: errorRate,
        threshold: this.thresholds.errorRate.warning,
        timestamp: new Date(),
        message: `Error rate is elevated: ${(errorRate * 100).toFixed(2)}%`,
      });
    }

    // Add new alerts
    this.alerts.push(...newAlerts);
    
    // Keep only last 100 alerts
    if (this.alerts.length > 100) {
      this.alerts = this.alerts.slice(-100);
    }

    // Log new alerts
    newAlerts.forEach(alert => {
      const level = alert.type === 'critical' ? 'ERROR' : 'WARN';
      console.log(`[${level}] CDN Alert: ${alert.message}`);
    });
  }

  /**
   * Get performance summary for a time period
   */
  getPerformanceSummary(hours = 24): {
    averages: {
      cacheHitRate: number;
      responseTime: number;
      bandwidth: number;
      requests: number;
    };
    trends: {
      cacheHitRateTrend: 'improving' | 'declining' | 'stable';
      responseTimeTrend: 'improving' | 'declining' | 'stable';
      bandwidthTrend: 'increasing' | 'decreasing' | 'stable';
    };
    alerts: {
      active: Alert[];
      resolved: number;
    };
    uptime: number;
  } {
    const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
    const recentMetrics = this.metricsHistory.filter(m => m.timestamp >= cutoff);
    
    if (recentMetrics.length === 0) {
      throw new Error('No metrics available for the specified time period');
    }

    // Calculate averages
    const averages = {
      cacheHitRate: recentMetrics.reduce((sum, m) => sum + m.cacheHitRate, 0) / recentMetrics.length,
      responseTime: recentMetrics.reduce((sum, m) => sum + m.responseTime, 0) / recentMetrics.length,
      bandwidth: recentMetrics.reduce((sum, m) => sum + m.bandwidth, 0) / recentMetrics.length,
      requests: recentMetrics.reduce((sum, m) => sum + m.requests, 0) / recentMetrics.length,
    };

    // Calculate trends
    const midpoint = Math.floor(recentMetrics.length / 2);
    const firstHalf = recentMetrics.slice(0, midpoint);
    const secondHalf = recentMetrics.slice(midpoint);
    
    const firstHalfAvgs = {
      cacheHitRate: firstHalf.reduce((sum, m) => sum + m.cacheHitRate, 0) / firstHalf.length,
      responseTime: firstHalf.reduce((sum, m) => sum + m.responseTime, 0) / firstHalf.length,
      bandwidth: firstHalf.reduce((sum, m) => sum + m.bandwidth, 0) / firstHalf.length,
    };
    
    const secondHalfAvgs = {
      cacheHitRate: secondHalf.reduce((sum, m) => sum + m.cacheHitRate, 0) / secondHalf.length,
      responseTime: secondHalf.reduce((sum, m) => sum + m.responseTime, 0) / secondHalf.length,
      bandwidth: secondHalf.reduce((sum, m) => sum + m.bandwidth, 0) / secondHalf.length,
    };

    const trends = {
      cacheHitRateTrend: this.calculateTrend(firstHalfAvgs.cacheHitRate, secondHalfAvgs.cacheHitRate, true),
      responseTimeTrend: this.calculateTrend(firstHalfAvgs.responseTime, secondHalfAvgs.responseTime, false),
      bandwidthTrend: this.calculateTrend(firstHalfAvgs.bandwidth, secondHalfAvgs.bandwidth, null),
    };

    // Active and resolved alerts
    const recentAlerts = this.alerts.filter(a => a.timestamp >= cutoff);
    const activeAlerts = recentAlerts.filter(a => {
      const latestMetric = recentMetrics[recentMetrics.length - 1];
      if (!latestMetric) return false;
      
      switch (a.metric) {
        case 'cacheHitRate':
          return latestMetric.cacheHitRate < a.threshold;
        case 'responseTime':
          return latestMetric.responseTime > a.threshold;
        case 'errorRate':
          return (latestMetric.errors / Math.max(latestMetric.requests, 1)) > a.threshold;
        default:
          return false;
      }
    });

    // Calculate uptime (percentage of time without critical alerts)
    const totalMinutes = hours * 60;
    const criticalAlertMinutes = recentAlerts.filter(a => a.type === 'critical').length;
    const uptime = ((totalMinutes - criticalAlertMinutes) / totalMinutes) * 100;

    return {
      averages,
      trends,
      alerts: {
        active: activeAlerts,
        resolved: recentAlerts.length - activeAlerts.length,
      },
      uptime: Math.max(0, Math.min(100, uptime)),
    };
  }

  /**
   * Calculate trend direction
   */
  private calculateTrend(
    first: number, 
    second: number, 
    higherIsBetter: boolean | null
  ): 'improving' | 'declining' | 'stable' {
    const threshold = 0.05; // 5% change threshold
    const percentChange = Math.abs((second - first) / first);
    
    if (percentChange < threshold) {
      return 'stable';
    }
    
    if (higherIsBetter === null) {
      return second > first ? 'increasing' : 'decreasing' as any;
    }
    
    if (higherIsBetter) {
      return second > first ? 'improving' : 'declining';
    } else {
      return second < first ? 'improving' : 'declining';
    }
  }

  /**
   * Export metrics to JSON for external monitoring
   */
  async exportMetrics(filePath: string): Promise<void> {
    const exportData = {
      timestamp: new Date().toISOString(),
      metricsCount: this.metricsHistory.length,
      latestMetrics: this.metricsHistory[this.metricsHistory.length - 1],
      summary: this.getPerformanceSummary(24),
      history: this.metricsHistory,
      alerts: this.alerts,
    };
    
    await fs.writeFile(filePath, JSON.stringify(exportData, null, 2));
  }

  /**
   * Generate performance report
   */
  generatePerformanceReport(): {
    overview: string;
    metrics: PerformanceMetrics;
    summary: any;
    recommendations: string[];
  } {
    const latestMetrics = this.metricsHistory[this.metricsHistory.length - 1];
    if (!latestMetrics) {
      throw new Error('No metrics available');
    }

    const summary = this.getPerformanceSummary(24);
    const recommendations: string[] = [];

    // Generate recommendations based on metrics
    if (summary.averages.cacheHitRate < 0.85) {
      recommendations.push('Consider reviewing cache rules and TTL settings to improve cache hit rate');
    }
    
    if (summary.averages.responseTime > 200) {
      recommendations.push('Response times are elevated. Consider optimizing origin server performance or adding more edge locations');
    }
    
    if (summary.alerts.active.length > 0) {
      recommendations.push(`Address ${summary.alerts.active.length} active alerts to improve CDN performance`);
    }
    
    if (summary.trends.cacheHitRateTrend === 'declining') {
      recommendations.push('Cache hit rate is declining. Review recent changes to cache configuration');
    }

    const overview = `
CDN Performance Overview (Last 24 Hours):
- Cache Hit Rate: ${(summary.averages.cacheHitRate * 100).toFixed(1)}% (${summary.trends.cacheHitRateTrend})
- Average Response Time: ${summary.averages.responseTime.toFixed(0)}ms (${summary.trends.responseTimeTrend})
- Uptime: ${summary.uptime.toFixed(2)}%
- Active Alerts: ${summary.alerts.active.length}
    `.trim();

    return {
      overview,
      metrics: latestMetrics,
      summary,
      recommendations,
    };
  }

  /**
   * Start automatic metrics collection
   */
  startMonitoring(intervalMinutes = 5): void {
    console.log(`Starting CDN monitoring (collecting metrics every ${intervalMinutes} minutes)`);
    
    // Collect initial metrics
    this.collectMetrics().catch(error => {
      console.error('Initial metrics collection failed:', error);
    });
    
    // Set up periodic collection
    setInterval(async () => {
      try {
        await this.collectMetrics(intervalMinutes);
      } catch (error) {
        console.error('Metrics collection failed:', error);
      }
    }, intervalMinutes * 60 * 1000);
  }
}

export default CDNAnalytics;