'use client';

import { useState, useEffect } from 'react';
import { 
  Card, 
  Table, 
  Button, 
  Badge, 
  Form, 
  Row, 
  Col, 
  Pagination, 
  Alert,
  Spinner,
  Dropdown,
  Modal
} from 'react-bootstrap';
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

interface ChangeOrderWithRelations extends ChangeOrder {
  project?: Project;
  createdBy?: User;
  sentAt?: string;
  sentBy?: User;
  approvedAt?: string;
  approvedBy?: User;
  rejectedAt?: string;
  rejectedBy?: User;
}

interface ChangeOrderQueryParams {
  page?: number;
  limit?: number;
  status?: ChangeOrderStatus;
  projectId?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
}

interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Status display mapping with colors
const STATUS_CONFIG = {
  'DRAFT': { label: 'Udkast', variant: 'secondary' as const },
  'SENT': { label: 'Sendt', variant: 'primary' as const },
  'APPROVED': { label: 'Godkendt', variant: 'success' as const },
  'REJECTED': { label: 'Afvist', variant: 'danger' as const },
  'EXPIRED': { label: 'Udløbet', variant: 'warning' as const }
};

interface ChangeOrderListProps {
  projectId?: string;
  onEdit?: (changeOrder: ChangeOrder) => void;
  onView?: (changeOrder: ChangeOrder) => void;
  onCreate?: () => void;
  showCreateButton?: boolean;
}

