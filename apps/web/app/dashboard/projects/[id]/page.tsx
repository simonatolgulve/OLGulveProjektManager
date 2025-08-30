'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Container, Row, Col, Card, Button, Badge, Alert, Spinner, Table, Tab, Tabs } from 'react-bootstrap';
import { ChangeOrderList } from '@/components/change-orders';

// Type definitions - should come from @olgulve/shared/types but there's a build issue
type ChangeOrderStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

interface ChangeOrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  discount?: number;
  notes?: string;
}

interface ChangeOrder {
  id: string;
  changeOrderNumber: string;
  status: ChangeOrderStatus;
  version: number;
  title: string;
  description?: string;
  projectId?: string;
  validUntil?: string;
  items: ChangeOrderItem[];
  subtotal?: string;
  discount?: number;
  taxAmount?: string;
  totalAmount?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
  address?: string;
  city?: string;
  postalCode?: string;
  projectType?: string;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
  documents: Array<{
    id: string;
    filename: string;
    originalName: string;
    mimeType: string;
    fileSize: number;
    status: string;
    createdAt: string;
  }>;
  rooms: Array<{
    id: string;
    name: string;
    roomType: string;
    area?: number;
    createdAt: string;
  }>;
  salesCase?: {
    id: string;
    caseNumber: string;
    title: string;
    stage: string;
    probability: number;
  };
  _count: {
    documents: number;
    rooms: number;
    estimates: number;
  };
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [changeOrderCount, setChangeOrderCount] = useState(0);

  useEffect(() => {
    if (projectId) {
      loadProject();
      loadChangeOrderCount();
    }
  }, [projectId]);

  const loadChangeOrderCount = async () => {
    try {
      const response = await fetch(`/api/proxy/change-orders?projectId=${projectId}&limit=1`);
      if (response.ok) {
        const result = await response.json();
        const data = result.data as { pagination: { total: number } };
        setChangeOrderCount(data.pagination.total);
      }
    } catch (err) {
      console.error('Error loading change order count:', err);
    }
  };

