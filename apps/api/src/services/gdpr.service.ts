import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { DataExport } from '../entities/data-export.entity';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface DataSubjectRequest {
  userId: string;
  requestType: 'access' | 'rectification' | 'erasure' | 'portability' | 'object';
  details?: any;
}

@Injectable()
export class GDPRService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(DataExport)
    private dataExportRepository: Repository<DataExport>
  ) {}

  /**
   * Handle data subject access request
   * @param request Data subject request details
   * @returns Exported user data
   */
  async accessData(request: DataSubjectRequest): Promise<DataExport> {
    const user = await this.userRepository.findOne({ 
      where: { id: request.userId },
      relations: ['profile', 'preferences', 'transactions'] 
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const exportData = {
      userId: user.id,
      personalInfo: {
        name: user.name,
        email: user.email,
        // Add other non-sensitive personal details
      },
      profile: user.profile,
      preferences: user.preferences,
      // Sanitize sensitive data before export
      transactions: user.transactions.map(t => ({
        id: t.id,
        amount: t.amount,
        timestamp: t.timestamp
      }))
    };

    const exportRecord = this.dataExportRepository.create({
      user,
      exportType: 'access_request',
      exportedAt: new Date(),
      exportData: JSON.stringify(exportData)
    });

    return this.dataExportRepository.save(exportRecord);
  }

  /**
   * Rectify user data
   * @param request Data subject request details
   */
  async rectifyData(request: DataSubjectRequest): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id: request.userId } });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Safely update user data based on request details
    if (request.details.name) user.name = request.details.name;
    if (request.details.email) user.email = request.details.email;

    return this.userRepository.save(user);
  }

  /**
   * Erase user data (right to be forgotten)
   * @param request Data subject request details
   */
  async eraseData(request: DataSubjectRequest): Promise<void> {
    const user = await this.userRepository.findOne({ 
      where: { id: request.userId },
      relations: ['profile', 'preferences', 'transactions'] 
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Soft delete or anonymize user data
    user.name = 'Deleted User';
    user.email = this.generateAnonymizedEmail(user.id);
    user.profile = null;
    user.preferences = null;

    await this.userRepository.save(user);
    await this.userRepository.softDelete(user.id);
  }

  /**
   * Generate portable data export
   * @param request Data subject request details
   * @returns Path to exported data file
   */
  async exportPortableData(request: DataSubjectRequest): Promise<string> {
    const exportRecord = await this.accessData(request);
    const exportDir = path.join(process.cwd(), 'data-exports');
    
    // Ensure export directory exists
    if (!fs.existsSync(exportDir)) {
      fs.mkdirSync(exportDir);
    }

    const exportFilePath = path.join(exportDir, `user-data-${request.userId}.json`);
    fs.writeFileSync(exportFilePath, exportRecord.exportData);

    return exportFilePath;
  }

  /**
   * Object to processing
   * @param request Data subject request details
   */
  async objectToProcessing(request: DataSubjectRequest): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: request.userId } });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Mark user as objecting to processing
    user.processingConsent = false;

    await this.userRepository.save(user);
  }

  /**
   * Generate anonymized email
   * @param userId User identifier
   * @returns Anonymized email
   */
  private generateAnonymizedEmail(userId: string): string {
    const hash = crypto.createHash('sha256').update(userId).digest('hex');
    return `deleted-user-${hash.substring(0, 10)}@anonymized.local`;
  }
}