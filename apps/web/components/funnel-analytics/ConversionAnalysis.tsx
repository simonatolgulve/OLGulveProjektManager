'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { TrendingUp } from 'lucide-react';

interface ConversionData {
  period: string;
  date: string;
  stage: string;
  users: number;
  conversions: number;
  rate: number;
}

interface TrendData {
  period: string;
  totalUsers: number;
  conversions: number;
  conversionRate: number;
}

interface ConversionAnalysisProps {
  conversions: ConversionData[];
  trends: TrendData[];
}

export function ConversionAnalysis({ conversions, trends }: ConversionAnalysisProps) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Konverterings Trends
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={trends}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="period" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="totalUsers" stroke="#0088FE" name="Total Brugere" />
              <Line type="monotone" dataKey="conversions" stroke="#00C49F" name="Konverteringer" />
              <Line type="monotone" dataKey="conversionRate" stroke="#FFBB28" name="Konverteringsrate %" />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Konverterings Detaljer</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-gray-500">
            <TrendingUp className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <p>Detaljeret konverterings analyse kommer snart</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}