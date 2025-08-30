import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { getPDFGenerator, QuoteData } from '../services/pdf-generator';
import { QuoteManager } from '../services/quote-manager';
import { minioClient } from '../lib/minio';
import { sendSuccess, sendError, handleApiError } from '../lib/api-response';

const router = Router();

// Validation schemas
const generateQuoteSchema = z.object({
  clientName: z.string().min(1, 'Client name is required'),
  clientAddress: z.string().min(1, 'Client address is required'),
  clientCity: z.string().optional(),
  clientPostalCode: z.string().optional(),
  notes: z.string().optional(),
  validityDays: z.number().min(1).max(365).default(30)
});

const updateQuoteStatusSchema = z.object({
  status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']),
  notes: z.string().optional()
});

/**
 * Generate a new quote PDF for a project
 * POST /api/projects/:projectId/generate-quote
 */
router.post('/projects/:projectId/generate-quote', async (req, res) => {
  try {
    const { projectId } = req.params;
    const validatedData = generateQuoteSchema.parse(req.body);

    // Use QuoteManager to generate quote
    const { quote } = await QuoteManager.generateQuote(projectId, {
      clientName: validatedData.clientName,
      clientAddress: validatedData.clientAddress,
      clientCity: validatedData.clientCity,
      clientPostalCode: validatedData.clientPostalCode,
      notes: validatedData.notes,
      validityDays: validatedData.validityDays
    });

    res.status(201).json({
      quote: {
        id: quote.id,
        quoteNumber: quote.quoteNumber,
        status: quote.status,
        totalAmount: quote.totalAmount,
        validUntil: quote.validUntil,
        createdAt: quote.createdAt
      },
      downloadUrl: `/api/quotes/${quote.id}/download`
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendError(res, 'Validation error', error.issues?.[0]?.message || 'Invalid input', 400);
    }
    
    // Handle business logic errors
    if (error instanceof Error) {
      return sendError(res, 'Request failed', error.message, 400);
    }
    
    handleApiError(error, res);
  }
});

/**
 * Generate and return quote PDF
 * GET /api/quotes/:quoteId/pdf
 */
router.get('/quotes/:quoteId/pdf', async (req, res) => {
  try {
    const { quoteId } = req.params;

    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        project: {
          include: {
            rooms: {
              include: {
                specifications: {
                  include: {
                    pricebookItem: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!quote) {
      return sendError(res, 'Not Found', 'Quote not found', 404);
    }

    // Generate PDF directly (bypass cache)
    const pdfBuffer = await QuoteManager.regenerateQuotePDF(quote.id);

    // Set response headers and send PDF
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${quote.quoteNumber}.pdf"`);
    res.send(pdfBuffer);

  } catch (error) {
    handleApiError(error, res);
  }
});

/**
 * Download quote PDF
 * GET /api/quotes/:quoteId/download
 */
router.get('/quotes/:quoteId/download', async (req, res) => {
  try {
    const { quoteId } = req.params;

    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        project: {
          include: {
            rooms: {
              include: {
                specifications: {
                  include: {
                    pricebookItem: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!quote) {
      return sendError(res, 'Not Found', 'Quote not found', 404);
    }

    try {
      // Try to get PDF from MinIO first
      const pdfStream = await minioClient.getObject('quotes', quote.documentPath);
      const chunks: Uint8Array[] = [];
      
      pdfStream.on('data', (chunk: Uint8Array) => chunks.push(chunk));
      pdfStream.on('end', () => {
        const pdfBuffer = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${quote.quoteNumber}.pdf"`);
        res.send(pdfBuffer);
      });
      pdfStream.on('error', (error) => {
        throw error;
      });

    } catch (minioError) {
      console.warn('Failed to retrieve PDF from MinIO, regenerating:', minioError);
      
      // Regenerate PDF if not found in MinIO
      const pdfBuffer = await QuoteManager.regenerateQuotePDF(quote.id);

      // Set response headers and send PDF
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${quote.quoteNumber}.pdf"`);
      res.send(pdfBuffer);

      // Try to save back to MinIO for future use (non-blocking)
      minioClient.putObject('quotes', quote.documentPath, pdfBuffer)
        .catch(error => console.error('Failed to save regenerated PDF to MinIO:', error));
    }

  } catch (error) {
    handleApiError(error, res);
  }
});

/**
 * List all quotes for a project
 * GET /api/projects/:projectId/quotes
 */
router.get('/projects/:projectId/quotes', async (req, res) => {
  try {
    const { projectId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const offset = (page - 1) * limit;

    const [quotes, total] = await Promise.all([
      prisma.quote.findMany({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          quoteNumber: true,
          version: true,
          status: true,
          totalAmount: true,
          validUntil: true,
          createdAt: true,
          sentAt: true,
          acceptedAt: true,
          rejectedAt: true
        }
      }),
      prisma.quote.count({
        where: { projectId }
      })
    ]);

    res.json({
      quotes,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: offset + quotes.length < total
      }
    });

  } catch (error) {
    handleApiError(error, res);
  }
});

/**
 * Update quote status
 * PUT /api/quotes/:quoteId/status
 */
router.put('/quotes/:quoteId/status', async (req, res) => {
  try {
    const { quoteId } = req.params;
    const validatedData = updateQuoteStatusSchema.parse(req.body);

    // Use QuoteManager for status update with business logic
    const updatedQuote = await QuoteManager.updateQuoteStatus(
      quoteId,
      validatedData.status,
      validatedData.notes
    );

    res.json({
      id: updatedQuote.id,
      quoteNumber: updatedQuote.quoteNumber,
      status: updatedQuote.status,
      totalAmount: updatedQuote.totalAmount,
      validUntil: updatedQuote.validUntil,
      createdAt: updatedQuote.createdAt,
      sentAt: updatedQuote.sentAt,
      acceptedAt: updatedQuote.acceptedAt,
      rejectedAt: updatedQuote.rejectedAt,
      notes: updatedQuote.notes
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendError(res, 'Validation error', error.issues?.[0]?.message || 'Invalid input', 400);
    }
    
    // Handle business logic errors
    if (error instanceof Error) {
      return sendError(res, 'Request failed', error.message, 400);
    }
    
    handleApiError(error, res);
  }
});

/**
 * Get quote details
 * GET /api/quotes/:quoteId
 */
router.get('/quotes/:quoteId', async (req, res) => {
  try {
    const { quoteId } = req.params;

    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            description: true,
            address: true,
            city: true,
            postalCode: true
          }
        }
      }
    });

    if (!quote) {
      return sendError(res, 'Not Found', 'Quote not found', 404);
    }

    res.json(quote);

  } catch (error) {
    handleApiError(error, res);
  }
});

/**
 * Get quote statistics for a project
 * GET /api/projects/:projectId/quotes/statistics
 */
router.get('/projects/:projectId/quotes/statistics', async (req, res) => {
  try {
    const { projectId } = req.params;

    const stats = await QuoteManager.getQuoteStatistics(projectId);
    
    res.json(stats);

  } catch (error) {
    handleApiError(error, res);
  }
});

/**
 * Regenerate PDF for an existing quote
 * POST /api/quotes/:quoteId/regenerate
 */
router.post('/quotes/:quoteId/regenerate', async (req, res) => {
  try {
    const { quoteId } = req.params;

    const pdfBuffer = await QuoteManager.regenerateQuotePDF(quoteId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="quote-${quoteId}.pdf"`);
    res.send(pdfBuffer);

  } catch (error) {
    if (error instanceof Error) {
      return sendError(res, 'Request failed', error.message, 400);
    }
    handleApiError(error, res);
  }
});

/**
 * Expire old quotes (utility endpoint for cleanup jobs)
 * POST /api/quotes/expire-old
 */
router.post('/quotes/expire-old', async (req, res) => {
  try {
    const expiredCount = await QuoteManager.expireOldQuotes();
    
    res.json({ expiredCount });

  } catch (error) {
    handleApiError(error, res);
  }
});

export default router;