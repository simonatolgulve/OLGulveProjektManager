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
const recordUptimeSchema = z.object({
  service: z.string().min(1).max(100),
  status: z.enum(['UP', 'DOWN', 'DEGRADED', 'MAINTENANCE']),
  responseTime: z.number().min(0).optional(),
  errorRate: z.number().min(0).max(100).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  incident: z.string().optional()
});

const uptimeQuerySchema = z.object({
  service: z.string().optional(),
  status: z.enum(['UP', 'DOWN', 'DEGRADED', 'MAINTENANCE']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.string().default('1').transform(val => parseInt(val, 10)),
  limit: z.string().default('100').transform(val => parseInt(val, 10))
});

// POST /api/governance/uptime/record - Record uptime data point
router.post('/record', authenticateToken, validateRequest(recordUptimeSchema), async (req, res) => {
  try {
    const uptimeRecord = await prisma.systemUptime.create({
      data: req.body
    });

    res.status(201).json(createSuccessResponse(uptimeRecord));
  } catch (error) {
    console.error('Error recording uptime:', error);
    res.status(500).json(createErrorResponse('Failed to record uptime', 500));
  }
});

// GET /api/governance/uptime/records - Get uptime records with filtering
router.get('/records', authenticateToken, async (req, res) => {
  try {
    const query = uptimeQuerySchema.parse(req.query);
    
    const where: any = {};
    
    if (query.service) {
      where.service = query.service;
    }
    
    if (query.status) {
      where.status = query.status;
    }
    
    if (query.startDate || query.endDate) {
      where.timestamp = {};
      if (query.startDate) {
        where.timestamp.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.timestamp.lte = new Date(query.endDate);
      }
    }

    const skip = (query.page - 1) * query.limit;

    const [records, total] = await Promise.all([
      prisma.systemUptime.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip,
        take: query.limit
      }),
      prisma.systemUptime.count({ where })
    ]);

    res.json(createSuccessResponse({
      records,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit)
      }
    }));
  } catch (error) {
    console.error('Error fetching uptime records:', error);
    res.status(500).json(createErrorResponse('Failed to fetch uptime records', 500));
  }
});

// GET /api/governance/uptime/status - Get current system status
router.get('/status', authenticateToken, async (req, res) => {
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

    // Calculate overall system status
    const statusPriority = { DOWN: 4, DEGRADED: 3, MAINTENANCE: 2, UP: 1 };
    const overallStatus = currentStatus.reduce((worst, current) => {
      if (!current) return worst;
      return statusPriority[current.status] > statusPriority[worst] 
        ? current.status 
        : worst;
    }, 'UP');

    res.json(createSuccessResponse({
      overallStatus,
      services: currentStatus.filter(Boolean),
      lastUpdated: Math.max(...currentStatus.map(s => s?.timestamp?.getTime() || 0))
    }));
  } catch (error) {
    console.error('Error fetching system status:', error);
    res.status(500).json(createErrorResponse('Failed to fetch system status', 500));
  }
});

