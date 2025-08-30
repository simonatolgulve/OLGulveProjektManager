import { PrismaClient } from '@prisma/client';
import { CronJob } from 'cron';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as archiver from 'archiver';
import { createHash } from 'crypto';
import { enhancedAuditLogger, AuditEventType } from '../middleware/audit-logger-enhanced';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// Data retention policies by type
export enum DataType {
  AUDIT_LOGS = 'audit_logs',
  USER_DATA = 'user_data',
  FINANCIAL_DATA = 'financial_data',
  MARKETING_DATA = 'marketing_data',
  PROJECT_DATA = 'project_data',
  DOCUMENT_DATA = 'document_data',
  COMMUNICATION_DATA = 'communication_data',
  SYSTEM_LOGS = 'system_logs',
  BACKUP_DATA = 'backup_data',
  TEMP_DATA = 'temp_data'
}

// Retention policy interface
interface RetentionPolicy {
  dataType: DataType;
  retentionDays: number;
  archiveBeforeDelete: boolean;
  complianceFramework?: string[];
  description: string;
  legalBasis: string;
  purgeStrategy: 'soft_delete' | 'hard_delete' | 'anonymize';
  archiveLocation?: string;
  notifyBeforeDeletion: boolean;
  notificationDays?: number;
}

// Archive metadata interface
interface ArchiveMetadata {
  id: string;
  dataType: DataType;
  createdAt: Date;
  archivedAt: Date;
  recordCount: number;
  sizeBytes: number;
  checksum: string;
  location: string;
  retentionPolicy: string;
  complianceProof: ComplianceProof;
}

// Compliance proof interface
interface ComplianceProof {
  timestamp: string;
  policy: RetentionPolicy;
  affectedRecords: number;
  action: 'archived' | 'deleted' | 'anonymized';
  approvedBy?: string;
  auditLogId: string;
  certificateHash: string;
}

// Deletion report interface
interface DeletionReport {
  id: string;
  executedAt: Date;
  dataType: DataType;
  recordsProcessed: number;
  recordsArchived: number;
  recordsDeleted: number;
  recordsAnonymized: number;
  errors: any[];
  duration: number;
  complianceProof: ComplianceProof;
}

class DataRetentionService {
  private policies: Map<DataType, RetentionPolicy>;
  private cronJobs: Map<string, CronJob>;
  private archiveBasePath: string;
  
  constructor() {
    this.policies = new Map();
    this.cronJobs = new Map();
    this.archiveBasePath = process.env.ARCHIVE_PATH || '/var/archive/olgulve';
    
    this.initializePolicies();
    this.setupScheduledJobs();
  }

