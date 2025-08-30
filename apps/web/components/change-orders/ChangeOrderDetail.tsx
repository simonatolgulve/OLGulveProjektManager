'use client';

import { useState, useEffect } from 'react';
import { 
  Card, 
  Row, 
  Col, 
  Badge, 
  Button, 
  Table, 
  Alert,
  Spinner 
} from 'react-bootstrap';

// Type definitions - should come from @olgulve/shared/types but there's a build issue
type ChangeOrderStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

interface ChangeOrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes?: string;
  discount?: number;
}

interface User {
  id: string;
  name?: string;
  email: string;
}

interface Project {
  id: string;
  name: string;
  address?: string;
}

interface ChangeOrderWithRelations {
  id: string;
  changeOrderNumber: string;
  status: ChangeOrderStatus;
  version: number;
  title: string;
  description?: string;
  project?: Project;
  validUntil?: string;
  items: ChangeOrderItem[];
  subtotal?: string;
  discount?: number;
  taxAmount?: string;
  totalAmount?: number;
  notes?: string;
  createdBy?: User;
  sentAt?: string;
  sentBy?: User;
  approvedAt?: string;
  approvedBy?: User;
  rejectedAt?: string;
  rejectedBy?: User;
  createdAt: string;
  updatedAt: string;
}

// Status configuration
const STATUS_CONFIG = {
  'DRAFT': { label: 'Udkast', variant: 'secondary' as const },
  'SENT': { label: 'Sendt', variant: 'primary' as const },
  'APPROVED': { label: 'Godkendt', variant: 'success' as const },
  'REJECTED': { label: 'Afvist', variant: 'danger' as const },
  'EXPIRED': { label: 'Udløbet', variant: 'warning' as const }
};

interface ChangeOrderDetailProps {
  changeOrderId: string;
  onEdit?: (changeOrder: ChangeOrderWithRelations) => void;
  onBack?: () => void;
}

