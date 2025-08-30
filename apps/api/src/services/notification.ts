import { EmailProvider, EmailMessage, EmailTemplate } from './email-provider';
import { SMSProvider, SMSMessage } from './sms-provider';

export interface NotificationChannel {
  email?: boolean;
  sms?: boolean;
}

export interface ContactInfo {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  [key: string]: any; // For additional template variables
}

export interface NotificationRequest {
  contact: ContactInfo;
  channels: NotificationChannel;
  emailTemplate?: EmailTemplate;
  smsTemplate?: string;
  variables?: Record<string, string>;
}

export interface NotificationResult {
  email?: {
    success: boolean;
    messageId?: string;
    previewUrl?: string;
    error?: string;
  };
  sms?: {
    success: boolean;
    messageId?: string;
    error?: string;
  };
}

export class NotificationService {
  private emailProvider: EmailProvider;
  private smsProvider: SMSProvider;

  constructor(emailProvider?: EmailProvider, smsProvider?: SMSProvider) {
    this.emailProvider = emailProvider || new EmailProvider();
    this.smsProvider = smsProvider || new SMSProvider();
  }

  async sendNotification(request: NotificationRequest): Promise<NotificationResult> {
    const result: NotificationResult = {};
    
    // Merge contact info with additional variables
    const templateVariables = {
      firstName: request.contact.firstName || '',
      lastName: request.contact.lastName || '',
      company: request.contact.company || '',
      ...request.variables
    };

    // Send email if requested and email is provided
    if (request.channels.email && request.contact.email && request.emailTemplate) {
      try {
        const emailMessage: EmailMessage = {
          to: request.contact.email,
          template: request.emailTemplate,
          variables: templateVariables
        };

        const emailResult = await this.emailProvider.sendEmail(emailMessage);
        result.email = {
          success: true,
          messageId: emailResult.messageId,
          previewUrl: (emailResult as any).previewUrl
        };
      } catch (error) {
        result.email = {
          success: false,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }

    // Send SMS if requested and phone is provided
    if (request.channels.sms && request.contact.phone && request.smsTemplate) {
      try {
        const smsMessage: SMSMessage = {
          to: SMSProvider.formatPhoneNumber(request.contact.phone),
          message: request.smsTemplate,
          variables: templateVariables
        };

        const smsResult = await this.smsProvider.sendSMS(smsMessage);
        result.sms = {
          success: smsResult.status === 'sent',
          messageId: smsResult.messageId,
          error: smsResult.error
        };
      } catch (error) {
        result.sms = {
          success: false,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }

    return result;
  }

  async sendBulkNotifications(requests: NotificationRequest[]): Promise<{
    sent: number;
    failed: number;
    results: Array<NotificationResult & { contact: ContactInfo }>;
  }> {
    const results = [];
    let sent = 0;
    let failed = 0;

    for (const request of requests) {
      try {
        const result = await this.sendNotification(request);
        results.push({ ...result, contact: request.contact });
        
        // Consider it sent if at least one channel succeeded
        const hasSuccess = (result.email?.success || result.sms?.success);
        if (hasSuccess) {
          sent++;
        } else {
          failed++;
        }
      } catch (error) {
        results.push({
          contact: request.contact,
          email: request.channels.email ? { 
            success: false, 
            error: error instanceof Error ? error.message : String(error) 
          } : undefined,
          sms: request.channels.sms ? { 
            success: false, 
            error: error instanceof Error ? error.message : String(error) 
          } : undefined
        });
        failed++;
      }
    }

    return { sent, failed, results };
  }

  // Predefined notification workflows
  async sendWelcomeNotification(contact: ContactInfo, channels: NotificationChannel = { email: true, sms: false }): Promise<NotificationResult> {
    const request: NotificationRequest = {
      contact,
      channels,
      emailTemplate: channels.email ? EmailProvider.getWelcomeTemplate() : undefined,
      smsTemplate: channels.sms ? SMSProvider.getWelcomeSMSTemplate() : undefined
    };

    return this.sendNotification(request);
  }

  async sendFollowUpNotification(contact: ContactInfo, channels: NotificationChannel = { email: true, sms: false }): Promise<NotificationResult> {
    const request: NotificationRequest = {
      contact,
      channels,
      emailTemplate: channels.email ? EmailProvider.getFollowUpTemplate() : undefined,
      smsTemplate: channels.sms ? SMSProvider.getFollowUpSMSTemplate() : undefined
    };

    return this.sendNotification(request);
  }

  async sendQuoteReadyNotification(contact: ContactInfo, channels: NotificationChannel = { email: true, sms: true }): Promise<NotificationResult> {
    const request: NotificationRequest = {
      contact,
      channels,
      emailTemplate: channels.email ? EmailProvider.getQuoteReadyTemplate() : undefined,
      smsTemplate: channels.sms ? SMSProvider.getQuoteReadySMSTemplate() : undefined
    };

    return this.sendNotification(request);
  }

  async sendAppointmentReminder(
    contact: ContactInfo, 
    appointmentDate: string, 
    appointmentTime: string,
    channels: NotificationChannel = { email: false, sms: true }
  ): Promise<NotificationResult> {
    const request: NotificationRequest = {
      contact,
      channels,
      smsTemplate: channels.sms ? SMSProvider.getAppointmentReminderTemplate() : undefined,
      variables: {
        appointmentDate,
        appointmentTime
      }
    };

    return this.sendNotification(request);
  }

  // Lead nurturing sequence
  async startLeadNurturingSequence(contact: ContactInfo, preferences: {
    welcomeChannels?: NotificationChannel;
    followUpChannels?: NotificationChannel;
    followUpDelayHours?: number;
  } = {}): Promise<{
    welcome: NotificationResult;
    followUpScheduled: boolean;
  }> {
    const welcomeChannels = preferences.welcomeChannels || { email: true, sms: false };
    const followUpChannels = preferences.followUpChannels || { email: true, sms: false };
    const followUpDelayHours = preferences.followUpDelayHours || 24;

    // Send immediate welcome notification
    const welcome = await this.sendWelcomeNotification(contact, welcomeChannels);

    // Schedule follow-up (in real implementation, this would use a job queue)
    let followUpScheduled = false;
    try {
      setTimeout(async () => {
        console.log(`⏰ Sending scheduled follow-up to ${contact.firstName || contact.email}`);
        await this.sendFollowUpNotification(contact, followUpChannels);
      }, followUpDelayHours * 60 * 60 * 1000);
      
      followUpScheduled = true;
      console.log(`📅 Follow-up scheduled for ${contact.firstName || contact.email} in ${followUpDelayHours} hours`);
    } catch (error) {
      console.error('Failed to schedule follow-up:', error);
    }

    return { welcome, followUpScheduled };
  }

  // Utility methods
  validateContact(contact: ContactInfo, channels: NotificationChannel): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (channels.email && !contact.email) {
      errors.push('Email address is required for email notifications');
    }

    if (channels.email && contact.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(contact.email)) {
        errors.push('Invalid email address format');
      }
    }

    if (channels.sms && !contact.phone) {
      errors.push('Phone number is required for SMS notifications');
    }

    if (channels.sms && contact.phone) {
      if (!SMSProvider.isValidPhoneNumber(contact.phone)) {
        errors.push('Invalid phone number format');
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  // Test methods
  async testEmailConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      // The email provider initialization already tests the connection
      const testResult = await this.emailProvider.sendEmail({
        to: 'test@example.com',
        template: {
          subject: 'Test Email',
          html: '<p>This is a test email from OL Gulve notification service.</p>',
          text: 'This is a test email from OL Gulve notification service.'
        }
      });
      
      return { success: true };
    } catch (error) {
      return { 
        success: false, 
        error: error instanceof Error ? error.message : String(error) 
      };
    }
  }

  async testSMSConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      const testResult = await this.smsProvider.sendSMS({
        to: '+4512345678',
        message: 'This is a test SMS from OL Gulve notification service.'
      });
      
      return { success: testResult.status === 'sent' };
    } catch (error) {
      return { 
        success: false, 
        error: error instanceof Error ? error.message : String(error) 
      };
    }
  }
}