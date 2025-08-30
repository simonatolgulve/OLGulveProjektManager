import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { ProjectFinancialOverview } from '@/components/financial/ProjectFinancialOverview';

interface ProjectFinancialPageProps {
  params: Promise<{
    projectId: string;
  }>;
}

export default async function ProjectFinancialPage({ params }: ProjectFinancialPageProps) {
  const resolvedParams = await params;
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Project Financial Overview
          </h1>
          <p className="text-gray-600 mt-2">
            Detailed financial analysis for individual project
          </p>
        </div>
        
        <ProjectFinancialOverview projectId={resolvedParams.projectId} />
      </div>
    </AppLayout>
  );
}