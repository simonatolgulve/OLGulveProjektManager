import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../entities/audit-log.entity';
import { User } from '../entities/user.entity';

export enum AuditEventType {
  DATA_ACCESS = 'data_access',
  DATA_MODIFICATION = 'data_modification',
  CONSENT_CHANGE = 'consent_change',
  DATA_EXPORT = 'data_export',
  LOGIN = 'login',
  LOGOUT = 'logout'
}

export interface AuditLogDetails {
  userId?: string;
  eventType: AuditEventType;
  entityType?: string;
  entityId?: string;
  description?: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private auditLogRepository: Repository<AuditLog>,
    @InjectRepository(User)
    private userRepository: Repository<User>
  ) {}

  /**
   * Log an audit event
   * @param details Audit log details
   */
  async logEvent(details: AuditLogDetails): Promise<AuditLog> {
    try {
      let user = null;
      if (details.userId) {
        user = await this.userRepository.findOne({ where: { id: details.userId } });
      }

      const auditLog = this.auditLogRepository.create({
        user,
        eventType: details.eventType,
        entityType: details.entityType,
        entityId: details.entityId,
        description: details.description,
        metadata: JSON.stringify(details.metadata || {}),
        timestamp: new Date()
      });

      return await this.auditLogRepository.save(auditLog);
    } catch (error) {
      this.logger.error(`Audit logging failed: ${error.message}`);
      return null;
    }
  }

  /**
   * Log data access event
   * @param userId User performing the access
   * @param entityType Type of entity accessed
   * @param entityId ID of the entity accessed
   */
  async logDataAccess(
    userId: string, 
    entityType: string, 
    entityId: string
  ): Promise<AuditLog> {
    return this.logEvent({
      userId,
      eventType: AuditEventType.DATA_ACCESS,
      entityType,
      entityId,
      description: `Accessed ${entityType} with ID ${entityId}`
    });
  }

  /**
   * Log data modification event
   * @param userId User performing the modification
   * @param entityType Type of entity modified
   * @param entityId ID of the entity modified
   * @param changes Changes made to the entity
   */
  async logDataModification(
    userId: string, 
    entityType: string, 
    entityId: string, 
    changes: Record<string, any>
  ): Promise<AuditLog> {
    return this.logEvent({
      userId,
      eventType: AuditEventType.DATA_MODIFICATION,
      entityType,
      entityId,
      description: `Modified ${entityType} with ID ${entityId}`,
      metadata: { changes }
    });
  }

  /**
   * Log consent change event
   * @param userId User changing consent
   * @param consentType Type of consent
   * @param granted Whether consent was granted or revoked
   */
  async logConsentChange(
    userId: string, 
    consentType: string, 
    granted: boolean
  ): Promise<AuditLog> {
    return this.logEvent({
      userId,
      eventType: AuditEventType.CONSENT_CHANGE,
      description: `Consent ${granted ? 'granted' : 'revoked'} for ${consentType}`,
      metadata: { consentType, granted }
    });
  }

  /**
   * Log data export event
   * @param userId User performing export
   * @param exportType Type of export
   * @param exportedData Exported data details
   */
  async logDataExport(
    userId: string, 
    exportType: string, 
    exportedData: Record<string, any>
  ): Promise<AuditLog> {
    return this.logEvent({
      userId,
      eventType: AuditEventType.DATA_EXPORT,
      description: `Exported ${exportType} data`,
      metadata: { exportType, exportedEntities: Object.keys(exportedData) }
    });
  }

  /**
   * Retrieve audit logs with optional filters
   * @param filters Optional filters for retrieving audit logs
   */
  async getAuditLogs(filters: Partial<AuditLog> = {}): Promise<AuditLog[]> {
    return this.auditLogRepository.find({
      where: filters,
      order: { timestamp: 'DESC' },
      take: 1000 // Limit to prevent overwhelming results
    });
  }
}