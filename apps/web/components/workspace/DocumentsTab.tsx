'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Badge, ProgressBar, Alert, Modal, Spinner, Table, ButtonGroup, Dropdown } from 'react-bootstrap';
import { DocumentUpload } from '../uploads/DocumentUpload';
import { useWebSocket } from '@/lib/hooks/useWebSocket';

interface Document {
  id: string;
  originalName: string;
  filename: string;
  fileSize: number;
  mimeType: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  projectId: string;
  createdAt: string;
  updatedAt: string;
  metadata?: {
    storageUrl?: string;
    processingStage?: string;
    confidence?: number;
    errorMessage?: string;
    analysisResults?: {
      totalArea: number;
      roomCount: number;
      detectedMaterials: string[];
    };
  };
}

interface ProcessingProgress {
  documentId: string;
  stage: string;
  progress: number;
  message?: string;
  error?: string;
}

interface DocumentsTabProps {
  projectId?: string;
  leadId?: string;
  onDocumentProcessed?: (document: Document) => void;
  onProcessingComplete?: (documents: Document[]) => void;
}

const PROCESSING_STAGES = {
  'received': { label: 'Received', progress: 0 },
  'preprocessing': { label: 'Preprocessing', progress: 20 },
  'segmentation': { label: 'AI Segmentation', progress: 40 },
  'ocr': { label: 'Text Recognition', progress: 60 },
  'measurement': { label: 'Measurements', progress: 80 },
  'validation': { label: 'Validation', progress: 90 },
  'completed': { label: 'Completed', progress: 100 },
  'failed': { label: 'Failed', progress: 0 }
};