// GET /api/governance/uptime/metrics/:service - Get uptime metrics for service
router.get('/metrics/:service', authenticateToken, async (req, res) => {
  try {
    const { timeframe = '24h', startDate, endDate } = req.query;
    const service = req.params.service;

    let dateFilter: any = {};
    
    if (startDate && endDate) {
      dateFilter = {
        gte: new Date(startDate as string),
        lte: new Date(endDate as string)
      };
    } else {
      // Calculate timeframe
      const now = new Date();
      const timeframes: Record<string, number> = {
        '1h': 60 * 60 * 1000,
        '24h': 24 * 60 * 60 * 1000,
        '7d': 7 * 24 * 60 * 60 * 1000,
        '30d': 30 * 24 * 60 * 60 * 1000,
        '90d': 90 * 24 * 60 * 60 * 1000
      };
      
      const duration = timeframes[timeframe as string] || timeframes['24h'];
      dateFilter = {
        gte: new Date(now.getTime() - duration)
      };
    }

    const records = await prisma.systemUptime.findMany({
      where: {
        service,
        timestamp: dateFilter
      },
      orderBy: { timestamp: 'asc' }
    });

    if (records.length === 0) {
      return res.json(createSuccessResponse({
        service,
        timeframe,
        uptime: 0,
        availability: 0,
        avgResponseTime: 0,
        avgErrorRate: 0,
        incidents: 0,
        records: 0
      }));
    }

    // Calculate metrics
    const totalRecords = records.length;
    const upRecords = records.filter(r => r.status === 'UP').length;
    const downRecords = records.filter(r => r.status === 'DOWN').length;
    const degradedRecords = records.filter(r => r.status === 'DEGRADED').length;
    const maintenanceRecords = records.filter(r => r.status === 'MAINTENANCE').length;

    const availability = ((upRecords + degradedRecords) / totalRecords) * 100;
    const uptime = (upRecords / totalRecords) * 100;

    const responseTimes = records
      .filter(r => r.responseTime !== null)
      .map(r => r.responseTime!);
    const avgResponseTime = responseTimes.length > 0 
      ? responseTimes.reduce((sum, rt) => sum + rt, 0) / responseTimes.length 
      : 0;

    const errorRates = records
      .filter(r => r.errorRate !== null)
      .map(r => r.errorRate!);
    const avgErrorRate = errorRates.length > 0
      ? errorRates.reduce((sum, er) => sum + er, 0) / errorRates.length
      : 0;

    // Count incidents (consecutive DOWN periods)
    let incidents = 0;
    let inIncident = false;
    
    for (const record of records) {
      if (record.status === 'DOWN') {
        if (!inIncident) {
          incidents++;
          inIncident = true;
        }
      } else {
        inIncident = false;
      }
    }

    // Calculate SLA compliance (assuming 99.9% target)
    const slaTarget = 99.9;
    const slaCompliant = availability >= slaTarget;

    // Response time percentiles
    const sortedResponseTimes = responseTimes.sort((a, b) => a - b);
    const p50 = sortedResponseTimes[Math.floor(sortedResponseTimes.length * 0.5)] || 0;
    const p90 = sortedResponseTimes[Math.floor(sortedResponseTimes.length * 0.9)] || 0;
    const p95 = sortedResponseTimes[Math.floor(sortedResponseTimes.length * 0.95)] || 0;
    const p99 = sortedResponseTimes[Math.floor(sortedResponseTimes.length * 0.99)] || 0;

    res.json(createSuccessResponse({
      service,
      timeframe,
      period: {
        start: records[0].timestamp,
        end: records[records.length - 1].timestamp
      },
      uptime: Math.round(uptime * 100) / 100,
      availability: Math.round(availability * 100) / 100,
      sla: {
        target: slaTarget,
        actual: availability,
        compliant: slaCompliant,
        breach: slaCompliant ? 0 : slaTarget - availability
      },
      responseTime: {
        avg: Math.round(avgResponseTime),
        p50: Math.round(p50),
        p90: Math.round(p90),
        p95: Math.round(p95),
        p99: Math.round(p99)
      },
      errorRate: {
        avg: Math.round(avgErrorRate * 100) / 100
      },
      incidents,
      statusBreakdown: {
        up: upRecords,
        down: downRecords,
        degraded: degradedRecords,
        maintenance: maintenanceRecords,
        total: totalRecords
      }
    }));
  } catch (error) {
    console.error('Error calculating uptime metrics:', error);
    res.status(500).json(createErrorResponse('Failed to calculate uptime metrics', 500));
  }
});

