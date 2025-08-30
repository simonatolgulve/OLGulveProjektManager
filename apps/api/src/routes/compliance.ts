import { Router, Request, Response, NextFunction } from 'express';
import { body, param, query, validationResult } from 'express-validator';
import { authenticateToken as authenticateUser, requireRole } from '../middleware/auth';
import { rbacMiddleware } from '../middleware/rbac';
import { 
  enhancedAuditLogger, 
  enhancedAuditMiddleware,
  AuditEventType,
  ComplianceFramework 
} from '../middleware/audit-logger-enhanced';
import { 
  gdprComplianceService, 
  GDPRRight, 
  ConsentType, 
  ExportFormat 
} from '../services/gdpr-compliance';
import { 
  dataRetentionService, 
  DataType 
} from '../services/data-retention';
import { PrismaClient } from '@prisma/client';
import { prisma } from '../lib/prisma';

const router = Router();
// Using singleton prisma instance from lib/prisma

// Security headers for compliance endpoints
const securityHeaders = (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'self'");
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
};

// Apply security headers to all compliance routes
router.use(securityHeaders);

// Validation middleware
const validateRequest = (req: Request, res: Response, next: NextFunction) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ 
      error: 'Validation failed',
      details: errors.array() 
    });
  }
  next();
};

// Rate limiting for sensitive operations
const rateLimiter = new Map<string, { count: number; resetTime: number }>();

const rateLimit = (maxRequests: number = 10, windowMs: number = 60000) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}-${req.path}`;
    const now = Date.now();
    const limit = rateLimiter.get(key);

    if (limit && limit.resetTime > now) {
      if (limit.count >= maxRequests) {
        return res.status(429).json({
          error: 'Too many requests',
          retryAfter: Math.ceil((limit.resetTime - now) / 1000)
        });
      }
      limit.count++;
    } else {
      rateLimiter.set(key, {
        count: 1,
        resetTime: now + windowMs
      });
    }

    next();
  };
};

// ============================================
// AUDIT LOG ENDPOINTS
// ============================================

// Search audit logs
router.get('/audit-logs',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR']),
  enhancedAuditMiddleware(AuditEventType.COMPLIANCE_AUDIT),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('userId').optional().isString(),
    query('eventType').optional().isString(),
    query('threatLevel').optional().isIn(['none', 'low', 'medium', 'high', 'critical']),
    query('complianceFramework').optional().isString(),
    query('limit').optional().isInt({ min: 1, max: 1000 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const filters = {
        startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
        userId: req.query.userId as string,
        eventType: req.query.eventType as AuditEventType,
        threatLevel: req.query.threatLevel as string,
        complianceFramework: req.query.complianceFramework as ComplianceFramework,
        limit: parseInt(req.query.limit as string) || 100,
        offset: parseInt(req.query.offset as string) || 0
      };

      const logs = await enhancedAuditLogger.queryAuditLogs(filters);

      res.json({
        success: true,
        data: logs,
        metadata: {
          total: logs.length,
          limit: filters.limit,
          offset: filters.offset
        }
      });
    } catch (error) {
      console.error('Failed to query audit logs:', error);
      res.status(500).json({
        error: 'Failed to retrieve audit logs',
        message: error.message
      });
    }
  }
);

// Export audit logs
router.post('/audit-logs/export',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR']),
  enhancedAuditMiddleware(AuditEventType.DATA_EXPORT),
  rateLimit(5, 300000), // 5 requests per 5 minutes
  [
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('format').isIn(['json', 'csv', 'pdf']),
    body('filters').optional().isObject()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { startDate, endDate, format, filters } = req.body;

      const exportData = await enhancedAuditLogger.exportAuditLogs(
        {
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          ...filters
        },
        format
      );

      // Set appropriate headers based on format
      const contentTypes = {
        json: 'application/json',
        csv: 'text/csv',
        pdf: 'application/pdf'
      };

      res.setHeader('Content-Type', contentTypes[format]);
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${Date.now()}.${format}"`);
      res.send(exportData);
    } catch (error) {
      console.error('Failed to export audit logs:', error);
      res.status(500).json({
        error: 'Failed to export audit logs',
        message: error.message
      });
    }
  }
);

