'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Container, Row, Col, Card, Button, Alert, Spinner, Modal, Nav } from 'react-bootstrap';
import { FloorPlanEditor, PlanViewer } from '@/components/plans';

interface Room {
  id: string;
  name: string;
  roomType: string;
  area?: number;
  perimeter?: number;
  height?: number;
  metadata?: {
    polygon?: { x: number; y: number }[];
    confidence?: number;
    page?: number;
    bbox?: { x: number; y: number; width: number; height: number };
    objects?: any[];
    objectCounts?: Record<string, number>;
  };
  createdAt: string;
  updatedAt: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
  documents: Array<{
    id: string;
    filename: string;
    originalName: string;
    status: string;
    uploadPath?: string;
  }>;
  rooms: Room[];
}

interface DetectedObject {
  id: string;
  type: 'door' | 'window' | 'fixture';
  bbox: { x: number; y: number; width: number; height: number };
  confidence?: number;
}

export default function FloorPlanPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [project, setProject] = useState<Project | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [objects, setObjects] = useState<DetectedObject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'viewer' | 'editor'>('viewer');
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string>('');
  const [showUnsavedChanges, setShowUnsavedChanges] = useState(false);
  const [unsavedRooms, setUnsavedRooms] = useState<Partial<Room>[]>([]);

  // Load project data
  useEffect(() => {
    loadProjectData();
  }, [projectId]);

  const loadProjectData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Load project with documents and rooms
      const projectResponse = await fetch(`/api/projects/${projectId}`);
      if (!projectResponse.ok) {
        throw new Error('Failed to load project');
      }
      const projectData = await projectResponse.json();
      setProject(projectData);

      // Load rooms separately to get full room data
      const roomsResponse = await fetch(`/api/projects/${projectId}/rooms`);
      if (roomsResponse.ok) {
        const roomsData = await roomsResponse.json();
        setRooms(roomsData);
      }

      // Find the first completed document to use as background
      const completedDoc = projectData.documents?.find(
        (doc: any) => doc.status === 'COMPLETED'
      );
      
      if (completedDoc) {
        // In a real implementation, you'd get the processed image URL from the document
        // For now, we'll construct it based on the document ID
        const imageUrl = `/api/documents/${completedDoc.id}/image`;
        setBackgroundImageUrl(imageUrl);
        
        // Load detected objects for the document
        try {
          const objectsResponse = await fetch(`/api/documents/${completedDoc.id}/objects`);
          if (objectsResponse.ok) {
            const objectsData = await objectsResponse.json();
            setObjects(objectsData);
          }
        } catch (objError) {
          console.warn('Failed to load objects:', objError);
        }
      }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project data');
    } finally {
      setLoading(false);
    }
  };

  // Convert room data for the editor
  const convertRoomsForEditor = (rooms: Room[] | Partial<Room>[]) => {
    return rooms.map(room => ({
      id: room.id || '',
      name: room.name || '',
      type: room.roomType || '',
      area: room.area || 0,
      points: room.metadata?.polygon || [],
      confidence: room.metadata?.confidence
    }));
  };

  // Convert editor room data back to API format
  const convertRoomsFromEditor = (editorRooms: any[]): Partial<Room>[] => {
    return editorRooms.map(room => ({
      id: room.id,
      name: room.name,
      roomType: room.type,
      area: room.area,
      metadata: {
        polygon: room.points,
        confidence: room.confidence
      },
      // These fields will be set by the API
      projectId: params.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
  };

  // Handle room updates from editor
  const handleRoomsUpdate = (editorRooms: any[]) => {
    const apiRooms = convertRoomsFromEditor(editorRooms);
    setUnsavedRooms(apiRooms);
    setShowUnsavedChanges(true);
  };

  // Save changes to API
  const saveChanges = async () => {
    try {
      setSaving(true);
      setError(null);

      // Use bulk update endpoint
      const response = await fetch(`/api/projects/${projectId}/rooms/bulk`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rooms: unsavedRooms
        })
      });

      if (!response.ok) {
        throw new Error('Failed to save room changes');
      }

      const updatedRooms = await response.json();
      setRooms(updatedRooms);
      setUnsavedRooms([]);
      setShowUnsavedChanges(false);

      // Show success message
      alert('Ændringer gemt succesfuldt!');

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  // Discard unsaved changes
  const discardChanges = () => {
    setUnsavedRooms([]);
    setShowUnsavedChanges(false);
  };

  if (loading) {
    return (
      <Container className="py-4">
        <div className="text-center">
          <Spinner animation="border" className="mb-2" />
          <div>Indlæser gulvplan...</div>
        </div>
      </Container>
    );
  }

  if (error) {
    return (
      <Container className="py-4">
        <Alert variant="danger">
          <Alert.Heading>Fejl</Alert.Heading>
          <p>{error}</p>
          <Button variant="outline-danger" onClick={loadProjectData}>
            Prøv igen
          </Button>
        </Alert>
      </Container>
    );
  }

  if (!project) {
    return (
      <Container className="py-4">
        <Alert variant="warning">
          Projekt ikke fundet.
        </Alert>
      </Container>
    );
  }

  // Check if we have documents
  const hasDocuments = project.documents && project.documents.length > 0;
  const hasCompletedDocuments = project.documents?.some(doc => doc.status === 'COMPLETED');

  return (
    <Container fluid className="py-4">
      {/* Header */}
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h2>{project.name} - Gulvplan Editor</h2>
              <p className="text-muted mb-0">
                {project.description || 'Rediger og administrer gulvplan rum'}
              </p>
            </div>
            <div className="d-flex gap-2">
              {showUnsavedChanges && (
                <>
                  <Button 
                    variant="outline-secondary" 
                    onClick={discardChanges}
                    disabled={saving}
                  >
                    Kassér ændringer
                  </Button>
                  <Button 
                    variant="primary" 
                    onClick={saveChanges}
                    disabled={saving}
                  >
                    {saving ? (
                      <>
                        <Spinner animation="border" size="sm" className="me-2" />
                        Gemmer...
                      </>
                    ) : (
                      'Gem ændringer'
                    )}
                  </Button>
                </>
              )}
              <Button 
                variant="outline-primary" 
                onClick={() => router.push(`/dashboard/projects/${projectId}`)}
              >
                Tilbage til projekt
              </Button>
            </div>
          </div>
        </Col>
      </Row>

      {/* Unsaved changes warning */}
      {showUnsavedChanges && (
        <Row className="mb-3">
          <Col>
            <Alert variant="warning" className="d-flex align-items-center">
              <span className="me-auto">
                Du har ugemte ændringer i gulvplanen.
              </span>
            </Alert>
          </Col>
        </Row>
      )}

      {!hasDocuments ? (
        <Alert variant="info">
          <Alert.Heading>Ingen dokumenter</Alert.Heading>
          <p>
            Du skal uploade et gulvplan dokument før du kan bruge editoren.
          </p>
          <Button variant="primary" onClick={() => router.push(`/dashboard/projects/${projectId}`)}>
            Upload dokument
          </Button>
        </Alert>
      ) : !hasCompletedDocuments ? (
        <Alert variant="warning">
          <Alert.Heading>Dokumenter behandles</Alert.Heading>
          <p>
            Dine dokumenter behandles stadig af AI systemet. Gulvplan editoren vil være tilgængelig når behandlingen er færdig.
          </p>
          <Button variant="outline-primary" onClick={loadProjectData}>
            Opdater status
          </Button>
        </Alert>
      ) : (
        <>
          {/* Tab Navigation */}
          <Row className="mb-3">
            <Col>
              <Nav variant="tabs" activeKey={activeTab} onSelect={(k) => setActiveTab(k as any)}>
                <Nav.Item>
                  <Nav.Link eventKey="viewer">👁️ Vis gulvplan</Nav.Link>
                </Nav.Item>
                <Nav.Item>
                  <Nav.Link eventKey="editor">✏️ Rediger gulvplan</Nav.Link>
                </Nav.Item>
              </Nav>
            </Col>
          </Row>

          {/* Main Content */}
          <Row>
            <Col>
              <Card>
                <Card.Body className="p-0" style={{ minHeight: '600px' }}>
                  {activeTab === 'viewer' ? (
                    <PlanViewer
                      document={{
                        id: project.documents[0]?.id || '',
                        fileName: project.documents[0]?.filename || '',
                        originalName: project.documents[0]?.originalName || '',
                        status: project.documents[0]?.status as any || 'PENDING',
                        url: backgroundImageUrl,
                        rooms: rooms.map(room => ({
                          id: room.id,
                          name: room.name,
                          type: room.roomType as any,
                          area: room.area,
                          confidence: room.metadata?.confidence,
                          polygon: room.metadata?.polygon || [],
                          measurements: room.area ? {
                            length: Math.sqrt(room.area),
                            width: Math.sqrt(room.area),
                            perimeter: room.perimeter || 0
                          } : undefined
                        })),
                        analysisResults: {
                          totalArea: rooms.reduce((sum, room) => sum + (room.area || 0), 0),
                          roomCount: rooms.length,
                          confidence: rooms.reduce((sum, room) => sum + (room.metadata?.confidence || 0), 0) / Math.max(rooms.length, 1),
                          detectedMaterials: []
                        }
                      }}
                      editable={false}
                    />
                  ) : (
                    <div className="p-3">
                      <FloorPlanEditor
                        documentId={project.documents[0]?.id || ''}
                        rooms={convertRoomsForEditor(unsavedRooms.length > 0 ? unsavedRooms : rooms)}
                        objects={objects}
                        backgroundImageUrl={backgroundImageUrl}
                        onRoomsUpdate={handleRoomsUpdate}
                        width={1200}
                        height={700}
                      />
                    </div>
                  )}
                </Card.Body>
              </Card>
            </Col>
          </Row>

          {/* Room Summary */}
          <Row className="mt-4">
            <Col>
              <Card>
                <Card.Header>
                  <h5 className="mb-0">Rum oversigt</h5>
                </Card.Header>
                <Card.Body>
                  <Row>
                    <Col md={6}>
                      <p><strong>Total antal rum:</strong> {rooms.length}</p>
                      <p><strong>Total areal:</strong> {rooms.reduce((sum, room) => sum + (room.area || 0), 0).toFixed(2)} m²</p>
                    </Col>
                    <Col md={6}>
                      <p><strong>Gennemsnitlig rumstørrelse:</strong> {
                        rooms.length > 0 
                          ? (rooms.reduce((sum, room) => sum + (room.area || 0), 0) / rooms.length).toFixed(2)
                          : '0'
                      } m²</p>
                      <p><strong>Status:</strong> {showUnsavedChanges ? 'Ugemte ændringer' : 'Gemt'}</p>
                    </Col>
                  </Row>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        </>
      )}

      {/* Unsaved changes modal */}
      <Modal show={showUnsavedChanges && activeTab === 'viewer'} onHide={() => {}}>
        <Modal.Header>
          <Modal.Title>Ugemte ændringer</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Du har ugemte ændringer i gulvplan editoren. Vil du gemme dem før du fortsætter?
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={discardChanges}>
            Kassér ændringer
          </Button>
          <Button variant="primary" onClick={saveChanges} disabled={saving}>
            {saving ? 'Gemmer...' : 'Gem ændringer'}
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
}