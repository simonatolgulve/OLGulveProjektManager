import { prisma } from '../lib/prisma';
import { emailService } from './email-service';

export interface NotificationParams {
  customerId: string;
  projectId?: string;
  title: string;
  message: string;
  type?: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  sendEmail?: boolean;
}

export interface BulkNotificationParams {
  customerIds: string[];
  projectId?: string;
  title: string;
  message: string;
  type?: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  sendEmail?: boolean;
}

class NotificationService {
  async createNotification(params: NotificationParams): Promise<boolean> {
    try {
      // Create notification in database
      const notification = await prisma.customerNotification.create({
        data: {
          customerId: params.customerId,
          projectId: params.projectId,
          title: params.title,
          message: params.message,
          type: params.type || 'GENERAL',
          priority: params.priority || 'NORMAL'
        },
        include: {
          customer: {
            select: {
              email: true,
              firstName: true,
              notificationPrefs: true
            }
          },
          project: {
            select: {
              name: true
            }
          }
        }
      });

      // Send email notification if requested and customer preferences allow it
      if (params.sendEmail && notification.customer.notificationPrefs?.emailNotifications !== false) {
        await this.sendEmailNotification(notification);
      }

      return true;
    } catch (error) {
      console.error('Failed to create notification:', error);
      return false;
    }
  }

  async createBulkNotifications(params: BulkNotificationParams): Promise<number> {
    try {
      const notifications = params.customerIds.map(customerId => ({
        customerId,
        projectId: params.projectId,
        title: params.title,
        message: params.message,
        type: params.type || 'GENERAL',
        priority: params.priority || 'NORMAL'
      }));

      const result = await prisma.customerNotification.createMany({
        data: notifications,
        skipDuplicates: true
      });

      // Send email notifications if requested
      if (params.sendEmail) {
        // Get customer details for email notifications
        const customers = await prisma.customer.findMany({
          where: {
            id: { in: params.customerIds }
          },
          include: {
            notificationPrefs: true
          }
        });

        const project = params.projectId ? await prisma.project.findUnique({
          where: { id: params.projectId },
          select: { name: true }
        }) : null;

        // Send emails to customers who have email notifications enabled
        for (const customer of customers) {
          if (customer.notificationPrefs?.emailNotifications !== false) {
            await this.sendDirectEmailNotification({
              email: customer.email,
              firstName: customer.firstName,
              title: params.title,
              message: params.message,
              projectName: project?.name
            });
          }
        }
      }

      return result.count;
    } catch (error) {
      console.error('Failed to create bulk notifications:', error);
      return 0;
    }
  }

  private async sendEmailNotification(notification: any): Promise<void> {
    try {
      const subject = notification.project 
        ? `${notification.title} - ${notification.project.name}`
        : notification.title;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">${notification.title}</h2>
          <p>Hello ${notification.customer.firstName},</p>
          
          ${notification.project ? `<p><strong>Project:</strong> ${notification.project.name}</p>` : ''}
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; border-radius: 8px;">
            <p style="margin: 0; color: #333;">${notification.message}</p>
          </div>
          
          <div style="text-align: center; margin: 20px 0;">
            <a href="${process.env.FRONTEND_URL || 'https://portal.olgulve.dk'}/customer-portal" 
               style="background-color: #1976d2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
              View in Portal
            </a>
          </div>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            You're receiving this because you have email notifications enabled. You can change your preferences in the customer portal.
          </p>
        </div>
      `;

      await emailService.sendEmail({
        to: notification.customer.email,
        subject,
        html
      });
    } catch (error) {
      console.error('Failed to send email notification:', error);
    }
  }

  private async sendDirectEmailNotification(params: {
    email: string;
    firstName: string;
    title: string;
    message: string;
    projectName?: string;
  }): Promise<void> {
    try {
      const subject = params.projectName 
        ? `${params.title} - ${params.projectName}`
        : params.title;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">${params.title}</h2>
          <p>Hello ${params.firstName},</p>
          
          ${params.projectName ? `<p><strong>Project:</strong> ${params.projectName}</p>` : ''}
          
          <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; border-radius: 8px;">
            <p style="margin: 0; color: #333;">${params.message}</p>
          </div>
          
          <div style="text-align: center; margin: 20px 0;">
            <a href="${process.env.FRONTEND_URL || 'https://portal.olgulve.dk'}/customer-portal" 
               style="background-color: #1976d2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
              View in Portal
            </a>
          </div>
          
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="color: #666; font-size: 12px;">
            You're receiving this because you have email notifications enabled. You can change your preferences in the customer portal.
          </p>
        </div>
      `;

      await emailService.sendEmail({
        to: params.email,
        subject,
        html
      });
    } catch (error) {
      console.error('Failed to send direct email notification:', error);
    }
  }

