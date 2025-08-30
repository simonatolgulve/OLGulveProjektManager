'use client';

import { AppLayout } from '@/components/layout/AppLayout';
import { ModernDashboard } from '@/components/dashboard/ModernDashboard';

export function DashboardClient() {
  return (
    <AppLayout>
      <ModernDashboard />
    </AppLayout>
  );
}