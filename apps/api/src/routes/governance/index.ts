import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../../middleware/auth';
import { createSuccessResponse, createErrorResponse } from '../../lib/api-response';

// Import sub-routers
import featuresRouter from './features';
import releasesRouter from './releases';
import changeFreezeRouter from './change-freeze';
import uptimeRouter from './uptime';
import testResultsRouter from './test-results';
import { prisma } from '../../lib/prisma';

const router = Router();
// Using singleton prisma instance from lib/prisma

// Mount sub-routers
router.use('/features', featuresRouter);
router.use('/releases', releasesRouter);
router.use('/change-freeze', changeFreezeRouter);
router.use('/uptime', uptimeRouter);
router.use('/test-results', testResultsRouter);

// GET /api/governance - Dashboard overview
router.get('/', authenticateToken, async (req, res) => {
  try {
    // Get summary statistics
    const [
      featureStats,
      releaseStats,
      activeFreezes,
      recentTestResults,
      systemStatus
    ] = await Promise.all([
      // Feature statistics
      prisma.feature.groupBy({
        by: ['status'],
        _count: { _all: true }
      }),
      
      // Release statistics
      prisma.release.groupBy({
        by: ['status'],
        _count: { _all: true }
      }),
      
      // Active change freezes
      prisma.changeFreeze.count({
        where: {
          status: 'ACTIVE',
          startDate: { lte: new Date() },
          endDate: { gte: new Date() }
        }
      }),
      
      // Recent test results (last 24 hours)
      prisma.testResult.groupBy({
        by: ['status'],
        where: {
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
          }
        },
        _count: { _all: true }
      }),
      
      // Current system status
      getSystemStatus()
    ]);

    // Recent activity
    const recentActivity = await getRecentActivity();

    // Calculate key metrics
    const totalFeatures = featureStats.reduce((sum, stat) => sum + stat._count._all, 0);
    const productionFeatures = featureStats.find(s => s.status === 'PRODUCTION')?._count._all || 0;
    const totalReleases = releaseStats.reduce((sum, stat) => sum + stat._count._all, 0);
    const deployedReleases = releaseStats.find(s => s.status === 'DEPLOYED')?._count._all || 0;

    // Test health
    const totalTests = recentTestResults.reduce((sum, stat) => sum + stat._count._all, 0);
    const passedTests = recentTestResults.find(s => s.status === 'PASSED')?._count._all || 0;
    const testPassRate = totalTests > 0 ? (passedTests / totalTests) * 100 : 0;

    res.json(createSuccessResponse({
      summary: {
        features: {
          total: totalFeatures,
          production: productionFeatures,
          byStatus: featureStats.reduce((acc, stat) => {
            acc[stat.status] = stat._count._all;
            return acc;
          }, {} as Record<string, number>)
        },
        releases: {
          total: totalReleases,
          deployed: deployedReleases,
          byStatus: releaseStats.reduce((acc, stat) => {
            acc[stat.status] = stat._count._all;
            return acc;
          }, {} as Record<string, number>)
        },
        governance: {
          activeFreezes,
          testPassRate: Math.round(testPassRate * 100) / 100,
          systemStatus: systemStatus.overallStatus
        }
      },
      systemStatus,
      recentActivity
    }));
  } catch (error) {
    console.error('Error fetching governance dashboard:', error);
    res.status(500).json(createErrorResponse('Failed to fetch governance dashboard', 500));
  }
});

