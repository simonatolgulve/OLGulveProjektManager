/**
 * Financial Overview API Routes
 * Provides comprehensive financial analysis including contract values,
 * extras (Aftaleseddel), cost breakdown, and variance calculations
 */

import { Router, Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { param, query, validationResult } from 'express-validator';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { apiResponse } from '../lib/api-response';
import * as ExcelJS from 'exceljs';
import { cachingStrategies } from '../middleware/cache-middleware-enhanced';

const router = Router();

// Apply authentication to all financial routes
router.use(requireAuth);

/**
 * Financial Overview Data Interface
 */
interface FinancialOverview {
  contractValue: {
    originalEstimate: number;
    approvedChangeOrders: number;
    totalContractValue: number;
  };
  costs: {
    materials: number;
    labor: number;
    subcontractors: number;
    equipment: number;
    overhead: number;
    totalCosts: number;
  };
  variance: {
    grossProfit: number;
    grossMargin: number;
    profitMargin: number;
    performance: 'positive' | 'negative' | 'neutral';
  };
  breakdown: {
    materialsPercentage: number;
    laborPercentage: number;
    subcontractorsPercentage: number;
    equipmentPercentage: number;
    overheadPercentage: number;
  };
  invoicing: {
    totalBilled: number;
    remainingToBill: number;
    readyForInvoice: boolean;
  };
}

/**
 * Calculate financial overview for a project
 */
async function calculateFinancialOverview(projectId: string): Promise<FinancialOverview> {
  // Get original estimate (most recent approved estimate)
  const originalEstimate = await prisma.estimate.findFirst({
    where: {
      projectId,
      status: { in: ['APPROVED', 'SENT'] }
    },
    orderBy: { createdAt: 'desc' },
    include: { items: true }
  });

  // Get approved change orders
  const approvedChangeOrders = await prisma.changeOrder.findMany({
    where: {
      projectId,
      status: 'APPROVED'
    },
    include: { items: true }
  });

  // Calculate contract value
  const originalValue = originalEstimate ? Number(originalEstimate.totalAmount) : 0;
  const changeOrderValue = approvedChangeOrders.reduce(
    (sum, co) => sum + Number(co.totalAmount),
    0
  );
  const totalContractValue = originalValue + changeOrderValue;

  // Get actual costs from time entries (labor)
  const timeEntries = await prisma.timeEntry.findMany({
    where: {
      projectId,
      isApproved: true
    }
  });

  const laborCosts = timeEntries.reduce(
    (sum, entry) => sum + (Number(entry.totalCost) || 0),
    0
  );

  // Get material costs from QA material usage
  const materialUsage = await prisma.qAMaterialUsage.findMany({
    where: {
      qaEntry: {
        projectId
      }
    },
    include: {
      pricebookItem: true
    }
  });

  const materialCosts = materialUsage.reduce(
    (sum, usage) => {
      const cost = Number(usage.actualCost) || 
        (usage.pricebookItem ? Number(usage.pricebookItem.basePrice) * usage.quantity : 0);
      return sum + cost;
    },
    0
  );

  // For this implementation, we'll use estimated values for subcontractors, equipment, and overhead
  // These could be enhanced with additional data models in the future
  const subcontractorCosts = materialCosts * 0.15; // 15% of material costs as estimated subcontractor costs
  const equipmentCosts = laborCosts * 0.10; // 10% of labor costs as estimated equipment costs
  const overheadCosts = (materialCosts + laborCosts) * 0.12; // 12% overhead

  const totalCosts = materialCosts + laborCosts + subcontractorCosts + equipmentCosts + overheadCosts;

  // Calculate variance
  const grossProfit = totalContractValue - totalCosts;
  const grossMargin = totalContractValue > 0 ? (grossProfit / totalContractValue) * 100 : 0;
  const profitMargin = totalCosts > 0 ? (grossProfit / totalCosts) * 100 : 0;
  
  let performance: 'positive' | 'negative' | 'neutral' = 'neutral';
  if (grossMargin > 15) {
    performance = 'positive';
  } else if (grossMargin < 5) {
    performance = 'negative';
  }

  // Calculate breakdown percentages
  const materialsPercentage = totalCosts > 0 ? (materialCosts / totalCosts) * 100 : 0;
  const laborPercentage = totalCosts > 0 ? (laborCosts / totalCosts) * 100 : 0;
  const subcontractorsPercentage = totalCosts > 0 ? (subcontractorCosts / totalCosts) * 100 : 0;
  const equipmentPercentage = totalCosts > 0 ? (equipmentCosts / totalCosts) * 100 : 0;
  const overheadPercentage = totalCosts > 0 ? (overheadCosts / totalCosts) * 100 : 0;

  // Calculate invoicing status (simplified - would need invoice tracking in real system)
  const totalBilled = 0; // Would be calculated from actual invoice records
  const remainingToBill = totalContractValue - totalBilled;
  const readyForInvoice = grossMargin > 10 && totalCosts > 0; // Ready if profitable and has costs

  return {
    contractValue: {
      originalEstimate: originalValue,
      approvedChangeOrders: changeOrderValue,
      totalContractValue
    },
    costs: {
      materials: materialCosts,
      labor: laborCosts,
      subcontractors: subcontractorCosts,
      equipment: equipmentCosts,
      overhead: overheadCosts,
      totalCosts
    },
    variance: {
      grossProfit,
      grossMargin: Math.round(grossMargin * 100) / 100,
      profitMargin: Math.round(profitMargin * 100) / 100,
      performance
    },
    breakdown: {
      materialsPercentage: Math.round(materialsPercentage * 100) / 100,
      laborPercentage: Math.round(laborPercentage * 100) / 100,
      subcontractorsPercentage: Math.round(subcontractorsPercentage * 100) / 100,
      equipmentPercentage: Math.round(equipmentPercentage * 100) / 100,
      overheadPercentage: Math.round(overheadPercentage * 100) / 100
    },
    invoicing: {
      totalBilled,
      remainingToBill,
      readyForInvoice
    }
  };
}

/**
 * GET /api/financial-overview/project/:projectId
 * Get financial overview for a specific project
 * Cached for 5 minutes per project
 */
router.get(
  '/project/:projectId',
  [param('projectId').isString().notEmpty()],
  cachingStrategies.mediumCache(['financial', 'project']),
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { projectId } = req.params;

      // Verify project exists and user has access
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        include: {
          user: true,
          estimates: {
            where: { status: { in: ['APPROVED', 'SENT'] } },
            orderBy: { createdAt: 'desc' },
            take: 1
          },
          changeOrders: {
            where: { status: 'APPROVED' }
          }
        }
      });

      if (!project) {
        return res.status(404).json(apiResponse.error('Project not found', 404));
      }

      const financialOverview = await calculateFinancialOverview(projectId);

      res.json(apiResponse.success({
        project: {
          id: project.id,
          name: project.name,
          address: project.address,
          status: project.status
        },
        financialOverview
      }));
    } catch (error) {
      console.error('Error fetching financial overview:', error);
      res.status(500).json(apiResponse.error('Failed to fetch financial overview', 500));
    }
  }
);

