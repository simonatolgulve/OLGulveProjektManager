'use client';

import React, { useState } from 'react';
import { Container, Row, Col, Card, Table, Button, Badge, Modal, Form, Alert } from 'react-bootstrap';
// import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

// Force this page to be dynamic since it uses client-side features
export const dynamic = 'force-dynamic';

interface Quote {
  id: string;
  quoteNumber: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
  totalAmount: number;
  validUntil: string;
  createdAt: string;
  sentAt?: string;
  acceptedAt?: string;
  rejectedAt?: string;
  project?: {
    id: string;
    name: string;
    address?: string;
  };
}

interface QuoteStatistics {
  total: number;
  byStatus: Record<string, number>;
  totalValue: number;
  averageValue: number;
  conversionRate: number;
}

export default function QuotesPage() {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [quotesData, setQuotesData] = useState<any>(null);
  const [statistics, setStatistics] = useState<QuoteStatistics | null>(null);
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [generateLoading, setGenerateLoading] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [generateForm, setGenerateForm] = useState({
    clientName: '',
    clientAddress: '',
    clientCity: '',
    clientPostalCode: '',
    notes: '',
    validityDays: 30
  });
  const [statusForm, setStatusForm] = useState({
    status: '',
    notes: ''
  });

  // Fetch projects
  const fetchProjects = async () => {
    try {
      const response = await fetch('/api/proxy/projects');
      if (response.ok) {
        const result = await response.json();
        setProjects(result.data?.projects || []);
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
    }
  };

  // Fetch quotes
  const fetchQuotes = async () => {
    if (!selectedProjectId) return;
    
    setQuotesLoading(true);
    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/quotes`);
      if (response.ok) {
        const result = await response.json();
        setQuotesData(result.data);
      }
    } catch (error) {
      console.error('Error fetching quotes:', error);
    } finally {
      setQuotesLoading(false);
    }
  };

  // Fetch statistics
  const fetchStatistics = async () => {
    if (!selectedProjectId) return;
    
    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/quotes/statistics`);
      if (response.ok) {
        const result = await response.json();
        setStatistics(result.data);
      }
    } catch (error) {
      console.error('Error fetching statistics:', error);
    }
  };

  // Load initial data
  React.useEffect(() => {
    fetchProjects();
  }, []);

  // Load project-specific data when project changes
  React.useEffect(() => {
    if (selectedProjectId) {
      fetchQuotes();
      fetchStatistics();
    } else {
      setQuotesData(null);
      setStatistics(null);
    }
  }, [selectedProjectId]);

  const handleGenerateQuote = async () => {
    setGenerateLoading(true);
    setGenerateError(null);
    
    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/generate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(generateForm)
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to generate quote');
      }
      
      // Refresh data and close modal on success
      await fetchQuotes();
      await fetchStatistics();
      setShowGenerateModal(false);
      setGenerateForm({
        clientName: '',
        clientAddress: '',
        clientCity: '',
        clientPostalCode: '',
        notes: '',
        validityDays: 30
      });
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : 'Failed to generate quote');
    } finally {
      setGenerateLoading(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedQuote) return;
    
    setUpdateLoading(true);
    setUpdateError(null);
    
    try {
      const response = await fetch(`/api/quotes/${selectedQuote.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          status: statusForm.status, 
          notes: statusForm.notes || undefined 
        })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update status');
      }
      
      // Refresh data and close modal on success
      await fetchQuotes();
      await fetchStatistics();
      setShowStatusModal(false);
      setSelectedQuote(null);
      setStatusForm({ status: '', notes: '' });
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Failed to update status');
    } finally {
      setUpdateLoading(false);
    }
  };

  const handleDownloadQuote = async (quoteId: string) => {
    try {
      const response = await fetch(`/api/quotes/${quoteId}/download`);
      if (!response.ok) throw new Error('Failed to download quote');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `quote-${quoteId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Download failed:', error);
    }
  };

  const openStatusModal = (quote: Quote) => {
    setSelectedQuote(quote);
    setStatusForm({ status: quote.status, notes: '' });
    setShowStatusModal(true);
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'DRAFT': return 'secondary';
      case 'SENT': return 'primary';
      case 'ACCEPTED': return 'success';
      case 'REJECTED': return 'danger';
      case 'EXPIRED': return 'warning';
      default: return 'secondary';
    }
  };

  const getValidNextStatuses = (currentStatus: string): string[] => {
    const transitions: Record<string, string[]> = {
      'DRAFT': ['SENT', 'EXPIRED'],
      'SENT': ['ACCEPTED', 'REJECTED', 'EXPIRED'],
      'ACCEPTED': ['EXPIRED'],
      'REJECTED': [],
      'EXPIRED': []
    };
    return transitions[currentStatus] || [];
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK');
  };

  return (
    <Container className="py-4">
      <Row className="mb-4">
        <Col>
          <h2>Tilbudsstyring</h2>
          <p className="text-muted">Generer og administrer tilbud til kunder</p>
        </Col>
      </Row>

      {/* Project Selection */}
      <Row className="mb-4">
        <Col md={6}>
          <Card>
            <Card.Body>
              <Form.Group>
                <Form.Label>Vælg Projekt</Form.Label>
                <Form.Select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                >
                  <option value="">-- Vælg et projekt --</option>
                  {projects.map((project: any) => (
                    <option key={project.id} value={project.id}>
                      {project.name} {project.address && `(${project.address})`}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Card.Body>
          </Card>
        </Col>
        
        {selectedProjectId && (
          <Col md={6}>
            <Card>
              <Card.Body>
                <Button
                  variant="primary"
                  onClick={() => setShowGenerateModal(true)}
                  className="me-2"
                >
                  Generer Nyt Tilbud
                </Button>
              </Card.Body>
            </Card>
          </Col>
        )}
      </Row>

      {/* Statistics */}
      {selectedProjectId && statistics && (
        <Row className="mb-4">
          <Col>
            <Card>
              <Card.Header>
                <h5>Tilbudsstatistik</h5>
              </Card.Header>
              <Card.Body>
                <Row>
                  <Col md={3}>
                    <div className="text-center">
                      <h4 className="text-primary">{statistics.total}</h4>
                      <p className="text-muted">Totale Tilbud</p>
                    </div>
                  </Col>
                  <Col md={3}>
                    <div className="text-center">
                      <h4 className="text-success">{formatCurrency(statistics.totalValue)}</h4>
                      <p className="text-muted">Total Værdi</p>
                    </div>
                  </Col>
                  <Col md={3}>
                    <div className="text-center">
                      <h4 className="text-info">{formatCurrency(statistics.averageValue)}</h4>
                      <p className="text-muted">Gennemsnitlig Værdi</p>
                    </div>
                  </Col>
                  <Col md={3}>
                    <div className="text-center">
                      <h4 className="text-warning">{statistics.conversionRate.toFixed(1)}%</h4>
                      <p className="text-muted">Konverteringsrate</p>
                    </div>
                  </Col>
                </Row>
                
                <Row className="mt-3">
                  <Col>
                    <h6>Status Fordeling:</h6>
                    {Object.entries(statistics.byStatus).map(([status, count]) => (
                      <Badge
                        key={status}
                        bg={getStatusBadgeVariant(status)}
                        className="me-2"
                      >
                        {status}: {count}
                      </Badge>
                    ))}
                  </Col>
                </Row>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}

      {/* Quotes Table */}
      {selectedProjectId && (
        <Row>
          <Col>
            <Card>
              <Card.Header>
                <h5>Tilbud for Projekt</h5>
              </Card.Header>
              <Card.Body>
                {quotesLoading ? (
                  <div className="text-center">Indlæser tilbud...</div>
                ) : quotesData?.quotes?.length > 0 ? (
                  <Table responsive striped hover>
                    <thead>
                      <tr>
                        <th>Tilbudsnummer</th>
                        <th>Status</th>
                        <th>Beløb</th>
                        <th>Gyldig til</th>
                        <th>Oprettet</th>
                        <th>Handlinger</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quotesData.quotes.map((quote: Quote) => (
                        <tr key={quote.id}>
                          <td>
                            <strong>{quote.quoteNumber}</strong>
                          </td>
                          <td>
                            <Badge bg={getStatusBadgeVariant(quote.status)}>
                              {quote.status}
                            </Badge>
                          </td>
                          <td>{formatCurrency(quote.totalAmount)}</td>
                          <td>
                            {quote.validUntil ? formatDate(quote.validUntil) : '-'}
                          </td>
                          <td>{formatDate(quote.createdAt)}</td>
                          <td>
                            <Button
                              size="sm"
                              variant="outline-primary"
                              onClick={() => handleDownloadQuote(quote.id)}
                              className="me-2"
                            >
                              Download
                            </Button>
                            {getValidNextStatuses(quote.status).length > 0 && (
                              <Button
                                size="sm"
                                variant="outline-secondary"
                                onClick={() => openStatusModal(quote)}
                              >
                                Opdater Status
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                ) : (
                  <div className="text-center text-muted">
                    Ingen tilbud fundet for dette projekt
                  </div>
                )}
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}

      {/* Generate Quote Modal */}
      <Modal show={showGenerateModal} onHide={() => setShowGenerateModal(false)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Generer Nyt Tilbud</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {generateError && (
            <Alert variant="danger">
              {generateError}
            </Alert>
          )}
          
          <Form>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Kundens Navn *</Form.Label>
                  <Form.Control
                    type="text"
                    value={generateForm.clientName}
                    onChange={(e) => setGenerateForm(prev => ({ ...prev, clientName: e.target.value }))}
                    required
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Adresse *</Form.Label>
                  <Form.Control
                    type="text"
                    value={generateForm.clientAddress}
                    onChange={(e) => setGenerateForm(prev => ({ ...prev, clientAddress: e.target.value }))}
                    required
                  />
                </Form.Group>
              </Col>
            </Row>
            
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>By</Form.Label>
                  <Form.Control
                    type="text"
                    value={generateForm.clientCity}
                    onChange={(e) => setGenerateForm(prev => ({ ...prev, clientCity: e.target.value }))}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Postnummer</Form.Label>
                  <Form.Control
                    type="text"
                    value={generateForm.clientPostalCode}
                    onChange={(e) => setGenerateForm(prev => ({ ...prev, clientPostalCode: e.target.value }))}
                  />
                </Form.Group>
              </Col>
            </Row>
            
            <Form.Group className="mb-3">
              <Form.Label>Gyldighedsperiode (dage)</Form.Label>
              <Form.Control
                type="number"
                value={generateForm.validityDays}
                onChange={(e) => setGenerateForm(prev => ({ ...prev, validityDays: parseInt(e.target.value) }))}
                min="1"
                max="365"
              />
            </Form.Group>
            
            <Form.Group className="mb-3">
              <Form.Label>Bemærkninger</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={generateForm.notes}
                onChange={(e) => setGenerateForm(prev => ({ ...prev, notes: e.target.value }))}
              />
            </Form.Group>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowGenerateModal(false)}>
            Annuller
          </Button>
          <Button 
            variant="primary" 
            onClick={handleGenerateQuote}
            disabled={generateLoading || !generateForm.clientName || !generateForm.clientAddress}
          >
            {generateLoading ? 'Genererer...' : 'Generer Tilbud'}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Status Update Modal */}
      <Modal show={showStatusModal} onHide={() => setShowStatusModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Opdater Tilbudsstatus</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {updateError && (
            <Alert variant="danger">
              {updateError}
            </Alert>
          )}
          
          {selectedQuote && (
            <Form>
              <Form.Group className="mb-3">
                <Form.Label>Tilbudsnummer</Form.Label>
                <Form.Control value={selectedQuote.quoteNumber} disabled />
              </Form.Group>
              
              <Form.Group className="mb-3">
                <Form.Label>Nuværende Status</Form.Label>
                <div>
                  <Badge bg={getStatusBadgeVariant(selectedQuote.status)}>
                    {selectedQuote.status}
                  </Badge>
                </div>
              </Form.Group>
              
              <Form.Group className="mb-3">
                <Form.Label>Ny Status</Form.Label>
                <Form.Select
                  value={statusForm.status}
                  onChange={(e) => setStatusForm(prev => ({ ...prev, status: e.target.value }))}
                >
                  <option value="">-- Vælg ny status --</option>
                  {getValidNextStatuses(selectedQuote.status).map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </Form.Select>
              </Form.Group>
              
              <Form.Group className="mb-3">
                <Form.Label>Bemærkninger</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={statusForm.notes}
                  onChange={(e) => setStatusForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Valgfri bemærkninger til statusændringen..."
                />
              </Form.Group>
            </Form>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowStatusModal(false)}>
            Annuller
          </Button>
          <Button 
            variant="primary" 
            onClick={handleUpdateStatus}
            disabled={updateLoading || !statusForm.status}
          >
            {updateLoading ? 'Opdaterer...' : 'Opdater Status'}
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
}