// GET /api/governance/dashboard/metrics - Detailed metrics
router.get('/dashboard/metrics', authenticateToken, async (req, res) => {
  try {
    const { timeframe = '30d' } = req.query;
    
    // Calculate date range
    const now = new Date();
    const timeframes: Record<string, number> = {
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '90d': 90 * 24 * 60 * 60 * 1000
    };
    
    const duration = timeframes[timeframe as string] || timeframes['30d'];
    const startDate = new Date(now.getTime() - duration);

    // Feature lifecycle metrics
    const featureStatusChanges = await prisma.featureStatusHistory.findMany({
      where: {
        createdAt: { gte: startDate }
      },
      include: {
        feature: {
          select: { category: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // Release frequency
    const releases = await prisma.release.findMany({
      where: {
        createdAt: { gte: startDate }
      },
      select: {
        id: true,
        version: true,
        releaseType: true,
        status: true,
        actualDate: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    // Test trends
    const testTrends = await prisma.testResult.groupBy({
      by: ['testType', 'status'],
      where: {
        createdAt: { gte: startDate }
      },
      _count: { _all: true },
      _avg: { coverage: true }
    });

    // Uptime metrics
    const uptimeMetrics = await calculateUptimeMetrics(startDate, now);

    // Change freeze impact
    const freezeViolations = await prisma.freezeViolation.count({
      where: {
        createdAt: { gte: startDate }
      }
    });

    res.json(createSuccessResponse({
      timeframe,
      period: { start: startDate, end: now },
      metrics: {
        featureDeployments: featureStatusChanges.filter(
          change => change.toStatus === 'PRODUCTION'
        ).length,
        releaseFrequency: releases.length,
        testTrends,
        uptimeMetrics,
        freezeViolations,
        releasesByType: releases.reduce((acc, release) => {
          acc[release.releaseType] = (acc[release.releaseType] || 0) + 1;
          return acc;
        }, {} as Record<string, number>)
      },
      trends: {
        featuresOverTime: groupByDate(featureStatusChanges, 'createdAt'),
        releasesOverTime: groupByDate(releases, 'createdAt'),
        testResultsOverTime: await getTestResultsTrend(startDate, now)
      }
    }));
  } catch (error) {
    console.error('Error fetching governance metrics:', error);
    res.status(500).json(createErrorResponse('Failed to fetch governance metrics', 500));
  }
});

// GET /api/governance/health - System health check
router.get('/health', async (req, res) => {
  try {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: false,
        governance: true
      },
      checks: {
        featureTracking: false,
        releaseManagement: false,
        testIntegration: false,
        uptimeMonitoring: false
      }
    };

    try {
      // Test database connection
      await prisma.$queryRaw`SELECT 1`;
      health.services.database = true;

      // Test governance components
      const [featureCount, releaseCount, testCount] = await Promise.all([
        prisma.feature.count(),
        prisma.release.count(),
        prisma.testResult.count()
      ]);

      health.checks.featureTracking = featureCount >= 0;
      health.checks.releaseManagement = releaseCount >= 0;
      health.checks.testIntegration = testCount >= 0;
      health.checks.uptimeMonitoring = true;

    } catch (error) {
      health.status = 'unhealthy';
      console.error('Governance health check failed:', error);
    }

    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(createSuccessResponse(health));
  } catch (error) {
    res.status(503).json(createErrorResponse('Health check failed', 503));
  }
});

// Helper functions

async function getSystemStatus() {
  try {
    // Get latest status for each service
    const services = await prisma.systemUptime.groupBy({
      by: ['service'],
      _max: { timestamp: true }
    });

    const currentStatus = await Promise.all(
      services.map(async (serviceGroup) => {
        const latestRecord = await prisma.systemUptime.findFirst({
          where: {
            service: serviceGroup.service,
            timestamp: serviceGroup._max.timestamp!
          }
        });
        return latestRecord;
      })
    );

    const statusPriority = { DOWN: 4, DEGRADED: 3, MAINTENANCE: 2, UP: 1 };
    const overallStatus = currentStatus.reduce((worst, current) => {
      if (!current) return worst;
      return statusPriority[current.status] > statusPriority[worst] 
        ? current.status 
        : worst;
    }, 'UP');

    return {
      overallStatus,
      services: currentStatus.filter(Boolean),
      lastUpdated: Math.max(...currentStatus.map(s => s?.timestamp?.getTime() || 0))
    };
  } catch (error) {
    return {
      overallStatus: 'UNKNOWN',
      services: [],
      lastUpdated: Date.now()
    };
  }
}

async function getRecentActivity() {
  const activities = [];

  // Recent feature status changes
  const recentFeatureChanges = await prisma.featureStatusHistory.findMany({
    take: 5,
    orderBy: { createdAt: 'desc' },
    include: {
      feature: { select: { key: true, name: true } },
      changedBy: { select: { name: true, email: true } }
    }
  });

  activities.push(...recentFeatureChanges.map(change => ({
    type: 'feature_status_change',
    timestamp: change.createdAt,
    description: `${change.feature.name} status changed to ${change.toStatus}`,
    user: change.changedBy?.name || 'System',
    metadata: {
      featureKey: change.feature.key,
      fromStatus: change.fromStatus,
      toStatus: change.toStatus
    }
  })));

  // Recent releases
  const recentReleases = await prisma.release.findMany({
    take: 3,
    orderBy: { createdAt: 'desc' },
    include: {
      createdBy: { select: { name: true, email: true } }
    }
  });

  activities.push(...recentReleases.map(release => ({
    type: 'release_created',
    timestamp: release.createdAt,
    description: `Release ${release.version} created: ${release.title}`,
    user: release.createdBy.name,
    metadata: {
      version: release.version,
      status: release.status,
      releaseType: release.releaseType
    }
  })));

  // Sort by timestamp and return latest 10
  return activities
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, 10);
}

async function calculateUptimeMetrics(startDate: Date, endDate: Date) {
  const records = await prisma.systemUptime.findMany({
    where: {
      timestamp: { gte: startDate, lte: endDate }
    }
  });

  if (records.length === 0) {
    return { availability: 0, avgResponseTime: 0 };
  }

  const upRecords = records.filter(r => r.status === 'UP').length;
  const availability = (upRecords / records.length) * 100;

  const responseTimes = records
    .filter(r => r.responseTime !== null)
    .map(r => r.responseTime!);
  const avgResponseTime = responseTimes.length > 0
    ? responseTimes.reduce((sum, rt) => sum + rt, 0) / responseTimes.length
    : 0;

  return {
    availability: Math.round(availability * 100) / 100,
    avgResponseTime: Math.round(avgResponseTime)
  };
}

function groupByDate(items: any[], dateField: string) {
  const groups: Record<string, number> = {};
  
  items.forEach(item => {
    const date = new Date(item[dateField]).toISOString().split('T')[0];
    groups[date] = (groups[date] || 0) + 1;
  });
  
  return groups;
}

async function getTestResultsTrend(startDate: Date, endDate: Date) {
  const results = await prisma.testResult.findMany({
    where: {
      createdAt: { gte: startDate, lte: endDate }
    },
    select: {
      createdAt: true,
      status: true
    }
  });

  return groupByDate(results, 'createdAt');
}

export default router;