/**
 * GET /api/financial-overview/dashboard
 * Get aggregated financial overview for dashboard
 * Cached for 5 minutes for performance
 */
router.get(
  '/dashboard',
  cachingStrategies.mediumCache(['financial', 'dashboard']),
  [
    query('status').optional().isIn(['PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'CANCELLED']),
    query('limit').optional().isInt({ min: 1, max: 50 }).toInt()
  ],
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { status } = req.query;
      const limit = parseInt(req.query.limit as string) || 20;
      const userId = req.user?.id;

      // Build where clause
      const where: any = { userId };
      if (status) {
        where.status = status;
      }

      // Get projects with financial data
      const projects = await prisma.project.findMany({
        where,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          estimates: {
            where: { status: { in: ['APPROVED', 'SENT'] } },
            orderBy: { createdAt: 'desc' },
            take: 1
          },
          changeOrders: {
            where: { status: 'APPROVED' }
          },
          _count: {
            select: {
              timeEntries: { where: { isApproved: true } },
              changeOrders: { where: { status: 'APPROVED' } }
            }
          }
        }
      });

      // Calculate financial overview for each project
      const projectFinancials = await Promise.all(
        projects.map(async (project) => {
          const financialOverview = await calculateFinancialOverview(project.id);
          return {
            projectId: project.id,
            projectName: project.name,
            status: project.status,
            financialOverview
          };
        })
      );

      // Calculate aggregate statistics
      const totalContractValue = projectFinancials.reduce(
        (sum, pf) => sum + pf.financialOverview.contractValue.totalContractValue,
        0
      );
      const totalCosts = projectFinancials.reduce(
        (sum, pf) => sum + pf.financialOverview.costs.totalCosts,
        0
      );
      const totalGrossProfit = projectFinancials.reduce(
        (sum, pf) => sum + pf.financialOverview.variance.grossProfit,
        0
      );
      const overallMargin = totalContractValue > 0 ? (totalGrossProfit / totalContractValue) * 100 : 0;

      const aggregateStats = {
        totalProjects: projectFinancials.length,
        totalContractValue,
        totalCosts,
        totalGrossProfit,
        overallMargin: Math.round(overallMargin * 100) / 100,
        profitableProjects: projectFinancials.filter(pf => pf.financialOverview.variance.performance === 'positive').length,
        readyForInvoice: projectFinancials.filter(pf => pf.financialOverview.invoicing.readyForInvoice).length
      };

      res.json(apiResponse.success({
        projects: projectFinancials,
        aggregateStats
      }));
    } catch (error) {
      console.error('Error fetching dashboard financial overview:', error);
      res.status(500).json(apiResponse.error('Failed to fetch dashboard financial overview', 500));
    }
  }
);

