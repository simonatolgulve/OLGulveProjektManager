'use client';

import React, { useState, useEffect } from 'react';
import { Card, ProgressBar, Badge, Alert, Button, Collapse } from 'react-bootstrap';
import { useWebSocket } from '@/lib/hooks/useWebSocket';

interface ProcessingJob {
  id: string;
  documentId: string;
  documentName: string;
  stage: string;
  progress: number;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  startTime: Date;
  endTime?: Date;
  error?: string;
  estimatedTimeRemaining?: number;
}

interface ProcessingStatusDashboardProps {
  projectId?: string;
  leadId?: string;
  onStatusChange?: (status: 'idle' | 'processing' | 'completed' | 'error') => void;
}

const STAGE_LABELS = {
  'received': 'Received',
  'preprocessing': 'Preprocessing',
  'segmentation': 'AI Segmentation',
  'ocr': 'Text Recognition',
  'measurement': 'Measurements',
  'validation': 'Validation',
  'completed': 'Completed',
  'failed': 'Failed'
};

export function ProcessingStatusDashboard({ 
  projectId, 
  leadId, 
  onStatusChange 
}: ProcessingStatusDashboardProps) {
  const [processingJobs, setProcessingJobs] = useState<ProcessingJob[]>([]);
  const [showDetails, setShowDetails] = useState(false);
  const [overallStatus, setOverallStatus] = useState<'idle' | 'processing' | 'completed' | 'error'>('idle');
  
  const caseId = projectId || leadId;

  // WebSocket connection for real-time updates
  const { connected } = useWebSocket({
    onMessage: handleWebSocketMessage,
    topics: ['processing.progress', 'processing.complete', 'processing.failed', 'processing.started']
  });

  function handleWebSocketMessage(message: any) {
    switch (message.type) {
      case 'processing.started':
        handleProcessingStarted(message.data);
        break;
      case 'processing.progress':
        handleProcessingProgress(message.data);
        break;
      case 'processing.complete':
        handleProcessingComplete(message.data);
        break;
      case 'processing.failed':
        handleProcessingFailed(message.data);
        break;
    }
  }

  const handleProcessingStarted = (data: any) => {
    const newJob: ProcessingJob = {
      id: data.jobId || data.documentId,
      documentId: data.documentId,
      documentName: data.documentName || data.originalName || 'Unknown Document',
      stage: 'received',
      progress: 0,
      status: 'PROCESSING',
      startTime: new Date()
    };

    setProcessingJobs(prev => {
      const existing = prev.find(job => job.documentId === data.documentId);
      if (existing) {
        return prev.map(job => job.documentId === data.documentId ? newJob : job);
      }
      return [...prev, newJob];
    });
  };

  const handleProcessingProgress = (data: any) => {
    setProcessingJobs(prev => prev.map(job => 
      job.documentId === data.documentId 
        ? { 
            ...job, 
            stage: data.stage,
            progress: data.progress,
            estimatedTimeRemaining: data.estimatedTimeRemaining
          }
        : job
    ));
  };

  const handleProcessingComplete = (data: any) => {
    setProcessingJobs(prev => prev.map(job => 
      job.documentId === data.documentId 
        ? { 
            ...job, 
            stage: 'completed',
            progress: 100,
            status: 'COMPLETED',
            endTime: new Date()
          }
        : job
    ));

    // Auto-remove completed jobs after a delay
    setTimeout(() => {
      setProcessingJobs(prev => prev.filter(job => 
        job.documentId !== data.documentId || job.status !== 'COMPLETED'
      ));
    }, 10000); // Remove after 10 seconds
  };

  const handleProcessingFailed = (data: any) => {
    setProcessingJobs(prev => prev.map(job => 
      job.documentId === data.documentId 
        ? { 
            ...job, 
            stage: 'failed',
            progress: 0,
            status: 'FAILED',
            endTime: new Date(),
            error: data.error || 'Processing failed'
          }
        : job
    ));
  };

  // Update overall status based on jobs
  useEffect(() => {
    const activeJobs = processingJobs.filter(job => job.status === 'PROCESSING');
    const failedJobs = processingJobs.filter(job => job.status === 'FAILED');
    
    let newStatus: 'idle' | 'processing' | 'completed' | 'error' = 'idle';
    
    if (activeJobs.length > 0) {
      newStatus = 'processing';
    } else if (failedJobs.length > 0) {
      newStatus = 'error';
    } else if (processingJobs.length > 0) {
      newStatus = 'completed';
    }
    
    if (newStatus !== overallStatus) {
      setOverallStatus(newStatus);
      onStatusChange?.(newStatus);
    }
  }, [processingJobs, overallStatus, onStatusChange]);

  const activeJobs = processingJobs.filter(job => job.status === 'PROCESSING');
  const completedJobs = processingJobs.filter(job => job.status === 'COMPLETED');
  const failedJobs = processingJobs.filter(job => job.status === 'FAILED');

  const formatDuration = (startTime: Date, endTime?: Date) => {
    const end = endTime || new Date();
    const duration = end.getTime() - startTime.getTime();
    const seconds = Math.floor(duration / 1000);
    const minutes = Math.floor(seconds / 60);
    
    if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    }
    return `${seconds}s`;
  };

  const formatTimeRemaining = (seconds?: number) => {
    if (!seconds) return null;
    const minutes = Math.floor(seconds / 60);
    if (minutes > 0) {
      return `~${minutes}m ${seconds % 60}s remaining`;
    }
    return `~${seconds}s remaining`;
  };

  if (processingJobs.length === 0 && !connected) {
    return null; // Don't show anything if no jobs and not connected
  }

  return (
    <Card className="processing-status-dashboard">
      <Card.Header className="d-flex justify-content-between align-items-center">
        <div className="d-flex align-items-center gap-2">
          <span className="fw-bold">🔄 Processing Status</span>
          <Badge bg={connected ? 'success' : 'warning'}>
            {connected ? 'Live' : 'Offline'}
          </Badge>
        </div>
        
        {processingJobs.length > 0 && (
          <Button 
            variant="outline-secondary" 
            size="sm"
            onClick={() => setShowDetails(!showDetails)}
          >
            {showDetails ? '📁 Hide Details' : '📂 Show Details'}
          </Button>
        )}
      </Card.Header>

      {/* Status Summary */}
      {processingJobs.length > 0 && (
        <Card.Body className="p-3">
          <div className="row text-center mb-3">
            {activeJobs.length > 0 && (
              <div className="col">
                <div className="h4 mb-1 text-warning">{activeJobs.length}</div>
                <small className="text-muted">Processing</small>
              </div>
            )}
            {completedJobs.length > 0 && (
              <div className="col">
                <div className="h4 mb-1 text-success">{completedJobs.length}</div>
                <small className="text-muted">Completed</small>
              </div>
            )}
            {failedJobs.length > 0 && (
              <div className="col">
                <div className="h4 mb-1 text-danger">{failedJobs.length}</div>
                <small className="text-muted">Failed</small>
              </div>
            )}
          </div>

          {/* Overall Progress for Active Jobs */}
          {activeJobs.length > 0 && (
            <div className="mb-3">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <small className="fw-medium">Overall Progress</small>
                <small className="text-muted">
                  {Math.round(activeJobs.reduce((sum, job) => sum + job.progress, 0) / activeJobs.length)}%
                </small>
              </div>
              <ProgressBar 
                now={activeJobs.reduce((sum, job) => sum + job.progress, 0) / activeJobs.length}
                variant="primary"
                style={{ height: '8px' }}
                animated
              />
            </div>
          )}

          {/* Error Alert */}
          {failedJobs.length > 0 && (
            <Alert variant="danger" className="mb-3">
              <Alert.Heading className="h6 mb-1">
                ⚠️ {failedJobs.length} document(s) failed to process
              </Alert.Heading>
              <small>Check the details below for error information.</small>
            </Alert>
          )}

          {/* Detailed Job List */}
          <Collapse in={showDetails}>
            <div>
              {processingJobs.map(job => (
                <div key={job.id} className="border rounded p-2 mb-2">
                  <div className="d-flex justify-content-between align-items-start mb-1">
                    <div>
                      <div className="fw-medium">{job.documentName}</div>
                      <small className="text-muted">
                        {STAGE_LABELS[job.stage as keyof typeof STAGE_LABELS] || job.stage}
                      </small>
                    </div>
                    <Badge bg={
                      job.status === 'COMPLETED' ? 'success' :
                      job.status === 'FAILED' ? 'danger' :
                      job.status === 'PROCESSING' ? 'warning' : 'secondary'
                    }>
                      {job.status === 'PROCESSING' ? 'Processing' :
                       job.status === 'COMPLETED' ? 'Completed' :
                       job.status === 'FAILED' ? 'Failed' : 'Pending'}
                    </Badge>
                  </div>

                  {job.status === 'PROCESSING' && (
                    <div className="mb-2">
                      <ProgressBar 
                        now={job.progress} 
                        variant="primary"
                        style={{ height: '6px' }}
                        animated
                      />
                      <div className="d-flex justify-content-between mt-1">
                        <small className="text-muted">{job.progress}%</small>
                        {job.estimatedTimeRemaining && (
                          <small className="text-muted">
                            {formatTimeRemaining(job.estimatedTimeRemaining)}
                          </small>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="d-flex justify-content-between align-items-center">
                    <small className="text-muted">
                      Started {formatDuration(job.startTime)} ago
                      {job.endTime && ` • Completed in ${formatDuration(job.startTime, job.endTime)}`}
                    </small>
                    
                    {job.status === 'FAILED' && job.error && (
                      <small className="text-danger">{job.error}</small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Collapse>
        </Card.Body>
      )}

      {/* Empty State */}
      {processingJobs.length === 0 && (
        <Card.Body className="text-center py-4">
          <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>✅</div>
          <h6>No Active Processing</h6>
          <small className="text-muted">Upload documents to start AI processing</small>
        </Card.Body>
      )}
    </Card>
  );
}