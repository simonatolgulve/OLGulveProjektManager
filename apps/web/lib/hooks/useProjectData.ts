import { useState, useEffect } from 'react';

// Types for API responses
interface ProjectSummary {
  project: {
    id: string;
    name: string;
    status: string;
    createdAt: string;
    lastUpdated: string;
  };
  stats: {
    floorPlanCount: number;
    totalArea: number;
    roomCount: number;
    roomsByType: Array<{
      type: string;
      count: number;
      totalArea: number;
    }>;
  };
  processing: {
    status: 'pending' | 'processing' | 'completed' | 'failed' | 'no_documents';
    confidence: number;
    documentsCompleted: number;
    documentsProcessing: number;
    documentsFailed: number;
    totalDocuments: number;
  };
  salesCase?: {
    stage: string;
    probability: number;
  } | null;
  latestEstimate?: {
    status: string;
    amount: number;
    createdAt: string;
  } | null;
}

interface LeadSummary {
  lead: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    company?: string;
    status: string;
    source?: string;
    createdAt: string;
    lastUpdated: string;
  };
  salesCase?: {
    id: string;
    caseNumber: string;
    title: string;
    stage: string;
    probability: number;
    expectedRevenue?: number;
  } | null;
  project?: {
    floorPlanCount: number;
    totalArea: number;
    roomCount: number;
    estimateCount: number;
  } | null;
  processing?: {
    status: 'pending' | 'processing' | 'completed' | 'failed' | 'no_documents';
    confidence: number;
    documentsCompleted: number;
    documentsProcessing: number;
    documentsFailed: number;
    totalDocuments: number;
  } | null;
  latestEstimate?: {
    status: string;
    amount: number;
    createdAt: string;
  } | null;
}

// Existing types
interface ProjectStats {
  documents: Record<string, number>;
  rooms: {
    byType: Array<{
      type: string;
      count: number;
      totalArea: number;
    }>;
    totalCount: number;
    totalArea: number;
  };
  project: {
    status: string;
    createdAt: string;
    daysSinceCreation: number;
  };
}

interface ProjectDetails {
  id: string;
  name: string;
  status: string;
  documents: Array<{
    id: string;
    filename: string;
    originalName: string;
    status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
    createdAt: string;
  }>;
  rooms: Array<{
    id: string;
    name: string;
    roomType: string;
    area: number;
  }>;
  _count: {
    documents: number;
    rooms: number;
    estimates: number;
  };
}

interface AIResult {
  documentId: string;
  projectId: string;
  status: string;
  processingStages: Record<string, any>;
  rooms: any[];
  objects: any[];
  summary: any;
  statistics: any;
  lowConfidenceItems: any[];
}

// Hook for fetching project statistics
export function useProjectStats(projectId: string | null) {
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) {
      setStats(null);
      return;
    }

    setLoading(true);
    setError(null);

    fetch(`/api/proxy/projects/${projectId}/stats`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Failed to fetch stats: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        setStats(data);
      })
      .catch(err => {
        console.error('Failed to fetch project stats:', err);
        setError(err.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [projectId]);

  return { stats, loading, error };
}

// Hook for fetching project details
export function useProjectDetails(projectId: string | null) {
  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) {
      setProject(null);
      return;
    }

    setLoading(true);
    setError(null);

    fetch(`/api/proxy/projects/${projectId}`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Failed to fetch project: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        setProject(data);
      })
      .catch(err => {
        console.error('Failed to fetch project details:', err);
        setError(err.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [projectId]);

  return { project, loading, error };
}

// Hook for fetching AI results for a document
export function useDocumentAI(documentId: string | null) {
  const [aiResult, setAiResult] = useState<AIResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!documentId) {
      setAiResult(null);
      return;
    }

    setLoading(true);
    setError(null);

    fetch(`/api/proxy/documents/${documentId}/ai-results`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Failed to fetch AI results: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        setAiResult(data);
      })
      .catch(err => {
        console.error('Failed to fetch AI results:', err);
        setError(err.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [documentId]);

  return { aiResult, loading, error };
}

// Utility function to calculate project summary from stats
export function calculateProjectSummary(stats: ProjectStats | null, project: ProjectDetails | null) {
  if (!stats && !project) {
    return {
      floorPlanCount: 0,
      totalArea: 0,
      roomCount: 0,
      status: 'Unknown',
      lastUpdated: null,
      documentsProcessing: 0,
      documentsCompleted: 0,
      documentsFailed: 0
    };
  }

  const documentsCompleted = stats?.documents?.completed || 0;
  const documentsProcessing = (stats?.documents?.processing || 0) + (stats?.documents?.pending || 0);
  const documentsFailed = stats?.documents?.failed || 0;
  const totalDocuments = project?._count?.documents || 0;

  return {
    floorPlanCount: totalDocuments,
    totalArea: stats?.rooms?.totalArea || 0,
    roomCount: stats?.rooms?.totalCount || 0,
    status: project?.status || 'Unknown',
    lastUpdated: project?.documents?.[0]?.createdAt || null,
    documentsProcessing,
    documentsCompleted,
    documentsFailed
  };
}

// Hook for fetching project summary
export function useProjectSummary(projectId: string | null) {
  const [summary, setSummary] = useState<ProjectSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) {
      setSummary(null);
      return;
    }

    setLoading(true);
    setError(null);

    fetch(`/api/proxy/projects/${projectId}/summary`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Failed to fetch project summary: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        setSummary(data);
      })
      .catch(err => {
        console.error('Failed to fetch project summary:', err);
        setError(err.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [projectId]);

  return { summary, loading, error };
}

// Hook for fetching lead summary
export function useLeadSummary(leadId: string | null) {
  const [summary, setSummary] = useState<LeadSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leadId) {
      setSummary(null);
      return;
    }

    setLoading(true);
    setError(null);

    fetch(`/api/proxy/leads/${leadId}/summary`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Failed to fetch lead summary: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        setSummary(data);
      })
      .catch(err => {
        console.error('Failed to fetch lead summary:', err);
        setError(err.message);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [leadId]);

  return { summary, loading, error };
}

