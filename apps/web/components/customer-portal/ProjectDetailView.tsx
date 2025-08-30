'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { 
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  Camera,
  FileText,
  MessageCircle,
  Download,
  MapPin,
  User,
  ArrowLeft,
  Image,
  Play
} from 'lucide-react';

interface ProjectMilestone {
  id: string;
  name: string;
  description?: string;
  status: string;
  progressPercent: number;
  targetDate?: string;
  completedDate?: string;
}

interface ProgressUpdate {
  id: string;
  title: string;
  description: string;
  progressPercent: number;
  updateType: string;
  photos: string[];
  documents: string[];
  createdAt: string;
  createdBy: {
    name: string;
    email: string;
  };
}

interface ProjectDocument {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
}

interface ProjectMessage {
  id: string;
  subject?: string;
  content: string;
  messageType: string;
  priority: string;
  senderType: string;
  senderName: string;
  senderEmail: string;
  isRead: boolean;
  createdAt: string;
  replies?: ProjectMessage[];
}

interface ProjectDetails {
  id: string;
  name: string;
  description?: string;
  status: string;
  address?: string;
  city?: string;
  postalCode?: string;
  startDate?: string;
  endDate?: string;
  milestones: ProjectMilestone[];
  progressUpdates: ProgressUpdate[];
  documents: ProjectDocument[];
  messages: ProjectMessage[];
  permissions: {
    canViewProgress: boolean;
    canViewDocuments: boolean;
    canViewInvoices: boolean;
    canMessage: boolean;
    canSchedule: boolean;
  };
}

interface ProjectDetailViewProps {
  projectId: string;
  onBack: () => void;
  onNavigateToMessages?: (projectId: string) => void;
}

