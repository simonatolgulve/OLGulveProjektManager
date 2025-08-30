'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Eye, MessageCircle, FileText, Receipt, Calendar } from 'lucide-react';

interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  projects?: Array<{
    id: string;
    projectId: string;
    isActive: boolean;
    canViewProgress: boolean;
    canViewDocuments: boolean;
    canViewInvoices: boolean;
    canMessage: boolean;
    canSchedule: boolean;
    project: {
      id: string;
      name: string;
      status: string;
      startDate: string;
      endDate?: string;
    };
  }>;
}

interface CustomerProjectAccessProps {
  customers: Customer[];
  onRefresh: () => void;
}

export function CustomerProjectAccess({ customers, onRefresh }: CustomerProjectAccessProps) {
  return (
    <div className="space-y-6">
      {customers.map((customer) => (
        <Card key={customer.id}>
          <CardHeader>
            <CardTitle className="text-lg">
              {customer.firstName} {customer.lastName}
            </CardTitle>
            <p className="text-sm text-gray-600">{customer.email}</p>
          </CardHeader>
          <CardContent>
            {customer.projects && customer.projects.length > 0 ? (
              <div className="space-y-4">
                {customer.projects.map((customerProject) => (
                  <div key={customerProject.id} className="border rounded-lg p-4">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h4 className="font-medium">{customerProject.project.name}</h4>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant={customerProject.project.status === 'ACTIVE' ? 'default' : 'secondary'}>
                            {customerProject.project.status}
                          </Badge>
                          <span className="text-sm text-gray-500">
                            Start: {new Date(customerProject.project.startDate).toLocaleDateString('da-DK')}
                          </span>
                        </div>
                      </div>
                      <Switch
                        checked={customerProject.isActive}
                        onCheckedChange={(checked) => {
                          // Handle project access toggle
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Eye className="h-4 w-4 text-blue-600" />
                          <Label className="text-sm">Se fremgang</Label>
                        </div>
                        <Switch
                          checked={customerProject.canViewProgress}
                          onCheckedChange={(checked) => {
                            // Handle permission toggle
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-green-600" />
                          <Label className="text-sm">Dokumenter</Label>
                        </div>
                        <Switch
                          checked={customerProject.canViewDocuments}
                          onCheckedChange={(checked) => {
                            // Handle permission toggle
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Receipt className="h-4 w-4 text-orange-600" />
                          <Label className="text-sm">Fakturaer</Label>
                        </div>
                        <Switch
                          checked={customerProject.canViewInvoices}
                          onCheckedChange={(checked) => {
                            // Handle permission toggle
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <MessageCircle className="h-4 w-4 text-purple-600" />
                          <Label className="text-sm">Beskeder</Label>
                        </div>
                        <Switch
                          checked={customerProject.canMessage}
                          onCheckedChange={(checked) => {
                            // Handle permission toggle
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-red-600" />
                          <Label className="text-sm">Planlægning</Label>
                        </div>
                        <Switch
                          checked={customerProject.canSchedule}
                          onCheckedChange={(checked) => {
                            // Handle permission toggle
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-4">
                Denne kunde har ingen projekter tildelt
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}