'use client';

import { useState, useEffect } from 'react';
import { Modal, Card, Badge, Button, Row, Col, Spinner, Alert, Tab, Nav } from 'react-bootstrap';
import { PhotoGallery } from './PhotoGallery';
import { MaterialUsageTable } from './MaterialUsageTable';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
interface QAEntry {
  id: string;
  entryNumber?: string;
  date: string;
  areaCompleted: string;
  description: string;
  notes?: string;
  projectId: string;
  project?: {
    id: string;
    name: string;
    description?: string;
  };
  completionPercentage?: number;
  status?: string;
  createdById?: string;
  createdBy?: {
    id: string;
    name: string;
  };
  approvedById?: string;
  approvedBy?: {
    id: string;
    name: string;
  };
  approvedAt?: string;
  photos?: QAPhoto[];
  materialUsage?: QAMaterialUsage[];
  createdAt: string;
  updatedAt: string;
}

interface QAPhoto {
  id: string;
  qaEntryId: string;
  fileUrl: string;
  thumbnailUrl?: string;
  description?: string;
  originalName?: string;
  fileSize?: number;
  mimeType?: string;
  createdAt: string;
  uploadedBy?: {
    id: string;
    name: string;
  };
}

interface QAMaterialUsage {
  id: string;
  qaEntryId: string;
  pricebookItemId: string;
  quantity: number;
  actualCost?: string;
  unitOfMeasure?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  pricebookItem?: {
    id: string;
    itemNumber: string;
    name: string;
    description: string;
    unit: string;
    unitPrice: number;
    basePrice?: string;
    category?: string;
    sku?: string;
  };
}

interface QAEntryDetailModalProps {
  show: boolean;
  onHide: () => void;
  entry: QAEntry;
}

