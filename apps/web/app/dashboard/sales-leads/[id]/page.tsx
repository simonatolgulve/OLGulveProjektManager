'use client';

import { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Badge, Button, Spinner, Alert } from 'react-bootstrap';
import { useSession } from 'next-auth/react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';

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
  projectId?: string;
  createdAt: string;
  updatedAt: string;
}

const StatusBadge = ({ status }: { status: Lead['status'] }) => {
  const statusConfig = {
    NEW: { variant: 'primary', label: 'Ny' },
    CONTACTED: { variant: 'info', label: 'Kontaktet' },
    QUALIFIED: { variant: 'success', label: 'Kvalificeret' },
    PROPOSAL: { variant: 'warning', label: 'Tilbud' },
    NEGOTIATION: { variant: 'warning', label: 'Forhandling' },
    CLOSED_WON: { variant: 'success', label: 'Vundet' },
    CLOSED_LOST: { variant: 'secondary', label: 'Tabt' }
  };

  const config = statusConfig[status] || { variant: 'secondary', label: status || 'Ukendt' };
  return <Badge bg={config.variant} className="ms-2">{config.label}</Badge>;
};

export default function LeadDetailPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const params = useParams();
  const leadId = params?.id as string;
  
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    }
  }, [status, router]);

  useEffect(() => {
    const fetchLead = async () => {
      if (!leadId) return;
      
      try {
        setLoading(true);
        setError(null);
        
        const response = await fetch(`/api/proxy/leads/${leadId}`);
        
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error('Lead ikke fundet');
          }
          throw new Error(`Fejl ved hentning af lead: ${response.status}`);
        }
        
        const data = await response.json();
        
        // Transform the response data
        const transformedLead = {
          ...data,
          name: data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim() || data.email,
        };
        
        setLead(transformedLead);
      } catch (err) {
        console.error('Error fetching lead:', err);
        setError(err instanceof Error ? err.message : 'En ukendt fejl opstod');
      } finally {
        setLoading(false);
      }
    };

    if (leadId && status === 'authenticated') {
      fetchLead();
    }
  }, [leadId, status]);

  if (status === 'loading' || loading) {
    return (
      <AppLayout>
        <Container className="mt-4">
          <div className="d-flex justify-content-center">
            <Spinner animation="border" role="status">
              <span className="visually-hidden">Indlæser...</span>
            </Spinner>
          </div>
        </Container>
      </AppLayout>
    );
  }

  if (error) {
    return (
      <AppLayout>
        <Container className="mt-4">
          <Alert variant="danger">
            <Alert.Heading>Fejl</Alert.Heading>
            <p>{error}</p>
            <div className="d-flex gap-2">
              <Button variant="outline-danger" onClick={() => router.back()}>
                Gå tilbage
              </Button>
              <Link href="/dashboard/sales-leads" className="btn btn-outline-secondary">
                Tilbage til leads
              </Link>
            </div>
          </Alert>
        </Container>
      </AppLayout>
    );
  }

  if (!lead) {
    return null;
  }

  return (
    <AppLayout>
      <Container fluid className="py-4">
        {/* Header */}
        <Row className="mb-4">
          <Col>
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <h1 className="h3 mb-2">
                  {lead.name}
                  <StatusBadge status={lead.status} />
                </h1>
                <nav aria-label="breadcrumb">
                  <ol className="breadcrumb">
                    <li className="breadcrumb-item">
                      <Link href="/dashboard">Dashboard</Link>
                    </li>
                    <li className="breadcrumb-item">
                      <Link href="/dashboard/sales-leads">Salgs Leads</Link>
                    </li>
                    <li className="breadcrumb-item active" aria-current="page">
                      {lead.leadNumber || lead.id}
                    </li>
                  </ol>
                </nav>
              </div>
              <div className="d-flex gap-2">
                <Link 
                  href={`/dashboard/estimation?leadId=${lead.id}`}
                  className="btn btn-primary"
                >
                  <i className="bi bi-calculator me-2"></i>
                  Start Prisberegning
                </Link>
                <Button variant="outline-primary" onClick={() => router.push(`/dashboard/sales-leads?edit=${lead.id}`)}>
                  <i className="bi bi-pencil me-2"></i>
                  Rediger
                </Button>
              </div>
            </div>
          </Col>
        </Row>

        {/* Lead Details */}
        <Row>
          <Col lg={8}>
            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">Kontaktoplysninger</h5>
              </Card.Header>
              <Card.Body>
                <Row>
                  <Col md={6}>
                    <div className="mb-3">
                      <strong>Email:</strong><br />
                      <a href={`mailto:${lead.email}`}>{lead.email}</a>
                    </div>
                    {lead.phone && (
                      <div className="mb-3">
                        <strong>Telefon:</strong><br />
                        <a href={`tel:${lead.phone}`}>{lead.phone}</a>
                      </div>
                    )}
                  </Col>
                  <Col md={6}>
                    {lead.address && (
                      <div className="mb-3">
                        <strong>Adresse:</strong><br />
                        {lead.address}<br />
                        {lead.postalCode} {lead.city}
                      </div>
                    )}
                  </Col>
                </Row>
              </Card.Body>
            </Card>

            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">Projektdetaljer</h5>
              </Card.Header>
              <Card.Body>
                <Row>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Kvadratmeter:</strong><br />
                      {lead.squareMeters ? `${lead.squareMeters} m²` : '-'}
                    </div>
                  </Col>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Antal rum:</strong><br />
                      {lead.roomCount || '-'}
                    </div>
                  </Col>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Antal etager:</strong><br />
                      {lead.floorCount || '-'}
                    </div>
                  </Col>
                </Row>
                <Row>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Elevator:</strong><br />
                      {lead.hasElevator ? 'Ja' : 'Nej'}
                    </div>
                  </Col>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Tæppegulve:</strong><br />
                      {lead.hasCarpetFloors ? 'Ja' : 'Nej'}
                    </div>
                  </Col>
                  <Col md={4}>
                    <div className="mb-3">
                      <strong>Estimeret værdi:</strong><br />
                      {lead.estimatedProjectValue 
                        ? `${lead.estimatedProjectValue.toLocaleString('da-DK')} DKK` 
                        : '-'}
                    </div>
                  </Col>
                </Row>
              </Card.Body>
            </Card>

            {lead.notes && (
              <Card>
                <Card.Header>
                  <h5 className="mb-0">Noter</h5>
                </Card.Header>
                <Card.Body>
                  <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{lead.notes}</p>
                </Card.Body>
              </Card>
            )}
          </Col>

          <Col lg={4}>
            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">Handlinger</h5>
              </Card.Header>
              <Card.Body className="d-grid gap-2">
                <Link 
                  href={`/dashboard/estimation?leadId=${lead.id}`}
                  className="btn btn-success btn-lg"
                >
                  <i className="bi bi-calculator-fill me-2"></i>
                  Start Prisberegning
                </Link>
                {lead.projectId ? (
                  <Link 
                    href={`/dashboard/projects/${lead.projectId}`}
                    className="btn btn-outline-primary"
                  >
                    <i className="bi bi-folder me-2"></i>
                    Se Projekt
                  </Link>
                ) : (
                  <Button variant="outline-primary" disabled>
                    <i className="bi bi-folder-plus me-2"></i>
                    Opret Projekt
                  </Button>
                )}
                <Button variant="outline-secondary">
                  <i className="bi bi-envelope me-2"></i>
                  Send Email
                </Button>
                <Button variant="outline-secondary">
                  <i className="bi bi-file-earmark-pdf me-2"></i>
                  Generer Tilbud
                </Button>
              </Card.Body>
            </Card>

            <Card>
              <Card.Header>
                <h5 className="mb-0">Tidslinje</h5>
              </Card.Header>
              <Card.Body>
                <div className="mb-3">
                  <small className="text-muted">Oprettet</small><br />
                  {new Date(lead.createdAt).toLocaleDateString('da-DK', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </div>
                <div>
                  <small className="text-muted">Sidst opdateret</small><br />
                  {new Date(lead.updatedAt).toLocaleDateString('da-DK', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </AppLayout>
  );
}
