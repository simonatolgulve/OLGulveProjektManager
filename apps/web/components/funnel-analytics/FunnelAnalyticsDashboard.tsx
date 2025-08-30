'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  TrendingDown,
  TrendingUp, 
  Users, 
  Target,
  BarChart3,
  Activity,
  Calendar,
  Filter,
  Download,
  RefreshCw,
  ArrowRight,
  ArrowDown,
  Percent
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, BarChart, Bar, LineChart, Line, FunnelChart, Funnel, Cell, Sankey } from 'recharts';
import { FunnelVisualization } from './FunnelVisualization';
import { ConversionAnalysis } from './ConversionAnalysis';
import { CohortAnalysis } from './CohortAnalysis';

interface FunnelStage {
  id: string;
  name: string;
  description?: string;
  order: number;
  users: number;
  conversions: number;
  conversionRate: number;
  dropOffRate: number;
  averageTimeInStage: number;
  averageTimeInStageUnit: string;
}

interface FunnelMetrics {
  totalUsers: number;
  totalConversions: number;
  overallConversionRate: number;
  averageTimeToConversion: number;
  averageTimeToConversionUnit: string;
  topDropOffStage: string;
  improvementOpportunity: number;
}

interface ConversionData {
  period: string;
  date: string;
  stage: string;
  users: number;
  conversions: number;
  rate: number;
}

interface CohortData {
  cohort: string;
  period0: number;
  period1: number;
  period2: number;
  period3: number;
  period4: number;
  period5: number;
  period6: number;
  period7: number;
  totalUsers: number;
}

interface SourceAnalysis {
  source: string;
  users: number;
  conversions: number;
  conversionRate: number;
  avgTimeToConversion: number;
  value: number;
}

interface FunnelAnalyticsData {
  funnel: {
    stages: FunnelStage[];
    metrics: FunnelMetrics;
  };
  conversions: ConversionData[];
  cohorts: CohortData[];
  sources: SourceAnalysis[];
  trends: {
    period: string;
    totalUsers: number;
    conversions: number;
    conversionRate: number;
  }[];
}

