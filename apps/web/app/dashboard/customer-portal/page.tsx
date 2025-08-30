import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { CustomerPortalManager } from '@/components/customer-portal/CustomerPortalManager';

export default async function CustomerPortalPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user) {
    redirect('/auth/signin');
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Kunde Portal
          </h1>
          <p className="text-gray-600 mt-2">
            Kundeadgang til projekter, dokumenter og kommunikation
          </p>
        </div>
        
        <CustomerPortalManager />
      </div>
    </AppLayout>
  );
}