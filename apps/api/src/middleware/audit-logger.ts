import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

// Audit event types
export enum AuditEventType {
  // Authentication events
  AUTH_LOGIN = 'auth.login',
  AUTH_LOGOUT = 'auth.logout',
  AUTH_FAILED = 'auth.failed',
  AUTH_PASSWORD_CHANGE = 'auth.password_change',
  AUTH_ACCOUNT_LOCKED = 'auth.account_locked',
  
  // Authorization events
  AUTHZ_ACCESS_GRANTED = 'authz.access_granted',
  AUTHZ_ACCESS_DENIED = 'authz.access_denied',
  AUTHZ_ROLE_CHANGE = 'authz.role_change',
  
  // Data access events
  DATA_READ = 'data.read',
  DATA_CREATE = 'data.create',
  DATA_UPDATE = 'data.update',
  DATA_DELETE = 'data.delete',
  DATA_EXPORT = 'data.export',
  
  // Document events
  DOCUMENT_UPLOAD = 'document.upload',
  DOCUMENT_DOWNLOAD = 'document.download',
  DOCUMENT_DELETE = 'document.delete',
  DOCUMENT_VIEW = 'document.view',
  
  // Financial events
  FINANCIAL_READ = 'financial.read',
  FINANCIAL_UPDATE = 'financial.update',
  FINANCIAL_EXPORT = 'financial.export',
  
  // Administrative events
  ADMIN_USER_CREATE = 'admin.user_create',
  ADMIN_USER_UPDATE = 'admin.user_update',
  ADMIN_USER_DELETE = 'admin.user_delete',
  ADMIN_CONFIG_CHANGE = 'admin.config_change',
  
  // System events
  SYSTEM_BACKUP = 'system.backup',
  SYSTEM_RESTORE = 'system.restore',
  SYSTEM_MAINTENANCE = 'system.maintenance',
  
  // Privacy events (GDPR)
  PRIVACY_DATA_REQUEST = 'privacy.data_request',
  PRIVACY_DATA_EXPORT = 'privacy.data_export',
  PRIVACY_DATA_DELETE = 'privacy.data_delete',
  PRIVACY_CONSENT_GIVEN = 'privacy.consent_given',
  PRIVACY_CONSENT_WITHDRAWN = 'privacy.consent_withdrawn'
}

// Audit severity levels
export enum AuditSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

// Risk levels for compliance
export enum RiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

// Audit log entry interface
interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  severity: AuditSeverity;
  riskLevel: RiskLevel;
  userId?: string;
  userEmail?: string;
  userRole?: string;
  sessionId?: string;
  requestId: string;
  method: string;
  path: string;
  query?: Record<string, any>;
  body?: Record<string, any>;
  headers?: Record<string, string>;
  ipAddress: string;
  userAgent: string;
  statusCode?: number;
  responseTime?: number;
  resourceId?: string;
  resourceType?: string;
  resourceOwner?: string;
  dataClassification?: 'public' | 'internal' | 'confidential' | 'restricted';
  action: string;
  outcome: 'success' | 'failure' | 'pending';
  errorMessage?: string;
  metadata?: Record<string, any>;
  complianceFlags?: string[];
  gdprLawfulBasis?: string;
  dataRetentionPeriod?: number; // in days
  checksumData?: string;
  location?: {
    country?: string;
    city?: string;
    coordinates?: [number, number];
  };
}

