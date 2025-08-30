/**
 * Financial Analytics Service
 * Comprehensive financial calculations, KPI tracking, and reporting
 * Supports Danish business requirements and multi-currency
 */

import { PrismaClient, Prisma, KPIType, KPIPeriod, TransactionType, AlertType, AlertSeverity } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

export interface FinancialKPIData {
  grossMargin: number;
  netMargin: number;
  profitMargin: number;
  budgetVariance: number;
  cashFlow: number;
  costPerSquareMeter: number;
  revenuePerProject: number;
  roi: number;
  daysOutstanding: number;
}

export interface ProfitLossStatement {
  period: {
    start: Date;
    end: Date;
  };
  revenue: {
    totalRevenue: number;
    revenueByProject: Array<{
      projectId: string;
      projectName: string;
      revenue: number;
    }>;
  };
  costs: {
    materials: number;
    labor: number;
    subcontractors: number;
    equipment: number;
    overhead: number;
    totalCosts: number;
  };
  grossProfit: number;
  grossMargin: number;
  netProfit: number;
  netMargin: number;
  currency: string;
}

export interface CashFlowForecastData {
  periodStart: Date;
  periodEnd: Date;
  expectedInflow: number;
  expectedOutflow: number;
  netCashFlow: number;
  cumulativeFlow: number;
  confidence: number;
  breakdown: {
    inflowSources: Array<{ source: string; amount: number; confidence: number }>;
    outflowCategories: Array<{ category: string; amount: number; confidence: number }>;
  };
}

export interface BudgetVarianceReport {
  projectId: string;
  projectName: string;
  budget: {
    materials: number;
    labor: number;
    subcontractors: number;
    equipment: number;
    overhead: number;
    total: number;
  };
  actual: {
    materials: number;
    labor: number;
    subcontractors: number;
    equipment: number;
    overhead: number;
    total: number;
  };
  variance: {
    materials: { amount: number; percentage: number };
    labor: { amount: number; percentage: number };
    subcontractors: { amount: number; percentage: number };
    equipment: { amount: number; percentage: number };
    overhead: { amount: number; percentage: number };
    total: { amount: number; percentage: number };
  };
  status: 'under_budget' | 'on_budget' | 'over_budget';
}

export class FinancialAnalyticsService {
  
