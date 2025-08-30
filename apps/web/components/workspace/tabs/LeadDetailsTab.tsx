'use client';

import { Card, Row, Col, Form, Button, Badge } from 'react-bootstrap';
import { useState } from 'react';

interface LeadDetailsTabProps {
  caseData: any;
  onUpdate: () => void;
}

export function LeadDetailsTab({ caseData, onUpdate }: LeadDetailsTabProps) {
  const [editing, setEditing] = useState(false);
  const leadData = caseData.leadData || caseData.projectData;

  if (!leadData) {
    return <div>Ingen data tilgængelig</div>;
  }

  return (
    <Row>
      <Col lg={8}>
        <Card className="mb-4">
          <Card.Header className="d-flex justify-content-between align-items-center">
            <h5 className="mb-0">Kontaktinformation</h5>
            <Button 
              variant="outline-primary" 
              size="sm"
              onClick={() => setEditing(!editing)}
            >
              {editing ? 'Gem' : 'Rediger'}
            </Button>
          </Card.Header>
          <Card.Body>
            <Row className="g-3">
              <Col md={6}>
                <Form.Group>
                  <Form.Label>Fornavn</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.firstName || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label>Efternavn</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.lastName || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label>Email</Form.Label>
                  <Form.Control
                    type="email"
                    value={leadData.email || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label>Telefon</Form.Label>
                  <Form.Control
                    type="tel"
                    value={leadData.phone || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={12}>
                <Form.Group>
                  <Form.Label>Firma</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.company || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
            </Row>
          </Card.Body>
        </Card>

        <Card className="mb-4">
          <Card.Header>
            <h5 className="mb-0">Adresse</h5>
          </Card.Header>
          <Card.Body>
            <Row className="g-3">
              <Col md={12}>
                <Form.Group>
                  <Form.Label>Adresse</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.address || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group>
                  <Form.Label>Postnummer</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.postalCode || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
              <Col md={8}>
                <Form.Group>
                  <Form.Label>By</Form.Label>
                  <Form.Control
                    type="text"
                    value={leadData.city || ''}
                    disabled={!editing}
                  />
                </Form.Group>
              </Col>
            </Row>
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h5 className="mb-0">Noter</h5>
          </Card.Header>
          <Card.Body>
            <Form.Group>
              <Form.Control
                as="textarea"
                rows={4}
                value={leadData.notes || ''}
                disabled={!editing}
                placeholder="Tilføj noter om denne sag..."
              />
            </Form.Group>
          </Card.Body>
        </Card>
      </Col>

      <Col lg={4}>
        <Card className="mb-4">
          <Card.Header>
            <h5 className="mb-0">Sag Information</h5>
          </Card.Header>
          <Card.Body>
            <div className="mb-3">
              <small className="text-muted">Kilde</small>
              <div>{leadData.source || 'Ikke angivet'}</div>
            </div>
            <div className="mb-3">
              <small className="text-muted">Estimeret værdi</small>
              <div className="h5">
                {leadData.estimatedValue 
                  ? new Intl.NumberFormat('da-DK', {
                      style: 'currency',
                      currency: 'DKK',
                      minimumFractionDigits: 0
                    }).format(leadData.estimatedValue)
                  : 'Ikke angivet'}
              </div>
            </div>
            <div className="mb-3">
              <small className="text-muted">Oprettet</small>
              <div>{new Date(leadData.createdAt).toLocaleDateString('da-DK')}</div>
            </div>
            <div className="mb-3">
              <small className="text-muted">Sidst opdateret</small>
              <div>{new Date(leadData.updatedAt).toLocaleDateString('da-DK')}</div>
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h5 className="mb-0">Aktivitetslog</h5>
          </Card.Header>
          <Card.Body>
            <div className="text-muted text-center py-3">
              <small>Ingen aktiviteter endnu</small>
            </div>
          </Card.Body>
        </Card>
      </Col>
    </Row>
  );
}