export function ChangeOrderList({ 
  projectId,
  onEdit,
  onView,
  onCreate,
  showCreateButton = true
}: ChangeOrderListProps) {
  const [changeOrders, setChangeOrders] = useState<ChangeOrderWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0
  });
  const [filters, setFilters] = useState<ChangeOrderQueryParams>({
    page: 1,
    limit: 20,
    status: undefined,
    projectId,
    search: ''
  });
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [changeOrderToDelete, setChangeOrderToDelete] = useState<ChangeOrder | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Format currency helper
  const formatCurrency = (amount: string | number | undefined) => {
    if (amount === undefined || amount === null) return 'DKK 0';
    const value = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(value);
  };

  // Format date helper
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  // Fetch change orders
  const fetchChangeOrders = async () => {
    try {
      setLoading(true);
      setError(null);

      const searchParams = new URLSearchParams();
      if (filters.page) searchParams.set('page', filters.page.toString());
      if (filters.limit) searchParams.set('limit', filters.limit.toString());
      if (filters.status) searchParams.set('status', filters.status);
      if (filters.projectId) searchParams.set('projectId', filters.projectId);
      if (filters.search) searchParams.set('search', filters.search);

      const response = await fetch(`/api/proxy/change-orders?${searchParams.toString()}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch change orders');
      }

      const result = await response.json();
      const data = result.data as { 
        changeOrders: ChangeOrderWithRelations[]; 
        pagination: typeof pagination 
      };
      
      setChangeOrders(data.changeOrders);
      setPagination(data.pagination);
    } catch (err) {
      console.error('Error fetching change orders:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch change orders');
    } finally {
      setLoading(false);
    }
  };

  // Fetch data on mount and filter changes
  useEffect(() => {
    fetchChangeOrders();
  }, [filters]);

  // Handle search
  const handleSearch = (searchTerm: string) => {
    setFilters(prev => ({
      ...prev,
      search: searchTerm,
      page: 1
    }));
  };

  // Handle status filter
  const handleStatusFilter = (status: ChangeOrderStatus | 'all') => {
    setFilters(prev => ({
      ...prev,
      status: status === 'all' ? undefined : status,
      page: 1
    }));
  };

  // Handle pagination
  const handlePageChange = (newPage: number) => {
    setFilters(prev => ({
      ...prev,
      page: newPage
    }));
  };

  // Handle delete
  const handleDeleteClick = (changeOrder: ChangeOrder) => {
    setChangeOrderToDelete(changeOrder);
    setShowDeleteModal(true);
  };

  const handleDeleteConfirm = async () => {
    if (!changeOrderToDelete) return;

    try {
      setDeleteLoading(true);
      
      const response = await fetch(`/api/proxy/change-orders/${changeOrderToDelete.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to delete change order');
      }

      // Refresh the list
      await fetchChangeOrders();
      
      setShowDeleteModal(false);
      setChangeOrderToDelete(null);
    } catch (err) {
      console.error('Error deleting change order:', err);
      setError(err instanceof Error ? err.message : 'Failed to delete change order');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Handle PDF generation
  const handleGeneratePDF = async (changeOrder: ChangeOrder) => {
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


  if (loading && changeOrders.length === 0) {
    return (
      <div className="d-flex justify-content-center py-5">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Loading...</span>
        </Spinner>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {/* Header and Filters */}
      <Card className="mb-4">
        <Card.Header>
          <Row className="align-items-center">
            <Col>
              <h5 className="mb-0">
                Aftalesedler 
                {projectId && ' for dette projekt'}
                {pagination.total > 0 && ` (${pagination.total})`}
              </h5>
            </Col>
            <Col xs="auto">
              {showCreateButton && (
                <Button variant="primary" onClick={onCreate}>
                  Ny aftaleseddel
                </Button>
              )}
            </Col>
          </Row>
        </Card.Header>
        <Card.Body>
          <Row>
            <Col md={6}>
              <Form.Group>
                <Form.Label>Søg</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="Søg efter titel, beskrivelse eller nummer..."
                  value={filters.search || ''}
                  onChange={(e) => handleSearch(e.target.value)}
                />
              </Form.Group>
            </Col>
            <Col md={3}>
              <Form.Group>
                <Form.Label>Status</Form.Label>
                <Form.Select
                  value={filters.status || 'all'}
                  onChange={(e) => handleStatusFilter(e.target.value as ChangeOrderStatus | 'all')}
                >
                  <option value="all">Alle statusser</option>
                  {Object.entries(STATUS_CONFIG).map(([status, config]) => (
                    <option key={status} value={status}>
                      {config.label}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {/* Change Orders Table */}
      <Card>
        <Card.Body className="p-0">
          {changeOrders.length === 0 ? (
            <div className="text-center py-5">
              <p className="text-muted mb-3">Ingen aftalesedler fundet</p>
              {showCreateButton && (
                <Button variant="outline-primary" onClick={onCreate}>
                  Opret din første aftaleseddel
                </Button>
              )}
            </div>
          ) : (
            <>
              <Table responsive hover className="mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Nummer</th>
                    <th>Titel</th>
                    {!projectId && <th>Projekt</th>}
                    <th>Status</th>
                    <th>Total</th>
                    <th>Oprettet</th>
                    <th>Handlinger</th>
                  </tr>
                </thead>
                <tbody>
                  {changeOrders.map((changeOrder) => (
                    <tr key={changeOrder.id}>
                      <td>
                        <strong className="text-primary">
                          {changeOrder.changeOrderNumber}
                        </strong>
                        <small className="d-block text-muted">
                          v{changeOrder.version}
                        </small>
                      </td>
                      <td>
                        <div>
                          <strong>{changeOrder.title}</strong>
                          {changeOrder.description && (
                            <small className="d-block text-muted">
                              {changeOrder.description.substring(0, 100)}
                              {changeOrder.description.length > 100 && '...'}
                            </small>
                          )}
                        </div>
                      </td>
                      {!projectId && (
                        <td>
                          <div>
                            <strong>{changeOrder.project?.name}</strong>
                            {changeOrder.project?.address && (
                              <small className="d-block text-muted">
                                {changeOrder.project.address}
                              </small>
                            )}
                          </div>
                        </td>
                      )}
                      <td>
                        <Badge bg={STATUS_CONFIG[changeOrder.status].variant}>
                          {STATUS_CONFIG[changeOrder.status].label}
                        </Badge>
                      </td>
                      <td>
                        <strong>{formatCurrency(changeOrder.totalAmount)}</strong>
                      </td>
                      <td>
                        <div>
                          <small>{formatDate(changeOrder.createdAt)}</small>
                          <small className="d-block text-muted">
                            af {changeOrder.createdBy?.name || changeOrder.createdBy?.email}
                          </small>
                        </div>
                      </td>
                      <td>
                        <Dropdown>
                          <Dropdown.Toggle variant="outline-secondary" size="sm">
                            Handlinger
                          </Dropdown.Toggle>
                          <Dropdown.Menu>
                            <Dropdown.Item onClick={() => onView?.(changeOrder)}>
                              Vis detaljer
                            </Dropdown.Item>
                            {changeOrder.status === 'DRAFT' && (
                              <Dropdown.Item onClick={() => onEdit?.(changeOrder)}>
                                Rediger
                              </Dropdown.Item>
                            )}
                            <Dropdown.Divider />
                            <Dropdown.Item onClick={() => handleGeneratePDF(changeOrder)}>
                              Download PDF
                            </Dropdown.Item>
                            <Dropdown.Divider />
                            {changeOrder.status === 'DRAFT' && (
                              <Dropdown.Item 
                                onClick={() => handleDeleteClick(changeOrder)}
                                className="text-danger"
                              >
                                Slet
                              </Dropdown.Item>
                            )}
                          </Dropdown.Menu>
                        </Dropdown>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div className="d-flex justify-content-between align-items-center p-3 border-top">
                  <small className="text-muted">
                    Viser {((pagination.page - 1) * pagination.limit) + 1} til{' '}
                    {Math.min(pagination.page * pagination.limit, pagination.total)} af{' '}
                    {pagination.total} resultater
                  </small>
                  <Pagination size="sm" className="mb-0">
                    <Pagination.Prev 
                      disabled={pagination.page <= 1}
                      onClick={() => handlePageChange(pagination.page - 1)}
                    />
                    {[...Array(Math.min(pagination.totalPages, 5))].map((_, i) => {
                      const pageNum = i + 1;
                      return (
                        <Pagination.Item
                          key={pageNum}
                          active={pageNum === pagination.page}
                          onClick={() => handlePageChange(pageNum)}
                        >
                          {pageNum}
                        </Pagination.Item>
                      );
                    })}
                    <Pagination.Next 
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => handlePageChange(pagination.page + 1)}
                    />
                  </Pagination>
                </div>
              )}
            </>
          )}
        </Card.Body>
      </Card>

      {/* Delete Confirmation Modal */}
      <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Bekræft sletning</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            Er du sikker på, at du vil slette aftaleseddel <strong>{changeOrderToDelete?.changeOrderNumber}</strong>?
          </p>
          <p className="text-muted">Denne handling kan ikke fortrydes.</p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Annuller
          </Button>
          <Button 
            variant="danger" 
            onClick={handleDeleteConfirm}
            disabled={deleteLoading}
          >
            {deleteLoading ? (
              <>
                <Spinner size="sm" className="me-2" />
                Sletter...
              </>
            ) : (
              'Slet aftaleseddel'
            )}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}