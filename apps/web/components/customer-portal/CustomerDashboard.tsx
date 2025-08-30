'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { 
  FolderOpen,
  MessageCircle,
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  Camera,
  FileText,
  ArrowRight
} from 'lucide-react';

interface Project {
  id: string;
  name: string;
  status: string;
  startDate?: string;
  endDate?: string;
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
  }>;
}

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  actionUrl?: string;
  project?: {
    name: string;
  };
}

interface DashboardData {
  projects: Project[];
  notifications: Notification[];
  unreadMessages: number;
  totalProjects: number;
}

interface CustomerDashboardProps {
  onNavigate?: (section: string, projectId?: string) => void;
}

const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ onNavigate }) => {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const token = localStorage.getItem('customerToken');
        if (!token) {
          throw new Error('No authentication token found');
        }

        const response = await fetch('/api/customer-portal/dashboard', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to fetch dashboard data');
        }

        const data = await response.json();
        setDashboardData(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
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
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatStatus = (status: string) => {
    return status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'PROJECT_UPDATE':
        return <TrendingUp className="h-4 w-4" />;
      case 'MESSAGE_RECEIVED':
        return <MessageCircle className="h-4 w-4" />;
      case 'MILESTONE_COMPLETE':
        return <CheckCircle className="h-4 w-4" />;
      case 'DOCUMENT_READY':
        return <FileText className="h-4 w-4" />;
      case 'SCHEDULE_CHANGE':
        return <Calendar className="h-4 w-4" />;
      default:
        return <AlertCircle className="h-4 w-4" />;
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mb-6"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white p-6 rounded-lg shadow">
                <div className="h-4 bg-gray-200 rounded w-2/3 mb-2"></div>
                <div className="h-8 bg-gray-200 rounded w-1/3"></div>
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
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Dashboard</h3>
            <p className="text-gray-600 mb-4">{error}</p>
            <Button onClick={() => window.location.reload()}>
              Try Again
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!dashboardData) {
    return null;
  }

  const { projects, notifications, unreadMessages, totalProjects } = dashboardData;

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600 mt-1">Welcome back! Here's what's happening with your projects.</p>
      </div>

      {/* Overview cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Projects</p>
                <p className="text-3xl font-bold text-gray-900">{totalProjects}</p>
              </div>
              <FolderOpen className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Active Projects</p>
                <p className="text-3xl font-bold text-gray-900">
                  {projects.filter(p => p.status === 'IN_PROGRESS').length}
                </p>
              </div>
              <Clock className="h-8 w-8 text-yellow-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Unread Messages</p>
                <p className="text-3xl font-bold text-gray-900">{unreadMessages}</p>
              </div>
              <MessageCircle className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Completed</p>
                <p className="text-3xl font-bold text-gray-900">
                  {projects.filter(p => p.status === 'COMPLETED').length}
                </p>
              </div>
              <CheckCircle className="h-8 w-8 text-emerald-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Current projects */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Current Projects</CardTitle>
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => onNavigate?.('projects')}
              >
                View All <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              {projects.length === 0 ? (
                <div className="text-center py-8">
                  <FolderOpen className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">No Projects Yet</h3>
                  <p className="text-gray-600">You'll see your projects here once they're set up.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {projects.map((project) => (
                    <div
                      key={project.id}
                      className="border rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                      onClick={() => onNavigate?.('projects', project.id)}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-semibold text-gray-900">{project.name}</h3>
                        <Badge className={getStatusColor(project.status)}>
                          {formatStatus(project.status)}
                        </Badge>
                      </div>

                      {/* Progress overview */}
                      {project.milestones.length > 0 && (
                        <div className="mb-3">
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-gray-600">Overall Progress</span>
                            <span className="font-medium">
                              {Math.round(
                                project.milestones.reduce((sum, m) => sum + m.progressPercent, 0) / 
                                project.milestones.length
                              )}%
                            </span>
                          </div>
                          <Progress 
                            value={
                              project.milestones.reduce((sum, m) => sum + m.progressPercent, 0) / 
                              project.milestones.length
                            } 
                            className="h-2"
                          />
                        </div>
                      )}

                      {/* Recent update */}
                      {project.progressUpdates.length > 0 && (
                        <div className="text-sm text-gray-600">
                          <p className="font-medium mb-1">Latest Update:</p>
                          <p className="truncate">{project.progressUpdates[0].title}</p>
                          <p className="text-xs text-gray-500 mt-1">
                            {new Date(project.progressUpdates[0].createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      )}

                      {/* Unread messages indicator */}
                      {project.messages.filter(m => !m.isRead).length > 0 && (
                        <div className="flex items-center mt-2 text-sm text-blue-600">
                          <MessageCircle className="h-4 w-4 mr-1" />
                          {project.messages.filter(m => !m.isRead).length} new message(s)
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent notifications */}
        <div>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Recent Notifications</CardTitle>
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => onNavigate?.('notifications')}
              >
                View All <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              {notifications.length === 0 ? (
                <div className="text-center py-8">
                  <AlertCircle className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">No Notifications</h3>
                  <p className="text-gray-600 text-sm">You're all caught up!</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {notifications.map((notification) => (
                    <div
                      key={notification.id}
                      className={`flex items-start space-x-3 p-3 rounded-lg cursor-pointer transition-colors ${
                        !notification.isRead ? 'bg-blue-50 hover:bg-blue-100' : 'hover:bg-gray-50'
                      }`}
                      onClick={() => {
                        if (notification.actionUrl) {
                          // Handle navigation to specific URL
                        }
                      }}
                    >
                      <div className={`p-1 rounded-full ${
                        !notification.isRead ? 'text-blue-600' : 'text-gray-400'
                      }`}>
                        {getNotificationIcon(notification.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${
                          !notification.isRead ? 'text-gray-900' : 'text-gray-700'
                        }`}>
                          {notification.title}
                        </p>
                        <p className="text-sm text-gray-600 mt-1 line-clamp-2">
                          {notification.message}
                        </p>
                        {notification.project && (
                          <p className="text-xs text-gray-500 mt-1">
                            {notification.project.name}
                          </p>
                        )}
                        <p className="text-xs text-gray-500 mt-1">
                          {new Date(notification.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {!notification.isRead && (
                        <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0 mt-2"></div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Quick actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Button 
              variant="outline"
              className="p-6 h-auto flex flex-col items-center space-y-2"
              onClick={() => onNavigate?.('messages')}
            >
              <MessageCircle className="h-6 w-6" />
              <span>Send Message</span>
              {unreadMessages > 0 && (
                <Badge variant="destructive" className="text-xs">
                  {unreadMessages} unread
                </Badge>
              )}
            </Button>

            <Button 
              variant="outline"
              className="p-6 h-auto flex flex-col items-center space-y-2"
              onClick={() => onNavigate?.('projects')}
            >
              <Camera className="h-6 w-6" />
              <span>View Progress</span>
              <span className="text-xs text-gray-500">Photos & updates</span>
            </Button>

            <Button 
              variant="outline"
              className="p-6 h-auto flex flex-col items-center space-y-2"
              onClick={() => onNavigate?.('feedback')}
            >
              <FileText className="h-6 w-6" />
              <span>Give Feedback</span>
              <span className="text-xs text-gray-500">Share your experience</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default CustomerDashboard;