import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../../middleware/auth';
import { validateRequest } from '../../middleware/validation';
import { z } from 'zod';
import { createSuccessResponse, createErrorResponse } from '../../lib/api-response';
import { prisma } from '../../lib/prisma';

const router = Router();
// Using singleton prisma instance from lib/prisma

// Validation schemas
const recordTestResultSchema = z.object({
  featureId: z.string().min(1),
  testSuite: z.string().min(1).max(200),
  testType: z.enum(['UNIT', 'INTEGRATION', 'E2E', 'PERFORMANCE', 'SECURITY', 'ACCESSIBILITY']),
  status: z.enum(['PASSED', 'FAILED', 'SKIPPED', 'ERROR']),
  coverage: z.number().min(0).max(100).optional(),
  duration: z.number().min(0).optional(),
  details: z.record(z.string(), z.any()).optional(),
  artifactUrl: z.string().url().optional(),
  buildId: z.string().optional(),
  commitSha: z.string().optional()
});

const testResultQuerySchema = z.object({
  featureId: z.string().optional(),
  testType: z.enum(['UNIT', 'INTEGRATION', 'E2E', 'PERFORMANCE', 'SECURITY', 'ACCESSIBILITY']).optional(),
  status: z.enum(['PASSED', 'FAILED', 'SKIPPED', 'ERROR']).optional(),
  testSuite: z.string().optional(),
  buildId: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.string().default('1').transform(val => parseInt(val, 10)),
  limit: z.string().default('50').transform(val => parseInt(val, 10))
});

// POST /api/governance/test-results - Record test result
router.post('/', authenticateToken, validateRequest(recordTestResultSchema), async (req, res) => {
  try {
    // Verify feature exists
    const feature = await prisma.feature.findUnique({
      where: { id: req.body.featureId }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    const testResult = await prisma.testResult.create({
      data: req.body,
      include: {
        feature: {
          select: { id: true, key: true, name: true, status: true }
        }
      }
    });

    res.status(201).json(createSuccessResponse(testResult));
  } catch (error) {
    console.error('Error recording test result:', error);
    res.status(500).json(createErrorResponse('Failed to record test result', 500));
  }
});

// GET /api/governance/test-results - Get test results with filtering
router.get('/', authenticateToken, async (req, res) => {
  try {
    const query = testResultQuerySchema.parse(req.query);
    
    const where: any = {};
    
    if (query.featureId) {
      where.featureId = query.featureId;
    }
    
    if (query.testType) {
      where.testType = query.testType;
    }
    
    if (query.status) {
      where.status = query.status;
    }
    
    if (query.testSuite) {
      where.testSuite = { contains: query.testSuite, mode: 'insensitive' };
    }
    
    if (query.buildId) {
      where.buildId = query.buildId;
    }
    
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    const skip = (query.page - 1) * query.limit;

    const [results, total] = await Promise.all([
      prisma.testResult.findMany({
        where,
        include: {
          feature: {
            select: { id: true, key: true, name: true, status: true, category: true }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit
      }),
      prisma.testResult.count({ where })
    ]);

    res.json(createSuccessResponse({
      results,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit)
      }
    }));
  } catch (error) {
    console.error('Error fetching test results:', error);
    res.status(500).json(createErrorResponse('Failed to fetch test results', 500));
  }
});

// GET /api/governance/test-results/:id - Get test result by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const testResult = await prisma.testResult.findUnique({
      where: { id: req.params.id },
      include: {
        feature: {
          select: { 
            id: true, 
            key: true, 
            name: true, 
            status: true, 
            category: true,
            version: true 
          }
        }
      }
    });

    if (!testResult) {
      return res.status(404).json(createErrorResponse('Test result not found', 404));
    }

    res.json(createSuccessResponse(testResult));
  } catch (error) {
    console.error('Error fetching test result:', error);
    res.status(500).json(createErrorResponse('Failed to fetch test result', 500));
  }
});

