/**
 * Financial Reporting API Routes
 * Advanced financial analytics, KPIs, and reporting endpoints
 */

import express from 'express';
import { PrismaClient, KPIPeriod } from '@prisma/client';
import { authenticateToken } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { financialAnalyticsService } from '../services/financial-analytics';
import { accountingIntegrationService } from '../services/accounting-integration';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

/**
 * GET /api/financial-reporting/kpis
 * Get financial KPIs with optional filtering
 */
router.get('/kpis', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId, period, startDate, endDate } = req.query;

    let periodFilter;
    if (startDate && endDate) {
      periodFilter = {
        start: new Date(startDate as string),
        end: new Date(endDate as string),
      };
    }

    const kpis = await financialAnalyticsService.calculateKPIs(
      projectId as string | undefined,
      periodFilter
    );

    res.json({
      success: true,
      data: kpis,
      calculatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error fetching KPIs:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch financial KPIs',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/financial-reporting/profit-loss
 * Generate profit & loss statement
 */
router.get('/profit-loss', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId, startDate, endDate, format } = req.query;

    const period = (startDate && endDate) ? {
      start: new Date(startDate as string),
      end: new Date(endDate as string),
    } : undefined;

    const statement = await financialAnalyticsService.generateProfitLossStatement(
      projectId as string | undefined,
      period
    );

    if (format === 'excel') {
      // Generate Excel export
      const excelBuffer = await generatePLExcel(statement);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=profit-loss-statement.xlsx');
      res.send(excelBuffer);
    } else {
      res.json({
        success: true,
        data: statement,
      });
    }

  } catch (error) {
    console.error('Error generating P&L statement:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate profit & loss statement',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/financial-reporting/cash-flow-forecast
 * Get cash flow forecasting data
 */
router.get('/cash-flow-forecast', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId, months = '12' } = req.query;

    // Generate periods for the next N months
    const numMonths = parseInt(months as string);
    const periods = [];
    const today = new Date();

    for (let i = 0; i < numMonths; i++) {
      const start = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const end = new Date(today.getFullYear(), today.getMonth() + i + 1, 0);
      periods.push({ start, end });
    }

    const forecasts = await financialAnalyticsService.createCashFlowForecast(
      projectId as string | undefined,
      periods
    );

    res.json({
      success: true,
      data: forecasts,
      generatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error generating cash flow forecast:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate cash flow forecast',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/financial-reporting/budget-variance
 * Get budget vs actual variance analysis
 */
router.get('/budget-variance', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId } = req.query;

    const reports = await financialAnalyticsService.generateBudgetVarianceReport(
      projectId as string | undefined
    );

    res.json({
      success: true,
      data: reports,
      generatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error generating budget variance report:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate budget variance report',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/financial-reporting/budget
 * Create new project budget
 */
router.post('/budget', authenticateToken, requirePermission('financial:write'), async (req, res) => {
  try {
    const {
      projectId,
      materials,
      labor,
      subcontractors,
      equipment,
      overhead,
      contingency,
      description,
      notes,
      validFrom,
      validTo,
    } = req.body;

    // Calculate total budget
    const totalBudget = materials + labor + subcontractors + equipment + overhead + contingency;

    // Generate budget number
    const budgetCount = await prisma.projectBudget.count({
      where: { projectId },
    });
    const budgetNumber = `BUDGET-${projectId.slice(-6)}-${(budgetCount + 1).toString().padStart(3, '0')}`;

    const budget = await prisma.projectBudget.create({
      data: {
        budgetNumber,
        projectId,
        materials,
        labor,
        subcontractors,
        equipment,
        overhead,
        contingency,
        totalBudget,
        description,
        notes,
        validFrom: new Date(validFrom),
        validTo: validTo ? new Date(validTo) : null,
        createdById: req.user.id,
      },
      include: {
        project: true,
        createdBy: true,
      },
    });

    res.status(201).json({
      success: true,
      data: budget,
    });

  } catch (error) {
    console.error('Error creating budget:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create budget',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * PUT /api/financial-reporting/budget/:budgetId/approve
 * Approve a project budget
 */
router.put('/budget/:budgetId/approve', authenticateToken, requirePermission('financial:approve'), async (req, res) => {
  try {
    const { budgetId } = req.params;
    const { notes } = req.body;

    // Deactivate other approved budgets for the same project
    const budget = await prisma.projectBudget.findUnique({
      where: { id: budgetId },
    });

    if (!budget) {
      return res.status(404).json({
        success: false,
        error: 'Budget not found',
      });
    }

    await prisma.projectBudget.updateMany({
      where: {
        projectId: budget.projectId,
        status: 'APPROVED',
      },
      data: {
        status: 'ARCHIVED',
      },
    });

    // Approve the new budget
    const approvedBudget = await prisma.projectBudget.update({
      where: { id: budgetId },
      data: {
        status: 'APPROVED',
        isApproved: true,
        approvedAt: new Date(),
        approvedById: req.user.id,
        notes: notes ? `${budget.notes || ''}\nApproval notes: ${notes}` : budget.notes,
      },
      include: {
        project: true,
        createdBy: true,
        approvedBy: true,
      },
    });

    res.json({
      success: true,
      data: approvedBudget,
    });

  } catch (error) {
    console.error('Error approving budget:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to approve budget',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/financial-reporting/transaction
 * Create financial transaction
 */
router.post('/transaction', authenticateToken, requirePermission('financial:write'), async (req, res) => {
  try {
    const {
      projectId,
      budgetId,
      type,
      category,
      amount,
      currency = 'DKK',
      description,
      reference,
      transactionDate,
      vatRate,
    } = req.body;

    // Generate transaction number
    const transactionCount = await prisma.financialTransaction.count();
    const transactionNumber = `TXN-${new Date().getFullYear()}-${(transactionCount + 1).toString().padStart(6, '0')}`;

    // Convert to DKK if different currency
    const amountDKK = currency === 'DKK' ? amount : 
      await financialAnalyticsService.convertCurrency(amount, currency, 'DKK');

    // Calculate VAT if provided
    let vatAmount = 0;
    if (vatRate) {
      const vatCalc = accountingIntegrationService.calculateDanishVAT(amount, vatRate);
      vatAmount = vatCalc.vatAmount;
    }

    const transaction = await prisma.financialTransaction.create({
      data: {
        transactionNumber,
        type,
        category,
        amount,
        currency,
        amountDKK,
        description,
        reference,
        transactionDate: new Date(transactionDate),
        vatAmount,
        vatRate,
        projectId,
        budgetId,
        createdById: req.user.id,
      },
      include: {
        project: true,
        budget: true,
        createdBy: true,
      },
    });

    // Check for financial alerts
    await financialAnalyticsService.checkFinancialAlerts();

    res.status(201).json({
      success: true,
      data: transaction,
    });

  } catch (error) {
    console.error('Error creating transaction:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create transaction',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/financial-reporting/alerts
 * Get financial alerts
 */
router.get('/alerts', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId, status, severity, limit = '50' } = req.query;

    const alerts = await prisma.financialAlert.findMany({
      where: {
        ...(projectId && { projectId: projectId as string }),
        ...(status && { status: status as any }),
        ...(severity && { severity: severity as any }),
      },
      include: {
        project: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: parseInt(limit as string),
    });

    res.json({
      success: true,
      data: alerts,
    });

  } catch (error) {
    console.error('Error fetching alerts:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch financial alerts',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * PUT /api/financial-reporting/alerts/:alertId/acknowledge
 * Acknowledge a financial alert
 */
router.put('/alerts/:alertId/acknowledge', authenticateToken, requirePermission('financial:write'), async (req, res) => {
  try {
    const { alertId } = req.params;

    const alert = await prisma.financialAlert.update({
      where: { id: alertId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
      },
      include: {
        project: true,
      },
    });

    res.json({
      success: true,
      data: alert,
    });

  } catch (error) {
    console.error('Error acknowledging alert:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to acknowledge alert',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/financial-reporting/executive-dashboard
 * Executive-level financial dashboard
 */
router.get('/executive-dashboard', authenticateToken, requirePermission('financial:executive'), async (req, res) => {
  try {
    const { period = 'current_year' } = req.query;

    // Define period
    let startDate, endDate;
    const now = new Date();
    
    switch (period) {
      case 'current_month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        break;
      case 'current_quarter':
        const quarterStart = Math.floor(now.getMonth() / 3) * 3;
        startDate = new Date(now.getFullYear(), quarterStart, 1);
        endDate = new Date(now.getFullYear(), quarterStart + 3, 0);
        break;
      case 'current_year':
      default:
        startDate = new Date(now.getFullYear(), 0, 1);
        endDate = new Date(now.getFullYear(), 11, 31);
        break;
    }

    // Fetch comprehensive financial data
    const [kpis, profitLoss, cashFlowForecasts, budgetVariance, alerts] = await Promise.all([
      financialAnalyticsService.calculateKPIs(undefined, { start: startDate, end: endDate }),
      financialAnalyticsService.generateProfitLossStatement(undefined, { start: startDate, end: endDate }),
      financialAnalyticsService.createCashFlowForecast(undefined, [
        { start: now, end: new Date(now.getFullYear(), now.getMonth() + 3, 0) } // Next 3 months
      ]),
      financialAnalyticsService.generateBudgetVarianceReport(),
      prisma.financialAlert.findMany({
        where: {
          status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
          severity: { in: ['HIGH', 'CRITICAL'] },
        },
        include: { project: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    // Calculate summary metrics
    const totalProjects = budgetVariance.length;
    const profitableProjects = budgetVariance.filter(p => 
      p.variance.total.percentage <= 0 // Under or on budget
    ).length;
    const criticalAlerts = alerts.filter(a => a.severity === 'CRITICAL').length;

    // Top performing projects
    const topProjects = budgetVariance
      .filter(p => p.status === 'under_budget')
      .sort((a, b) => b.variance.total.percentage - a.variance.total.percentage)
      .slice(0, 5);

    // Problem projects
    const problemProjects = budgetVariance
      .filter(p => p.status === 'over_budget')
      .sort((a, b) => a.variance.total.percentage - b.variance.total.percentage)
      .slice(0, 5);

    const dashboardData = {
      period: {
        start: startDate,
        end: endDate,
        name: period,
      },
      summary: {
        totalRevenue: profitLoss.revenue.totalRevenue,
        totalCosts: profitLoss.costs.totalCosts,
        grossProfit: profitLoss.grossProfit,
        grossMargin: profitLoss.grossMargin,
        totalProjects,
        profitableProjects,
        profitableProjectsPercent: totalProjects > 0 ? (profitableProjects / totalProjects) * 100 : 0,
        criticalAlerts,
      },
      kpis,
      cashFlow: {
        current: cashFlowForecasts[0] || null,
        next3Months: cashFlowForecasts.reduce((sum, f) => sum + f.netCashFlow, 0),
      },
      topProjects,
      problemProjects,
      recentAlerts: alerts.slice(0, 5),
      monthlyTrend: profitLoss.revenue.revenueByProject.slice(0, 12), // Top 12 projects by revenue
    };

    res.json({
      success: true,
      data: dashboardData,
      generatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error generating executive dashboard:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate executive dashboard',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// Helper function to generate Excel export for P&L
async function generatePLExcel(statement: any): Promise<Buffer> {
  // This would use a library like ExcelJS to generate Excel files
  // For now, return a simple placeholder
  const placeholder = JSON.stringify(statement, null, 2);
  return Buffer.from(placeholder);
}

export default router;