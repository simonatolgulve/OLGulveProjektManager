import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadScoringDashboard } from '@/components/lead-scoring/LeadScoringDashboard';

export default async function LeadScoringPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Lead Scoring System
          </h1>
          <p className="text-gray-600 mt-2">
            Advanced lead scoring analytics with AI-powered ranking and A/B testing
          </p>
        </div>
        
        <LeadScoringDashboard />
      </div>
    </AppLayout>
  );
}