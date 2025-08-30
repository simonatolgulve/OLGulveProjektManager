'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Mail, 
  Plus, 
  Play,
  Pause,
  Edit,
  Users,
  TrendingUp,
  Clock,
  Target,
  Activity,
  BarChart3,
  Settings,
  Send,
  Eye,
  MousePointer,
  UserCheck,
  AlertCircle
} from 'lucide-react';
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell } from 'recharts';
import { CampaignBuilder } from './CampaignBuilder';
import { EmailTemplateEditor } from './EmailTemplateEditor';
import { CampaignAnalytics } from './CampaignAnalytics';

interface Campaign {
  id: string;
  name: string;
  description?: string;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  triggerType: 'MANUAL' | 'LEAD_CREATED' | 'SCORE_THRESHOLD' | 'TIME_BASED' | 'BEHAVIOR_TRIGGER';
  targetAudience: {
    leadStatus?: string[];
    scoreRange?: {
      min?: number;
      max?: number;
    };
    sources?: string[];
    engagementThreshold?: number;
    tags?: string[];
  };
  startDate?: string;
  endDate?: string;
  maxDuration?: number;
  createdAt: string;
  updatedAt: string;
  steps?: CampaignStep[];
  metrics?: CampaignMetrics;
}

interface CampaignStep {
  id: string;
  campaignId: string;
  stepNumber: number;
  name: string;
  contentType: 'EMAIL' | 'SMS' | 'TASK' | 'WEBHOOK';
  delayAmount: number;
  delayUnit: 'MINUTES' | 'HOURS' | 'DAYS' | 'WEEKS';
  content: {
    subject?: string;
    body?: string;
    templateId?: string;
  };
  conditions?: any;
  isActive: boolean;
}

interface CampaignMetrics {
  totalRecipients: number;
  emailsSent: number;
  emailsOpened: number;
  emailsClicked: number;
  leadsConverted: number;
  openRate: number;
  clickRate: number;
  conversionRate: number;
  unsubscribeRate: number;
  bounceRate: number;
}

interface CampaignPerformance {
  campaignId: string;
  campaignName: string;
  sent: number;
  opened: number;
  clicked: number;
  converted: number;
  openRate: number;
  clickRate: number;
  conversionRate: number;
  roi: number;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8'];

export function NurturingCampaignManager() {
  const [data, setData] = useState<{
    campaigns: Campaign[];
    performance: CampaignPerformance[];
    totalMetrics: {
      totalCampaigns: number;
      activeCampaigns: number;
      totalRecipients: number;
      averageOpenRate: number;
      averageClickRate: number;
      averageConversionRate: number;
    };
  }>({
    campaigns: [],
    performance: [],
    totalMetrics: {
      totalCampaigns: 0,
      activeCampaigns: 0,
      totalRecipients: 0,
      averageOpenRate: 0,
      averageClickRate: 0,
      averageConversionRate: 0
    }
  });
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('campaigns');
  const [showCampaignBuilder, setShowCampaignBuilder] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);

  useEffect(() => {
    fetchCampaignData();
  }, []);

  const fetchCampaignData = async () => {
    try {
      setLoading(true);
      
      const endpoints = [
        '/api/proxy/nurturing-campaigns',
        '/api/proxy/nurturing-campaigns/performance',
        '/api/proxy/nurturing-campaigns/analytics',
      ];

      const responses = await Promise.allSettled(
        endpoints.map(endpoint => 
          fetch(endpoint, { credentials: 'include' })
            .then(res => res.ok ? res.json() : Promise.reject(res))
        )
      );

      const [campaignsResponse, performanceResponse, analyticsResponse] = responses;

      const campaigns = campaignsResponse.status === 'fulfilled' ? 
        (campaignsResponse.value?.success ? campaignsResponse.value.data : []) : [];
      
      const performance = performanceResponse.status === 'fulfilled' ? 
        (performanceResponse.value?.success ? performanceResponse.value.data : []) : [];
      
      const analytics = analyticsResponse.status === 'fulfilled' ? 
        (analyticsResponse.value?.success ? analyticsResponse.value.data : null) : null;

      setData({
        campaigns,
        performance,
        totalMetrics: analytics || {
          totalCampaigns: campaigns.length,
          activeCampaigns: campaigns.filter((c: Campaign) => c.status === 'ACTIVE').length,
          totalRecipients: 0,
          averageOpenRate: 0,
          averageClickRate: 0,
          averageConversionRate: 0
        }
      });

    } catch (err) {
      console.error('Error fetching campaign data:', err);
      setError('Failed to load nurturing campaign data');
    } finally {
      setLoading(false);
    }
  };

