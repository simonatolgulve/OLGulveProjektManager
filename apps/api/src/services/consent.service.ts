import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConsentRecord } from '../entities/consent-record.entity';
import { User } from '../entities/user.entity';

export enum ConsentType {
  MARKETING = 'marketing',
  ANALYTICS = 'analytics',
  NECESSARY = 'necessary'
}

@Injectable()
export class ConsentService {
  constructor(
    @InjectRepository(ConsentRecord)
    private consentRecordRepository: Repository<ConsentRecord>,
    @InjectRepository(User)
    private userRepository: Repository<User>
  ) {}

  /**
   * Record user consent
   * @param userId User identifier
   * @param consentType Type of consent
   * @param granted Whether consent is granted
   * @param ipAddress User's IP address
   * @param userAgent User's user agent
   */
  async grantConsent(
    userId: string, 
    consentType: ConsentType, 
    granted: boolean, 
    ipAddress: string, 
    userAgent: string
  ): Promise<ConsentRecord> {
    const user = await this.userRepository.findOneOrFail({ where: { id: userId } });

    const consentRecord = this.consentRecordRepository.create({
      user,
      consentType,
      granted,
      version: this.generateConsentVersion(),
      ipAddress,
      userAgent,
      createdAt: new Date(),
      expiresAt: this.calculateExpirationDate()
    });

    return this.consentRecordRepository.save(consentRecord);
  }

  /**
   * Withdraw consent for a specific type
   * @param userId User identifier
   * @param consentType Type of consent to withdraw
   */
  async withdrawConsent(userId: string, consentType: ConsentType): Promise<void> {
    await this.consentRecordRepository.update(
      { user: { id: userId }, consentType },
      { granted: false, revokedAt: new Date() }
    );
  }

  /**
   * Check if user has granted a specific consent
   * @param userId User identifier
   * @param consentType Type of consent
   */
  async hasConsent(userId: string, consentType: ConsentType): Promise<boolean> {
    const latestConsent = await this.consentRecordRepository.findOne({
      where: { 
        user: { id: userId }, 
        consentType,
        granted: true 
      },
      order: { createdAt: 'DESC' }
    });

    return !!latestConsent && !this.isConsentExpired(latestConsent);
  }

  /**
   * Generate a unique consent version
   */
  private generateConsentVersion(): string {
    return `v${new Date().getTime()}`;
  }

  /**
   * Calculate consent expiration date
   */
  private calculateExpirationDate(): Date {
    const expirationDate = new Date();
    expirationDate.setFullYear(expirationDate.getFullYear() + 1); // 1-year consent validity
    return expirationDate;
  }

  /**
   * Check if consent is expired
   * @param consentRecord Consent record to check
   */
  private isConsentExpired(consentRecord: ConsentRecord): boolean {
    return consentRecord.expiresAt < new Date();
  }
}