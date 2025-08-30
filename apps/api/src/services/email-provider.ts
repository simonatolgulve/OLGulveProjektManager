import nodemailer from 'nodemailer';
import { createTestAccount } from 'nodemailer';

export interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
}

export interface EmailTemplate {
  subject: string;
  html: string;
  text?: string;
}

export interface EmailMessage {
  to: string;
  from?: string;
  template: EmailTemplate;
  variables?: Record<string, string>;
}

export class EmailProvider {
  private transporter: nodemailer.Transporter;
  private config: EmailConfig;
  private defaultFrom: string;

  constructor(config?: EmailConfig) {
    this.defaultFrom = process.env.DEFAULT_FROM_EMAIL || 'noreply@olgulve.dk';
    
    if (config) {
      this.config = config;
    } else {
      // Use environment variables or create test account
      this.config = {
        host: process.env.SMTP_HOST || 'smtp.ethereal.email',
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER || '',
          pass: process.env.SMTP_PASS || ''
        }
      };
    }

    // Initialize transporter (will be awaited in sendEmail if needed)
    this.initializeTransporter();
  }

  private async initializeTransporter() {
    try {
      // If no SMTP credentials provided, create a test account
      if (!this.config.auth.user || !this.config.auth.pass) {
        console.log('No SMTP credentials found, creating test account...');
        const testAccount = await createTestAccount();
        this.config = {
          host: 'smtp.ethereal.email',
          port: 587,
          secure: false,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass
          }
        };
        console.log('Test account created:', testAccount.user);
      }

      this.transporter = nodemailer.createTransport({
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure,
        auth: {
          user: this.config.auth.user,
          pass: this.config.auth.pass
        }
      });

      // Verify connection
      await this.transporter.verify();
      console.log('Email provider initialized successfully');
    } catch (error) {
      console.error('Failed to initialize email provider:', error);
      throw error;
    }
  }

  private replaceTemplateVariables(template: string, variables: Record<string, string> = {}): string {
    let result = template;
    
    // Replace template variables like {{firstName}}, {{company}}, etc.
    Object.entries(variables).forEach(([key, value]) => {
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'gi');
      result = result.replace(regex, value || '');
    });

    // Remove any unreplaced template variables
    result = result.replace(/{{[^}]*}}/g, '');
    
    return result;
  }

  async sendEmail(message: EmailMessage): Promise<{ messageId: string; previewUrl?: string }> {
    try {
      // Ensure transporter is initialized
      if (!this.transporter) {
        await this.initializeTransporter();
      }

      const processedTemplate = {
        subject: this.replaceTemplateVariables(message.template.subject, message.variables),
        html: this.replaceTemplateVariables(message.template.html, message.variables),
        text: message.template.text ? this.replaceTemplateVariables(message.template.text, message.variables) : undefined
      };

      const mailOptions = {
        from: message.from || this.defaultFrom,
        to: message.to,
        subject: processedTemplate.subject,
        html: processedTemplate.html,
        text: processedTemplate.text
      };

      const info = await this.transporter.sendMail(mailOptions);
      
      const result = {
        messageId: info.messageId
      };

      // Add preview URL for test accounts
      if (this.config.host === 'smtp.ethereal.email') {
        (result as any).previewUrl = nodemailer.getTestMessageUrl(info);
        console.log('Preview URL:', (result as any).previewUrl);
      }

      console.log('Email sent successfully:', result.messageId);
      return result;
    } catch (error) {
      console.error('Failed to send email:', error);
      throw error;
    }
  }

  async sendBulkEmails(messages: EmailMessage[]): Promise<{ sent: number; failed: number; results: Array<{ success: boolean; messageId?: string; error?: string }> }> {
    const results = [];
    let sent = 0;
    let failed = 0;

    for (const message of messages) {
      try {
        const result = await this.sendEmail(message);
        results.push({ success: true, messageId: result.messageId });
        sent++;
      } catch (error) {
        results.push({ success: false, error: error instanceof Error ? error.message : String(error) });
        failed++;
      }
    }

    return { sent, failed, results };
  }

  // Predefined templates for lead nurturing
  static getWelcomeTemplate(): EmailTemplate {
    return {
      subject: 'Velkommen til OL Gulve, {{firstName}}!',
      html: `
        <html>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
              <h1 style="color: #2c5aa0;">Velkommen til OL Gulve!</h1>
              <p>Hej {{firstName}},</p>
              <p>Tak for din interesse i vores gulvløsninger. Vi sætter stor pris på din henvendelse.</p>
              <p>Hos OL Gulve specialiserer vi os i:</p>
              <ul>
                <li>Professionel gulvlægning</li>
                <li>Høj kvalitet og håndværk</li>
                <li>Personlig service</li>
              </ul>
              <p>Vi kontakter dig snarest muligt for at drøfte dine behov nærmere.</p>
              <p>Med venlig hilsen,<br>
              OL Gulve Team</p>
              <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
              <p style="font-size: 12px; color: #666;">
                OL Gulve | info@olgulve.dk | +45 XX XX XX XX
              </p>
            </div>
          </body>
        </html>
      `,
      text: `
        Velkommen til OL Gulve!
        
        Hej {{firstName}},
        
        Tak for din interesse i vores gulvløsninger. Vi sætter stor pris på din henvendelse.
        
        Hos OL Gulve specialiserer vi os i:
        - Professionel gulvlægning
        - Høj kvalitet og håndværk
        - Personlig service
        
        Vi kontakter dig snarest muligt for at drøfte dine behov nærmere.
        
        Med venlig hilsen,
        OL Gulve Team
        
        ---
        OL Gulve | info@olgulve.dk | +45 XX XX XX XX
      `
    };
  }

  static getFollowUpTemplate(): EmailTemplate {
    return {
      subject: 'Har du spørgsmål til dit gulvprojekt, {{firstName}}?',
      html: `
        <html>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
              <h1 style="color: #2c5aa0;">Følger op på dit gulvprojekt</h1>
              <p>Hej {{firstName}},</p>
              <p>Vi håber, du har haft tid til at overveje dit gulvprojekt.</p>
              <p>Hvis du har spørgsmål eller ønsker at komme videre med dit projekt, er vi her for at hjælpe.</p>
              <div style="background: #f8f9fa; padding: 20px; border-left: 4px solid #2c5aa0; margin: 20px 0;">
                <h3 style="margin-top: 0;">Hvad kan vi hjælpe med?</h3>
                <ul>
                  <li>Gratis konsultation og opmåling</li>
                  <li>Rågivning om materialer</li>
                  <li>Detaljeret tilbud</li>
                </ul>
              </div>
              <p>Ring til os på +45 XX XX XX XX eller svar på denne mail.</p>
              <p>Med venlig hilsen,<br>
              OL Gulve Team</p>
            </div>
          </body>
        </html>
      `
    };
  }

  static getQuoteReadyTemplate(): EmailTemplate {
    return {
      subject: 'Dit tilbud fra OL Gulve er klar, {{firstName}}',
      html: `
        <html>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
              <h1 style="color: #2c5aa0;">Dit personlige tilbud er klar!</h1>
              <p>Hej {{firstName}},</p>
              <p>Vi har udarbejdet et skræddersyet tilbud til dit gulvprojekt{{#if company}} hos {{company}}{{/if}}.</p>
              <div style="background: #e8f5e8; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0; color: #2c5aa0;">Dit tilbud indeholder:</h3>
                <ul>
                  <li>Detaljeret beskrivelse af arbejdet</li>
                  <li>Materialeoversigt</li>
                  <li>Tidsplan for projektet</li>
                  <li>Fast pris uden skjulte omkostninger</li>
                </ul>
              </div>
              <p>Log ind på vores kundeportal eller kontakt os direkte for at se dit tilbud.</p>
              <p>Vi ser frem til at høre fra dig!</p>
              <p>Med venlig hilsen,<br>
              OL Gulve Team</p>
            </div>
          </body>
        </html>
      `
    };
  }
}