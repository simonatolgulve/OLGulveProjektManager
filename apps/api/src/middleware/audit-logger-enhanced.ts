import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { PrismaClient } from '@prisma/client';
import * as jsonpatch from 'fast-json-patch';
import { diff } from 'jsondiffpatch';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// Enhanced audit event types with more granular categorization
export enum AuditEventType {
  // Authentication events
  AUTH_LOGIN = 'auth.login',
  AUTH_LOGOUT = 'auth.logout',
  AUTH_FAILED = 'auth.failed',
  AUTH_PASSWORD_CHANGE = 'auth.password_change',
  AUTH_ACCOUNT_LOCKED = 'auth.account_locked',
  AUTH_MFA_ENABLED = 'auth.mfa_enabled',
  AUTH_MFA_DISABLED = 'auth.mfa_disabled',
  AUTH_SESSION_EXPIRED = 'auth.session_expired',
  
  // Authorization events
  AUTHZ_ACCESS_GRANTED = 'authz.access_granted',
  AUTHZ_ACCESS_DENIED = 'authz.access_denied',
  AUTHZ_ROLE_CHANGE = 'authz.role_change',
  AUTHZ_PERMISSION_GRANT = 'authz.permission_grant',
  AUTHZ_PERMISSION_REVOKE = 'authz.permission_revoke',
  
  // Data access events
  DATA_READ = 'data.read',
  DATA_CREATE = 'data.create',
  DATA_UPDATE = 'data.update',
  DATA_DELETE = 'data.delete',
  DATA_EXPORT = 'data.export',
  DATA_IMPORT = 'data.import',
  DATA_BULK_OPERATION = 'data.bulk_operation',
  
  // Document events
  DOCUMENT_UPLOAD = 'document.upload',
  DOCUMENT_DOWNLOAD = 'document.download',
  DOCUMENT_DELETE = 'document.delete',
  DOCUMENT_VIEW = 'document.view',
  DOCUMENT_SHARE = 'document.share',
  
  // Financial events
  FINANCIAL_READ = 'financial.read',
  FINANCIAL_UPDATE = 'financial.update',
  FINANCIAL_EXPORT = 'financial.export',
  FINANCIAL_TRANSACTION = 'financial.transaction',
  FINANCIAL_APPROVAL = 'financial.approval',
  
  // Administrative events
  ADMIN_USER_CREATE = 'admin.user_create',
  ADMIN_USER_UPDATE = 'admin.user_update',
  ADMIN_USER_DELETE = 'admin.user_delete',
  ADMIN_CONFIG_CHANGE = 'admin.config_change',
  ADMIN_SYSTEM_ACCESS = 'admin.system_access',
  
  // System events
  SYSTEM_BACKUP = 'system.backup',
  SYSTEM_RESTORE = 'system.restore',
  SYSTEM_MAINTENANCE = 'system.maintenance',
  SYSTEM_ERROR = 'system.error',
  SYSTEM_INTEGRATION = 'system.integration',
  
  // Privacy events (GDPR)
  PRIVACY_DATA_REQUEST = 'privacy.data_request',
  PRIVACY_DATA_EXPORT = 'privacy.data_export',
  PRIVACY_DATA_DELETE = 'privacy.data_delete',
  PRIVACY_CONSENT_GIVEN = 'privacy.consent_given',
  PRIVACY_CONSENT_WITHDRAWN = 'privacy.consent_withdrawn',
  PRIVACY_DATA_BREACH = 'privacy.data_breach',
  
  // Compliance events
  COMPLIANCE_AUDIT = 'compliance.audit',
  COMPLIANCE_REPORT = 'compliance.report',
  COMPLIANCE_VIOLATION = 'compliance.violation',
  COMPLIANCE_REMEDIATION = 'compliance.remediation'
}

// Data sensitivity levels
export enum DataSensitivity {
  PUBLIC = 'public',
  INTERNAL = 'internal',
  CONFIDENTIAL = 'confidential',
  RESTRICTED = 'restricted',
  TOP_SECRET = 'top_secret'
}

// Compliance frameworks
export enum ComplianceFramework {
  GDPR = 'GDPR',
  CCPA = 'CCPA',
  HIPAA = 'HIPAA',
  PCI_DSS = 'PCI_DSS',
  SOX = 'SOX',
  ISO27001 = 'ISO27001',
  NIST = 'NIST',
  SOC2 = 'SOC2'
}

