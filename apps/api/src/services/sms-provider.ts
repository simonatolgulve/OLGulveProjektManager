export interface SMSConfig {
  provider: 'twilio' | 'mock';
  accountSid?: string;
  authToken?: string;
  fromNumber?: string;
}

export interface SMSMessage {
  to: string;
  message: string;
  variables?: Record<string, string>;
}

export interface SMSResult {
  messageId: string;
  status: 'sent' | 'failed' | 'queued';
  error?: string;
}

export class SMSProvider {
  private config: SMSConfig;
  private defaultFrom: string;

  constructor(config?: SMSConfig) {
    this.config = config || {
      provider: process.env.SMS_PROVIDER as 'twilio' | 'mock' || 'mock',
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      fromNumber: process.env.TWILIO_FROM_NUMBER || '+45XXXXXXXX'
    };
    
    this.defaultFrom = this.config.fromNumber || '+45XXXXXXXX';
  }

  private replaceTemplateVariables(message: string, variables: Record<string, string> = {}): string {
    let result = message;
    
    // Replace template variables like {{firstName}}, {{company}}, etc.
    Object.entries(variables).forEach(([key, value]) => {
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'gi');
      result = result.replace(regex, value || '');
    });

    // Remove any unreplaced template variables
    result = result.replace(/{{[^}]*}}/g, '');
    
    return result;
  }

  async sendSMS(message: SMSMessage): Promise<SMSResult> {
    const processedMessage = this.replaceTemplateVariables(message.message, message.variables);
    
    if (this.config.provider === 'mock') {
      return this.sendMockSMS(message.to, processedMessage);
    } else {
      return this.sendTwilioSMS(message.to, processedMessage);
    }
  }

  private async sendMockSMS(to: string, message: string): Promise<SMSResult> {
    // Mock SMS provider for testing - logs to console
    const messageId = `mock_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    console.log('\n📱 MOCK SMS SENT 📱');
    console.log('===================');
    console.log(`To: ${to}`);
    console.log(`From: ${this.defaultFrom}`);
    console.log(`Message: ${message}`);
    console.log(`Message ID: ${messageId}`);
    console.log(`Timestamp: ${new Date().toISOString()}`);
    console.log('===================\n');

    // Simulate some processing time
    await new Promise(resolve => setTimeout(resolve, 100));

    return {
      messageId,
      status: 'sent'
    };
  }

  private async sendTwilioSMS(to: string, message: string): Promise<SMSResult> {
    try {
      // Note: This would require actual Twilio SDK integration
      // For now, we'll provide a placeholder that logs and returns mock data
      console.log('⚠️  Twilio SMS not implemented - using mock mode');
      console.log('To enable Twilio SMS:');
      console.log('1. Install twilio SDK: npm install twilio');
      console.log('2. Set environment variables: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER');
      console.log('3. Update this method to use actual Twilio client');
      
      return this.sendMockSMS(to, message);
    } catch (error) {
      console.error('Failed to send SMS via Twilio:', error);
      return {
        messageId: `failed_${Date.now()}`,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async sendBulkSMS(messages: SMSMessage[]): Promise<{ sent: number; failed: number; results: Array<SMSResult & { to: string }> }> {
    const results = [];
    let sent = 0;
    let failed = 0;

    for (const message of messages) {
      try {
        const result = await this.sendSMS(message);
        results.push({ ...result, to: message.to });
        if (result.status === 'sent') {
          sent++;
        } else {
          failed++;
        }
      } catch (error) {
        results.push({
          messageId: `error_${Date.now()}`,
          status: 'failed' as const,
          error: error instanceof Error ? error.message : String(error),
          to: message.to
        });
        failed++;
      }
    }

    return { sent, failed, results };
  }

  // Predefined SMS templates for lead nurturing
  static getWelcomeSMSTemplate(): string {
    return `Hej {{firstName}}! Tak for din interesse i OL Gulve. Vi kontakter dig snart ang. dit gulvprojekt. Mvh OL Gulve Team`;
  }

  static getFollowUpSMSTemplate(): string {
    return `Hej {{firstName}}! Har du stadig brug for hjælp til dit gulvprojekt? Ring på +45 XX XX XX XX. Mvh OL Gulve`;
  }

  static getAppointmentReminderTemplate(): string {
    return `Påmindelse: Du har aftale med OL Gulve {{appointmentDate}} kl. {{appointmentTime}}. Ring hvis du har spørgsmål: +45 XX XX XX XX`;
  }

  static getQuoteReadySMSTemplate(): string {
    return `Hej {{firstName}}! Dit tilbud fra OL Gulve er nu klar. Log ind på kundeportalen eller ring +45 XX XX XX XX. Mvh OL Gulve`;
  }

  // Utility method to validate phone numbers
  static isValidPhoneNumber(phone: string): boolean {
    // Simple validation for Danish phone numbers
    const cleanPhone = phone.replace(/\s+/g, '');
    
    // Check for Danish mobile numbers (+45 followed by 8 digits or just 8 digits)
    // Danish mobile numbers typically start with 2-9, but we'll be more permissive for testing
    const danishMobileRegex = /^(\+45\d{8}|\d{8})$/;
    
    return danishMobileRegex.test(cleanPhone);
  }

  static formatPhoneNumber(phone: string): string {
    // Clean and format phone number
    let cleanPhone = phone.replace(/\s+/g, '');
    
    // Add +45 prefix if not present
    if (!cleanPhone.startsWith('+45') && cleanPhone.length === 8) {
      cleanPhone = '+45' + cleanPhone;
    }
    
    return cleanPhone;
  }
}