import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { FinancialOverviewDashboard } from '@/components/financial/FinancialOverviewDashboard';
import { AdvancedFinancialDashboard } from '@/components/financial/AdvancedFinancialDashboard';
import { AccountingIntegrationManager } from '@/components/financial/AccountingIntegrationManager';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default async function FinancialOverviewPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Financial Overview - OLGulve
          </h1>
          <p className="text-gray-600 mt-2">
            Advanced financial reporting, analytics, and accounting system integration
          </p>
        </div>
        
        <Tabs defaultValue="advanced" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="advanced">Advanced Analytics</TabsTrigger>
            <TabsTrigger value="overview">Project Overview</TabsTrigger>
            <TabsTrigger value="accounting">Accounting Integration</TabsTrigger>
          </TabsList>
          
          <TabsContent value="advanced">
            <AdvancedFinancialDashboard />
          </TabsContent>
          
          <TabsContent value="overview">
            <FinancialOverviewDashboard />
          </TabsContent>
          
          <TabsContent value="accounting">
            <AccountingIntegrationManager />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}