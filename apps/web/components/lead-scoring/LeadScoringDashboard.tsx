'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  TrendingUp, 
  Target, 
  Users, 
  Brain,
  Zap,
  RefreshCw,
  Settings,
  Plus,
  Filter,
  Download,
  BarChart3,
  Activity,
  Award
} from 'lucide-react';
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, ScatterChart, Scatter } from 'recharts';
import { LeadScoreList } from './LeadScoreList';
import { AlgorithmManager } from './AlgorithmManager';
import { ScoreAnalytics } from './ScoreAnalytics';

interface LeadScore {
  id: string;
  score: number;
  rank: number;
  calculatedAt: string;
  lead: {
    id: string;
    name: string;
    email: string;
    company: string;
    status: string;
    source: string;
    createdAt: string;
    assignedTo?: {
      id: string;
      name: string;
      email: string;
    };
  };
  algorithm: {
    id: string;
    name: string;
    version: string;
  };
  metadata?: any;
}

interface ScoringAnalytics {
  totalLeads: number;
  scoredLeads: number;
  averageScore: number;
  medianScore: number;
  conversionRate: number;
  hotLeads: number;
  coldLeads: number;
  scoreDistribution: {
    range: string;
    count: number;
    percentage: number;
  }[];
  conversionByScore: {
    scoreRange: string;
    conversions: number;
    total: number;
    rate: number;
  }[];
  algorithmPerformance: {
    algorithmId: string;
    algorithmName: string;
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
  }[];
}

interface ScoringAlgorithm {
  id: string;
  name: string;
  version: string;
  description?: string;
  isDefault: boolean;
  isActive: boolean;
  trafficPercent: number;
  testGroup?: string;
  config: {
    demographic: number;
    engagement: number;
    behavior: number;
    company: number;
    factors: {
      hasCompany: number;
      hasPhone: number;
      businessEmail: number;
      recentEngagement: number;
      engagementVariety: number;
      timeToFirstEngagement: number;
      companySize: number;
    };
  };
  createdAt: string;
}

