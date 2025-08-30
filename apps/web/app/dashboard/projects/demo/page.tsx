'use client';

import { Container, Row, Col, Card, Button, Alert } from 'react-bootstrap';
import { useRouter } from 'next/navigation';
import { AppLayout } from '@/components/layout/AppLayout';

export default function ProjectWorkspaceDemo() {
  const router = useRouter();

  const demoProjects = [
    {
      id: 'demo-residential-001',
      name: 'Residential Floor Project - Copenhagen',
      status: 'IN_PROGRESS',
      clientName: 'Lars Nielsen',
      clientCompany: 'Nielsen Family',
      description: 'Complete flooring renovation for 3-bedroom apartment in Copenhagen',
      documentsTotal: 4,
      documentsProcessed: 3,
      roomsDetected: 6,
      totalArea: 127.5,
      estimatesCreated: 2
    },
    {
      id: 'demo-commercial-002',
      name: 'Office Building - Aarhus',
      status: 'PLANNING',
      clientName: 'Marie Andersen',
      clientCompany: 'Tech Solutions ApS',
      description: 'Open office space flooring design and installation',
      documentsTotal: 2,
      documentsProcessed: 2,
      roomsDetected: 4,
      totalArea: 285.0,
      estimatesCreated: 1
    },
    {
      id: 'demo-retail-003',
      name: 'Retail Store Chain Project',
      status: 'REVIEW',
      clientName: 'Peter Jørgensen',
      clientCompany: 'Nordic Retail Group',
      description: 'Standardized flooring solution for retail chain locations',
      documentsTotal: 8,
      documentsProcessed: 8,
      roomsDetected: 12,
      totalArea: 456.3,
      estimatesCreated: 3
    }
  ];

  const getStatusBadgeVariant = (status: string) => {
    const variants = {
      'PLANNING': 'secondary',
      'IN_PROGRESS': 'primary',
      'REVIEW': 'warning',
      'COMPLETED': 'success',
      'ON_HOLD': 'info',
      'CANCELLED': 'danger'
    };
    return variants[status as keyof typeof variants] || 'secondary';
  };

  const getStatusLabel = (status: string) => {
    const labels = {
      'PLANNING': 'Planlægning',
      'IN_PROGRESS': 'I gang',
      'REVIEW': 'Gennemgang',
      'COMPLETED': 'Afsluttet',
      'ON_HOLD': 'På pause',
      'CANCELLED': 'Annulleret'
    };
    return labels[status as keyof typeof labels] || status;
  };

  return (
    <AppLayout>
      <Container className="py-4">
        <Row className="mb-4">
          <Col>
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <h2>🏗️ Project Workspace Demo</h2>
                <p className="text-muted mb-0">
                  Test the new enhanced project management workspace with sample projects
                </p>
              </div>
              <Button 
                variant="outline-secondary"
                onClick={() => router.push('/dashboard/projects')}
              >
                ← Back to Projects
              </Button>
            </div>
          </Col>
        </Row>

        <Alert variant="info" className="mb-4">
          <Alert.Heading>🎯 Demo Features</Alert.Heading>
          <p className="mb-2">
            This demo showcases the enhanced project management workspace with:
          </p>
          <ul className="mb-2">
            <li><strong>Project Overview:</strong> Comprehensive dashboard with key metrics and progress tracking</li>
            <li><strong>Tabbed Interface:</strong> Organized access to Floor Plans, Estimation, Quotes, Documents, Timeline</li>
            <li><strong>Responsive Design:</strong> Optimized for desktop and tablet devices</li>
            <li><strong>Real-time Updates:</strong> Dynamic data refresh and state preservation</li>
            <li><strong>Smart Navigation:</strong> Context-aware tab enabling based on project status</li>
          </ul>
          <p className="mb-0">
            Select a demo project below to explore the full workspace experience.
          </p>
        </Alert>

        <Row>
          {demoProjects.map(project => (
            <Col key={project.id} lg={4} className="mb-4">
              <Card className="h-100 project-demo-card">
                <Card.Header>
                  <div className="d-flex justify-content-between align-items-start">
                    <div>
                      <h5 className="mb-1">{project.name}</h5>
                      <div 
                        className={`badge bg-${getStatusBadgeVariant(project.status)}`}
                      >
                        {getStatusLabel(project.status)}
                      </div>
                    </div>
                  </div>
                </Card.Header>

                <Card.Body>
                  <div className="mb-3">
                    <strong>Client:</strong> {project.clientName}<br />
                    <small className="text-muted">{project.clientCompany}</small>
                  </div>

                  <p className="text-muted small mb-3">
                    {project.description}
                  </p>

                  <div className="project-metrics mb-3">
                    <Row className="text-center">
                      <Col xs={6} className="mb-2">
                        <div className="metric-value text-primary fw-bold">
                          {project.documentsProcessed}/{project.documentsTotal}
                        </div>
                        <small className="text-muted">Documents</small>
                      </Col>
                      <Col xs={6} className="mb-2">
                        <div className="metric-value text-success fw-bold">
                          {project.roomsDetected}
                        </div>
                        <small className="text-muted">Rooms</small>
                      </Col>
                      <Col xs={6}>
                        <div className="metric-value text-warning fw-bold">
                          {Math.round(project.totalArea)}m²
                        </div>
                        <small className="text-muted">Total Area</small>
                      </Col>
                      <Col xs={6}>
                        <div className="metric-value text-info fw-bold">
                          {project.estimatesCreated}
                        </div>
                        <small className="text-muted">Estimates</small>
                      </Col>
                    </Row>
                  </div>
                </Card.Body>

                <Card.Footer className="bg-transparent border-0">
                  <div className="d-grid gap-2">
                    <Button
                      variant="primary"
                      onClick={() => router.push(`/dashboard/workspace?project=${project.id}&tab=overview`)}
                    >
                      🏗️ Open Project Workspace
                    </Button>
                    <div className="btn-group">
                      <Button
                        variant="outline-secondary"
                        size="sm"
                        onClick={() => router.push(`/dashboard/workspace?project=${project.id}&tab=floorplans`)}
                      >
                        📐 Floor Plans
                      </Button>
                      <Button
                        variant="outline-secondary"
                        size="sm"
                        onClick={() => router.push(`/dashboard/workspace?project=${project.id}&tab=estimation`)}
                        disabled={project.documentsProcessed === 0}
                      >
                        💰 Estimation
                      </Button>
                      <Button
                        variant="outline-secondary"
                        size="sm"
                        onClick={() => router.push(`/dashboard/workspace?project=${project.id}&tab=quotes`)}
                        disabled={project.estimatesCreated === 0}
                      >
                        📄 Quotes
                      </Button>
                    </div>
                  </div>
                </Card.Footer>
              </Card>
            </Col>
          ))}
        </Row>

        <Row className="mt-4">
          <Col>
            <Card className="bg-light">
              <Card.Body>
                <h5>🔗 Quick Navigation</h5>
                <div className="d-flex flex-wrap gap-2">
                  <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={() => router.push('/dashboard/workspace')}
                  >
                    Floor Plan Editor
                  </Button>
                  <Button
                    variant="outline-secondary"
                    size="sm"
                    onClick={() => router.push('/dashboard/projects')}
                  >
                    All Projects
                  </Button>
                  <Button
                    variant="outline-info"
                    size="sm"
                    onClick={() => router.push('/dashboard')}
                  >
                    Dashboard
                  </Button>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
      
      <style jsx>{`
        .project-demo-card {
          transition: all 0.2s ease;
          border: 1px solid var(--bs-border-color);
        }
        
        .project-demo-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 4px 12px rgba(0,0,0,0.1);
          border-color: var(--bs-primary);
        }
        
        .metric-value {
          font-size: 1.25rem;
          line-height: 1;
        }
        
        @media (max-width: 768px) {
          .btn-group {
            flex-direction: column;
          }
          
          .btn-group .btn {
            border-radius: 0.25rem !important;
            margin-bottom: 0.25rem;
          }
        }
      `}</style>
    </AppLayout>
  );
}