// GET /api/governance/test-results/feature/:featureId/summary - Get test summary for feature
router.get('/feature/:featureId/summary', authenticateToken, async (req, res) => {
  try {
    const feature = await prisma.feature.findUnique({
      where: { id: req.params.featureId },
      select: { id: true, key: true, name: true, status: true }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    // Get test statistics
    const testStats = await prisma.testResult.groupBy({
      by: ['testType', 'status'],
      where: { featureId: req.params.featureId },
      _count: { _all: true }
    });

    // Get latest test results for each test type
    const latestResults = await Promise.all([
      'UNIT', 'INTEGRATION', 'E2E', 'PERFORMANCE', 'SECURITY', 'ACCESSIBILITY'
    ].map(async (testType) => {
      const latest = await prisma.testResult.findFirst({
        where: { 
          featureId: req.params.featureId,
          testType: testType as any
        },
        orderBy: { createdAt: 'desc' }
      });
      
      return latest ? { testType, ...latest } : null;
    }));

    // Calculate overall coverage
    const coverageResults = await prisma.testResult.findMany({
      where: { 
        featureId: req.params.featureId,
        coverage: { not: null }
      },
      select: { testType: true, coverage: true, createdAt: true },
      orderBy: { createdAt: 'desc' }
    });

    // Get latest coverage for each test type
    const coverageByType: Record<string, number> = {};
    const seenTypes = new Set<string>();
    
    for (const result of coverageResults) {
      if (!seenTypes.has(result.testType) && result.coverage !== null) {
        coverageByType[result.testType] = result.coverage;
        seenTypes.add(result.testType);
      }
    }

    // Calculate overall test health
    const totalTests = testStats.reduce((sum, stat) => sum + stat._count._all, 0);
    const passedTests = testStats
      .filter(stat => stat.status === 'PASSED')
      .reduce((sum, stat) => sum + stat._count._all, 0);
    const failedTests = testStats
      .filter(stat => stat.status === 'FAILED')
      .reduce((sum, stat) => sum + stat._count._all, 0);

    const passRate = totalTests > 0 ? (passedTests / totalTests) * 100 : 0;
    const failRate = totalTests > 0 ? (failedTests / totalTests) * 100 : 0;

    // Determine overall test status
    let overallStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' = 'HEALTHY';
    if (failRate > 20) {
      overallStatus = 'CRITICAL';
    } else if (failRate > 5 || passRate < 80) {
      overallStatus = 'WARNING';
    }

    // Check if feature is ready for production
    const latestOfEachType = latestResults.filter(Boolean);
    const criticalTestsPassed = latestOfEachType
      .filter(result => ['UNIT', 'INTEGRATION', 'E2E'].includes(result!.testType))
      .every(result => result!.status === 'PASSED');

    const readyForProduction = criticalTestsPassed && passRate >= 90;

    res.json(createSuccessResponse({
      feature,
      summary: {
        totalTests,
        passedTests,
        failedTests,
        passRate: Math.round(passRate * 100) / 100,
        failRate: Math.round(failRate * 100) / 100,
        overallStatus,
        readyForProduction
      },
      testsByType: testStats.reduce((acc, stat) => {
        const key = `${stat.testType}_${stat.status}`;
        acc[key] = stat._count._all;
        return acc;
      }, {} as Record<string, number>),
      latestResults: latestOfEachType,
      coverage: coverageByType,
      overallCoverage: Object.keys(coverageByType).length > 0 
        ? Math.round(Object.values(coverageByType).reduce((sum, cov) => sum + cov, 0) / Object.keys(coverageByType).length * 100) / 100
        : 0
    }));
  } catch (error) {
    console.error('Error fetching test summary:', error);
    res.status(500).json(createErrorResponse('Failed to fetch test summary', 500));
  }
});

// GET /api/governance/test-results/build/:buildId - Get all test results for a build
router.get('/build/:buildId', authenticateToken, async (req, res) => {
  try {
    const results = await prisma.testResult.findMany({
      where: { buildId: req.params.buildId },
      include: {
        feature: {
          select: { id: true, key: true, name: true, status: true, category: true }
        }
      },
      orderBy: [
        { testType: 'asc' },
        { testSuite: 'asc' }
      ]
    });

    if (results.length === 0) {
      return res.status(404).json(createErrorResponse('No test results found for build', 404));
    }

    // Calculate build statistics
    const totalTests = results.length;
    const passedTests = results.filter(r => r.status === 'PASSED').length;
    const failedTests = results.filter(r => r.status === 'FAILED').length;
    const skippedTests = results.filter(r => r.status === 'SKIPPED').length;
    const errorTests = results.filter(r => r.status === 'ERROR').length;

    const passRate = (passedTests / totalTests) * 100;
    const totalDuration = results.reduce((sum, r) => sum + (r.duration || 0), 0);

    // Group by test type
    const resultsByType = results.reduce((acc, result) => {
      if (!acc[result.testType]) {
        acc[result.testType] = [];
      }
      acc[result.testType].push(result);
      return acc;
    }, {} as Record<string, any[]>);

    // Coverage summary
    const coverageResults = results.filter(r => r.coverage !== null);
    const avgCoverage = coverageResults.length > 0
      ? coverageResults.reduce((sum, r) => sum + r.coverage!, 0) / coverageResults.length
      : 0;

    res.json(createSuccessResponse({
      buildId: req.params.buildId,
      summary: {
        totalTests,
        passedTests,
        failedTests,
        skippedTests,
        errorTests,
        passRate: Math.round(passRate * 100) / 100,
        totalDuration,
        avgCoverage: Math.round(avgCoverage * 100) / 100
      },
      resultsByType,
      allResults: results
    }));
  } catch (error) {
    console.error('Error fetching build test results:', error);
    res.status(500).json(createErrorResponse('Failed to fetch build test results', 500));
  }
});

// POST /api/governance/test-results/validate-feature/:featureId - Validate if feature is ready for deployment
router.post('/validate-feature/:featureId', authenticateToken, async (req, res) => {
  try {
    const feature = await prisma.feature.findUnique({
      where: { id: req.params.featureId },
      select: { id: true, key: true, name: true, status: true }
    });

    if (!feature) {
      return res.status(404).json(createErrorResponse('Feature not found', 404));
    }

    // Get latest test results for each critical test type
    const criticalTestTypes = ['UNIT', 'INTEGRATION', 'E2E'];
    const latestResults = await Promise.all(
      criticalTestTypes.map(async (testType) => {
        return await prisma.testResult.findFirst({
          where: { 
            featureId: req.params.featureId,
            testType: testType as any
          },
          orderBy: { createdAt: 'desc' }
        });
      })
    );

    const validationResult = {
      featureId: req.params.featureId,
      feature,
      isValid: true,
      errors: [] as string[],
      warnings: [] as string[],
      requirements: {
        unitTests: false,
        integrationTests: false,
        e2eTests: false,
        minimumCoverage: false,
        noFailingTests: false
      },
      testResults: latestResults.filter(Boolean)
    };

    // Check each requirement
    const unitTest = latestResults[0];
    const integrationTest = latestResults[1];
    const e2eTest = latestResults[2];

    // Unit tests requirement
    if (!unitTest) {
      validationResult.errors.push('No unit test results found');
      validationResult.isValid = false;
    } else if (unitTest.status !== 'PASSED') {
      validationResult.errors.push('Unit tests are not passing');
      validationResult.isValid = false;
    } else {
      validationResult.requirements.unitTests = true;
    }

    // Integration tests requirement
    if (!integrationTest) {
      validationResult.errors.push('No integration test results found');
      validationResult.isValid = false;
    } else if (integrationTest.status !== 'PASSED') {
      validationResult.errors.push('Integration tests are not passing');
      validationResult.isValid = false;
    } else {
      validationResult.requirements.integrationTests = true;
    }

    // E2E tests requirement
    if (!e2eTest) {
      validationResult.warnings.push('No E2E test results found');
    } else if (e2eTest.status !== 'PASSED') {
      validationResult.errors.push('E2E tests are not passing');
      validationResult.isValid = false;
    } else {
      validationResult.requirements.e2eTests = true;
    }

    // Coverage requirement (minimum 80%)
    const coverageTests = latestResults.filter(r => r && r.coverage !== null);
    if (coverageTests.length === 0) {
      validationResult.warnings.push('No coverage data available');
    } else {
      const avgCoverage = coverageTests.reduce((sum, r) => sum + r!.coverage!, 0) / coverageTests.length;
      if (avgCoverage < 80) {
        validationResult.warnings.push(`Coverage is below 80% (current: ${avgCoverage.toFixed(1)}%)`);
      } else {
        validationResult.requirements.minimumCoverage = true;
      }
    }

    // Check for any recent failing tests
    const recentFailures = await prisma.testResult.findMany({
      where: {
        featureId: req.params.featureId,
        status: 'FAILED',
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // Last 24 hours
        }
      }
    });

    if (recentFailures.length === 0) {
      validationResult.requirements.noFailingTests = true;
    } else {
      validationResult.warnings.push(`${recentFailures.length} test failures in the last 24 hours`);
    }

    // Final recommendation
    const recommendation = validationResult.isValid 
      ? (validationResult.warnings.length === 0 ? 'DEPLOY' : 'DEPLOY_WITH_CAUTION')
      : 'DO_NOT_DEPLOY';

    res.json(createSuccessResponse({
      ...validationResult,
      recommendation
    }));
  } catch (error) {
    console.error('Error validating feature:', error);
    res.status(500).json(createErrorResponse('Failed to validate feature', 500));
  }
});

// DELETE /api/governance/test-results/:id - Delete test result
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const testResult = await prisma.testResult.findUnique({
      where: { id: req.params.id }
    });

    if (!testResult) {
      return res.status(404).json(createErrorResponse('Test result not found', 404));
    }

    await prisma.testResult.delete({
      where: { id: req.params.id }
    });

    res.json(createSuccessResponse({ message: 'Test result deleted successfully' }));
  } catch (error) {
    console.error('Error deleting test result:', error);
    res.status(500).json(createErrorResponse('Failed to delete test result', 500));
  }
});

export default router;