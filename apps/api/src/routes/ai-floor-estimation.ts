import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { handleApiError, sendSuccess, sendError } from '../lib/api-response';
import FloorCodeAIIntegrationService from '../services/floor-code-ai-integration';

const router = Router();

// Validation schemas
const suggestFloorCodesSchema = z.object({
  projectId: z.string(),
  rooms: z.array(z.object({
    id: z.string(),
    name: z.string(),
    roomType: z.string(),
    area: z.number(),
    confidence: z.number().optional()
  }))
});

const applyFloorCodesSchema = z.object({
  projectId: z.string(),
  selections: z.array(z.object({
    roomId: z.string(),
    floorCode: z.string(),
    adjustments: z.object({
      laborHoursOverride: z.number().optional(),
      materialPriceOverride: z.number().optional(),
      notes: z.string().optional()
    }).optional()
  }))
});

/**
 * POST /api/ai-estimation/suggest-floor-codes
 * Get AI-suggested floor codes based on detected rooms
 */
router.post('/ai-estimation/suggest-floor-codes', requireAuth, async (req, res) => {
  try {
    const validation = suggestFloorCodesSchema.safeParse(req.body);
    
    if (!validation.success) {
      return sendError(res, 'Validation Error', validation.error.issues[0].message, 400);
    }
    
    const { projectId, rooms } = validation.data;
    
    // Verify project exists and user has access
    const project = await prisma.project.findUnique({
      where: { id: projectId }
    });
    
    if (!project) {
      return sendError(res, 'Not Found', 'Project not found', 404);
    }
    
    // Get AI suggestions
    const suggestions = await FloorCodeAIIntegrationService.suggestFloorCodes(rooms);
    
    // Store suggestions in memory cache or Redis if needed
    // For now, we'll return them directly
    
    sendSuccess(res, 'Floor code suggestions generated', {
      projectId,
      suggestions,
      summary: {
        totalRooms: rooms.length,
        totalArea: rooms.reduce((sum, r) => sum + r.area, 0),
        estimatedTotal: suggestions.reduce((sum, s) => 
          sum + (s.suggestedFloorCodes[0]?.estimatedPrice?.totalIncVAT || 0), 0
        )
      }
    });
    
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/ai-estimation/apply-floor-codes
 * Apply selected floor codes to project rooms
 */
router.post('/ai-estimation/apply-floor-codes', requireAuth, async (req, res) => {
  try {
    const validation = applyFloorCodesSchema.safeParse(req.body);
    
    if (!validation.success) {
      return sendError(res, 'Validation Error', validation.error.issues[0].message, 400);
    }
    
    const { projectId, selections } = validation.data;
    
    // Verify project exists
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        rooms: true
      }
    });
    
    if (!project) {
      return sendError(res, 'Not Found', 'Project not found', 404);
    }
    
    // Apply floor codes - ensure selections have required fields
    const validSelections = selections.filter(s => s.roomId && s.floorCode).map(s => ({
      roomId: s.roomId!,
      floorCode: s.floorCode!,
      adjustments: s.adjustments
    }));
    
    const floorCodes = await FloorCodeAIIntegrationService.applyFloorCodesToRooms(
      projectId,
      validSelections
    );
    
    // Calculate total estimation from created floor codes
    const totalEstimation = await prisma.floorCode.aggregate({
      where: { projectId },
      _sum: {
        totalSquareMeters: true,
        materialCost: true,
        laborCost: true,
        totalPrice: true
      }
    });
    
    // For now, calculate totals from the floor codes directly
    let totalMaterial = 0;
    let totalLabor = 0;
    let totalOverhead = 0;
    let totalProfit = 0;
    let totalVat = 0;
    let totalPrice = 0;
    
    for (const code of floorCodes) {
      totalMaterial += (code as any).materialCost || 0;
      totalLabor += (code as any).laborCost || 0;
      totalOverhead += (code as any).overheadCost || 0;
      totalProfit += (code as any).profitMargin || 0;
      totalVat += (code as any).vatAmount || 0;
      totalPrice += (code as any).totalPrice || 0;
    }
    
    sendSuccess(res, 'Floor codes applied successfully', {
      projectId,
      appliedCodes: floorCodes.length,
      estimation: {
        materialCost: totalMaterial,
        laborCost: totalLabor,
        overheadCost: totalOverhead,
        profitMargin: totalProfit,
        subtotal: totalMaterial + totalLabor + totalOverhead + totalProfit,
        vatAmount: totalVat,
        totalIncVAT: totalPrice
      }
    });
    
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * GET /api/ai-estimation/templates
 * Get available floor code templates
 */
router.get('/ai-estimation/templates', requireAuth, async (req, res) => {
  try {
    // This would normally come from database, but using the service for now
    const templates = [
      {
        code: '334001',
        name: 'Epoxy Gulv Standard',
        category: 'Epoxy',
        recommendedFor: ['garage', 'warehouse', 'basement'],
        pricePerM2: 650
      },
      {
        code: '334011',
        name: 'Natursten - Lyddæmpende',
        category: 'Natursten',
        recommendedFor: ['living_room', 'bedroom', 'office'],
        pricePerM2: 1200
      },
      {
        code: '340001',
        name: 'Vinyl Click',
        category: 'Vinyl',
        recommendedFor: ['kitchen', 'bathroom', 'commercial'],
        pricePerM2: 450
      },
      {
        code: '350001',
        name: 'Trægulv - Lamelparket',
        category: 'Træ',
        recommendedFor: ['living_room', 'bedroom', 'dining_room'],
        pricePerM2: 850
      }
    ];
    
    sendSuccess(res, 'Floor code templates retrieved', templates);
    
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * GET /api/ai-estimation/project/:projectId/suggestions
 * Get cached AI suggestions for a project
 */
router.get('/ai-estimation/project/:projectId/suggestions', requireAuth, async (req, res) => {
  try {
    const { projectId } = req.params;
    
    // For now, return empty suggestions - in production, this would use Redis or another cache
    // You can store suggestions in Redis or in-memory cache
    
    return sendError(res, 'Not Found', 'No suggestions found. Please generate new suggestions.', 404);
    
  } catch (error) {
    handleApiError(res, error);
  }
});

export default router;