export function DocumentsTab({ 
  projectId, 
  leadId, 
  onDocumentProcessed,
  onProcessingComplete 
}: DocumentsTabProps) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [processingProgress, setProcessingProgress] = useState<Map<string, ProcessingProgress>>(new Map());
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [retryingDocuments, setRetryingDocuments] = useState<Set<string>>(new Set());
  
  const caseId = projectId || leadId;
  
  // WebSocket connection for real-time updates
  const { connected, error: wsError } = useWebSocket({
    onMessage: handleWebSocketMessage,
    topics: ['processing.progress', 'processing.complete', 'processing.failed', 'document.updated']
  });

  function handleWebSocketMessage(message: any) {
    switch (message.type) {
      case 'processing.progress':
        handleProcessingProgress(message.data);
        break;
      case 'processing.complete':
        handleProcessingComplete(message.data);
        break;
      case 'processing.failed':
        handleProcessingFailed(message.data);
        break;
      case 'document.updated':
        handleDocumentUpdated(message.data);
        break;
    }
  }

  const handleProcessingProgress = useCallback((data: ProcessingProgress) => {
    setProcessingProgress(prev => {
      const updated = new Map(prev);
      updated.set(data.documentId, data);
      return updated;
    });

    // Update document status if needed
    setDocuments(prev => prev.map(doc => 
      doc.id === data.documentId 
        ? { 
            ...doc, 
            status: 'PROCESSING',
            metadata: { 
              ...doc.metadata,
              processingStage: data.stage 
            }
          }
        : doc
    ));
  }, []);

  const handleProcessingComplete = useCallback((data: { documentId: string; results: any }) => {
    // Remove from processing progress
    setProcessingProgress(prev => {
      const updated = new Map(prev);
      updated.delete(data.documentId);
      return updated;
    });

    // Update document with results
    setDocuments(prev => {
      const updated = prev.map(doc => 
        doc.id === data.documentId 
          ? { 
              ...doc, 
              status: 'COMPLETED' as const,
              metadata: { 
                ...doc.metadata,
                processingStage: 'completed',
                confidence: data.results.confidence || 0,
                analysisResults: data.results.analysisResults
              }
            }
          : doc
      );
      
      const processedDoc = updated.find(doc => doc.id === data.documentId);
      if (processedDoc) {
        onDocumentProcessed?.(processedDoc);
        
        // Check if all documents are processed
        const allCompleted = updated.every(doc => doc.status === 'COMPLETED' || doc.status === 'FAILED');
        if (allCompleted) {
          onProcessingComplete?.(updated.filter(doc => doc.status === 'COMPLETED'));
        }
      }
      
      return updated;
    });

    // Show success notification
    showNotification(`Document processed successfully`, 'success');
  }, [onDocumentProcessed, onProcessingComplete]);

  const handleProcessingFailed = useCallback((data: { documentId: string; error: string }) => {
    // Remove from processing progress
    setProcessingProgress(prev => {
      const updated = new Map(prev);
      updated.delete(data.documentId);
      return updated;
    });

    // Update document with error
    setDocuments(prev => prev.map(doc => 
      doc.id === data.documentId 
        ? { 
            ...doc, 
            status: 'FAILED' as const,
            metadata: { 
              ...doc.metadata,
              processingStage: 'failed',
              errorMessage: data.error
            }
          }
        : doc
    ));

    // Show error notification
    showNotification(`Document processing failed: ${data.error}`, 'error');
  }, []);

  const handleDocumentUpdated = useCallback((document: Document) => {
    setDocuments(prev => prev.map(doc => 
      doc.id === document.id ? document : doc
    ));
  }, []);

  // Fetch documents on component mount
  useEffect(() => {
    fetchDocuments();
  }, [caseId]);

  const fetchDocuments = async () => {
    if (!caseId) return;
    
    try {
      setLoading(true);
      const response = await fetch(`/api/proxy/documents?projectId=${caseId}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch documents');
      }
      
      const data = await response.json();
      setDocuments(data.documents || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch documents');
    } finally {
      setLoading(false);
    }
  };

  const handleUploadSuccess = useCallback((uploadedDocuments: any[]) => {
    // Add new documents to the list
    const newDocs: Document[] = uploadedDocuments.map(doc => ({
      id: doc.id,
      originalName: doc.originalName,
      filename: doc.fileName,
      fileSize: doc.fileSize,
      mimeType: doc.mimeType,
      status: doc.status,
      projectId: doc.projectId,
      createdAt: doc.createdAt,
      updatedAt: doc.createdAt,
      metadata: {
        storageUrl: doc.storageUrl,
        processingStage: 'received'
      }
    }));
    
    setDocuments(prev => [...prev, ...newDocs]);
    setShowUploadModal(false);
    
    // Show success notification
    showNotification(`${newDocs.length} document(s) uploaded successfully. AI processing started.`, 'success');
  }, []);

  const handleRetryProcessing = async (documentId: string) => {
    try {
      setRetryingDocuments(prev => new Set(prev).add(documentId));
      
      const response = await fetch(`/api/proxy/documents/${documentId}/retry`, {
        method: 'POST'
      });
      
      if (!response.ok) {
        throw new Error('Failed to retry processing');
      }
      
      // Update document status
      setDocuments(prev => prev.map(doc => 
        doc.id === documentId 
          ? { 
              ...doc, 
              status: 'PENDING',
              metadata: { 
                ...doc.metadata,
                processingStage: 'received',
                errorMessage: undefined
              }
            }
          : doc
      ));
      
      showNotification('Processing retry initiated', 'info');
    } catch (err) {
      showNotification('Failed to retry processing', 'error');
    } finally {
      setRetryingDocuments(prev => {
        const updated = new Set(prev);
        updated.delete(documentId);
        return updated;
      });
    }
  };

  const handleDeleteDocument = async (documentId: string) => {
    if (!confirm('Are you sure you want to delete this document?')) {
      return;
    }
    
    try {
      const response = await fetch(`/api/proxy/documents/${documentId}`, {
        method: 'DELETE'
      });
      
      if (!response.ok) {
        throw new Error('Failed to delete document');
      }
      
      setDocuments(prev => prev.filter(doc => doc.id !== documentId));
      showNotification('Document deleted successfully', 'success');
    } catch (err) {
      showNotification('Failed to delete document', 'error');
    }
  };

  const showNotification = (message: string, type: 'success' | 'error' | 'info') => {
    // TODO: Implement toast notification system
    console.log(`[${type.toUpperCase()}] ${message}`);
  };

  const getStatusBadge = (document: Document) => {
    const progress = processingProgress.get(document.id);
    
    if (progress) {
      return (
        <Badge bg="warning" className="d-flex align-items-center gap-1">
          <Spinner size="sm" />
          Processing
        </Badge>
      );
    }
    
    switch (document.status) {
      case 'COMPLETED':
        return <Badge bg="success">✅ Completed</Badge>;
      case 'FAILED':
        return <Badge bg="danger">❌ Failed</Badge>;
      case 'PROCESSING':
        return (
          <Badge bg="warning" className="d-flex align-items-center gap-1">
            <Spinner size="sm" />
            Processing
          </Badge>
        );
      case 'PENDING':
      default:
        return <Badge bg="secondary">⏳ Pending</Badge>;
    }
  };

  const getProcessingStageInfo = (document: Document) => {
    const progress = processingProgress.get(document.id);
    const stage = progress?.stage || document.metadata?.processingStage || 'received';
    const stageInfo = PROCESSING_STAGES[stage as keyof typeof PROCESSING_STAGES] || PROCESSING_STAGES.received;
    
    return {
      ...stageInfo,
      progress: progress?.progress || stageInfo.progress
    };
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const processingDocuments = documents.filter(doc => 
    doc.status === 'PROCESSING' || processingProgress.has(doc.id)
  );
  const completedDocuments = documents.filter(doc => doc.status === 'COMPLETED');
  const failedDocuments = documents.filter(doc => doc.status === 'FAILED');
  const pendingDocuments = documents.filter(doc => doc.status === 'PENDING');

  if (loading) {
    return (
      <div className="d-flex align-items-center justify-content-center p-5">
        <Spinner />
        <span className="ms-2">Loading documents...</span>
      </div>
    );
  }

  return (
    <div className="documents-tab">
      {/* Header with upload button and status summary */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h5 className="mb-1">Document Processing</h5>
          <div className="d-flex gap-3 text-muted" style={{ fontSize: '0.875rem' }}>
            <span>📄 {documents.length} total</span>
            {processingDocuments.length > 0 && (
              <span className="text-warning">🔄 {processingDocuments.length} processing</span>
            )}
            {completedDocuments.length > 0 && (
              <span className="text-success">✅ {completedDocuments.length} completed</span>
            )}
            {failedDocuments.length > 0 && (
              <span className="text-danger">❌ {failedDocuments.length} failed</span>
            )}
          </div>
        </div>
        
        <div className="d-flex gap-2">
          {/* WebSocket status indicator */}
          <Badge bg={connected ? 'success' : 'warning'} className="d-flex align-items-center gap-1">
            {connected ? '🔗' : '⚠️'} 
            {connected ? 'Live Updates' : 'Offline'}
          </Badge>
          
          <Button 
            variant="primary"
            onClick={() => setShowUploadModal(true)}
            disabled={!caseId}
          >
            📤 Upload Documents
          </Button>
        </div>
      </div>

      {/* Error display */}
      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(null)}>
          <Alert.Heading>Error Loading Documents</Alert.Heading>
          {error}
        </Alert>
      )}

      {/* WebSocket error */}
      {wsError && (
        <Alert variant="warning">
          <Alert.Heading>Real-time Updates Unavailable</Alert.Heading>
          WebSocket connection error: {wsError}
        </Alert>
      )}

      {/* Processing Queue Status */}
      {processingDocuments.length > 0 && (
        <Card className="mb-4">
          <Card.Header className="d-flex align-items-center gap-2">
            <Spinner size="sm" />
            <strong>Processing Queue ({processingDocuments.length})</strong>
          </Card.Header>
          <Card.Body className="p-3">
            {processingDocuments.map(doc => {
              const stageInfo = getProcessingStageInfo(doc);
              const progress = processingProgress.get(doc.id);
              
              return (
                <div key={doc.id} className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="fw-medium">{doc.originalName}</span>
                    <Badge bg="primary">{stageInfo.label}</Badge>
                  </div>
                  <ProgressBar 
                    now={stageInfo.progress} 
                    variant="primary"
                    style={{ height: '8px' }}
                    animated
                  />
                  {progress?.message && (
                    <small className="text-muted d-block mt-1">{progress.message}</small>
                  )}
                </div>
              );
            })}
          </Card.Body>
        </Card>
      )}

      {/* Documents Table */}
      {documents.length === 0 ? (
        <Card className="text-center py-5">
          <Card.Body>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📄</div>
            <h5>No Documents Uploaded</h5>
            <p className="text-muted mb-4">Start by uploading floor plan documents for AI processing</p>
            <Button 
              variant="primary" 
              onClick={() => setShowUploadModal(true)}
              disabled={!caseId}
            >
              📤 Upload First Document
            </Button>
          </Card.Body>
        </Card>
      ) : (
        <Card>
          <Card.Header>
            <strong>All Documents</strong>
          </Card.Header>
          <Table hover className="mb-0">
            <thead>
              <tr>
                <th>Document</th>
                <th>Status</th>
                <th>Processing Stage</th>
                <th>Results</th>
                <th>Uploaded</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {documents.map(doc => {
                const stageInfo = getProcessingStageInfo(doc);
                const isRetrying = retryingDocuments.has(doc.id);
                
                return (
                  <tr key={doc.id}>
                    <td>
                      <div>
                        <div className="fw-medium">{doc.originalName}</div>
                        <small className="text-muted">
                          {formatFileSize(doc.fileSize)} • {doc.mimeType.split('/')[1].toUpperCase()}
                        </small>
                      </div>
                    </td>
                    <td>{getStatusBadge(doc)}</td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <Badge bg="secondary" style={{ fontSize: '0.75rem' }}>
                          {stageInfo.label}
                        </Badge>
                        {doc.status === 'PROCESSING' || processingProgress.has(doc.id) ? (
                          <ProgressBar 
                            now={stageInfo.progress} 
                            style={{ height: '4px', width: '60px' }}
                            variant="primary"
                            animated
                          />
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {doc.metadata?.analysisResults ? (
                        <div style={{ fontSize: '0.875rem' }}>
                          <div>{doc.metadata.analysisResults.roomCount} rooms</div>
                          <div>{doc.metadata.analysisResults.totalArea.toFixed(1)}m²</div>
                          {doc.metadata.confidence && (
                            <Badge 
                              bg={doc.metadata.confidence > 70 ? 'success' : 'warning'}
                              style={{ fontSize: '0.65rem' }}
                            >
                              {doc.metadata.confidence}% confidence
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td>
                      <small className="text-muted">
                        {new Date(doc.createdAt).toLocaleDateString()}
                      </small>
                    </td>
                    <td>
                      <Dropdown>
                        <Dropdown.Toggle variant="outline-secondary" size="sm">
                          Actions
                        </Dropdown.Toggle>
                        <Dropdown.Menu>
                          <Dropdown.Item 
                            onClick={() => setSelectedDocument(doc)}
                          >
                            👁️ View Details
                          </Dropdown.Item>
                          {doc.status === 'COMPLETED' && (
                            <Dropdown.Item 
                              onClick={() => window.open(`/api/proxy/uploads/${doc.id}/url`, '_blank')}
                            >
                              📄 Download Original
                            </Dropdown.Item>
                          )}
                          {doc.status === 'FAILED' && (
                            <Dropdown.Item 
                              onClick={() => handleRetryProcessing(doc.id)}
                              disabled={isRetrying}
                            >
                              {isRetrying ? (
                                <><Spinner size="sm" /> Retrying...</>
                              ) : (
                                '🔄 Retry Processing'
                              )}
                            </Dropdown.Item>
                          )}
                          <Dropdown.Divider />
                          <Dropdown.Item 
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="text-danger"
                          >
                            🗑️ Delete
                          </Dropdown.Item>
                        </Dropdown.Menu>
                      </Dropdown>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {/* Upload Modal */}
      <Modal show={showUploadModal} onHide={() => setShowUploadModal(false)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Upload Documents for AI Processing</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <DocumentUpload
            projectId={caseId || 'unknown'}
            multiple={true}
            onUploadSuccess={handleUploadSuccess}
            onUploadError={(error) => {
              showNotification(`Upload failed: ${error}`, 'error');
            }}
          />
        </Modal.Body>
      </Modal>

      {/* Document Details Modal */}
      {selectedDocument && (
        <Modal show={!!selectedDocument} onHide={() => setSelectedDocument(null)} size="lg">
          <Modal.Header closeButton>
            <Modal.Title>Document Details: {selectedDocument.originalName}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <div className="row">
              <div className="col-md-6">
                <h6>File Information</h6>
                <Table size="sm">
                  <tbody>
                    <tr>
                      <td><strong>Name:</strong></td>
                      <td>{selectedDocument.originalName}</td>
                    </tr>
                    <tr>
                      <td><strong>Size:</strong></td>
                      <td>{formatFileSize(selectedDocument.fileSize)}</td>
                    </tr>
                    <tr>
                      <td><strong>Type:</strong></td>
                      <td>{selectedDocument.mimeType}</td>
                    </tr>
                    <tr>
                      <td><strong>Status:</strong></td>
                      <td>{getStatusBadge(selectedDocument)}</td>
                    </tr>
                  </tbody>
                </Table>
              </div>
              <div className="col-md-6">
                <h6>Processing Information</h6>
                <Table size="sm">
                  <tbody>
                    <tr>
                      <td><strong>Stage:</strong></td>
                      <td>{getProcessingStageInfo(selectedDocument).label}</td>
                    </tr>
                    {selectedDocument.metadata?.confidence && (
                      <tr>
                        <td><strong>Confidence:</strong></td>
                        <td>
                          <Badge 
                            bg={selectedDocument.metadata.confidence > 70 ? 'success' : 'warning'}
                          >
                            {selectedDocument.metadata.confidence}%
                          </Badge>
                        </td>
                      </tr>
                    )}
                    {selectedDocument.metadata?.errorMessage && (
                      <tr>
                        <td><strong>Error:</strong></td>
                        <td className="text-danger">{selectedDocument.metadata.errorMessage}</td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </div>
            </div>
            
            {selectedDocument.metadata?.analysisResults && (
              <div className="mt-4">
                <h6>Analysis Results</h6>
                <div className="row">
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <div className="h4 mb-1">{selectedDocument.metadata.analysisResults.roomCount}</div>
                      <small className="text-muted">Rooms Detected</small>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <div className="h4 mb-1">{selectedDocument.metadata.analysisResults.totalArea.toFixed(1)}m²</div>
                      <small className="text-muted">Total Area</small>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <div className="h4 mb-1">{selectedDocument.metadata.analysisResults.detectedMaterials?.length || 0}</div>
                      <small className="text-muted">Materials Found</small>
                    </div>
                  </div>
                </div>
                
                {selectedDocument.metadata.analysisResults.detectedMaterials?.length > 0 && (
                  <div className="mt-3">
                    <h6>Detected Materials</h6>
                    <div className="d-flex flex-wrap gap-1">
                      {selectedDocument.metadata.analysisResults.detectedMaterials.map((material, index) => (
                        <Badge key={index} bg="secondary">{material}</Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Modal.Body>
          <Modal.Footer>
            {selectedDocument.status === 'COMPLETED' && (
              <Button 
                variant="outline-primary"
                onClick={() => window.open(`/api/proxy/uploads/${selectedDocument.id}/url`, '_blank')}
              >
                📄 Download Original
              </Button>
            )}
            {selectedDocument.status === 'FAILED' && (
              <Button 
                variant="outline-warning"
                onClick={() => {
                  handleRetryProcessing(selectedDocument.id);
                  setSelectedDocument(null);
                }}
              >
                🔄 Retry Processing
              </Button>
            )}
            <Button variant="secondary" onClick={() => setSelectedDocument(null)}>
              Close
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </div>
  );
}