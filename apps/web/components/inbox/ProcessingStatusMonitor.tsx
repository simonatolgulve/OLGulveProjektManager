'use client';

import React, { useState, useEffect } from 'react';
import { Card, Badge, ProgressBar, Alert, Button, ListGroup, Spinner } from 'react-bootstrap';

interface ProcessingJob {
  documentId: string;
  documentName: string;
  projectId: string;
  status: 'PENDING' | 'PREPROCESSING' | 'ROOM_DETECTION' | 'OBJECT_DETECTION' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  stage: string;
  progress: number; // 0-100
  startedAt: string;
  estimatedCompletion?: string;
  error?: string;
  metadata?: {
    roomsFound?: number;
    objectsFound?: number;
    confidence?: number;
    processingTime?: number;
  };
}

interface ProcessingStatusMonitorProps {
  onNewResults?: () => void; // Callback when new results are available
  className?: string;
  compact?: boolean;
}

const STATUS_CONFIG = {
  PENDING: { variant: 'secondary', label: 'Afventer', icon: '⏳' },
  PREPROCESSING: { variant: 'info', label: 'Forbehandler', icon: '🔧' },
  ROOM_DETECTION: { variant: 'primary', label: 'Rumdetektion', icon: '🏠' },
  OBJECT_DETECTION: { variant: 'primary', label: 'Objektdetektion', icon: '🔍' },
  PROCESSING: { variant: 'primary', label: 'Behandler', icon: '⚙️' },
  COMPLETED: { variant: 'success', label: 'Færdig', icon: '✅' },
  FAILED: { variant: 'danger', label: 'Fejlet', icon: '❌' }
};