// Verify audit log integrity
router.get('/audit-logs/:id/verify',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR']),
  enhancedAuditMiddleware(AuditEventType.COMPLIANCE_AUDIT),
  [
    param('id').isString()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const isValid = await enhancedAuditLogger.verifyIntegrity(id);

      res.json({
        success: true,
        logId: id,
        integrityValid: isValid,
        verifiedAt: new Date().toISOString()
      });
    } catch (error) {
      console.error('Failed to verify audit log integrity:', error);
      res.status(500).json({
        error: 'Failed to verify integrity',
        message: error.message
      });
    }
  }
);

// ============================================
// GDPR COMPLIANCE ENDPOINTS
// ============================================

// Export user data (GDPR Article 15 - Right to Access)
router.get('/gdpr/export/:userId',
  authenticateUser,
  enhancedAuditMiddleware(AuditEventType.PRIVACY_DATA_REQUEST),
  rateLimit(10, 3600000), // 10 requests per hour
  [
    param('userId').isString(),
    query('format').optional().isIn(['json', 'csv', 'pdf', 'xml'])
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const format = (req.query.format as ExportFormat) || ExportFormat.JSON;

      // Verify user has permission to export this data
      const requestingUser = (req as any).user;
      if (requestingUser.id !== userId && requestingUser.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only export your own data'
        });
      }

      const exportData = await gdprComplianceService.exportUserData(userId, format);

      // Set appropriate headers
      const contentTypes = {
        json: 'application/json',
        csv: 'text/csv',
        pdf: 'application/pdf',
        xml: 'application/xml'
      };

      res.setHeader('Content-Type', contentTypes[format]);
      res.setHeader('Content-Disposition', `attachment; filename="user-data-${userId}-${Date.now()}.${format}"`);
      res.setHeader('X-GDPR-Export', 'Article-15');
      res.send(exportData);
    } catch (error) {
      console.error('Failed to export user data:', error);
      res.status(500).json({
        error: 'Failed to export user data',
        message: error.message
      });
    }
  }
);

// Request user data erasure (GDPR Article 17 - Right to Erasure)
router.delete('/gdpr/erase/:userId',
  authenticateUser,
  enhancedAuditMiddleware(AuditEventType.PRIVACY_DATA_DELETE),
  rateLimit(3, 86400000), // 3 requests per day
  [
    param('userId').isString(),
    body('verificationToken').isString(),
    body('reason').optional().isString()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { verificationToken, reason } = req.body;

      // Verify user has permission
      const requestingUser = (req as any).user;
      if (requestingUser.id !== userId && requestingUser.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only request erasure of your own data'
        });
      }

      // Generate request ID
      const requestId = `GDPR-ERASE-${Date.now()}`;

      await gdprComplianceService.eraseUserData(userId, requestId, verificationToken);

      res.json({
        success: true,
        message: 'User data has been anonymized',
        requestId,
        completedAt: new Date().toISOString(),
        gdprArticle: 'Article 17 - Right to erasure'
      });
    } catch (error) {
      console.error('Failed to erase user data:', error);
      res.status(500).json({
        error: 'Failed to erase user data',
        message: error.message
      });
    }
  }
);

// Update user consent (GDPR Article 7 - Consent Management)
router.post('/consent/:userId',
  authenticateUser,
  enhancedAuditMiddleware(AuditEventType.PRIVACY_CONSENT_GIVEN),
  [
    param('userId').isString(),
    body('consentType').isIn(Object.values(ConsentType)),
    body('granted').isBoolean()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { consentType, granted } = req.body;

      // Verify user has permission
      const requestingUser = (req as any).user;
      if (requestingUser.id !== userId && requestingUser.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only update your own consent'
        });
      }

      const consent = await gdprComplianceService.updateConsent(
        userId,
        consentType as ConsentType,
        granted,
        req.ip,
        req.headers['user-agent']
      );

      res.json({
        success: true,
        consent,
        gdprArticle: 'Article 7 - Consent'
      });
    } catch (error) {
      console.error('Failed to update consent:', error);
      res.status(500).json({
        error: 'Failed to update consent',
        message: error.message
      });
    }
  }
);