class AuditLogger {
  private logger: winston.Logger;
  private sensitiveFields = new Set([
    'password', 'token', 'secret', 'key', 'authorization',
    'cookie', 'x-api-key', 'x-auth-token', 'ssn', 'social_security',
    'credit_card', 'bank_account', 'phone', 'mobile'
  ]);

  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports: [
        // Daily rotating file for audit logs
        new DailyRotateFile({
          filename: './logs/audit/audit-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true,
          maxSize: '100m',
          maxFiles: '90d', // Keep 90 days of logs
          createSymlink: true,
          symlinkName: 'audit-current.log'
        }),
        // Separate file for high-risk events
        new DailyRotateFile({
          filename: './logs/audit/high-risk-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true,
          maxSize: '50m',
          maxFiles: '180d', // Keep high-risk logs longer
          level: 'warn' // Only high and critical severity
        }),
        // Real-time alerts for critical events
        new winston.transports.Console({
          level: 'error',
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        })
      ]
    });
  }

  // Hash sensitive data for audit trails
  private hashSensitiveData(data: any): string {
    const serialized = JSON.stringify(data);
    return createHash('sha256').update(serialized).digest('hex').substring(0, 16);
  }

  // Sanitize request data by removing/hashing sensitive fields
  private sanitizeData(data: any): any {
    if (!data || typeof data !== 'object') return data;
    
    const sanitized: any = {};
    
    for (const [key, value] of Object.entries(data)) {
      const lowerKey = key.toLowerCase();
      
      if (this.sensitiveFields.has(lowerKey) || lowerKey.includes('password')) {
        sanitized[key] = `[HASHED:${this.hashSensitiveData(value)}]`;
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeData(value);
      } else {
        sanitized[key] = value;
      }
    }
    
    return sanitized;
  }

  // Determine data classification based on endpoint and data
  private classifyData(req: Request): 'public' | 'internal' | 'confidential' | 'restricted' {
    const path = req.path.toLowerCase();
    
    if (path.includes('/financial') || path.includes('/invoice') || path.includes('/payment')) {
      return 'restricted';
    }
    if (path.includes('/users') || path.includes('/auth') || path.includes('/profile')) {
      return 'confidential';
    }
    if (path.includes('/projects') || path.includes('/leads') || path.includes('/quotes')) {
      return 'internal';
    }
    return 'public';
  }

  // Determine risk level based on event type and context
  private calculateRiskLevel(eventType: AuditEventType, req: Request): RiskLevel {
    // Critical events
    if ([
      AuditEventType.AUTH_ACCOUNT_LOCKED,
      AuditEventType.ADMIN_USER_DELETE,
      AuditEventType.FINANCIAL_UPDATE,
      AuditEventType.PRIVACY_DATA_DELETE,
      AuditEventType.SYSTEM_RESTORE
    ].includes(eventType)) {
      return RiskLevel.CRITICAL;
    }
    
    // High risk events
    if ([
      AuditEventType.AUTH_FAILED,
      AuditEventType.AUTHZ_ACCESS_DENIED,
      AuditEventType.DATA_DELETE,
      AuditEventType.DATA_EXPORT,
      AuditEventType.FINANCIAL_READ,
      AuditEventType.ADMIN_USER_CREATE,
      AuditEventType.ADMIN_CONFIG_CHANGE
    ].includes(eventType)) {
      return RiskLevel.HIGH;
    }
    
    // Medium risk events
    if ([
      AuditEventType.DATA_UPDATE,
      AuditEventType.DOCUMENT_UPLOAD,
      AuditEventType.AUTH_PASSWORD_CHANGE,
      AuditEventType.AUTHZ_ROLE_CHANGE
    ].includes(eventType)) {
      return RiskLevel.MEDIUM;
    }
    
    return RiskLevel.LOW;
  }

  // Get compliance flags based on data and action
  private getComplianceFlags(eventType: AuditEventType, dataClassification: string): string[] {
    const flags: string[] = [];
    
    // GDPR flags
    if (['confidential', 'restricted'].includes(dataClassification)) {
      flags.push('GDPR');
    }
    
    // Financial compliance
    if (eventType.toString().includes('financial')) {
      flags.push('PCI-DSS', 'SOX');
    }
    
    // Authentication events
    if (eventType.toString().startsWith('auth')) {
      flags.push('ISO27001', 'NIST');
    }
    
    // Data privacy events
    if (eventType.toString().startsWith('privacy')) {
      flags.push('GDPR', 'CCPA');
    }
    
    return flags;
  }

  // Log audit event
  public async logEvent(
    eventType: AuditEventType,
    req: Request,
    res?: Response,
    metadata?: Record<string, any>
  ): Promise<void> {
    try {
      const user = (req as any).user;
      const dataClassification = this.classifyData(req);
      const riskLevel = this.calculateRiskLevel(eventType, req);
      const complianceFlags = this.getComplianceFlags(eventType, dataClassification);
      
      const auditEntry: AuditLogEntry = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        eventType,
        severity: this.mapRiskToSeverity(riskLevel),
        riskLevel,
        userId: user?.id,
        userEmail: user?.email,
        userRole: user?.role,
        sessionId: req.sessionID || req.headers['x-session-id'] as string,
        requestId: req.headers['x-request-id'] as string || uuidv4(),
        method: req.method,
        path: req.path,
        query: Object.keys(req.query).length > 0 ? this.sanitizeData(req.query) : undefined,
        body: req.body ? this.sanitizeData(req.body) : undefined,
        headers: this.sanitizeHeaders(req.headers),
        ipAddress: this.getClientIP(req),
        userAgent: req.headers['user-agent'] || 'unknown',
        statusCode: res?.statusCode,
        responseTime: res ? Date.now() - (req as any).startTime : undefined,
        resourceId: metadata?.resourceId,
        resourceType: metadata?.resourceType,
        resourceOwner: metadata?.resourceOwner,
        dataClassification,
        action: `${req.method} ${req.path}`,
        outcome: res ? (res.statusCode < 400 ? 'success' : 'failure') : 'pending',
        errorMessage: metadata?.error?.message,
        metadata: metadata ? this.sanitizeData(metadata) : undefined,
        complianceFlags,
        gdprLawfulBasis: this.getGDPRLawfulBasis(eventType, user),
        dataRetentionPeriod: this.getDataRetentionPeriod(dataClassification),
        checksumData: this.calculateChecksum(req, metadata),
        location: await this.getLocationFromIP(this.getClientIP(req))
      };

      // Log based on severity level
      const logLevel = this.getLogLevel(auditEntry.severity);
      this.logger.log(logLevel, 'Audit Event', auditEntry);

      // Send real-time alerts for critical events
      if (riskLevel === RiskLevel.CRITICAL) {
        await this.sendCriticalAlert(auditEntry);
      }

      // Store in database for query/reporting if needed
      await this.storeInDatabase(auditEntry);

    } catch (error) {
      console.error('Failed to log audit event:', error);
      // Fallback logging to ensure audit trail
      this.logger.error('Audit logging failed', {
        eventType,
        path: req.path,
        method: req.method,
        error: error.message
      });
    }
  }

  // Map risk level to severity
  private mapRiskToSeverity(riskLevel: RiskLevel): AuditSeverity {
    switch (riskLevel) {
      case RiskLevel.LOW: return AuditSeverity.LOW;
      case RiskLevel.MEDIUM: return AuditSeverity.MEDIUM;
      case RiskLevel.HIGH: return AuditSeverity.HIGH;
      case RiskLevel.CRITICAL: return AuditSeverity.CRITICAL;
      default: return AuditSeverity.LOW;
    }
  }

  // Get winston log level from severity
  private getLogLevel(severity: AuditSeverity): string {
    switch (severity) {
      case AuditSeverity.LOW: return 'info';
      case AuditSeverity.MEDIUM: return 'warn';
      case AuditSeverity.HIGH: return 'error';
      case AuditSeverity.CRITICAL: return 'error';
      default: return 'info';
    }
  }

  // Sanitize HTTP headers
  private sanitizeHeaders(headers: any): Record<string, string> {
    const sanitized: Record<string, string> = {};
    const allowedHeaders = [
      'content-type', 'content-length', 'user-agent', 'referer',
      'x-forwarded-for', 'x-real-ip', 'accept', 'accept-language'
    ];

    for (const [key, value] of Object.entries(headers)) {
      if (allowedHeaders.includes(key.toLowerCase())) {
        sanitized[key] = value as string;
      }
    }

    return sanitized;
  }

  // Get client IP address
  private getClientIP(req: Request): string {
    return (
      req.headers['x-forwarded-for'] ||
      req.headers['x-real-ip'] ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      'unknown'
    ) as string;
  }

  // Get GDPR lawful basis
  private getGDPRLawfulBasis(eventType: AuditEventType, user: any): string | undefined {
    if (!user) return undefined;

    switch (eventType) {
      case AuditEventType.DATA_CREATE:
      case AuditEventType.DATA_UPDATE:
        return 'contract'; // Performance of contract
      case AuditEventType.FINANCIAL_READ:
      case AuditEventType.FINANCIAL_UPDATE:
        return 'legal_obligation'; // Legal obligation
      case AuditEventType.DATA_EXPORT:
      case AuditEventType.PRIVACY_DATA_EXPORT:
        return 'consent'; // Explicit consent
      default:
        return 'legitimate_interests'; // Legitimate interests
    }
  }

  // Get data retention period based on classification
  private getDataRetentionPeriod(classification: string): number {
    switch (classification) {
      case 'restricted': return 2555; // 7 years for financial data
      case 'confidential': return 1095; // 3 years for personal data
      case 'internal': return 365; // 1 year for business data
      case 'public': return 30; // 30 days for public data
      default: return 365;
    }
  }

  // Calculate checksum for data integrity
  private calculateChecksum(req: Request, metadata?: any): string {
    const data = {
      method: req.method,
      path: req.path,
      query: req.query,
      body: req.body,
      metadata
    };
    return this.hashSensitiveData(data);
  }

  // Get location from IP address (placeholder - would use GeoIP service)
  private async getLocationFromIP(ip: string): Promise<any> {
    // In production, integrate with MaxMind GeoIP or similar service
    return {
      country: 'DK',
      city: 'Copenhagen'
    };
  }

  // Send critical event alert
  private async sendCriticalAlert(auditEntry: AuditLogEntry): Promise<void> {
    // In production, integrate with alerting system (Slack, PagerDuty, etc.)
    console.warn('CRITICAL AUDIT EVENT:', {
      eventType: auditEntry.eventType,
      userId: auditEntry.userId,
      path: auditEntry.path,
      timestamp: auditEntry.timestamp
    });
  }

  // Store audit entry in database for querying
  private async storeInDatabase(auditEntry: AuditLogEntry): Promise<void> {
    // In production, store in dedicated audit database or time-series DB
    // This ensures audit logs are tamper-proof and queryable
  }

  // Query audit logs (for compliance reporting)
  public async queryAuditLogs(filters: {
    startDate?: Date;
    endDate?: Date;
    userId?: string;
    eventType?: AuditEventType;
    riskLevel?: RiskLevel;
    complianceFlag?: string;
  }): Promise<AuditLogEntry[]> {
    // In production, query from database with proper indexing
    return [];
  }

  // Generate compliance report
  public async generateComplianceReport(
    startDate: Date,
    endDate: Date,
    reportType: 'GDPR' | 'SOX' | 'ISO27001' | 'PCI-DSS'
  ): Promise<any> {
    const logs = await this.queryAuditLogs({
      startDate,
      endDate,
      complianceFlag: reportType
    });

    return {
      reportType,
      period: { start: startDate, end: endDate },
      totalEvents: logs.length,
      riskDistribution: this.analyzeRiskDistribution(logs),
      topUsers: this.getTopUsersByActivity(logs),
      failedAttempts: logs.filter(log => log.outcome === 'failure').length,
      dataAccess: this.analyzeDataAccess(logs),
      recommendations: this.generateRecommendations(logs)
    };
  }

  private analyzeRiskDistribution(logs: AuditLogEntry[]): Record<RiskLevel, number> {
    const distribution: Record<RiskLevel, number> = {
      [RiskLevel.LOW]: 0,
      [RiskLevel.MEDIUM]: 0,
      [RiskLevel.HIGH]: 0,
      [RiskLevel.CRITICAL]: 0
    };

    logs.forEach(log => {
      distribution[log.riskLevel]++;
    });

    return distribution;
  }

  private getTopUsersByActivity(logs: AuditLogEntry[]): any[] {
    const userActivity: Record<string, number> = {};
    
    logs.forEach(log => {
      if (log.userId) {
        userActivity[log.userId] = (userActivity[log.userId] || 0) + 1;
      }
    });

    return Object.entries(userActivity)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([userId, count]) => ({ userId, activityCount: count }));
  }

  private analyzeDataAccess(logs: AuditLogEntry[]): any {
    const dataAccess = {
      byClassification: {} as Record<string, number>,
      byEventType: {} as Record<string, number>
    };

    logs.forEach(log => {
      if (log.dataClassification) {
        dataAccess.byClassification[log.dataClassification] = 
          (dataAccess.byClassification[log.dataClassification] || 0) + 1;
      }
      
      dataAccess.byEventType[log.eventType] = 
        (dataAccess.byEventType[log.eventType] || 0) + 1;
    });

    return dataAccess;
  }

  private generateRecommendations(logs: AuditLogEntry[]): string[] {
    const recommendations: string[] = [];
    
    const failureRate = logs.filter(log => log.outcome === 'failure').length / logs.length;
    if (failureRate > 0.1) {
      recommendations.push('High failure rate detected. Review authentication and authorization mechanisms.');
    }

    const criticalEvents = logs.filter(log => log.riskLevel === RiskLevel.CRITICAL).length;
    if (criticalEvents > 0) {
      recommendations.push(`${criticalEvents} critical events detected. Immediate review recommended.`);
    }

    return recommendations;
  }
}

