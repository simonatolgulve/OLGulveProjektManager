import { Router, Request, Response } from 'express';
import { sendSuccess, sendError } from '../lib/api-response';
import { asyncHandler } from '../middleware/error-handler';
import { leadEngagementService, EngagementData } from '../services/lead-engagement';
import { EngagementType } from '@prisma/client';
import { z } from 'zod';

const router = Router();

// Validation schemas
const trackEngagementSchema = z.object({
  leadId: z.string().cuid(),
  type: z.nativeEnum(EngagementType),
  channel: z.string().min(1),
  action: z.string().min(1),
  value: z.number().optional(),
  duration: z.number().int().optional(),
  source: z.string().optional(),
  medium: z.string().optional(),
  campaign: z.string().optional(),
  content: z.string().optional(),
  metadata: z.record(z.any()).optional(),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
  timestamp: z.string().datetime().optional()
});

const bulkTrackSchema = z.object({
  engagements: z.array(trackEngagementSchema).max(100)
});

const emailEngagementSchema = z.object({
  leadId: z.string().cuid(),
  emailId: z.string().min(1),
  type: z.enum(['EMAIL_OPEN', 'EMAIL_CLICK']),
  campaign: z.string().optional(),
  content: z.string().optional(),
  linkUrl: z.string().url().optional(),
  userAgent: z.string().optional(),
  ipAddress: z.string().optional()
});

const websiteEngagementSchema = z.object({
  leadId: z.string().cuid(),
  type: z.enum(['WEBSITE_VISIT', 'CONTENT_DOWNLOAD', 'FORM_SUBMIT']),
  page: z.string().url(),
  duration: z.number().int().optional(),
  source: z.string().optional(),
  medium: z.string().optional(),
  campaign: z.string().optional(),
  userAgent: z.string().optional(),
  ipAddress: z.string().optional(),
  metadata: z.record(z.any()).optional()
});

const phoneEngagementSchema = z.object({
  leadId: z.string().cuid(),
  duration: z.number().int().optional(),
  outcome: z.enum(['answered', 'voicemail', 'busy', 'no_answer']),
  notes: z.string().optional(),
  userId: z.string().cuid().optional()
});

// POST /api/lead-engagements/track - Track a single engagement
router.post('/track', asyncHandler(async (req: Request, res: Response) => {
  const validation = trackEngagementSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const engagementData: EngagementData = {
      leadId: data.leadId,
      type: data.type,
      channel: data.channel,
      action: data.action,
      value: data.value,
      duration: data.duration,
      source: data.source,
      medium: data.medium,
      campaign: data.campaign,
      content: data.content,
      metadata: data.metadata,
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: data.timestamp ? new Date(data.timestamp) : new Date()
    };

    const engagement = await leadEngagementService.trackEngagement(engagementData);

    sendSuccess(res, 'Engagement tracked successfully', { engagement });
  } catch (error) {
    console.error('Error tracking engagement:', error);
    sendError(res, 'Internal Server Error', 'Failed to track engagement', 500);
  }
}));

// POST /api/lead-engagements/bulk-track - Track multiple engagements
router.post('/bulk-track', asyncHandler(async (req: Request, res: Response) => {
  const validation = bulkTrackSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const { engagements } = validation.data;

  try {
    const engagementData = engagements.map(e => ({
      leadId: e.leadId,
      type: e.type,
      channel: e.channel,
      action: e.action,
      value: e.value,
      duration: e.duration,
      source: e.source,
      medium: e.medium,
      campaign: e.campaign,
      content: e.content,
      metadata: e.metadata,
      ipAddress: e.ipAddress,
      userAgent: e.userAgent,
      timestamp: e.timestamp ? new Date(e.timestamp) : new Date()
    }));

    const result = await leadEngagementService.trackBulkEngagements({ 
      engagements: engagementData 
    });

    sendSuccess(res, 'Bulk engagements tracked successfully', { 
      count: result.count,
      processed: engagements.length 
    });
  } catch (error) {
    console.error('Error tracking bulk engagements:', error);
    sendError(res, 'Internal Server Error', 'Failed to track bulk engagements', 500);
  }
}));

// POST /api/lead-engagements/email - Track email engagement
router.post('/email', asyncHandler(async (req: Request, res: Response) => {
  const validation = emailEngagementSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const engagement = await leadEngagementService.trackEmailEngagement(data);

    sendSuccess(res, 'Email engagement tracked successfully', { engagement });
  } catch (error) {
    console.error('Error tracking email engagement:', error);
    sendError(res, 'Internal Server Error', 'Failed to track email engagement', 500);
  }
}));

