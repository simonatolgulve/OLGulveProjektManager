import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { sendError, sendSuccess, sendValidationError, handleApiError } from '../lib/api-response';
import { TimeImportService } from '../services/time-import';
import { timeImportQuerySchema, csvUploadSchema } from '@olgulve/shared/validation';
import { authenticateToken } from '../middleware/auth';

// Multer configuration for CSV files
const storage = multer.memoryStorage();

const csvFileFilter = (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  // Accept CSV files and text files
  const allowedTypes = [
    'text/csv',
    'application/csv',
    'text/plain' // Some systems send CSV as text/plain
  ];
  
  // Also check file extension
  const allowedExtensions = ['.csv', '.txt'];
  const fileExtension = file.originalname.toLowerCase().substring(file.originalname.lastIndexOf('.'));
  
  if (allowedTypes.includes(file.mimetype) || allowedExtensions.includes(fileExtension)) {
    cb(null, true);
  } else {
    cb(new Error('Only CSV files are allowed'));
  }
};

const csvUpload = multer({
  storage,
  fileFilter: csvFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit for CSV files
  }
});

const router = Router();

/**
 * POST /api/time-imports/upload
 * Upload and process a CSV file with time entries
 */
router.post('/upload', authenticateToken, csvUpload.single('file'), async (req: Request, res: Response) => {
  try {
    // Check if file was provided
    if (!req.file) {
      return sendError(res, 'Validation Error', 'No CSV file provided', 400);
    }

    // Validate file size
    if (req.file.size > 10 * 1024 * 1024) {
      return sendError(res, 'File Too Large', 'CSV file size exceeds 10MB limit', 400);
    }

    // Get user ID from authenticated request
    const userId = (req as any).user?.id;
    if (!userId) {
      return sendError(res, 'Authentication Error', 'User not authenticated', 401);
    }

    // Generate unique filename
    const timestamp = Date.now();
    const fileName = `time_import_${timestamp}_${req.file.originalname}`;

    console.log(`Processing time import: ${fileName} (${req.file.size} bytes) for user ${userId}`);

    // Process the CSV import
    const result = await TimeImportService.processTimeImport(
      req.file.buffer,
      fileName,
      req.file.originalname,
      userId
    );

    // Return success response with detailed results
    return sendSuccess(res, {
      importId: result.importId,
      status: result.status,
      summary: {
        totalRows: result.totalRows,
        successfulRows: result.successfulRows,
        failedRows: result.failedRows,
        successRate: result.totalRows > 0 ? (result.successfulRows / result.totalRows * 100).toFixed(1) + '%' : '0%'
      },
      createdEntries: result.createdEntries.length,
      errors: result.errors.length,
      errorReport: result.errorReport,
      message: result.status === 'COMPLETED' 
        ? 'CSV import completed successfully'
        : result.status === 'PARTIAL'
        ? 'CSV import completed with some errors'
        : 'CSV import failed'
    }, 201);

  } catch (error) {
    console.error('Time import upload error:', error);
    
    if (error instanceof z.ZodError) {
      return sendValidationError(res, error.issues[0].message);
    }
    
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return sendError(res, 'File Too Large', 'CSV file size exceeds 10MB limit', 400);
      }
      return sendError(res, 'Upload Error', error.message, 400);
    }
    
    if (error.message.includes('Only CSV files are allowed')) {
      return sendValidationError(res, 'Only CSV files are allowed');
    }
    
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-imports
 * Get time import history with pagination and filtering
 */
router.get('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    // Parse and validate query parameters
    const query = timeImportQuerySchema.parse(req.query);
    
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;
    
    // Admins can see all imports, users can only see their own
    const uploadedById = userRole === 'ADMIN' ? undefined : userId;
    
    const result = await TimeImportService.getImportHistory(
      query.page,
      query.pageSize,
      query.status,
      uploadedById
    );

    return sendSuccess(res, result);

  } catch (error) {
    console.error('Get import history error:', error);
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-imports/:id
 * Get detailed information about a specific import
 */
router.get('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    const importDetails = await TimeImportService.getImportDetails(id);
    
    // Check permissions - admins can see all, users can only see their own
    if (userRole !== 'ADMIN' && importDetails.uploadedById !== userId) {
      return sendError(res, 'Forbidden', 'Access denied to this import', 403);
    }

    return sendSuccess(res, importDetails);

  } catch (error) {
    console.error('Get import details error:', error);
    
    if (error.message === 'Import not found') {
      return sendError(res, 'Not Found', 'Import not found', 404);
    }
    
    return handleApiError(error, res);
  }
});