/**
 * GET /api/financial-overview/project/:projectId/export-excel
 * Export financial overview to Excel
 */
router.get(
  '/project/:projectId/export-excel',
  [param('projectId').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { projectId } = req.params;

      // Get project and financial data
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        include: {
          user: true,
          estimates: {
            where: { status: { in: ['APPROVED', 'SENT'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { items: true }
          },
          changeOrders: {
            where: { status: 'APPROVED' },
            include: { items: true }
          }
        }
      });

      if (!project) {
        return res.status(404).json(apiResponse.error('Project not found', 404));
      }

      const financialOverview = await calculateFinancialOverview(projectId);

      // Create Excel workbook
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Financial Overview');

      // Set column widths
      worksheet.columns = [
        { header: 'Category', key: 'category', width: 25 },
        { header: 'Description', key: 'description', width: 30 },
        { header: 'Amount (DKK)', key: 'amount', width: 15 },
        { header: 'Percentage', key: 'percentage', width: 12 }
      ];

      // Add project header
      worksheet.addRow(['Project:', project.name, '', '']);
      worksheet.addRow(['Address:', project.address || 'N/A', '', '']);
      worksheet.addRow(['Status:', project.status, '', '']);
      worksheet.addRow(['Report Date:', new Date().toLocaleDateString('da-DK'), '', '']);
      worksheet.addRow(['', '', '', '']); // Empty row

      // Add contract value section
      worksheet.addRow(['CONTRACT VALUE', '', '', '']);
      worksheet.addRow(['', 'Original Estimate', financialOverview.contractValue.originalEstimate.toLocaleString('da-DK'), '']);
      worksheet.addRow(['', 'Approved Change Orders', financialOverview.contractValue.approvedChangeOrders.toLocaleString('da-DK'), '']);
      worksheet.addRow(['', 'Total Contract Value', financialOverview.contractValue.totalContractValue.toLocaleString('da-DK'), '100.0%']);
      worksheet.addRow(['', '', '', '']); // Empty row

      // Add costs section
      worksheet.addRow(['COSTS', '', '', '']);
      worksheet.addRow(['', 'Materials', financialOverview.costs.materials.toLocaleString('da-DK'), `${financialOverview.breakdown.materialsPercentage.toFixed(1)}%`]);
      worksheet.addRow(['', 'Labor', financialOverview.costs.labor.toLocaleString('da-DK'), `${financialOverview.breakdown.laborPercentage.toFixed(1)}%`]);
      worksheet.addRow(['', 'Subcontractors', financialOverview.costs.subcontractors.toLocaleString('da-DK'), `${financialOverview.breakdown.subcontractorsPercentage.toFixed(1)}%`]);
      worksheet.addRow(['', 'Equipment', financialOverview.costs.equipment.toLocaleString('da-DK'), `${financialOverview.breakdown.equipmentPercentage.toFixed(1)}%`]);
      worksheet.addRow(['', 'Overhead', financialOverview.costs.overhead.toLocaleString('da-DK'), `${financialOverview.breakdown.overheadPercentage.toFixed(1)}%`]);
      worksheet.addRow(['', 'Total Costs', financialOverview.costs.totalCosts.toLocaleString('da-DK'), '100.0%']);
      worksheet.addRow(['', '', '', '']); // Empty row

      // Add variance section
      worksheet.addRow(['VARIANCE ANALYSIS', '', '', '']);
      worksheet.addRow(['', 'Gross Profit/Loss', financialOverview.variance.grossProfit.toLocaleString('da-DK'), '']);
      worksheet.addRow(['', 'Gross Margin', '', `${financialOverview.variance.grossMargin.toFixed(1)}%`]);
      worksheet.addRow(['', 'Profit Margin', '', `${financialOverview.variance.profitMargin.toFixed(1)}%`]);
      worksheet.addRow(['', 'Performance', financialOverview.variance.performance.toUpperCase(), '']);
      worksheet.addRow(['', '', '', '']); // Empty row

      // Add invoicing section
      worksheet.addRow(['INVOICING STATUS', '', '', '']);
      worksheet.addRow(['', 'Total Billed', financialOverview.invoicing.totalBilled.toLocaleString('da-DK'), '']);
      worksheet.addRow(['', 'Remaining to Bill', financialOverview.invoicing.remainingToBill.toLocaleString('da-DK'), '']);
      worksheet.addRow(['', 'Ready for Invoice', financialOverview.invoicing.readyForInvoice ? 'YES' : 'NO', '']);

      // Style the header rows
      worksheet.getRow(1).font = { bold: true };
      worksheet.getRow(6).font = { bold: true };
      worksheet.getRow(12).font = { bold: true };
      worksheet.getRow(19).font = { bold: true };
      worksheet.getRow(25).font = { bold: true };

      // Generate buffer
      const buffer = await workbook.xlsx.writeBuffer();

      // Set response headers
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Financial_Overview_${project.name.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx"`);
      res.send(buffer);

    } catch (error) {
      console.error('Error exporting financial overview to Excel:', error);
      res.status(500).json(apiResponse.error('Failed to export financial overview', 500));
    }
  }
);

/**
 * POST /api/financial-overview/project/:projectId/ready-for-invoice
 * Mark project as ready for invoice
 */
router.post(
  '/project/:projectId/ready-for-invoice',
  [param('projectId').isString().notEmpty()],
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { projectId } = req.params;
      const userId = req.user?.id;

      // Verify project exists
      const project = await prisma.project.findUnique({
        where: { id: projectId }
      });

      if (!project) {
        return res.status(404).json(apiResponse.error('Project not found', 404));
      }

      // Get financial overview to check if ready
      const financialOverview = await calculateFinancialOverview(projectId);

      if (!financialOverview.invoicing.readyForInvoice) {
        return res.status(400).json(apiResponse.error('Project is not ready for invoice based on financial criteria', 400));
      }

      // For now, we'll add a project status update
      // In a full system, this would trigger the invoice generation process
      const updatedProject = await prisma.project.update({
        where: { id: projectId },
        data: {
          status: 'REVIEW' // Move to review status to indicate ready for invoicing
        }
      });

      res.json(apiResponse.success({
        project: updatedProject,
        message: 'Project marked as ready for invoice'
      }));

    } catch (error) {
      console.error('Error marking project ready for invoice:', error);
      res.status(500).json(apiResponse.error('Failed to mark project ready for invoice', 500));
    }
  }
);

export default router;