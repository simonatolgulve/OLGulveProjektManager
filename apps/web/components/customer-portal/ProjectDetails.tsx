'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { 
  ArrowLeft,
  Calendar,
  DollarSign,
  Clock,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  MessageCircle,
  FileText,
  Download,
  Eye,
  Camera,
  MapPin,
  User,
  Phone,
  Mail,
  ExternalLink
} from 'lucide-react';

interface ProjectFinancial {
  totalBudget: number;
  spent: number;
  remaining: number;
  invoiced: number;
  pendingInvoice: number;
  currency: string;
  breakdown: Array<{
    category: string;
    budgeted: number;
    spent: number;
    remaining: number;
  }>;
}

interface ProjectMilestone {
  id: string;
  name: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'delayed';
  progressPercent: number;
  targetDate?: string;
  actualDate?: string;
  dependencies?: string[];
}

interface ProjectUpdate {
  id: string;
  title: string;
  description: string;
  progressPercent: number;
  createdAt: string;
  photos: Array<{
    id: string;
    url: string;
    thumbnail: string;
    caption?: string;
  }>;
  milestoneIds?: string[];
}

interface ProjectDocument {
  id: string;
  name: string;
  type: string;
  category: string;
  size: number;
  createdAt: string;
  downloadUrl?: string;
  previewUrl?: string;
  description?: string;
}

interface ProjectContact {
  id: string;
  name: string;
  role: string;
  email?: string;
  phone?: string;
  company?: string;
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
  address?: string;
  contacts: ProjectContact[];
  milestones: ProjectMilestone[];
  progressUpdates: ProjectUpdate[];
  documents: ProjectDocument[];
  financial?: ProjectFinancial;
}

interface ProjectDetailsProps {
  projectId: string;
  onBack?: () => void;
  onOpenMessages?: () => void;
}