export function ChangeOrderDetail({ 
  changeOrderId, 
  onEdit, 
  onBack 
}: ChangeOrderDetailProps) {
  const [changeOrder, setChangeOrder] = useState<ChangeOrderWithRelations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch change order details
  useEffect(() => {
    const fetchChangeOrder = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch(`/api/proxy/change-orders/${changeOrderId}`);
        
        if (!response.ok) {
          throw new Error('Failed to fetch change order');
        }

        const result = await response.json();
        setChangeOrder(result.data);
      } catch (err) {
        console.error('Error fetching change order:', err);
        setError(err instanceof Error ? err.message : 'Failed to fetch change order');
      } finally {
        setLoading(false);
      }
    };

    if (changeOrderId) {
      fetchChangeOrder();
    }
  }, [changeOrderId]);

  // Handle PDF generation
  const handleGeneratePDF = async () => {
    if (!changeOrder) return;

    try {
      const response = await fetch(`/api/proxy/change-orders/${changeOrder.id}/generate-pdf`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to generate PDF');
      }

      // Create download link
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${changeOrder.changeOrderNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error('Error generating PDF:', err);
      setError(err instanceof Error ? err.message : 'Failed to generate PDF');
    }
  };

  // Handle status transitions
  const handleStatusChange = async (action: 'send' | 'approve' | 'reject') => {
    if (!changeOrder) return;

    try {
      const response = await fetch(`/api/proxy/change-orders/${changeOrder.id}/${action}`, {
        method: 'POST',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Failed to ${action} change order`);
      }

      // Refresh the change order data
      const updatedResponse = await fetch(`/api/proxy/change-orders/${changeOrder.id}`);
      if (updatedResponse.ok) {
        const result = await updatedResponse.json();
        setChangeOrder(result.data);
      }
    } catch (err) {
      console.error(`Error ${action}ing change order:`, err);
      setError(err instanceof Error ? err.message : `Failed to ${action} change order`);
    }
  };

  // Format currency
  const formatCurrency = (amount: string | number) => {
    const value = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(value);
  };

  // Format date
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Loading...</span>
        </Spinner>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="danger">
        <Alert.Heading>Fejl</Alert.Heading>
        <p>{error}</p>
        {onBack && (
          <Button variant="outline-danger" onClick={onBack}>
            Gå tilbage
          </Button>
        )}
      </Alert>
    );
  }

  if (!changeOrder) {
    return (
      <Alert variant="warning">
        <Alert.Heading>Ikke fundet</Alert.Heading>
        <p>Aftalesedlen blev ikke fundet.</p>
        {onBack && (
          <Button variant="outline-warning" onClick={onBack}>
            Gå tilbage
          </Button>
        )}
      </Alert>
    );
  }

  return (
    <div>
      {/* Header */}
      <Card className="mb-4">
        <Card.Header>
          <Row className="align-items-center">
            <Col>
              <div className="d-flex align-items-center gap-3">
                {onBack && (
                  <Button variant="outline-secondary" size="sm" onClick={onBack}>
                    ← Tilbage
                  </Button>
                )}
                <div>
                  <h4 className="mb-1">
                    Aftaleseddel {changeOrder.changeOrderNumber}
                    <Badge 
                      bg={STATUS_CONFIG[changeOrder.status].variant}
                      className="ms-3"
                    >
                      {STATUS_CONFIG[changeOrder.status].label}
                    </Badge>
                  </h4>
                  <p className="text-muted mb-0">Version {changeOrder.version}</p>
                </div>
              </div>
            </Col>
            <Col xs="auto">
              <div className="d-flex gap-2">
                <Button variant="outline-primary" onClick={handleGeneratePDF}>
                  Download PDF
                </Button>
                
                {/* Status-specific action buttons */}
                {changeOrder.status === 'DRAFT' && (
                  <>
                    {onEdit && (
                      <Button variant="outline-secondary" onClick={() => onEdit(changeOrder)}>
                        Rediger
                      </Button>
                    )}
                    <Button variant="primary" onClick={() => handleStatusChange('send')}>
                      Send til godkendelse
                    </Button>
                  </>
                )}
                
                {changeOrder.status === 'SENT' && (
                  <>
                    <Button variant="success" onClick={() => handleStatusChange('approve')}>
                      Godkend
                    </Button>
                    <Button variant="danger" onClick={() => handleStatusChange('reject')}>
                      Afvis
                    </Button>
                  </>
                )}
                
                {changeOrder.status === 'REJECTED' && (
                  <Button variant="warning" onClick={() => handleStatusChange('send')}>
                    Send igen
                  </Button>
                )}
              </div>
            </Col>
          </Row>
        </Card.Header>
      </Card>

      <Row>
        <Col md={8}>
          {/* Basic Information */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Grundlæggende oplysninger</h5>
            </Card.Header>
            <Card.Body>
              <Row>
                <Col md={6}>
                  <div className="mb-3">
                    <strong className="text-muted d-block">Titel</strong>
                    <p className="mb-0">{changeOrder.title}</p>
                  </div>
                  {changeOrder.description && (
                    <div className="mb-3">
                      <strong className="text-muted d-block">Beskrivelse</strong>
                      <p className="mb-0">{changeOrder.description}</p>
                    </div>
                  )}
                </Col>
                <Col md={6}>
                  <div className="mb-3">
                    <strong className="text-muted d-block">Projekt</strong>
                    <p className="mb-0">{changeOrder.project?.name}</p>
                    {changeOrder.project?.address && (
                      <small className="text-muted">{changeOrder.project.address}</small>
                    )}
                  </div>
                  {changeOrder.validUntil && (
                    <div className="mb-3">
                      <strong className="text-muted d-block">Gyldig til</strong>
                      <p className="mb-0">{formatDate(changeOrder.validUntil)}</p>
                    </div>
                  )}
                </Col>
              </Row>
            </Card.Body>
          </Card>

          {/* Line Items */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Linjer</h5>
            </Card.Header>
            <Card.Body className="p-0">
              <Table className="mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Beskrivelse</th>
                    <th className="text-center">Antal</th>
                    <th className="text-end">Enhedspris</th>
                    <th className="text-center">Rabat</th>
                    <th className="text-end">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {changeOrder.items.map((item, index) => (
                    <tr key={index}>
                      <td>
                        <div>
                          <strong>{item.description}</strong>
                          {item.notes && (
                            <div className="text-muted small mt-1">
                              <em>{item.notes}</em>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="text-center">
                        {item.quantity.toLocaleString('da-DK')}
                      </td>
                      <td className="text-end">
                        {formatCurrency(item.unitPrice)}
                      </td>
                      <td className="text-center">
                        {item.discount && item.discount > 0 ? `${item.discount}%` : '-'}
                      </td>
                      <td className="text-end">
                        <strong>{formatCurrency(item.totalPrice)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card.Body>
          </Card>

          {/* Notes */}
          {changeOrder.notes && (
            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">Bemærkninger</h5>
              </Card.Header>
              <Card.Body>
                <p className="mb-0">{changeOrder.notes}</p>
              </Card.Body>
            </Card>
          )}

          {/* Audit Trail */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Historik</h5>
            </Card.Header>
            <Card.Body>
              <div className="timeline">
                <div className="timeline-item">
                  <div className="timeline-marker bg-primary"></div>
                  <div className="timeline-content">
                    <h6 className="mb-1">Oprettet</h6>
                    <p className="mb-1">
                      {formatDate(changeOrder.createdAt)} af{' '}
                      {changeOrder.createdBy?.name || changeOrder.createdBy?.email}
                    </p>
                  </div>
                </div>
                
                {changeOrder.sentAt && (
                  <div className="timeline-item">
                    <div className="timeline-marker bg-info"></div>
                    <div className="timeline-content">
                      <h6 className="mb-1">Sendt</h6>
                      <p className="mb-1">{formatDate(changeOrder.sentAt)}</p>
                    </div>
                  </div>
                )}

                {changeOrder.approvedAt && changeOrder.approvedBy && (
                  <div className="timeline-item">
                    <div className="timeline-marker bg-success"></div>
                    <div className="timeline-content">
                      <h6 className="mb-1">Godkendt</h6>
                      <p className="mb-1">
                        {formatDate(changeOrder.approvedAt)} af{' '}
                        {changeOrder.approvedBy.name || changeOrder.approvedBy.email}
                      </p>
                    </div>
                  </div>
                )}

                {changeOrder.rejectedAt && (
                  <div className="timeline-item">
                    <div className="timeline-marker bg-danger"></div>
                    <div className="timeline-content">
                      <h6 className="mb-1">Afvist</h6>
                      <p className="mb-1">{formatDate(changeOrder.rejectedAt)}</p>
                    </div>
                  </div>
                )}
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={4}>
          {/* Totals Summary */}
          <Card className="mb-4 sticky-top" style={{ top: '20px' }}>
            <Card.Header>
              <h5 className="mb-0">Totaler</h5>
            </Card.Header>
            <Card.Body>
              <div className="d-flex justify-content-between mb-2">
                <span>Subtotal (ekskl. moms):</span>
                <strong>{formatCurrency(changeOrder.subtotal || '0')}</strong>
              </div>
              {changeOrder.discount && changeOrder.discount > 0 && (
                <div className="d-flex justify-content-between mb-2 text-success">
                  <span>Rabat ({changeOrder.discount}%):</span>
                  <strong>
                    -{formatCurrency((parseFloat(changeOrder.subtotal || '0') * changeOrder.discount / 100).toString())}
                  </strong>
                </div>
              )}
              <div className="d-flex justify-content-between mb-2">
                <span>Moms (25%):</span>
                <strong>{formatCurrency(changeOrder.taxAmount || '0')}</strong>
              </div>
              <hr />
              <div className="d-flex justify-content-between">
                <span className="h5 mb-0">Total (inkl. moms):</span>
                <strong className="h5 mb-0 text-primary">
                  {formatCurrency(changeOrder.totalAmount || 0)}
                </strong>
              </div>
            </Card.Body>
          </Card>

          {/* Status Information */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Status</h5>
            </Card.Header>
            <Card.Body>
              <div className="text-center">
                <Badge 
                  bg={STATUS_CONFIG[changeOrder.status].variant}
                  className="fs-6 px-3 py-2"
                >
                  {STATUS_CONFIG[changeOrder.status].label}
                </Badge>
                
                {changeOrder.status === 'DRAFT' && (
                  <div className="mt-3">
                    <small className="text-muted">
                      Aftalesedlen er stadig i udkast og kan redigeres. Send til godkendelse når den er klar.
                    </small>
                  </div>
                )}
                
                {changeOrder.status === 'SENT' && (
                  <div className="mt-3">
                    <small className="text-muted">
                      Aftalesedlen er sendt til godkendelse og afventer svar. Den kan godkendes eller afvises.
                    </small>
                    {changeOrder.sentAt && (
                      <div className="mt-2">
                        <small className="text-muted">
                          Sendt: {formatDate(changeOrder.sentAt)}
                        </small>
                      </div>
                    )}
                  </div>
                )}
                
                {changeOrder.status === 'APPROVED' && (
                  <div className="mt-3">
                    <small className="text-success">
                      Aftalesedlen er godkendt og kan nu gennemføres.
                    </small>
                    {changeOrder.approvedAt && changeOrder.approvedBy && (
                      <div className="mt-2">
                        <small className="text-muted">
                          Godkendt: {formatDate(changeOrder.approvedAt)} af {changeOrder.approvedBy.name || changeOrder.approvedBy.email}
                        </small>
                      </div>
                    )}
                  </div>
                )}
                
                {changeOrder.status === 'REJECTED' && (
                  <div className="mt-3">
                    <small className="text-danger">
                      Aftalesedlen er afvist. Den kan sendes igen efter eventuelle rettelser.
                    </small>
                    {changeOrder.rejectedAt && (
                      <div className="mt-2">
                        <small className="text-muted">
                          Afvist: {formatDate(changeOrder.rejectedAt)}
                        </small>
                      </div>
                    )}
                  </div>
                )}

                {changeOrder.status === 'EXPIRED' && (
                  <div className="mt-3">
                    <small className="text-warning">
                      Aftalesedlen er udløbet. Der kan oprettes en ny version.
                    </small>
                  </div>
                )}
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <style jsx>{`
        .timeline {
          position: relative;
          padding-left: 30px;
        }
        
        .timeline::before {
          content: '';
          position: absolute;
          left: 15px;
          top: 0;
          height: 100%;
          width: 2px;
          background: #dee2e6;
        }
        
        .timeline-item {
          position: relative;
          margin-bottom: 20px;
        }
        
        .timeline-marker {
          position: absolute;
          left: -23px;
          top: 4px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          border: 3px solid #fff;
          box-shadow: 0 0 0 2px #dee2e6;
        }
        
        .timeline-content h6 {
          margin-bottom: 4px;
          color: #495057;
        }
        
        .timeline-content p {
          margin-bottom: 0;
          color: #6c757d;
          font-size: 0.875rem;
        }
      `}</style>
    </div>
  );
}