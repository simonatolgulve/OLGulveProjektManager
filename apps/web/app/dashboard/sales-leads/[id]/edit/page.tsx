'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Container, Row, Col, Card, Alert, Button, Spinner } from 'react-bootstrap';
import { useSession } from 'next-auth/react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useTranslation } from '@/lib/i18n';
// Type definition - should come from @olgulve/shared/types but there's a build issue
type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';

interface LeadWithRelations {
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
  documents?: any[];
  statusHistory?: any[];
  estimates?: any[];
  projectId?: string;
  assignedToId?: string;
  lastContactedAt?: string;
  createdAt: string;
  updatedAt: string;
}
import { LeadForm } from '../../components/LeadForm';

export default function LeadEditPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const { t } = useTranslation();
  const [lead, setLead] = useState<LeadWithRelations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const leadId = params.id as string;

  const fetchLead = async () => {
    if (!session) return;
    
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`/api/proxy/leads/${leadId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          setError('Lead not found');
          return;
        }
        throw new Error(`Failed to fetch lead: ${response.status}`);
      }

      const leadData = await response.json();
      setLead(leadData);
    } catch (err) {
      console.error('Error fetching lead:', err);
      setError(err instanceof Error ? err.message : 'Failed to load lead');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session && leadId) {
      fetchLead();
    }
  }, [session, leadId]);

  const handleSuccess = (updatedLead: LeadWithRelations) => {
    // Redirect back to lead details page
    router.push(`/dashboard/sales-leads/${leadId}`);
  };

  const handleCancel = () => {
    router.push(`/dashboard/sales-leads/${leadId}`);
  };

  if (loading) {
    return (
      <AppLayout>
        <Container fluid className="py-4">
          <div className="text-center">
            <Spinner animation="border" role="status">
              <span className="visually-hidden">Loading...</span>
            </Spinner>
            <p className="mt-2">Loading lead details...</p>
          </div>
        </Container>
      </AppLayout>
    );
  }

  if (error) {
    return (
      <AppLayout>
        <Container fluid className="py-4">
          <Alert variant="danger">
            <Alert.Heading>Error</Alert.Heading>
            <p>{error}</p>
            <Button variant="outline-primary" onClick={() => router.push('/dashboard/sales-leads')}>
              ← Back to Sales Leads
            </Button>
          </Alert>
        </Container>
      </AppLayout>
    );
  }

  if (!lead) {
    return (
      <AppLayout>
        <Container fluid className="py-4">
          <Alert variant="warning">
            <Alert.Heading>Lead Not Found</Alert.Heading>
            <p>The requested lead could not be found.</p>
            <Button variant="outline-primary" onClick={() => router.push('/dashboard/sales-leads')}>
              ← Back to Sales Leads
            </Button>
          </Alert>
        </Container>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Container fluid className="py-4">
        <Row className="mb-4">
          <Col>
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <Button 
                  variant="outline-secondary" 
                  onClick={() => router.push(`/dashboard/sales-leads/${leadId}`)}
                  className="mb-2"
                >
                  ← Back to Lead Details
                </Button>
                <h1 className="h3 mb-0">
                  Edit Lead: {lead.name}
                </h1>
                <small className="text-muted">Update lead information and status</small>
              </div>
            </div>
          </Col>
        </Row>

        <Row>
          <Col lg={8}>
            <Card>
              <Card.Header>
                <Card.Title className="mb-0">Lead Information</Card.Title>
              </Card.Header>
              <Card.Body>
                <LeadForm
                  mode="edit"
                  initialData={lead}
                  onSuccess={handleSuccess}
                  onCancel={handleCancel}
                />
              </Card.Body>
            </Card>
          </Col>
          
          <Col lg={4}>
            <Card className="mb-3">
              <Card.Header>
                <Card.Title className="mb-0">Lead Information</Card.Title>
              </Card.Header>
              <Card.Body>
                <div className="mb-3">
                  <label className="form-label fw-bold">Current Status</label>
                  <p className="mb-0">
                    <span className={`badge bg-${getStatusVariant(lead.status)}`}>
                      {lead.status.replace('_', ' ')}
                    </span>
                  </p>
                </div>
                
                {lead.assignedToId && (
                  <div className="mb-3">
                    <label className="form-label fw-bold">Assigned To</label>
                    <p className="mb-0">ID: {lead.assignedToId}</p>
                  </div>
                )}
                
                <div className="mb-3">
                  <label className="form-label fw-bold">Created</label>
                  <p className="mb-0 small">{formatDate(lead.createdAt)}</p>
                </div>
                
                <div>
                  <label className="form-label fw-bold">Last Updated</label>
                  <p className="mb-0 small">{formatDate(lead.updatedAt)}</p>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </AppLayout>
  );
}

function getStatusVariant(status: string): string {
  const variants: Record<string, string> = {
    NEW: 'primary',
    CONTACTED: 'info',
    QUALIFIED: 'success',
    PROPOSAL: 'warning',
    NEGOTIATION: 'warning',
    CLOSED_WON: 'success',
    CLOSED_LOST: 'secondary'
  };
  return variants[status] || 'secondary';
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('da-DK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}