export function FunnelAnalyticsDashboard() {
  const [data, setData] = useState<FunnelAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('funnel');
  const [selectedPeriod, setSelectedPeriod] = useState('30d');
  const [selectedSource, setSelectedSource] = useState<string>('all');

  useEffect(() => {
    fetchFunnelData();
  }, [selectedPeriod, selectedSource]);

  const fetchFunnelData = async () => {
    try {
      setLoading(true);
      
      const queryParams = new URLSearchParams();
      if (selectedPeriod) queryParams.append('period', selectedPeriod);
      if (selectedSource && selectedSource !== 'all') queryParams.append('source', selectedSource);

      const endpoints = [
        `/api/proxy/funnel-analytics?${queryParams.toString()}`,
        `/api/proxy/funnel-analytics/conversions?${queryParams.toString()}`,
        `/api/proxy/funnel-analytics/cohorts?${queryParams.toString()}`,
        `/api/proxy/funnel-analytics/sources?${queryParams.toString()}`,
        `/api/proxy/funnel-analytics/trends?${queryParams.toString()}`,
      ];

      const responses = await Promise.allSettled(
        endpoints.map(endpoint => 
          fetch(endpoint, { credentials: 'include' })
            .then(res => res.ok ? res.json() : Promise.reject(res))
        )
      );

      const [funnelRes, conversionsRes, cohortsRes, sourcesRes, trendsRes] = responses;

      const funnelData = funnelRes.status === 'fulfilled' ? funnelRes.value?.data : null;
      const conversions = conversionsRes.status === 'fulfilled' ? conversionsRes.value?.data : [];
      const cohorts = cohortsRes.status === 'fulfilled' ? cohortsRes.value?.data : [];
      const sources = sourcesRes.status === 'fulfilled' ? sourcesRes.value?.data : [];
      const trends = trendsRes.status === 'fulfilled' ? trendsRes.value?.data : [];

      setData({
        funnel: funnelData || { stages: [], metrics: {} },
        conversions,
        cohorts,
        sources,
        trends
      });

    } catch (err) {
      console.error('Error fetching funnel analytics:', err);
      setError('Failed to load funnel analytics data');
    } finally {
      setLoading(false);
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
        <Button onClick={fetchFunnelData}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-500">No funnel data available</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold">Funnel Analytics</h1>
        </div>
        
        <div className="flex gap-2">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="px-3 py-2 border rounded-md"
          >
            <option value="7d">Sidste 7 dage</option>
            <option value="30d">Sidste 30 dage</option>
            <option value="90d">Sidste 90 dage</option>
            <option value="1y">Sidste år</option>
          </select>
          
          <select
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="px-3 py-2 border rounded-md"
          >
            <option value="all">Alle kilder</option>
            {data.sources.map(source => (
              <option key={source.source} value={source.source}>
                {source.source}
              </option>
            ))}
          </select>
          
          <Button variant="outline" onClick={fetchFunnelData}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Opdater
          </Button>
          
          <Button variant="outline">
            <Download className="h-4 w-4 mr-2" />
            Eksporter
          </Button>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Brugere</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.funnel.metrics.totalUsers?.toLocaleString() || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              I valgte periode
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Konverteringer</CardTitle>
            <Target className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {data.funnel.metrics.totalConversions?.toLocaleString() || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Gennemførte rejser
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Konverteringsrate</CardTitle>
            <Percent className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {data.funnel.metrics.overallConversionRate?.toFixed(1) || 0}%
            </div>
            <Progress value={data.funnel.metrics.overallConversionRate || 0} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Gennemsnitlig Tid</CardTitle>
            <Calendar className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {data.funnel.metrics.averageTimeToConversion?.toFixed(1) || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              {data.funnel.metrics.averageTimeToConversionUnit || 'dage'} til konvertering
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="funnel">Funnel Oversigt</TabsTrigger>
          <TabsTrigger value="conversions">Konverteringer</TabsTrigger>
          <TabsTrigger value="cohorts">Cohort Analyse</TabsTrigger>
          <TabsTrigger value="sources">Kilde Analyse</TabsTrigger>
        </TabsList>

        {/* Funnel Overview Tab */}
        <TabsContent value="funnel" className="space-y-6">
          {/* Funnel Visualization */}
          <Card>
            <CardHeader>
              <CardTitle>Konverteringsfunnel</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Funnel Steps */}
                <div className="space-y-4">
                  {data.funnel.stages.map((stage, index) => {
                    const nextStage = data.funnel.stages[index + 1];
                    const dropOffRate = nextStage ? 
                      ((stage.users - nextStage.users) / stage.users * 100) : 0;

                    return (
                      <div key={stage.id}>
                        {/* Stage Card */}
                        <div className="border rounded-lg p-4 bg-gradient-to-r from-blue-50 to-blue-100">
                          <div className="grid grid-cols-1 lg:grid-cols-6 gap-4 items-center">
                            <div className="lg:col-span-2">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-sm font-bold">
                                  {index + 1}
                                </div>
                                <div>
                                  <h4 className="font-semibold">{stage.name}</h4>
                                  {stage.description && (
                                    <p className="text-xs text-gray-600">{stage.description}</p>
                                  )}
                                </div>
                              </div>
                            </div>
                            
                            <div className="lg:col-span-1 text-center">
                              <div className="text-2xl font-bold text-blue-600">
                                {stage.users.toLocaleString()}
                              </div>
                              <div className="text-xs text-gray-500">Brugere</div>
                            </div>
                            
                            <div className="lg:col-span-1 text-center">
                              <div className="text-lg font-semibold text-green-600">
                                {stage.conversionRate.toFixed(1)}%
                              </div>
                              <div className="text-xs text-gray-500">Konvertering</div>
                            </div>
                            
                            <div className="lg:col-span-1 text-center">
                              <div className="text-sm font-medium">
                                {stage.averageTimeInStage.toFixed(1)}
                              </div>
                              <div className="text-xs text-gray-500">
                                {stage.averageTimeInStageUnit}
                              </div>
                            </div>
                            
                            <div className="lg:col-span-1">
                              <Progress 
                                value={stage.conversionRate} 
                                className="h-3"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Drop-off Arrow */}
                        {nextStage && (
                          <div className="flex items-center justify-center py-2">
                            <div className="flex items-center gap-2 text-red-600">
                              <ArrowDown className="h-4 w-4" />
                              <span className="text-sm font-medium">
                                {dropOffRate.toFixed(1)}% drop-off ({(stage.users - nextStage.users).toLocaleString()} brugere)
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Funnel Chart */}
                <div className="mt-8">
                  <h4 className="font-semibold mb-4">Visuel Funnel</h4>
                  <div className="bg-gray-50 p-6 rounded-lg">
                    <div className="flex justify-center">
                      <div className="space-y-2">
                        {data.funnel.stages.map((stage, index) => {
                          const maxWidth = 400;
                          const width = (stage.users / data.funnel.stages[0].users) * maxWidth;
                          
                          return (
                            <div key={stage.id} className="flex items-center gap-4">
                              <div className="w-24 text-right text-sm">
                                {stage.name}
                              </div>
                              <div 
                                className="bg-blue-500 text-white text-center py-2 rounded"
                                style={{ width: `${width}px`, minWidth: '100px' }}
                              >
                                <div className="text-sm font-semibold">
                                  {stage.users.toLocaleString()}
                                </div>
                                <div className="text-xs opacity-90">
                                  {stage.conversionRate.toFixed(1)}%
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Improvement Opportunities */}
          <Card>
            <CardHeader>
              <CardTitle>Forbedringsmuligheder</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingDown className="h-5 w-5 text-yellow-600" />
                    <h4 className="font-semibold text-yellow-800">Største Drop-off</h4>
                  </div>
                  <p className="text-sm text-yellow-700">
                    {data.funnel.metrics.topDropOffStage} har det største tab af brugere. 
                    En forbedring på 10% kunne resultere i {data.funnel.metrics.improvementOpportunity} flere konverteringer.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {data.funnel.stages.slice(0, 3).map((stage, index) => (
                    <div key={stage.id} className="p-3 border rounded-lg">
                      <div className="text-sm font-medium mb-1">{stage.name}</div>
                      <div className="text-xs text-gray-600 mb-2">
                        Konverteringsrate: {stage.conversionRate.toFixed(1)}%
                      </div>
                      <div className="text-xs text-blue-600">
                        Potentiale: +{Math.round(stage.users * 0.1).toLocaleString()} konverteringer
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Conversions Tab */}
        <TabsContent value="conversions" className="space-y-6">
          <ConversionAnalysis 
            conversions={data.conversions}
            trends={data.trends}
          />
        </TabsContent>

        {/* Cohorts Tab */}
        <TabsContent value="cohorts" className="space-y-6">
          <CohortAnalysis cohorts={data.cohorts} />
        </TabsContent>

        {/* Sources Tab */}
        <TabsContent value="sources" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Kilde Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Kilde</th>
                        <th className="text-center p-2">Brugere</th>
                        <th className="text-center p-2">Konverteringer</th>
                        <th className="text-center p-2">Rate</th>
                        <th className="text-center p-2">Gennemsnitlig Tid</th>
                        <th className="text-center p-2">Værdi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sources.map((source) => (
                        <tr key={source.source} className="border-b hover:bg-gray-50">
                          <td className="p-2 font-medium">{source.source}</td>
                          <td className="text-center p-2">{source.users.toLocaleString()}</td>
                          <td className="text-center p-2 text-green-600">{source.conversions.toLocaleString()}</td>
                          <td className="text-center p-2">
                            <Badge variant={source.conversionRate > 5 ? 'default' : 'secondary'}>
                              {source.conversionRate.toFixed(1)}%
                            </Badge>
                          </td>
                          <td className="text-center p-2 text-sm">{source.avgTimeToConversion.toFixed(1)} dage</td>
                          <td className="text-center p-2 font-semibold">{source.value.toLocaleString()} DKK</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Source Performance Chart */}
                <div className="mt-6">
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={data.sources}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis 
                        dataKey="source" 
                        angle={-45} 
                        textAnchor="end" 
                        height={100}
                      />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="users" fill="#0088FE" name="Brugere" />
                      <Bar dataKey="conversions" fill="#00C49F" name="Konverteringer" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}