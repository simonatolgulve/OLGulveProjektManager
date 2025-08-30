'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { 
  Plus,
  Settings,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Refresh,
  Upload,
  Download,
  Eye,
  Trash2,
  ExternalLink,
  Shield,
  Activity,
  Clock,
  DollarSign
} from 'lucide-react';
import { toast } from 'react-hot-toast';

interface AccountingProvider {
  id: string;
  name: string;
  description: string;
  features: string[];
  website: string;
  logo: string;
  isActive: boolean;
}

interface AccountingIntegration {
  id: string;
  provider: string;
  providerAccountId: string;
  isActive: boolean;
  lastSyncAt: string | null;
  createdAt: string;
  project: {
    id: string;
    name: string;
    status: string;
  };
  syncLogs: Array<{
    id: string;
    operation: string;
    status: string;
    syncedAt: string;
    errorMessage?: string;
  }>;
  config?: any;
  mapping?: any;
}

interface VATCalculation {
  netAmount: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  currency: string;
}

export function AccountingIntegrationManager() {
  const [providers, setProviders] = useState<AccountingProvider[]>([]);
  const [integrations, setIntegrations] = useState<AccountingIntegration[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [selectedProject, setSelectedProject] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [showSetupDialog, setShowSetupDialog] = useState(false);
  const [vatCalculation, setVATCalculation] = useState<VATCalculation | null>(null);
  
  // Form state for new integration
  const [integrationForm, setIntegrationForm] = useState({
    provider: '',
    projectId: '',
    credentials: {
      clientId: '',
      clientSecret: '',
      accessToken: '',
      baseUrl: '',
      apiKey: '',
    },
    chartOfAccounts: {
      revenue: '3000',
      materials: '4000',
      labor: '4100',
      equipment: '4200',
      overhead: '4300',
      vat: '2510',
    },
    syncSettings: {
      autoSync: true,
      syncInvoices: true,
      syncTransactions: false,
      syncCustomers: true,
    },
  });

  // VAT calculation form
  const [vatForm, setVATForm] = useState({
    amount: '',
    vatRate: '25',
  });

  // VAT validation form
  const [vatValidationForm, setVATValidationForm] = useState({
    vatNumber: '',
    result: null as any,
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [providersRes, integrationsRes] = await Promise.all([
        fetch('/api/proxy/accounting/providers', { credentials: 'include' }),
        fetch('/api/proxy/accounting/integrations', { credentials: 'include' }),
      ]);

      if (providersRes.ok) {
        const providersData = await providersRes.json();
        setProviders(providersData.data || []);
      }

      if (integrationsRes.ok) {
        const integrationsData = await integrationsRes.json();
        setIntegrations(integrationsData.data || []);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to load accounting data');
    } finally {
      setLoading(false);
    }
  };

  const setupIntegration = async () => {
    try {
      const response = await fetch('/api/proxy/accounting/integrations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(integrationForm),
      });

      const result = await response.json();

      if (result.success) {
        toast.success('Accounting integration set up successfully');
        setShowSetupDialog(false);
        fetchData();
        // Reset form
        setIntegrationForm({
          provider: '',
          projectId: '',
          credentials: {
            clientId: '',
            clientSecret: '',
            accessToken: '',
            baseUrl: '',
            apiKey: '',
          },
          chartOfAccounts: {
            revenue: '3000',
            materials: '4000',
            labor: '4100',
            equipment: '4200',
            overhead: '4300',
            vat: '2510',
          },
          syncSettings: {
            autoSync: true,
            syncInvoices: true,
            syncTransactions: false,
            syncCustomers: true,
          },
        });
      } else {
        toast.error(result.message || 'Failed to setup integration');
      }
    } catch (error) {
      console.error('Error setting up integration:', error);
      toast.error('Failed to setup integration');
    }
  };

  const testConnection = async (integrationId: string) => {
    try {
      const response = await fetch(`/api/proxy/accounting/integrations/${integrationId}/test`, {
        method: 'POST',
        credentials: 'include',
      });

      const result = await response.json();

      if (result.success) {
        toast.success('Connection test successful');
      } else {
        toast.error(result.message || 'Connection test failed');
      }

      fetchData(); // Refresh data
    } catch (error) {
      console.error('Error testing connection:', error);
      toast.error('Failed to test connection');
    }
  };

  const toggleIntegration = async (integrationId: string, isActive: boolean) => {
    try {
      const response = await fetch(`/api/proxy/accounting/integrations/${integrationId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ isActive }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success(`Integration ${isActive ? 'activated' : 'deactivated'}`);
        fetchData();
      } else {
        toast.error(result.message || 'Failed to update integration');
      }
    } catch (error) {
      console.error('Error updating integration:', error);
      toast.error('Failed to update integration');
    }
  };

  const calculateVAT = async () => {
    try {
      const response = await fetch('/api/proxy/accounting/vat/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          amount: parseFloat(vatForm.amount),
          vatRate: parseFloat(vatForm.vatRate),
        }),
      });

      const result = await response.json();

      if (result.success) {
        setVATCalculation(result.data);
      } else {
        toast.error(result.error || 'Failed to calculate VAT');
      }
    } catch (error) {
      console.error('Error calculating VAT:', error);
      toast.error('Failed to calculate VAT');
    }
  };

  const validateVAT = async () => {
    try {
      const response = await fetch('/api/proxy/accounting/vat/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          vatNumber: vatValidationForm.vatNumber,
        }),
      });

      const result = await response.json();

      if (result.success) {
        setVATValidationForm(prev => ({ ...prev, result: result.data }));
      } else {
        toast.error(result.error || 'Failed to validate VAT');
      }
    } catch (error) {
      console.error('Error validating VAT:', error);
      toast.error('Failed to validate VAT');
    }
  };

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'SUCCESS': return 'text-green-600';
      case 'FAILED': return 'text-red-600';
      case 'PENDING': return 'text-yellow-600';
      default: return 'text-gray-600';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'SUCCESS': return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'FAILED': return <XCircle className="h-4 w-4 text-red-600" />;
      case 'PENDING': return <Clock className="h-4 w-4 text-yellow-600" />;
      default: return <AlertTriangle className="h-4 w-4 text-gray-600" />;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Regnskabssystem Integration</h1>
        
        <div className="flex gap-2">
          <Button variant="outline" onClick={fetchData}>
            <Refresh className="h-4 w-4 mr-2" />
            Opdater
          </Button>
          
          <Dialog open={showSetupDialog} onOpenChange={setShowSetupDialog}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Tilføj Integration
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Opsæt Regnskabssystem Integration</DialogTitle>
                <DialogDescription>
                  Forbind dit projekt med et dansk regnskabssystem
                </DialogDescription>
              </DialogHeader>
              
              <Tabs defaultValue="provider" className="w-full">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="provider">Udbyder</TabsTrigger>
                  <TabsTrigger value="credentials">Legitimation</TabsTrigger>
                  <TabsTrigger value="accounts">Kontoplan</TabsTrigger>
                  <TabsTrigger value="settings">Indstillinger</TabsTrigger>
                </TabsList>
                
                <TabsContent value="provider" className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="provider">Vælg Regnskabssystem</Label>
                    <Select 
                      value={integrationForm.provider} 
                      onValueChange={(value) => setIntegrationForm(prev => ({ ...prev, provider: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Vælg regnskabssystem..." />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.filter(p => p.isActive).map((provider) => (
                          <SelectItem key={provider.id} value={provider.id}>
                            <div className="flex items-center gap-2">
                              <span>{provider.name}</span>
                              <Badge variant="outline">{provider.features.length} features</Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  {/* Provider Details */}
                  {integrationForm.provider && (
                    <Card>
                      <CardContent className="pt-6">
                        {(() => {
                          const provider = providers.find(p => p.id === integrationForm.provider);
                          if (!provider) return null;
                          
                          return (
                            <div className="space-y-4">
                              <div className="flex items-center gap-4">
                                <div>
                                  <h3 className="font-semibold">{provider.name}</h3>
                                  <p className="text-sm text-gray-600">{provider.description}</p>
                                </div>
                                <Button variant="outline" size="sm" asChild>
                                  <a href={provider.website} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-4 w-4 mr-2" />
                                    Besøg hjemmeside
                                  </a>
                                </Button>
                              </div>
                              <div>
                                <p className="text-sm font-medium mb-2">Understøttede funktioner:</p>
                                <div className="flex flex-wrap gap-2">
                                  {provider.features.map((feature) => (
                                    <Badge key={feature} variant="secondary">
                                      {feature}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </CardContent>
                    </Card>
                  )}
                  
                  <div className="space-y-2">
                    <Label htmlFor="projectId">Projekt ID</Label>
                    <Input
                      id="projectId"
                      value={integrationForm.projectId}
                      onChange={(e) => setIntegrationForm(prev => ({
                        ...prev,
                        projectId: e.target.value
                      }))}
                      placeholder="Indtast projekt ID..."
                    />
                  </div>
                </TabsContent>
                
                <TabsContent value="credentials" className="space-y-4">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="clientId">Klient ID</Label>
                      <Input
                        id="clientId"
                        value={integrationForm.credentials.clientId}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          credentials: { ...prev.credentials, clientId: e.target.value }
                        }))}
                        placeholder="Din klient ID..."
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="clientSecret">Klient Secret</Label>
                      <Input
                        id="clientSecret"
                        type="password"
                        value={integrationForm.credentials.clientSecret}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          credentials: { ...prev.credentials, clientSecret: e.target.value }
                        }))}
                        placeholder="Din klient secret..."
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="accessToken">Access Token</Label>
                      <Input
                        id="accessToken"
                        type="password"
                        value={integrationForm.credentials.accessToken}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          credentials: { ...prev.credentials, accessToken: e.target.value }
                        }))}
                        placeholder="Din access token..."
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="baseUrl">Base URL (valgfri)</Label>
                      <Input
                        id="baseUrl"
                        value={integrationForm.credentials.baseUrl}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          credentials: { ...prev.credentials, baseUrl: e.target.value }
                        }))}
                        placeholder="https://api.example.com"
                      />
                    </div>
                  </div>
                </TabsContent>
                
                <TabsContent value="accounts" className="space-y-4">
                  <p className="text-sm text-gray-600 mb-4">
                    Konfigurer kontonumre for forskellige omkostningskategorier
                  </p>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="revenue">Omsætning</Label>
                      <Input
                        id="revenue"
                        value={integrationForm.chartOfAccounts.revenue}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, revenue: e.target.value }
                        }))}
                        placeholder="3000"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="materials">Materialer</Label>
                      <Input
                        id="materials"
                        value={integrationForm.chartOfAccounts.materials}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, materials: e.target.value }
                        }))}
                        placeholder="4000"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="labor">Arbejdskraft</Label>
                      <Input
                        id="labor"
                        value={integrationForm.chartOfAccounts.labor}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, labor: e.target.value }
                        }))}
                        placeholder="4100"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="equipment">Udstyr</Label>
                      <Input
                        id="equipment"
                        value={integrationForm.chartOfAccounts.equipment}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, equipment: e.target.value }
                        }))}
                        placeholder="4200"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="overhead">Overhead</Label>
                      <Input
                        id="overhead"
                        value={integrationForm.chartOfAccounts.overhead}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, overhead: e.target.value }
                        }))}
                        placeholder="4300"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="vat">Moms</Label>
                      <Input
                        id="vat"
                        value={integrationForm.chartOfAccounts.vat}
                        onChange={(e) => setIntegrationForm(prev => ({
                          ...prev,
                          chartOfAccounts: { ...prev.chartOfAccounts, vat: e.target.value }
                        }))}
                        placeholder="2510"
                      />
                    </div>
                  </div>
                </TabsContent>
                
                <TabsContent value="settings" className="space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label htmlFor="autoSync">Automatisk synkronisering</Label>
                        <p className="text-sm text-gray-500">Synkroniser data automatisk</p>
                      </div>
                      <Switch
                        id="autoSync"
                        checked={integrationForm.syncSettings.autoSync}
                        onCheckedChange={(checked) => setIntegrationForm(prev => ({
                          ...prev,
                          syncSettings: { ...prev.syncSettings, autoSync: checked }
                        }))}
                      />
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <Label htmlFor="syncInvoices">Synkroniser fakturaer</Label>
                        <p className="text-sm text-gray-500">Automatisk opret fakturaer</p>
                      </div>
                      <Switch
                        id="syncInvoices"
                        checked={integrationForm.syncSettings.syncInvoices}
                        onCheckedChange={(checked) => setIntegrationForm(prev => ({
                          ...prev,
                          syncSettings: { ...prev.syncSettings, syncInvoices: checked }
                        }))}
                      />
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <Label htmlFor="syncTransactions">Synkroniser transaktioner</Label>
                        <p className="text-sm text-gray-500">Synkroniser alle finansielle transaktioner</p>
                      </div>
                      <Switch
                        id="syncTransactions"
                        checked={integrationForm.syncSettings.syncTransactions}
                        onCheckedChange={(checked) => setIntegrationForm(prev => ({
                          ...prev,
                          syncSettings: { ...prev.syncSettings, syncTransactions: checked }
                        }))}
                      />
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <Label htmlFor="syncCustomers">Synkroniser kunder</Label>
                        <p className="text-sm text-gray-500">Automatisk opret kunde data</p>
                      </div>
                      <Switch
                        id="syncCustomers"
                        checked={integrationForm.syncSettings.syncCustomers}
                        onCheckedChange={(checked) => setIntegrationForm(prev => ({
                          ...prev,
                          syncSettings: { ...prev.syncSettings, syncCustomers: checked }
                        }))}
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
              
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowSetupDialog(false)}>
                  Annuller
                </Button>
                <Button onClick={setupIntegration}>
                  Opsæt Integration
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Main Content Tabs */}
      <Tabs defaultValue="integrations" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="integrations">Integrationer</TabsTrigger>
          <TabsTrigger value="providers">Udbydere</TabsTrigger>
          <TabsTrigger value="vat-tools">Moms Værktøjer</TabsTrigger>
          <TabsTrigger value="sync-logs">Synkroniserings Logger</TabsTrigger>
        </TabsList>

        {/* Integrations Tab */}
        <TabsContent value="integrations" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {integrations.map((integration) => (
              <Card key={integration.id}>
                <CardHeader>
                  <div className="flex justify-between items-start">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        {integration.provider}
                        {integration.isActive ? (
                          <Badge variant="default">Aktiv</Badge>
                        ) : (
                          <Badge variant="secondary">Inaktiv</Badge>
                        )}
                      </CardTitle>
                      <p className="text-sm text-gray-600">
                        {integration.project.name}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => testConnection(integration.id)}
                      >
                        <Activity className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span>Sidste synkronisering:</span>
                      <span className="text-gray-600">
                        {integration.lastSyncAt 
                          ? new Date(integration.lastSyncAt).toLocaleString('da-DK')
                          : 'Aldrig'
                        }
                      </span>
                    </div>
                    
                    <div className="flex justify-between text-sm">
                      <span>Status:</span>
                      <div className="flex items-center gap-1">
                        {integration.syncLogs.length > 0 && 
                          getStatusIcon(integration.syncLogs[0].status)
                        }
                        <span className={integration.syncLogs.length > 0 
                          ? getStatusColor(integration.syncLogs[0].status)
                          : 'text-gray-600'
                        }>
                          {integration.syncLogs.length > 0 
                            ? integration.syncLogs[0].status 
                            : 'Ingen aktivitet'
                          }
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-3 border-t">
                      <Switch
                        checked={integration.isActive}
                        onCheckedChange={(checked) => toggleIntegration(integration.id, checked)}
                      />
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm">
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="destructive" size="sm">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {integrations.length === 0 && (
            <Card>
              <CardContent className="text-center py-12">
                <Shield className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">Ingen integrationer endnu</h3>
                <p className="text-gray-600 mb-4">
                  Kom i gang med at forbinde dine projekter til danske regnskabssystemer
                </p>
                <Button onClick={() => setShowSetupDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Tilføj Integration
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Providers Tab */}
        <TabsContent value="providers" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {providers.map((provider) => (
              <Card key={provider.id}>
                <CardHeader>
                  <div className="flex justify-between items-start">
                    <CardTitle className="flex items-center gap-2">
                      {provider.name}
                      {provider.isActive ? (
                        <Badge variant="default">Tilgængelig</Badge>
                      ) : (
                        <Badge variant="secondary">Kommer snart</Badge>
                      )}
                    </CardTitle>
                  </div>
                  <p className="text-sm text-gray-600">{provider.description}</p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm font-medium mb-2">Funktioner:</p>
                      <div className="flex flex-wrap gap-1">
                        {provider.features.map((feature) => (
                          <Badge key={feature} variant="outline" className="text-xs">
                            {feature}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    
                    <div className="flex justify-between items-center">
                      <Button variant="outline" size="sm" asChild>
                        <a href={provider.website} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Hjemmeside
                        </a>
                      </Button>
                      
                      {provider.isActive && (
                        <Button 
                          size="sm"
                          onClick={() => {
                            setIntegrationForm(prev => ({ ...prev, provider: provider.id }));
                            setShowSetupDialog(true);
                          }}
                        >
                          Opsæt
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* VAT Tools Tab */}
        <TabsContent value="vat-tools" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* VAT Calculator */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5" />
                  Moms Beregner
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="amount">Beløb (ekskl. moms)</Label>
                  <Input
                    id="amount"
                    type="number"
                    value={vatForm.amount}
                    onChange={(e) => setVATForm(prev => ({ ...prev, amount: e.target.value }))}
                    placeholder="Indtast beløb..."
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="vatRate">Moms sats (%)</Label>
                  <Select 
                    value={vatForm.vatRate} 
                    onValueChange={(value) => setVATForm(prev => ({ ...prev, vatRate: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="25">25% (Standard)</SelectItem>
                      <SelectItem value="0">0% (Momsfri)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <Button onClick={calculateVAT} className="w-full">
                  Beregn Moms
                </Button>
                
                {vatCalculation && (
                  <div className="space-y-2 p-4 border rounded-lg bg-gray-50">
                    <div className="flex justify-between">
                      <span>Nettobeløb:</span>
                      <span>{formatCurrency(vatCalculation.netAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Moms ({vatCalculation.vatRate}%):</span>
                      <span>{formatCurrency(vatCalculation.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold border-t pt-2">
                      <span>I alt:</span>
                      <span>{formatCurrency(vatCalculation.totalAmount)}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* VAT Number Validator */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5" />
                  CVR Nummer Validering
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="vatNumber">CVR Nummer</Label>
                  <Input
                    id="vatNumber"
                    value={vatValidationForm.vatNumber}
                    onChange={(e) => setVATValidationForm(prev => ({ ...prev, vatNumber: e.target.value }))}
                    placeholder="12345678"
                    maxLength={8}
                  />
                </div>
                
                <Button onClick={validateVAT} className="w-full">
                  Valider CVR
                </Button>
                
                {vatValidationForm.result && (
                  <div className={`space-y-2 p-4 border rounded-lg ${
                    vatValidationForm.result.isValid ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
                  }`}>
                    <div className="flex items-center gap-2">
                      {vatValidationForm.result.isValid ? (
                        <CheckCircle className="h-5 w-5 text-green-600" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-600" />
                      )}
                      <span className={`font-semibold ${
                        vatValidationForm.result.isValid ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {vatValidationForm.result.isValid ? 'Gyldig CVR' : 'Ugyldig CVR'}
                      </span>
                    </div>
                    <div className="text-sm text-gray-600">
                      <p>Format: {vatValidationForm.result.format}</p>
                      <p>Land: {vatValidationForm.result.country}</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Sync Logs Tab */}
        <TabsContent value="sync-logs" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Seneste Synkroniseringer</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {integrations.flatMap(integration => 
                  integration.syncLogs.map(log => ({
                    ...log,
                    integrationProvider: integration.provider,
                    projectName: integration.project.name,
                  }))
                )
                .sort((a, b) => new Date(b.syncedAt).getTime() - new Date(a.syncedAt).getTime())
                .slice(0, 20)
                .map((log, index) => (
                  <div key={`${log.id}-${index}`} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      {getStatusIcon(log.status)}
                      <div>
                        <p className="font-medium">
                          {log.operation} - {log.integrationProvider}
                        </p>
                        <p className="text-sm text-gray-500">
                          {log.projectName} • {new Date(log.syncedAt).toLocaleString('da-DK')}
                        </p>
                        {log.errorMessage && (
                          <p className="text-sm text-red-600 mt-1">{log.errorMessage}</p>
                        )}
                      </div>
                    </div>
                    <Badge variant={log.status === 'SUCCESS' ? 'default' : 'destructive'}>
                      {log.status}
                    </Badge>
                  </div>
                ))}
              </div>
              
              {integrations.every(i => i.syncLogs.length === 0) && (
                <div className="text-center py-8 text-gray-500">
                  Ingen synkroniseringer endnu
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}