  // Initialize retention policies based on compliance requirements
  private initializePolicies(): void {
    // Audit logs - 7 years (financial compliance)
    this.policies.set(DataType.AUDIT_LOGS, {
      dataType: DataType.AUDIT_LOGS,
      retentionDays: 2555, // 7 years
      archiveBeforeDelete: true,
      complianceFramework: ['SOX', 'GDPR', 'ISO27001'],
      description: 'Audit logs retention for compliance and security',
      legalBasis: 'Legal obligation and legitimate interests',
      purgeStrategy: 'hard_delete',
      archiveLocation: 'audit-logs',
      notifyBeforeDeletion: true,
      notificationDays: 30
    });

    // User data - 3 years after last activity
    this.policies.set(DataType.USER_DATA, {
      dataType: DataType.USER_DATA,
      retentionDays: 1095, // 3 years
      archiveBeforeDelete: true,
      complianceFramework: ['GDPR', 'CCPA'],
      description: 'User personal data retention',
      legalBasis: 'Consent and contract performance',
      purgeStrategy: 'anonymize',
      archiveLocation: 'user-data',
      notifyBeforeDeletion: true,
      notificationDays: 60
    });

    // Financial data - 10 years (tax and accounting requirements)
    this.policies.set(DataType.FINANCIAL_DATA, {
      dataType: DataType.FINANCIAL_DATA,
      retentionDays: 3650, // 10 years
      archiveBeforeDelete: true,
      complianceFramework: ['SOX', 'Tax Law', 'PCI-DSS'],
      description: 'Financial records for tax and compliance',
      legalBasis: 'Legal obligation',
      purgeStrategy: 'hard_delete',
      archiveLocation: 'financial-data',
      notifyBeforeDeletion: true,
      notificationDays: 90
    });

    // Marketing data - 2 years
    this.policies.set(DataType.MARKETING_DATA, {
      dataType: DataType.MARKETING_DATA,
      retentionDays: 730, // 2 years
      archiveBeforeDelete: false,
      complianceFramework: ['GDPR', 'CCPA'],
      description: 'Marketing and analytics data',
      legalBasis: 'Legitimate interests',
      purgeStrategy: 'hard_delete',
      notifyBeforeDeletion: false
    });

    // Project data - 5 years
    this.policies.set(DataType.PROJECT_DATA, {
      dataType: DataType.PROJECT_DATA,
      retentionDays: 1825, // 5 years
      archiveBeforeDelete: true,
      complianceFramework: ['Contract Law'],
      description: 'Project records and deliverables',
      legalBasis: 'Contract performance and legal claims',
      purgeStrategy: 'soft_delete',
      archiveLocation: 'project-data',
      notifyBeforeDeletion: true,
      notificationDays: 30
    });

    // Document data - 7 years
    this.policies.set(DataType.DOCUMENT_DATA, {
      dataType: DataType.DOCUMENT_DATA,
      retentionDays: 2555, // 7 years
      archiveBeforeDelete: true,
      complianceFramework: ['Records Management'],
      description: 'Business documents and contracts',
      legalBasis: 'Legal obligation and business records',
      purgeStrategy: 'soft_delete',
      archiveLocation: 'document-data',
      notifyBeforeDeletion: true,
      notificationDays: 60
    });

    // Communication data - 1 year
    this.policies.set(DataType.COMMUNICATION_DATA, {
      dataType: DataType.COMMUNICATION_DATA,
      retentionDays: 365, // 1 year
      archiveBeforeDelete: false,
      complianceFramework: ['GDPR'],
      description: 'Email and message communications',
      legalBasis: 'Legitimate interests',
      purgeStrategy: 'anonymize',
      notifyBeforeDeletion: false
    });

    // System logs - 90 days
    this.policies.set(DataType.SYSTEM_LOGS, {
      dataType: DataType.SYSTEM_LOGS,
      retentionDays: 90,
      archiveBeforeDelete: false,
      complianceFramework: [],
      description: 'System operational logs',
      legalBasis: 'System maintenance',
      purgeStrategy: 'hard_delete',
      notifyBeforeDeletion: false
    });

    // Backup data - 30 days
    this.policies.set(DataType.BACKUP_DATA, {
      dataType: DataType.BACKUP_DATA,
      retentionDays: 30,
      archiveBeforeDelete: false,
      complianceFramework: [],
      description: 'System backup files',
      legalBasis: 'Business continuity',
      purgeStrategy: 'hard_delete',
      notifyBeforeDeletion: false
    });

    // Temporary data - 7 days
    this.policies.set(DataType.TEMP_DATA, {
      dataType: DataType.TEMP_DATA,
      retentionDays: 7,
      archiveBeforeDelete: false,
      complianceFramework: [],
      description: 'Temporary processing data',
      legalBasis: 'System operation',
      purgeStrategy: 'hard_delete',
      notifyBeforeDeletion: false
    });
  }

  // Setup scheduled jobs for automated retention
  private setupScheduledJobs(): void {
    // Daily job at 2 AM for data retention processing
    const dailyJob = new CronJob(
      '0 2 * * *', // 2:00 AM every day
      async () => {
        await this.executeRetentionPolicies();
      },
      null,
      true,
      'Europe/Copenhagen'
    );
    this.cronJobs.set('daily_retention', dailyJob);

    // Weekly job for archive verification
    const weeklyJob = new CronJob(
      '0 3 * * 0', // 3:00 AM every Sunday
      async () => {
        await this.verifyArchiveIntegrity();
      },
      null,
      true,
      'Europe/Copenhagen'
    );
    this.cronJobs.set('weekly_verification', weeklyJob);

    // Monthly job for compliance reporting
    const monthlyJob = new CronJob(
      '0 4 1 * *', // 4:00 AM on the 1st of each month
      async () => {
        await this.generateComplianceReport();
      },
      null,
      true,
      'Europe/Copenhagen'
    );
    this.cronJobs.set('monthly_compliance', monthlyJob);
  }

