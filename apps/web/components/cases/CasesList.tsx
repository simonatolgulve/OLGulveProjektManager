'use client';

import { useState, useEffect } from 'react';
import { 
  Container, 
  Row, 
  Col, 
  Card, 
  Badge, 
  Button, 
  ButtonGroup,
  Form,
  InputGroup,
  Dropdown,
  Spinner,
  Alert
} from 'react-bootstrap';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type SalgsStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';
type ProjektStatus = 'PLANNING' | 'IN_PROGRESS' | 'REVIEW' | 'COMPLETED' | 'CANCELLED';

interface Case {
  id: string;
  title: string;
  type: 'salgssag' | 'projekt';
  status: SalgsStatus | ProjektStatus;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignee?: string;
  customer: {
    name: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  value?: number;
  area?: number;
  deadline?: string;
  createdAt: string;
  updatedAt: string;
  progress?: number;
  tags?: string[];
  leadId?: string;
  projectId?: string;
}

const statusConfig = {
  salgssag: {
    NEW: { label: 'Ny', variant: 'primary' },
    CONTACTED: { label: 'Kontaktet', variant: 'info' },
    QUALIFIED: { label: 'Kvalificeret', variant: 'success' },
    PROPOSAL: { label: 'Tilbud', variant: 'warning' },
    NEGOTIATION: { label: 'Forhandling', variant: 'warning' },
    CLOSED_WON: { label: 'Vundet', variant: 'success' },
    CLOSED_LOST: { label: 'Tabt', variant: 'danger' }
  },
  projekt: {
    PLANNING: { label: 'Planlægning', variant: 'info' },
    IN_PROGRESS: { label: 'I gang', variant: 'warning' },
    REVIEW: { label: 'Gennemgang', variant: 'secondary' },
    COMPLETED: { label: 'Afsluttet', variant: 'success' },
    CANCELLED: { label: 'Annulleret', variant: 'danger' }
  }
};

const priorityConfig = {
  low: { label: 'Lav', variant: 'secondary', icon: '⚪' },
  medium: { label: 'Mellem', variant: 'info', icon: '🔵' },
  high: { label: 'Høj', variant: 'warning', icon: '🟡' },
  urgent: { label: 'Akut', variant: 'danger', icon: '🔴' }
};

export function CasesList() {
  const router = useRouter();
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'salgssag' | 'projekt'>('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortBy, setSortBy] = useState('updatedAt');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [convertingCase, setConvertingCase] = useState<string | null>(null);

  // Convert case to project (handles both leads and sales cases)
  const handleConvertToProject = async (caseId: string, caseItem: Case) => {
    try {
      setConvertingCase(caseId);
      setError(null);
      
      // Determine if this is a lead or sales case and use appropriate endpoint
      let endpoint: string;
      let payload: any;
      
      if (caseItem.id.startsWith('lead-')) {
        // This is a lead - use leads conversion endpoint
        endpoint = `/api/proxy/leads/${caseId}/convert-to-project`;
        payload = {
          createSalesCase: true,
          projectName: `${caseItem.customer.name} Project`,
          projectDescription: `Project converted from won lead: ${caseItem.title}`
        };
      } else {
        // This is a sales case - use sales cases conversion endpoint  
        endpoint = `/api/proxy/sales-cases/${caseId}/convert-to-project`;
        payload = {
          projectName: `${caseItem.customer.name} Project`,
          projectDescription: `Project converted from won sales case: ${caseItem.title}`,
          preserveSalesCaseData: true
        };
      }
      
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to convert to project');
      }

      const result = await response.json();
      
      // Refresh the cases list to show the new project
      await fetchCases();
      
      // Navigate to the new project based on response structure
      let projectId: string | null = null;
      
      if (result.result?.project?.id) {
        // Lead conversion response structure
        projectId = result.result.project.id;
      } else if (result.project?.id) {
        // Sales case conversion response structure
        projectId = result.project.id;
      }
      
      if (projectId) {
        router.push(`/dashboard/projects/${projectId}`);
      }
    } catch (err) {
      console.error('Conversion error:', err);
      setError(err instanceof Error ? err.message : 'Failed to convert sales case to project');
    } finally {
      setConvertingCase(null);
    }
  };

  // Fetch leads, sales cases, and projects and combine them
  const fetchCases = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch leads, sales cases, and projects in parallel
      const [leadsResponse, salesCasesResponse, projectsResponse] = await Promise.all([
        fetch('/api/proxy/leads'),
        fetch('/api/proxy/sales-cases'),
        fetch('/api/proxy/projects')
      ]);

      const leadsData = await leadsResponse.json();
      const salesCasesData = await salesCasesResponse.json();
      const projectsData = await projectsResponse.json();

      // Transform leads to unified cases
      const leadCases: Case[] = (leadsData.leads || []).map((lead: any) => ({
        id: `lead-${lead.id}`,
        title: `${lead.firstName} ${lead.lastName}${lead.company ? ` - ${lead.company}` : ''}`,
        type: 'salgssag' as const,
        status: lead.status,
        priority: determinePriority(lead),
        assignee: lead.assignedToId,
        customer: {
          name: `${lead.firstName} ${lead.lastName}`,
          company: lead.company,
          email: lead.email,
          phone: lead.phone
        },
        value: lead.estimatedValue,
        createdAt: lead.createdAt,
        updatedAt: lead.updatedAt,
        leadId: lead.id,
        projectId: lead.projectId,
        tags: generateTags(lead)
      }));

      // Transform sales cases to unified cases
      const actualSalesCases: Case[] = (salesCasesData.salesCases || []).map((salesCase: any) => ({
        id: `sales-case-${salesCase.id}`,
        title: salesCase.title || `${salesCase.lead?.firstName} ${salesCase.lead?.lastName}`,
        type: 'salgssag' as const,
        status: salesCase.stage || 'NEW',
        priority: determinePriority(salesCase),
        assignee: salesCase.ownerId,
        customer: {
          name: salesCase.lead ? `${salesCase.lead.firstName} ${salesCase.lead.lastName}` : 'Unknown',
          company: salesCase.lead?.company,
          email: salesCase.lead?.email,
          phone: salesCase.lead?.phone
        },
        value: salesCase.value,
        createdAt: salesCase.createdAt,
        updatedAt: salesCase.updatedAt,
        leadId: salesCase.leadId,
        projectId: salesCase.projectId,
        tags: generateTags(salesCase)
      }));

      // Transform projects to unified cases
      const projectCases: Case[] = (projectsData.projects || []).map((project: any) => ({
        id: `project-${project.id}`,
        title: project.name,
        type: 'projekt' as const,
        status: project.status,
        priority: determinePriority(project),
        assignee: project.managerId,
        customer: {
          name: project.clientName || 'Unknown',
          company: project.clientCompany,
          email: project.clientEmail,
          phone: project.clientPhone
        },
        value: project.budget,
        area: project.area,
        deadline: project.deadline,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        progress: project.progress || 0,
        leadId: project.leadId,
        projectId: project.id,
        tags: generateTags(project)
      }));

      // Combine and set cases
      setCases([...leadCases, ...actualSalesCases, ...projectCases]);
    } catch (err) {
      console.error('Error fetching cases:', err);
      setError('Kunne ikke indlæse sager. Prøv igen senere.');
    } finally {
      setLoading(false);
    }
  };

  // Helper function to determine priority
  const determinePriority = (item: any): Case['priority'] => {
    // Simple logic - can be enhanced based on business rules
    if (item.status === 'PROPOSAL' || item.status === 'NEGOTIATION') return 'high';
    if (item.status === 'QUALIFIED' || item.status === 'IN_PROGRESS') return 'medium';
    return 'low';
  };

  // Helper function to generate tags
  const generateTags = (item: any): string[] => {
    const tags = [];
    if (item.city) tags.push(item.city.toLowerCase());
    if (item.type) tags.push(item.type);
    if (item.source) tags.push(item.source);
    return tags;
  };

  useEffect(() => {
    fetchCases();
  }, []);

  const filteredCases = cases.filter(caseItem => {
    const matchesSearch = caseItem.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         caseItem.customer.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         caseItem.customer.company?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesType = filterType === 'all' || caseItem.type === filterType;
    const matchesStatus = filterStatus === 'all' || caseItem.status === filterStatus;
    
    return matchesSearch && matchesType && matchesStatus;
  });

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0
    }).format(value);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK');
  };

  const getStatusBadge = (caseItem: Case) => {
    if (caseItem.type === 'salgssag') {
      const config = statusConfig.salgssag[caseItem.status as SalgsStatus] || { label: caseItem.status, variant: 'secondary' };
      return (
        <Badge bg={config.variant} className="status-badge">
          {config.label}
        </Badge>
      );
    } else {
      const config = statusConfig.projekt[caseItem.status as ProjektStatus] || { label: caseItem.status, variant: 'secondary' };
      return (
        <Badge bg={config.variant} className="status-badge">
          {config.label}
        </Badge>
      );
    }
  };

  const getPriorityBadge = (priority: Case['priority']) => {
    const config = priorityConfig[priority];
    return (
      <div className="d-flex align-items-center gap-1">
        <span>{config.icon}</span>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          {config.label}
        </span>
      </div>
    );
  };

  const renderCaseCard = (caseItem: Case) => (
    <Card 
      key={caseItem.id}
      className="h-100 case-card"
      style={{ 
        border: '1px solid var(--border-default)',
        transition: 'all var(--transition-fast)',
        cursor: 'pointer'
      }}
    >
      <Card.Body className="p-3">
        <div className="d-flex justify-content-between align-items-start mb-2">
          <div className="d-flex align-items-center gap-2">
            <Badge 
              bg={caseItem.type === 'salgssag' ? 'info' : 'success'}
              style={{ fontSize: '0.7rem' }}
            >
              {caseItem.type === 'salgssag' ? 'Salgssag' : 'Projekt'}
            </Badge>
            {getPriorityBadge(caseItem.priority)}
          </div>
          {getStatusBadge(caseItem)}
        </div>

        <h6 className="mb-2 text-truncate" title={caseItem.title}>
          {caseItem.title}
        </h6>

        <div className="mb-2" style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
          <div className="d-flex align-items-center gap-1">
            <span>👤</span>
            <span>{caseItem.customer.name}</span>
          </div>
          {caseItem.customer.company && (
            <div className="d-flex align-items-center gap-1 mt-1">
              <span>🏢</span>
              <span className="text-truncate">{caseItem.customer.company}</span>
            </div>
          )}
        </div>

        <div className="row g-2 mb-3" style={{ fontSize: '0.75rem' }}>
          {caseItem.value && (
            <div className="col-6">
              <div style={{ color: 'var(--text-muted)' }}>Værdi</div>
              <div className="fw-semibold">{formatCurrency(caseItem.value)}</div>
            </div>
          )}
          {caseItem.area && (
            <div className="col-6">
              <div style={{ color: 'var(--text-muted)' }}>Areal</div>
              <div className="fw-semibold">{caseItem.area}m²</div>
            </div>
          )}
        </div>

        {caseItem.type === 'projekt' && caseItem.progress !== undefined && (
          <div className="mb-3">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Fremgang
              </span>
              <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>
                {caseItem.progress}%
              </span>
            </div>
            <div 
              className="progress"
              style={{ height: '4px', backgroundColor: 'var(--color-neutral-200)' }}
            >
              <div
                className="progress-bar"
                style={{ 
                  width: `${caseItem.progress}%`,
                  backgroundColor: 'var(--color-interactive-primary)'
                }}
              />
            </div>
          </div>
        )}

        {caseItem.tags && (
          <div className="mb-3">
            <div className="d-flex flex-wrap gap-1">
              {caseItem.tags.slice(0, 2).map(tag => (
                <span
                  key={tag}
                  className="badge"
                  style={{
                    backgroundColor: 'var(--color-neutral-100)',
                    color: 'var(--text-secondary)',
                    fontSize: '0.65rem',
                    padding: '0.2em 0.5em'
                  }}
                >
                  {tag}
                </span>
              ))}
              {caseItem.tags.length > 2 && (
                <span
                  className="badge"
                  style={{
                    backgroundColor: 'var(--color-neutral-200)',
                    color: 'var(--text-muted)',
                    fontSize: '0.65rem',
                    padding: '0.2em 0.5em'
                  }}
                >
                  +{caseItem.tags.length - 2}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="d-flex justify-content-between align-items-center">
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Opdateret {formatDate(caseItem.updatedAt)}
          </div>
          <div className="d-flex gap-1">
            {/* Show Convert to Project button for won sales cases only */}
            {(caseItem.type === 'salgssag' && caseItem.status === 'CLOSED_WON' && !caseItem.projectId) && (
              <Button
                variant="success"
                size="sm"
                style={{ fontSize: '0.75rem' }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // Extract the correct ID based on case type
                  let entityId: string;
                  if (caseItem.id.startsWith('lead-')) {
                    // This is a lead, use leadId or extract from id
                    entityId = caseItem.leadId || caseItem.id.replace('lead-', '');
                  } else if (caseItem.id.startsWith('sales-case-')) {
                    // This is a sales case, extract the sales case ID
                    entityId = caseItem.id.replace('sales-case-', '');
                  } else {
                    // Fallback
                    entityId = caseItem.id;
                  }
                  handleConvertToProject(entityId, caseItem);
                }}
                disabled={convertingCase !== null}
              >
                {convertingCase !== null ? (
                  <Spinner animation="border" size="sm" />
                ) : (
                  '🚀 Konverter til Projekt'
                )}
              </Button>
            )}
            <Link href={`/dashboard/cases/${caseItem.id}/workspace`} passHref legacyBehavior>
              <Button
                variant="outline-primary"
                size="sm"
                style={{ fontSize: '0.75rem' }}
              >
                Åbn Workspace
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="sm"
              style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
            >
              ⋯
            </Button>
          </div>
        </div>
      </Card.Body>
    </Card>
  );

  return (
    <Container fluid className="py-4">
      {/* Header */}
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-start">
            <div>
              <h1 className="mb-1">Sager</h1>
              <p className="text-muted mb-0">
                Administrer alle salgssager og projekter
              </p>
            </div>
            <div className="d-flex gap-2">
              <Button variant="outline-primary">
                📋 Eksporter
              </Button>
              <Link href="/dashboard/cases/new" passHref legacyBehavior>
                <Button 
                  variant="primary"
                >
                  ➕ Ny sag
                </Button>
              </Link>
            </div>
          </div>
        </Col>
      </Row>

      {/* Filters and Search */}
      <Row className="mb-4">
        <Col>
          <Card style={{ border: '1px solid var(--border-default)' }}>
            <Card.Body className="p-3">
              <Row className="g-3 align-items-center">
                <Col md={4}>
                  <InputGroup>
                    <InputGroup.Text style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      🔍
                    </InputGroup.Text>
                    <Form.Control
                      type="text"
                      placeholder="Søg i sager..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </InputGroup>
                </Col>
                
                <Col md={2}>
                  <Form.Select
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value as any)}
                  >
                    <option value="all">Alle typer</option>
                    <option value="salgssag">Salgssager</option>
                    <option value="projekt">Projekter</option>
                  </Form.Select>
                </Col>
                
                <Col md={2}>
                  <Form.Select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                  >
                    <option value="all">Alle status</option>
                    <option value="new">Ny</option>
                    <option value="qualified">Kvalificeret</option>
                    <option value="in_progress">I gang</option>
                    <option value="completed">Afsluttet</option>
                  </Form.Select>
                </Col>
                
                <Col md={2}>
                  <Form.Select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    <option value="updatedAt">Senest opdateret</option>
                    <option value="createdAt">Oprettet</option>
                    <option value="value">Værdi</option>
                    <option value="deadline">Deadline</option>
                  </Form.Select>
                </Col>
                
                <Col md={2}>
                  <ButtonGroup>
                    <Button
                      variant={viewMode === 'grid' ? 'primary' : 'outline-secondary'}
                      size="sm"
                      onClick={() => setViewMode('grid')}
                    >
                      ⊞
                    </Button>
                    <Button
                      variant={viewMode === 'list' ? 'primary' : 'outline-secondary'}
                      size="sm"
                      onClick={() => setViewMode('list')}
                    >
                      ☰
                    </Button>
                  </ButtonGroup>
                </Col>
              </Row>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Results */}
      <Row>
        <Col>
          {loading ? (
            <div className="text-center py-5">
              <Spinner animation="border" />
              <div className="mt-2">Indlæser sager...</div>
            </div>
          ) : filteredCases.length === 0 ? (
            <Alert variant="info" className="text-center py-5">
              <h5>Ingen sager fundet</h5>
              <p>Prøv at justere dine søgekriterier eller opret en ny sag.</p>
            </Alert>
          ) : (
            <>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                  Viser {filteredCases.length} sager
                </div>
              </div>
              
              {viewMode === 'grid' ? (
                <Row className="g-3">
                  {filteredCases.map(caseItem => (
                    <Col key={caseItem.id} xl={3} lg={4} md={6}>
                      {renderCaseCard(caseItem)}
                    </Col>
                  ))}
                </Row>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {filteredCases.map(caseItem => (
                    <div key={caseItem.id} className="col-12">
                      {renderCaseCard(caseItem)}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Col>
      </Row>
    </Container>
  );
}