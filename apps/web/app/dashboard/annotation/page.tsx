'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, Container, Row, Col, Button, Badge, Table, Form, Modal } from 'react-bootstrap';
import { Plus, Eye, Edit, Download, BarChart3, Users, Clock, CheckCircle } from 'lucide-react';

interface AnnotationProject {
  id: string;
  name: string;
  description?: string;
  type: string;
  status: string;
  targetAccuracy?: number;
  consensusThreshold: number;
  createdAt: string;
  creator: {
    id: string;
    name: string;
    email: string;
  };
  _count: {
    tasks: number;
    assignments: number;
  };
}

interface ProjectStats {
  totalProjects: number;
  activeProjects: number;
  totalTasks: number;
  completedTasks: number;
  totalAnnotations: number;
  avgConfidence: number;
}

const AnnotationDashboard: React.FC = () => {
  const router = useRouter();
  const [projects, setProjects] = useState<AnnotationProject[]>([]);
  const [stats, setStats] = useState<ProjectStats>({
    totalProjects: 0,
    activeProjects: 0,
    totalTasks: 0,
    completedTasks: 0,
    totalAnnotations: 0,
    avgConfidence: 0
  });
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProject, setNewProject] = useState({
    name: '',
    description: '',
    type: 'FLOOR_PLAN',
    targetAccuracy: 0.95,
    consensusThreshold: 2
  });

  const projectTypes = [
    { value: 'FLOOR_PLAN', label: 'Floor Plan Analysis' },
    { value: 'ROOM_DETECTION', label: 'Room Detection' },
    { value: 'MEASUREMENT', label: 'Measurements' },
    { value: 'MATERIAL_CLASSIFICATION', label: 'Material Classification' },
    { value: 'DOCUMENT_STRUCTURE', label: 'Document Structure' },
    { value: 'TEXT_EXTRACTION', label: 'Text Extraction' }
  ];

  useEffect(() => {
    loadProjects();
    loadStats();
  }, []);

  const loadProjects = async () => {
    try {
      const response = await fetch('/api/proxy/annotations/projects');
      const data = await response.json();
      
      if (response.ok) {
        setProjects(data.data || []);
      } else {
        console.error('Failed to load annotation projects');
      }
    } catch (error) {
      console.error('Error loading annotation projects:', error);
    }
  };

  const loadStats = async () => {
    try {
      // This would aggregate stats from all projects
      const activeProjects = projects.filter(p => p.status === 'ACTIVE').length;
      const totalTasks = projects.reduce((sum, p) => sum + p._count.tasks, 0);
      
      setStats({
        totalProjects: projects.length,
        activeProjects,
        totalTasks,
        completedTasks: Math.floor(totalTasks * 0.7), // Mock data
        totalAnnotations: totalTasks * 15, // Mock data
        avgConfidence: 0.87 // Mock data
      });
    } catch (error) {
      console.error('Error loading stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async () => {
    try {
      const response = await fetch('/api/proxy/annotations/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(newProject)
      });

      if (response.ok) {
        setShowCreateModal(false);
        setNewProject({
          name: '',
          description: '',
          type: 'FLOOR_PLAN',
          targetAccuracy: 0.95,
          consensusThreshold: 2
        });
        loadProjects();
      } else {
        console.error('Failed to create project');
      }
    } catch (error) {
      console.error('Error creating project:', error);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, string> = {
      'ACTIVE': 'success',
      'PAUSED': 'warning',
      'COMPLETED': 'primary',
      'ARCHIVED': 'secondary'
    };
    return <Badge bg={variants[status] || 'secondary'}>{status}</Badge>;
  };

  const getTypeBadge = (type: string) => {
    const typeLabels: Record<string, string> = {
      'FLOOR_PLAN': 'Floor Plan',
      'ROOM_DETECTION': 'Room Detection',
      'MEASUREMENT': 'Measurements',
      'MATERIAL_CLASSIFICATION': 'Materials',
      'DOCUMENT_STRUCTURE': 'Documents',
      'TEXT_EXTRACTION': 'Text'
    };
    return <Badge bg="info" className="me-2">{typeLabels[type] || type}</Badge>;
  };

  if (loading) {
    return (
      <Container fluid className="py-4">
        <div className="d-flex justify-content-center">
          <div className="spinner-border" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container fluid className="py-4">
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h1 className="h3 mb-1">Data Annotation & Labeling</h1>
          <p className="text-muted mb-0">
            Manage annotation projects, assign tasks, and track quality metrics
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => setShowCreateModal(true)}
          className="d-flex align-items-center gap-2"
        >
          <Plus size={20} />
          New Project
        </Button>
      </div>

      {/* Stats Cards */}
      <Row className="g-3 mb-4">
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="d-flex align-items-center">
              <div className="flex-grow-1">
                <div className="text-muted small mb-1">Total Projects</div>
                <div className="h4 mb-0">{stats.totalProjects}</div>
              </div>
              <div className="text-primary">
                <BarChart3 size={24} />
              </div>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="d-flex align-items-center">
              <div className="flex-grow-1">
                <div className="text-muted small mb-1">Active Projects</div>
                <div className="h4 mb-0">{stats.activeProjects}</div>
              </div>
              <div className="text-success">
                <CheckCircle size={24} />
              </div>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="d-flex align-items-center">
              <div className="flex-grow-1">
                <div className="text-muted small mb-1">Total Tasks</div>
                <div className="h4 mb-0">{stats.totalTasks}</div>
                <div className="text-muted small">
                  {stats.completedTasks} completed
                </div>
              </div>
              <div className="text-info">
                <Clock size={24} />
              </div>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="d-flex align-items-center">
              <div className="flex-grow-1">
                <div className="text-muted small mb-1">Avg. Confidence</div>
                <div className="h4 mb-0">{(stats.avgConfidence * 100).toFixed(1)}%</div>
                <div className="text-muted small">
                  {stats.totalAnnotations} annotations
                </div>
              </div>
              <div className="text-warning">
                <Users size={24} />
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Projects Table */}
      <Card>
        <Card.Header>
          <div className="d-flex justify-content-between align-items-center">
            <h5 className="mb-0">Annotation Projects</h5>
            {projects.length > 0 && (
              <small className="text-muted">
                {projects.length} project{projects.length !== 1 ? 's' : ''}
              </small>
            )}
          </div>
        </Card.Header>
        <Card.Body className="p-0">
          {projects.length === 0 ? (
            <div className="text-center py-5">
              <div className="text-muted mb-3">
                <BarChart3 size={48} />
              </div>
              <h6>No Annotation Projects</h6>
              <p className="text-muted mb-3">
                Create your first annotation project to start labeling data for AI model training.
              </p>
              <Button
                variant="primary"
                onClick={() => setShowCreateModal(true)}
                className="d-flex align-items-center gap-2 mx-auto"
              >
                <Plus size={20} />
                Create Project
              </Button>
            </div>
          ) : (
            <Table responsive className="mb-0">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Tasks</th>
                  <th>Assignments</th>
                  <th>Target Accuracy</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <div>
                        <div className="fw-medium">{project.name}</div>
                        {project.description && (
                          <div className="text-muted small">{project.description}</div>
                        )}
                      </div>
                    </td>
                    <td>{getTypeBadge(project.type)}</td>
                    <td>{getStatusBadge(project.status)}</td>
                    <td>
                      <span className="badge bg-light text-dark">
                        {project._count.tasks}
                      </span>
                    </td>
                    <td>
                      <span className="badge bg-light text-dark">
                        {project._count.assignments}
                      </span>
                    </td>
                    <td>
                      {project.targetAccuracy ? 
                        `${(project.targetAccuracy * 100).toFixed(1)}%` : 
                        'N/A'
                      }
                    </td>
                    <td>
                      <div className="text-muted small">
                        {new Date(project.createdAt).toLocaleDateString()}
                      </div>
                      <div className="text-muted small">
                        by {project.creator.name}
                      </div>
                    </td>
                    <td>
                      <div className="d-flex gap-1">
                        <Link
                          href={`/dashboard/annotation/projects/${project.id}`}
                          className="btn btn-outline-primary btn-sm"
                        >
                          <Eye size={14} />
                        </Link>
                        <Link
                          href={`/dashboard/annotation/projects/${project.id}/annotate`}
                          className="btn btn-outline-success btn-sm"
                        >
                          <Edit size={14} />
                        </Link>
                        <Button
                          variant="outline-info"
                          size="sm"
                          onClick={() => router.push(`/dashboard/annotation/projects/${project.id}/stats`)}
                        >
                          <BarChart3 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card.Body>
      </Card>

      {/* Create Project Modal */}
      <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Create New Annotation Project</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Project Name *</Form.Label>
                  <Form.Control
                    type="text"
                    value={newProject.name}
                    onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
                    placeholder="Enter project name"
                    required
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Project Type *</Form.Label>
                  <Form.Select
                    value={newProject.type}
                    onChange={(e) => setNewProject({ ...newProject, type: e.target.value })}
                  >
                    {projectTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <Form.Group className="mb-3">
              <Form.Label>Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={newProject.description}
                onChange={(e) => setNewProject({ ...newProject, description: e.target.value })}
                placeholder="Describe the annotation project goals and requirements"
              />
            </Form.Group>

            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Target Accuracy (%)</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={newProject.targetAccuracy * 100}
                    onChange={(e) => setNewProject({ 
                      ...newProject, 
                      targetAccuracy: Number(e.target.value) / 100 
                    })}
                  />
                  <Form.Text className="text-muted">
                    Minimum accuracy required for annotations
                  </Form.Text>
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Consensus Threshold</Form.Label>
                  <Form.Control
                    type="number"
                    min="1"
                    max="10"
                    value={newProject.consensusThreshold}
                    onChange={(e) => setNewProject({ 
                      ...newProject, 
                      consensusThreshold: Number(e.target.value) 
                    })}
                  />
                  <Form.Text className="text-muted">
                    Number of annotators required for consensus
                  </Form.Text>
                </Form.Group>
              </Col>
            </Row>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleCreateProject}
            disabled={!newProject.name.trim()}
          >
            Create Project
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
};

export default AnnotationDashboard;