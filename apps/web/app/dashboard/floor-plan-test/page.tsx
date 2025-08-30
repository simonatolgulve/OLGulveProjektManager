'use client';

import React, { useState, useEffect } from 'react';
import { AIIntegratedFloorPlanEditor } from '../../../components/floor-plan-editor/AIIntegratedFloorPlanEditor';
import { Alert, Button, Card, Container, Row, Col, Spinner } from 'react-bootstrap';
import { Upload, FileImage, CheckCircle, AlertCircle } from 'lucide-react';

export default function FloorPlanTestPage() {
  const [documentId, setDocumentId] = useState<string>('');
  const [projectId] = useState('cltest123456789012345678'); // Test project ID
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string>('');
  const [aiResults, setAiResults] = useState<any>(null);

  // Poll for AI processing status
  useEffect(() => {
    if (!documentId) return;
    
    const checkStatus = async () => {
      try {
        const response = await fetch(`/api/proxy/documents/${documentId}/ai-results`);
        if (response.ok) {
          const data = await response.json();
          
          // Update processing status
          if (data.status) {
            setProcessingStatus(data.status);
          }
          
          // Check if AI processing is complete
          if (data.metadata?.aiProcessing?.complete || data.rooms) {
            setAiResults(data);
            setProcessingStatus('COMPLETED');
            return true; // Stop polling
          }
        }
      } catch (error) {
        console.error('Error checking status:', error);
      }
      return false; // Continue polling
    };

    const interval = setInterval(async () => {
      const isComplete = await checkStatus();
      if (isComplete) {
        clearInterval(interval);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [documentId]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(false);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('projectId', projectId);

    try {
      const response = await fetch('/api/proxy/documents/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Upload failed');
      }

      const data = await response.json();
      setDocumentId(data.id);
      setUploadSuccess(true);
      setProcessingStatus('PENDING');
      
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleTestWithSample = async () => {
    // Create a test floor plan image
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    
    if (ctx) {
      // White background
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 800, 600);
      
      // Draw room outlines
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 3;
      
      // Living room
      ctx.strokeRect(50, 50, 300, 250);
      ctx.fillStyle = 'black';
      ctx.font = '16px Arial';
      ctx.fillText('Living Room', 150, 175);
      
      // Bedroom
      ctx.strokeRect(350, 50, 200, 250);
      ctx.fillText('Bedroom', 420, 175);
      
      // Kitchen
      ctx.strokeRect(550, 50, 200, 250);
      ctx.fillText('Kitchen', 620, 175);
      
      // Bathroom
      ctx.strokeRect(50, 300, 150, 150);
      ctx.fillText('Bath', 100, 375);
      
      // Hallway
      ctx.strokeRect(200, 300, 350, 100);
      ctx.fillText('Hallway', 350, 350);
      
      // Storage
      ctx.strokeRect(550, 300, 200, 150);
      ctx.fillText('Storage', 620, 375);
    }
    
    // Convert canvas to blob
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      
      const file = new File([blob], 'test-floor-plan.png', { type: 'image/png' });
      const formData = new FormData();
      formData.append('file', file);
      formData.append('projectId', projectId);
      
      setUploading(true);
      setUploadError(null);
      setUploadSuccess(false);
      
      try {
        const response = await fetch('/api/proxy/documents/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Upload failed');
        }

        const data = await response.json();
        setDocumentId(data.id);
        setUploadSuccess(true);
        setProcessingStatus('PENDING');
        
      } catch (error) {
        setUploadError(error instanceof Error ? error.message : 'Upload failed');
      } finally {
        setUploading(false);
      }
    }, 'image/png');
  };

  return (
    <Container fluid className="py-4">
      <h1 className="mb-4">AI Floor Plan Editor Test</h1>
      
      <Row className="mb-4">
        <Col md={12}>
          <Card>
            <Card.Body>
              <h5 className="mb-3">Upload Floor Plan</h5>
              
              <div className="d-flex gap-3 align-items-center">
                <div>
                  <input
                    type="file"
                    id="file-upload"
                    accept="image/*,.pdf"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    style={{ display: 'none' }}
                  />
                  <label htmlFor="file-upload">
                    <Button
                      as="span"
                      variant="primary"
                      disabled={uploading}
                      style={{ cursor: uploading ? 'not-allowed' : 'pointer' }}
                    >
                      {uploading ? (
                        <>
                          <Spinner size="sm" className="me-2" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload size={16} className="me-2" />
                          Choose File
                        </>
                      )}
                    </Button>
                  </label>
                </div>
                
                <div className="text-muted">OR</div>
                
                <Button
                  variant="outline-secondary"
                  onClick={handleTestWithSample}
                  disabled={uploading}
                >
                  <FileImage size={16} className="me-2" />
                  Use Sample Floor Plan
                </Button>
              </div>
              
              {uploadError && (
                <Alert variant="danger" className="mt-3">
                  <AlertCircle size={16} className="me-2" />
                  {uploadError}
                </Alert>
              )}
              
              {uploadSuccess && (
                <Alert variant="success" className="mt-3">
                  <CheckCircle size={16} className="me-2" />
                  File uploaded successfully! Document ID: {documentId}
                </Alert>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
      
      {documentId && (
        <Row className="mb-4">
          <Col md={12}>
            <Card>
              <Card.Body>
                <h5 className="mb-3">AI Processing Status</h5>
                
                <div className="d-flex align-items-center gap-3">
                  <div>
                    Status: <strong>{processingStatus}</strong>
                  </div>
                  
                  {processingStatus !== 'COMPLETED' && (
                    <Spinner size="sm" animation="border" variant="primary" />
                  )}
                  
                  {aiResults && (
                    <div className="ms-auto">
                      {aiResults.rooms && (
                        <span className="badge bg-success me-2">
                          {aiResults.rooms.length} Rooms Detected
                        </span>
                      )}
                      {aiResults.objects && (
                        <span className="badge bg-info">
                          {aiResults.objects.length} Objects Detected
                        </span>
                      )}
                    </div>
                  )}
                </div>
                
                {aiResults?.metadata?.aiProcessing && (
                  <div className="mt-3">
                    <small className="text-muted">
                      Processing stages:
                      {Object.keys(aiResults.metadata.aiProcessing).map(stage => (
                        <span key={stage} className="badge bg-light text-dark ms-2">
                          {stage}
                        </span>
                      ))}
                    </small>
                  </div>
                )}
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}
      
      {documentId && processingStatus === 'COMPLETED' && (
        <Row>
          <Col md={12}>
            <Card>
              <Card.Body>
                <h5 className="mb-3">Floor Plan Editor</h5>
                
                <div style={{ height: '600px', position: 'relative' }}>
                  <AIIntegratedFloorPlanEditor
                    documentId={documentId}
                    width={1200}
                    height={600}
                    onDataChange={(data) => {
                      console.log('Floor plan data changed:', data);
                    }}
                  />
                </div>
                
                {aiResults && (
                  <div className="mt-3">
                    <h6>AI Detection Results:</h6>
                    <Row>
                      <Col md={6}>
                        <strong>Detected Rooms:</strong>
                        <ul>
                          {aiResults.rooms?.slice(0, 5).map((room: any, idx: number) => (
                            <li key={idx}>
                              {room.type || 'Unknown'}: {room.area_m2}m² 
                              (confidence: {Math.round(room.confidence * 100)}%)
                            </li>
                          ))}
                          {aiResults.rooms?.length > 5 && (
                            <li>... and {aiResults.rooms.length - 5} more</li>
                          )}
                        </ul>
                      </Col>
                      <Col md={6}>
                        <strong>Low Confidence Items:</strong>
                        {aiResults.lowConfidenceItems?.length > 0 ? (
                          <ul>
                            {aiResults.lowConfidenceItems.slice(0, 3).map((item: any, idx: number) => (
                              <li key={idx}>
                                {item.title} ({item.confidence}%)
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-muted">None</p>
                        )}
                      </Col>
                    </Row>
                  </div>
                )}
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}
    </Container>
  );
}