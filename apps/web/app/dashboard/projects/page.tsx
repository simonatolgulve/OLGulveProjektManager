'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Container, Row, Col, Card, Button, Badge, Alert, Spinner } from 'react-bootstrap';
import { AppLayout } from '@/components/layout/AppLayout';

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
  createdAt: string;
  _count: {
    documents: number;
    rooms: number;
    estimates?: number;
  };
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/proxy/projects');
      if (!response.ok) {
        throw new Error('Failed to load projects');
      }

      const data = await response.json();
      setProjects(data.items || []);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  const createTestProject = async () => {
    try {
      // For demo purposes, create a test project
      // In a real app, you'd have a proper create project form
      const response = await fetch('/api/proxy/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Test Floor Plan Project',
          description: 'Test project for floor plan editing',
          userId: 'demo-user-id' // In real app, get from session
        })
      });

      if (response.ok) {
        const newProject = await response.json();
        setProjects(prev => [newProject, ...prev]);
      }
    } catch (err) {
      console.error('Failed to create test project:', err);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      PLANNING: { bg: 'secondary', text: 'Planlægning' },
      IN_PROGRESS: { bg: 'primary', text: 'I gang' },
      REVIEW: { bg: 'warning', text: 'Under gennemgang' },
      COMPLETED: { bg: 'success', text: 'Færdig' },
      CANCELLED: { bg: 'danger', text: 'Annulleret' }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || { bg: 'secondary', text: status };
    return <Badge bg={config.bg}>{config.text}</Badge>;
  };

  if (loading) {
    return (
      <Container className="py-4">
        <div className="text-center">
          <Spinner animation="border" className="mb-2" />
          <div>Indlæser projekter...</div>
        </div>
      </Container>
    );
  }

  return (
    <AppLayout>
      <Container className="py-4">
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h2>Projekter</h2>
              <p className="text-muted mb-0">Administrer dine gulvplan projekter</p>
            </div>
            <div className="d-flex gap-2">
              <Button 
                variant="outline-primary" 
                onClick={createTestProject}
              >
                Opret test projekt
              </Button>
              <Button 
                variant="primary"
                onClick={() => router.push('/dashboard/workspace')}
              >
                Floor Plan Editor
              </Button>
              <Button 
                variant="outline-primary"
                onClick={() => router.push('/dashboard/workspace')}
              >
                Project Management
              </Button>
              <Button 
                variant="success"
                onClick={() => router.push('/dashboard/projects/demo')}
              >
                🏗️ Workspace Demo
              </Button>
            </div>
          </div>
        </Col>
      </Row>

      {error && (
        <Row className="mb-4">
          <Col>
            <Alert variant="danger">
              <Alert.Heading>Fejl</Alert.Heading>
              <p>{error}</p>
              <Button variant="outline-danger" onClick={loadProjects}>
                Prøv igen
              </Button>
            </Alert>
          </Col>
        </Row>
      )}

      {projects.length === 0 ? (
        <Row>
          <Col>
            <Card className="text-center py-5">
              <Card.Body>
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🏗️</div>
                <h4>Ingen projekter endnu</h4>
                <p className="text-muted">
                  Opret dit første projekt for at komme i gang med gulvplan analyse
                </p>
                <div className="d-flex gap-2 justify-content-center">
                  <Button 
                    variant="primary" 
                    onClick={createTestProject}
                  >
                    Opret test projekt
                  </Button>
                  <Button 
                    variant="outline-secondary"
                    onClick={() => router.push('/dashboard/workspace')}
                  >
                    Floor Plan Editor
                  </Button>
                  <Button 
                    variant="primary"
                    onClick={() => router.push('/dashboard/workspace')}
                  >
                    Project Management
                  </Button>
                  <Button 
                    variant="success"
                    onClick={() => router.push('/dashboard/projects/demo')}
                  >
                    🏗️ Demo Workspace
                  </Button>
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      ) : (
        <Row>
          {projects.map(project => (
            <Col key={project.id} lg={6} xl={4} className="mb-4">
              <Card className="h-100">
                <Card.Body>
                  <div className="d-flex justify-content-between align-items-start mb-3">
                    <div>
                      <h5 className="mb-1">{project.name}</h5>
                      {getStatusBadge(project.status)}
                    </div>
                  </div>

                  {project.description && (
                    <p className="text-muted small mb-3">
                      {project.description}
                    </p>
                  )}

                  <div className="d-flex justify-content-between text-muted small mb-3">
                    <span>📄 {project._count.documents} dokumenter</span>
                    <span>🏠 {project._count.rooms} rum</span>
                    <span>💰 {project._count.estimates || 0} estimater</span>
                  </div>

                  <div className="d-flex gap-2">
                    <Button 
                      variant="outline-primary" 
                      size="sm"
                      onClick={() => router.push(`/dashboard/projects/${project.id}`)}
                    >
                      Vis detaljer
                    </Button>
                    <Button 
                      variant="primary" 
                      size="sm"
                      onClick={() => router.push(`/dashboard/workspace?project=${project.id}`)}
                    >
                      🏗️ Workspace
                    </Button>
                    <Button 
                      variant="outline-secondary" 
                      size="sm"
                      onClick={() => router.push(`/dashboard/projects/${project.id}/floor-plan`)}
                    >
                      ✏️ Editor
                    </Button>
                  </div>
                </Card.Body>
                <Card.Footer className="text-muted small">
                  Oprettet {new Date(project.createdAt).toLocaleDateString('da-DK')}
                </Card.Footer>
              </Card>
            </Col>
          ))}
        </Row>
      )}
      </Container>
    </AppLayout>
  );
}