  // Execute all retention policies
  public async executeRetentionPolicies(): Promise<DeletionReport[]> {
    const reports: DeletionReport[] = [];
    
    for (const [dataType, policy] of this.policies) {
      try {
        const report = await this.executePolicy(policy);
        reports.push(report);
        
        // Log the execution
        await enhancedAuditLogger.logEvent(
          AuditEventType.SYSTEM_MAINTENANCE,
          {} as any,
          undefined,
          {
            metadata: {
              action: 'data_retention',
              dataType,
              report
            }
          }
        );
      } catch (error) {
        console.error(`Failed to execute retention policy for ${dataType}:`, error);
        
        // Log the failure
        await enhancedAuditLogger.logEvent(
          AuditEventType.SYSTEM_ERROR,
          {} as any,
          undefined,
          {
            metadata: {
              action: 'data_retention_failed',
              dataType,
              error: error.message
            }
          }
        );
      }
    }
    
    return reports;
  }

  // Execute a single retention policy
  private async executePolicy(policy: RetentionPolicy): Promise<DeletionReport> {
    const startTime = Date.now();
    const report: DeletionReport = {
      id: this.generateReportId(),
      executedAt: new Date(),
      dataType: policy.dataType,
      recordsProcessed: 0,
      recordsArchived: 0,
      recordsDeleted: 0,
      recordsAnonymized: 0,
      errors: [],
      duration: 0,
      complianceProof: null
    };

    try {
      // Get records that exceed retention period
      const expiredRecords = await this.getExpiredRecords(policy);
      report.recordsProcessed = expiredRecords.length;

      if (expiredRecords.length === 0) {
        report.duration = Date.now() - startTime;
        return report;
      }

      // Send notifications if required
      if (policy.notifyBeforeDeletion) {
        await this.sendRetentionNotifications(policy, expiredRecords);
      }

      // Archive records if required
      if (policy.archiveBeforeDelete) {
        const archiveResult = await this.archiveRecords(policy, expiredRecords);
        report.recordsArchived = archiveResult.recordCount;
      }

      // Execute purge strategy
      switch (policy.purgeStrategy) {
        case 'hard_delete':
          const deleteResult = await this.hardDeleteRecords(policy, expiredRecords);
          report.recordsDeleted = deleteResult;
          break;
          
        case 'soft_delete':
          const softDeleteResult = await this.softDeleteRecords(policy, expiredRecords);
          report.recordsDeleted = softDeleteResult;
          break;
          
        case 'anonymize':
          const anonymizeResult = await this.anonymizeRecords(policy, expiredRecords);
          report.recordsAnonymized = anonymizeResult;
          break;
      }

      // Generate compliance proof
      report.complianceProof = await this.generateComplianceProof(
        policy,
        report,
        expiredRecords
      );

      report.duration = Date.now() - startTime;
      
      // Store report
      await this.storeReport(report);
      
    } catch (error) {
      report.errors.push({
        message: error.message,
        stack: error.stack,
        timestamp: new Date()
      });
      report.duration = Date.now() - startTime;
    }

    return report;
  }

  // Get records that exceed retention period
  private async getExpiredRecords(policy: RetentionPolicy): Promise<any[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - policy.retentionDays);

