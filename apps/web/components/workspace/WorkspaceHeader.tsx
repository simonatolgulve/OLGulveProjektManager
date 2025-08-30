'use client';

import { Card, Badge, Button, ButtonGroup, Dropdown } from 'react-bootstrap';

interface WorkspaceHeaderProps {
  caseData: {
    id: string;
    type: 'lead' | 'project';
    title: string;
    status: string;
    customer: {
      name: string;
      company?: string;
      email?: string;
      phone?: string;
    };
  };
  onRefresh: () => void;
}

const statusConfig = {
  // Lead statuses
  NEW: { label: 'Ny', variant: 'primary' },
  CONTACTED: { label: 'Kontaktet', variant: 'info' },
  QUALIFIED: { label: 'Kvalificeret', variant: 'success' },
  PROPOSAL: { label: 'Tilbud', variant: 'warning' },
  NEGOTIATION: { label: 'Forhandling', variant: 'warning' },
  CLOSED_WON: { label: 'Vundet', variant: 'success' },
  CLOSED_LOST: { label: 'Tabt', variant: 'danger' },
  // Project statuses
  PLANNING: { label: 'Planlægning', variant: 'info' },
  IN_PROGRESS: { label: 'I gang', variant: 'warning' },
  REVIEW: { label: 'Gennemgang', variant: 'secondary' },
  COMPLETED: { label: 'Afsluttet', variant: 'success' },
  CANCELLED: { label: 'Annulleret', variant: 'danger' }
};

export function WorkspaceHeader({ caseData, onRefresh }: WorkspaceHeaderProps) {
  const getStatusBadge = () => {
    const config = statusConfig[caseData.status as keyof typeof statusConfig] || 
                  { label: caseData.status, variant: 'secondary' };
    return (
      <Badge bg={config.variant} className="ms-2">
        {config.label}
      </Badge>
    );
  };

  const getNextActions = () => {
    const actions = [];
    
    if (caseData.type === 'lead') {
      switch (caseData.status) {
        case 'NEW':
          actions.push({ label: 'Marker som kontaktet', action: 'status_contacted' });
          break;
        case 'CONTACTED':
          actions.push({ label: 'Kvalificer lead', action: 'status_qualified' });
          break;
        case 'QUALIFIED':
          actions.push({ label: 'Opret tilbud', action: 'create_quote' });
          break;
        case 'PROPOSAL':
          actions.push({ label: 'Start forhandling', action: 'status_negotiation' });
          actions.push({ label: 'Marker som vundet', action: 'status_won' });
          break;
      }
    } else {
      switch (caseData.status) {
        case 'PLANNING':
          actions.push({ label: 'Start projekt', action: 'status_in_progress' });
          break;
        case 'IN_PROGRESS':
          actions.push({ label: 'Send til gennemgang', action: 'status_review' });
          break;
        case 'REVIEW':
          actions.push({ label: 'Afslut projekt', action: 'status_completed' });
          break;
      }
    }

    return actions;
  };

  return (
    <Card className="mb-4" style={{ border: '1px solid var(--border-default)' }}>
      <Card.Body>
        <div className="d-flex justify-content-between align-items-start">
          <div>
            <div className="d-flex align-items-center mb-2">
              <h2 className="h4 mb-0">
                Workspace for {caseData.title}
              </h2>
              {getStatusBadge()}
              <Badge 
                bg={caseData.type === 'lead' ? 'info' : 'success'} 
                className="ms-2"
                style={{ fontSize: '0.75rem' }}
              >
                {caseData.type === 'lead' ? 'Salgssag' : 'Projekt'}
              </Badge>
            </div>
            
            <div className="text-muted">
              <div className="d-flex gap-3 flex-wrap">
                <span>
                  <strong>Kunde:</strong> {caseData.customer.name}
                </span>
                {caseData.customer.company && (
                  <span>
                    <strong>Firma:</strong> {caseData.customer.company}
                  </span>
                )}
                {caseData.customer.email && (
                  <span>
                    <strong>Email:</strong> {caseData.customer.email}
                  </span>
                )}
                {caseData.customer.phone && (
                  <span>
                    <strong>Telefon:</strong> {caseData.customer.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="d-flex gap-2">
            <ButtonGroup>
              <Button variant="outline-secondary" size="sm" onClick={onRefresh}>
                🔄 Opdater
              </Button>
              <Button variant="outline-secondary" size="sm">
                📎 Vedhæft
              </Button>
              <Button variant="outline-secondary" size="sm">
                📧 Send email
              </Button>
            </ButtonGroup>

            {getNextActions().length > 0 && (
              <Dropdown>
                <Dropdown.Toggle variant="primary" size="sm">
                  Næste handling
                </Dropdown.Toggle>
                <Dropdown.Menu>
                  {getNextActions().map((action, index) => (
                    <Dropdown.Item key={index} onClick={() => console.log(action.action)}>
                      {action.label}
                    </Dropdown.Item>
                  ))}
                </Dropdown.Menu>
              </Dropdown>
            )}
          </div>
        </div>
      </Card.Body>
    </Card>
  );
}