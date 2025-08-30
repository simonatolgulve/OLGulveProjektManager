'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Calculator, 
  FileSpreadsheet,
  Receipt,
  AlertTriangle,
  CheckCircle
} from 'lucide-react';
import Link from 'next/link';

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

interface ProjectFinancial {
  projectId: string;
  projectName: string;
  status: string;
  financialOverview: FinancialOverview;
}

interface DashboardData {
  projects: ProjectFinancial[];
  aggregateStats: {
    totalProjects: number;
    totalContractValue: number;
    totalCosts: number;
    totalGrossProfit: number;
    overallMargin: number;
    profitableProjects: number;
    readyForInvoice: number;
  };
}

export function FinancialOverviewDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  useEffect(() => {
    fetchDashboardData();
  }, [selectedStatus]);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedStatus !== 'all') {
        params.append('status', selectedStatus);
      }
      
      const response = await fetch(`/api/proxy/financial-overview/dashboard?${params}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch financial data');
      }

      const result = await response.json();
      if (result.success) {
        setData(result.data);
      } else {
        throw new Error(result.message || 'Failed to load financial data');
      }
    } catch (err) {
      console.error('Error fetching financial data:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const getPerformanceColor = (performance: string): string => {
    switch (performance) {
      case 'positive':
        return 'text-green-600';
      case 'negative':
        return 'text-red-600';
      default:
        return 'text-yellow-600';
    }
  };

  const getPerformanceIcon = (performance: string) => {
    switch (performance) {
      case 'positive':
        return <TrendingUp className="h-4 w-4 text-green-600" />;
      case 'negative':
        return <TrendingDown className="h-4 w-4 text-red-600" />;
      default:
        return <AlertTriangle className="h-4 w-4 text-yellow-600" />;
    }
  };

  const getStatusBadgeColor = (status: string): string => {
    switch (status) {
      case 'COMPLETED':
        return 'bg-green-100 text-green-800';
      case 'IN_PROGRESS':
        return 'bg-blue-100 text-blue-800';
      case 'REVIEW':
        return 'bg-yellow-100 text-yellow-800';
      case 'PLANNING':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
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
        <Button onClick={fetchDashboardData}>Retry</Button>
      </div>
    );
  }

  if (!data) {
    return <div className="text-center py-8">No financial data available</div>;
  }

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="flex gap-2 mb-6">
        <Button
          variant={selectedStatus === 'all' ? 'default' : 'outline'}
          onClick={() => setSelectedStatus('all')}
        >
          All Projects
        </Button>
        <Button
          variant={selectedStatus === 'IN_PROGRESS' ? 'default' : 'outline'}
          onClick={() => setSelectedStatus('IN_PROGRESS')}
        >
          In Progress
        </Button>
        <Button
          variant={selectedStatus === 'REVIEW' ? 'default' : 'outline'}
          onClick={() => setSelectedStatus('REVIEW')}
        >
          Ready for Invoice
        </Button>
        <Button
          variant={selectedStatus === 'COMPLETED' ? 'default' : 'outline'}
          onClick={() => setSelectedStatus('COMPLETED')}
        >
          Completed
        </Button>
      </div>

      {/* Aggregate Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Contract Value</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(data.aggregateStats.totalContractValue)}
            </div>
            <p className="text-xs text-muted-foreground">
              Across {data.aggregateStats.totalProjects} projects
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Costs</CardTitle>
            <Calculator className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(data.aggregateStats.totalCosts)}
            </div>
            <p className="text-xs text-muted-foreground">
              Actual project costs
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Overall Margin</CardTitle>
            {data.aggregateStats.overallMargin > 15 ? (
              <TrendingUp className="h-4 w-4 text-green-600" />
            ) : data.aggregateStats.overallMargin < 5 ? (
              <TrendingDown className="h-4 w-4 text-red-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-yellow-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${
              data.aggregateStats.overallMargin > 15 ? 'text-green-600' :
              data.aggregateStats.overallMargin < 5 ? 'text-red-600' : 'text-yellow-600'
            }`}>
              {data.aggregateStats.overallMargin.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(data.aggregateStats.totalGrossProfit)} gross profit
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ready for Invoice</CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {data.aggregateStats.readyForInvoice}
            </div>
            <p className="text-xs text-muted-foreground">
              {data.aggregateStats.profitableProjects} profitable projects
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Project Financial Overview Table */}
      <Card>
        <CardHeader>
          <CardTitle>Project Financial Performance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 font-medium">Project</th>
                  <th className="text-left p-2 font-medium">Status</th>
                  <th className="text-right p-2 font-medium">Contract Value</th>
                  <th className="text-right p-2 font-medium">Total Costs</th>
                  <th className="text-right p-2 font-medium">Gross Profit</th>
                  <th className="text-right p-2 font-medium">Margin %</th>
                  <th className="text-center p-2 font-medium">Performance</th>
                  <th className="text-center p-2 font-medium">Invoice</th>
                  <th className="text-center p-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.projects.map((project) => (
                  <tr key={project.projectId} className="border-b hover:bg-gray-50">
                    <td className="p-2">
                      <Link
                        href={`/dashboard/financial-overview/${project.projectId}`}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        {project.projectName}
                      </Link>
                    </td>
                    <td className="p-2">
                      <Badge className={getStatusBadgeColor(project.status)}>
                        {project.status}
                      </Badge>
                    </td>
                    <td className="text-right p-2 font-mono text-sm">
                      {formatCurrency(project.financialOverview.contractValue.totalContractValue)}
                    </td>
                    <td className="text-right p-2 font-mono text-sm">
                      {formatCurrency(project.financialOverview.costs.totalCosts)}
                    </td>
                    <td className={`text-right p-2 font-mono text-sm ${
                      project.financialOverview.variance.grossProfit >= 0 ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {formatCurrency(project.financialOverview.variance.grossProfit)}
                    </td>
                    <td className={`text-right p-2 font-mono text-sm ${getPerformanceColor(project.financialOverview.variance.performance)}`}>
                      {project.financialOverview.variance.grossMargin.toFixed(1)}%
                    </td>
                    <td className="text-center p-2">
                      {getPerformanceIcon(project.financialOverview.variance.performance)}
                    </td>
                    <td className="text-center p-2">
                      {project.financialOverview.invoicing.readyForInvoice ? (
                        <CheckCircle className="h-4 w-4 text-green-600 inline" />
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                    <td className="text-center p-2">
                      <div className="flex gap-1 justify-center">
                        <Link href={`/dashboard/financial-overview/${project.projectId}`}>
                          <Button variant="outline" size="sm">
                            Details
                          </Button>
                        </Link>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(`/api/proxy/financial-overview/project/${project.projectId}/export-excel`, '_blank')}
                        >
                          <FileSpreadsheet className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.projects.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              No projects found matching the selected criteria
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}