// Get user consents
router.get('/consent/:userId',
  authenticateUser,
  enhancedAuditMiddleware(AuditEventType.DATA_READ),
  [
    param('userId').isString()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;

      // Verify user has permission
      const requestingUser = (req as any).user;
      if (requestingUser.id !== userId && requestingUser.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only view your own consents'
        });
      }

      const consents = await gdprComplianceService.getUserConsents(userId);

      res.json({
        success: true,
        consents,
        totalConsents: consents.length
      });
    } catch (error) {
      console.error('Failed to get user consents:', error);
      res.status(500).json({
        error: 'Failed to retrieve consents',
        message: error.message
      });
    }
  }
);

// Export portable data (GDPR Article 20 - Data Portability)
router.get('/gdpr/portability/:userId',
  authenticateUser,
  enhancedAuditMiddleware(AuditEventType.DATA_EXPORT),
  rateLimit(5, 3600000), // 5 requests per hour
  [
    param('userId').isString()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;

      // Verify user has permission
      const requestingUser = (req as any).user;
      if (requestingUser.id !== userId && requestingUser.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You can only export your own portable data'
        });
      }

      const portableData = await gdprComplianceService.exportPortableData(userId);

      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="portable-data-${userId}-${Date.now()}.json"`);
      res.setHeader('X-GDPR-Export', 'Article-20');
      res.send(portableData);
    } catch (error) {
      console.error('Failed to export portable data:', error);
      res.status(500).json({
        error: 'Failed to export portable data',
        message: error.message
      });
    }
  }
);

// Report data breach
router.post('/gdpr/breach',
  authenticateUser,
  requireRole(['ADMIN', 'DPO']), // Data Protection Officer
  enhancedAuditMiddleware(AuditEventType.PRIVACY_DATA_BREACH),
  [
    body('severity').isIn(['low', 'medium', 'high', 'critical']),
    body('affectedUsers').isArray(),
    body('dataTypes').isArray(),
    body('description').isString(),
    body('cause').optional().isString(),
    body('remediation').optional().isString()
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const breach = {
        id: `BREACH-${Date.now()}`,
        detectedAt: new Date(),
        ...req.body,
        notificationSent: false,
        regulatorNotified: false
      };

      await gdprComplianceService.reportDataBreach(breach);

      res.json({
        success: true,
        message: 'Data breach reported and notification process initiated',
        breachId: breach.id,
        gdprRequirement: '72-hour notification window activated'
      });
    } catch (error) {
      console.error('Failed to report data breach:', error);
      res.status(500).json({
        error: 'Failed to report data breach',
        message: error.message
      });
    }
  }
);

// ============================================
// DATA RETENTION ENDPOINTS
// ============================================

// Get retention policies
router.get('/retention/policies',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR']),
  enhancedAuditMiddleware(AuditEventType.DATA_READ),
  async (req: Request, res: Response) => {
    try {
      const policies = dataRetentionService.getAllPolicies();

      res.json({
        success: true,
        policies,
        totalPolicies: policies.length
      });
    } catch (error) {
      console.error('Failed to get retention policies:', error);
      res.status(500).json({
        error: 'Failed to retrieve retention policies',
        message: error.message
      });
    }
  }
);

// Update retention policy
router.put('/retention/policies/:dataType',
  authenticateUser,
  requireRole(['ADMIN']),
  enhancedAuditMiddleware(AuditEventType.ADMIN_CONFIG_CHANGE),
  [
    param('dataType').isIn(Object.values(DataType)),
    body('retentionDays').optional().isInt({ min: 1 }),
    body('archiveBeforeDelete').optional().isBoolean(),
    body('purgeStrategy').optional().isIn(['soft_delete', 'hard_delete', 'anonymize'])
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { dataType } = req.params;
      const updates = req.body;

      await dataRetentionService.updatePolicy(dataType as DataType, updates);

      res.json({
        success: true,
        message: 'Retention policy updated',
        dataType,
        updates
      });
    } catch (error) {
      console.error('Failed to update retention policy:', error);
      res.status(500).json({
        error: 'Failed to update retention policy',
        message: error.message
      });
    }
  }
);

// Execute retention policy manually
router.post('/retention/execute/:dataType',
  authenticateUser,
  requireRole(['ADMIN']),
  enhancedAuditMiddleware(AuditEventType.SYSTEM_MAINTENANCE),
  rateLimit(1, 3600000), // 1 request per hour
  [
    param('dataType').isIn(Object.values(DataType))
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { dataType } = req.params;

      const report = await dataRetentionService.executePolicyManual(dataType as DataType);

      res.json({
        success: true,
        message: 'Retention policy executed',
        report
      });
    } catch (error) {
      console.error('Failed to execute retention policy:', error);
      res.status(500).json({
        error: 'Failed to execute retention policy',
        message: error.message
      });
    }
  }
);

// ============================================
// COMPLIANCE REPORTS
// ============================================

// Generate compliance report
router.post('/reports',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR', 'DPO']),
  enhancedAuditMiddleware(AuditEventType.COMPLIANCE_REPORT),
  rateLimit(10, 3600000), // 10 requests per hour
  [
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('reportType').isIn(['GDPR', 'SOX', 'ISO27001', 'PCI-DSS', 'HIPAA', 'COMPREHENSIVE']),
    body('format').optional().isIn(['json', 'pdf'])
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { startDate, endDate, reportType, format = 'json' } = req.body;

      // Generate different types of compliance reports
      let report: any;

      if (reportType === 'COMPREHENSIVE') {
        // Generate comprehensive report covering all frameworks
        report = {
          generatedAt: new Date(),
          period: { start: startDate, end: endDate },
          frameworks: {},
          summary: {
            totalAuditEvents: 0,
            criticalEvents: 0,
            dataBreaches: 0,
            gdprRequests: 0,
            retentionExecutions: 0
          },
          recommendations: []
        };

        // Add reports for each framework
        for (const framework of ['GDPR', 'SOX', 'ISO27001', 'PCI-DSS']) {
          const frameworkReport = await enhancedAuditLogger.generateComplianceReport(
            new Date(startDate),
            new Date(endDate),
            framework as any
          );
          report.frameworks[framework] = frameworkReport;
        }
      } else {
        // Generate specific framework report
        report = await enhancedAuditLogger.generateComplianceReport(
          new Date(startDate),
          new Date(endDate),
          reportType as any
        );
      }

      // Format response based on requested format
      if (format === 'pdf') {
        // Generate PDF report (would need PDF generation library)
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="compliance-report-${reportType}-${Date.now()}.pdf"`);
        // res.send(pdfBuffer);
        res.json({ message: 'PDF generation not implemented yet', report });
      } else {
        res.json({
          success: true,
          reportType,
          report
        });
      }
    } catch (error) {
      console.error('Failed to generate compliance report:', error);
      res.status(500).json({
        error: 'Failed to generate compliance report',
        message: error.message
      });
    }
  }
);

