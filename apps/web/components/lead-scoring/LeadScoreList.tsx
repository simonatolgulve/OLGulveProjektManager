'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
  User, 
  Mail, 
  Building, 
  Calendar,
  Trophy,
  Filter,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import Link from 'next/link';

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

interface LeadScoreListProps {
  scores: LeadScore[];
  pagination: {
    total: number;
    offset: number;
    limit: number;
    hasMore: boolean;
  };
  onScoreRangeChange: (range: { min?: number; max?: number }) => void;
  onRefresh: () => void;
}

export function LeadScoreList({ 
  scores, 
  pagination, 
  onScoreRangeChange, 
  onRefresh 
}: LeadScoreListProps) {
  const [filters, setFilters] = useState({
    minScore: '',
    maxScore: '',
    search: '',
    status: '',
    source: ''
  });
  const [showFilters, setShowFilters] = useState(false);

  const getScoreColor = (score: number): string => {
    if (score >= 80) return 'text-green-600 bg-green-50 border-green-200';
    if (score >= 60) return 'text-yellow-600 bg-yellow-50 border-yellow-200';
    if (score >= 40) return 'text-orange-600 bg-orange-50 border-orange-200';
    return 'text-red-600 bg-red-50 border-red-200';
  };

  const getScoreBadgeVariant = (score: number): "default" | "secondary" | "destructive" | "outline" => {
    if (score >= 80) return 'default';
    if (score >= 60) return 'secondary';
    if (score >= 40) return 'outline';
    return 'destructive';
  };

  const getStatusColor = (status: string): string => {
    switch (status.toLowerCase()) {
      case 'hot': return 'text-red-600 bg-red-50';
      case 'warm': return 'text-yellow-600 bg-yellow-50';
      case 'cold': return 'text-blue-600 bg-blue-50';
      case 'qualified': return 'text-green-600 bg-green-50';
      case 'converted': return 'text-purple-600 bg-purple-50';
      default: return 'text-gray-600 bg-gray-50';
    }
  };

  const applyFilters = () => {
    const range: { min?: number; max?: number } = {};
    if (filters.minScore) range.min = parseFloat(filters.minScore);
    if (filters.maxScore) range.max = parseFloat(filters.maxScore);
    onScoreRangeChange(range);
  };

  const clearFilters = () => {
    setFilters({
      minScore: '',
      maxScore: '',
      search: '',
      status: '',
      source: ''
    });
    onScoreRangeChange({});
  };

  const filteredScores = scores.filter(score => {
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      if (!score.lead.name.toLowerCase().includes(searchLower) &&
          !score.lead.email.toLowerCase().includes(searchLower) &&
          !score.lead.company?.toLowerCase().includes(searchLower)) {
        return false;
      }
    }
    if (filters.status && score.lead.status !== filters.status) return false;
    if (filters.source && score.lead.source !== filters.source) return false;
    return true;
  });

  const uniqueStatuses = Array.from(new Set(scores.map(s => s.lead.status)));
  const uniqueSources = Array.from(new Set(scores.map(s => s.lead.source)));

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle className="flex items-center gap-2">
              <Filter className="h-5 w-5" />
              Filtre & Søgning
            </CardTitle>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
            >
              {showFilters ? 'Skjul' : 'Vis'} filtre
            </Button>
          </div>
        </CardHeader>
        
        {showFilters && (
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Search */}
              <div className="space-y-2">
                <Label htmlFor="search">Søg</Label>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-gray-400" />
                  <Input
                    id="search"
                    placeholder="Navn, email, firma..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    className="pl-8"
                  />
                </div>
              </div>

              {/* Score Range */}
              <div className="space-y-2">
                <Label>Score interval</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Min"
                    type="number"
                    min="0"
                    max="100"
                    value={filters.minScore}
                    onChange={(e) => setFilters({ ...filters, minScore: e.target.value })}
                  />
                  <Input
                    placeholder="Max"
                    type="number"
                    min="0"
                    max="100"
                    value={filters.maxScore}
                    onChange={(e) => setFilters({ ...filters, maxScore: e.target.value })}
                  />
                </div>
              </div>

              {/* Status Filter */}
              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <select
                  id="status"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md"
                >
                  <option value="">Alle status</option>
                  {uniqueStatuses.map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>

              {/* Source Filter */}
              <div className="space-y-2">
                <Label htmlFor="source">Kilde</Label>
                <select
                  id="source"
                  value={filters.source}
                  onChange={(e) => setFilters({ ...filters, source: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md"
                >
                  <option value="">Alle kilder</option>
                  {uniqueSources.map(source => (
                    <option key={source} value={source}>{source}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2 mt-4">
              <Button onClick={applyFilters}>Anvend filtre</Button>
              <Button variant="outline" onClick={clearFilters}>Ryd filtre</Button>
              <Button variant="outline" onClick={onRefresh}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Opdater
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Lead Scores List */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle>Lead Scores ({filteredScores.length} af {pagination.total})</CardTitle>
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <Trophy className="h-4 w-4" />
              Rangeret efter score
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {filteredScores.map((leadScore) => (
              <div
                key={leadScore.id}
                className="border rounded-lg p-4 hover:shadow-md transition-shadow"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Rank & Score */}
                  <div className="lg:col-span-2 flex items-center gap-3">
                    <div className="text-2xl font-bold text-gray-400">
                      #{leadScore.rank}
                    </div>
                    <div className={`text-2xl font-bold px-3 py-1 rounded-lg border ${getScoreColor(leadScore.score)}`}>
                      {leadScore.score.toFixed(0)}
                    </div>
                  </div>

                  {/* Lead Info */}
                  <div className="lg:col-span-4">
                    <div className="flex items-center gap-2 mb-1">
                      <User className="h-4 w-4 text-gray-400" />
                      <Link 
                        href={`/dashboard/sales-leads/${leadScore.lead.id}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {leadScore.lead.name}
                      </Link>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-gray-600 mb-1">
                      <Mail className="h-3 w-3" />
                      {leadScore.lead.email}
                    </div>
                    {leadScore.lead.company && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Building className="h-3 w-3" />
                        {leadScore.lead.company}
                      </div>
                    )}
                  </div>

                  {/* Status & Source */}
                  <div className="lg:col-span-2 space-y-2">
                    <Badge 
                      variant="outline" 
                      className={getStatusColor(leadScore.lead.status)}
                    >
                      {leadScore.lead.status}
                    </Badge>
                    <div className="text-xs text-gray-500">
                      Kilde: {leadScore.lead.source}
                    </div>
                  </div>

                  {/* Assigned To */}
                  <div className="lg:col-span-2">
                    {leadScore.lead.assignedTo ? (
                      <div className="text-sm">
                        <div className="font-medium">{leadScore.lead.assignedTo.name}</div>
                        <div className="text-gray-500 text-xs">{leadScore.lead.assignedTo.email}</div>
                      </div>
                    ) : (
                      <div className="text-sm text-gray-400">Ikke tildelt</div>
                    )}
                  </div>

                  {/* Algorithm & Date */}
                  <div className="lg:col-span-2 text-right">
                    <div className="text-sm text-gray-600 mb-1">
                      {leadScore.algorithm.name} v{leadScore.algorithm.version}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-gray-400 justify-end">
                      <Calendar className="h-3 w-3" />
                      {new Date(leadScore.calculatedAt).toLocaleDateString('da-DK')}
                    </div>
                  </div>
                </div>

                {/* Metadata */}
                {leadScore.metadata && (
                  <div className="mt-3 pt-3 border-t">
                    <div className="text-xs text-gray-500">
                      Score faktorer: 
                      {leadScore.metadata.factors && Object.entries(leadScore.metadata.factors)
                        .filter(([_, value]) => value > 0)
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(', ')
                      }
                    </div>
                  </div>
                )}
              </div>
            ))}

            {filteredScores.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                Ingen leads fundet med de valgte filtre
              </div>
            )}
          </div>

          {/* Pagination */}
          {pagination.total > pagination.limit && (
            <div className="flex justify-between items-center mt-6 pt-6 border-t">
              <div className="text-sm text-gray-500">
                Viser {pagination.offset + 1}-{Math.min(pagination.offset + pagination.limit, pagination.total)} af {pagination.total}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.offset === 0}
                  onClick={() => {/* Previous page logic */}}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Forrige
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!pagination.hasMore}
                  onClick={() => {/* Next page logic */}}
                >
                  Næste
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}