  /**
   * Calculate comprehensive financial KPIs for a project or company-wide
   */
  async calculateKPIs(projectId?: string, period?: { start: Date; end: Date }): Promise<FinancialKPIData> {
    try {
      const whereClause: Prisma.FinancialTransactionWhereInput = {
        ...(projectId && { projectId }),
        ...(period && {
          transactionDate: {
            gte: period.start,
            lte: period.end,
          },
        }),
      };

      // Get all financial transactions
      const transactions = await prisma.financialTransaction.findMany({
        where: whereClause,
        include: {
          project: true,
          budget: true,
        },
      });

      // Calculate revenue (income transactions)
      const revenue = transactions
        .filter(t => t.type === 'INCOME')
        .reduce((sum, t) => sum + Number(t.amountDKK), 0);

      // Calculate costs (expense transactions)
      const costs = {
        materials: transactions
          .filter(t => t.type === 'EXPENSE' && t.category === 'MATERIALS')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0),
        labor: transactions
          .filter(t => t.type === 'EXPENSE' && t.category === 'LABOR')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0),
        subcontractors: transactions
          .filter(t => t.type === 'EXPENSE' && t.category === 'SUBCONTRACTOR')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0),
        equipment: transactions
          .filter(t => t.type === 'EXPENSE' && t.category === 'EQUIPMENT')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0),
        overhead: transactions
          .filter(t => t.type === 'EXPENSE' && t.category === 'OVERHEAD')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0),
      };

      const totalCosts = Object.values(costs).reduce((sum, cost) => sum + cost, 0);
      const grossProfit = revenue - totalCosts;
      const grossMargin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

      // Calculate project count and area for cost per square meter
      const projects = await prisma.project.findMany({
        where: projectId ? { id: projectId } : {},
        include: {
          estimates: {
            include: {
              rooms: true,
            },
          },
        },
      });

      const totalArea = projects.reduce((sum, project) => {
        const projectArea = project.estimates.reduce((estSum, est) => {
          return estSum + est.rooms.reduce((roomSum, room) => roomSum + Number(room.area || 0), 0);
        }, 0);
        return sum + projectArea;
      }, 0);

      const costPerSquareMeter = totalArea > 0 ? totalCosts / totalArea : 0;
      const revenuePerProject = projects.length > 0 ? revenue / projects.length : 0;

      // Calculate ROI (simplified version)
      const roi = totalCosts > 0 ? (grossProfit / totalCosts) * 100 : 0;

      // Calculate days sales outstanding (simplified)
      const unpaidInvoices = await prisma.invoice.findMany({
        where: {
          paymentStatus: { in: ['UNPAID', 'PARTIAL', 'OVERDUE'] },
          ...(projectId && { projectId }),
        },
      });

      const avgDaysOutstanding = unpaidInvoices.length > 0
        ? unpaidInvoices.reduce((sum, invoice) => {
            const daysDiff = Math.floor((new Date().getTime() - invoice.invoiceDate.getTime()) / (1000 * 60 * 60 * 24));
            return sum + daysDiff;
          }, 0) / unpaidInvoices.length
        : 0;

      return {
        grossMargin,
        netMargin: grossMargin, // Simplified - in real world, subtract operating expenses
        profitMargin: grossMargin,
        budgetVariance: await this.calculateBudgetVariance(projectId),
        cashFlow: revenue - totalCosts,
        costPerSquareMeter,
        revenuePerProject,
        roi,
        daysOutstanding: avgDaysOutstanding,
      };

    } catch (error) {
      console.error('Error calculating KPIs:', error);
      throw new Error('Failed to calculate financial KPIs');
    }
  }

  /**
   * Generate profit & loss statement for a period
   */
  async generateProfitLossStatement(
    projectId?: string,
    period?: { start: Date; end: Date }
  ): Promise<ProfitLossStatement> {
    try {
      const whereClause: Prisma.FinancialTransactionWhereInput = {
        ...(projectId && { projectId }),
        ...(period && {
          transactionDate: {
            gte: period.start,
            lte: period.end,
          },
        }),
      };

      const transactions = await prisma.financialTransaction.findMany({
        where: whereClause,
        include: {
          project: true,
        },
      });

      // Calculate revenue by project
      const revenueByProject = new Map<string, { projectName: string; revenue: number }>();
      const expensesByCategory = {
        materials: 0,
        labor: 0,
        subcontractors: 0,
        equipment: 0,
        overhead: 0,
      };

      let totalRevenue = 0;

      transactions.forEach(transaction => {
        if (transaction.type === TransactionType.INCOME) {
          totalRevenue += Number(transaction.amountDKK);
          
          if (transaction.project) {
            const existing = revenueByProject.get(transaction.projectId) || 
              { projectName: transaction.project.name, revenue: 0 };
            existing.revenue += Number(transaction.amountDKK);
            revenueByProject.set(transaction.projectId, existing);
          }
        } else if (transaction.type === TransactionType.EXPENSE) {
          const amount = Number(transaction.amountDKK);
          switch (transaction.category) {
            case 'MATERIALS':
              expensesByCategory.materials += amount;
              break;
            case 'LABOR':
              expensesByCategory.labor += amount;
              break;
            case 'SUBCONTRACTOR':
              expensesByCategory.subcontractors += amount;
              break;
            case 'EQUIPMENT':
              expensesByCategory.equipment += amount;
              break;
            case 'OVERHEAD':
              expensesByCategory.overhead += amount;
              break;
          }
        }
      });

      const totalCosts = Object.values(expensesByCategory).reduce((sum, cost) => sum + cost, 0);
      const grossProfit = totalRevenue - totalCosts;
      const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
      
      // For simplicity, net profit = gross profit (no operating expenses calculated)
      const netProfit = grossProfit;
      const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

      return {
        period: {
          start: period?.start || new Date(new Date().getFullYear(), 0, 1),
          end: period?.end || new Date(),
        },
        revenue: {
          totalRevenue,
          revenueByProject: Array.from(revenueByProject.entries()).map(([projectId, data]) => ({
            projectId,
            ...data,
          })),
        },
        costs: {
          ...expensesByCategory,
          totalCosts,
        },
        grossProfit,
        grossMargin,
        netProfit,
        netMargin,
        currency: 'DKK',
      };

    } catch (error) {
      console.error('Error generating P&L statement:', error);
      throw new Error('Failed to generate profit & loss statement');
    }
  }

  /**
   * Create cash flow forecast
   */
  async createCashFlowForecast(
    projectId?: string,
    periods: { start: Date; end: Date }[] = []
  ): Promise<CashFlowForecastData[]> {
    try {
      if (periods.length === 0) {
        // Default to next 12 months, by month
        const today = new Date();
        for (let i = 0; i < 12; i++) {
          const start = new Date(today.getFullYear(), today.getMonth() + i, 1);
          const end = new Date(today.getFullYear(), today.getMonth() + i + 1, 0);
          periods.push({ start, end });
        }
      }

      const forecasts: CashFlowForecastData[] = [];

      for (const period of periods) {
        // Get historical data for trend analysis
        const historicalTransactions = await prisma.financialTransaction.findMany({
          where: {
            ...(projectId && { projectId }),
            transactionDate: {
              gte: new Date(period.start.getTime() - 365 * 24 * 60 * 60 * 1000), // Last year
              lt: period.start,
            },
          },
          include: {
            project: true,
          },
        });

        // Get pending invoices and quotes for inflow prediction
        const pendingInvoices = await prisma.invoice.findMany({
          where: {
            paymentStatus: { in: ['SENT', 'VIEWED'] },
            ...(projectId && { projectId }),
            dueDate: {
              gte: period.start,
              lte: period.end,
            },
          },
        });

        // Calculate expected inflow from pending invoices
        const expectedInflow = pendingInvoices.reduce((sum, invoice) => 
          sum + Number(invoice.total), 0);

        // Calculate expected outflow based on historical patterns
        const historicalOutflow = historicalTransactions
          .filter(t => t.type === TransactionType.EXPENSE)
          .reduce((sum, t) => sum + Number(t.amountDKK), 0);
        
        // Simple projection: average monthly outflow
        const monthsOfHistory = historicalTransactions.length > 0 ? 
          Math.max(1, Math.floor(historicalTransactions.length / 30)) : 1;
        const expectedOutflow = historicalOutflow / monthsOfHistory;

        const netCashFlow = expectedInflow - expectedOutflow;

        // Create forecast record
        const forecast = await prisma.cashFlowForecast.create({
          data: {
            projectId: projectId || '',
            forecastDate: new Date(),
            period: 'MONTHLY',
            periodStart: period.start,
            periodEnd: period.end,
            expectedInflow: new Decimal(expectedInflow),
            expectedOutflow: new Decimal(expectedOutflow),
            netCashFlow: new Decimal(netCashFlow),
            cumulativeFlow: new Decimal(0), // Will be calculated after all periods
            inflowBreakdown: {
              invoices: expectedInflow,
              estimates: 0, // Could be enhanced with quote conversion prediction
            },
            outflowBreakdown: {
              materials: expectedOutflow * 0.4,
              labor: expectedOutflow * 0.3,
              overhead: expectedOutflow * 0.3,
            },
            confidence: 0.75, // Base confidence, could be enhanced with ML
          },
        });

        forecasts.push({
          periodStart: period.start,
          periodEnd: period.end,
          expectedInflow,
          expectedOutflow,
          netCashFlow,
          cumulativeFlow: 0, // Will be calculated
          confidence: 0.75,
          breakdown: {
            inflowSources: [
              { source: 'Pending Invoices', amount: expectedInflow, confidence: 0.9 },
            ],
            outflowCategories: [
              { category: 'Materials', amount: expectedOutflow * 0.4, confidence: 0.8 },
              { category: 'Labor', amount: expectedOutflow * 0.3, confidence: 0.8 },
              { category: 'Overhead', amount: expectedOutflow * 0.3, confidence: 0.7 },
            ],
          },
        });
      }

      // Calculate cumulative flows
      let runningTotal = 0;
      for (const forecast of forecasts) {
        runningTotal += forecast.netCashFlow;
        forecast.cumulativeFlow = runningTotal;
      }

      return forecasts;

    } catch (error) {
      console.error('Error creating cash flow forecast:', error);
      throw new Error('Failed to create cash flow forecast');
    }
  }

  /**
   * Generate budget vs actual variance report
   */
  async generateBudgetVarianceReport(projectId?: string): Promise<BudgetVarianceReport[]> {
    try {
      const whereClause = projectId ? { id: projectId } : {};
      
      const projects = await prisma.project.findMany({
        where: whereClause,
        include: {
          budgets: {
            where: { status: 'APPROVED' },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          transactions: true,
        },
      });

      const reports: BudgetVarianceReport[] = [];

      for (const project of projects) {
        const budget = project.budgets[0];
        if (!budget) continue;

        // Calculate actual expenses by category
        const actual = {
          materials: project.transactions
            .filter(t => t.type === 'EXPENSE' && t.category === 'MATERIALS')
            .reduce((sum, t) => sum + Number(t.amountDKK), 0),
          labor: project.transactions
            .filter(t => t.type === 'EXPENSE' && t.category === 'LABOR')
            .reduce((sum, t) => sum + Number(t.amountDKK), 0),
          subcontractors: project.transactions
            .filter(t => t.type === 'EXPENSE' && t.category === 'SUBCONTRACTOR')
            .reduce((sum, t) => sum + Number(t.amountDKK), 0),
          equipment: project.transactions
            .filter(t => t.type === 'EXPENSE' && t.category === 'EQUIPMENT')
            .reduce((sum, t) => sum + Number(t.amountDKK), 0),
          overhead: project.transactions
            .filter(t => t.type === 'EXPENSE' && t.category === 'OVERHEAD')
            .reduce((sum, t) => sum + Number(t.amountDKK), 0),
        };

        actual.total = Object.values(actual).reduce((sum, cost) => sum + cost, 0);

        const budgetData = {
          materials: Number(budget.materials),
          labor: Number(budget.labor),
          subcontractors: Number(budget.subcontractors),
          equipment: Number(budget.equipment),
          overhead: Number(budget.overhead),
          total: Number(budget.totalBudget),
        };

        // Calculate variance
        const variance = {
          materials: {
            amount: actual.materials - budgetData.materials,
            percentage: budgetData.materials > 0 ? 
              ((actual.materials - budgetData.materials) / budgetData.materials) * 100 : 0,
          },
          labor: {
            amount: actual.labor - budgetData.labor,
            percentage: budgetData.labor > 0 ? 
              ((actual.labor - budgetData.labor) / budgetData.labor) * 100 : 0,
          },
          subcontractors: {
            amount: actual.subcontractors - budgetData.subcontractors,
            percentage: budgetData.subcontractors > 0 ? 
              ((actual.subcontractors - budgetData.subcontractors) / budgetData.subcontractors) * 100 : 0,
          },
          equipment: {
            amount: actual.equipment - budgetData.equipment,
            percentage: budgetData.equipment > 0 ? 
              ((actual.equipment - budgetData.equipment) / budgetData.equipment) * 100 : 0,
          },
          overhead: {
            amount: actual.overhead - budgetData.overhead,
            percentage: budgetData.overhead > 0 ? 
              ((actual.overhead - budgetData.overhead) / budgetData.overhead) * 100 : 0,
          },
          total: {
            amount: actual.total - budgetData.total,
            percentage: budgetData.total > 0 ? 
              ((actual.total - budgetData.total) / budgetData.total) * 100 : 0,
          },
        };

        // Determine status
        let status: 'under_budget' | 'on_budget' | 'over_budget' = 'on_budget';
        if (variance.total.percentage > 10) {
          status = 'over_budget';
        } else if (variance.total.percentage < -10) {
          status = 'under_budget';
        }

        reports.push({
          projectId: project.id,
          projectName: project.name,
          budget: budgetData,
          actual,
          variance,
          status,
        });
      }

      return reports;

    } catch (error) {
      console.error('Error generating budget variance report:', error);
      throw new Error('Failed to generate budget variance report');
    }
  }

  /**
   * Create financial alerts based on thresholds
   */
  async checkFinancialAlerts(): Promise<void> {
    try {
      const projects = await prisma.project.findMany({
        include: {
          budgets: {
            where: { status: 'APPROVED' },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          transactions: true,
          invoices: true,
        },
      });

      for (const project of projects) {
        const budget = project.budgets[0];
        if (!budget) continue;

        // Check budget overrun
        const totalActualCosts = project.transactions
          .filter(t => t.type === 'EXPENSE')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0);

        const budgetTotal = Number(budget.totalBudget);
        const overrunPercentage = budgetTotal > 0 ? 
          ((totalActualCosts - budgetTotal) / budgetTotal) * 100 : 0;

        if (overrunPercentage > 10) {
          await this.createAlert({
            type: AlertType.BUDGET_OVERRUN,
            severity: overrunPercentage > 25 ? AlertSeverity.CRITICAL : AlertSeverity.HIGH,
            title: `Budget Overrun Alert - ${project.name}`,
            message: `Project is ${overrunPercentage.toFixed(1)}% over budget (${totalActualCosts} DKK vs ${budgetTotal} DKK budget)`,
            projectId: project.id,
            threshold: budgetTotal,
            actualValue: totalActualCosts,
          });
        }

        // Check overdue invoices
        const overdueInvoices = project.invoices.filter(
          invoice => invoice.paymentStatus === 'OVERDUE' || 
          (invoice.paymentStatus === 'UNPAID' && invoice.dueDate < new Date())
        );

        if (overdueInvoices.length > 0) {
          const totalOverdue = overdueInvoices.reduce((sum, inv) => sum + Number(inv.total), 0);
          
          await this.createAlert({
            type: AlertType.PAYMENT_OVERDUE,
            severity: AlertSeverity.HIGH,
            title: `Overdue Payments - ${project.name}`,
            message: `${overdueInvoices.length} invoice(s) overdue totaling ${totalOverdue} DKK`,
            projectId: project.id,
            actualValue: totalOverdue,
          });
        }

        // Check low profit margin
        const totalRevenue = project.transactions
          .filter(t => t.type === 'INCOME')
          .reduce((sum, t) => sum + Number(t.amountDKK), 0);

        const profitMargin = totalRevenue > 0 ? 
          ((totalRevenue - totalActualCosts) / totalRevenue) * 100 : 0;

        if (profitMargin < 10 && totalRevenue > 0) {
          await this.createAlert({
            type: AlertType.PROFIT_MARGIN_LOW,
            severity: profitMargin < 5 ? AlertSeverity.CRITICAL : AlertSeverity.MEDIUM,
            title: `Low Profit Margin - ${project.name}`,
            message: `Profit margin is ${profitMargin.toFixed(1)}% (below 10% threshold)`,
            projectId: project.id,
            threshold: 10,
            actualValue: profitMargin,
          });
        }
      }

    } catch (error) {
      console.error('Error checking financial alerts:', error);
      throw new Error('Failed to check financial alerts');
    }
  }

  /**
   * Helper method to calculate budget variance percentage
   */
  private async calculateBudgetVariance(projectId?: string): Promise<number> {
    try {
      const reports = await this.generateBudgetVarianceReport(projectId);
      
      if (reports.length === 0) return 0;
      
      // Return average variance percentage across all projects
      const avgVariance = reports.reduce((sum, report) => 
        sum + report.variance.total.percentage, 0) / reports.length;
      
      return avgVariance;
      
    } catch (error) {
      console.error('Error calculating budget variance:', error);
      return 0;
    }
  }

  /**
   * Helper method to create financial alerts
   */
  private async createAlert(alertData: {
    type: AlertType;
    severity: AlertSeverity;
    title: string;
    message: string;
    projectId?: string;
    threshold?: number;
    actualValue?: number;
  }): Promise<void> {
    try {
      // Check if similar alert already exists and is active
      const existingAlert = await prisma.financialAlert.findFirst({
        where: {
          type: alertData.type,
          projectId: alertData.projectId,
          status: 'ACTIVE',
        },
      });

      if (existingAlert) {
        // Update existing alert
        await prisma.financialAlert.update({
          where: { id: existingAlert.id },
          data: {
            message: alertData.message,
            actualValue: alertData.actualValue ? new Decimal(alertData.actualValue) : null,
            updatedAt: new Date(),
          },
        });
      } else {
        // Create new alert
        await prisma.financialAlert.create({
          data: {
            type: alertData.type,
            severity: alertData.severity,
            title: alertData.title,
            message: alertData.message,
            projectId: alertData.projectId,
            threshold: alertData.threshold ? new Decimal(alertData.threshold) : null,
            actualValue: alertData.actualValue ? new Decimal(alertData.actualValue) : null,
          },
        });
      }

    } catch (error) {
      console.error('Error creating financial alert:', error);
    }
  }

  /**
   * Convert currency using stored exchange rates
   */
  async convertCurrency(amount: number, fromCurrency: string, toCurrency: string = 'DKK'): Promise<number> {
    try {
      if (fromCurrency === toCurrency) return amount;

      const rate = await prisma.currencyRate.findFirst({
        where: {
          fromCurrency,
          toCurrency,
        },
        orderBy: {
          rateDate: 'desc',
        },
      });

      if (!rate) {
        console.warn(`No exchange rate found for ${fromCurrency} to ${toCurrency}`);
        return amount; // Return original amount if no rate found
      }

      return amount * Number(rate.rate);

    } catch (error) {
      console.error('Error converting currency:', error);
      return amount;
    }
  }
}

export const financialAnalyticsService = new FinancialAnalyticsService();