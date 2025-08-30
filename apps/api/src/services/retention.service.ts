import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { User } from '../entities/user.entity';
import { AuditLog } from '../entities/audit-log.entity';

export interface RetentionPolicy {
  entityName: string;
  retentionPeriod: number; // in days
  deletionStrategy: 'delete' | 'anonymize';
}

@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  private policies: RetentionPolicy[] = [
    {
      entityName: 'User',
      retentionPeriod: 365, // 1 year for inactive users
      deletionStrategy: 'anonymize'
    },
    {
      entityName: 'AuditLog',
      retentionPeriod: 2555, // 7 years for financial records
      deletionStrategy: 'delete'
    },
    {
      entityName: 'Transaction',
      retentionPeriod: 2555, // 7 years for financial records
      deletionStrategy: 'delete'
    }
  ];

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(AuditLog)
    private auditLogRepository: Repository<AuditLog>
  ) {}

  /**
   * Scheduled job to enforce data retention policies
   */
  @Cron(CronExpression.EVERY_WEEK)
  async enforceRetentionPolicies() {
    this.logger.log('Starting data retention policy enforcement');

    for (const policy of this.policies) {
      switch (policy.entityName) {
        case 'User':
          await this.processUserRetention(policy);
          break;
        case 'AuditLog':
          await this.processAuditLogRetention(policy);
          break;
        case 'Transaction':
          await this.processTransactionRetention(policy);
          break;
      }
    }

    this.logger.log('Completed data retention policy enforcement');
  }

  /**
   * Process user retention policy
   * @param policy Retention policy for users
   */
  private async processUserRetention(policy: RetentionPolicy) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - policy.retentionPeriod);

    const inactiveUsers = await this.userRepository.find({
      where: { 
        lastLogin: LessThan(cutoffDate),
        isActive: false
      }
    });

    for (const user of inactiveUsers) {
      if (policy.deletionStrategy === 'anonymize') {
        user.name = 'Deleted User';
        user.email = `deleted-${user.id}@anonymized.local`;
        user.isActive = false;
        await this.userRepository.save(user);
      } else {
        await this.userRepository.remove(user);
      }
    }

    this.logger.log(`Processed ${inactiveUsers.length} users for retention`);
  }

  /**
   * Process audit log retention policy
   * @param policy Retention policy for audit logs
   */
  private async processAuditLogRetention(policy: RetentionPolicy) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - policy.retentionPeriod);

    const result = await this.auditLogRepository.delete({
      timestamp: LessThan(cutoffDate)
    });

    this.logger.log(`Deleted ${result.affected} audit logs beyond retention period`);
  }

  /**
   * Process transaction retention policy
   * @param policy Retention policy for transactions
   */
  private async processTransactionRetention(policy: RetentionPolicy) {
    // Implement similar logic as audit logs, adapted to your Transaction entity
    // This is a placeholder and should be customized based on your specific Transaction model
  }

  /**
   * Get current retention policies
   */
  getRetentionPolicies(): RetentionPolicy[] {
    return this.policies;
  }

  /**
   * Update retention policy for a specific entity
   * @param entityName Name of the entity
   * @param newPolicy New retention policy
   */
  updateRetentionPolicy(entityName: string, newPolicy: Partial<RetentionPolicy>) {
    const policyIndex = this.policies.findIndex(p => p.entityName === entityName);
    
    if (policyIndex !== -1) {
      this.policies[policyIndex] = { ...this.policies[policyIndex], ...newPolicy };
    } else {
      throw new Error(`No retention policy found for ${entityName}`);
    }
  }
}