/**
 * DELETE /api/time-imports/:id
 * Delete an import and its associated time entries
 */
router.delete('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;

    const result = await TimeImportService.deleteImport(id, userId);
    return sendSuccess(res, result);

  } catch (error) {
    console.error('Delete import error:', error);
    
    if (error.message === 'Import not found') {
      return sendError(res, 'Not Found', 'Import not found', 404);
    }
    
    if (error.message === 'Insufficient permissions to delete this import') {
      return sendError(res, 'Forbidden', 'Insufficient permissions to delete this import', 403);
    }
    
    return handleApiError(error, res);
  }
});

/**
 * POST /api/time-imports/:id/retry
 * Retry a failed import
 */
router.post('/:id/retry', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;

    // Check permissions - only admins or the uploader can retry
    const importRecord = await prisma.timeImport.findUnique({
      where: { id }
    });

    if (!importRecord) {
      return sendError(res, 'Not Found', 'Import not found', 404);
    }

    if (userRole !== 'ADMIN' && importRecord.uploadedById !== userId) {
      return sendError(res, 'Forbidden', 'Insufficient permissions to retry this import', 403);
    }

    const result = await TimeImportService.retryImport(id);
    return sendSuccess(res, result);

  } catch (error) {
    console.error('Retry import error:', error);
    
    if (error.message === 'Import not found') {
      return sendError(res, 'Not Found', 'Import not found', 404);
    }
    
    if (error.message === 'Only failed imports can be retried') {
      return sendError(res, 'Bad Request', 'Only failed imports can be retried', 400);
    }
    
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-imports/template/download
 * Download CSV template for time imports
 */
router.get('/template/download', authenticateToken, async (req: Request, res: Response) => {
  try {
    // Create CSV template with headers and example data
    const csvTemplate = [
      'date,startTime,endTime,userEmail,projectId,description,hourlyRate',
      '2024-01-15,09:00,17:00,john.doe@company.com,clr123456789,Flooring installation work,750.00',
      '2024-01-16,08:30,16:30,jane.smith@company.com,clr123456789,Quality control inspection,650.00'
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="time_import_template.csv"');
    res.send(csvTemplate);

  } catch (error) {
    console.error('Download template error:', error);
    return handleApiError(error, res);
  }
});

/**
 * GET /api/time-imports/stats/summary
 * Get import statistics summary
 */
router.get('/stats/summary', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;
    
    // Build where clause based on user role
    const where = userRole === 'ADMIN' ? {} : { uploadedById: userId };
    
    // Get import statistics
    const [totalImports, stats] = await Promise.all([
      prisma.timeImport.count({ where }),
      prisma.timeImport.groupBy({
        by: ['status'],
        where,
        _count: { status: true },
        _sum: {
          totalRows: true,
          successfulRows: true,
          failedRows: true
        }
      })
    ]);

    // Get recent imports
    const recentImports = await prisma.timeImport.findMany({
      where,
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        originalName: true,
        status: true,
        totalRows: true,
        successfulRows: true,
        failedRows: true,
        createdAt: true
      }
    });

    // Get total time entries created from imports
    const totalTimeEntries = await prisma.timeEntry.count({
      where: {
        importId: { not: null },
        ...(userRole !== 'ADMIN' && {
          import: { uploadedById: userId }
        })
      }
    });

    const summary = {
      totalImports,
      totalTimeEntries,
      statusBreakdown: stats.reduce((acc, stat) => {
        acc[stat.status] = {
          count: stat._count.status,
          totalRows: stat._sum.totalRows || 0,
          successfulRows: stat._sum.successfulRows || 0,
          failedRows: stat._sum.failedRows || 0
        };
        return acc;
      }, {} as any),
      recentImports
    };

    return sendSuccess(res, summary);

  } catch (error) {
    console.error('Get import stats error:', error);
    return handleApiError(error, res);
  }
});

export default router;