// Enhanced audit log entry with before/after states
export interface EnhancedAuditLogEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  severity: string;
  riskLevel: string;
  
  // User context
  userId?: string;
  userEmail?: string;
  userRole?: string;
  sessionId?: string;
  requestId: string;
  correlationId?: string;
  
  // Request details
  method: string;
  path: string;
  query?: Record<string, any>;
  headers?: Record<string, string>;
  ipAddress: string;
  ipAddressHash?: string;
  userAgent: string;
  deviceFingerprint?: string;
  
  // Response details
  statusCode?: number;
  responseTime?: number;
  responseSize?: number;
  
  // Resource context
  resourceId?: string;
  resourceType?: string;
  resourceOwner?: string;
  resourceTenant?: string;
  
  // Data changes
  beforeState?: Record<string, any>;
  afterState?: Record<string, any>;
  dataDiff?: any;
  changesSummary?: string[];
  fieldsModified?: string[];
  
  // Classification and compliance
  dataClassification?: DataSensitivity;
  dataSensitivityLevel?: string;
  personalDataInvolved?: boolean;
  financialDataInvolved?: boolean;
  complianceFlags?: ComplianceFramework[];
  gdprLawfulBasis?: string;
  dataRetentionPeriod?: number;
  
  // Security context
  action: string;
  outcome: 'success' | 'failure' | 'pending' | 'partial';
  errorMessage?: string;
  errorCode?: string;
  errorStack?: string;
  threatLevel?: 'none' | 'low' | 'medium' | 'high' | 'critical';
  anomalyDetected?: boolean;
  anomalyDetails?: string;
  
  // Metadata
  metadata?: Record<string, any>;
  tags?: string[];
  checksumData?: string;
  integrityHash?: string;
  encryptedData?: string;
  
  // Location and environment
  location?: {
    country?: string;
    region?: string;
    city?: string;
    coordinates?: [number, number];
    timezone?: string;
  };
  environment?: string;
  serverHostname?: string;
  applicationVersion?: string;
}

// Encryption configuration
const ENCRYPTION_KEY = process.env.AUDIT_ENCRYPTION_KEY || randomBytes(32).toString('hex');
const ENCRYPTION_IV = process.env.AUDIT_ENCRYPTION_IV || randomBytes(16).toString('hex');

class EnhancedAuditLogger {
  private logger: winston.Logger;
  private sensitiveFields = new Set([
    'password', 'token', 'secret', 'key', 'authorization',
    'cookie', 'x-api-key', 'x-auth-token', 'ssn', 'social_security',
    'credit_card', 'bank_account', 'phone', 'mobile', 'email',
    'birthdate', 'passport', 'driver_license', 'tax_id'
  ]);
  
  private encryptionKey: Buffer;
  private encryptionIv: Buffer;
  private beforeStateCache: Map<string, any> = new Map();