// GET /api/governance/uptime/sla-report - Generate SLA compliance report
router.get('/sla-report', authenticateToken, async (req, res) => {
  try {
    const { startDate, endDate, services } = req.query;
    
    if (!startDate || !endDate) {
      return res.status(400).json(createErrorResponse('startDate and endDate are required', 400));
    }

    const dateFilter = {
      gte: new Date(startDate as string),
      lte: new Date(endDate as string)
    };

    let serviceFilter: any = {};
    if (services && typeof services === 'string') {
      const serviceList = services.split(',');
      serviceFilter = { in: serviceList };
    }

    const where: any = { timestamp: dateFilter };
    if (Object.keys(serviceFilter).length > 0) {
      where.service = serviceFilter;
    }

    // Get all services in the period
    const serviceGroups = await prisma.systemUptime.groupBy({
      by: ['service'],
      where,
      _count: { service: true }
    });

    const slaReports = await Promise.all(
      serviceGroups.map(async (serviceGroup) => {
        const records = await prisma.systemUptime.findMany({
          where: {
            service: serviceGroup.service,
            timestamp: dateFilter
          },
          orderBy: { timestamp: 'asc' }
        });

        if (records.length === 0) {
          return {
            service: serviceGroup.service,
            availability: 0,
            uptime: 0,
            slaCompliant: false,
            totalRecords: 0
          };
        }

        const totalRecords = records.length;
        const upRecords = records.filter(r => r.status === 'UP').length;
        const degradedRecords = records.filter(r => r.status === 'DEGRADED').length;
        
        const availability = ((upRecords + degradedRecords) / totalRecords) * 100;
        const uptime = (upRecords / totalRecords) * 100;
        
        // SLA targets can be configured per service, defaulting to 99.9%
        const slaTarget = 99.9;
        const slaCompliant = availability >= slaTarget;

        // Count incidents
        let incidents = 0;
        let inIncident = false;
        let totalDowntime = 0;
        let incidentStart: Date | null = null;
        
        for (let i = 0; i < records.length; i++) {
          const record = records[i];
          
          if (record.status === 'DOWN') {
            if (!inIncident) {
              incidents++;
              inIncident = true;
              incidentStart = record.timestamp;
            }
          } else {
            if (inIncident && incidentStart) {
              totalDowntime += record.timestamp.getTime() - incidentStart.getTime();
              inIncident = false;
              incidentStart = null;
            }
          }
        }

        // If still in incident at end of period
        if (inIncident && incidentStart) {
          totalDowntime += dateFilter.lte.getTime() - incidentStart.getTime();
        }

        const avgResponseTime = records
          .filter(r => r.responseTime !== null)
          .reduce((sum, r, _, arr) => sum + (r.responseTime! / arr.length), 0);

        return {
          service: serviceGroup.service,
          availability: Math.round(availability * 100) / 100,
          uptime: Math.round(uptime * 100) / 100,
          slaTarget,
          slaCompliant,
          slaBreach: slaCompliant ? 0 : Math.round((slaTarget - availability) * 100) / 100,
          incidents,
          totalDowntime: Math.round(totalDowntime / 60000), // Convert to minutes
          avgResponseTime: Math.round(avgResponseTime),
          totalRecords
        };
      })
    );

    // Calculate overall metrics
    const overallAvailability = slaReports.reduce((sum, report, _, arr) => 
      sum + (report.availability / arr.length), 0);
    const overallCompliance = slaReports.filter(r => r.slaCompliant).length / slaReports.length * 100;

    res.json(createSuccessResponse({
      period: {
        start: new Date(startDate as string),
        end: new Date(endDate as string)
      },
      summary: {
        totalServices: slaReports.length,
        overallAvailability: Math.round(overallAvailability * 100) / 100,
        complianceRate: Math.round(overallCompliance * 100) / 100,
        totalIncidents: slaReports.reduce((sum, r) => sum + r.incidents, 0)
      },
      services: slaReports
    }));
  } catch (error) {
    console.error('Error generating SLA report:', error);
    res.status(500).json(createErrorResponse('Failed to generate SLA report', 500));
  }
});

// GET /api/governance/uptime/health-check - Perform health check and record result
router.get('/health-check', async (req, res) => {
  try {
    const timestamp = new Date();
    const service = 'api';
    
    // Perform basic health checks
    const checks = {
      database: false,
      timestamp: timestamp.toISOString(),
      responseTime: 0
    };

    const startTime = Date.now();
    
    try {
      // Test database connection
      await prisma.$queryRaw`SELECT 1`;
      checks.database = true;
    } catch (error) {
      console.error('Database health check failed:', error);
    }

    checks.responseTime = Date.now() - startTime;
    
    const status = checks.database ? 'UP' : 'DOWN';
    
    // Record the health check result
    await prisma.systemUptime.create({
      data: {
        service,
        status,
        responseTime: checks.responseTime,
        metadata: checks
      }
    });

    res.json(createSuccessResponse({
      status,
      timestamp,
      checks,
      service
    }));
  } catch (error) {
    console.error('Health check failed:', error);
    
    // Still try to record the failure
    try {
      await prisma.systemUptime.create({
        data: {
          service: 'api',
          status: 'DOWN',
          metadata: {
            error: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date().toISOString()
          }
        }
      });
    } catch (recordError) {
      console.error('Failed to record health check failure:', recordError);
    }

    res.status(500).json(createErrorResponse('Health check failed', 500));
  }
});

export default router;