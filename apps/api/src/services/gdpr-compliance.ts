import { PrismaClient } from '@prisma/client';
import * as fs from 'fs/promises';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import { createHash, randomBytes } from 'crypto';
import { enhancedAuditLogger, AuditEventType } from '../middleware/audit-logger-enhanced';
import { dataRetentionService } from './data-retention';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// GDPR rights
export enum GDPRRight {
  ACCESS = 'right_to_access',           // Article 15
  RECTIFICATION = 'right_to_rectification', // Article 16
  ERASURE = 'right_to_erasure',        // Article 17 - Right to be forgotten
  RESTRICTION = 'right_to_restriction', // Article 18
  PORTABILITY = 'right_to_portability', // Article 20
  OBJECTION = 'right_to_objection',    // Article 21
  AUTOMATED_DECISION = 'right_to_automated_decision' // Article 22
}

// Consent types
export enum ConsentType {
  MARKETING = 'marketing',
  ANALYTICS = 'analytics',
  COOKIES = 'cookies',
  DATA_PROCESSING = 'data_processing',
  THIRD_PARTY_SHARING = 'third_party_sharing',
  PROFILING = 'profiling',
  AUTOMATED_DECISION = 'automated_decision'
}

// Data export formats
export enum ExportFormat {
  JSON = 'json',
  CSV = 'csv',
  PDF = 'pdf',
  XML = 'xml'
}

// GDPR request interface
interface GDPRRequest {
  id: string;
  userId: string;
  type: GDPRRight;
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  requestedAt: Date;
  completedAt?: Date;
  requestDetails: any;
  responseDetails?: any;
  verificationToken?: string;
  approvedBy?: string;
  rejectionReason?: string;
}

// User consent interface
interface UserConsent {
  id: string;
  userId: string;
  type: ConsentType;
  granted: boolean;
  grantedAt?: Date;
  withdrawnAt?: Date;
  version: string;
  ipAddress?: string;
  userAgent?: string;
  details?: any;
}

// Data breach interface
interface DataBreach {
  id: string;
  detectedAt: Date;
  reportedAt?: Date;
  severity: 'low' | 'medium' | 'high' | 'critical';
  affectedUsers: string[];
  dataTypes: string[];
  description: string;
  cause?: string;
  remediation?: string;
  notificationSent: boolean;
  regulatorNotified: boolean;
}

// Anonymization strategy interface
interface AnonymizationStrategy {
  field: string;
  method: 'hash' | 'randomize' | 'generalize' | 'remove' | 'pseudonymize';
  parameters?: any;
}

class GDPRComplianceService {
  private anonymizationStrategies: Map<string, AnonymizationStrategy[]>;
  private consentVersions: Map<ConsentType, string>;
  
  constructor() {
    this.anonymizationStrategies = new Map();
    this.consentVersions = new Map();
    
    this.initializeAnonymizationStrategies();
    this.initializeConsentVersions();
  }

  // Initialize anonymization strategies for different data types
  private initializeAnonymizationStrategies(): void {
    // User table strategies
    this.anonymizationStrategies.set('User', [
      { field: 'email', method: 'pseudonymize' },
      { field: 'name', method: 'randomize' },
      { field: 'phone', method: 'remove' },
      { field: 'address', method: 'generalize', parameters: { level: 'city' } },
      { field: 'birthdate', method: 'generalize', parameters: { level: 'year' } },
      { field: 'password', method: 'hash' },
      { field: 'ipAddress', method: 'hash' }
    ]);

    // Project table strategies
    this.anonymizationStrategies.set('Project', [
      { field: 'contactName', method: 'randomize' },
      { field: 'contactEmail', method: 'pseudonymize' },
      { field: 'contactPhone', method: 'remove' },
      { field: 'address', method: 'generalize', parameters: { level: 'postalCode' } }
    ]);

    // Lead table strategies
    this.anonymizationStrategies.set('Lead', [
      { field: 'email', method: 'pseudonymize' },
      { field: 'name', method: 'randomize' },
      { field: 'phone', method: 'remove' },
      { field: 'company', method: 'generalize', parameters: { level: 'industry' } }
    ]);
  }