  async notifyProjectUpdate(projectId: string, updateMessage: string): Promise<number> {
    try {
      // Get all customers for this project
      const customerProjects = await prisma.customerProject.findMany({
        where: {
          projectId,
          isActive: true
        },
        include: {
          customer: {
            include: {
              notificationPrefs: true
            }
          },
          project: {
            select: {
              name: true
            }
          }
        }
      });

      if (customerProjects.length === 0) {
        return 0;
      }

      const customerIds = customerProjects.map(cp => cp.customerId);
      const projectName = customerProjects[0].project.name;

      // Create notifications
      const notificationCount = await this.createBulkNotifications({
        customerIds,
        projectId,
        title: 'Project Update',
        message: updateMessage,
        type: 'PROJECT_UPDATE',
        priority: 'NORMAL',
        sendEmail: true
      });

      return notificationCount;
    } catch (error) {
      console.error('Failed to notify project update:', error);
      return 0;
    }
  }

  async notifyNewMessage(projectId: string, messageContent: string, senderName: string): Promise<number> {
    try {
      // Get all customers for this project (except the sender if it's a customer)
      const customerProjects = await prisma.customerProject.findMany({
        where: {
          projectId,
          isActive: true,
          canMessage: true
        },
        include: {
          customer: {
            include: {
              notificationPrefs: true
            }
          },
          project: {
            select: {
              name: true
            }
          }
        }
      });

      if (customerProjects.length === 0) {
        return 0;
      }

      const customerIds = customerProjects.map(cp => cp.customerId);
      const projectName = customerProjects[0].project.name;

      // Create notifications
      const notificationCount = await this.createBulkNotifications({
        customerIds,
        projectId,
        title: 'New Message',
        message: `${senderName} sent a new message: ${messageContent.substring(0, 100)}${messageContent.length > 100 ? '...' : ''}`,
        type: 'MESSAGE',
        priority: 'NORMAL',
        sendEmail: true
      });

      return notificationCount;
    } catch (error) {
      console.error('Failed to notify new message:', error);
      return 0;
    }
  }

  async markAllAsRead(customerId: string): Promise<number> {
    try {
      const result = await prisma.customerNotification.updateMany({
        where: {
          customerId,
          isRead: false
        },
        data: {
          isRead: true,
          readAt: new Date()
        }
      });

      return result.count;
    } catch (error) {
      console.error('Failed to mark notifications as read:', error);
      return 0;
    }
  }

  async cleanupOldNotifications(daysOld: number = 90): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);

      const result = await prisma.customerNotification.deleteMany({
        where: {
          createdAt: {
            lt: cutoffDate
          },
          isRead: true
        }
      });

      return result.count;
    } catch (error) {
      console.error('Failed to cleanup old notifications:', error);
      return 0;
    }
  }

  async getUnreadCount(customerId: string): Promise<number> {
    try {
      return await prisma.customerNotification.count({
        where: {
          customerId,
          isRead: false
        }
      });
    } catch (error) {
      console.error('Failed to get unread count:', error);
      return 0;
    }
  }
}

export const notificationService = new NotificationService();
export { NotificationService };