const ProjectDetails: React.FC<ProjectDetailsProps> = ({
  projectId,
  onBack,
  onOpenMessages
}) => {
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState<number | null>(null);

  useEffect(() => {
    const fetchProject = async () => {
      try {
        const token = localStorage.getItem('customerToken');
        if (!token) {
          throw new Error('No authentication token found');
        }

        const response = await fetch(`/api/proxy/customer-portal/projects/${projectId}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to fetch project details');
        }

        const data = await response.json();
        setProject(data.project);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchProject();
  }, [projectId]);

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

  const getMilestoneStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
        return 'text-green-600 bg-green-100';
      case 'in_progress':
        return 'text-blue-600 bg-blue-100';
      case 'pending':
        return 'text-gray-600 bg-gray-100';
      case 'delayed':
        return 'text-red-600 bg-red-100';
      default:
        return 'text-gray-600 bg-gray-100';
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
    return new Date(dateString).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const formatFileSize = (bytes: number) => {
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if (bytes === 0) return '0 Byte';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
  };

  const handleDownloadDocument = async (document: ProjectDocument) => {
    if (document.downloadUrl) {
      window.open(document.downloadUrl, '_blank');
    } else {
      // Generate download URL if not available
      try {
        const token = localStorage.getItem('customerToken');
        const response = await fetch(`/api/proxy/customer-portal/documents/${document.id}/download`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (response.ok) {
          const blob = await response.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = document.name;
          a.click();
          window.URL.revokeObjectURL(url);
        }
      } catch (err) {
        console.error('Failed to download document:', err);
      }
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-6 bg-gray-200 rounded w-32 mb-4"></div>
          <div className="h-8 bg-gray-200 rounded w-1/2 mb-6"></div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <div className="bg-white p-6 rounded-lg shadow">
                <div className="h-6 bg-gray-200 rounded w-1/3 mb-4"></div>
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-4 bg-gray-200 rounded"></div>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <div className="bg-white p-6 rounded-lg shadow">
                <div className="h-6 bg-gray-200 rounded w-1/2 mb-4"></div>
                <div className="space-y-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-4 bg-gray-200 rounded"></div>
                  ))}
                </div>
              </div>
            </div>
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
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Project</h3>
            <p className="text-gray-600 mb-4">{error}</p>
            <div className="flex justify-center gap-2">
              <Button onClick={onBack} variant="outline">
                Go Back
              </Button>
              <Button onClick={() => window.location.reload()}>
                Try Again
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!project) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={onBack} className="p-2">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-3xl font-bold text-gray-900">{project.name}</h1>
          {project.description && (
            <p className="text-gray-600 mt-1">{project.description}</p>
          )}
        </div>
        <Badge className={getStatusColor(project.status)}>
          {formatStatus(project.status)}
        </Badge>
      </div>

      {/* Project overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Project Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Progress */}
                <div>
                  <div className="flex justify-between mb-2">
                    <span className="text-sm font-medium text-gray-600">Overall Progress</span>
                    <span className="text-sm font-medium">{project.progressPercent}%</span>
                  </div>
                  <Progress value={project.progressPercent} className="h-3" />
                </div>

                {/* Project details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {project.startDate && (
                    <div className="flex items-center text-sm">
                      <Calendar className="h-4 w-4 text-gray-400 mr-2" />
                      <div>
                        <p className="font-medium text-gray-900">Start Date</p>
                        <p className="text-gray-600">{formatDate(project.startDate)}</p>
                      </div>
                    </div>
                  )}

                  {project.estimatedEndDate && (
                    <div className="flex items-center text-sm">
                      <Clock className="h-4 w-4 text-gray-400 mr-2" />
                      <div>
                        <p className="font-medium text-gray-900">Expected Completion</p>
                        <p className="text-gray-600">{formatDate(project.estimatedEndDate)}</p>
                      </div>
                    </div>
                  )}

                  {project.address && (
                    <div className="flex items-center text-sm sm:col-span-2">
                      <MapPin className="h-4 w-4 text-gray-400 mr-2" />
                      <div>
                        <p className="font-medium text-gray-900">Location</p>
                        <p className="text-gray-600">{project.address}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Quick actions */}
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button 
                onClick={onOpenMessages}
                className="w-full justify-start"
              >
                <MessageCircle className="h-4 w-4 mr-2" />
                Send Message
              </Button>
              <Button 
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  const element = document.getElementById('documents-tab');
                  element?.click();
                }}
              >
                <FileText className="h-4 w-4 mr-2" />
                View Documents
              </Button>
            </CardContent>
          </Card>

          {/* Project contacts */}
          {project.contacts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Project Team</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {project.contacts.map((contact) => (
                    <div key={contact.id} className="flex items-start space-x-3">
                      <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                        <User className="h-4 w-4 text-blue-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900">{contact.name}</p>
                        <p className="text-sm text-gray-500">{contact.role}</p>
                        {contact.company && (
                          <p className="text-xs text-gray-500">{contact.company}</p>
                        )}
                        <div className="flex gap-2 mt-1">
                          {contact.email && (
                            <a 
                              href={`mailto:${contact.email}`}
                              className="text-xs text-blue-600 hover:text-blue-800"
                            >
                              <Mail className="h-3 w-3 inline mr-1" />
                              Email
                            </a>
                          )}
                          {contact.phone && (
                            <a 
                              href={`tel:${contact.phone}`}
                              className="text-xs text-blue-600 hover:text-blue-800"
                            >
                              <Phone className="h-3 w-3 inline mr-1" />
                              Call
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Financial summary */}
          {project.financial && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <DollarSign className="h-4 w-4 mr-2" />
                  Financial Summary
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Total Budget</span>
                    <span className="text-sm font-medium">
                      {formatCurrency(project.financial.totalBudget, project.financial.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Spent</span>
                    <span className="text-sm font-medium">
                      {formatCurrency(project.financial.spent, project.financial.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Remaining</span>
                    <span className="text-sm font-medium text-green-600">
                      {formatCurrency(project.financial.remaining, project.financial.currency)}
                    </span>
                  </div>
                  <hr />
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Invoiced</span>
                    <span className="text-sm font-medium">
                      {formatCurrency(project.financial.invoiced, project.financial.currency)}
                    </span>
                  </div>
                  {project.financial.pendingInvoice > 0 && (
                    <div className="flex justify-between">
                      <span className="text-sm text-gray-600">Pending Invoice</span>
                      <span className="text-sm font-medium text-orange-600">
                        {formatCurrency(project.financial.pendingInvoice, project.financial.currency)}
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Detailed tabs */}
      <Tabs defaultValue="timeline" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="milestones">Milestones</TabsTrigger>
          <TabsTrigger value="documents" id="documents-tab">Documents</TabsTrigger>
          <TabsTrigger value="financial">Financial</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Project Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              {project.progressUpdates.length === 0 ? (
                <div className="text-center py-8">
                  <TrendingUp className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-600">No progress updates yet</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {project.progressUpdates.map((update, index) => (
                    <div key={update.id} className="flex space-x-4">
                      <div className="flex flex-col items-center">
                        <div className={`w-3 h-3 rounded-full ${
                          index === 0 ? 'bg-blue-500' : 'bg-gray-300'
                        }`} />
                        {index < project.progressUpdates.length - 1 && (
                          <div className="w-px h-12 bg-gray-200 mt-2" />
                        )}
                      </div>
                      <div className="flex-1 pb-8">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-semibold text-gray-900">{update.title}</h3>
                          <span className="text-sm text-gray-500">
                            {formatDate(update.createdAt)}
                          </span>
                        </div>
                        <p className="text-gray-600 mb-3">{update.description}</p>
                        
                        {/* Progress indicator */}
                        <div className="mb-3">
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-gray-600">Progress at this point</span>
                            <span className="font-medium">{update.progressPercent}%</span>
                          </div>
                          <Progress value={update.progressPercent} className="h-2" />
                        </div>

                        {/* Photos */}
                        {update.photos.length > 0 && (
                          <div>
                            <p className="text-sm font-medium text-gray-900 mb-2">
                              Photos ({update.photos.length})
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                              {update.photos.map((photo, photoIndex) => (
                                <div
                                  key={photo.id}
                                  className="relative group cursor-pointer"
                                  onClick={() => setActivePhotoIndex(photoIndex)}
                                >
                                  <img
                                    src={photo.thumbnail}
                                    alt={photo.caption || 'Project photo'}
                                    className="w-full h-20 object-cover rounded-lg"
                                  />
                                  <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition-all rounded-lg flex items-center justify-center">
                                    <Camera className="h-4 w-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="milestones" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Project Milestones</CardTitle>
            </CardHeader>
            <CardContent>
              {project.milestones.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-600">No milestones defined</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {project.milestones.map((milestone) => (
                    <div key={milestone.id} className="border rounded-lg p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-semibold text-gray-900">{milestone.name}</h3>
                        <Badge className={getMilestoneStatusColor(milestone.status)}>
                          {formatStatus(milestone.status)}
                        </Badge>
                      </div>
                      
                      {milestone.description && (
                        <p className="text-gray-600 mb-3">{milestone.description}</p>
                      )}

                      <div className="mb-3">
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-gray-600">Progress</span>
                          <span className="font-medium">{milestone.progressPercent}%</span>
                        </div>
                        <Progress value={milestone.progressPercent} className="h-2" />
                      </div>

                      <div className="flex items-center justify-between text-sm text-gray-600">
                        <div className="flex items-center">
                          <Calendar className="h-4 w-4 mr-1" />
                          {milestone.targetDate ? (
                            <span>Target: {formatDate(milestone.targetDate)}</span>
                          ) : (
                            <span>No target date</span>
                          )}
                        </div>
                        {milestone.actualDate && (
                          <div className="flex items-center">
                            <CheckCircle className="h-4 w-4 mr-1" />
                            <span>Completed: {formatDate(milestone.actualDate)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Project Documents</CardTitle>
            </CardHeader>
            <CardContent>
              {project.documents.length === 0 ? (
                <div className="text-center py-8">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-600">No documents available</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {project.documents.map((document) => (
                    <div key={document.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50">
                      <div className="flex items-center space-x-3">
                        <FileText className="h-5 w-5 text-gray-400" />
                        <div>
                          <p className="font-medium text-gray-900">{document.name}</p>
                          <p className="text-sm text-gray-500">
                            {document.category} • {formatFileSize(document.size)} • {formatDate(document.createdAt)}
                          </p>
                          {document.description && (
                            <p className="text-sm text-gray-600 mt-1">{document.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        {document.previewUrl && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => window.open(document.previewUrl, '_blank')}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDownloadDocument(document)}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="financial" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Financial Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              {!project.financial ? (
                <div className="text-center py-8">
                  <DollarSign className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-600">No financial information available</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Overall financial summary */}
                  <div className="grid grid-cols-2 gap-4">
                    <Card className="bg-blue-50">
                      <CardContent className="p-4">
                        <p className="text-sm text-blue-600 font-medium">Total Budget</p>
                        <p className="text-2xl font-bold text-blue-900">
                          {formatCurrency(project.financial.totalBudget, project.financial.currency)}
                        </p>
                      </CardContent>
                    </Card>
                    <Card className="bg-green-50">
                      <CardContent className="p-4">
                        <p className="text-sm text-green-600 font-medium">Remaining</p>
                        <p className="text-2xl font-bold text-green-900">
                          {formatCurrency(project.financial.remaining, project.financial.currency)}
                        </p>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Category breakdown */}
                  {project.financial.breakdown && project.financial.breakdown.length > 0 && (
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-3">Budget by Category</h3>
                      <div className="space-y-3">
                        {project.financial.breakdown.map((category, index) => (
                          <div key={index} className="border rounded-lg p-4">
                            <div className="flex justify-between items-center mb-2">
                              <h4 className="font-medium text-gray-900">{category.category}</h4>
                              <span className="text-sm text-gray-600">
                                {Math.round((category.spent / category.budgeted) * 100)}% used
                              </span>
                            </div>
                            <div className="mb-2">
                              <Progress 
                                value={(category.spent / category.budgeted) * 100} 
                                className="h-2" 
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-4 text-sm">
                              <div>
                                <p className="text-gray-600">Budgeted</p>
                                <p className="font-medium">
                                  {formatCurrency(category.budgeted, project.financial.currency)}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-600">Spent</p>
                                <p className="font-medium">
                                  {formatCurrency(category.spent, project.financial.currency)}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-600">Remaining</p>
                                <p className="font-medium text-green-600">
                                  {formatCurrency(category.remaining, project.financial.currency)}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Photo modal */}
      {activePhotoIndex !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-75 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-4xl max-h-full overflow-hidden">
            <div className="p-4 flex justify-between items-center border-b">
              <h3 className="font-semibold">Project Photos</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActivePhotoIndex(null)}
              >
                ✕
              </Button>
            </div>
            <div className="p-4">
              {/* Photo navigation and display would go here */}
              <p className="text-center text-gray-600">Photo viewer implementation</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectDetails;