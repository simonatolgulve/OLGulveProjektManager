import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SecurityIncident } from '../entities/security-incident.entity';
import { NotificationService } from './notification.service';

export enum BreachSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export interface BreachDetails {
  type: string;
  impactedUsers: number;
  dataTypesExposed: string[];
  rootCause?: string;
}

@Injectable()
export class BreachService {
  private readonly logger = new Logger(BreachService.name);

  constructor(
    @InjectRepository(SecurityIncident)
    private securityIncidentRepository: Repository<SecurityIncident>,
    private notificationService: NotificationService
  ) {}

  /**
   * Record a security breach
   * @param severity Breach severity
   * @param details Breach details
   */
  async recordBreach(
    severity: BreachSeverity, 
    details: BreachDetails
  ): Promise<SecurityIncident> {
    const incident = this.securityIncidentRepository.create({
      severity,
      type: details.type,
      impactedUsers: details.impactedUsers,
      dataTypesExposed: details.dataTypesExposed,
      rootCause: details.rootCause,
      detectedAt: new Date()
    });

    const savedIncident = await this.securityIncidentRepository.save(incident);
    
    // Trigger 72-hour notification process
    await this.initBreachNotificationProtocol(savedIncident);

    return savedIncident;
  }

  /**
   * Initiate 72-hour breach notification protocol
   * @param incident Security incident
   */
  private async initBreachNotificationProtocol(incident: SecurityIncident) {
    try {
      // Notify Data Protection Officer (DPO)
      await this.notificationService.sendDPOAlert(incident);

      // Assess breach impact
      const impactAssessment = this.assessBreachImpact(incident);

      // Prepare notification templates based on severity
      const notificationTemplate = this.getNotificationTemplate(incident.severity);

      // Notify affected users
      if (incident.impactedUsers > 0) {
        await this.notificationService.notifyAffectedUsers(
          incident.impactedUsers, 
          notificationTemplate
        );
      }

      // Update incident with notification details
      incident.notificationSentAt = new Date();
      await this.securityIncidentRepository.save(incident);

      this.logger.log(`Breach notification protocol completed for incident ${incident.id}`);
    } catch (error) {
      this.logger.error(`Breach notification failed: ${error.message}`);
      // Consider implementing retry mechanism or manual escalation
    }
  }

  /**
   * Assess breach impact
   * @param incident Security incident
   * @returns Impact assessment details
   */
  private assessBreachImpact(incident: SecurityIncident): object {
    const riskFactors = {
      personalData: incident.dataTypesExposed.includes('personal'),
      sensitiveData: incident.dataTypesExposed.includes('sensitive'),
      financialData: incident.dataTypesExposed.includes('financial')
    };

    return {
      potentialHarm: this.calculatePotentialHarm(riskFactors),
      recommendedActions: this.getRecommendedActions(incident.severity)
    };
  }

  /**
   * Calculate potential harm based on exposed data types
   * @param riskFactors Risk factors of the breach
   */
  private calculatePotentialHarm(riskFactors: object): string {
    // Implement complex risk assessment logic
    if (riskFactors['sensitiveData'] || riskFactors['financialData']) {
      return 'HIGH';
    }
    if (riskFactors['personalData']) {
      return 'MEDIUM';
    }
    return 'LOW';
  }

  /**
   * Get recommended actions based on breach severity
   * @param severity Breach severity
   */
  private getRecommendedActions(severity: BreachSeverity): string[] {
    const actions = {
      [BreachSeverity.LOW]: [
        'Monitor systems',
        'Document incident'
      ],
      [BreachSeverity.MEDIUM]: [
        'Contain breach',
        'Notify affected users',
        'Conduct internal investigation'
      ],
      [BreachSeverity.HIGH]: [
        'Immediate system isolation',
        'Engage cybersecurity experts',
        'Prepare legal documentation',
        'Comprehensive user notification'
      ],
      [BreachSeverity.CRITICAL]: [
        'Full system shutdown',
        'Forensic investigation',
        'External regulatory reporting',
        'Comprehensive user compensation plan'
      ]
    };

    return actions[severity] || [];
  }

  /**
   * Generate notification template based on severity
   * @param severity Breach severity
   */
  private getNotificationTemplate(severity: BreachSeverity): string {
    const templates = {
      [BreachSeverity.LOW]: 'Minor security update',
      [BreachSeverity.MEDIUM]: 'Security incident notification',
      [BreachSeverity.HIGH]: 'Urgent: Potential data exposure',
      [BreachSeverity.CRITICAL]: 'Critical security breach - immediate action required'
    };

    return templates[severity] || 'Security notification';
  }
}