export function LeadScoringDashboard() {
  const [data, setData] = useState<{
    scores: LeadScore[];
    analytics: ScoringAnalytics | null;
    algorithms: ScoringAlgorithm[];
    pagination: {
      total: number;
      offset: number;
      limit: number;
      hasMore: boolean;
    };
  }>({
    scores: [],
    analytics: null,
    algorithms: [],
    pagination: { total: 0, offset: 0, limit: 50, hasMore: false }
  });
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedScoreRange, setSelectedScoreRange] = useState<{ min?: number; max?: number }>({});
  const [isRecalculating, setIsRecalculating] = useState(false);

  useEffect(() => {
    fetchLeadScoringData();
  }, [selectedScoreRange]);

  const fetchLeadScoringData = async () => {
    try {
      setLoading(true);
      
      const queryParams = new URLSearchParams();
      if (selectedScoreRange.min !== undefined) {
        queryParams.append('minScore', selectedScoreRange.min.toString());
      }
      if (selectedScoreRange.max !== undefined) {
        queryParams.append('maxScore', selectedScoreRange.max.toString());
      }

      const endpoints = [
        `/api/proxy/lead-scoring?${queryParams.toString()}`,
        '/api/proxy/lead-scoring/analytics',
        '/api/proxy/lead-scoring/algorithms',
      ];

      const responses = await Promise.all(
        endpoints.map(endpoint => 
          fetch(endpoint, { credentials: 'include' })
            .then(res => res.ok ? res.json() : Promise.reject(res))
        )
      );

      const [scoresData, analyticsData, algorithmsData] = responses;

      setData({
        scores: scoresData.success ? scoresData.data.scores : [],
        analytics: analyticsData.success ? analyticsData.data : null,
        algorithms: algorithmsData.success ? algorithmsData.data.algorithms : [],
        pagination: scoresData.success ? scoresData.data.pagination : { total: 0, offset: 0, limit: 50, hasMore: false }
      });

    } catch (err) {
      console.error('Error fetching lead scoring data:', err);
      setError('Failed to load lead scoring data');
    } finally {
      setLoading(false);
    }
  };

  const recalculateAllScores = async () => {
    try {
      setIsRecalculating(true);
      
      const response = await fetch('/api/proxy/lead-scoring/recalculate-all', {
        method: 'POST',
        credentials: 'include',
      });

      if (response.ok) {
        await fetchLeadScoringData();
      } else {
        throw new Error('Failed to recalculate scores');
      }
    } catch (error) {
      console.error('Error recalculating scores:', error);
    } finally {
      setIsRecalculating(false);
    }
  };

  const getScoreColor = (score: number): string => {
    if (score >= 80) return 'text-green-600';
    if (score >= 60) return 'text-yellow-600';
    if (score >= 40) return 'text-orange-600';
    return 'text-red-600';
  };

  const getScoreBadgeVariant = (score: number): "default" | "secondary" | "destructive" | "outline" => {
    if (score >= 80) return 'default';
    if (score >= 60) return 'secondary';
    if (score >= 40) return 'outline';
    return 'destructive';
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
        <Button onClick={fetchLeadScoringData}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold">Lead Scoring Analytics</h1>
        </div>
        
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            onClick={recalculateAllScores}
            disabled={isRecalculating}
          >
            {isRecalculating ? (
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            Genberegn Scores
          </Button>
          
          <Button variant="outline" onClick={fetchLeadScoringData}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Opdater
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      {data.analytics && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Leads</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{data.analytics.totalLeads.toLocaleString()}</div>
              <p className="text-xs text-muted-foreground">
                {data.analytics.scoredLeads} scored ({Math.round((data.analytics.scoredLeads / data.analytics.totalLeads) * 100)}%)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Gennemsnitlig Score</CardTitle>
              <Target className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{data.analytics.averageScore.toFixed(1)}</div>
              <Progress value={data.analytics.averageScore} className="mt-2" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Konverteringsrate</CardTitle>
              <TrendingUp className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {(data.analytics.conversionRate * 100).toFixed(1)}%
              </div>
              <p className="text-xs text-muted-foreground">
                Lead til kunde konvertering
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Varme Leads</CardTitle>
              <Zap className="h-4 w-4 text-red-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-500">{data.analytics.hotLeads}</div>
              <p className="text-xs text-muted-foreground">
                Score ≥ 80 (høj prioritet)
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Dashboard Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="overview">Oversigt</TabsTrigger>
          <TabsTrigger value="leads">Lead Scores</TabsTrigger>
          <TabsTrigger value="algorithms">Algoritmer</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Score Distribution */}
            {data.analytics?.scoreDistribution && (
              <Card>
                <CardHeader>
                  <CardTitle>Score Fordeling</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={data.analytics.scoreDistribution}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="range" />
                      <YAxis />
                      <Tooltip formatter={(value, name) => [value, name === 'count' ? 'Antal leads' : 'Procent']} />
                      <Bar dataKey="count" fill="#0088FE" name="Antal leads" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Conversion by Score Range */}
            {data.analytics?.conversionByScore && (
              <Card>
                <CardHeader>
                  <CardTitle>Konvertering pr. Score Range</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={data.analytics.conversionByScore}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="scoreRange" />
                      <YAxis />
                      <Tooltip formatter={(value) => [`${(value as number * 100).toFixed(1)}%`, 'Konverteringsrate']} />
                      <Line 
                        type="monotone" 
                        dataKey="rate" 
                        stroke="#00C49F" 
                        strokeWidth={3}
                        dot={{ fill: '#00C49F', r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Algorithm Performance */}
          {data.analytics?.algorithmPerformance && (
            <Card>
              <CardHeader>
                <CardTitle>Algoritme Performance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Algoritme</th>
                        <th className="text-center p-2">Nøjagtighed</th>
                        <th className="text-center p-2">Præcision</th>
                        <th className="text-center p-2">Recall</th>
                        <th className="text-center p-2">F1 Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.analytics.algorithmPerformance.map((perf) => (
                        <tr key={perf.algorithmId} className="border-b hover:bg-gray-50">
                          <td className="p-2 font-medium">{perf.algorithmName}</td>
                          <td className="text-center p-2">
                            <Badge variant={perf.accuracy > 0.8 ? 'default' : perf.accuracy > 0.6 ? 'secondary' : 'destructive'}>
                              {(perf.accuracy * 100).toFixed(1)}%
                            </Badge>
                          </td>
                          <td className="text-center p-2">{(perf.precision * 100).toFixed(1)}%</td>
                          <td className="text-center p-2">{(perf.recall * 100).toFixed(1)}%</td>
                          <td className="text-center p-2">{perf.f1Score.toFixed(3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Lead Scores Tab */}
        <TabsContent value="leads" className="space-y-6">
          <LeadScoreList 
            scores={data.scores}
            pagination={data.pagination}
            onScoreRangeChange={setSelectedScoreRange}
            onRefresh={fetchLeadScoringData}
          />
        </TabsContent>

        {/* Algorithms Tab */}
        <TabsContent value="algorithms" className="space-y-6">
          <AlgorithmManager 
            algorithms={data.algorithms}
            onRefresh={fetchLeadScoringData}
          />
        </TabsContent>

        {/* Analytics Tab */}
        <TabsContent value="analytics" className="space-y-6">
          {data.analytics && (
            <ScoreAnalytics analytics={data.analytics} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}