const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  projectId,
  onBack,
  onNavigateToMessages
}) => {
  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  useEffect(() => {
    const fetchProject = async () => {
      try {
        const token = localStorage.getItem('customerToken');
        if (!token) {
          throw new Error('No authentication token found');
        }

        const response = await fetch(`/api/customer-portal/projects/${projectId}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to fetch project details');
        }

        const data = await response.json();
        setProject(data);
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
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getMilestoneIcon = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'in_progress':
        return <Clock className="h-5 w-5 text-blue-500" />;
      case 'delayed':
        return <AlertCircle className="h-5 w-5 text-red-500" />;
      default:
        return <Clock className="h-5 w-5 text-gray-400" />;
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleDownloadDocument = async (documentId: string) => {
    try {
      const token = localStorage.getItem('customerToken');
      if (!token) return;

      const response = await fetch(`/api/customer-portal/documents/${documentId}/download`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        // Open download URL in new tab
        window.open(data.downloadUrl, '_blank');
      }
    } catch (error) {
      console.error('Error downloading document:', error);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-6 bg-gray-200 rounded w-32 mb-4"></div>
          <div className="h-8 bg-gray-200 rounded w-2/3 mb-6"></div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white p-6 rounded-lg shadow h-64"></div>
              <div className="bg-white p-6 rounded-lg shadow h-96"></div>
            </div>
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-lg shadow h-48"></div>
              <div className="bg-white p-6 rounded-lg shadow h-64"></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="text-center">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Project</h3>
            <p className="text-gray-600 mb-4">{error || 'Project not found'}</p>
            <div className="flex justify-center space-x-3">
              <Button variant="outline" onClick={onBack}>
                <ArrowLeft className="mr-2 h-4 w-4" />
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

  const overallProgress = project.milestones.length > 0 
    ? project.milestones.reduce((sum, m) => sum + m.progressPercent, 0) / project.milestones.length
    : 0;

  const unreadMessages = project.messages.filter(m => !m.isRead).length;

  return (
    <div className="space-y-6">
      {/* Back button */}
      <Button variant="ghost" onClick={onBack} className="mb-4">
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back to Projects
      </Button>

      {/* Project header */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">{project.name}</h1>
            {project.description && (
              <p className="text-gray-600">{project.description}</p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center space-y-2 sm:space-y-0 sm:space-x-4 mt-4 lg:mt-0">
            <Badge className={getStatusColor(project.status)}>
              {project.status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
            </Badge>
            {project.permissions.canMessage && (
              <Button 
                onClick={() => onNavigateToMessages?.(project.id)}
                className="relative"
              >
                <MessageCircle className="mr-2 h-4 w-4" />
                Messages
                {unreadMessages > 0 && (
                  <Badge variant="destructive" className="ml-2 text-xs">
                    {unreadMessages}
                  </Badge>
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Project details */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          {(project.address || project.city) && (
            <div className="flex items-center text-gray-600">
              <MapPin className="h-4 w-4 mr-2" />
              <span>
                {project.address && `${project.address}, `}
                {project.city} {project.postalCode}
              </span>
            </div>
          )}
          {project.startDate && (
            <div className="flex items-center text-gray-600">
              <Calendar className="h-4 w-4 mr-2" />
              <span>Started: {new Date(project.startDate).toLocaleDateString()}</span>
            </div>
          )}
          {project.endDate && (
            <div className="flex items-center text-gray-600">
              <Calendar className="h-4 w-4 mr-2" />
              <span>Expected: {new Date(project.endDate).toLocaleDateString()}</span>
            </div>
          )}
        </div>

        {/* Overall progress */}
        <div className="mt-6">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700">Overall Progress</span>
            <span className="text-sm font-medium text-gray-900">{Math.round(overallProgress)}%</span>
          </div>
          <Progress value={overallProgress} className="h-3" />
        </div>
      </div>

      {/* Main content */}
      <Tabs defaultValue="progress" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          {project.permissions.canViewProgress && (
            <TabsTrigger value="progress">Progress</TabsTrigger>
          )}
          <TabsTrigger value="milestones">Milestones</TabsTrigger>
          {project.permissions.canViewDocuments && (
            <TabsTrigger value="documents">Documents</TabsTrigger>
          )}
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>

        {/* Progress tab */}
        {project.permissions.canViewProgress && (
          <TabsContent value="progress" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Camera className="mr-2 h-5 w-5" />
                  Progress Updates
                </CardTitle>
              </CardHeader>
              <CardContent>
                {project.progressUpdates.length === 0 ? (
                  <div className="text-center py-8">
                    <Camera className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">No Updates Yet</h3>
                    <p className="text-gray-600">Progress updates will appear here as work begins.</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {project.progressUpdates.map((update) => (
                      <div key={update.id} className="border-l-4 border-blue-500 pl-6 pb-6">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-semibold text-gray-900">{update.title}</h3>
                          <Badge variant="outline">
                            {update.progressPercent}% Complete
                          </Badge>
                        </div>
                        <p className="text-gray-600 mb-3">{update.description}</p>

                        {/* Photos */}
                        {update.photos.length > 0 && (
                          <div className="mb-3">
                            <p className="text-sm font-medium text-gray-700 mb-2">Photos:</p>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                              {update.photos.map((photo, index) => (
                                <div 
                                  key={index}
                                  className="relative group cursor-pointer"
                                  onClick={() => setSelectedImage(photo)}
                                >
                                  <img
                                    src={photo}
                                    alt={`Progress photo ${index + 1}`}
                                    className="w-full h-24 object-cover rounded-lg"
                                  />
                                  <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-50 transition-opacity rounded-lg flex items-center justify-center">
                                    <Image className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between text-sm text-gray-500">
                          <div className="flex items-center">
                            <User className="h-4 w-4 mr-1" />
                            {update.createdBy.name}
                          </div>
                          <span>{new Date(update.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Milestones tab */}
        <TabsContent value="milestones" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <CheckCircle className="mr-2 h-5 w-5" />
                Project Milestones
              </CardTitle>
            </CardHeader>
            <CardContent>
              {project.milestones.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">No Milestones Set</h3>
                  <p className="text-gray-600">Milestones will be defined as the project progresses.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {project.milestones.map((milestone, index) => (
                    <div
                      key={milestone.id}
                      className="flex items-start space-x-4 p-4 border rounded-lg"
                    >
                      <div className="flex-shrink-0">
                        {getMilestoneIcon(milestone.status)}
                      </div>
                      <div className="flex-grow">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-semibold text-gray-900">{milestone.name}</h3>
                          <Badge className={getStatusColor(milestone.status)}>
                            {milestone.status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                          </Badge>
                        </div>
                        {milestone.description && (
                          <p className="text-gray-600 mb-3">{milestone.description}</p>
                        )}
                        
                        {/* Progress bar */}
                        <div className="mb-3">
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-gray-600">Progress</span>
                            <span className="font-medium">{milestone.progressPercent}%</span>
                          </div>
                          <Progress value={milestone.progressPercent} className="h-2" />
                        </div>

                        <div className="flex items-center justify-between text-sm text-gray-500">
                          {milestone.targetDate && (
                            <div className="flex items-center">
                              <Calendar className="h-4 w-4 mr-1" />
                              Target: {new Date(milestone.targetDate).toLocaleDateString()}
                            </div>
                          )}
                          {milestone.completedDate && (
                            <div className="flex items-center">
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Completed: {new Date(milestone.completedDate).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Documents tab */}
        {project.permissions.canViewDocuments && (
          <TabsContent value="documents" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <FileText className="mr-2 h-5 w-5" />
                  Project Documents
                </CardTitle>
              </CardHeader>
              <CardContent>
                {project.documents.length === 0 ? (
                  <div className="text-center py-8">
                    <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">No Documents Yet</h3>
                    <p className="text-gray-600">Project documents will appear here when available.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {project.documents.map((document) => (
                      <div
                        key={document.id}
                        className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50"
                      >
                        <div className="flex items-center space-x-3">
                          <FileText className="h-5 w-5 text-gray-400" />
                          <div>
                            <p className="font-medium text-gray-900">{document.originalName}</p>
                            <p className="text-sm text-gray-500">
                              {formatFileSize(document.fileSize)} • 
                              {new Date(document.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadDocument(document.id)}
                        >
                          <Download className="h-4 w-4 mr-1" />
                          Download
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Timeline tab */}
        <TabsContent value="timeline" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Clock className="mr-2 h-5 w-5" />
                Project Timeline
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Combine and sort milestones and progress updates */}
                {[
                  ...project.milestones.map(m => ({ ...m, type: 'milestone' })),
                  ...project.progressUpdates.map(u => ({ ...u, type: 'update' }))
                ]
                  .sort((a, b) => new Date(b.createdAt || b.targetDate || 0).getTime() - new Date(a.createdAt || a.targetDate || 0).getTime())
                  .map((item, index) => (
                    <div key={`${item.type}-${item.id}`} className="flex items-start space-x-4">
                      <div className="flex flex-col items-center">
                        <div className={`p-2 rounded-full ${
                          item.type === 'milestone' ? 'bg-blue-100' : 'bg-green-100'
                        }`}>
                          {item.type === 'milestone' ? 
                            <CheckCircle className="h-4 w-4 text-blue-600" /> :
                            <Camera className="h-4 w-4 text-green-600" />
                          }
                        </div>
                        {index < project.milestones.length + project.progressUpdates.length - 1 && (
                          <div className="w-px h-12 bg-gray-200 mt-2"></div>
                        )}
                      </div>
                      <div className="flex-grow pb-6">
                        <h3 className="font-semibold text-gray-900">
                          {item.type === 'milestone' ? item.name : item.title}
                        </h3>
                        <p className="text-gray-600 mt-1">
                          {item.type === 'milestone' ? item.description : item.description}
                        </p>
                        <p className="text-sm text-gray-500 mt-2">
                          {item.type === 'milestone' 
                            ? (item.targetDate ? `Target: ${new Date(item.targetDate).toLocaleDateString()}` : '')
                            : new Date(item.createdAt).toLocaleDateString()
                          }
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Image modal */}
      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-4xl max-h-full">
            <img
              src={selectedImage}
              alt="Progress photo"
              className="max-w-full max-h-full object-contain rounded-lg"
            />
            <Button
              variant="secondary"
              className="absolute top-4 right-4"
              onClick={() => setSelectedImage(null)}
            >
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectDetailView;