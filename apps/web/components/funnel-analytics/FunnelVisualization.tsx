'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingDown } from 'lucide-react';

export function FunnelVisualization() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingDown className="h-5 w-5" />
          Funnel Visualisering
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8 text-gray-500">
          <TrendingDown className="h-12 w-12 text-gray-300 mx-auto mb-4" />
          <p>Interaktiv funnel visualisering kommer snart</p>
        </div>
      </CardContent>
    </Card>
  );
}