'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { 
  BarChart3, 
  TrendingUp, 
  Target, 
  Activity,
  Award,
  Users
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell, LineChart, Line, Legend } from 'recharts';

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

interface ScoreAnalyticsProps {
  analytics: ScoringAnalytics;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

export function ScoreAnalytics({ analytics }: ScoreAnalyticsProps) {
  const getScoreRangeColor = (range: string): string => {
    if (range.includes('80-100')) return '#22c55e'; // green
    if (range.includes('60-79')) return '#eab308'; // yellow
    if (range.includes('40-59')) return '#f97316'; // orange
    return '#ef4444'; // red
  };

  const getPerformanceColor = (value: number): string => {
    if (value >= 0.8) return 'text-green-600';
    if (value >= 0.6) return 'text-yellow-600';
    if (value >= 0.4) return 'text-orange-600';
    return 'text-red-600';
  };

  const getPerformanceBadge = (value: number): "default" | "secondary" | "destructive" | "outline" => {
    if (value >= 0.8) return 'default';
    if (value >= 0.6) return 'secondary';
    if (value >= 0.4) return 'outline';
    return 'destructive';
  };

  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Score Coverage</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Math.round((analytics.scoredLeads / analytics.totalLeads) * 100)}%
            </div>
            <p className="text-xs text-muted-foreground">
              {analytics.scoredLeads.toLocaleString()} af {analytics.totalLeads.toLocaleString()} leads scored
            </p>
            <Progress 
              value={(analytics.scoredLeads / analytics.totalLeads) * 100} 
              className="mt-2" 
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Median Score</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{analytics.medianScore.toFixed(1)}</div>
            <p className="text-xs text-muted-foreground">
              Gennemsnit: {analytics.averageScore.toFixed(1)}
            </p>
            <Progress value={analytics.medianScore} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Konverteringsrate</CardTitle>
            <TrendingUp className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {(analytics.conversionRate * 100).toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">
              Leads der blev kunder
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Score Fordeling</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-green-600">Varme (≥80):</span>
                <span className="font-medium">{analytics.hotLeads}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-red-600">Kolde (≤40):</span>
                <span className="font-medium">{analytics.coldLeads}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Score Distribution Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Score Fordeling</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={analytics.scoreDistribution}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="range" />
                <YAxis />
                <Tooltip formatter={(value, name) => [value, name === 'count' ? 'Antal leads' : 'Procent']} />
                <Bar 
                  dataKey="count" 
                  fill="#0088FE" 
                  name="Antal leads"
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Score Distribution Pie Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Score Kategorier</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={analytics.scoreDistribution}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="count"
                  nameKey="range"
                >
                  {analytics.scoreDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={getScoreRangeColor(entry.range)} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [`${value} leads`, name]} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Conversion by Score Range */}
      <Card>
        <CardHeader>
          <CardTitle>Konverteringsrate pr. Score Range</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={analytics.conversionByScore}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="scoreRange" />
              <YAxis tickFormatter={(value) => `${(value * 100).toFixed(0)}%`} />
              <Tooltip 
                formatter={(value) => [`${(value as number * 100).toFixed(1)}%`, 'Konverteringsrate']}
                labelFormatter={(label) => `Score range: ${label}`}
              />
              <Line 
                type="monotone" 
                dataKey="rate" 
                stroke="#00C49F" 
                strokeWidth={3}
                dot={{ fill: '#00C49F', r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
          
          {/* Conversion Details Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2">Score Range</th>
                  <th className="text-center p-2">Total Leads</th>
                  <th className="text-center p-2">Konverteringer</th>
                  <th className="text-center p-2">Rate</th>
                </tr>
              </thead>
              <tbody>
                {analytics.conversionByScore.map((item, index) => (
                  <tr key={index} className="border-b hover:bg-gray-50">
                    <td className="p-2 font-medium">{item.scoreRange}</td>
                    <td className="text-center p-2">{item.total.toLocaleString()}</td>
                    <td className="text-center p-2 text-green-600">{item.conversions.toLocaleString()}</td>
                    <td className="text-center p-2">
                      <Badge variant={item.rate > 0.1 ? 'default' : item.rate > 0.05 ? 'secondary' : 'outline'}>
                        {(item.rate * 100).toFixed(1)}%
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Algorithm Performance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-5 w-5" />
            Algoritme Performance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {analytics.algorithmPerformance.map((perf) => (
              <div key={perf.algorithmId} className="border rounded-lg p-4">
                <div className="flex justify-between items-start mb-3">
                  <h4 className="font-semibold">{perf.algorithmName}</h4>
                  <Badge 
                    variant={getPerformanceBadge(perf.accuracy)}
                    className="ml-2"
                  >
                    Accuracy: {(perf.accuracy * 100).toFixed(1)}%
                  </Badge>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-gray-600">Precision</span>
                      <span className={`text-sm font-medium ${getPerformanceColor(perf.precision)}`}>
                        {(perf.precision * 100).toFixed(1)}%
                      </span>
                    </div>
                    <Progress value={perf.precision * 100} className="h-2" />
                  </div>
                  
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-gray-600">Recall</span>
                      <span className={`text-sm font-medium ${getPerformanceColor(perf.recall)}`}>
                        {(perf.recall * 100).toFixed(1)}%
                      </span>
                    </div>
                    <Progress value={perf.recall * 100} className="h-2" />
                  </div>
                  
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-gray-600">F1 Score</span>
                      <span className={`text-sm font-medium ${getPerformanceColor(perf.f1Score)}`}>
                        {perf.f1Score.toFixed(3)}
                      </span>
                    </div>
                    <Progress value={perf.f1Score * 100} className="h-2" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}