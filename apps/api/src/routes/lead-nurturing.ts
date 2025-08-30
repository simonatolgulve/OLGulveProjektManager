import express from 'express';
import { NotificationService, ContactInfo } from '../services/notification';
import { requireAuth } from '../middleware/auth';
import prisma from '../lib/prisma';

const router = express.Router();

// Initialize notification service
const notificationService = new NotificationService();

// Send welcome notification to a lead
router.post('/welcome/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const { channels } = req.body;

    // Get lead from database
    const lead = await prisma.lead.findUnique({
      where: { id: leadId }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const contact: ContactInfo = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company
    };

    const result = await notificationService.sendWelcomeNotification(
      contact,
      channels || { email: true, sms: false }
    );

    res.json({
      success: true,
      result,
      message: 'Welcome notification sent successfully'
    });

  } catch (error) {
    console.error('Failed to send welcome notification:', error);
    res.status(500).json({ error: 'Failed to send welcome notification' });
  }
});

// Send follow-up notification to a lead
router.post('/follow-up/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const { channels } = req.body;

    const lead = await prisma.lead.findUnique({
      where: { id: leadId }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const contact: ContactInfo = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company
    };

    const result = await notificationService.sendFollowUpNotification(
      contact,
      channels || { email: true, sms: false }
    );

    res.json({
      success: true,
      result,
      message: 'Follow-up notification sent successfully'
    });

  } catch (error) {
    console.error('Failed to send follow-up notification:', error);
    res.status(500).json({ error: 'Failed to send follow-up notification' });
  }
});

// Send quote ready notification to a lead
router.post('/quote-ready/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const { channels } = req.body;

    const lead = await prisma.lead.findUnique({
      where: { id: leadId }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const contact: ContactInfo = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company
    };

    const result = await notificationService.sendQuoteReadyNotification(
      contact,
      channels || { email: true, sms: true }
    );

    res.json({
      success: true,
      result,
      message: 'Quote ready notification sent successfully'
    });

  } catch (error) {
    console.error('Failed to send quote ready notification:', error);
    res.status(500).json({ error: 'Failed to send quote ready notification' });
  }
});

// Start nurturing sequence for a lead
router.post('/nurturing-sequence/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const { preferences } = req.body;

    const lead = await prisma.lead.findUnique({
      where: { id: leadId }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const contact: ContactInfo = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company
    };

    const result = await notificationService.startLeadNurturingSequence(
      contact,
      preferences || {}
    );

    res.json({
      success: true,
      result,
      message: 'Lead nurturing sequence started successfully'
    });

  } catch (error) {
    console.error('Failed to start nurturing sequence:', error);
    res.status(500).json({ error: 'Failed to start nurturing sequence' });
  }
});

// Send bulk notifications to multiple leads
router.post('/bulk-notify', requireAuth, async (req, res) => {
  try {
    const { leadIds, template, channels } = req.body;

    if (!leadIds || !Array.isArray(leadIds) || leadIds.length === 0) {
      return res.status(400).json({ error: 'leadIds array is required' });
    }

    // Get leads from database
    const leads = await prisma.lead.findMany({
      where: { id: { in: leadIds } }
    });

    if (leads.length === 0) {
      return res.status(404).json({ error: 'No leads found' });
    }

    // Prepare notification requests
    const requests = leads.map(lead => {
      const contact: ContactInfo = {
        firstName: lead.firstName,
        lastName: lead.lastName,
        email: lead.email,
        phone: lead.phone,
        company: lead.company
      };

      let emailTemplate, smsTemplate;

      switch (template) {
        case 'welcome':
          emailTemplate = notificationService['emailProvider'].constructor.getWelcomeTemplate();
          smsTemplate = notificationService['smsProvider'].constructor.getWelcomeSMSTemplate();
          break;
        case 'follow-up':
          emailTemplate = notificationService['emailProvider'].constructor.getFollowUpTemplate();
          smsTemplate = notificationService['smsProvider'].constructor.getFollowUpSMSTemplate();
          break;
        case 'quote-ready':
          emailTemplate = notificationService['emailProvider'].constructor.getQuoteReadyTemplate();
          smsTemplate = notificationService['smsProvider'].constructor.getQuoteReadySMSTemplate();
          break;
        default:
          throw new Error('Invalid template type');
      }

      return {
        contact,
        channels: channels || { email: true, sms: false },
        emailTemplate: channels?.email ? emailTemplate : undefined,
        smsTemplate: channels?.sms ? smsTemplate : undefined
      };
    });

    const result = await notificationService.sendBulkNotifications(requests);

    res.json({
      success: true,
      result,
      message: `Bulk notifications completed. Sent: ${result.sent}, Failed: ${result.failed}`
    });

  } catch (error) {
    console.error('Failed to send bulk notifications:', error);
    res.status(500).json({ error: 'Failed to send bulk notifications' });
  }
});

// Test notification services
router.post('/test-services', requireAuth, async (req, res) => {
  try {
    const emailTest = await notificationService.testEmailConnection();
    const smsTest = await notificationService.testSMSConnection();

    res.json({
      success: true,
      tests: {
        email: emailTest,
        sms: smsTest
      },
      message: 'Service tests completed'
    });

  } catch (error) {
    console.error('Failed to test services:', error);
    res.status(500).json({ error: 'Failed to test services' });
  }
});

// Send appointment reminder
router.post('/appointment-reminder/:leadId', requireAuth, async (req, res) => {
  try {
    const { leadId } = req.params;
    const { appointmentDate, appointmentTime, channels } = req.body;

    if (!appointmentDate || !appointmentTime) {
      return res.status(400).json({ error: 'appointmentDate and appointmentTime are required' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const contact: ContactInfo = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company
    };

    const result = await notificationService.sendAppointmentReminder(
      contact,
      appointmentDate,
      appointmentTime,
      channels || { email: false, sms: true }
    );

    res.json({
      success: true,
      result,
      message: 'Appointment reminder sent successfully'
    });

  } catch (error) {
    console.error('Failed to send appointment reminder:', error);
    res.status(500).json({ error: 'Failed to send appointment reminder' });
  }
});

export default router;