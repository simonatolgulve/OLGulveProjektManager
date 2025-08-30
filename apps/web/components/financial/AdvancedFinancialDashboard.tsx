'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Calculator, 
  FileSpreadsheet,
  Receipt,
  AlertTriangle,
  CheckCircle,
  BarChart3,
  PieChart,
  Calendar,
  Target,
  Wallet,
  Activity,
  Download,
  Refresh,
  Settings,
  Bell,
  Eye,
  EyeOff
} from 'lucide-react';
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, PieChart as RechartsPieChart, Cell } from 'recharts';
import Link from 'next/link';

interface FinancialKPIs {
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

interface ProfitLossData {
  period: {
    start: string;
    end: string;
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

interface CashFlowForecast {
  periodStart: string;
  periodEnd: string;
  expectedInflow: number;
  expectedOutflow: number;
  netCashFlow: number;
  cumulativeFlow: number;
  confidence: number;
}

interface BudgetVariance {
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

interface FinancialAlert {
  id: string;
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  message: string;
  threshold?: number;
  actualValue?: number;
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  createdAt: string;
  project?: {
    id: string;
    name: string;
  };
}

interface ExecutiveDashboardData {
  period: {
    start: string;
    end: string;
    name: string;
  };
  summary: {
    totalRevenue: number;
    totalCosts: number;
    grossProfit: number;
    grossMargin: number;
    totalProjects: number;
    profitableProjects: number;
    profitableProjectsPercent: number;
    criticalAlerts: number;
  };
  kpis: FinancialKPIs;
  cashFlow: {
    current: CashFlowForecast | null;
    next3Months: number;
  };
  topProjects: BudgetVariance[];
  problemProjects: BudgetVariance[];
  recentAlerts: FinancialAlert[];
  monthlyTrend: Array<{
    projectId: string;
    projectName: string;
    revenue: number;
  }>;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8'];

export function AdvancedFinancialDashboard() {
  const [data, setData] = useState<{
    kpis: FinancialKPIs | null;
    profitLoss: ProfitLossData | null;
    cashFlow: CashFlowForecast[] | null;
    budgetVariance: BudgetVariance[] | null;
    alerts: FinancialAlert[] | null;
    executiveDashboard: ExecutiveDashboardData | null;
  }>({
    kpis: null,
    profitLoss: null,
    cashFlow: null,
    budgetVariance: null,
    alerts: null,
    executiveDashboard: null,
  });
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState('current_year');
  const [activeTab, setActiveTab] = useState('overview');
  const [showSensitiveData, setShowSensitiveData] = useState(false);

  useEffect(() => {
    fetchFinancialData();
  }, [selectedPeriod]);

  const fetchFinancialData = async () => {
    try {
      setLoading(true);
      
      const endpoints = [
        '/api/proxy/financial-reporting/kpis',
        '/api/proxy/financial-reporting/profit-loss',
        '/api/proxy/financial-reporting/cash-flow-forecast',
        '/api/proxy/financial-reporting/budget-variance',
        '/api/proxy/financial-reporting/alerts?limit=20',
        `/api/proxy/financial-reporting/executive-dashboard?period=${selectedPeriod}`,
      ];

      const responses = await Promise.all(
        endpoints.map(endpoint => 
          fetch(endpoint, { credentials: 'include' })
            .then(res => res.ok ? res.json() : Promise.reject(res))
        )
      );

      const [kpis, profitLoss, cashFlow, budgetVariance, alerts, executiveDashboard] = responses;

      setData({
        kpis: kpis.success ? kpis.data : null,
        profitLoss: profitLoss.success ? profitLoss.data : null,
        cashFlow: cashFlow.success ? cashFlow.data : null,
        budgetVariance: budgetVariance.success ? budgetVariance.data : null,
        alerts: alerts.success ? alerts.data : null,
        executiveDashboard: executiveDashboard.success ? executiveDashboard.data : null,
      });

    } catch (err) {
      console.error('Error fetching financial data:', err);
      setError('Failed to load financial data');
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number): string => {
    if (!showSensitiveData) {
      return '***';
    }
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatPercentage = (value: number): string => {
    return `${value.toFixed(1)}%`;
  };

  const getSeverityColor = (severity: string): string => {
    switch (severity) {
      case 'CRITICAL': return 'destructive';
      case 'HIGH': return 'destructive';
      case 'MEDIUM': return 'warning';
      case 'LOW': return 'secondary';
      default: return 'secondary';
    }
  };

  const getVarianceColor = (percentage: number): string => {
    if (percentage > 10) return 'text-red-600';
    if (percentage < -10) return 'text-green-600';
    return 'text-yellow-600';
  };

  const exportToExcel = async () => {
    try {
      const response = await fetch('/api/proxy/financial-reporting/profit-loss?format=excel', {
        credentials: 'include',
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `financial-report-${new Date().toISOString().split('T')[0]}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.error('Error exporting to Excel:', error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-red-600 mb-4">{error}</p>
        <Button onClick={fetchFinancialData}>
          <Refresh className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold">Advanced Financial Analytics</h1>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSensitiveData(!showSensitiveData)}
          >
            {showSensitiveData ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
        </div>
        
        <div className="flex gap-2">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="px-3 py-2 border rounded-md"
          >
            <option value="current_month">Indeværende måned</option>
            <option value="current_quarter">Indeværende kvartal</option>
            <option value="current_year">Indeværende år</option>
          </select>
          
          <Button variant="outline" onClick={fetchFinancialData}>
            <Refresh className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          
          <Button variant="outline" onClick={exportToExcel}>
            <Download className="h-4 w-4 mr-2" />
            Eksportér
          </Button>
        </div>
      </div>

      {/* Executive Summary Cards */}
      {data.executiveDashboard && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Omsætning</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatCurrency(data.executiveDashboard.summary.totalRevenue)}
              </div>
              <p className="text-xs text-muted-foreground">
                {formatPercentage(data.executiveDashboard.summary.grossMargin)} bruttomarginal
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Bruttofortjeneste</CardTitle>
              <TrendingUp className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {formatCurrency(data.executiveDashboard.summary.grossProfit)}
              </div>
              <p className="text-xs text-muted-foreground">
                {data.executiveDashboard.summary.profitableProjects} af {data.executiveDashboard.summary.totalProjects} profitable projekter
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Cash Flow (3 mdr)</CardTitle>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${data.executiveDashboard.cashFlow.next3Months >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {formatCurrency(data.executiveDashboard.cashFlow.next3Months)}
              </div>
              <p className="text-xs text-muted-foreground">
                Forventet næste 3 måneder
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Kritiske Advarsler</CardTitle>
              <Bell className={`h-4 w-4 ${data.executiveDashboard.summary.criticalAlerts > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${data.executiveDashboard.summary.criticalAlerts > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {data.executiveDashboard.summary.criticalAlerts}
              </div>
              <p className="text-xs text-muted-foreground">
                Kræver opmærksomhed
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Dashboard Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-6">
          <TabsTrigger value="overview">Oversigt</TabsTrigger>
          <TabsTrigger value="kpis">KPI'er</TabsTrigger>
          <TabsTrigger value="profit-loss">Resultat</TabsTrigger>
          <TabsTrigger value="cashflow">Cash Flow</TabsTrigger>
          <TabsTrigger value="budget">Budget</TabsTrigger>
          <TabsTrigger value="alerts">Advarsler</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Revenue Trend Chart */}
            {data.profitLoss && (
              <Card>
                <CardHeader>
                  <CardTitle>Omsætning pr. Projekt</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={data.profitLoss.revenue.revenueByProject.slice(0, 10)}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis 
                        dataKey="projectName" 
                        angle={-45} 
                        textAnchor="end" 
                        height={100}
                        fontSize={12}
                      />
                      <YAxis />
                      <Tooltip formatter={(value) => [formatCurrency(value as number), 'Omsætning']} />
                      <Bar dataKey="revenue" fill="#0088FE" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Cost Breakdown Pie Chart */}
            {data.profitLoss && (
              <Card>
                <CardHeader>
                  <CardTitle>Omkostningsfordeling</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <RechartsPieChart>
                      <Tooltip formatter={(value) => formatCurrency(value as number)} />
                      <RechartsPieChart
                        data={[
                          { name: 'Materialer', value: data.profitLoss.costs.materials },
                          { name: 'Arbejdskraft', value: data.profitLoss.costs.labor },
                          { name: 'Underentreprenører', value: data.profitLoss.costs.subcontractors },
                          { name: 'Udstyr', value: data.profitLoss.costs.equipment },
                          { name: 'Overhead', value: data.profitLoss.costs.overhead },
                        ]}
                        cx="50%"
                        cy="50%"
                        outerRadius={100}
                        dataKey="value"
                      >
                        {data.profitLoss.costs && Object.entries(data.profitLoss.costs)
                          .filter(([key]) => key !== 'totalCosts')
                          .map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))
                        }
                      </RechartsPieChart>
                    </RechartsPieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Top and Problem Projects */}
          {data.executiveDashboard && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Performing Projects */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-green-600" />
                    Top Udførende Projekter
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {data.executiveDashboard.topProjects.slice(0, 5).map((project) => (
                      <div key={project.projectId} className="flex justify-between items-center">
                        <div>
                          <Link 
                            href={`/dashboard/financial-overview/${project.projectId}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {project.projectName}
                          </Link>
                          <p className="text-sm text-gray-500">
                            {formatCurrency(project.variance.total.amount)} under budget
                          </p>
                        </div>
                        <Badge variant="secondary" className="text-green-600">
                          {formatPercentage(-project.variance.total.percentage)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Problem Projects */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-red-600" />
                    Problematiske Projekter
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {data.executiveDashboard.problemProjects.slice(0, 5).map((project) => (
                      <div key={project.projectId} className="flex justify-between items-center">
                        <div>
                          <Link 
                            href={`/dashboard/financial-overview/${project.projectId}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {project.projectName}
                          </Link>
                          <p className="text-sm text-gray-500">
                            {formatCurrency(project.variance.total.amount)} over budget
                          </p>
                        </div>
                        <Badge variant="destructive">
                          +{formatPercentage(project.variance.total.percentage)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* KPIs Tab */}
        <TabsContent value="kpis" className="space-y-6">
          {data.kpis && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Bruttomarginal</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold mb-2">
                    {formatPercentage(data.kpis.grossMargin)}
                  </div>
                  <Progress value={Math.max(0, Math.min(100, data.kpis.grossMargin))} className="mb-2" />
                  <p className="text-sm text-gray-500">
                    Target: 15-25%
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>ROI</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold mb-2">
                    {formatPercentage(data.kpis.roi)}
                  </div>
                  <Progress value={Math.max(0, Math.min(100, data.kpis.roi))} className="mb-2" />
                  <p className="text-sm text-gray-500">
                    Return on Investment
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Omkostning pr. m²</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold mb-2">
                    {formatCurrency(data.kpis.costPerSquareMeter)}
                  </div>
                  <p className="text-sm text-gray-500">
                    Gennemsnitlig omkostning
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Budget Afvigelse</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className={`text-3xl font-bold mb-2 ${getVarianceColor(data.kpis.budgetVariance)}`}>
                    {formatPercentage(data.kpis.budgetVariance)}
                  </div>
                  <Progress 
                    value={Math.abs(data.kpis.budgetVariance)} 
                    className={`mb-2 ${data.kpis.budgetVariance > 0 ? 'bg-red-100' : 'bg-green-100'}`} 
                  />
                  <p className="text-sm text-gray-500">
                    Gennemsnitlig afvigelse
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Dage til Betaling</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold mb-2">
                    {data.kpis.daysOutstanding.toFixed(0)} dage
                  </div>
                  <Progress value={Math.min(100, (data.kpis.daysOutstanding / 60) * 100)} className="mb-2" />
                  <p className="text-sm text-gray-500">
                    Gennemsnitlig betalingsperiode
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Omsætning pr. Projekt</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold mb-2">
                    {formatCurrency(data.kpis.revenuePerProject)}
                  </div>
                  <p className="text-sm text-gray-500">
                    Gennemsnitlig projektomsætning
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* Cash Flow Tab */}
        <TabsContent value="cashflow" className="space-y-6">
          {data.cashFlow && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Cash Flow Prognose (12 måneder)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={400}>
                    <AreaChart data={data.cashFlow}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis 
                        dataKey="periodStart" 
                        tickFormatter={(value) => new Date(value).toLocaleDateString('da-DK', { month: 'short' })}
                      />
                      <YAxis tickFormatter={(value) => `${(value / 1000).toFixed(0)}k`} />
                      <Tooltip 
                        formatter={(value, name) => [formatCurrency(value as number), name]}
                        labelFormatter={(value) => new Date(value).toLocaleDateString('da-DK', { month: 'long', year: 'numeric' })}
                      />
                      <Legend />
                      <Area 
                        type="monotone" 
                        dataKey="expectedInflow" 
                        stackId="1" 
                        stroke="#00C49F" 
                        fill="#00C49F" 
                        fillOpacity={0.6}
                        name="Forventet Indgående"
                      />
                      <Area 
                        type="monotone" 
                        dataKey="expectedOutflow" 
                        stackId="2" 
                        stroke="#FF8042" 
                        fill="#FF8042" 
                        fillOpacity={0.6}
                        name="Forventet Udgående"
                      />
                      <Line 
                        type="monotone" 
                        dataKey="cumulativeFlow" 
                        stroke="#8884D8" 
                        strokeWidth={2}
                        name="Kumulativ Cash Flow"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Cash Flow Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {data.cashFlow.slice(0, 3).map((forecast, index) => (
                  <Card key={index}>
                    <CardHeader>
                      <CardTitle className="text-sm">
                        {new Date(forecast.periodStart).toLocaleDateString('da-DK', { month: 'long', year: 'numeric' })}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-500">Indgående:</span>
                          <span className="text-sm font-medium text-green-600">
                            {formatCurrency(forecast.expectedInflow)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-500">Udgående:</span>
                          <span className="text-sm font-medium text-red-600">
                            {formatCurrency(forecast.expectedOutflow)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t pt-2">
                          <span className="text-sm font-medium">Netto:</span>
                          <span className={`text-sm font-bold ${forecast.netCashFlow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {formatCurrency(forecast.netCashFlow)}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500">
                          Tillid: {formatPercentage(forecast.confidence * 100)}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {/* Alerts Tab */}
        <TabsContent value="alerts" className="space-y-6">
          {data.alerts && (
            <Card>
              <CardHeader>
                <CardTitle>Finansielle Advarsler</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {data.alerts.map((alert) => (
                    <div key={alert.id} className="flex items-start gap-3 p-4 border rounded-lg">
                      <div className="flex-shrink-0">
                        <AlertTriangle className={`h-5 w-5 ${
                          alert.severity === 'CRITICAL' ? 'text-red-600' : 
                          alert.severity === 'HIGH' ? 'text-orange-600' : 
                          alert.severity === 'MEDIUM' ? 'text-yellow-600' : 'text-blue-600'
                        }`} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h4 className="font-medium">{alert.title}</h4>
                          <div className="flex items-center gap-2">
                            <Badge variant={getSeverityColor(alert.severity)}>
                              {alert.severity}
                            </Badge>
                            {alert.status === 'ACKNOWLEDGED' && (
                              <Badge variant="outline">Anerkendt</Badge>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-gray-600 mt-1">{alert.message}</p>
                        {alert.project && (
                          <p className="text-xs text-gray-500 mt-2">
                            Projekt: {alert.project.name}
                          </p>
                        )}
                        <p className="text-xs text-gray-400 mt-1">
                          {new Date(alert.createdAt).toLocaleDateString('da-DK')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Budget Tab */}
        <TabsContent value="budget" className="space-y-6">
          {data.budgetVariance && (
            <Card>
              <CardHeader>
                <CardTitle>Budget vs. Faktiske Omkostninger</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Projekt</th>
                        <th className="text-right p-2">Budget</th>
                        <th className="text-right p-2">Faktisk</th>
                        <th className="text-right p-2">Afvigelse</th>
                        <th className="text-center p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.budgetVariance.map((project) => (
                        <tr key={project.projectId} className="border-b hover:bg-gray-50">
                          <td className="p-2">
                            <Link
                              href={`/dashboard/financial-overview/${project.projectId}`}
                              className="text-blue-600 hover:underline font-medium"
                            >
                              {project.projectName}
                            </Link>
                          </td>
                          <td className="text-right p-2">
                            {formatCurrency(project.budget.total)}
                          </td>
                          <td className="text-right p-2">
                            {formatCurrency(project.actual.total)}
                          </td>
                          <td className={`text-right p-2 ${getVarianceColor(project.variance.total.percentage)}`}>
                            {formatCurrency(project.variance.total.amount)} 
                            ({formatPercentage(project.variance.total.percentage)})
                          </td>
                          <td className="text-center p-2">
                            <Badge variant={
                              project.status === 'under_budget' ? 'default' :
                              project.status === 'on_budget' ? 'secondary' : 'destructive'
                            }>
                              {project.status === 'under_budget' ? 'Under budget' :
                               project.status === 'on_budget' ? 'På budget' : 'Over budget'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}