  const toggleCampaignStatus = async (campaignId: string, newStatus: 'ACTIVE' | 'PAUSED') => {
    try {
      const endpoint = newStatus === 'ACTIVE' ? 'activate' : 'pause';
      const response = await fetch(`/api/proxy/nurturing-campaigns/${campaignId}/${endpoint}`, {
        method: 'POST',
        credentials: 'include',
      });

      if (response.ok) {
        await fetchCampaignData();
      }
    } catch (error) {
      console.error('Error toggling campaign status:', error);
    }
  };

  const getStatusColor = (status: string): string => {
    switch (status) {
      case 'ACTIVE': return 'text-green-600 bg-green-50 border-green-200';
      case 'PAUSED': return 'text-yellow-600 bg-yellow-50 border-yellow-200';
      case 'DRAFT': return 'text-gray-600 bg-gray-50 border-gray-200';
      case 'COMPLETED': return 'text-blue-600 bg-blue-50 border-blue-200';
      default: return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const getStatusBadge = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (status) {
      case 'ACTIVE': return 'default';
      case 'PAUSED': return 'secondary';
      case 'DRAFT': return 'outline';
      case 'COMPLETED': return 'secondary';
      default: return 'outline';
    }
  };

  const getTriggerTypeLabel = (triggerType: string): string => {
    switch (triggerType) {
      case 'MANUAL': return 'Manuel';
      case 'LEAD_CREATED': return 'Nyt Lead';
      case 'SCORE_THRESHOLD': return 'Score Tærskel';
      case 'TIME_BASED': return 'Tidsbaseret';
      case 'BEHAVIOR_TRIGGER': return 'Adfærd';
      default: return triggerType;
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
        <Button onClick={fetchCampaignData}>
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
          <Mail className="h-6 w-6" />
          <h2 className="text-xl font-bold">Nurturing Kampagne Manager</h2>
        </div>
        <Button onClick={() => setShowCampaignBuilder(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Ny Kampagne
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Kampagner</CardTitle>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.totalMetrics.totalCampaigns}</div>
            <p className="text-xs text-muted-foreground">
              {data.totalMetrics.activeCampaigns} aktive
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Åbningsrate</CardTitle>
            <Eye className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {data.totalMetrics.averageOpenRate.toFixed(1)}%
            </div>
            <Progress value={data.totalMetrics.averageOpenRate} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Klik-rate</CardTitle>
            <MousePointer className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {data.totalMetrics.averageClickRate.toFixed(1)}%
            </div>
            <Progress value={data.totalMetrics.averageClickRate} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Konverteringsrate</CardTitle>
            <UserCheck className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {data.totalMetrics.averageConversionRate.toFixed(1)}%
            </div>
            <Progress value={data.totalMetrics.averageConversionRate} className="mt-2" />
          </CardContent>
        </Card>
      </div>

      {/* Campaign Builder Modal */}
      {showCampaignBuilder && (
        <CampaignBuilder 
          campaign={selectedCampaign}
          onClose={() => {
            setShowCampaignBuilder(false);
            setSelectedCampaign(null);
          }}
          onSuccess={() => {
            setShowCampaignBuilder(false);
            setSelectedCampaign(null);
            fetchCampaignData();
          }}
        />
      )}

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="campaigns">Kampagner</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        {/* Campaigns Tab */}
        <TabsContent value="campaigns" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Kampagne Oversigt</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {data.campaigns.map((campaign) => (
                  <div key={campaign.id} className="border rounded-lg p-4">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                      {/* Campaign Info */}
                      <div className="lg:col-span-4">
                        <div className="flex items-center gap-3 mb-2">
                          <h4 className="font-semibold">{campaign.name}</h4>
                          <Badge 
                            variant={getStatusBadge(campaign.status)}
                            className={getStatusColor(campaign.status)}
                          >
                            {campaign.status}
                          </Badge>
                        </div>
                        {campaign.description && (
                          <p className="text-sm text-gray-600 mb-2">{campaign.description}</p>
                        )}
                        <div className="text-xs text-gray-500">
                          Trigger: {getTriggerTypeLabel(campaign.triggerType)}
                        </div>
                      </div>

                      {/* Metrics */}
                      {campaign.metrics && (
                        <div className="lg:col-span-4 grid grid-cols-3 gap-2">
                          <div className="text-center p-2 bg-gray-50 rounded">
                            <div className="text-sm font-semibold">{campaign.metrics.emailsSent}</div>
                            <div className="text-xs text-gray-500">Sendt</div>
                          </div>
                          <div className="text-center p-2 bg-blue-50 rounded">
                            <div className="text-sm font-semibold text-blue-600">
                              {campaign.metrics.openRate.toFixed(1)}%
                            </div>
                            <div className="text-xs text-gray-500">Åbnet</div>
                          </div>
                          <div className="text-center p-2 bg-green-50 rounded">
                            <div className="text-sm font-semibold text-green-600">
                              {campaign.metrics.conversionRate.toFixed(1)}%
                            </div>
                            <div className="text-xs text-gray-500">Konverteret</div>
                          </div>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="lg:col-span-4 flex items-center gap-2 justify-end">
                        <div className="text-xs text-gray-500 mr-4">
                          {campaign.steps?.length || 0} trin
                        </div>
                        
                        {campaign.status === 'ACTIVE' ? (
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => toggleCampaignStatus(campaign.id, 'PAUSED')}
                          >
                            <Pause className="h-4 w-4 mr-1" />
                            Pause
                          </Button>
                        ) : campaign.status === 'PAUSED' ? (
                          <Button 
                            size="sm"
                            onClick={() => toggleCampaignStatus(campaign.id, 'ACTIVE')}
                          >
                            <Play className="h-4 w-4 mr-1" />
                            Aktiver
                          </Button>
                        ) : campaign.status === 'DRAFT' && (
                          <Button 
                            size="sm"
                            onClick={() => toggleCampaignStatus(campaign.id, 'ACTIVE')}
                          >
                            <Play className="h-4 w-4 mr-1" />
                            Start
                          </Button>
                        )}
                        
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => {
                            setSelectedCampaign(campaign);
                            setShowCampaignBuilder(true);
                          }}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {data.campaigns.length === 0 && (
                  <div className="text-center py-12">
                    <Mail className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">Ingen kampagner endnu</h3>
                    <p className="text-gray-500 mb-4">Opret din første nurturing kampagne for at begynde at konvertere leads</p>
                    <Button onClick={() => setShowCampaignBuilder(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      Opret Kampagne
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Performance Tab */}
        <TabsContent value="performance" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Performance Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Kampagne Performance</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={data.performance}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="campaignName" 
                      angle={-45} 
                      textAnchor="end" 
                      height={100}
                      fontSize={12}
                    />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="openRate" fill="#0088FE" name="Åbningsrate %" />
                    <Bar dataKey="clickRate" fill="#00C49F" name="Klik-rate %" />
                    <Bar dataKey="conversionRate" fill="#FFBB28" name="Konverteringsrate %" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* ROI Chart */}
            <Card>
              <CardHeader>
                <CardTitle>ROI pr. Kampagne</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={data.performance}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="campaignName"
                      angle={-45}
                      textAnchor="end"
                      height={100}
                      fontSize={12}
                    />
                    <YAxis />
                    <Tooltip formatter={(value) => [`${value}%`, 'ROI']} />
                    <Line 
                      type="monotone" 
                      dataKey="roi" 
                      stroke="#FF8042" 
                      strokeWidth={3}
                      dot={{ fill: '#FF8042', r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Performance Table */}
          <Card>
            <CardHeader>
              <CardTitle>Detaljeret Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Kampagne</th>
                      <th className="text-center p-2">Sendt</th>
                      <th className="text-center p-2">Åbnet</th>
                      <th className="text-center p-2">Klikket</th>
                      <th className="text-center p-2">Konverteret</th>
                      <th className="text-center p-2">Åbnings%</th>
                      <th className="text-center p-2">Klik%</th>
                      <th className="text-center p-2">Konv%</th>
                      <th className="text-center p-2">ROI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.performance.map((perf) => (
                      <tr key={perf.campaignId} className="border-b hover:bg-gray-50">
                        <td className="p-2 font-medium">{perf.campaignName}</td>
                        <td className="text-center p-2">{perf.sent.toLocaleString()}</td>
                        <td className="text-center p-2 text-blue-600">{perf.opened.toLocaleString()}</td>
                        <td className="text-center p-2 text-orange-600">{perf.clicked.toLocaleString()}</td>
                        <td className="text-center p-2 text-green-600">{perf.converted.toLocaleString()}</td>
                        <td className="text-center p-2">
                          <Badge variant={perf.openRate > 20 ? 'default' : 'secondary'}>
                            {perf.openRate.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="text-center p-2">
                          <Badge variant={perf.clickRate > 5 ? 'default' : 'secondary'}>
                            {perf.clickRate.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="text-center p-2">
                          <Badge variant={perf.conversionRate > 2 ? 'default' : 'secondary'}>
                            {perf.conversionRate.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="text-center p-2">
                          <Badge variant={perf.roi > 100 ? 'default' : perf.roi > 0 ? 'secondary' : 'destructive'}>
                            {perf.roi.toFixed(0)}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Email Templates Tab */}
        <TabsContent value="templates" className="space-y-6">
          <EmailTemplateEditor onRefresh={fetchCampaignData} />
        </TabsContent>

        {/* Analytics Tab */}
        <TabsContent value="analytics" className="space-y-6">
          <CampaignAnalytics 
            campaigns={data.campaigns} 
            performance={data.performance}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}