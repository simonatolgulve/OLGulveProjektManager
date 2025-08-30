'use client';

import { useState, useEffect } from 'react';
import { Container, Row, Col, Table, Spinner, Alert, Badge, Button, Pagination } from 'react-bootstrap';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadModal } from './components/LeadModal';
import { useTranslation } from '@/lib/i18n';

// Type definitions - should come from @olgulve/shared/types but there's a build issue
type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';

interface Lead {
  id: string;
  leadNumber?: string;
  status: LeadStatus;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  squareMeters?: number;
  roomCount?: number;
  floorCount?: number;
  hasElevator?: boolean;
  hasCarpetFloors?: boolean;
  estimatedProjectValue?: number;
  notes?: string;
  assignedToId?: string;
  createdAt: string;
  updatedAt: string;
}

interface LeadsResponse {
  leads: Lead[];
  total: number;
  page: number;
  limit: number;
}

interface ErrorState {
  message: string;
  details?: string;
}

const StatusBadge = ({ status }: { status: Lead['status'] }) => {
  const { t } = useTranslation();
  const statusConfig = {
    NEW: { variant: 'primary', label: t('status_new') },
    CONTACTED: { variant: 'info', label: t('status_contacted') },
    QUALIFIED: { variant: 'success', label: t('status_qualified') },
    PROPOSAL: { variant: 'warning', label: t('status_proposal') },
    NEGOTIATION: { variant: 'warning', label: t('status_negotiation') },
    CLOSED_WON: { variant: 'success', label: t('status_closed_won') },
    CLOSED_LOST: { variant: 'secondary', label: t('status_closed_lost') }
  };

  const config = statusConfig[status] || { variant: 'secondary', label: status || 'Unknown' };
  return <Badge bg={config.variant}>{config.label}</Badge>;
};