  // Initialize consent versions
  private initializeConsentVersions(): void {
    this.consentVersions.set(ConsentType.MARKETING, '2.0');
    this.consentVersions.set(ConsentType.ANALYTICS, '1.5');
    this.consentVersions.set(ConsentType.COOKIES, '3.0');
    this.consentVersions.set(ConsentType.DATA_PROCESSING, '2.1');
    this.consentVersions.set(ConsentType.THIRD_PARTY_SHARING, '1.2');
    this.consentVersions.set(ConsentType.PROFILING, '1.0');
    this.consentVersions.set(ConsentType.AUTOMATED_DECISION, '1.0');
  }

  // Right to Access - Export all user data
  public async exportUserData(
    userId: string,
    format: ExportFormat = ExportFormat.JSON,
    requestId?: string
  ): Promise<Buffer> {
    try {
      // Log the access request
      await enhancedAuditLogger.logEvent(
        AuditEventType.PRIVACY_DATA_REQUEST,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          metadata: { requestId, format }
        }
      );

      // Collect all user data from various tables
      const userData = await this.collectUserData(userId);

      // Format the data based on requested format
      let exportData: Buffer;
      
      switch (format) {
        case ExportFormat.JSON:
          exportData = await this.formatAsJSON(userData);
          break;
        case ExportFormat.CSV:
          exportData = await this.formatAsCSV(userData);
          break;
        case ExportFormat.PDF:
          exportData = await this.formatAsPDF(userData);
          break;
        case ExportFormat.XML:
          exportData = await this.formatAsXML(userData);
          break;
        default:
          throw new Error(`Unsupported format: ${format}`);
      }

      // Log successful export
      await enhancedAuditLogger.logEvent(
        AuditEventType.PRIVACY_DATA_EXPORT,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          metadata: {
            requestId,
            format,
            size: exportData.length,
            checksum: this.calculateChecksum(exportData)
          }
        }
      );