export function ProcessingStatusMonitor({
  onNewResults,
  className,
  compact = false
}: ProcessingStatusMonitorProps) {
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());

  // Simulated job monitoring (in real implementation, this would use WebSockets or polling)
  const loadJobs = async () => {
    try {
      // In a real implementation, this would fetch from an API endpoint
      // For now, simulate some processing jobs
      const simulatedJobs: ProcessingJob[] = [
        {
          documentId: 'doc1',
          documentName: 'Gulvplan_Villa_2024.pdf',
          projectId: 'proj1',
          status: 'ROOM_DETECTION',
          stage: 'Analyzing room boundaries',
          progress: 65,
          startedAt: new Date(Date.now() - 120000).toISOString(), // 2 minutes ago
          estimatedCompletion: new Date(Date.now() + 60000).toISOString(), // 1 minute from now
        },
        {
          documentId: 'doc2',
          documentName: 'Erhvervslokal_plan.pdf',
          projectId: 'proj2',
          status: 'OBJECT_DETECTION',
          stage: 'Detecting doors and windows',
          progress: 85,
          startedAt: new Date(Date.now() - 300000).toISOString(), // 5 minutes ago
          estimatedCompletion: new Date(Date.now() + 30000).toISOString(), // 30 seconds from now
          metadata: {
            roomsFound: 4,
            objectsFound: 12,
            confidence: 0.78
          }
        },
        {
          documentId: 'doc3',
          documentName: 'Lejlighed_plan.pdf',
          projectId: 'proj3',
          status: 'COMPLETED',
          stage: 'Processing complete',
          progress: 100,
          startedAt: new Date(Date.now() - 600000).toISOString(), // 10 minutes ago
          metadata: {
            roomsFound: 3,
            objectsFound: 8,
            confidence: 0.92,
            processingTime: 480 // 8 minutes
          }
        }
      ];
      
      setJobs(simulatedJobs);
      setLastUpdate(new Date());
      setError(null);
      
      // Check if any jobs completed since last check
      const completedJobs = simulatedJobs.filter(job => job.status === 'COMPLETED');
      if (completedJobs.length > 0 && onNewResults) {
        onNewResults();
      }
      
    } catch (err) {
      console.error('Failed to load processing jobs:', err);
      setError(err instanceof Error ? err.message : 'Failed to load processing status');
    } finally {
      setLoading(false);
    }
  };

  // Poll for updates every 5 seconds
  useEffect(() => {
    loadJobs();
    const interval = setInterval(loadJobs, 5000);
    return () => clearInterval(interval);
  }, [onNewResults]);

  const formatDuration = (startTime: string) => {
    const start = new Date(startTime);
    const now = new Date();
    const diffMs = now.getTime() - start.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return 'under 1 min';
    if (diffMins < 60) return `${diffMins} min`;
    return `${Math.floor(diffMins / 60)}t ${diffMins % 60}m`;
  };

  const formatTimeRemaining = (estimatedCompletion?: string) => {
    if (!estimatedCompletion) return null;
    
    const completion = new Date(estimatedCompletion);
    const now = new Date();
    const diffMs = completion.getTime() - now.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins <= 0) return 'Snart færdig';
    if (diffMins < 60) return `~${diffMins} min tilbage`;
    return `~${Math.floor(diffMins / 60)}t ${diffMins % 60}m tilbage`;
  };

  const activeJobs = jobs.filter(job => !['COMPLETED', 'FAILED'].includes(job.status));
  const completedJobs = jobs.filter(job => job.status === 'COMPLETED');
  const failedJobs = jobs.filter(job => job.status === 'FAILED');

  if (loading) {
    return (
      <Card className={className}>
        <Card.Body className="d-flex align-items-center justify-content-center py-4">
          <Spinner size="sm" className="me-2" />
          <span>Indlæser behandlingsstatus...</span>
        </Card.Body>
      </Card>
    );
  }

  if (compact && activeJobs.length === 0) {
    return (
      <Alert variant="info" className={className}>
        <div className="d-flex justify-content-between align-items-center">
          <span>
            <strong>AI Behandling:</strong> Ingen aktive jobs
          </span>
          <Badge bg="success">{completedJobs.length} færdige</Badge>
        </div>
      </Alert>
    );
  }

  return (
    <Card className={className}>
      <Card.Header>
        <div className="d-flex justify-content-between align-items-center">
          <h6 className="mb-0">
            🤖 AI Behandling Status
          </h6>
          <div className="d-flex gap-2">
            {activeJobs.length > 0 && (
              <Badge bg="primary">{activeJobs.length} aktive</Badge>
            )}
            {completedJobs.length > 0 && (
              <Badge bg="success">{completedJobs.length} færdige</Badge>
            )}
            {failedJobs.length > 0 && (
              <Badge bg="danger">{failedJobs.length} fejlet</Badge>
            )}
          </div>
        </div>
      </Card.Header>
      <Card.Body>
        {error && (
          <Alert variant="warning" className="mb-3">
            <strong>Forbindelsesfejl:</strong> {error}
            <Button 
              size="sm" 
              variant="outline-warning" 
              className="ms-2"
              onClick={loadJobs}
            >
              Prøv igen
            </Button>
          </Alert>
        )}

        {jobs.length === 0 ? (
          <div className="text-center py-4 text-muted">
            <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>🎯</div>
            <h6>Ingen behandlingsjobs</h6>
            <p>Upload et dokument for at starte AI analyse</p>
          </div>
        ) : (
          <ListGroup variant="flush">
            {/* Active jobs */}
            {activeJobs.map(job => {
              const statusConfig = STATUS_CONFIG[job.status];
              return (
                <ListGroup.Item key={job.documentId} className="px-0">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center gap-2 mb-1">
                        <span>{statusConfig.icon}</span>
                        <strong className="small">{job.documentName}</strong>
                        <Badge bg={statusConfig.variant} className="small">
                          {statusConfig.label}
                        </Badge>
                      </div>
                      <div className="small text-muted mb-2">{job.stage}</div>
                      
                      <ProgressBar 
                        now={job.progress} 
                        variant={statusConfig.variant}
                        style={{ height: '6px' }}
                        className="mb-2"
                      />
                      
                      <div className="d-flex justify-content-between small text-muted">
                        <span>Startet for {formatDuration(job.startedAt)}</span>
                        <span>{formatTimeRemaining(job.estimatedCompletion)}</span>
                      </div>
                    </div>
                  </div>
                </ListGroup.Item>
              );
            })}
            
            {/* Recently completed jobs */}
            {!compact && completedJobs.slice(0, 3).map(job => {
              const statusConfig = STATUS_CONFIG[job.status];
              return (
                <ListGroup.Item key={job.documentId} className="px-0 bg-light">
                  <div className="d-flex justify-content-between align-items-center">
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center gap-2 mb-1">
                        <span>{statusConfig.icon}</span>
                        <strong className="small">{job.documentName}</strong>
                        <Badge bg={statusConfig.variant} className="small">
                          {statusConfig.label}
                        </Badge>
                      </div>
                      {job.metadata && (
                        <div className="small text-muted">
                          {job.metadata.roomsFound} rum, {job.metadata.objectsFound} objekter
                          {job.metadata.confidence && (
                            <span className="ms-2">
                              Tillid: {Math.round(job.metadata.confidence * 100)}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="text-end small text-muted">
                      Færdig for {formatDuration(job.startedAt)}
                    </div>
                  </div>
                </ListGroup.Item>
              );
            })}
            
            {/* Failed jobs */}
            {!compact && failedJobs.slice(0, 2).map(job => {
              const statusConfig = STATUS_CONFIG[job.status];
              return (
                <ListGroup.Item key={job.documentId} className="px-0 border-start border-danger border-3">
                  <div className="d-flex justify-content-between align-items-center">
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center gap-2 mb-1">
                        <span>{statusConfig.icon}</span>
                        <strong className="small">{job.documentName}</strong>
                        <Badge bg={statusConfig.variant} className="small">
                          {statusConfig.label}
                        </Badge>
                      </div>
                      {job.error && (
                        <div className="small text-danger">{job.error}</div>
                      )}
                    </div>
                    <Button size="sm" variant="outline-danger">
                      Prøv igen
                    </Button>
                  </div>
                </ListGroup.Item>
              );
            })}
          </ListGroup>
        )}
        
        <div className="text-center mt-3">
          <small className="text-muted">
            Sidst opdateret: {lastUpdate.toLocaleTimeString('da-DK')}
          </small>
        </div>
      </Card.Body>
    </Card>
  );
}
