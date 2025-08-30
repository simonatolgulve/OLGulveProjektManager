'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Activity } from 'lucide-react';

interface CustomerActivity {
  id: string;
  customerId: string;
  activityType: string;
  description: string;
  createdAt: string;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
  };
  project?: {
    id: string;
    name: string;
  };
}

interface CustomerActivityLogProps {
  activities: CustomerActivity[];
  getActivityIcon: (activityType: string) => React.ReactNode;
}

export function CustomerActivityLog({ activities, getActivityIcon }: CustomerActivityLogProps) {
  const getActivityBadgeVariant = (activityType: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (activityType) {
      case 'LOGIN': return 'default';
      case 'VIEW_PROJECT': return 'secondary';
      case 'MESSAGE': return 'outline';
      case 'DOCUMENT_ACCESS': return 'secondary';
      default: return 'outline';
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5" />
          Kunde Aktivitet
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {activities.map((activity) => (
            <div key={activity.id} className="border-l-4 border-blue-200 pl-4 py-2">
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  <div className="mt-1">
                    {getActivityIcon(activity.activityType)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">
                        {activity.customer.firstName} {activity.customer.lastName}
                      </span>
                      <Badge variant={getActivityBadgeVariant(activity.activityType)}>
                        {activity.activityType}
                      </Badge>
                    </div>
                    <p className="text-sm text-gray-600 mb-1">
                      {activity.description}
                    </p>
                    {activity.project && (
                      <p className="text-xs text-blue-600">
                        Projekt: {activity.project.name}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-gray-500">
                    {new Date(activity.createdAt).toLocaleDateString('da-DK')}
                  </div>
                  <div className="text-xs text-gray-400">
                    {new Date(activity.createdAt).toLocaleTimeString('da-DK', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}

          {activities.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              <Activity className="h-12 w-12 text-gray-300 mx-auto mb-4" />
              <p>Ingen kunde aktivitet at vise</p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}