export function QAEntryDetailModal({ show, onHide, entry }: QAEntryDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullEntry, setFullEntry] = useState<QAEntry | null>(null);
  const [activeTab, setActiveTab] = useState('details');

  useEffect(() => {
    if (show && entry) {
      loadFullEntryDetails();
    }
  }, [show, entry]);

  const loadFullEntryDetails = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/proxy/qa/entries/${entry.id}`);
      if (!response.ok) {
        throw new Error('Failed to load entry details');
      }

      const data = await response.json();
      setFullEntry(data);
    } catch (err) {
      console.error('Error loading entry details:', err);
      setError('Failed to load entry details. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants = {
      PENDING: 'secondary',
      IN_PROGRESS: 'warning',
      COMPLETED: 'success',
      APPROVED: 'primary',
      REJECTED: 'danger'
    };

    const labels = {
      PENDING: 'Pending',
      IN_PROGRESS: 'In Progress',
      COMPLETED: 'Completed',
      APPROVED: 'Approved',
      REJECTED: 'Rejected'
    };

    return (
      <Badge bg={variants[status as keyof typeof variants] as any}>
        {labels[status as keyof typeof labels]}
      </Badge>
    );
  };

  const getCompletionBadge = (percentage?: number) => {
    const pct = percentage ?? 0;
    let variant = 'danger';
    if (pct >= 75) variant = 'success';
    else if (pct >= 50) variant = 'warning';
    else if (pct >= 25) variant = 'info';

    return (
      <Badge bg={variant as any} className="fs-6">
        {pct.toFixed(1)}%
      </Badge>
    );
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatDateOnly = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const entryToShow = fullEntry || entry;

  return (
    <Modal show={show} onHide={onHide} size="xl" centered>
      <Modal.Header closeButton>
        <Modal.Title>
          QA Entry Details - {entryToShow.entryNumber}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body>
        {loading && (
          <div className="d-flex justify-content-center py-4">
            <Spinner animation="border" />
          </div>
        )}

        {error && (
          <Alert variant="danger" className="mb-3">
            {error}
          </Alert>
        )}

        {!loading && entryToShow && (
          <div>
            {/* Header Information */}
            <Card className="mb-4">
              <Card.Body>
                <Row>
                  <Col md={6}>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Project</h6>
                      <div className="fw-semibold">{entryToShow.project?.name || 'Unknown Project'}</div>
                    </div>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Date</h6>
                      <div>{formatDateOnly(entryToShow.date)}</div>
                    </div>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Area Completed</h6>
                      <div className="fw-semibold">{entryToShow.areaCompleted}</div>
                    </div>
                  </Col>
                  <Col md={6}>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Status</h6>
                      {getStatusBadge(entryToShow.status || 'PENDING')}
                    </div>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Completion</h6>
                      {getCompletionBadge(entryToShow.completionPercentage)}
                    </div>
                    <div className="mb-3">
                      <h6 className="text-muted mb-1">Created By</h6>
                      <div>{entryToShow.createdBy?.name || 'Unknown'}</div>
                      <small className="text-muted">{(entryToShow.createdBy as any)?.email}</small>
                    </div>
                  </Col>
                </Row>

                {entryToShow.description && (
                  <div className="mb-3">
                    <h6 className="text-muted mb-1">Description</h6>
                    <div>{entryToShow.description}</div>
                  </div>
                )}

                {entryToShow.notes && (
                  <div className="mb-0">
                    <h6 className="text-muted mb-1">Notes</h6>
                    <div>{entryToShow.notes}</div>
                  </div>
                )}
              </Card.Body>
            </Card>

            {/* Tabbed Content */}
            <Tab.Container activeKey={activeTab} onSelect={(k) => setActiveTab(k || 'details')}>
              <Card>
                <Card.Header>
                  <Nav variant="tabs" className="card-header-tabs">
                    <Nav.Item>
                      <Nav.Link eventKey="details">
                        <i className="bi bi-info-circle me-2"></i>
                        Details
                      </Nav.Link>
                    </Nav.Item>
                    <Nav.Item>
                      <Nav.Link eventKey="photos">
                        <i className="bi bi-camera me-2"></i>
                        Photos ({entryToShow.photos?.length || 0})
                      </Nav.Link>
                    </Nav.Item>
                    <Nav.Item>
                      <Nav.Link eventKey="materials">
                        <i className="bi bi-box me-2"></i>
                        Materials ({entryToShow.materialUsage?.length || 0})
                      </Nav.Link>
                    </Nav.Item>
                  </Nav>
                </Card.Header>

                <Card.Body>
                  <Tab.Content>
                    <Tab.Pane eventKey="details">
                      <Row>
                        <Col md={6}>
                          <div className="mb-3">
                            <h6 className="text-muted mb-2">Entry Information</h6>
                            <table className="table table-borderless table-sm">
                              <tbody>
                                <tr>
                                  <td className="text-muted">Entry Number:</td>
                                  <td className="fw-semibold">{entryToShow.entryNumber}</td>
                                </tr>
                                <tr>
                                  <td className="text-muted">Created:</td>
                                  <td>{formatDate(entryToShow.createdAt)}</td>
                                </tr>
                                <tr>
                                  <td className="text-muted">Last Updated:</td>
                                  <td>{formatDate(entryToShow.updatedAt)}</td>
                                </tr>
                                <tr>
                                  <td className="text-muted">Photos:</td>
                                  <td>
                                    <Badge bg="info">
                                      {entryToShow.photos?.length || 0} photos
                                    </Badge>
                                  </td>
                                </tr>
                                <tr>
                                  <td className="text-muted">Materials:</td>
                                  <td>
                                    <Badge bg="warning">
                                      {entryToShow.materialUsage?.length || 0} items
                                    </Badge>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </Col>
                        <Col md={6}>
                          <div className="mb-3">
                            <h6 className="text-muted mb-2">Progress Overview</h6>
                            <div className="d-flex align-items-center mb-3">
                              <div className="flex-grow-1">
                                <div className="progress">
                                  <div 
                                    className="progress-bar" 
                                    role="progressbar" 
                                    style={{ width: `${entryToShow.completionPercentage}%` }}
                                    aria-valuenow={entryToShow.completionPercentage}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                  ></div>
                                </div>
                              </div>
                              <div className="ms-3">
                                {getCompletionBadge(entryToShow.completionPercentage)}
                              </div>
                            </div>
                            
                            <div className="mb-3">
                              <h6 className="text-muted mb-2">Status History</h6>
                              <div className="d-flex align-items-center">
                                <div className="me-3">
                                  {getStatusBadge(entryToShow.status || 'PENDING')}
                                </div>
                                <small className="text-muted">
                                  Last updated: {formatDate(entryToShow.updatedAt)}
                                </small>
                              </div>
                            </div>
                          </div>
                        </Col>
                      </Row>
                    </Tab.Pane>

                    <Tab.Pane eventKey="photos">
                      <PhotoGallery 
                        qaEntryId={entryToShow.id}
                        photos={entryToShow.photos || []}
                        onPhotosUpdated={loadFullEntryDetails}
                      />
                    </Tab.Pane>

                    <Tab.Pane eventKey="materials">
                      <MaterialUsageTable
                        qaEntryId={entryToShow.id}
                        materialUsage={entryToShow.materialUsage || []}
                        onMaterialsUpdated={loadFullEntryDetails}
                      />
                    </Tab.Pane>
                  </Tab.Content>
                </Card.Body>
              </Card>
            </Tab.Container>
          </div>
        )}
      </Modal.Body>

      <Modal.Footer>
        <Button variant="secondary" onClick={onHide}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}