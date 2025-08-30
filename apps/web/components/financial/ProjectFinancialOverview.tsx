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
  CheckCircle,
  ArrowLeft,
  PieChart,
  BarChart3
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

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

interface ProjectData {
  project: {
    id: string;
    name: string;
    address: string;
    status: string;
  };
  financialOverview: FinancialOverview;
}

interface ProjectFinancialOverviewProps {
  projectId: string;
}

export function ProjectFinancialOverview({ projectId }: ProjectFinancialOverviewProps) {
  const [data, setData] = useState<ProjectData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetchProjectData();
  }, [projectId]);

  const fetchProjectData = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/proxy/financial-overview/project/${projectId}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch project financial data');
      }

      const result = await response.json();
      if (result.success) {
        setData(result.data);
      } else {
        throw new Error(result.message || 'Failed to load project data');
      }
    } catch (err) {
      console.error('Error fetching project data:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const handleReadyForInvoice = async () => {
    try {
      setInvoiceLoading(true);
      const response = await fetch(`/api/proxy/financial-overview/project/${projectId}/ready-for-invoice`, {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || 'Failed to mark project ready for invoice');
      }

      // Refresh data after successful update
      await fetchProjectData();
      
      // Show success message (you might want to use a toast library)
      alert('Project marked as ready for invoice successfully!');
    } catch (err) {
      console.error('Error marking ready for invoice:', err);
      alert(err instanceof Error ? err.message : 'Failed to mark ready for invoice');
    } finally {
      setInvoiceLoading(false);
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
        return <TrendingUp className="h-6 w-6 text-green-600" />;
      case 'negative':
        return <TrendingDown className="h-6 w-6 text-red-600" />;
      default:
        return <AlertTriangle className="h-6 w-6 text-yellow-600" />;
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
        <div className="space-x-2">
          <Button onClick={fetchProjectData}>Retry</Button>
          <Link href="/dashboard/financial-overview">
            <Button variant="outline">Back to Overview</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="text-center py-8">No project data available</div>;
  }

  const { project, financialOverview } = data;

  return (
    <div className="space-y-6">
      {/* Navigation */}
      <div className="flex items-center gap-4">
        <Link href="/dashboard/financial-overview">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Overview
          </Button>
        </Link>
        <div className="flex-1">
          <h2 className="text-xl font-semibold">{project.name}</h2>
          <p className="text-gray-600">{project.address}</p>
        </div>
        <Badge className={`${
          project.status === 'COMPLETED' ? 'bg-green-100 text-green-800' :
          project.status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-800' :
          project.status === 'REVIEW' ? 'bg-yellow-100 text-yellow-800' :
          'bg-gray-100 text-gray-800'
        }`}>
          {project.status}
        </Badge>
      </div>

      {/* Contract Value Section */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Original Estimate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">
              {formatCurrency(financialOverview.contractValue.originalEstimate)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Approved Extras</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {formatCurrency(financialOverview.contractValue.approvedChangeOrders)}
            </div>
            <p className="text-xs text-gray-500 mt-1">Aftalesedler</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Total Contract Value</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {formatCurrency(financialOverview.contractValue.totalContractValue)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Costs Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PieChart className="h-5 w-5" />
            Cost Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
            <div className="text-center">
              <div className="text-lg font-semibold text-blue-600">
                {formatCurrency(financialOverview.costs.materials)}
              </div>
              <div className="text-sm text-gray-600">Materials</div>
              <div className="text-xs text-gray-500">
                {financialOverview.breakdown.materialsPercentage.toFixed(1)}%
              </div>
              <Progress 
                value={financialOverview.breakdown.materialsPercentage} 
                className="mt-2 h-2"
              />
            </div>

            <div className="text-center">
              <div className="text-lg font-semibold text-green-600">
                {formatCurrency(financialOverview.costs.labor)}
              </div>
              <div className="text-sm text-gray-600">Labor</div>
              <div className="text-xs text-gray-500">
                {financialOverview.breakdown.laborPercentage.toFixed(1)}%
              </div>
              <Progress 
                value={financialOverview.breakdown.laborPercentage} 
                className="mt-2 h-2"
              />
            </div>

            <div className="text-center">
              <div className="text-lg font-semibold text-orange-600">
                {formatCurrency(financialOverview.costs.subcontractors)}
              </div>
              <div className="text-sm text-gray-600">Subcontractors</div>
              <div className="text-xs text-gray-500">
                {financialOverview.breakdown.subcontractorsPercentage.toFixed(1)}%
              </div>
              <Progress 
                value={financialOverview.breakdown.subcontractorsPercentage} 
                className="mt-2 h-2"
              />
            </div>

            <div className="text-center">
              <div className="text-lg font-semibold text-purple-600">
                {formatCurrency(financialOverview.costs.equipment)}
              </div>
              <div className="text-sm text-gray-600">Equipment</div>
              <div className="text-xs text-gray-500">
                {financialOverview.breakdown.equipmentPercentage.toFixed(1)}%
              </div>
              <Progress 
                value={financialOverview.breakdown.equipmentPercentage} 
                className="mt-2 h-2"
              />
            </div>

            <div className="text-center">
              <div className="text-lg font-semibold text-gray-600">
                {formatCurrency(financialOverview.costs.overhead)}
              </div>
              <div className="text-sm text-gray-600">Overhead</div>
              <div className="text-xs text-gray-500">
                {financialOverview.breakdown.overheadPercentage.toFixed(1)}%
              </div>
              <Progress 
                value={financialOverview.breakdown.overheadPercentage} 
                className="mt-2 h-2"
              />
            </div>
          </div>

          <div className="border-t pt-4">
            <div className="flex justify-between items-center">
              <span className="text-lg font-semibold">Total Costs</span>
              <span className="text-xl font-bold text-red-600">
                {formatCurrency(financialOverview.costs.totalCosts)}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Variance Analysis */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Variance Analysis
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-gray-600">Gross Profit/Loss</span>
                <span className={`text-xl font-bold ${
                  financialOverview.variance.grossProfit >= 0 ? 'text-green-600' : 'text-red-600'
                }`}>
                  {formatCurrency(financialOverview.variance.grossProfit)}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-600">Gross Margin</span>
                <span className={`text-lg font-semibold ${getPerformanceColor(financialOverview.variance.performance)}`}>
                  {financialOverview.variance.grossMargin.toFixed(1)}%
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-600">Profit Margin</span>
                <span className={`text-lg font-semibold ${getPerformanceColor(financialOverview.variance.performance)}`}>
                  {financialOverview.variance.profitMargin.toFixed(1)}%
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-600">Performance</span>
                <div className="flex items-center gap-2">
                  {getPerformanceIcon(financialOverview.variance.performance)}
                  <span className={`font-semibold capitalize ${getPerformanceColor(financialOverview.variance.performance)}`}>
                    {financialOverview.variance.performance}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Invoicing Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-gray-600">Total Billed</span>
                <span className="text-lg font-semibold">
                  {formatCurrency(financialOverview.invoicing.totalBilled)}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-600">Remaining to Bill</span>
                <span className="text-lg font-semibold text-blue-600">
                  {formatCurrency(financialOverview.invoicing.remainingToBill)}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-600">Ready for Invoice</span>
                <div className="flex items-center gap-2">
                  {financialOverview.invoicing.readyForInvoice ? (
                    <CheckCircle className="h-5 w-5 text-green-600" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-yellow-600" />
                  )}
                  <span className={`font-semibold ${
                    financialOverview.invoicing.readyForInvoice ? 'text-green-600' : 'text-yellow-600'
                  }`}>
                    {financialOverview.invoicing.readyForInvoice ? 'Yes' : 'Not Ready'}
                  </span>
                </div>
              </div>

              {financialOverview.invoicing.readyForInvoice && (
                <div className="pt-4 border-t">
                  <Button
                    onClick={handleReadyForInvoice}
                    disabled={invoiceLoading}
                    className="w-full"
                  >
                    {invoiceLoading ? 'Processing...' : 'Mark Ready for Invoice'}
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-4 justify-center">
        <Button
          onClick={() => window.open(`/api/proxy/financial-overview/project/${projectId}/export-excel`, '_blank')}
          variant="outline"
        >
          <FileSpreadsheet className="h-4 w-4 mr-2" />
          Export to Excel
        </Button>
        
        <Link href={`/dashboard/projects/${projectId}`}>
          <Button variant="outline">
            View Project Details
          </Button>
        </Link>
      </div>
    </div>
  );
}