// Generate AI insights based on processing results (updated)
export function generateAIInsightsFromSummary(summary: ProjectSummary | LeadSummary | null) {
  if (!summary) {
    return {
      message: 'No data available yet',
      type: 'info' as const,
      confidence: 0
    };
  }

  const processing = 'processing' in summary ? summary.processing : 
                    summary.project ? summary.processing : null;

  if (!processing) {
    return {
      message: 'Upload floor plans to start AI analysis',
      type: 'info' as const,
      confidence: 0
    };
  }

  switch (processing.status) {
    case 'no_documents':
      return {
        message: 'Upload floor plans to start AI analysis',
        type: 'info' as const,
        confidence: 0
      };
    
    case 'failed':
      return {
        message: `${processing.documentsFailed} document${processing.documentsFailed > 1 ? 's' : ''} failed AI processing - manual review needed`,
        type: 'error' as const,
        confidence: 0
      };
    
    case 'processing':
      return {
        message: `AI processing ${processing.documentsProcessing} document${processing.documentsProcessing > 1 ? 's' : ''}...`,
        type: 'info' as const,
        confidence: processing.confidence
      };
    
    case 'completed':
      if (processing.confidence < 70) {
        return {
          message: `AI analysis complete but with low confidence (${processing.confidence}%) - review recommended`,
          type: 'warning' as const,
          confidence: processing.confidence
        };
      } else {
        const stats = 'stats' in summary ? summary.stats : summary.project;
        const roomCount = stats?.roomCount || 0;
        return {
          message: `AI analysis complete - detected ${roomCount} room${roomCount !== 1 ? 's' : ''} with ${processing.confidence}% confidence`,
          type: 'success' as const,
          confidence: processing.confidence
        };
      }
    
    default:
      return {
        message: 'Initializing AI analysis...',
        type: 'info' as const,
        confidence: 0
      };
  }
}

// Generate AI insights based on processing results
export function generateAIInsights(aiResults: AIResult[], projectStats: ProjectStats | null) {
  if (!aiResults.length && !projectStats) {
    return {
      message: 'No AI analysis available yet',
      type: 'info' as const,
      confidence: 0
    };
  }

  // Check for recent processing activity
  const recentResults = aiResults.filter(result => {
    const stages = result.processingStages || {};
    const latestStage = Object.values(stages).sort((a: any, b: any) => 
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )[0] as any;
    
    if (latestStage) {
      const timeDiff = Date.now() - new Date(latestStage.timestamp).getTime();
      return timeDiff < 30 * 60 * 1000; // Last 30 minutes
    }
    return false;
  });

  if (recentResults.length > 0) {
    const latestResult = recentResults[0];
    
    // Check for specific insights
    if (latestResult.lowConfidenceItems?.length > 0) {
      return {
        message: `AI needs review: ${latestResult.lowConfidenceItems.length} items require manual verification`,
        type: 'warning' as const,
        confidence: 60
      };
    }

    if (latestResult.rooms?.length > 0) {
      const roomsWithLowConfidence = latestResult.rooms.filter((room: any) => 
        room.confidence && room.confidence < 0.8
      );
      
      if (roomsWithLowConfidence.length > 0) {
        return {
          message: `AI detected ${roomsWithLowConfidence.length} rooms with low confidence - review recommended`,
          type: 'warning' as const,
          confidence: 70
        };
      }
    }

    // Check processing status
    const stages = latestResult.processingStages || {};
    if (stages.complete) {
      return {
        message: 'AI analysis complete - all rooms and objects detected successfully',
        type: 'success' as const,
        confidence: 95
      };
    } else if (stages.rooms_detected) {
      return {
        message: 'AI room detection in progress - object detection next',
        type: 'info' as const,
        confidence: 75
      };
    } else if (stages.preprocessed) {
      return {
        message: 'AI preprocessing complete - room detection in progress',
        type: 'info' as const,
        confidence: 60
      };
    }
  }

  // Check document processing status from stats
  if (projectStats?.documents) {
    const { processing = 0, pending = 0, failed = 0, completed = 0 } = projectStats.documents;
    
    if (failed > 0) {
      return {
        message: `${failed} document${failed > 1 ? 's' : ''} failed AI processing - manual review needed`,
        type: 'error' as const,
        confidence: 0
      };
    }
    
    if (processing > 0 || pending > 0) {
      return {
        message: `AI processing ${processing + pending} document${(processing + pending) > 1 ? 's' : ''}...`,
        type: 'info' as const,
        confidence: 50
      };
    }
    
    if (completed > 0) {
      return {
        message: `${completed} document${completed > 1 ? 's' : ''} processed successfully`,
        type: 'success' as const,
        confidence: 90
      };
    }
  }

  return {
    message: 'Upload floor plans to start AI analysis',
    type: 'info' as const,
    confidence: 0
  };
}