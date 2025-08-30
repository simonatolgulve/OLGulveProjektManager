import React, { useState, useEffect } from 'react';
import { 
  Card, 
  CardHeader, 
  CardContent, 
  CardTitle 
} from '@/components/ui/card';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { format } from 'date-fns';

interface FinancialKPI {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number;
  revenueGrowth: number;
  operatingCashFlow: number;
}

interface CostCenterAnalysis {
  costCenterId: string;
  name: string;
  budgetedAmount: number;
  actualAmount: number;
  variance: number;
  variancePercentage: number;
}

interface CustomerLifetimeValue {
  customerId: string;
  totalRevenue: number;
  averageOrderValue: number;
  purchaseFrequency: number;
  churnProbability: number;
  predictedLifetimeValue: number;
}

interface ProjectForecast {
  projectId: string;
  projectName: string;
  projectedRevenue: number;
  projectedExpenses: number;
  projectedProfit: number;
  confidenceLevel: number;
}

const FinancialDashboard: React.FC = () => {
  const [kpis, setKPIs] = useState<FinancialKPI | null>(null);
  const [costCenters, setCostCenters] = useState<CostCenterAnalysis[]>([]);
  const [customerValues, setCustomerValues] = useState<CustomerLifetimeValue[]>([]);
  const [projectForecasts, setProjectForecasts] = useState<ProjectForecast[]>([]);
  const [dateRange, setDateRange] = useState<{start: Date, end: Date}>({
    start: new Date(new Date().getFullYear(), 0, 1),
    end: new Date()
  });

  useEffect(() => {
    fetchFinancialData();
  }, [dateRange]);

  const fetchFinancialData = async () => {
    try {
      // Fetch KPIs
      const kpiResponse = await fetch(`/api/financial-analytics/kpis?startDate=${dateRange.start.toISOString()}&endDate=${dateRange.end.toISOString()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const kpiData = await kpiResponse.json();
      setKPIs(kpiData);

      // Fetch Cost Center Analysis
      const costCenterResponse = await fetch(`/api/financial-analytics/cost-centers/budget-analysis?year=${dateRange.start.getFullYear()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const costCenterData = await costCenterResponse.json();
      setCostCenters(costCenterData);

      // Fetch Customer Lifetime Value
      const customerResponse = await fetch('/api/financial-analytics/customer-lifetime-value', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const customerData = await customerResponse.json();
      setCustomerValues(customerData);

      // Fetch Project Forecasts
      const forecastResponse = await fetch('/api/financial-analytics/project-forecasts', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const forecastData = await forecastResponse.json();
      setProjectForecasts(forecastData);

    } catch (error) {
      console.error('Financial data fetch error:', error);
    }
  };

  const renderFinancialKPIChart = () => {
    const data = [
      { name: 'Revenue', value: kpis?.totalRevenue || 0 },
      { name: 'Expenses', value: kpis?.totalExpenses || 0 },
      { name: 'Net Profit', value: kpis?.netProfit || 0 }
    ];

    return (
      <Card>
        <CardHeader>
          <CardTitle>Financial Performance Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="value" stroke="#8884d8" />
            </LineChart>
          </ResponsiveContainer>
          <div className="grid grid-cols-3 gap-4 mt-4">
            <div>
              <p>Total Revenue</p>
              <p className="font-bold">{kpis?.totalRevenue.toLocaleString()} DKK</p>
            </div>
            <div>
              <p>Net Profit</p>
              <p className="font-bold">{kpis?.netProfit.toLocaleString()} DKK</p>
            </div>
            <div>
              <p>Profit Margin</p>
              <p className="font-bold">{kpis?.profitMargin.toFixed(2)}%</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  const renderCostCenterAnalysis = () => (
    <Card>
      <CardHeader>
        <CardTitle>Cost Center Budget Analysis</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cost Center</TableHead>
              <TableHead>Budgeted</TableHead>
              <TableHead>Actual</TableHead>
              <TableHead>Variance</TableHead>
              <TableHead>Variance %</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {costCenters.map(center => (
              <TableRow key={center.costCenterId}>
                <TableCell>{center.name}</TableCell>
                <TableCell>{center.budgetedAmount.toLocaleString()} DKK</TableCell>
                <TableCell>{center.actualAmount.toLocaleString()} DKK</TableCell>
                <TableCell>{center.variance.toLocaleString()} DKK</TableCell>
                <TableCell>{center.variancePercentage.toFixed(2)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  const renderCustomerLifetimeValue = () => (
    <Card>
      <CardHeader>
        <CardTitle>Customer Lifetime Value</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer ID</TableHead>
              <TableHead>Total Revenue</TableHead>
              <TableHead>Avg Order Value</TableHead>
              <TableHead>Churn Probability</TableHead>
              <TableHead>Predicted LTV</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customerValues.map(customer => (
              <TableRow key={customer.customerId}>
                <TableCell>{customer.customerId}</TableCell>
                <TableCell>{customer.totalRevenue.toLocaleString()} DKK</TableCell>
                <TableCell>{customer.averageOrderValue.toLocaleString()} DKK</TableCell>
                <TableCell>{(customer.churnProbability * 100).toFixed(2)}%</TableCell>
                <TableCell>{customer.predictedLifetimeValue.toLocaleString()} DKK</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  const renderProjectForecasts = () => (
    <Card>
      <CardHeader>
        <CardTitle>Project Financial Forecasts</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Projected Revenue</TableHead>
              <TableHead>Projected Expenses</TableHead>
              <TableHead>Projected Profit</TableHead>
              <TableHead>Confidence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projectForecasts.map(forecast => (
              <TableRow key={forecast.projectId}>
                <TableCell>{forecast.projectName}</TableCell>
                <TableCell>{forecast.projectedRevenue.toLocaleString()} DKK</TableCell>
                <TableCell>{forecast.projectedExpenses.toLocaleString()} DKK</TableCell>
                <TableCell>{forecast.projectedProfit.toLocaleString()} DKK</TableCell>
                <TableCell>{(forecast.confidenceLevel * 100).toFixed(2)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Financial Analytics Dashboard</h1>
        <div className="flex items-center space-x-4">
          <DateRangePicker 
            date={dateRange}
            onDateChange={setDateRange}
          />
          <Button onClick={fetchFinancialData}>Refresh Data</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>{renderFinancialKPIChart()}</div>
        <div>{renderCostCenterAnalysis()}</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>{renderCustomerLifetimeValue()}</div>
        <div>{renderProjectForecasts()}</div>
      </div>
    </div>
  );
};

export default FinancialDashboard;