  constructor() {
    this.encryptionKey = Buffer.from(ENCRYPTION_KEY, 'hex').slice(0, 32);
    this.encryptionIv = Buffer.from(ENCRYPTION_IV, 'hex').slice(0, 16);
    
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.metadata()
      ),
      transports: [
        // Daily rotating file for all audit logs
        new DailyRotateFile({
          filename: 'logs/audit/audit-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true,
          maxSize: '100m',
          maxFiles: '2555d', // 7 years retention for audit logs
          createSymlink: true,
          symlinkName: 'audit-current.log',
          auditFile: 'logs/audit/audit-log-audit.json'
        }),
        
        // Separate file for high-risk events
        new DailyRotateFile({
          filename: 'logs/audit/high-risk-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true,
          maxSize: '50m',
          maxFiles: '2555d', // 7 years for high-risk logs
          level: 'warn'
        }),
        
        // Compliance-specific logs
        new DailyRotateFile({
          filename: 'logs/audit/compliance-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true,
          maxSize: '50m',
          maxFiles: '3650d', // 10 years for compliance logs
          level: 'info'
        }),
        
        // Real-time alerts for critical events
        new winston.transports.Console({
          level: 'error',
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple(),
            winston.format.printf(info => {
              return `[${info.timestamp}] ${info.level}: ${info.message} ${JSON.stringify(info.metadata)}`;
            })
          )
        })
      ]
    });
  }

  // Encrypt sensitive data
  private encryptData(data: string): string {
    try {
      const cipher = createCipheriv('aes-256-cbc', this.encryptionKey, this.encryptionIv);
      let encrypted = cipher.update(data, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      return encrypted;
    } catch (error) {
      console.error('Encryption failed:', error);
      return '[ENCRYPTION_FAILED]';
    }
  }

  // Decrypt sensitive data
  private decryptData(encryptedData: string): string {
    try {
      const decipher = createDecipheriv('aes-256-cbc', this.encryptionKey, this.encryptionIv);
      let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch (error) {
      console.error('Decryption failed:', error);
      return '[DECRYPTION_FAILED]';
    }
  }

  // Hash sensitive data for comparison
  private hashSensitiveData(data: any): string {
    const serialized = JSON.stringify(data);
    return createHash('sha256').update(serialized).digest('hex');
  }

  // Enhanced sanitization with field-level encryption
  private sanitizeAndEncrypt(data: any, encrypt: boolean = false): any {
    if (!data || typeof data !== 'object') return data;
    
    const sanitized: any = Array.isArray(data) ? [] : {};
    
    for (const [key, value] of Object.entries(data)) {
      const lowerKey = key.toLowerCase();
      
      // Check if field is sensitive
      const isSensitive = Array.from(this.sensitiveFields).some(field => 
        lowerKey.includes(field.toLowerCase())
      );
      
      if (isSensitive) {
        if (encrypt && typeof value === 'string') {
          sanitized[key] = {
            encrypted: true,
            hash: this.hashSensitiveData(value).substring(0, 16),
            value: this.encryptData(value)
          };
        } else {
          sanitized[key] = `[REDACTED:${this.hashSensitiveData(value).substring(0, 8)}]`;
        }
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeAndEncrypt(value, encrypt);
      } else {
        sanitized[key] = value;
      }
    }
    
    return sanitized;
  }

  // Calculate JSON diff between before and after states
  private calculateDiff(before: any, after: any): any {
    if (!before || !after) return null;
    
    try {
      // Use jsondiffpatch for detailed diffs
      const delta = diff(before, after);
      
      // Also generate JSON Patch format for standards compliance
      const patches = jsonpatch.compare(before, after);
      
      return {
        delta,
        patches,
        summary: this.generateDiffSummary(patches)
      };
    } catch (error) {
      console.error('Diff calculation failed:', error);
      return null;
    }
  }

  // Generate human-readable diff summary
  private generateDiffSummary(patches: any[]): string[] {
    const summary: string[] = [];
    
    for (const patch of patches) {
      switch (patch.op) {
        case 'add':
          summary.push(`Added: ${patch.path} = ${JSON.stringify(patch.value)}`);
          break;
        case 'remove':
          summary.push(`Removed: ${patch.path}`);
          break;
        case 'replace':
          summary.push(`Modified: ${patch.path} from ${JSON.stringify(patch.oldValue)} to ${JSON.stringify(patch.value)}`);
          break;
        case 'move':
          summary.push(`Moved: from ${patch.from} to ${patch.path}`);
          break;
        case 'copy':
          summary.push(`Copied: from ${patch.from} to ${patch.path}`);
          break;
      }
    }
    
    return summary;
  }

  // Enhanced data classification with multiple criteria and null safety
  private classifyData(req: Request, data?: any): DataSensitivity {
    if (!req) return DataSensitivity.PUBLIC;
    
    const path = (req.path || req.url || '').toLowerCase();
    const method = (req.method || 'GET').toLowerCase();
    
    // Check for specific sensitive patterns in data
    const hasPersonalData = data && this.containsPersonalData(data);
    const hasFinancialData = data && this.containsFinancialData(data);
    const hasHealthData = data && this.containsHealthData(data);
    
    // TOP_SECRET: Encryption keys, system credentials
    if (path.includes('/system/keys') || path.includes('/credentials')) {
      return DataSensitivity.TOP_SECRET;
    }
    
    // RESTRICTED: Financial data, health records, SSN
    if (hasFinancialData || hasHealthData || path.includes('/financial') || 
        path.includes('/medical') || path.includes('/payment')) {
      return DataSensitivity.RESTRICTED;
    }
    
    // CONFIDENTIAL: Personal data, authentication
    if (hasPersonalData || path.includes('/users') || path.includes('/auth') || 
        path.includes('/profile') || path.includes('/personal')) {
      return DataSensitivity.CONFIDENTIAL;
    }
    
    // INTERNAL: Business data, projects
    if (path.includes('/projects') || path.includes('/leads') || 
        path.includes('/quotes') || path.includes('/documents')) {
      return DataSensitivity.INTERNAL;
    }
    
    // PUBLIC: Everything else
    return DataSensitivity.PUBLIC;
  }

  // Check if data contains personal information
  private containsPersonalData(data: any): boolean {
    const personalFields = ['email', 'name', 'phone', 'address', 'birthdate', 'ssn'];
    const dataStr = JSON.stringify(data).toLowerCase();
    return personalFields.some(field => dataStr.includes(field));
  }

  // Check if data contains financial information
  private containsFinancialData(data: any): boolean {
    const financialFields = ['credit_card', 'bank_account', 'routing_number', 'amount', 'payment'];
    const dataStr = JSON.stringify(data).toLowerCase();
    return financialFields.some(field => dataStr.includes(field));
  }

  // Check if data contains health information
  private containsHealthData(data: any): boolean {
    const healthFields = ['diagnosis', 'prescription', 'medical', 'health', 'treatment'];
    const dataStr = JSON.stringify(data).toLowerCase();
    return healthFields.some(field => dataStr.includes(field));
  }

  // Determine applicable compliance frameworks
  private getComplianceFrameworks(
    dataClassification: DataSensitivity,
    eventType: AuditEventType,
    data?: any
  ): ComplianceFramework[] {
    const frameworks: ComplianceFramework[] = [];
    
    // GDPR - Personal data of EU residents
    if (dataClassification >= DataSensitivity.CONFIDENTIAL || 
        this.containsPersonalData(data)) {
      frameworks.push(ComplianceFramework.GDPR);
    }
    
    // PCI-DSS - Payment card data
    if (this.containsFinancialData(data) || 
        eventType.toString().includes('financial')) {
      frameworks.push(ComplianceFramework.PCI_DSS);
    }
    
    // HIPAA - Health information
    if (this.containsHealthData(data)) {
      frameworks.push(ComplianceFramework.HIPAA);
    }
    
    // SOX - Financial reporting
    if (eventType === AuditEventType.FINANCIAL_TRANSACTION ||
        eventType === AuditEventType.FINANCIAL_APPROVAL) {
      frameworks.push(ComplianceFramework.SOX);
    }
    
    // ISO27001 - Information security
    if (eventType.toString().startsWith('auth') || 
        eventType.toString().startsWith('system')) {
      frameworks.push(ComplianceFramework.ISO27001);
    }
    
    // SOC2 - Service organization controls
    if (dataClassification >= DataSensitivity.INTERNAL) {
      frameworks.push(ComplianceFramework.SOC2);
    }
    
    return [...new Set(frameworks)]; // Remove duplicates
  }

  // Calculate threat level based on various factors
  private calculateThreatLevel(
    eventType: AuditEventType,
    outcome: string,
    req: Request
  ): 'none' | 'low' | 'medium' | 'high' | 'critical' {
    // Failed authentication attempts
    const failedAuthAttempts = this.getRecentFailedAuthAttempts(req);
    if (failedAuthAttempts > 5) return 'critical';
    if (failedAuthAttempts > 3) return 'high';
    
    // Critical operations
    if ([
      AuditEventType.DATA_DELETE,
      AuditEventType.ADMIN_USER_DELETE,
      AuditEventType.PRIVACY_DATA_DELETE,
      AuditEventType.SYSTEM_RESTORE
    ].includes(eventType)) {
      return outcome === 'failure' ? 'high' : 'medium';
    }
    
    // Access denied events
    if (eventType === AuditEventType.AUTHZ_ACCESS_DENIED) {
      return 'medium';
    }
    
    // Data exports
    if (eventType === AuditEventType.DATA_EXPORT || 
        eventType === AuditEventType.PRIVACY_DATA_EXPORT) {
      return 'low';
    }
    
    return 'none';
  }

  // Get recent failed authentication attempts
  private getRecentFailedAuthAttempts(req: Request): number {
    // In production, query from database or cache
    // This is a placeholder implementation
    return 0;
  }

  // Detect anomalies in request patterns
  private async detectAnomalies(req: Request, entry: EnhancedAuditLogEntry): Promise<{
    detected: boolean;
    details?: string;
  }> {
    try {
      // Check for unusual access patterns
      const unusualTime = this.isUnusualAccessTime(new Date());
      const unusualLocation = await this.isUnusualLocation(entry.ipAddress, entry.userId);
      const unusualUserAgent = this.isUnusualUserAgent(entry.userAgent, entry.userId);
      const highVolumeAccess = await this.isHighVolumeAccess(entry.userId);
      
      const anomalies: string[] = [];
      
      if (unusualTime) anomalies.push('Unusual access time');
      if (unusualLocation) anomalies.push('Unusual location');
      if (unusualUserAgent) anomalies.push('Unusual device/browser');
      if (highVolumeAccess) anomalies.push('High volume access pattern');
      
      return {
        detected: anomalies.length > 0,
        details: anomalies.join(', ')
      };
    } catch (error) {
      console.error('Anomaly detection failed:', error);
      return { detected: false };
    }
  }

  // Check if access time is unusual
  private isUnusualAccessTime(date: Date): boolean {
    const hour = date.getHours();
    // Flag access between 2 AM and 5 AM as unusual
    return hour >= 2 && hour <= 5;
  }

  // Check if location is unusual for user
  private async isUnusualLocation(ipAddress: string, userId?: string): Promise<boolean> {
    if (!userId) return false;
    // In production, compare with user's usual locations
    return false;
  }

  // Check if user agent is unusual for user
  private isUnusualUserAgent(userAgent: string, userId?: string): boolean {
    if (!userId) return false;
    // In production, compare with user's usual devices
    return false;
  }

  // Check for high volume access patterns
  private async isHighVolumeAccess(userId?: string): Promise<boolean> {
    if (!userId) return false;
    // In production, check access frequency from database
    return false;
  }

  // Store before state for comparison
  public async captureBeforeState(
    resourceType: string,
    resourceId: string,
    fetchFunction: () => Promise<any>
  ): Promise<void> {
    try {
      const beforeState = await fetchFunction();
      const cacheKey = `${resourceType}:${resourceId}`;
      this.beforeStateCache.set(cacheKey, beforeState);
    } catch (error) {
      console.error('Failed to capture before state:', error);
    }
  }

  // Get and clear before state from cache
  private getBeforeState(resourceType?: string, resourceId?: string): any {
    if (!resourceType || !resourceId) return null;
    
    const cacheKey = `${resourceType}:${resourceId}`;
    const beforeState = this.beforeStateCache.get(cacheKey);
    this.beforeStateCache.delete(cacheKey);
    return beforeState;
  }

  // Enhanced log event with comprehensive tracking and null safety
  public async logEvent(
    eventType: AuditEventType,
    req: Request,
    res?: Response,
    options?: {
      resourceType?: string;
      resourceId?: string;
      resourceOwner?: string;
      beforeState?: any;
      afterState?: any;
      metadata?: Record<string, any>;
      tags?: string[];
    }
  ): Promise<void> {
    try {
      // Add comprehensive null checks
      if (!req) {
        console.error('Audit logging failed: req object is null/undefined');
        return;
      }
      
      const user = (req as any).user || null;
      const startTime = (req as any).startTime || Date.now();
      
      // Get before state from cache or options
      const beforeState = options?.beforeState || 
                         this.getBeforeState(options?.resourceType, options?.resourceId);
      
      // Calculate data diff if we have before and after states
      const dataDiff = beforeState && options?.afterState ? 
                      this.calculateDiff(beforeState, options.afterState) : null;
      
      // Classify data sensitivity with null safety
      const requestBody = req.body || null;
      const dataClassification = this.classifyData(req, options?.afterState || requestBody);
      
      // Determine compliance frameworks
      const complianceFrameworks = this.getComplianceFrameworks(
        dataClassification,
        eventType,
        options?.afterState || requestBody
      );
      
      // Calculate threat level
      const outcome = res ? (res.statusCode < 400 ? 'success' : 'failure') : 'pending';
      const threatLevel = this.calculateThreatLevel(eventType, outcome, req);
      
      // Create comprehensive audit entry
      const auditEntry: EnhancedAuditLogEntry = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        eventType,
        severity: this.mapThreatToSeverity(threatLevel),
        riskLevel: threatLevel,
        
        // User context
        userId: user?.id,
        userEmail: user?.email,
        userRole: user?.role,
        sessionId: req.sessionID || (req.headers && req.headers['x-session-id']) as string,
        requestId: (req.headers && req.headers['x-request-id']) as string || uuidv4(),
        correlationId: (req.headers && req.headers['x-correlation-id']) as string,
        
        // Request details with null safety
        method: req.method || 'UNKNOWN',
        path: req.path || req.url || 'unknown',
        query: (req.query && Object.keys(req.query).length > 0) ? 
               this.sanitizeAndEncrypt(req.query) : undefined,
        headers: req.headers ? this.sanitizeHeaders(req.headers) : {},
        ipAddress: this.getClientIP(req),
        ipAddressHash: this.hashSensitiveData(this.getClientIP(req)),
        userAgent: (req.headers && req.headers['user-agent']) || 'unknown',
        deviceFingerprint: (req.headers && req.headers['x-device-fingerprint']) as string,
        
        // Response details
        statusCode: res?.statusCode,
        responseTime: res ? Date.now() - startTime : undefined,
        responseSize: res?.get('content-length') ? 
                     parseInt(res.get('content-length')) : undefined,
        
        // Resource context
        resourceId: options?.resourceId,
        resourceType: options?.resourceType,
        resourceOwner: options?.resourceOwner,
        resourceTenant: user?.tenantId,
        
        // Data changes
        beforeState: beforeState ? this.sanitizeAndEncrypt(beforeState, true) : undefined,
        afterState: options?.afterState ? 
                   this.sanitizeAndEncrypt(options.afterState, true) : undefined,
        dataDiff: dataDiff,
        changesSummary: dataDiff?.summary,
        fieldsModified: dataDiff?.patches?.map((p: any) => p.path),
        
        // Classification and compliance
        dataClassification,
        dataSensitivityLevel: dataClassification,
        personalDataInvolved: this.containsPersonalData(options?.afterState || requestBody),
        financialDataInvolved: this.containsFinancialData(options?.afterState || requestBody),
        complianceFlags: complianceFrameworks,
        gdprLawfulBasis: this.getGDPRLawfulBasis(eventType, user),
        dataRetentionPeriod: this.getDataRetentionPeriod(dataClassification),
        
        // Security context
        action: `${req.method || 'UNKNOWN'} ${req.path || req.url || 'unknown'}`,
        outcome: outcome as any,
        errorMessage: options?.metadata?.error?.message,
        errorCode: options?.metadata?.error?.code,
        errorStack: process.env.NODE_ENV === 'development' ? 
                   options?.metadata?.error?.stack : undefined,
        threatLevel,
        
        // Metadata
        metadata: options?.metadata ? 
                 this.sanitizeAndEncrypt(options.metadata) : undefined,
        tags: options?.tags,
        checksumData: this.calculateChecksum(req, options),
        integrityHash: '', // Will be calculated after the entry is created
        
        // Location and environment
        location: await this.getLocationFromIP(this.getClientIP(req)),
        environment: process.env.NODE_ENV || 'production',
        serverHostname: require('os').hostname(),
        applicationVersion: process.env.APP_VERSION || '1.0.0'
      };
      
      // Now calculate the integrity hash with the complete entry
      auditEntry.integrityHash = this.calculateIntegrityHash(auditEntry);
      
      // Detect anomalies
      const anomaly = await this.detectAnomalies(req, auditEntry);
      if (anomaly.detected) {
        auditEntry.anomalyDetected = true;
        auditEntry.anomalyDetails = anomaly.details;
        auditEntry.threatLevel = 'high'; // Escalate threat level
      }
      
      // Log based on severity
      const logLevel = this.getLogLevel(auditEntry.severity);
      this.logger.log(logLevel, 'Enhanced Audit Event', auditEntry);
      
      // Store in database for persistence and querying
      await this.storeInDatabase(auditEntry);
      
      // Send alerts for critical events
      if (threatLevel === 'critical' || anomaly.detected) {
        await this.sendCriticalAlert(auditEntry);
      }
      
      // Trigger compliance actions if needed
      if (eventType === AuditEventType.PRIVACY_DATA_BREACH) {
        await this.triggerDataBreachProtocol(auditEntry);
      }
      
    } catch (error) {
      console.error('Enhanced audit logging failed:', error);
      // Fallback to basic logging to ensure audit trail
      this.logger.error('Audit logging error', {
        eventType,
        path: req.path,
        method: req.method,
        error: error.message
      });
    }
  }

  // Get GDPR lawful basis for data processing
  private getGDPRLawfulBasis(eventType: AuditEventType, user: any): string | undefined {
    if (!user) return undefined;
    
    const basisMap: Record<string, string> = {
      [AuditEventType.DATA_CREATE]: 'contract',
      [AuditEventType.DATA_UPDATE]: 'contract',
      [AuditEventType.FINANCIAL_TRANSACTION]: 'legal_obligation',
      [AuditEventType.DATA_EXPORT]: 'consent',
      [AuditEventType.PRIVACY_DATA_EXPORT]: 'consent',
      [AuditEventType.PRIVACY_CONSENT_GIVEN]: 'consent',
      [AuditEventType.SYSTEM_BACKUP]: 'legitimate_interests'
    };
    
    return basisMap[eventType] || 'legitimate_interests';
  }

  // Get data retention period based on classification and compliance
  private getDataRetentionPeriod(classification: DataSensitivity): number {
    const retentionMap: Record<DataSensitivity, number> = {
      [DataSensitivity.TOP_SECRET]: 3650,  // 10 years
      [DataSensitivity.RESTRICTED]: 2555,  // 7 years
      [DataSensitivity.CONFIDENTIAL]: 1095, // 3 years
      [DataSensitivity.INTERNAL]: 730,      // 2 years
      [DataSensitivity.PUBLIC]: 365         // 1 year
    };
    
    return retentionMap[classification];
  }

  // Calculate checksum for data integrity with null safety
  private calculateChecksum(req: Request, options?: any): string {
    const data = {
      method: req.method || 'UNKNOWN',
      path: req.path || req.url || 'unknown',
      query: req.query || {},
      body: req.body || {},
      options: options || {}
    };
    return this.hashSensitiveData(data).substring(0, 16);
  }

  // Calculate integrity hash for the audit entry itself
  private calculateIntegrityHash(entry: Partial<EnhancedAuditLogEntry>): string {
    const critical = {
      id: entry.id,
      timestamp: entry.timestamp,
      eventType: entry.eventType,
      userId: entry.userId,
      action: entry.action,
      outcome: entry.outcome
    };
    return this.hashSensitiveData(critical);
  }

  // Map threat level to severity
  private mapThreatToSeverity(threatLevel: string): string {
    const severityMap: Record<string, string> = {
      'none': 'info',
      'low': 'info',
      'medium': 'warn',
      'high': 'error',
      'critical': 'error'
    };
    return severityMap[threatLevel] || 'info';
  }

  // Get winston log level
  private getLogLevel(severity: string): string {
    return severity === 'error' ? 'error' : 
           severity === 'warn' ? 'warn' : 'info';
  }

  // Sanitize HTTP headers
  private sanitizeHeaders(headers: any): Record<string, string> {
    const sanitized: Record<string, string> = {};
    const allowedHeaders = [
      'content-type', 'content-length', 'user-agent', 'referer',
      'x-forwarded-for', 'x-real-ip', 'accept', 'accept-language',
      'x-request-id', 'x-correlation-id', 'x-session-id'
    ];
    
    for (const [key, value] of Object.entries(headers)) {
      if (allowedHeaders.includes(key.toLowerCase())) {
        sanitized[key] = value as string;
      }
    }
    
    return sanitized;
  }

  // Get client IP address with null safety
  private getClientIP(req: Request): string {
    if (!req || !req.headers) return 'unknown';
    
    return (
      req.headers['x-forwarded-for'] ||
      req.headers['x-real-ip'] ||
      req.connection?.remoteAddress ||
      req.socket?.remoteAddress ||
      'unknown'
    ) as string;
  }

  // Get location from IP (using GeoIP service)
  private async getLocationFromIP(ip: string): Promise<any> {
    try {
      // In production, use MaxMind GeoIP2 or similar service
      // This is a placeholder implementation
      return {
        country: 'DK',
        region: 'Capital Region',
        city: 'Copenhagen',
        timezone: 'Europe/Copenhagen'
      };
    } catch (error) {
      console.error('GeoIP lookup failed:', error);
      return null;
    }
  }

  // Send critical alert
  private async sendCriticalAlert(entry: EnhancedAuditLogEntry): Promise<void> {
    try {
      // In production, integrate with alerting services
      // (Slack, PagerDuty, email, SMS, etc.)
      console.error('[CRITICAL ALERT]', {
        id: entry.id,
        eventType: entry.eventType,
        userId: entry.userId,
        threatLevel: entry.threatLevel,
        anomaly: entry.anomalyDetails,
        timestamp: entry.timestamp
      });
      
      // Could also trigger webhook
      // await axios.post(process.env.ALERT_WEBHOOK_URL, entry);
    } catch (error) {
      console.error('Failed to send critical alert:', error);
    }
  }

  // Trigger data breach protocol
  private async triggerDataBreachProtocol(entry: EnhancedAuditLogEntry): Promise<void> {
    try {
      // GDPR requires notification within 72 hours
      console.error('[DATA BREACH DETECTED]', {
        id: entry.id,
        timestamp: entry.timestamp,
        affectedUsers: entry.metadata?.affectedUsers,
        dataTypes: entry.metadata?.dataTypes
      });
      
      // In production:
      // 1. Notify Data Protection Officer
      // 2. Prepare breach notification for authorities
      // 3. Identify affected users for notification
      // 4. Document breach details and response
    } catch (error) {
      console.error('Failed to trigger data breach protocol:', error);
    }
  }

  // Store audit entry in database
  private async storeInDatabase(entry: EnhancedAuditLogEntry): Promise<void> {
    try {
      // Store in database with proper data mapping
      await prisma.auditLog.create({
        data: {
          timestamp: new Date(entry.timestamp),
          eventType: entry.eventType as any,
          severity: entry.severity,
          riskLevel: entry.riskLevel,
          
          // User context
          userId: entry.userId,
          userEmail: entry.userEmail,
          userRole: entry.userRole,
          sessionId: entry.sessionId,
          requestId: entry.requestId,
          correlationId: entry.correlationId,
          
          // Request details
          method: entry.method,
          path: entry.path,
          query: entry.query,
          headers: entry.headers,
          ipAddress: entry.ipAddress,
          ipAddressHash: entry.ipAddressHash,
          userAgent: entry.userAgent,
          deviceFingerprint: entry.deviceFingerprint,
          
          // Response details
          statusCode: entry.statusCode,
          responseTime: entry.responseTime,
          responseSize: entry.responseSize,
          
          // Resource context
          resourceId: entry.resourceId,
          resourceType: entry.resourceType,
          resourceOwner: entry.resourceOwner,
          resourceTenant: entry.resourceTenant,
          
          // Data changes
          beforeState: entry.beforeState,
          afterState: entry.afterState,
          dataDiff: entry.dataDiff,
          changesSummary: entry.changesSummary || [],
          fieldsModified: entry.fieldsModified || [],
          
          // Classification and compliance
          dataClassification: entry.dataClassification as any,
          dataSensitivityLevel: entry.dataSensitivityLevel,
          personalDataInvolved: entry.personalDataInvolved || false,
          financialDataInvolved: entry.financialDataInvolved || false,
          complianceFlags: entry.complianceFlags?.map(f => f.toString()) || [],
          gdprLawfulBasis: entry.gdprLawfulBasis,
          dataRetentionPeriod: entry.dataRetentionPeriod,
          
          // Security context
          action: entry.action,
          outcome: entry.outcome.toUpperCase() as any,
          errorMessage: entry.errorMessage,
          errorCode: entry.errorCode,
          errorStack: entry.errorStack,
          threatLevel: entry.threatLevel?.toUpperCase() as any,
          anomalyDetected: entry.anomalyDetected || false,
          anomalyDetails: entry.anomalyDetails,
          
          // Metadata
          metadata: entry.metadata,
          tags: entry.tags || [],
          checksumData: entry.checksumData,
          integrityHash: entry.integrityHash,
          encryptedData: entry.encryptedData,
          
          // Location and environment
          location: entry.location,
          environment: entry.environment,
          serverHostname: entry.serverHostname,
          applicationVersion: entry.applicationVersion
        }
      });
      
      console.log(`✅ Audit log stored in database: ${entry.id}`);
    } catch (error) {
      console.error('Failed to store audit log in database:', error);
      // Ensure it's at least logged to file
      this.logger.error('Database storage failed', { entry, error: error.message });
    }
  }

  // Query audit logs with enhanced filters
  public async queryAuditLogs(filters: {
    startDate?: Date;
    endDate?: Date;
    userId?: string;
    eventType?: AuditEventType;
    threatLevel?: string;
    complianceFramework?: ComplianceFramework;
    dataClassification?: DataSensitivity;
    outcome?: string;
    anomalyDetected?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<EnhancedAuditLogEntry[]> {
    try {
      const where: any = {};
      
      if (filters.startDate || filters.endDate) {
        where.timestamp = {};
        if (filters.startDate) where.timestamp.gte = filters.startDate;
        if (filters.endDate) where.timestamp.lte = filters.endDate;
      }
      
      if (filters.userId) where.userId = filters.userId;
      if (filters.eventType) where.eventType = filters.eventType;
      if (filters.threatLevel) where.threatLevel = filters.threatLevel.toUpperCase();
      if (filters.dataClassification) where.dataClassification = filters.dataClassification;
      if (filters.outcome) where.outcome = filters.outcome.toUpperCase();
      if (filters.anomalyDetected !== undefined) where.anomalyDetected = filters.anomalyDetected;
      
      if (filters.complianceFramework) {
        where.complianceFlags = {
          has: filters.complianceFramework.toString()
        };
      }
      
      const logs = await prisma.auditLog.findMany({
        where,
        take: filters.limit || 100,
        skip: filters.offset || 0,
        orderBy: { timestamp: 'desc' }
      });
      
      // Map database records back to EnhancedAuditLogEntry format
      return logs.map(log => ({
        ...log,
        timestamp: log.timestamp.toISOString(),
        outcome: log.outcome.toLowerCase() as any,
        threatLevel: log.threatLevel?.toLowerCase() as any,
        complianceFlags: log.complianceFlags.map(f => f as ComplianceFramework)
      } as EnhancedAuditLogEntry));
    } catch (error) {
      console.error('Failed to query audit logs:', error);
      return [];
    }
  }

  // Export audit logs for compliance
  public async exportAuditLogs(
    filters: any,
    format: 'json' | 'csv' | 'pdf'
  ): Promise<Buffer> {
    const logs = await this.queryAuditLogs(filters);
    
    switch (format) {
      case 'json':
        return Buffer.from(JSON.stringify(logs, null, 2));
      case 'csv':
        // Convert to CSV format
        return Buffer.from('');
      case 'pdf':
        // Generate PDF report
        return Buffer.from('');
      default:
        throw new Error(`Unsupported format: ${format}`);
    }
  }

  // Verify audit log integrity
  public async verifyIntegrity(logId: string): Promise<boolean> {
    try {
      // Retrieve log from database
      const log = await prisma.auditLog.findUnique({ where: { id: logId } });
      
      if (!log) {
        console.error(`Audit log ${logId} not found`);
        return false;
      }
      
      // Recalculate integrity hash and compare
      const recalculatedHash = this.calculateIntegrityHash({
        id: log.id,
        timestamp: log.timestamp.toISOString(),
        eventType: log.eventType as AuditEventType,
        userId: log.userId,
        action: log.action,
        outcome: log.outcome.toLowerCase()
      });
      
      const isValid = recalculatedHash === log.integrityHash;
      
      if (!isValid) {
        console.error(`Integrity check failed for audit log ${logId}`);
        // Log the integrity violation
        await enhancedAuditLogger.logEvent(
          AuditEventType.COMPLIANCE_VIOLATION,
          {} as any,
          undefined,
          {
            metadata: {
              violation: 'audit_log_integrity_failure',
              logId,
              expectedHash: log.integrityHash,
              actualHash: recalculatedHash
            }
          }
        );
      }
      
      return isValid;
    } catch (error) {
      console.error('Integrity verification failed:', error);
      return false;
    }
  }
}

// Create singleton instance
export const enhancedAuditLogger = new EnhancedAuditLogger();

// Enhanced middleware for automatic audit logging
export const enhancedAuditMiddleware = (
  eventType?: AuditEventType,
  options?: {
    captureBeforeState?: boolean;
    resourceType?: string;
    resourceIdParam?: string;
  }
) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Add null checks for middleware
    if (!req || !res || !next) {
      console.error('Audit middleware: req, res, or next is null/undefined');
      if (next) next();
      return;
    }
    
    // Store start time
    (req as any).startTime = Date.now();
    
    // Capture before state if needed
    if (options?.captureBeforeState && options.resourceType && options.resourceIdParam) {
      const resourceId = req.params && req.params[options.resourceIdParam];
      if (resourceId) {
        // This would need to be customized based on resource type
        // await enhancedAuditLogger.captureBeforeState(
        //   options.resourceType,
        //   resourceId,
        //   async () => { /* fetch current state */ }
        // );
      }
    }
    
    // Determine event type if not provided
    const auditEventType = eventType || determineEventType(req);
    
    // Override response.end to capture final state
    const originalEnd = res.end;
    const originalJson = res.json;
    
    let responseData: any;
    
    res.json = function(data: any) {
      responseData = data;
      return originalJson.call(this, data);
    };
    
    res.end = function(chunk?: any, encoding?: any) {
      // Log the audit event with response data and null safety
      enhancedAuditLogger.logEvent(auditEventType, req, res, {
        resourceType: options?.resourceType,
        resourceId: req.params && req.params[options?.resourceIdParam || 'id'],
        afterState: responseData,
        metadata: {
          middleware: 'enhanced_audit',
          autoDetected: !eventType
        }
      });
      
      return originalEnd.call(this, chunk, encoding);
    };
    
    next();
  };
};

