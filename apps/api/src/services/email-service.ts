import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';

interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
}

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

interface VerificationTokenParams {
  email: string;
  type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';
  expiresInMinutes?: number;
}

class EmailService {
  private transporter: nodemailer.Transporter;
  private config: EmailConfig;

  constructor() {
    this.config = {
      host: process.env.SMTP_HOST || 'localhost',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || ''
      }
    };

    this.transporter = nodemailer.createTransport(this.config);
  }

  async sendEmail(params: SendEmailParams): Promise<boolean> {
    try {
      const mailOptions = {
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text || params.html.replace(/<[^>]*>/g, '') // Strip HTML for text version
      };

      const result = await this.transporter.sendMail(mailOptions);
      console.log('Email sent successfully:', result.messageId);
      return true;
    } catch (error) {
      console.error('Failed to send email:', error);
      return false;
    }
  }

  async generateVerificationToken(params: VerificationTokenParams): Promise<string> {
    const token = crypto.randomBytes(3).toString('hex').toUpperCase(); // 6-digit code
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + (params.expiresInMinutes || 15));

    // Store token in database using Prisma upsert
    try {
      await prisma.customerVerificationToken.upsert({
        where: {
          email_type: {
            email: params.email,
            type: params.type
          }
        },
        update: {
          token,
          expiresAt,
          usedAt: null,
          createdAt: new Date()
        },
        create: {
          email: params.email,
          token,
          type: params.type,
          expiresAt
        }
      });
    } catch (error) {
      console.error('Failed to store verification token:', error);
      throw new Error('Failed to generate verification token');
    }

    return token;
  }

  async verifyToken(email: string, token: string, type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET'): Promise<boolean> {
    try {
      // First, find the valid token
      const verificationToken = await prisma.customerVerificationToken.findFirst({
        where: {
          email,
          token,
          type,
          expiresAt: {
            gt: new Date()
          },
          usedAt: null
        }
      });
      
      if (!verificationToken) {
        return false;
      }
      
      // Mark token as used
      await prisma.customerVerificationToken.update({
        where: {
          id: verificationToken.id
        },
        data: {
          usedAt: new Date()
        }
      });
      
      return true;
    } catch (error) {
      console.error('Failed to verify token:', error);
      return false;
    }
  }

  async sendPasswordResetEmail(email: string, firstName: string): Promise<boolean> {
    try {
      const token = await this.generateVerificationToken({ 
        email, 
        type: 'PASSWORD_RESET', 
        expiresInMinutes: 15 
      });

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">Password Reset Request</h2>
          <p>Hello ${firstName},</p>
          <p>You requested to reset your password for your customer portal account. Use the verification code below to complete the process:</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; text-align: center; border-radius: 8px;">
            <h3 style="color: #333; font-size: 32px; margin: 0; letter-spacing: 4px;">${token}</h3>
            <p style="color: #666; margin: 10px 0 0 0; font-size: 14px;">This code expires in 15 minutes</p>
          </div>
          
          <p>If you didn't request this password reset, please ignore this email or contact support if you have concerns.</p>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            This email was sent from an automated system. Please do not reply to this email.
          </p>
        </div>
      `;

      return await this.sendEmail({
        to: email,
        subject: 'Password Reset Request - Customer Portal',
        html
      });
    } catch (error) {
      console.error('Failed to send password reset email:', error);
      return false;
    }
  }

  async sendEmailVerification(email: string, firstName: string): Promise<boolean> {
    try {
      const token = await this.generateVerificationToken({ 
        email, 
        type: 'EMAIL_VERIFICATION', 
        expiresInMinutes: 30 
      });

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">Verify Your Email Address</h2>
          <p>Hello ${firstName},</p>
          <p>Welcome to our customer portal! Please verify your email address using the verification code below:</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; text-align: center; border-radius: 8px;">
            <h3 style="color: #333; font-size: 32px; margin: 0; letter-spacing: 4px;">${token}</h3>
            <p style="color: #666; margin: 10px 0 0 0; font-size: 14px;">This code expires in 30 minutes</p>
          </div>
          
          <p>Once verified, you'll have full access to your project information, documents, and can communicate with our team.</p>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            This email was sent from an automated system. Please do not reply to this email.
          </p>
        </div>
      `;

      return await this.sendEmail({
        to: email,
        subject: 'Verify Your Email - Customer Portal',
        html
      });
    } catch (error) {
      console.error('Failed to send verification email:', error);
      return false;
    }
  }

  async sendWelcomeEmail(email: string, firstName: string, temporaryPassword?: string): Promise<boolean> {
    try {
      const loginUrl = `${process.env.FRONTEND_URL || 'https://portal.olgulve.dk'}/customer-portal`;
      
      let passwordSection = '';
      if (temporaryPassword) {
        passwordSection = `
          <p><strong>Temporary Password:</strong> ${temporaryPassword}</p>
          <p style="color: #d32f2f; font-weight: bold;">Please change your password after your first login for security.</p>
        `;
      }

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">Welcome to the Customer Portal</h2>
          <p>Hello ${firstName},</p>
          <p>Your customer portal account has been created successfully! You now have access to:</p>
          
          <ul style="line-height: 1.6;">
            <li>Real-time project progress tracking</li>
            <li>Project documents and photos</li>
            <li>Direct communication with our team</li>
            <li>Project milestones and updates</li>
          </ul>
          
          ${passwordSection}
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; text-align: center; border-radius: 8px;">
            <a href="${loginUrl}" style="background-color: #1976d2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
              Access Portal
            </a>
          </div>
          
          <p>If you have any questions, please don't hesitate to contact our support team.</p>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            This email was sent from an automated system. Please do not reply to this email.
          </p>
        </div>
      `;

      return await this.sendEmail({
        to: email,
        subject: 'Welcome to Customer Portal - OL Gulve',
        html
      });
    } catch (error) {
      console.error('Failed to send welcome email:', error);
      return false;
    }
  }

  async sendProjectUpdateNotification(
    email: string, 
    firstName: string, 
    projectName: string, 
    updateMessage: string
  ): Promise<boolean> {
    try {
      const portalUrl = `${process.env.FRONTEND_URL || 'https://portal.olgulve.dk'}/customer-portal/projects`;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">Project Update Notification</h2>
          <p>Hello ${firstName},</p>
          <p>There's a new update for your project: <strong>${projectName}</strong></p>
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; border-left: 4px solid #1976d2; border-radius: 0 8px 8px 0;">
            <p style="margin: 0; color: #333;">${updateMessage}</p>
          </div>
          
          <div style="text-align: center; margin: 20px 0;">
            <a href="${portalUrl}" style="background-color: #1976d2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
              View Project Details
            </a>
          </div>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            You're receiving this because you have notifications enabled for project updates. You can change your notification preferences in the customer portal.
          </p>
        </div>
      `;

      return await this.sendEmail({
        to: email,
        subject: `Project Update: ${projectName}`,
        html
      });
    } catch (error) {
      console.error('Failed to send project update notification:', error);
      return false;
    }
  }

  async cleanupExpiredTokens(): Promise<void> {
    try {
      await prisma.customerVerificationToken.deleteMany({
        where: {
          expiresAt: {
            lt: new Date()
          }
        }
      });
    } catch (error) {
      console.error('Failed to cleanup expired tokens:', error);
    }
  }
}

export const emailService = new EmailService();
export { EmailService };