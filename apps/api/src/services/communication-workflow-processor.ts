import { PrismaClient } from '@prisma/client';
import cron from 'node-cron';
import nodemailer from 'nodemailer';
import twilio from 'twilio';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// Email transporter
const emailTransporter = nodemailer.createTransporter({
  service: process.env.EMAIL_SERVICE || 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

// SMS client
const smsClient = process.env.TWILIO_ACCOUNT_SID ? 
  twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN) : null;

export class CommunicationWorkflowProcessor {
  private isRunning = false;
  private intervalId?: NodeJS.Timer;

  constructor() {
    // Schedule workflow processing every minute
    this.startScheduler();
  }

  startScheduler() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    
    // Process scheduled workflow steps every minute
    cron.schedule('* * * * *', async () => {
      try {
        await this.processPendingSteps();
      } catch (error) {
        console.error('Error processing workflow steps:', error);
      }
    });

    console.log('Communication workflow processor started');
  }

  stopScheduler() {
    this.isRunning = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    console.log('Communication workflow processor stopped');
  }

  async processPendingSteps() {
    // Get all scheduled steps that are due
    const dueSteps = await prisma.workflowStepExecution.findMany({
      where: {
        status: 'SCHEDULED',
        scheduledFor: {
          lte: new Date()
        }
      },
      include: {
        step: {
          include: {
            template: true
          }
        },
        execution: {
          include: {
            workflow: true
          }
        }
      }
    });

    console.log(`Processing ${dueSteps.length} due workflow steps`);

    for (const stepExecution of dueSteps) {
      try {
        await this.executeStep(stepExecution);
      } catch (error) {
        console.error(`Error executing step ${stepExecution.id}:`, error);
        
        // Mark as failed and increment retry count
        await prisma.workflowStepExecution.update({
          where: { id: stepExecution.id },
          data: {
            status: 'FAILED',
            errorMessage: error.message,
            retryCount: stepExecution.retryCount + 1
          }
        });

        // Schedule retry if under max retry limit
        if (stepExecution.retryCount < 3) {
          const retryDelay = Math.pow(2, stepExecution.retryCount) * 5; // Exponential backoff
          const retryTime = new Date();
          retryTime.setMinutes(retryTime.getMinutes() + retryDelay);

          await prisma.workflowStepExecution.update({
            where: { id: stepExecution.id },
            data: {
              status: 'SCHEDULED',
              scheduledFor: retryTime,
              errorMessage: null
            }
          });
        }
      }
    }
  }

  async executeStep(stepExecution: any) {
    console.log(`Executing step: ${stepExecution.step.name}`);

    // Mark as executing
    await prisma.workflowStepExecution.update({
      where: { id: stepExecution.id },
      data: { status: 'EXECUTING' }
    });

    // Get customer/project data
    const execution = stepExecution.execution;
    let customer = null;
    let project = null;

    if (execution.customerId) {
      customer = await prisma.customer.findUnique({
        where: { id: execution.customerId }
      });
    }

    if (execution.projectId) {
      project = await prisma.project.findUnique({
        where: { id: execution.projectId },
        include: {
          customers: {
            include: {
              customer: true
            }
          }
        }
      });

      // If no specific customer but project has customers, use first one
      if (!customer && project?.customers.length > 0) {
        customer = project.customers[0].customer;
      }
    }

    if (!customer) {
      throw new Error('No customer found for workflow execution');
    }

    // Personalize template content
    const personalizedContent = await this.personalizeTemplate(
      stepExecution.step.template.htmlContent,
      customer,
      project,
      execution.triggerData
    );

    const personalizedSubject = await this.personalizeTemplate(
      stepExecution.step.template.subject,
      customer,
      project,
      execution.triggerData
    );

    // Create communication record
    const communication = await prisma.communication.create({
      data: {
        type: stepExecution.step.channel as any,
        channel: stepExecution.step.channel as any,
        status: 'QUEUED',
        subject: personalizedSubject,
        content: personalizedContent,
        customerId: customer.id,
        projectId: project?.id,
        templateId: stepExecution.step.templateId,
        workflowId: execution.workflowId,
        recipientEmail: customer.email,
        recipientPhone: customer.phone
      }
    });

    // Send the communication
    await this.sendCommunication(communication, stepExecution.step.channel);

    // Mark step as completed
    await prisma.workflowStepExecution.update({
      where: { id: stepExecution.id },
      data: {
        status: 'COMPLETED',
        executedAt: new Date(),
        communicationId: communication.id
      }
    });

    console.log(`Step executed successfully: ${stepExecution.step.name}`);
  }

  async personalizeTemplate(template: string, customer: any, project?: any, triggerData?: any): Promise<string> {
    let personalized = template;

    // Replace customer placeholders
    personalized = personalized.replace(/{{customer.firstName}}/g, customer.firstName || '');
    personalized = personalized.replace(/{{customer.lastName}}/g, customer.lastName || '');
    personalized = personalized.replace(/{{customer.fullName}}/g, `${customer.firstName} ${customer.lastName}`.trim());
    personalized = personalized.replace(/{{customer.email}}/g, customer.email || '');
    personalized = personalized.replace(/{{customer.company}}/g, customer.company || '');

    // Replace project placeholders
    if (project) {
      personalized = personalized.replace(/{{project.name}}/g, project.name || '');
      personalized = personalized.replace(/{{project.address}}/g, project.address || '');
      personalized = personalized.replace(/{{project.status}}/g, project.status || '');
    }

    // Replace system placeholders
    personalized = personalized.replace(/{{system.date}}/g, new Date().toLocaleDateString('da-DK'));
    personalized = personalized.replace(/{{system.year}}/g, new Date().getFullYear().toString());
    personalized = personalized.replace(/{{system.companyName}}/g, 'OLGulve');

    return personalized;
  }

  async sendCommunication(communication: any, channel: string) {
    try {
      await prisma.communication.update({
        where: { id: communication.id },
        data: { status: 'SENDING' }
      });

      switch (channel) {
        case 'EMAIL':
          if (communication.recipientEmail) {
            await emailTransporter.sendMail({
              from: process.env.FROM_EMAIL || 'noreply@olgulve.dk',
              to: communication.recipientEmail,
              subject: communication.subject,
              html: communication.content
            });
          }
          break;

        case 'SMS':
          if (communication.recipientPhone && smsClient) {
            await smsClient.messages.create({
              body: communication.content.replace(/<[^>]*>/g, ''), // Strip HTML tags
              from: process.env.TWILIO_PHONE_NUMBER,
              to: communication.recipientPhone
            });
          }
          break;

        case 'PUSH':
          // TODO: Implement push notifications
          console.log('Push notification not implemented yet');
          break;

        case 'IN_APP':
          // Create in-app notification
          if (communication.customerId) {
            await prisma.customerNotification.create({
              data: {
                customerId: communication.customerId,
                projectId: communication.projectId,
                type: 'GENERAL',
                title: communication.subject || 'New Message',
                message: communication.content.replace(/<[^>]*>/g, '').substring(0, 200), // Strip HTML and truncate
                deliveredVia: ['in_app']
              }
            });
          }
          break;

        default:
          throw new Error(`Unsupported communication channel: ${channel}`);
      }

      // Mark as sent
      await prisma.communication.update({
        where: { id: communication.id },
        data: {
          status: 'SENT',
          sentAt: new Date()
        }
      });

    } catch (error) {
      // Mark as failed
      await prisma.communication.update({
        where: { id: communication.id },
        data: {
          status: 'FAILED',
          errorMessage: error.message
        }
      });
      throw error;
    }
  }

  // Trigger workflow based on event
  async triggerWorkflow(trigger: string, data: {
    customerId?: string;
    projectId?: string;
    leadId?: string;
    triggerData?: any;
  }) {
    // Find active workflows for this trigger
    const workflows = await prisma.communicationWorkflow.findMany({
      where: {
        trigger: trigger as any,
        isActive: true
      },
      include: {
        steps: {
          where: { isActive: true },
          orderBy: { stepOrder: 'asc' },
          include: { template: true }
        }
      }
    });

    console.log(`Found ${workflows.length} workflows for trigger: ${trigger}`);

    for (const workflow of workflows) {
      try {
        // Create workflow execution
        const execution = await prisma.workflowExecution.create({
          data: {
            workflowId: workflow.id,
            customerId: data.customerId,
            projectId: data.projectId,
            status: 'RUNNING',
            triggerData: data.triggerData
          }
        });

        // Schedule each step
        for (const step of workflow.steps) {
          const scheduledFor = new Date();
          scheduledFor.setMinutes(scheduledFor.getMinutes() + step.delayMinutes);

          await prisma.workflowStepExecution.create({
            data: {
              executionId: execution.id,
              stepId: step.id,
              scheduledFor,
              status: 'SCHEDULED'
            }
          });
        }

        console.log(`Workflow triggered: ${workflow.name} (${execution.id})`);

      } catch (error) {
        console.error(`Error triggering workflow ${workflow.id}:`, error);
      }
    }
  }

  // Update communication analytics
  async updateAnalytics() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Get today's communication stats
    const stats = await prisma.communication.groupBy({
      by: ['type', 'status'],
      where: {
        createdAt: {
          gte: today,
          lt: tomorrow
        }
      },
      _count: {
        id: true
      }
    });

    // Aggregate stats
    let emailsSent = 0;
    let emailsDelivered = 0;
    let emailsOpened = 0;
    let emailsClicked = 0;
    let emailsBounced = 0;
    let smsSent = 0;
    let smsDelivered = 0;
    let smsFailed = 0;
    let pushSent = 0;
    let pushDelivered = 0;
    let pushOpened = 0;

    stats.forEach(stat => {
      const count = stat._count.id;
      
      if (stat.type === 'EMAIL') {
        if (['SENT', 'DELIVERED', 'OPENED', 'CLICKED'].includes(stat.status)) {
          emailsSent += count;
        }
        if (stat.status === 'DELIVERED') emailsDelivered += count;
        if (stat.status === 'OPENED') emailsOpened += count;
        if (stat.status === 'CLICKED') emailsClicked += count;
        if (stat.status === 'BOUNCED') emailsBounced += count;
      } else if (stat.type === 'SMS') {
        if (['SENT', 'DELIVERED'].includes(stat.status)) {
          smsSent += count;
        }
        if (stat.status === 'DELIVERED') smsDelivered += count;
        if (stat.status === 'FAILED') smsFailed += count;
      } else if (stat.type === 'PUSH_NOTIFICATION') {
        if (['SENT', 'DELIVERED', 'OPENED'].includes(stat.status)) {
          pushSent += count;
        }
        if (stat.status === 'DELIVERED') pushDelivered += count;
        if (stat.status === 'OPENED') pushOpened += count;
      }
    });

    // Calculate rates
    const openRate = emailsDelivered > 0 ? (emailsOpened / emailsDelivered) : 0;
    const clickRate = emailsOpened > 0 ? (emailsClicked / emailsOpened) : 0;
    const bounceRate = emailsSent > 0 ? (emailsBounced / emailsSent) : 0;

    // Upsert analytics record
    await prisma.communicationAnalytics.upsert({
      where: {
        date_period: {
          date: today,
          period: 'daily'
        }
      },
      create: {
        date: today,
        period: 'daily',
        emailsSent,
        emailsDelivered,
        emailsOpened,
        emailsClicked,
        emailsBounced,
        smsSent,
        smsDelivered,
        smsFailed,
        pushSent,
        pushDelivered,
        pushOpened,
        openRate,
        clickRate,
        bounceRate
      },
      update: {
        emailsSent,
        emailsDelivered,
        emailsOpened,
        emailsClicked,
        emailsBounced,
        smsSent,
        smsDelivered,
        smsFailed,
        pushSent,
        pushDelivered,
        pushOpened,
        openRate,
        clickRate,
        bounceRate
      }
    });
  }
}

// Export singleton instance
export const communicationWorkflowProcessor = new CommunicationWorkflowProcessor();