'use client';

import { Card, Row, Col, Button, Alert, Badge, ProgressBar, Toast, ToastContainer } from 'react-bootstrap';
import { useState, useCallback } from 'react';
import Link from 'next/link';

interface FloorPlansTabProps {
  caseData: any;
  onUpdate: () => void;
}

interface UploadProgress {
  fileName: string;
  progress: number;
  status: 'uploading' | 'processing' | 'completed' | 'failed';
  error?: string;
}

export function FloorPlansTab({ caseData, onUpdate }: FloorPlansTabProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress[]>([]);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVariant, setToastVariant] = useState<'success' | 'danger'>('success');
  
  const documents = caseData.projectData?.documents || [];
  const projectId = caseData.projectData?.id;

  const showMessage = useCallback((message: string, variant: 'success' | 'danger' = 'success') => {
    setToastMessage(message);
    setToastVariant(variant);
    setShowToast(true);
  }, []);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    if (!projectId) {
      showMessage('Projekt ID ikke fundet. Kan ikke uploade filer.', 'danger');
      return;
    }

    setUploading(true);
    const uploadPromises: Promise<void>[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Validate file type
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
      if (!allowedTypes.includes(file.type)) {
        showMessage(`Filtype ikke understøttet: ${file.name}. Kun PDF, JPG og PNG filer er tilladt.`, 'danger');
        continue;
      }

      // Validate file size (50MB limit)
      if (file.size > 50 * 1024 * 1024) {
        showMessage(`Fil for stor: ${file.name}. Maksimum størrelse er 50MB.`, 'danger');
        continue;
      }

      const progressEntry: UploadProgress = {
        fileName: file.name,
        progress: 0,
        status: 'uploading'
      };

      setUploadProgress(prev => [...prev, progressEntry]);

      const uploadPromise = uploadFile(file, projectId, i);
      uploadPromises.push(uploadPromise);
    }

    try {
      await Promise.all(uploadPromises);
      showMessage(`${uploadPromises.length} fil(er) uploadet med succes!`);
      onUpdate(); // Refresh document list
    } catch (error) {
      console.error('Upload batch error:', error);
      showMessage('Nogle filer kunne ikke uploades. Se venligst fejlmeddelelser.', 'danger');
    } finally {
      setUploading(false);
      // Clear upload progress after 5 seconds
      setTimeout(() => {
        setUploadProgress([]);
      }, 5000);
    }

    // Reset file input
    event.target.value = '';
  };

  const uploadFile = async (file: File, projectId: string, index: number): Promise<void> => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('projectId', projectId);

      const response = await fetch('/api/proxy/uploads/pdf', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.details || `Upload failed: ${response.status}`);
      }

      // Update progress to show processing
      setUploadProgress(prev => 
        prev.map(p => 
          p.fileName === file.name 
            ? { ...p, progress: 50, status: 'processing' }
            : p
        )
      );

      const result = await response.json();
      console.log('Upload successful:', result);

      // Simulate AI processing time (2-4 seconds)
      const processingTime = 2000 + Math.random() * 2000;
      await new Promise(resolve => setTimeout(resolve, processingTime));

      // Update progress to completed
      setUploadProgress(prev => 
        prev.map(p => 
          p.fileName === file.name 
            ? { ...p, progress: 100, status: 'completed' }
            : p
        )
      );

    } catch (error) {
      console.error(`Upload failed for ${file.name}:`, error);
      
      setUploadProgress(prev => 
        prev.map(p => 
          p.fileName === file.name 
            ? { ...p, status: 'failed', error: error instanceof Error ? error.message : String(error) }
            : p
        )
      );
      
      throw error;
    }
  };

  const handleDeleteDocument = async (documentId: string) => {
    try {
      const response = await fetch(`/api/proxy/documents/${documentId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Kunne ikke slette dokument');
      }

      showMessage('Dokument slettet med succes!');
      onUpdate();
    } catch (error) {
      console.error('Delete error:', error);
      showMessage('Fejl ved sletning af dokument', 'danger');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'success';
      case 'PROCESSING': return 'warning';
      case 'FAILED': return 'danger';
      case 'PENDING': return 'info';
      default: return 'secondary';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'Analyseret';
      case 'PROCESSING': return 'Behandler';
      case 'FAILED': return 'Fejl';
      case 'PENDING': return 'Afventer';
      default: return status;
    }
  };

  return (
    <div>
      <ToastContainer position="top-end" className="p-3">
        <Toast 
          show={showToast} 
          onClose={() => setShowToast(false)}
          delay={5000}
          autohide
          bg={toastVariant}
        >
          <Toast.Header>
            <strong className="me-auto">
              {toastVariant === 'success' ? '✅ Succes' : '❌ Fejl'}
            </strong>
          </Toast.Header>
          <Toast.Body className="text-white">{toastMessage}</Toast.Body>
        </Toast>
      </ToastContainer>

      {/* Upload Section */}
      <Card className="mb-4">
        <Card.Body>
          <div className="text-center py-4">
            <h5>Upload Plantegninger</h5>
            <p className="text-muted">
              Upload PDF, JPG eller PNG filer med plantegninger for automatisk analyse
            </p>
            
            {uploadProgress.length > 0 && (
              <div className="mb-4">
                {uploadProgress.map((progress, index) => (
                  <div key={index} className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <small className="text-muted">{progress.fileName}</small>
                      <small className="text-muted">
                        {progress.status === 'uploading' && 'Uploader...'}
                        {progress.status === 'processing' && 'Analyserer med AI...'}
                        {progress.status === 'completed' && '✅ Færdig'}
                        {progress.status === 'failed' && `❌ ${progress.error}`}
                      </small>
                    </div>
                    <ProgressBar 
                      now={progress.progress} 
                      variant={progress.status === 'failed' ? 'danger' : 'primary'}
                      animated={progress.status === 'uploading' || progress.status === 'processing'}
                    />
                  </div>
                ))}
              </div>
            )}
            
            <div className="d-flex flex-column align-items-center gap-3">
              <div>
                <input
                  type="file"
                  id="floor-plan-upload"
                  className="d-none"
                  accept=".pdf,.jpg,.jpeg,.png"
                  multiple
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => document.getElementById('floor-plan-upload')?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Uploader...' : '📤 Vælg filer'}
                </Button>
              </div>
              
              <div className="small text-muted">
                Understøtter: PDF, JPG, PNG (maks. 50MB pr. fil)
              </div>
              
              {documents.length > 0 && (
                <div className="text-center">
                  <div className="text-muted mb-2">eller</div>
                  <Link 
                    href={`/dashboard/cases/${caseData.id}/workspace/floor-plans`}
                    className="btn btn-outline-primary btn-lg"
                  >
                    📐 Åben Plantegnings Editor
                  </Link>
                  <div className="small text-muted mt-2">
                    Avanceret redigering med tegneværktøjer
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card.Body>
      </Card>

      {/* Documents List */}
      {documents.length > 0 ? (
        <Row>
          {documents.map((doc: any, index: number) => (
            <Col lg={6} key={doc.id || index} className="mb-3">
              <Card>
                <Card.Body>
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <h6 className="mb-1">{doc.originalName || doc.name || `Dokument ${index + 1}`}</h6>
                      <small className="text-muted">
                        Uploadet {new Date(doc.createdAt || doc.uploadedAt || Date.now()).toLocaleDateString('da-DK')}
                      </small>
                      <div className="small text-muted mt-1">
                        {doc.fileSize && `${(doc.fileSize / 1024 / 1024).toFixed(2)} MB`}
                        {doc.mimeType && ` • ${doc.mimeType.split('/')[1].toUpperCase()}`}
                      </div>
                    </div>
                    <Badge bg={getStatusColor(doc.status)}>
                      {getStatusText(doc.status)}
                    </Badge>
                  </div>

                  {doc.aiResults && (
                    <div className="mt-3">
                      <small className="text-muted d-block mb-1">AI Resultater:</small>
                      <div className="d-flex gap-2 flex-wrap">
                        <Badge bg="info">
                          {doc.aiResults.roomCount || 0} rum fundet
                        </Badge>
                        <Badge bg="secondary">
                          {doc.aiResults.totalArea || 0} m² total
                        </Badge>
                        <Badge bg={doc.aiResults.confidence > 70 ? 'success' : 'warning'}>
                          {doc.aiResults.confidence || 0}% sikkerhed
                        </Badge>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 d-flex gap-2 flex-wrap">
                    <Button 
                      variant="outline-primary" 
                      size="sm"
                      onClick={() => window.open(`/api/proxy/documents/${doc.id}/download`, '_blank')}
                    >
                      👁️ Vis
                    </Button>
                    <Link 
                      href={`/dashboard/cases/${caseData.id}/workspace/floor-plans?documentId=${doc.id}`}
                      className="btn btn-primary btn-sm"
                    >
                      📐 Rediger i Editor
                    </Link>
                    <Button 
                      variant="outline-danger" 
                      size="sm"
                      onClick={() => {
                        if (window.confirm(`Er du sikker på at du vil slette "${doc.originalName || doc.name}"?`)) {
                          handleDeleteDocument(doc.id);
                        }
                      }}
                    >
                      🗑️ Slet
                    </Button>
                  </div>
                </Card.Body>
              </Card>
            </Col>
          ))}
        </Row>
      ) : (
        <Alert variant="info" className="text-center">
          <h5>Ingen plantegninger endnu</h5>
          <p>Upload plantegninger for at starte AI-analyse og rumdetektion</p>
        </Alert>
      )}
    </div>
  );
}