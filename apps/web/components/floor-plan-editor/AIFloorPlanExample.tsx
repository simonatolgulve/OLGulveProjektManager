'use client';

import React, { useState } from 'react';
import { Container, Row, Col, Card, Alert, Button } from 'react-bootstrap';
import AIIntegratedFloorPlanEditor from './AIIntegratedFloorPlanEditor';
import { RoomData, DetectedObject } from './types';

interface AIFloorPlanExampleProps {
  documentId: string;
  backgroundImageUrl?: string;
  initialData?: {
    rooms: RoomData[];
    objects: DetectedObject[];
  };
}

/**
 * Example component demonstrating the AI-integrated floor plan editor
 * This shows how to use the new AI integration features:
 * 1. Load AI detection results from the backend
 * 2. Display AI-detected rooms with confidence visualization
 * 3. Allow users to accept/reject AI suggestions
 * 4. Merge AI results with manual edits
 */
const AIFloorPlanExample: React.FC<AIFloorPlanExampleProps> = ({
  documentId,
  backgroundImageUrl,
  initialData
}) => {
  const [floorPlanData, setFloorPlanData] = useState<{
    rooms: RoomData[];
    objects: DetectedObject[];
  }>({
    rooms: initialData?.rooms || [],
    objects: initialData?.objects || []
  });

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const handleDataChange = async (data: { rooms: RoomData[]; objects: DetectedObject[] }) => {
    setFloorPlanData(data);
    
    // Automatically save changes (optional)
    setSaveStatus('saving');
    try {
      // Here you would typically call your API to save the changes
      await fetch(`/api/documents/${documentId}/floor-plan`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (error) {
      console.error('Failed to save floor plan:', error);
      setSaveStatus('error');
    }
  };

  const handleManualSave = async () => {
    handleDataChange(floorPlanData);
  };

  const stats = {
    totalRooms: floorPlanData.rooms.length,
    aiRooms: floorPlanData.rooms.filter(r => r.metadata?.aiGenerated).length,
    manualRooms: floorPlanData.rooms.filter(r => !r.metadata?.aiGenerated).length,
    avgConfidence: floorPlanData.rooms.filter(r => r.confidence)
      .reduce((sum, r) => sum + (r.confidence || 0), 0) / 
      Math.max(1, floorPlanData.rooms.filter(r => r.confidence).length),
    totalArea: floorPlanData.rooms.reduce((sum, r) => sum + r.area, 0)
  };

  return (
    <Container fluid>
      <Row className="mb-3">
        <Col>
          <Card>
            <Card.Header>
              <div className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0">AI-Integrated Floor Plan Editor</h5>
                <div className="d-flex gap-2 align-items-center">
                  {saveStatus === 'saving' && (
                    <span className="text-muted small">Saving...</span>
                  )}
                  {saveStatus === 'saved' && (
                    <span className="text-success small">✓ Saved</span>
                  )}
                  {saveStatus === 'error' && (
                    <span className="text-danger small">❌ Save failed</span>
                  )}
                  <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={handleManualSave}
                    disabled={saveStatus === 'saving'}
                  >
                    Save Changes
                  </Button>
                </div>
              </div>
            </Card.Header>
            <Card.Body>
              <Row>
                <Col sm={6} md={3}>
                  <div className="text-center">
                    <h6 className="h4 mb-1">{stats.totalRooms}</h6>
                    <div className="text-muted small">Total Rooms</div>
                  </div>
                </Col>
                <Col sm={6} md={3}>
                  <div className="text-center">
                    <h6 className="h4 mb-1 text-info">{stats.aiRooms}</h6>
                    <div className="text-muted small">AI Detected</div>
                  </div>
                </Col>
                <Col sm={6} md={3}>
                  <div className="text-center">
                    <h6 className="h4 mb-1 text-primary">{stats.manualRooms}</h6>
                    <div className="text-muted small">Manual</div>
                  </div>
                </Col>
                <Col sm={6} md={3}>
                  <div className="text-center">
                    <h6 className="h4 mb-1 text-success">{Math.round(stats.avgConfidence)}%</h6>
                    <div className="text-muted small">Avg Confidence</div>
                  </div>
                </Col>
              </Row>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <Row>
        <Col>
          <Card>
            <Card.Body className="p-0">
              <AIIntegratedFloorPlanEditor
                documentId={documentId}
                backgroundImageUrl={backgroundImageUrl}
                initialRooms={floorPlanData.rooms}
                initialObjects={floorPlanData.objects}
                onDataChange={handleDataChange}
                width={1200}
                height={800}
              />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Usage Instructions */}
      <Row className="mt-3">
        <Col>
          <Alert variant="info">
            <Alert.Heading>AI Integration Features</Alert.Heading>
            <ul className="mb-0">
              <li><strong>AI Processing:</strong> Click "Run AI Detection" to analyze the floor plan image</li>
              <li><strong>Confidence Visualization:</strong> AI-detected rooms show confidence scores and color coding</li>
              <li><strong>Review Mode:</strong> Low-confidence detections require manual review (accept/reject)</li>
              <li><strong>Smart Merging:</strong> AI rooms are merged with existing manual drawings</li>
              <li><strong>Layer Control:</strong> Toggle AI confidence layers and overlays</li>
              <li><strong>Real-time Updates:</strong> Changes are automatically saved to the backend</li>
            </ul>
          </Alert>
        </Col>
      </Row>

      {/* Debug Information (for development) */}
      {process.env.NODE_ENV === 'development' && (
        <Row className="mt-3">
          <Col>
            <Card>
              <Card.Header>
                <h6 className="mb-0">Debug Information</h6>
              </Card.Header>
              <Card.Body>
                <div className="small">
                  <p><strong>Document ID:</strong> {documentId}</p>
                  <p><strong>Background Image:</strong> {backgroundImageUrl || 'None'}</p>
                  <p><strong>Total Area:</strong> {stats.totalArea.toFixed(2)} m²</p>
                  <details>
                    <summary>Floor Plan Data (JSON)</summary>
                    <pre className="mt-2 p-2 bg-light rounded">
                      {JSON.stringify(floorPlanData, null, 2)}
                    </pre>
                  </details>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}
    </Container>
  );
};

export default AIFloorPlanExample;

/**
 * Usage Example:
 * 
 * ```tsx
 * import AIFloorPlanExample from './components/floor-plan-editor/AIFloorPlanExample';
 * 
 * function MyFloorPlanPage() {
 *   return (
 *     <AIFloorPlanExample
 *       documentId="doc_12345"
 *       backgroundImageUrl="/uploads/floor-plan-image.jpg"
 *       initialData={{
 *         rooms: [],
 *         objects: []
 *       }}
 *     />
 *   );
 * }
 * ```
 */