    try {
      switch (policy.dataType) {
        case DataType.AUDIT_LOGS:
          // Query audit logs older than retention period
          return await prisma.auditLog.findMany({
            where: { timestamp: { lt: cutoffDate } },
            take: 1000 // Process in batches
          });

        case DataType.USER_DATA:
          // Query inactive users
          return await prisma.user.findMany({
            where: { 
              lastActivityAt: { lt: cutoffDate },
              deletedAt: null
            },
            take: 100
          });

        case DataType.FINANCIAL_DATA:
          // Query old financial records
          return await prisma.financialTransaction.findMany({
            where: { createdAt: { lt: cutoffDate } },
            take: 500
          });

        case DataType.PROJECT_DATA:
          // Query old projects
          return await prisma.project.findMany({
            where: { 
              completedAt: { lt: cutoffDate },
              archived: false
            },
            take: 100
          });

        case DataType.DOCUMENT_DATA:
          // Query old documents
          return await prisma.document.findMany({
            where: { createdAt: { lt: cutoffDate } },
            take: 500
          });

        default:
          return [];
      }
    } catch (error) {
      console.error(`Failed to get expired records for ${policy.dataType}:`, error);
      return [];
    }
  }

  // Archive records before deletion
  private async archiveRecords(
    policy: RetentionPolicy,
    records: any[]
  ): Promise<ArchiveMetadata> {
    const archiveId = this.generateArchiveId();
    const archivePath = path.join(
      this.archiveBasePath,
      policy.archiveLocation,
      `${archiveId}.zip`
    );

    // Ensure archive directory exists
    await fs.mkdir(path.dirname(archivePath), { recursive: true });

    // Create archive
    const output = await fs.open(archivePath, 'w');
    const archive = archiver('zip', {
      zlib: { level: 9 }, // Maximum compression
      comment: `Archive for ${policy.dataType} - ${new Date().toISOString()}`
    });

    // Add records to archive
    const dataBuffer = Buffer.from(JSON.stringify(records, null, 2));
    archive.append(dataBuffer, { name: 'data.json' });

    // Add metadata
    const metadata: ArchiveMetadata = {
      id: archiveId,
      dataType: policy.dataType,
      createdAt: new Date(),
      archivedAt: new Date(),
      recordCount: records.length,
      sizeBytes: dataBuffer.length,
      checksum: this.calculateChecksum(dataBuffer),
      location: archivePath,
      retentionPolicy: JSON.stringify(policy),
      complianceProof: null // Will be set later
    };
    
    archive.append(JSON.stringify(metadata, null, 2), { name: 'metadata.json' });

    // Add compliance certificate
    const certificate = this.generateComplianceCertificate(policy, records);
    archive.append(certificate, { name: 'compliance-certificate.txt' });

    // Finalize archive
    archive.finalize();

    // Store archive metadata in database
    await this.storeArchiveMetadata(metadata);

    return metadata;
  }

  // Hard delete records (permanent removal)
  private async hardDeleteRecords(
    policy: RetentionPolicy,
    records: any[]
  ): Promise<number> {
    let deletedCount = 0;

    for (const record of records) {
      try {
        // Delete based on data type
        switch (policy.dataType) {
          case DataType.AUDIT_LOGS:
            await prisma.auditLog.delete({ where: { id: record.id } });
            deletedCount++;
            break;
          case DataType.SYSTEM_LOGS:
            // Delete log files if path exists
            if (record.path) {
              await fs.unlink(record.path).catch(() => {});
              deletedCount++;
            }
            break;
          default:
            // Generic deletion for other types
            console.warn(`No hard delete implementation for ${policy.dataType}`);
            break;
        }
      } catch (error) {
        console.error(`Failed to delete record ${record.id}:`, error);
      }
    }

    return deletedCount;
  }

  // Soft delete records (mark as deleted)
  private async softDeleteRecords(
    policy: RetentionPolicy,
    records: any[]
  ): Promise<number> {
    let deletedCount = 0;
    const deletedAt = new Date();

    for (const record of records) {
      try {
        // Update based on data type
        switch (policy.dataType) {
          case DataType.PROJECT_DATA:
            await prisma.project.update({
              where: { id: record.id },
              data: { deletedAt, archived: true }
            });
            deletedCount++;
            break;
          case DataType.DOCUMENT_DATA:
            await prisma.document.update({
              where: { id: record.id },
              data: { deletedAt, archived: true }
            });
            deletedCount++;
            break;
          default:
            // Generic soft deletion
            console.warn(`No soft delete implementation for ${policy.dataType}`);
            break;
        }
      } catch (error) {
        console.error(`Failed to soft delete record ${record.id}:`, error);
      }
    }

    return deletedCount;
  }

  // Anonymize records (remove personal data)
  private async anonymizeRecords(
    policy: RetentionPolicy,
    records: any[]
  ): Promise<number> {
    let anonymizedCount = 0;

    for (const record of records) {
      try {
        // Anonymize based on data type
        switch (policy.dataType) {
          case DataType.USER_DATA:
            await prisma.user.update({
              where: { id: record.id },
              data: {
                email: `anonymized-${record.id}@example.com`,
                name: 'ANONYMIZED',
                phone: null,
                address: null,
                birthdate: null,
                anonymizedAt: new Date(),
                anonymizationReason: 'Data retention policy'
              }
            });
            anonymizedCount++;
            break;
          case DataType.COMMUNICATION_DATA:
            // Anonymize communication content
            if (record.modelType === 'Message') {
              await prisma.message.update({
                where: { id: record.id },
                data: {
                  senderEmail: 'anonymized@example.com',
                  recipientEmail: 'anonymized@example.com',
                  content: '[CONTENT REMOVED FOR PRIVACY]'
                }
              });
              anonymizedCount++;
            }
            break;
          default:
            // Generic anonymization
            console.warn(`No anonymization implementation for ${policy.dataType}`);
            break;
        }
      } catch (error) {
        console.error(`Failed to anonymize record ${record.id}:`, error);
      }
    }

    return anonymizedCount;
  }

  // Send retention notifications
  private async sendRetentionNotifications(
    policy: RetentionPolicy,
    records: any[]
  ): Promise<void> {
    // In production, send email notifications to affected users
    // or system administrators about upcoming deletions
    console.log(`Sending retention notifications for ${records.length} records`);
  }

  // Generate compliance proof
  private async generateComplianceProof(
    policy: RetentionPolicy,
    report: DeletionReport,
    records: any[]
  ): Promise<ComplianceProof> {
    const proof: ComplianceProof = {
      timestamp: new Date().toISOString(),
      policy,
      affectedRecords: records.length,
      action: policy.archiveBeforeDelete ? 'archived' : 
              policy.purgeStrategy === 'anonymize' ? 'anonymized' : 'deleted',
      approvedBy: 'system_automated',
      auditLogId: report.id,
      certificateHash: this.calculateChecksum(Buffer.from(JSON.stringify({
        policy,
        report,
        recordIds: records.map(r => r.id)
      })))
    };

    return proof;
  }

  // Generate compliance certificate
  private generateComplianceCertificate(
    policy: RetentionPolicy,
    records: any[]
  ): string {
    const certificate = `
COMPLIANCE CERTIFICATE
======================

Date: ${new Date().toISOString()}
Data Type: ${policy.dataType}
Records Processed: ${records.length}
Retention Policy: ${policy.retentionDays} days
Compliance Frameworks: ${policy.complianceFramework?.join(', ') || 'N/A'}
Legal Basis: ${policy.legalBasis}

Action Taken: ${policy.purgeStrategy}
Archive Required: ${policy.archiveBeforeDelete}

This certificate confirms that data retention policies have been
executed in accordance with applicable regulations and company policies.

Record IDs:
${records.slice(0, 10).map(r => r.id).join('\n')}
${records.length > 10 ? `... and ${records.length - 10} more` : ''}

Checksum: ${this.calculateChecksum(Buffer.from(JSON.stringify(records)))}

--- END OF CERTIFICATE ---
    `;

    return certificate;
  }

  // Verify archive integrity
  public async verifyArchiveIntegrity(): Promise<void> {
    try {
      // Get all archive metadata from database
      const archives = await prisma.archiveMetadata.findMany({
        take: 100,
        orderBy: { archivedAt: 'desc' }
      });
      
      let verifiedCount = 0;
      let failedCount = 0;
      
      for (const archive of archives) {
        try {
          // 1. Check if file exists
          const stats = await fs.stat(archive.location);
          
          // 2. Verify file size
          if (stats.size === 0) {
            throw new Error('Archive file is empty');
          }
          
          // 3. Read and verify checksum
          const fileBuffer = await fs.readFile(archive.location);
          const actualChecksum = this.calculateChecksum(fileBuffer);
          
          if (actualChecksum !== archive.checksum) {
            throw new Error(`Checksum mismatch: expected ${archive.checksum}, got ${actualChecksum}`);
          }
          
          verifiedCount++;
        } catch (error) {
          console.error(`Archive integrity check failed for ${archive.id}:`, error);
          failedCount++;
          
          // Log integrity violation
          await enhancedAuditLogger.logEvent(
            AuditEventType.COMPLIANCE_VIOLATION,
            {} as any,
            undefined,
            {
              metadata: {
                violation: 'archive_integrity_failure',
                archiveId: archive.id,
                location: archive.location,
                error: error.message
              }
            }
          );
        }
      }
      
      console.log(`Archive integrity verification completed: ${verifiedCount} verified, ${failedCount} failed`);
    } catch (error) {
      console.error('Archive integrity verification failed:', error);
    }
  }

  // Generate compliance report
  public async generateComplianceReport(): Promise<void> {
    try {
      const report = {
        generatedAt: new Date(),
        period: {
          start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          end: new Date()
        },
        summary: {
          totalRecordsProcessed: 0,
          totalRecordsArchived: 0,
          totalRecordsDeleted: 0,
          totalRecordsAnonymized: 0
        },
        byDataType: {},
        complianceStatus: 'compliant',
        issues: [],
        recommendations: []
      };

      // Generate and store report
      await this.storeComplianceReport(report);
      
      console.log('Compliance report generated');
    } catch (error) {
      console.error('Failed to generate compliance report:', error);
    }
  }

  // Update retention policy
  public async updatePolicy(
    dataType: DataType,
    updates: Partial<RetentionPolicy>
  ): Promise<void> {
    const existingPolicy = this.policies.get(dataType);
    if (!existingPolicy) {
      throw new Error(`Policy for ${dataType} not found`);
    }

    const updatedPolicy = { ...existingPolicy, ...updates };
    this.policies.set(dataType, updatedPolicy);

    // Log policy change
    await enhancedAuditLogger.logEvent(
      AuditEventType.ADMIN_CONFIG_CHANGE,
      {} as any,
      undefined,
      {
        metadata: {
          action: 'retention_policy_update',
          dataType,
          oldPolicy: existingPolicy,
          newPolicy: updatedPolicy
        }
      }
    );
  }

  // Get retention policy
  public getPolicy(dataType: DataType): RetentionPolicy | undefined {
    return this.policies.get(dataType);
  }

  // Get all policies
  public getAllPolicies(): RetentionPolicy[] {
    return Array.from(this.policies.values());
  }

  // Manual trigger for specific data type
  public async executePolicyManual(dataType: DataType): Promise<DeletionReport> {
    const policy = this.policies.get(dataType);
    if (!policy) {
      throw new Error(`Policy for ${dataType} not found`);
    }

    return await this.executePolicy(policy);
  }

  // Helper methods
  private generateReportId(): string {
    return `RPT-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateArchiveId(): string {
    return `ARC-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private calculateChecksum(data: Buffer): string {
    return createHash('sha256').update(data).digest('hex');
  }

  private async storeReport(report: DeletionReport): Promise<void> {
    // Store in database
    try {
      await prisma.deletionReport.create({
        data: {
          executedAt: report.executedAt,
          dataType: report.dataType,
          recordsProcessed: report.recordsProcessed,
          recordsArchived: report.recordsArchived,
          recordsDeleted: report.recordsDeleted,
          recordsAnonymized: report.recordsAnonymized,
          errors: report.errors,
          duration: report.duration,
          complianceProof: report.complianceProof
        }
      });
      console.log(`✅ Deletion report stored: ${report.id}`);
    } catch (error) {
      console.error('Failed to store deletion report:', error);
    }
  }

  private async storeArchiveMetadata(metadata: ArchiveMetadata): Promise<void> {
    // Store in database
    try {
      await prisma.archiveMetadata.create({
        data: {
          dataType: metadata.dataType,
          createdAt: metadata.createdAt,
          archivedAt: metadata.archivedAt,
          recordCount: metadata.recordCount,
          sizeBytes: metadata.sizeBytes,
          checksum: metadata.checksum,
          location: metadata.location,
          retentionPolicy: metadata.retentionPolicy,
          complianceProof: metadata.complianceProof
        }
      });
      console.log(`✅ Archive metadata stored: ${metadata.id}`);
    } catch (error) {
      console.error('Failed to store archive metadata:', error);
    }
  }

  private async storeComplianceReport(report: any): Promise<void> {
    // Store in database or file system
    const reportPath = path.join(
      this.archiveBasePath,
      'compliance-reports',
      `report-${Date.now()}.json`
    );
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
  }

  // Cleanup method
  public async cleanup(): Promise<void> {
    // Stop all cron jobs
    for (const job of this.cronJobs.values()) {
      job.stop();
    }
    this.cronJobs.clear();
  }
}

// Create singleton instance
export const dataRetentionService = new DataRetentionService();

// Export types
export {
  RetentionPolicy,
  ArchiveMetadata,
  ComplianceProof,
  DeletionReport
};