// Get compliance status dashboard
router.get('/dashboard',
  authenticateUser,
  requireRole(['ADMIN', 'AUDITOR', 'DPO']),
  enhancedAuditMiddleware(AuditEventType.DATA_READ),
  async (req: Request, res: Response) => {
    try {
      // Calculate compliance metrics
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      // Get recent audit events
      const recentAudits = await enhancedAuditLogger.queryAuditLogs({
        startDate: thirtyDaysAgo,
        endDate: now,
        limit: 1000
      });

      // Calculate metrics
      const metrics = {
        auditCoverage: {
          totalEvents: recentAudits.length,
          byEventType: {},
          byThreatLevel: {}
        },
        gdprCompliance: {
          dataRequests: 0,
          erasureRequests: 0,
          consentUpdates: 0,
          dataBreaches: 0,
          avgResponseTime: 0
        },
        retentionCompliance: {
          policiesActive: dataRetentionService.getAllPolicies().length,
          lastExecution: null,
          upcomingDeletions: 0
        },
        securityPosture: {
          criticalEvents: 0,
          failedAuthentications: 0,
          anomaliesDetected: 0,
          integrityChecks: 0
        },
        recommendations: []
      };

      // Process audit events for metrics
      for (const event of recentAudits) {
        // Count by event type
        metrics.auditCoverage.byEventType[event.eventType] = 
          (metrics.auditCoverage.byEventType[event.eventType] || 0) + 1;

        // Count by threat level
        metrics.auditCoverage.byThreatLevel[event.threatLevel] = 
          (metrics.auditCoverage.byThreatLevel[event.threatLevel] || 0) + 1;

        // GDPR metrics
        if (event.eventType === AuditEventType.PRIVACY_DATA_REQUEST) {
          metrics.gdprCompliance.dataRequests++;
        }
        if (event.eventType === AuditEventType.PRIVACY_DATA_DELETE) {
          metrics.gdprCompliance.erasureRequests++;
        }
        if (event.eventType === AuditEventType.PRIVACY_DATA_BREACH) {
          metrics.gdprCompliance.dataBreaches++;
        }

        // Security metrics
        if (event.threatLevel === 'critical') {
          metrics.securityPosture.criticalEvents++;
        }
        if (event.eventType === AuditEventType.AUTH_FAILED) {
          metrics.securityPosture.failedAuthentications++;
        }
        if (event.anomalyDetected) {
          metrics.securityPosture.anomaliesDetected++;
        }
      }

      // Generate recommendations
      if (metrics.securityPosture.criticalEvents > 5) {
        metrics.recommendations.push('High number of critical events detected - immediate review recommended');
      }
      if (metrics.securityPosture.failedAuthentications > 100) {
        metrics.recommendations.push('Excessive failed authentication attempts - consider implementing rate limiting');
      }
      if (metrics.gdprCompliance.dataBreaches > 0) {
        metrics.recommendations.push('Data breaches detected - ensure 72-hour notification compliance');
      }

      res.json({
        success: true,
        dashboard: {
          lastUpdated: new Date(),
          period: { start: thirtyDaysAgo, end: now },
          metrics,
          complianceScore: calculateComplianceScore(metrics),
          nextActions: [
            'Review critical events',
            'Update retention policies',
            'Conduct security audit'
          ]
        }
      });
    } catch (error) {
      console.error('Failed to generate compliance dashboard:', error);
      res.status(500).json({
        error: 'Failed to generate compliance dashboard',
        message: error.message
      });
    }
  }
);

// Helper function to calculate compliance score
function calculateComplianceScore(metrics: any): number {
  let score = 100;

  // Deduct points for issues
  score -= metrics.securityPosture.criticalEvents * 2;
  score -= metrics.gdprCompliance.dataBreaches * 10;
  score -= (metrics.securityPosture.failedAuthentications > 100 ? 5 : 0);
  score -= (metrics.securityPosture.anomaliesDetected * 1);

  // Ensure score is between 0 and 100
  return Math.max(0, Math.min(100, score));
}

// Error handling middleware for compliance routes
router.use((error: any, req: Request, res: Response, next: NextFunction) => {
  // Log the error
  enhancedAuditLogger.logEvent(
    AuditEventType.SYSTEM_ERROR,
    req,
    res,
    {
      metadata: {
        error: {
          message: error.message,
          stack: error.stack,
          code: error.code
        }
      }
    }
  );

  res.status(error.status || 500).json({
    error: 'Compliance operation failed',
    message: error.message,
    requestId: req.headers['x-request-id']
  });
});

export default router;