  const loadProject = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/projects/${projectId}`);
      if (!response.ok) {
        if (response.status === 404) {
          setError('Projekt ikke fundet');
        } else {
          throw new Error('Failed to load project');
        }
        return;
      }

      const projectData = await response.json();
      setProject(projectData);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      PLANNING: { bg: 'secondary', text: 'Planlægning' },
      IN_PROGRESS: { bg: 'primary', text: 'I gang' },
      REVIEW: { bg: 'warning', text: 'Under gennemgang' },
      COMPLETED: { bg: 'success', text: 'Færdig' },
      CANCELLED: { bg: 'danger', text: 'Annulleret' }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || { bg: 'secondary', text: status };
    return <Badge bg={config.bg}>{config.text}</Badge>;
  };

  const getDocumentStatusBadge = (status: string) => {
    const statusConfig = {
      PENDING: { bg: 'secondary', text: 'Afventer' },
      PROCESSING: { bg: 'warning', text: 'Behandles' },
      COMPLETED: { bg: 'success', text: 'Færdig' },
      FAILED: { bg: 'danger', text: 'Fejl' }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || { bg: 'secondary', text: status };
    return <Badge bg={config.bg}>{config.text}</Badge>;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getRoomTypeLabel = (roomType: string) => {
    const roomTypes = {
      LIVING_ROOM: 'Stue',
      BEDROOM: 'Soveværelse',
      KITCHEN: 'Køkken',
      BATHROOM: 'Badeværelse',
      HALLWAY: 'Gang',
      OTHER: 'Andet'
    };

    return roomTypes[roomType as keyof typeof roomTypes] || roomType;
  };

  // Change order handlers
  const handleCreateChangeOrder = () => {
    router.push(`/dashboard/change-orders?projectId=${projectId}&mode=create`);
  };

  const handleViewChangeOrder = (changeOrder: ChangeOrder) => {
    router.push(`/dashboard/change-orders?changeOrderId=${changeOrder.id}&mode=detail`);
  };

  const handleEditChangeOrder = (changeOrder: ChangeOrder) => {
    router.push(`/dashboard/change-orders?changeOrderId=${changeOrder.id}&mode=edit`);
  };

  if (loading) {
    return (
      <Container className="py-4">
        <div className="text-center">
          <Spinner animation="border" className="mb-2" />
          <div>Indlæser projekt...</div>
        </div>
      </Container>
    );
  }

  if (error || !project) {
    return (
      <Container className="py-4">
        <Alert variant="danger">
          <Alert.Heading>Fejl</Alert.Heading>
          <p>{error || 'Projekt ikke fundet'}</p>
          <div className="d-flex gap-2">
            <Button variant="outline-danger" onClick={loadProject}>
              Prøv igen
            </Button>
            <Button variant="outline-secondary" onClick={() => router.push('/dashboard/projects')}>
              Tilbage til projekter
            </Button>
          </div>
        </Alert>
      </Container>
    );
  }

  const hasCompletedDocuments = project.documents.some(doc => doc.status === 'COMPLETED');

  return (
    <Container className="py-4">
      {/* Header */}
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-start">
            <div>
              <div className="d-flex align-items-center gap-2 mb-2">
                <h2 className="mb-0">{project.name}</h2>
                {getStatusBadge(project.status)}
              </div>
              {project.description && (
                <p className="text-muted mb-0">{project.description}</p>
              )}
              {project.address && (
                <p className="text-muted mb-0">
                  📍 {project.address}
                  {project.city && `, ${project.city}`}
                  {project.postalCode && ` ${project.postalCode}`}
                </p>
              )}
            </div>
            <div className="d-flex gap-2">
              <Button 
                variant="outline-secondary"
                onClick={() => router.push('/dashboard/projects')}
              >
                ← Tilbage
              </Button>
              <Button 
                variant="primary"
                onClick={() => router.push(`/dashboard/projects/${projectId}/floor-plan`)}
                disabled={!hasCompletedDocuments}
              >
                ✏️ Rediger gulvplan
              </Button>
            </div>
          </div>
        </Col>
      </Row>

      {/* Quick Stats */}
      <Row className="mb-4">
        <Col md={3} xl={2}>
          <Card className="text-center">
            <Card.Body>
              <h4 className="text-primary mb-1">{project._count.documents}</h4>
              <small className="text-muted">Dokumenter</small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} xl={2}>
          <Card className="text-center">
            <Card.Body>
              <h4 className="text-success mb-1">{project._count.rooms}</h4>
              <small className="text-muted">Rum</small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} xl={2}>
          <Card className="text-center">
            <Card.Body>
              <h4 className="text-warning mb-1">{project._count.estimates}</h4>
              <small className="text-muted">Estimater</small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} xl={2}>
          <Card className="text-center">
            <Card.Body>
              <h4 className="text-secondary mb-1">{changeOrderCount}</h4>
              <small className="text-muted">Aftalesedler</small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={6} xl={2}>
          <Card className="text-center">
            <Card.Body>
              <h4 className="text-info mb-1">
                {project.rooms.reduce((sum, room) => sum + (room.area || 0), 0).toFixed(0)}m²
              </h4>
              <small className="text-muted">Total areal</small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={6} xl={2}>
          <Card className="text-center">
            <Card.Body className="d-grid">
              <Button 
                variant="outline-primary" 
                size="sm"
                onClick={handleCreateChangeOrder}
              >
                + Aftaleseddel
              </Button>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Floor Plan Editor Alert */}
      {!hasCompletedDocuments && project.documents.length > 0 && (
        <Row className="mb-4">
          <Col>
            <Alert variant="info">
              <Alert.Heading>Dokumenter behandles</Alert.Heading>
              <p>
                Dine gulvplan dokumenter behandles stadig af AI systemet. 
                Gulvplan editoren vil være tilgængelig når behandlingen er færdig.
              </p>
              <Button variant="outline-info" onClick={loadProject}>
                Opdater status
              </Button>
            </Alert>
          </Col>
        </Row>
      )}

      {hasCompletedDocuments && (
        <Row className="mb-4">
          <Col>
            <Alert variant="success">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <Alert.Heading className="h6 mb-1">Gulvplan klar til redigering</Alert.Heading>
                  <p className="mb-0">
                    Dine dokumenter er behandlet og du kan nu bruge den interaktive gulvplan editor.
                  </p>
                </div>
                <Button 
                  variant="success"
                  onClick={() => router.push(`/dashboard/projects/${projectId}/floor-plan`)}
                >
                  ✏️ Åbn editor
                </Button>
              </div>
            </Alert>
          </Col>
        </Row>
      )}

      {/* Tabs */}
      <Row>
        <Col>
          <Tabs
            activeKey={activeTab}
            onSelect={(k) => setActiveTab(k || 'overview')}
            className="mb-3"
          >
            <Tab eventKey="overview" title="Oversigt">
              <Row>
                <Col lg={8}>
                  <Card className="mb-4">
                    <Card.Header>
                      <h5 className="mb-0">Projekt information</h5>
                    </Card.Header>
                    <Card.Body>
                      <Row>
                        <Col md={6}>
                          <p><strong>Status:</strong> {getStatusBadge(project.status)}</p>
                          {project.projectType && (
                            <p><strong>Type:</strong> {project.projectType}</p>
                          )}
                          <p><strong>Oprettet:</strong> {new Date(project.createdAt).toLocaleDateString('da-DK')}</p>
                          <p><strong>Opdateret:</strong> {new Date(project.updatedAt).toLocaleDateString('da-DK')}</p>
                        </Col>
                        <Col md={6}>
                          {project.startDate && (
                            <p><strong>Start dato:</strong> {new Date(project.startDate).toLocaleDateString('da-DK')}</p>
                          )}
                          {project.endDate && (
                            <p><strong>Slut dato:</strong> {new Date(project.endDate).toLocaleDateString('da-DK')}</p>
                          )}
                          <p><strong>Ejer:</strong> {project.user.name}</p>
                        </Col>
                      </Row>
                    </Card.Body>
                  </Card>

                  {project.salesCase && (
                    <Card>
                      <Card.Header>
                        <h5 className="mb-0">Salgscase</h5>
                      </Card.Header>
                      <Card.Body>
                        <p><strong>Case nummer:</strong> {project.salesCase.caseNumber}</p>
                        <p><strong>Titel:</strong> {project.salesCase.title}</p>
                        <p><strong>Stadium:</strong> {project.salesCase.stage}</p>
                        <p><strong>Sandsynlighed:</strong> {Math.round(project.salesCase.probability * 100)}%</p>
                      </Card.Body>
                    </Card>
                  )}
                </Col>

                <Col lg={4}>
                  <Card>
                    <Card.Header>
                      <h5 className="mb-0">Hurtige handlinger</h5>
                    </Card.Header>
                    <Card.Body className="d-grid gap-2">
                      <Button 
                        variant="primary"
                        onClick={() => router.push(`/dashboard/projects/${projectId}/floor-plan`)}
                        disabled={!hasCompletedDocuments}
                      >
                        ✏️ Rediger gulvplan
                      </Button>
                      <Button variant="outline-secondary">
                        📤 Upload dokumenter
                      </Button>
                      <Button variant="outline-secondary">
                        💰 Opret estimat
                      </Button>
                      <Button 
                        variant="outline-secondary"
                        onClick={handleCreateChangeOrder}
                      >
                        📝 Ny aftaleseddel
                      </Button>
                      <Button variant="outline-secondary">
                        📊 Generer rapport
                      </Button>
                      <Button variant="outline-secondary">
                        👥 Del projekt
                      </Button>
                    </Card.Body>
                  </Card>
                </Col>
              </Row>
            </Tab>

            <Tab eventKey="documents" title={`Dokumenter (${project.documents.length})`}>
              <Card>
                <Card.Header>
                  <div className="d-flex justify-content-between align-items-center">
                    <h5 className="mb-0">Dokumenter</h5>
                    <Button variant="outline-primary" size="sm">
                      📤 Upload dokument
                    </Button>
                  </div>
                </Card.Header>
                <Card.Body>
                  {project.documents.length === 0 ? (
                    <div className="text-center text-muted py-4">
                      <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>📄</div>
                      <p>Ingen dokumenter uploadet endnu</p>
                      <Button variant="primary">Upload dit første dokument</Button>
                    </div>
                  ) : (
                    <Table responsive>
                      <thead>
                        <tr>
                          <th>Navn</th>
                          <th>Type</th>
                          <th>Størrelse</th>
                          <th>Status</th>
                          <th>Uploadet</th>
                          <th>Handlinger</th>
                        </tr>
                      </thead>
                      <tbody>
                        {project.documents.map(doc => (
                          <tr key={doc.id}>
                            <td>{doc.originalName}</td>
                            <td>{doc.mimeType}</td>
                            <td>{formatFileSize(doc.fileSize)}</td>
                            <td>{getDocumentStatusBadge(doc.status)}</td>
                            <td>{new Date(doc.createdAt).toLocaleDateString('da-DK')}</td>
                            <td>
                              <Button variant="outline-primary" size="sm">
                                Se detaljer
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </Card.Body>
              </Card>
            </Tab>

            <Tab eventKey="rooms" title={`Rum (${project.rooms.length})`}>
              <Card>
                <Card.Header>
                  <div className="d-flex justify-content-between align-items-center">
                    <h5 className="mb-0">Rum oversigt</h5>
                    <Button 
                      variant="outline-primary" 
                      size="sm"
                      onClick={() => router.push(`/dashboard/projects/${projectId}/floor-plan`)}
                      disabled={!hasCompletedDocuments}
                    >
                      ✏️ Rediger rum
                    </Button>
                  </div>
                </Card.Header>
                <Card.Body>
                  {project.rooms.length === 0 ? (
                    <div className="text-center text-muted py-4">
                      <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>🏠</div>
                      <p>Ingen rum registreret endnu</p>
                      {hasCompletedDocuments ? (
                        <Button 
                          variant="primary"
                          onClick={() => router.push(`/dashboard/projects/${projectId}/floor-plan`)}
                        >
                          Åbn gulvplan editor
                        </Button>
                      ) : (
                        <p className="text-muted small">Upload og behandl gulvplan dokumenter først</p>
                      )}
                    </div>
                  ) : (
                    <Table responsive>
                      <thead>
                        <tr>
                          <th>Navn</th>
                          <th>Type</th>
                          <th>Areal</th>
                          <th>Oprettet</th>
                        </tr>
                      </thead>
                      <tbody>
                        {project.rooms.map(room => (
                          <tr key={room.id}>
                            <td>{room.name}</td>
                            <td>{getRoomTypeLabel(room.roomType)}</td>
                            <td>{room.area ? `${room.area.toFixed(1)} m²` : '-'}</td>
                            <td>{new Date(room.createdAt).toLocaleDateString('da-DK')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </Card.Body>
              </Card>
            </Tab>

            <Tab eventKey="change-orders" title={`Aftalesedler (${changeOrderCount})`}>
              <ChangeOrderList
                projectId={projectId}
                onView={handleViewChangeOrder}
                onEdit={handleEditChangeOrder}
                onCreate={handleCreateChangeOrder}
                showCreateButton={true}
              />
            </Tab>
          </Tabs>
        </Col>
      </Row>
    </Container>
  );
}