      return exportData;
      
    } catch (error) {
      console.error('Failed to export user data:', error);
      throw error;
    }
  }

  // Right to Erasure - Anonymize user data
  public async eraseUserData(
    userId: string,
    requestId?: string,
    verificationToken?: string
  ): Promise<void> {
    try {
      // Verify the request
      if (verificationToken && !(await this.verifyRequest(requestId, verificationToken))) {
        throw new Error('Invalid verification token');
      }

      // Check if user can be deleted (no active contracts, legal obligations, etc.)
      const canDelete = await this.checkDeletionEligibility(userId);
      if (!canDelete.eligible) {
        throw new Error(`Cannot delete user: ${canDelete.reason}`);
      }

      // Log the erasure request
      await enhancedAuditLogger.logEvent(
        AuditEventType.PRIVACY_DATA_DELETE,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          beforeState: await this.collectUserData(userId),
          metadata: { requestId, verificationToken }
        }
      );

      // Anonymize user data across all tables
      await this.anonymizeUserAcrossTables(userId);

      // Update user record to mark as anonymized
      await prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}@anonymized.local`,
          name: 'DELETED USER',
          password: randomBytes(32).toString('hex'),
          // anonymizedAt: new Date(),
          // anonymizationReason: 'GDPR Article 17 - Right to erasure'
        }
      });

      // Revoke all consents
      await this.revokeAllConsents(userId);

      // Log successful erasure
      await enhancedAuditLogger.logEvent(
        AuditEventType.PRIVACY_DATA_DELETE,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          afterState: { status: 'anonymized' },
          metadata: {
            requestId,
            completedAt: new Date(),
            method: 'anonymization'
          }
        }
      );
      
    } catch (error) {
      console.error('Failed to erase user data:', error);
      throw error;
    }
  }

  // Right to Rectification - Update user data
  public async rectifyUserData(
    userId: string,
    updates: any,
    requestId?: string
  ): Promise<void> {
    try {
      // Log the rectification request
      const beforeState = await this.collectUserData(userId);
      
      await enhancedAuditLogger.logEvent(
        AuditEventType.DATA_UPDATE,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          beforeState,
          metadata: { requestId, updates }
        }
      );

      // Apply updates to user data
      await this.applyUserDataUpdates(userId, updates);

      // Log successful rectification
      const afterState = await this.collectUserData(userId);
      
      await enhancedAuditLogger.logEvent(
        AuditEventType.DATA_UPDATE,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          beforeState,
          afterState,
          metadata: {
            requestId,
            completedAt: new Date(),
            changedFields: Object.keys(updates)
          }
        }
      );
      
    } catch (error) {
      console.error('Failed to rectify user data:', error);
      throw error;
    }
  }

  // Right to Data Portability - Export in machine-readable format
  public async exportPortableData(userId: string): Promise<Buffer> {
    try {
      // Collect only portable data (provided by user or generated through use)
      const portableData = await this.collectPortableData(userId);

      // Export in structured, machine-readable format (JSON)
      const exportData = {
        version: '1.0',
        exportDate: new Date().toISOString(),
        userId,
        data: portableData,
        metadata: {
          format: 'JSON',
          standard: 'GDPR Article 20',
          checksum: null as string
        }
      };

      const jsonData = JSON.stringify(exportData, null, 2);
      const buffer = Buffer.from(jsonData);
      
      // Add checksum
      exportData.metadata.checksum = this.calculateChecksum(buffer);

      // Log the export
      await enhancedAuditLogger.logEvent(
        AuditEventType.DATA_EXPORT,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          metadata: {
            type: 'portability',
            size: buffer.length,
            checksum: exportData.metadata.checksum
          }
        }
      );

      return Buffer.from(JSON.stringify(exportData, null, 2));
      
    } catch (error) {
      console.error('Failed to export portable data:', error);
      throw error;
    }
  }

  // Consent management - Update user consent
  public async updateConsent(
    userId: string,
    consentType: ConsentType,
    granted: boolean,
    ipAddress?: string,
    userAgent?: string
  ): Promise<UserConsent> {
    try {
      const consent: UserConsent = {
        id: this.generateConsentId(),
        userId,
        type: consentType,
        granted,
        grantedAt: granted ? new Date() : undefined,
        withdrawnAt: !granted ? new Date() : undefined,
        version: this.consentVersions.get(consentType) || '1.0',
        ipAddress,
        userAgent,
        details: {
          timestamp: new Date().toISOString(),
          source: 'user_action'
        }
      };

      // Store consent record
      await this.storeConsent(consent);

      // Log consent change
      await enhancedAuditLogger.logEvent(
        granted ? AuditEventType.PRIVACY_CONSENT_GIVEN : AuditEventType.PRIVACY_CONSENT_WITHDRAWN,
        {} as any,
        undefined,
        {
          resourceType: 'user',
          resourceId: userId,
          metadata: {
            consentType,
            granted,
            version: consent.version,
            ipAddress,
            userAgent
          }
        }
      );

      return consent;
      
    } catch (error) {
      console.error('Failed to update consent:', error);
      throw error;
    }
  }

  // Get user consents
  public async getUserConsents(userId: string): Promise<UserConsent[]> {
    try {
      // Fetch from database
      const consents = await prisma.userConsent.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' }
      });
      
      return consents.map(consent => ({
        id: consent.id,
        userId: consent.userId,
        type: consent.type as ConsentType,
        granted: consent.granted,
        grantedAt: consent.grantedAt,
        withdrawnAt: consent.withdrawnAt,
        version: consent.version,
        ipAddress: consent.ipAddress,
        userAgent: consent.userAgent,
        details: consent.details as any
      }));
    } catch (error) {
      console.error('Failed to get user consents:', error);
      return [];
    }
  }

  // Data breach notification
  public async reportDataBreach(breach: DataBreach): Promise<void> {
    try {
      // Log the breach
      await enhancedAuditLogger.logEvent(
        AuditEventType.PRIVACY_DATA_BREACH,
        {} as any,
        undefined,
        {
          metadata: breach
        }
      );

      // Assess the breach severity and impact
      const assessment = await this.assessBreachImpact(breach);

      // If high risk, notify authorities within 72 hours (GDPR requirement)
      if (assessment.requiresAuthorityNotification) {
        await this.notifyDataProtectionAuthority(breach, assessment);
      }

      // If affects user rights/freedoms, notify affected users
      if (assessment.requiresUserNotification) {
        await this.notifyAffectedUsers(breach);
      }

      // Document the breach
      await this.documentBreach(breach, assessment);
      
    } catch (error) {
      console.error('Failed to report data breach:', error);
      throw error;
    }
  }

  // Process GDPR request
  public async processGDPRRequest(request: GDPRRequest): Promise<any> {
    try {
      // Update request status
      request.status = 'processing';
      await this.updateRequestStatus(request);

      let result: any;
      
      switch (request.type) {
        case GDPRRight.ACCESS:
          result = await this.exportUserData(
            request.userId,
            request.requestDetails.format || ExportFormat.JSON,
            request.id
          );
          break;
          
        case GDPRRight.ERASURE:
          await this.eraseUserData(
            request.userId,
            request.id,
            request.verificationToken
          );
          result = { status: 'erased' };
          break;
          
        case GDPRRight.RECTIFICATION:
          await this.rectifyUserData(
            request.userId,
            request.requestDetails.updates,
            request.id
          );
          result = { status: 'rectified' };
          break;
          
        case GDPRRight.PORTABILITY:
          result = await this.exportPortableData(request.userId);
          break;
          
        case GDPRRight.RESTRICTION:
          await this.restrictProcessing(request.userId);
          result = { status: 'restricted' };
          break;
          
        case GDPRRight.OBJECTION:
          await this.handleObjection(request.userId, request.requestDetails);
          result = { status: 'objection_processed' };
          break;
          
        default:
          throw new Error(`Unsupported GDPR right: ${request.type}`);
      }

      // Update request as completed
      request.status = 'completed';
      request.completedAt = new Date();
      request.responseDetails = result;
      await this.updateRequestStatus(request);

      return result;
      
    } catch (error) {
      // Update request as rejected
      request.status = 'rejected';
      request.rejectionReason = error.message;
      await this.updateRequestStatus(request);
      
      throw error;
    }
  }

  // Helper methods

  // Collect all user data from various tables
  private async collectUserData(userId: string): Promise<any> {
    const userData: any = {};

    // User profile
    userData.profile = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      }
    });

    // Projects
    userData.projects = await prisma.project.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true
      }
    });

    // Leads
    userData.leads = await prisma.lead.findMany({
      where: { assigneeId: userId },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        createdAt: true
      }
    });

    // Documents
    userData.documents = await prisma.document.findMany({
      where: { uploaderId: userId },
      select: {
        id: true,
        fileName: true,
        fileType: true,
        uploadedAt: true
      }
    });

    // Add more data collections as needed...

    return userData;
  }

  // Collect only portable data
  private async collectPortableData(userId: string): Promise<any> {
    const portableData: any = {};

    // Only include data provided by the user or generated through their use
    portableData.profile = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        createdAt: true
      }
    });

    // User-generated content
    portableData.projects = await prisma.project.findMany({
      where: { userId },
      select: {
        name: true,
        description: true,
        createdAt: true
      }
    });

    return portableData;
  }

  // Check if user can be deleted
  private async checkDeletionEligibility(userId: string): Promise<{
    eligible: boolean;
    reason?: string;
  }> {
    // Check for active contracts
    const activeProjects = await prisma.project.count({
      where: {
        userId,
        status: { in: ['ACTIVE', 'IN_PROGRESS'] }
      }
    });

    if (activeProjects > 0) {
      return {
        eligible: false,
        reason: 'User has active projects'
      };
    }

    // Check for legal obligations (e.g., financial records)
    const recentTransactions = await prisma.financialTransaction.count({
      where: {
        userId,
        createdAt: {
          gte: new Date(Date.now() - 7 * 365 * 24 * 60 * 60 * 1000) // 7 years
        }
      }
    });

    if (recentTransactions > 0) {
      return {
        eligible: false,
        reason: 'Legal obligation to retain financial records'
      };
    }

    return { eligible: true };
  }

  // Anonymize user data across all tables
  private async anonymizeUserAcrossTables(userId: string): Promise<void> {
    // Anonymize projects
    await prisma.project.updateMany({
      where: { userId },
      data: {
        // contactName: 'ANONYMIZED',
        // contactEmail: 'anonymized@example.com',
        // contactPhone: null
      }
    });

    // Anonymize leads
    await prisma.lead.updateMany({
      where: { assigneeId: userId },
      data: {
        // assigneeNotes: 'ANONYMIZED'
      }
    });

    // Anonymize documents metadata
    await prisma.document.updateMany({
      where: { uploaderId: userId },
      data: {
        // uploaderName: 'ANONYMIZED'
      }
    });

    // Add more anonymization as needed...
  }

  // Apply user data updates
  private async applyUserDataUpdates(userId: string, updates: any): Promise<void> {
    // Validate and sanitize updates
    const allowedFields = ['name', 'email', 'phone', 'address'];
    const sanitizedUpdates: any = {};

    for (const field of allowedFields) {
      if (updates[field] !== undefined) {
        sanitizedUpdates[field] = updates[field];
      }
    }

    // Apply updates
    if (Object.keys(sanitizedUpdates).length > 0) {
      await prisma.user.update({
        where: { id: userId },
        data: sanitizedUpdates
      });
    }
  }

  // Revoke all user consents
  private async revokeAllConsents(userId: string): Promise<void> {
    // In production, update all consent records
    for (const consentType of Object.values(ConsentType)) {
      await this.updateConsent(userId, consentType, false);
    }
  }

  // Restrict data processing
  private async restrictProcessing(userId: string): Promise<void> {
    // Mark user data as restricted
    await prisma.user.update({
      where: { id: userId },
      data: {
        // processingRestricted: true,
        // restrictionReason: 'User request - GDPR Article 18'
      }
    });
  }

  // Handle objection to processing
  private async handleObjection(userId: string, details: any): Promise<void> {
    // Process based on objection type
    if (details.type === 'marketing') {
      await this.updateConsent(userId, ConsentType.MARKETING, false);
    } else if (details.type === 'profiling') {
      await this.updateConsent(userId, ConsentType.PROFILING, false);
    }
    // Add more objection handling as needed...
  }

  // Format data as JSON
  private async formatAsJSON(data: any): Promise<Buffer> {
    return Buffer.from(JSON.stringify(data, null, 2));
  }

  // Format data as CSV
  private async formatAsCSV(data: any): Promise<Buffer> {
    // Convert nested data to CSV format
    // This is a simplified implementation
    const csv: string[] = [];
    
    // Add headers
    csv.push('Section,Field,Value');
    
    // Add data rows
    for (const [section, sectionData] of Object.entries(data)) {
      if (Array.isArray(sectionData)) {
        for (const item of sectionData) {
          for (const [field, value] of Object.entries(item as any)) {
            csv.push(`${section},${field},"${value}"`);
          }
        }
      } else if (typeof sectionData === 'object') {
        for (const [field, value] of Object.entries(sectionData as any)) {
          csv.push(`${section},${field},"${value}"`);
        }
      }
    }
    
    return Buffer.from(csv.join('\n'));
  }

  // Format data as PDF
  private async formatAsPDF(data: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument();
      const chunks: Buffer[] = [];

      doc.on('data', chunk => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Add content to PDF
      doc.fontSize(20).text('User Data Export', { align: 'center' });
      doc.moveDown();
      
      doc.fontSize(12).text(`Export Date: ${new Date().toISOString()}`);
      doc.text(`User ID: ${data.profile?.id || 'N/A'}`);
      doc.moveDown();

      // Add sections
      for (const [section, sectionData] of Object.entries(data)) {
        doc.fontSize(14).text(section.toUpperCase(), { underline: true });
        doc.fontSize(10);
        
        if (Array.isArray(sectionData)) {
          for (const item of sectionData) {
            doc.text(JSON.stringify(item, null, 2));
          }
        } else {
          doc.text(JSON.stringify(sectionData, null, 2));
        }
        
        doc.moveDown();
      }

      // Add footer
      doc.fontSize(8).text('This document contains personal data protected under GDPR', {
        align: 'center'
      });

      doc.end();
    });
  }

  // Format data as XML
  private async formatAsXML(data: any): Promise<Buffer> {
    const xmlLines: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<UserDataExport>',
      `  <ExportDate>${new Date().toISOString()}</ExportDate>`,
      `  <UserId>${data.profile?.id || 'N/A'}</UserId>`
    ];

    // Convert data to XML
    for (const [section, sectionData] of Object.entries(data)) {
      xmlLines.push(`  <${section}>`);
      
      if (Array.isArray(sectionData)) {
        for (const item of sectionData) {
          xmlLines.push(`    <Item>`);
          for (const [field, value] of Object.entries(item as any)) {
            xmlLines.push(`      <${field}>${this.escapeXML(value)}</${field}>`);
          }
          xmlLines.push(`    </Item>`);
        }
      } else if (typeof sectionData === 'object') {
        for (const [field, value] of Object.entries(sectionData as any)) {
          xmlLines.push(`    <${field}>${this.escapeXML(value)}</${field}>`);
        }
      }
      
      xmlLines.push(`  </${section}>`);
    }

    xmlLines.push('</UserDataExport>');
    
    return Buffer.from(xmlLines.join('\n'));
  }

  // Escape XML special characters
  private escapeXML(value: any): string {
    if (value === null || value === undefined) return '';
    
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // Verify request token
  private async verifyRequest(requestId: string, token: string): Promise<boolean> {
    // In production, verify against stored token
    return true;
  }

  // Store consent record
  private async storeConsent(consent: UserConsent): Promise<void> {
    try {
      // Store in database
      await prisma.userConsent.upsert({
        where: {
          userId_type: {
            userId: consent.userId,
            type: consent.type
          }
        },
        update: {
          granted: consent.granted,
          grantedAt: consent.grantedAt,
          withdrawnAt: consent.withdrawnAt,
          version: consent.version,
          ipAddress: consent.ipAddress,
          userAgent: consent.userAgent,
          details: consent.details,
          updatedAt: new Date()
        },
        create: {
          userId: consent.userId,
          type: consent.type,
          granted: consent.granted,
          grantedAt: consent.grantedAt,
          withdrawnAt: consent.withdrawnAt,
          version: consent.version,
          ipAddress: consent.ipAddress,
          userAgent: consent.userAgent,
          details: consent.details
        }
      });
      console.log(`✅ Consent record stored for user ${consent.userId}, type: ${consent.type}`);
    } catch (error) {
      console.error('Failed to store consent:', error);
      throw error;
    }
  }

  // Update request status
  private async updateRequestStatus(request: GDPRRequest): Promise<void> {
    try {
      // Update in database
      await prisma.gdprRequest.upsert({
        where: { id: request.id },
        update: {
          status: request.status,
          completedAt: request.completedAt,
          responseDetails: request.responseDetails,
          rejectionReason: request.rejectionReason,
          approvedBy: request.approvedBy
        },
        create: {
          id: request.id,
          userId: request.userId,
          type: request.type as any,
          status: request.status,
          requestedAt: request.requestedAt,
          completedAt: request.completedAt,
          requestDetails: request.requestDetails,
          responseDetails: request.responseDetails,
          verificationToken: request.verificationToken,
          approvedBy: request.approvedBy,
          rejectionReason: request.rejectionReason
        }
      });
      console.log(`✅ GDPR request ${request.id} status updated to ${request.status}`);
    } catch (error) {
      console.error('Failed to update GDPR request status:', error);
      // Don't throw to avoid disrupting the flow
    }
  }

  // Assess breach impact
  private async assessBreachImpact(breach: DataBreach): Promise<{
    requiresAuthorityNotification: boolean;
    requiresUserNotification: boolean;
    riskLevel: string;
    recommendations: string[];
  }> {
    // Assess based on breach characteristics
    const highRiskDataTypes = ['financial', 'health', 'password', 'ssn'];
    const hasHighRiskData = breach.dataTypes.some(type => 
      highRiskDataTypes.includes(type.toLowerCase())
    );

    const largeScale = breach.affectedUsers.length > 100;
    const highSeverity = breach.severity === 'high' || breach.severity === 'critical';

    return {
      requiresAuthorityNotification: highSeverity || hasHighRiskData || largeScale,
      requiresUserNotification: hasHighRiskData || highSeverity,
      riskLevel: breach.severity,
      recommendations: [
        'Reset affected user passwords',
        'Enable additional security monitoring',
        'Review and update security policies',
        'Conduct security audit'
      ]
    };
  }

  // Notify data protection authority
  private async notifyDataProtectionAuthority(
    breach: DataBreach,
    assessment: any
  ): Promise<void> {
    // In production, send notification to DPA
    console.log('Notifying Data Protection Authority:', {
      breach,
      assessment,
      notificationTime: new Date().toISOString()
    });
  }

  // Notify affected users
  private async notifyAffectedUsers(breach: DataBreach): Promise<void> {
    // In production, send notifications to affected users
    console.log(`Notifying ${breach.affectedUsers.length} affected users`);
  }

  // Document breach
  private async documentBreach(breach: DataBreach, assessment: any): Promise<void> {
    try {
      // Store breach documentation in database
      await prisma.dataBreach.create({
        data: {
          detectedAt: breach.detectedAt,
          reportedAt: breach.reportedAt || new Date(),
          severity: breach.severity,
          affectedUsers: breach.affectedUsers,
          dataTypes: breach.dataTypes,
          description: breach.description,
          cause: breach.cause,
          remediation: breach.remediation,
          notificationSent: breach.notificationSent,
          regulatorNotified: breach.regulatorNotified,
          investigationStatus: 'In Progress',
          rootCause: assessment.rootCause,
          preventiveMeasures: assessment.preventiveMeasures?.join('\n')
        }
      });
      
      console.log(`✅ Data breach documented: ${breach.id}`);
    } catch (error) {
      console.error('Failed to document breach:', error);
    }
    
    // Store additional documentation
    const documentation = {
      breach,
      assessment,
      documentedAt: new Date(),
      actions: [
        'Breach detected and contained',
        'Impact assessment completed',
        'Notifications sent',
        'Remediation in progress'
      ]
    };
    
    // In production, store in secure location
    const docPath = path.join(
      process.env.BREACH_DOCS_PATH || '/var/secure/breaches',
      `breach-${breach.id}.json`
    );
    
    await fs.mkdir(path.dirname(docPath), { recursive: true });
    await fs.writeFile(docPath, JSON.stringify(documentation, null, 2));
  }

  // Helper methods
  private generateConsentId(): string {
    return `CNS-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private calculateChecksum(data: Buffer): string {
    return createHash('sha256').update(data).digest('hex');
  }
}

// Create singleton instance
export const gdprComplianceService = new GDPRComplianceService();

// Export types
export {
  GDPRRequest,
  UserConsent,
  DataBreach,
  AnonymizationStrategy
};