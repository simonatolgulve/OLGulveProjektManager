'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users } from 'lucide-react';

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

interface CohortAnalysisProps {
  cohorts: CohortData[];
}

export function CohortAnalysis({ cohorts }: CohortAnalysisProps) {
  const getIntensityColor = (value: number): string => {
    if (value >= 80) return 'bg-green-600 text-white';
    if (value >= 60) return 'bg-green-500 text-white';
    if (value >= 40) return 'bg-yellow-500 text-white';
    if (value >= 20) return 'bg-orange-500 text-white';
    if (value > 0) return 'bg-red-500 text-white';
    return 'bg-gray-100 text-gray-400';
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          Cohort Analyse
        </CardTitle>
      </CardHeader>
      <CardContent>
        {cohorts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2">Cohort</th>
                  <th className="text-center p-2">Størrelse</th>
                  <th className="text-center p-2">Måned 0</th>
                  <th className="text-center p-2">Måned 1</th>
                  <th className="text-center p-2">Måned 2</th>
                  <th className="text-center p-2">Måned 3</th>
                  <th className="text-center p-2">Måned 4</th>
                  <th className="text-center p-2">Måned 5</th>
                  <th className="text-center p-2">Måned 6</th>
                  <th className="text-center p-2">Måned 7</th>
                </tr>
              </thead>
              <tbody>
                {cohorts.map((cohort) => (
                  <tr key={cohort.cohort} className="border-b">
                    <td className="p-2 font-medium">{cohort.cohort}</td>
                    <td className="text-center p-2">{cohort.totalUsers.toLocaleString()}</td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period0)}`}>
                      {cohort.period0.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period1)}`}>
                      {cohort.period1.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period2)}`}>
                      {cohort.period2.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period3)}`}>
                      {cohort.period3.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period4)}`}>
                      {cohort.period4.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period5)}`}>
                      {cohort.period5.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period6)}`}>
                      {cohort.period6.toFixed(1)}%
                    </td>
                    <td className={`text-center p-2 text-xs ${getIntensityColor(cohort.period7)}`}>
                      {cohort.period7.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex items-center gap-2 text-xs">
              <span>Retention:</span>
              <div className="flex gap-1">
                <div className="w-4 h-4 bg-green-600"></div>
                <span>Høj (80%+)</span>
              </div>
              <div className="flex gap-1">
                <div className="w-4 h-4 bg-yellow-500"></div>
                <span>Mellem (40-60%)</span>
              </div>
              <div className="flex gap-1">
                <div className="w-4 h-4 bg-red-500"></div>
                <span>Lav (&lt;20%)</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            <Users className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <p>Ingen cohort data tilgængelig</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}