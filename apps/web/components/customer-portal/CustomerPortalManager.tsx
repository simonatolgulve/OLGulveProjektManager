'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Users, 
  Plus, 
  Settings,
  Eye,
  MessageCircle,
  FileText,
  Calendar,
  Shield,
  Activity,
  Mail,
  Building,
  Phone,
  UserCheck,
  AlertCircle,
  Check,
  X
} from 'lucide-react';
import { CustomerRegistrationForm } from './CustomerRegistrationForm';
import { CustomerProjectAccess } from './CustomerProjectAccess';
import { CustomerActivityLog } from './CustomerActivityLog';

interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  company?: string;
  isPortalEnabled: boolean;
  lastLoginAt?: string;
  createdAt: string;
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

interface PortalSettings {
  id: string;
  isEnabled: boolean;
  allowRegistration: boolean;
  requireApproval: boolean;
  maxProjectsPerCustomer: number;
  sessionTimeoutMinutes: number;
  emailNotifications: boolean;
  brandingSettings?: any;
}

export function CustomerPortalManager() {
  const [data, setData] = useState<{
    customers: Customer[];
    activities: CustomerActivity[];
    settings: PortalSettings | null;
  }>({
    customers: [],
    activities: [],
    settings: null
  });
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('customers');
  const [showRegistrationForm, setShowRegistrationForm] = useState(false);

  useEffect(() => {
    fetchPortalData();
  }, []);

  const fetchPortalData = async () => {
    try {
      setLoading(true);
      
      const endpoints = [
        '/api/proxy/customer-portal/customers',
        '/api/proxy/customer-portal/activities',
        '/api/proxy/customer-portal/settings',
      ];

      const responses = await Promise.allSettled(
        endpoints.map(endpoint => 
          fetch(endpoint, { credentials: 'include' })
            .then(res => res.ok ? res.json() : Promise.reject(res))
        )
      );

      const [customersResponse, activitiesResponse, settingsResponse] = responses;

      setData({
        customers: customersResponse.status === 'fulfilled' ? (customersResponse.value?.data || []) : [],
        activities: activitiesResponse.status === 'fulfilled' ? (activitiesResponse.value?.data || []) : [],
        settings: settingsResponse.status === 'fulfilled' ? settingsResponse.value?.data : null
      });

    } catch (err) {
      console.error('Error fetching portal data:', err);
      setError('Failed to load customer portal data');
    } finally {
      setLoading(false);
    }
  };

  const toggleCustomerPortalAccess = async (customerId: string, enabled: boolean) => {
    try {
      const response = await fetch(`/api/proxy/customer-portal/customers/${customerId}/toggle-access`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isPortalEnabled: enabled }),
      });

      if (response.ok) {
        await fetchPortalData();
      }
    } catch (error) {
      console.error('Error toggling customer access:', error);
    }
  };

  const getActivityIcon = (activityType: string) => {
    switch (activityType) {
      case 'LOGIN': return <UserCheck className="h-4 w-4 text-green-600" />;
      case 'VIEW_PROJECT': return <Eye className="h-4 w-4 text-blue-600" />;
      case 'MESSAGE': return <MessageCircle className="h-4 w-4 text-purple-600" />;
      case 'DOCUMENT_ACCESS': return <FileText className="h-4 w-4 text-orange-600" />;
      default: return <Activity className="h-4 w-4 text-gray-600" />;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-red-600 mb-4">{error}</p>
        <Button onClick={fetchPortalData}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Users className="h-6 w-6" />
          <h2 className="text-xl font-bold">Kunde Portal Management</h2>
        </div>
        <Button onClick={() => setShowRegistrationForm(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Registrer Kunde
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Kunder</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.customers.length}</div>
            <p className="text-xs text-muted-foreground">
              {data.customers.filter(c => c.isPortalEnabled).length} aktive
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Dagens Logins</CardTitle>
            <UserCheck className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.activities.filter(a => 
                a.activityType === 'LOGIN' && 
                new Date(a.createdAt).toDateString() === new Date().toDateString()
              ).length}
            </div>
            <p className="text-xs text-muted-foreground">
              I dag
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Aktive Projekter</CardTitle>
            <Eye className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.customers.reduce((total, customer) => 
                total + (customer.projects?.filter(p => p.isActive).length || 0), 0
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Med kundeadgang
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Beskeder</CardTitle>
            <MessageCircle className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.activities.filter(a => a.activityType === 'MESSAGE').length}
            </div>
            <p className="text-xs text-muted-foreground">
              Denne uge
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Registration Form Modal */}
      {showRegistrationForm && (
        <CustomerRegistrationForm 
          onClose={() => setShowRegistrationForm(false)}
          onSuccess={() => {
            setShowRegistrationForm(false);
            fetchPortalData();
          }}
        />
      )}

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="customers">Kunder</TabsTrigger>
          <TabsTrigger value="projects">Projekt Adgang</TabsTrigger>
          <TabsTrigger value="activity">Aktivitet</TabsTrigger>
          <TabsTrigger value="settings">Indstillinger</TabsTrigger>
        </TabsList>

        {/* Customers Tab */}
        <TabsContent value="customers" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Registrerede Kunder</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {data.customers.map((customer) => (
                  <div key={customer.id} className="border rounded-lg p-4">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                      {/* Customer Info */}
                      <div className="lg:col-span-4">
                        <div className="flex items-center gap-2 mb-2">
                          <div className="font-semibold">
                            {customer.firstName} {customer.lastName}
                          </div>
                          {customer.isPortalEnabled ? (
                            <Badge className="bg-green-100 text-green-800">Aktiv</Badge>
                          ) : (
                            <Badge variant="outline">Inaktiv</Badge>
                          )}
                        </div>
                        <div className="space-y-1 text-sm text-gray-600">
                          <div className="flex items-center gap-2">
                            <Mail className="h-3 w-3" />
                            {customer.email}
                          </div>
                          {customer.phone && (
                            <div className="flex items-center gap-2">
                              <Phone className="h-3 w-3" />
                              {customer.phone}
                            </div>
                          )}
                          {customer.company && (
                            <div className="flex items-center gap-2">
                              <Building className="h-3 w-3" />
                              {customer.company}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Projects */}
                      <div className="lg:col-span-3">
                        <div className="text-sm font-medium mb-1">Projekter</div>
                        {customer.projects && customer.projects.length > 0 ? (
                          <div className="space-y-1">
                            {customer.projects.slice(0, 2).map((cp) => (
                              <div key={cp.id} className="text-xs text-gray-600">
                                {cp.project.name} 
                                {cp.isActive && <Badge variant="outline" className="ml-1 text-xs">Aktiv</Badge>}
                              </div>
                            ))}
                            {customer.projects.length > 2 && (
                              <div className="text-xs text-gray-400">
                                +{customer.projects.length - 2} mere
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-gray-400">Ingen projekter</div>
                        )}
                      </div>

                      {/* Last Login */}
                      <div className="lg:col-span-2">
                        <div className="text-sm font-medium mb-1">Sidste Login</div>
                        <div className="text-xs text-gray-600">
                          {customer.lastLoginAt ? 
                            new Date(customer.lastLoginAt).toLocaleDateString('da-DK') : 
                            'Aldrig'
                          }
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="lg:col-span-3 flex items-center gap-2 justify-end">
                        <div className="flex items-center gap-2">
                          <Label htmlFor={`toggle-${customer.id}`} className="text-sm">
                            Portal Adgang
                          </Label>
                          <Switch
                            id={`toggle-${customer.id}`}
                            checked={customer.isPortalEnabled}
                            onCheckedChange={(checked) => 
                              toggleCustomerPortalAccess(customer.id, checked)
                            }
                          />
                        </div>
                        <Button variant="outline" size="sm">
                          <Settings className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {data.customers.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <Users className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">Ingen kunder endnu</h3>
                    <p className="text-gray-500 mb-4">Registrer din første kunde for at give portal adgang</p>
                    <Button onClick={() => setShowRegistrationForm(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      Registrer Kunde
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Project Access Tab */}
        <TabsContent value="projects" className="space-y-6">
          <CustomerProjectAccess 
            customers={data.customers}
            onRefresh={fetchPortalData}
          />
        </TabsContent>

        {/* Activity Tab */}
        <TabsContent value="activity" className="space-y-6">
          <CustomerActivityLog 
            activities={data.activities}
            getActivityIcon={getActivityIcon}
          />
        </TabsContent>

        {/* Settings Tab */}
        <TabsContent value="settings" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Portal Indstillinger
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.settings ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm font-medium">Portal Aktiveret</Label>
                          <p className="text-xs text-gray-500">Tillad kundeadgang til portalen</p>
                        </div>
                        <Switch checked={data.settings.isEnabled} />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm font-medium">Selvregistrering</Label>
                          <p className="text-xs text-gray-500">Lad kunder registrere sig selv</p>
                        </div>
                        <Switch checked={data.settings.allowRegistration} />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm font-medium">Kræv Godkendelse</Label>
                          <p className="text-xs text-gray-500">Manuel godkendelse af nye kunder</p>
                        </div>
                        <Switch checked={data.settings.requireApproval} />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm font-medium">Email Notifikationer</Label>
                          <p className="text-xs text-gray-500">Send emails ved aktivitet</p>
                        </div>
                        <Switch checked={data.settings.emailNotifications} />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="maxProjects">Max Projekter pr. Kunde</Label>
                        <Input
                          id="maxProjects"
                          type="number"
                          min="1"
                          max="100"
                          value={data.settings.maxProjectsPerCustomer}
                          readOnly
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="sessionTimeout">Session Timeout (minutter)</Label>
                        <Input
                          id="sessionTimeout"
                          type="number"
                          min="15"
                          max="480"
                          value={data.settings.sessionTimeoutMinutes}
                          readOnly
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button>Gem Indstillinger</Button>
                    <Button variant="outline">Nulstil til Standard</Button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <AlertCircle className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">Kunne ikke indlæse portal indstillinger</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}