// Helper function to determine event type from request with null safety
function determineEventType(req: Request): AuditEventType {
  if (!req) return AuditEventType.DATA_READ;
  
  const path = (req.path || req.url || '').toLowerCase();
  const method = req.method || 'GET';
  
  // Authentication routes
  if (path.includes('/auth/login')) return AuditEventType.AUTH_LOGIN;
  if (path.includes('/auth/logout')) return AuditEventType.AUTH_LOGOUT;
  if (path.includes('/auth/password')) return AuditEventType.AUTH_PASSWORD_CHANGE;
  
  // Privacy routes
  if (path.includes('/gdpr/export')) return AuditEventType.PRIVACY_DATA_EXPORT;
  if (path.includes('/gdpr/delete')) return AuditEventType.PRIVACY_DATA_DELETE;
  if (path.includes('/consent')) return AuditEventType.PRIVACY_CONSENT_GIVEN;
  
  // Financial routes
  if (path.includes('/financial')) return AuditEventType.FINANCIAL_READ;
  if (path.includes('/transaction')) return AuditEventType.FINANCIAL_TRANSACTION;
  
  // Document routes
  if (path.includes('/document')) {
    if (method === 'POST') return AuditEventType.DOCUMENT_UPLOAD;
    if (method === 'GET') return AuditEventType.DOCUMENT_VIEW;
    if (method === 'DELETE') return AuditEventType.DOCUMENT_DELETE;
  }
  
  // Generic CRUD operations
  switch (method) {
    case 'POST': return AuditEventType.DATA_CREATE;
    case 'PUT':
    case 'PATCH': return AuditEventType.DATA_UPDATE;
    case 'DELETE': return AuditEventType.DATA_DELETE;
    default: return AuditEventType.DATA_READ;
  }
}

// Exports are already declared with their definitions above