const formatDate = (dateString: string): string => {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

export default function SalesLeadsPage() {
  const { t } = useTranslation();
  const { data: session, status } = useSession();
  const router = useRouter();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ErrorState | null>(null);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 10
  });
  
  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [selectedLead, setSelectedLead] = useState<Lead | undefined>(undefined);

  const fetchLeads = async (page: number = 1) => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/proxy/leads?page=${page}&limit=${pagination.limit}`);
      
      if (!response.ok) {
        throw new Error(`Failed to load leads: ${response.status} ${response.statusText}`);
      }

      const data: LeadsResponse = await response.json();
      
      // Transform API response to match frontend format
      const transformedLeads = data.leads.map((lead: any) => ({
        ...lead,
        name: `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || lead.email,
        // Keep other fields as-is
      }));
      
      setLeads(transformedLeads);
      setPagination({
        total: data.total,
        page: data.page,
        limit: data.limit
      });
    } catch (err) {
      console.error('Error fetching leads:', err);
      setError({
        message: 'Error loading leads',
        details: err instanceof Error ? err.message : 'Unknown error occurred'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  const handlePageChange = (page: number) => {
    fetchLeads(page);
  };

  // Modal handlers
  const handleAddLead = () => {
    setModalMode('create');
    setSelectedLead(undefined);
    setShowModal(true);
  };

  const handleEditLead = (lead: Lead) => {
    setModalMode('edit');
    // Ensure the lead has the combined name field for the form
    const leadForEdit = {
      ...lead,
      name: lead.name || `${(lead as any).firstName || ''} ${(lead as any).lastName || ''}`.trim()
    };
    setSelectedLead(leadForEdit);
    setShowModal(true);
  };

  const handleViewLead = (lead: Lead) => {
    // Navigate to a detail view page - for now, we'll use the edit modal in read-only mode
    // TODO: Create a dedicated detail page at /dashboard/sales-leads/[id]
    router.push(`/dashboard/sales-leads/${lead.id}`);
  };

  const handleModalSuccess = (savedLead: any) => {
    // Refresh the leads list
    fetchLeads(pagination.page);
    
    // Show success message (could be replaced with toast notification)
    // Lead saved successfully - savedLead contains the saved data
  };

  const handleModalClose = () => {
    setShowModal(false);
    setSelectedLead(undefined);
  };

  // Move useEffect before conditional returns
  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    }
  }, [status, router]);

  // Redirect if not authenticated (AFTER all hooks)
  if (status === 'loading') {
    return (
      <Container className="mt-4">
        <div className="d-flex justify-content-center">
          <Spinner animation="border" role="status">
            <span className="visually-hidden">{t('loading')}</span>
          </Spinner>
        </div>
      </Container>
    );
  }

  if (status === 'unauthenticated') {
    return null;
  }

  if (loading) {
    return (
      <Container className="mt-4">
        <Row>
          <Col>
            <div className="d-flex justify-content-center" role="status">
              <Spinner animation="border">
                <span className="visually-hidden">{t('loading_leads')}</span>
              </Spinner>
            </div>
            <div className="text-center mt-2">
              {t('loading_leads')}
            </div>
          </Col>
        </Row>
      </Container>
    );
  }

  if (error) {
    return (
      <Container className="mt-4">
        <Row>
          <Col>
            <Alert variant="danger" role="alert">
              <Alert.Heading>{error.message}</Alert.Heading>
              {error.details && <p className="mb-0">{error.details}</p>}
            </Alert>
          </Col>
        </Row>
      </Container>
    );
  }

  const totalPages = Math.ceil(pagination.total / pagination.limit);
  const shouldShowPagination = pagination.total > pagination.limit;

  return (
    <AppLayout>
      <Container fluid className="py-4">
        <Row>
          <Col>
            <div className="d-flex justify-content-between align-items-center mb-4">
              <div>
                <h1>{t('sales_leads')}</h1>
                <p className="text-muted">{t('manage_sales_leads')}</p>
              </div>
              <Button variant="primary" onClick={handleAddLead} data-testid="new-lead-button">
                ➕ {t('add_new_lead')}
              </Button>
            </div>

            {leads.length === 0 ? (
              <Alert variant="info" className="text-center py-5" data-testid="no-leads-message">
                <div style={{ fontSize: '3rem', marginBottom: 'var(--space-4)' }}>
                  📊
                </div>
                <Alert.Heading>{t('no_leads_found')}</Alert.Heading>
                <p>{t('start_by_adding_lead')}</p>
              </Alert>
            ) : (
              <>
                <div className="table-responsive" data-testid="leads-table-container">
                  <Table hover data-testid="leads-table">
                    <thead>
                      <tr>
                        <th>{t('name')}</th>
                        <th>{t('email')}</th>
                        <th className="d-none d-md-table-cell">{t('phone')}</th>
                        <th className="d-none d-lg-table-cell">{t('city')}</th>
                        <th>{t('status')}</th>
                        <th>{t('created')}</th>
                        <th>{t('actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((lead) => (
                        <tr key={lead.id} data-testid={`lead-row-${lead.id}`} className="lead-row">
                          <td>
                            <strong>{lead.name}</strong>
                          </td>
                          <td>{lead.email}</td>
                          <td className="d-none d-md-table-cell">
                            {lead.phone || '-'}
                          </td>
                          <td className="d-none d-lg-table-cell">
                            {lead.city || '-'}
                          </td>
                          <td>
                            <StatusBadge status={lead.status} />
                          </td>
                          <td>{formatDate(lead.createdAt)}</td>
                          <td>
                            <div className="d-flex gap-2">
                              <Button
                                variant="outline-primary"
                                size="sm"
                                onClick={() => handleViewLead(lead)}
                                data-testid={`view-lead-${lead.id}`}
                                aria-label={`View lead details for ${lead.name}`}
                              >
                                👁️ {t('view')}
                              </Button>
                              <Button
                                variant="outline-secondary"
                                size="sm"
                                onClick={() => handleEditLead(lead)}
                                data-testid={`edit-lead-${lead.id}`}
                                aria-label={`Edit lead ${lead.name}`}
                              >
                                ✏️ {t('edit')}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>

                {shouldShowPagination && (
                  <nav aria-label="Pagination" data-testid="pagination">
                    <Pagination className="justify-content-center" data-testid="pagination-controls">
                      <Pagination.Prev
                        disabled={pagination.page === 1}
                        onClick={() => handlePageChange(pagination.page - 1)}
                      />
                      
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                        <Pagination.Item
                          key={page}
                          active={page === pagination.page}
                          onClick={() => handlePageChange(page)}
                        >
                          {page}
                        </Pagination.Item>
                      ))}
                      
                      <Pagination.Next
                        disabled={pagination.page === totalPages}
                        onClick={() => handlePageChange(pagination.page + 1)}
                      />
                    </Pagination>
                  </nav>
                )}
              </>
            )}
          </Col>
        </Row>

        {/* Lead Modal */}
        <LeadModal
          show={showModal}
          mode={modalMode}
          leadData={selectedLead}
          onSuccess={handleModalSuccess}
          onClose={handleModalClose}
        />
      </Container>
    </AppLayout>
  );
}