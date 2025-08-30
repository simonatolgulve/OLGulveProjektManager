'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { Input } from '../ui/input';
import { 
  Search,
  Calendar,
  DollarSign,
  Clock,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  MessageCircle,
  FileText,
  Eye,
  Filter
} from 'lucide-react';

interface ProjectFinancial {
  totalBudget: number;
  spent: number;
  remaining: number;
  invoiced: number;
  currency: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
  startDate?: string;
  endDate?: string;
  estimatedEndDate?: string;
  progressPercent: number;
  milestones: Array<{
    id: string;
    name: string;
    status: string;
    progressPercent: number;
    targetDate?: string;
  }>;
  progressUpdates: Array<{
    id: string;
    title: string;
    description: string;
    progressPercent: number;
    createdAt: string;
    photos: string[];
  }>;
  messages: Array<{
    id: string;
    content: string;
    isRead: boolean;
    createdAt: string;
  }>;
  documents: Array<{
    id: string;
    name: string;
    type: string;
    createdAt: string;
    downloadUrl?: string;
  }>;
  financial?: ProjectFinancial;
}

interface ProjectListProps {
  onProjectSelect?: (projectId: string) => void;
  onViewDetails?: (projectId: string) => void;
}

const ProjectList: React.FC<ProjectListProps> = ({
  onProjectSelect,
  onViewDetails
}) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const token = localStorage.getItem('customerToken');
        if (!token) {
          throw new Error('No authentication token found');
        }

        const response = await fetch('/api/proxy/customer-portal/projects', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to fetch projects');
        }

        const data = await response.json();
        setProjects(data.projects || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchProjects();
  }, []);

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'in_progress':
        return 'bg-blue-100 text-blue-800';
      case 'planning':
        return 'bg-yellow-100 text-yellow-800';
      case 'delayed':
        return 'bg-red-100 text-red-800';
      case 'on_hold':
        return 'bg-orange-100 text-orange-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatStatus = (status: string) => {
    return status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const formatCurrency = (amount: number, currency: string = 'DKK') => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 0
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK');
  };

  const getUnreadMessageCount = (messages: Project['messages']) => {
    return messages.filter(m => !m.isRead).length;
  };

  const filteredProjects = projects
    .filter(project => {
      const matchesSearch = project.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                           project.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === 'all' || project.status.toLowerCase() === statusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'status':
          return a.status.localeCompare(b.status);
        case 'progress':
          return b.progressPercent - a.progressPercent;
        case 'startDate':
          if (!a.startDate || !b.startDate) return 0;
          return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
        default:
          return 0;
      }
    });

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
          <div className="grid gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white p-6 rounded-lg shadow">
                <div className="h-6 bg-gray-200 rounded w-3/4 mb-4"></div>
                <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-1/3"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="text-center">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Projects</h3>
            <p className="text-gray-600 mb-4">{error}</p>
            <Button onClick={() => window.location.reload()}>
              Try Again
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">My Projects</h1>
          <p className="text-gray-600 mt-1">
            Track progress and stay updated on your projects
          </p>
        </div>
        <div className="text-sm text-gray-500">
          {filteredProjects.length} of {projects.length} projects
        </div>
      </div>

      {/* Filters and search */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
          <Input
            placeholder="Search projects..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Status</option>
            <option value="planning">Planning</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
            <option value="delayed">Delayed</option>
          </select>
          
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="name">Sort by Name</option>
            <option value="status">Sort by Status</option>
            <option value="progress">Sort by Progress</option>
            <option value="startDate">Sort by Start Date</option>
          </select>
        </div>
      </div>

      {/* Projects grid */}
      {filteredProjects.length === 0 ? (
        <Card>
          <CardContent className="p-12">
            <div className="text-center">
              <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                {searchQuery || statusFilter !== 'all' ? 'No Projects Found' : 'No Projects Yet'}
              </h3>
              <p className="text-gray-600">
                {searchQuery || statusFilter !== 'all'
                  ? 'Try adjusting your search or filters'
                  : 'You\'ll see your projects here once they\'re set up.'}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6">
          {filteredProjects.map((project) => {
            const unreadMessages = getUnreadMessageCount(project.messages);
            const latestUpdate = project.progressUpdates[0];
            
            return (
              <Card 
                key={project.id} 
                className="hover:shadow-lg transition-shadow cursor-pointer"
                onClick={() => onProjectSelect?.(project.id)}
              >
                <CardContent className="p-6">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    {/* Main project info */}
                    <div className="flex-1">
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <h3 className="text-xl font-semibold text-gray-900 mb-1">
                            {project.name}
                          </h3>
                          {project.description && (
                            <p className="text-gray-600 text-sm mb-2">
                              {project.description}
                            </p>
                          )}
                        </div>
                        <Badge className={getStatusColor(project.status)}>
                          {formatStatus(project.status)}
                        </Badge>
                      </div>

                      {/* Progress bar */}
                      <div className="mb-4">
                        <div className="flex justify-between text-sm mb-2">
                          <span className="text-gray-600">Progress</span>
                          <span className="font-medium">{project.progressPercent}%</span>
                        </div>
                        <Progress value={project.progressPercent} className="h-2" />
                      </div>

                      {/* Project stats */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                        {project.startDate && (
                          <div className="flex items-center text-sm text-gray-600">
                            <Calendar className="h-4 w-4 mr-2" />
                            <div>
                              <p className="font-medium">Started</p>
                              <p>{formatDate(project.startDate)}</p>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center text-sm text-gray-600">
                          <CheckCircle className="h-4 w-4 mr-2" />
                          <div>
                            <p className="font-medium">Milestones</p>
                            <p>{project.milestones.filter(m => m.status === 'completed').length} / {project.milestones.length}</p>
                          </div>
                        </div>

                        <div className="flex items-center text-sm text-gray-600">
                          <FileText className="h-4 w-4 mr-2" />
                          <div>
                            <p className="font-medium">Documents</p>
                            <p>{project.documents.length}</p>
                          </div>
                        </div>

                        {unreadMessages > 0 && (
                          <div className="flex items-center text-sm text-blue-600">
                            <MessageCircle className="h-4 w-4 mr-2" />
                            <div>
                              <p className="font-medium">Messages</p>
                              <p>{unreadMessages} unread</p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Financial summary (if available) */}
                    {project.financial && (
                      <div className="lg:ml-6 lg:w-64">
                        <Card className="bg-gray-50">
                          <CardContent className="p-4">
                            <h4 className="font-medium text-gray-900 mb-3 flex items-center">
                              <DollarSign className="h-4 w-4 mr-1" />
                              Financial Summary
                            </h4>
                            <div className="space-y-2 text-sm">
                              <div className="flex justify-between">
                                <span className="text-gray-600">Total Budget</span>
                                <span className="font-medium">
                                  {formatCurrency(project.financial.totalBudget, project.financial.currency)}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-600">Spent</span>
                                <span className="font-medium">
                                  {formatCurrency(project.financial.spent, project.financial.currency)}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-600">Remaining</span>
                                <span className="font-medium text-green-600">
                                  {formatCurrency(project.financial.remaining, project.financial.currency)}
                                </span>
                              </div>
                              <div className="pt-2 border-t">
                                <div className="flex justify-between">
                                  <span className="text-gray-600">Invoiced</span>
                                  <span className="font-medium">
                                    {formatCurrency(project.financial.invoiced, project.financial.currency)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </div>
                    )}
                  </div>

                  {/* Latest update */}
                  {latestUpdate && (
                    <div className="mt-4 pt-4 border-t">
                      <div className="flex items-start space-x-3">
                        <TrendingUp className="h-4 w-4 text-blue-500 mt-0.5" />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-900">
                            Latest Update: {latestUpdate.title}
                          </p>
                          <p className="text-sm text-gray-600 mt-1 line-clamp-2">
                            {latestUpdate.description}
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <p className="text-xs text-gray-500">
                              {formatDate(latestUpdate.createdAt)}
                            </p>
                            {latestUpdate.photos.length > 0 && (
                              <p className="text-xs text-gray-500">
                                {latestUpdate.photos.length} photo{latestUpdate.photos.length !== 1 ? 's' : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="mt-4 pt-4 border-t">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="default"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDetails?.(project.id);
                        }}
                      >
                        <Eye className="h-4 w-4 mr-1" />
                        View Details
                      </Button>
                      
                      {unreadMessages > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onProjectSelect?.(project.id);
                          }}
                        >
                          <MessageCircle className="h-4 w-4 mr-1" />
                          Messages ({unreadMessages})
                        </Button>
                      )}
                      
                      {project.documents.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewDetails?.(project.id);
                          }}
                        >
                          <FileText className="h-4 w-4 mr-1" />
                          Documents ({project.documents.length})
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ProjectList;