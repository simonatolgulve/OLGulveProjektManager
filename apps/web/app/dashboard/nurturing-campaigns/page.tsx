import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { NurturingCampaignManager } from '@/components/nurturing-campaigns/NurturingCampaignManager';

export default async function NurturingCampaignsPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Nurturing Kampagner
          </h1>
          <p className="text-gray-600 mt-2">
            Automatiserede email kampagner til lead nurturing og konvertering
          </p>
        </div>
        
        <NurturingCampaignManager />
      </div>
    </AppLayout>
  );
}