// POST /api/lead-engagements/website - Track website engagement
router.post('/website', asyncHandler(async (req: Request, res: Response) => {
  const validation = websiteEngagementSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const engagement = await leadEngagementService.trackWebsiteEngagement(data);

    sendSuccess(res, 'Website engagement tracked successfully', { engagement });
  } catch (error) {
    console.error('Error tracking website engagement:', error);
    sendError(res, 'Internal Server Error', 'Failed to track website engagement', 500);
  }
}));

// POST /api/lead-engagements/phone - Track phone engagement
router.post('/phone', asyncHandler(async (req: Request, res: Response) => {
  const validation = phoneEngagementSchema.safeParse(req.body);
  if (!validation.success) {
    return sendError(res, 'Validation Error', validation.error.errors[0].message, 400);
  }

  const data = validation.data;

  try {
    const engagement = await leadEngagementService.trackPhoneEngagement(data);

    sendSuccess(res, 'Phone engagement tracked successfully', { engagement });
  } catch (error) {
    console.error('Error tracking phone engagement:', error);
    sendError(res, 'Internal Server Error', 'Failed to track phone engagement', 500);
  }
}));

// GET /api/lead-engagements/leads/:id - Get engagements for a specific lead
router.get('/leads/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id: leadId } = req.params;
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = parseInt(req.query.offset as string) || 0;
  const type = req.query.type as EngagementType;

  try {
    const result = await leadEngagementService.getLeadEngagements(leadId, limit, offset, type);

    sendSuccess(res, 'Lead engagements retrieved successfully', result);
  } catch (error) {
    console.error('Error retrieving lead engagements:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve lead engagements', 500);
  }
}));

// GET /api/lead-engagements/leads/:id/summary - Get engagement summary for a lead
router.get('/leads/:id/summary', asyncHandler(async (req: Request, res: Response) => {
  const { id: leadId } = req.params;

  try {
    const summary = await leadEngagementService.getLeadEngagementSummary(leadId);

    sendSuccess(res, 'Lead engagement summary retrieved successfully', { summary });
  } catch (error) {
    console.error('Error retrieving engagement summary:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve engagement summary', 500);
  }
}));

// GET /api/lead-engagements/analytics - Get engagement analytics
router.get('/analytics', asyncHandler(async (req: Request, res: Response) => {
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;
  const channel = req.query.channel as string;
  const type = req.query.type as EngagementType;

  try {
    const analytics = await leadEngagementService.getEngagementAnalytics(
      startDate,
      endDate,
      channel,
      type
    );

    sendSuccess(res, 'Engagement analytics retrieved successfully', { analytics });
  } catch (error) {
    console.error('Error retrieving engagement analytics:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve engagement analytics', 500);
  }
}));

// GET /api/lead-engagements/leaderboard - Get engagement leaderboard
router.get('/leaderboard', asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 20;
  const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
  const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

  try {
    const leaderboard = await leadEngagementService.getEngagementLeaderboard(
      limit,
      startDate,
      endDate
    );

    sendSuccess(res, 'Engagement leaderboard retrieved successfully', { leaderboard });
  } catch (error) {
    console.error('Error retrieving engagement leaderboard:', error);
    sendError(res, 'Internal Server Error', 'Failed to retrieve engagement leaderboard', 500);
  }
}));

// GET /api/lead-engagements/types - Get available engagement types
router.get('/types', asyncHandler(async (req: Request, res: Response) => {
  const types = Object.values(EngagementType).map(type => ({
    value: type,
    label: type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, l => l.toUpperCase()),
    description: getEngagementTypeDescription(type)
  }));

  sendSuccess(res, 'Engagement types retrieved successfully', { types });
}));

// Helper function to provide descriptions for engagement types
function getEngagementTypeDescription(type: EngagementType): string {
  const descriptions: Record<EngagementType, string> = {
    EMAIL_OPEN: 'Lead opened an email',
    EMAIL_CLICK: 'Lead clicked a link in an email',
    WEBSITE_VISIT: 'Lead visited a website page',
    CONTENT_DOWNLOAD: 'Lead downloaded content (PDF, whitepaper, etc.)',
    FORM_SUBMIT: 'Lead submitted a form',
    PHONE_CALL: 'Phone conversation with lead',
    MEETING_SCHEDULED: 'Lead scheduled a meeting',
    DEMO_REQUEST: 'Lead requested a product demo',
    QUOTE_REQUEST: 'Lead requested a quote',
    SOCIAL_ENGAGEMENT: 'Lead engaged on social media',
    CHAT_MESSAGE: 'Lead sent a chat message',
    VIDEO_VIEW: 'Lead watched a video',
    DOCUMENT_VIEW: 'Lead viewed a document',
    CUSTOM: 'Custom engagement type'
  };
  return descriptions[type] || 'Unknown engagement type';
}

export default router;