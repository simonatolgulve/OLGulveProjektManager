import React from 'react';
import { Metadata } from 'next';
import FinancialDashboard from '@/components/financial-analytics/FinancialDashboard';
import { withPageAuthRequired } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Financial Analytics Dashboard',
  description: 'Comprehensive financial insights and performance tracking'
};

const FinancialAnalyticsPage = withPageAuthRequired(() => {
  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-6">Financial Analytics</h1>
      <FinancialDashboard />
    </div>
  );
});

export default FinancialAnalyticsPage;