import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { FunnelAnalyticsDashboard } from '@/components/funnel-analytics/FunnelAnalyticsDashboard';

export default async function FunnelAnalyticsPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Funnel Analytics
          </h1>
          <p className="text-gray-600 mt-2">
            Konverteringsfunnel analyse og optimering med cohort tracking
          </p>
        </div>
        
        <FunnelAnalyticsDashboard />
      </div>
    </AppLayout>
  );
}