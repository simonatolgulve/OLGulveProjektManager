'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart3 } from 'lucide-react';

interface Campaign {
  id: string;
  name: string;
}

interface CampaignPerformance {
  campaignId: string;
  campaignName: string;
}

interface CampaignAnalyticsProps {
  campaigns: Campaign[];
  performance: CampaignPerformance[];
}

export function CampaignAnalytics({ campaigns, performance }: CampaignAnalyticsProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          Kampagne Analytics
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8 text-gray-500">
          <BarChart3 className="h-12 w-12 text-gray-300 mx-auto mb-4" />
          <p>Avancerede kampagne analytics kommer snart</p>
        </div>
      </CardContent>
    </Card>
  );
}