export const auditLogger = new AuditLogger();

// Middleware for automatic audit logging
export const auditMiddleware = (eventType: AuditEventType) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Store start time for response time calculation
    (req as any).startTime = Date.now();

    // Log the event
    await auditLogger.logEvent(eventType, req);

    // Continue to next middleware
    next();
  };
};

// Express middleware for comprehensive request/response logging
export const comprehensiveAuditMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  (req as any).startTime = Date.now();

  // Determine event type based on request
  let eventType: AuditEventType;
  
  if (req.path.includes('/auth/login')) {
    eventType = AuditEventType.AUTH_LOGIN;
  } else if (req.path.includes('/auth/logout')) {
    eventType = AuditEventType.AUTH_LOGOUT;
  } else if (req.method === 'POST') {
    eventType = AuditEventType.DATA_CREATE;
  } else if (req.method === 'PUT' || req.method === 'PATCH') {
    eventType = AuditEventType.DATA_UPDATE;
  } else if (req.method === 'DELETE') {
    eventType = AuditEventType.DATA_DELETE;
  } else {
    eventType = AuditEventType.DATA_READ;
  }

  // Override response.end to capture final status
  const originalEnd = res.end;
  res.end = function(chunk?: any, encoding?: any) {
    auditLogger.logEvent(eventType, req, res);
    originalEnd.call(this, chunk, encoding);
  };

  next();
};

export { AuditEventType, AuditSeverity, RiskLevel };
export default auditLogger;