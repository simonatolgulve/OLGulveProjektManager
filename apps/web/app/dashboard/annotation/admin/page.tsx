'use client';

import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Button, Badge, Modal, Form, Alert, Tabs, Tab } from 'react-bootstrap';
import { Users, UserPlus, Settings, BarChart3, Download, Eye, Edit, Trash2 } from 'lucide-react';

interface AnnotationProject {
  id: string;
  name: string;
  type: string;
  status: string;
  createdAt: string;
  _count: {
    tasks: number;
    assignments: number;
  };
}

interface AnnotatorStats {
  id: string;
  name: string;
  email: string;
  totalAssignments: number;
  completedAssignments: number;
  avgQualityScore: number;
  avgTimePerTask: number;
  totalAnnotations: number;
}

const AnnotationAdminPage: React.FC = () => {
  const [projects, setProjects] = useState<AnnotationProject[]>([]);
  const [annotators, setAnnotators] = useState<AnnotatorStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('projects');
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedProject, setSelectedProject] = useState<string>('');
  
  const [newTask, setNewTask] = useState({
    name: '',
    description: '',
    documentId: '',
    priority: 'MEDIUM',
    requiresConsensus: true,
    minAnnotations: 2,
    maxAnnotations: 5
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      
      // Load projects
      const projectsResponse = await fetch('/api/proxy/annotations/projects');
      if (projectsResponse.ok) {
        const projectsData = await projectsResponse.json();
        setProjects(projectsData.data || []);
      }
      
      // Load annotator stats (mock data for now)
      setAnnotators([
        {
          id: '1',
          name: 'Alice Smith',
          email: 'alice@company.com',
          totalAssignments: 25,
          completedAssignments: 22,
          avgQualityScore: 0.94,
          avgTimePerTask: 35,
          totalAnnotations: 340
        },
        {
          id: '2',
          name: 'Bob Johnson',
          email: 'bob@company.com',
          totalAssignments: 18,
          completedAssignments: 16,
          avgQualityScore: 0.87,
          avgTimePerTask: 42,
          totalAnnotations: 256
        },
        {
          id: '3',
          name: 'Carol Davis',
          email: 'carol@company.com',
          totalAssignments: 30,
          completedAssignments: 28,
          avgQualityScore: 0.91,
          avgTimePerTask: 38,
          totalAnnotations: 420
        }
      ]);
      
    } catch (error) {
      console.error('Error loading admin data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTask = async () => {
    try {
      const response = await fetch('/api/proxy/annotations/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...newTask,
          projectId: selectedProject
        })
      });

      if (response.ok) {
        setShowTaskModal(false);
        setNewTask({
          name: '',
          description: '',
          documentId: '',
          priority: 'MEDIUM',
          requiresConsensus: true,
          minAnnotations: 2,
          maxAnnotations: 5
        });
        loadData();
      }
    } catch (error) {
      console.error('Error creating task:', error);
    }
  };

  const exportProjectData = async (projectId: string, format: string) => {
    try {
      const response = await fetch(`/api/proxy/annotations/projects/${projectId}/export`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          format,
          includeValidated: true,
          includeUnvalidated: false
        })
      });

      if (response.ok) {
        const data = await response.json();
        alert(`Export started. Export ID: ${data.exportId}`);
      }
    } catch (error) {
      console.error('Error starting export:', error);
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

  const getQualityBadge = (score: number) => {
    if (score >= 0.9) return <Badge bg="success">{(score * 100).toFixed(0)}%</Badge>;
    if (score >= 0.8) return <Badge bg="warning">{(score * 100).toFixed(0)}%</Badge>;
    return <Badge bg="danger">{(score * 100).toFixed(0)}%</Badge>;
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
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h1 className="h3 mb-1">Annotation Administration</h1>
          <p className="text-muted mb-0">Manage annotation projects, tasks, and annotator performance</p>
        </div>
        <div className="d-flex gap-2">
          <Button variant="outline-primary" onClick={() => setShowTaskModal(true)}>
            <UserPlus size={20} className="me-1" />
            Create Task
          </Button>
          <Button variant="outline-secondary">
            <Settings size={20} className="me-1" />
            Settings
          </Button>
        </div>
      </div>

      <Tabs activeKey={activeTab} onSelect={(tab) => setActiveTab(tab || 'projects')} className="mb-4">
        {/* Projects Tab */}
        <Tab eventKey="projects" title="Projects">
          <Card>
            <Card.Header>
              <h5 className="mb-0">Annotation Projects</h5>
            </Card.Header>
            <Card.Body className="p-0">
              <Table responsive className="mb-0">
                <thead>
                  <tr>
                    <th>Project Name</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Tasks</th>
                    <th>Assignments</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr key={project.id}>
                      <td className="fw-medium">{project.name}</td>
                      <td>
                        <Badge bg="info">
                          {project.type.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                      <td>{getStatusBadge(project.status)}</td>
                      <td>
                        <Badge bg="light" text="dark">{project._count.tasks}</Badge>
                      </td>
                      <td>
                        <Badge bg="light" text="dark">{project._count.assignments}</Badge>
                      </td>
                      <td className="text-muted">
                        {new Date(project.createdAt).toLocaleDateString()}
                      </td>
                      <td>
                        <div className="d-flex gap-1">
                          <Button
                            variant="outline-primary"
                            size="sm"
                            href={`/dashboard/annotation/projects/${project.id}`}
                          >
                            <Eye size={14} />
                          </Button>
                          <Button
                            variant="outline-secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedProject(project.id);
                              setShowTaskModal(true);
                            }}
                          >
                            <UserPlus size={14} />
                          </Button>
                          <Button
                            variant="outline-success"
                            size="sm"
                            onClick={() => exportProjectData(project.id, 'COCO')}
                          >
                            <Download size={14} />
                          </Button>
                          <Button
                            variant="outline-info"
                            size="sm"
                            href={`/dashboard/annotation/projects/${project.id}/stats`}
                          >
                            <BarChart3 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Tab>

        {/* Annotators Tab */}
        <Tab eventKey="annotators" title="Annotators">
          <Card>
            <Card.Header>
              <div className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0">Annotator Performance</h5>
                <Button variant="outline-primary" size="sm">
                  <UserPlus size={16} className="me-1" />
                  Invite Annotator
                </Button>
              </div>
            </Card.Header>
            <Card.Body className="p-0">
              <Table responsive className="mb-0">
                <thead>
                  <tr>
                    <th>Annotator</th>
                    <th>Assignments</th>
                    <th>Completion Rate</th>
                    <th>Quality Score</th>
                    <th>Avg. Time/Task</th>
                    <th>Total Annotations</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {annotators.map((annotator) => (
                    <tr key={annotator.id}>
                      <td>
                        <div>
                          <div className="fw-medium">{annotator.name}</div>
                          <div className="text-muted small">{annotator.email}</div>
                        </div>
                      </td>
                      <td>
                        <div>{annotator.completedAssignments} / {annotator.totalAssignments}</div>
                      </td>
                      <td>
                        <div className="d-flex align-items-center">
                          <span className="me-2">
                            {((annotator.completedAssignments / annotator.totalAssignments) * 100).toFixed(0)}%
                          </span>
                        </div>
                      </td>
                      <td>
                        {getQualityBadge(annotator.avgQualityScore)}
                      </td>
                      <td>{annotator.avgTimePerTask} min</td>
                      <td>
                        <Badge bg="light" text="dark">{annotator.totalAnnotations}</Badge>
                      </td>
                      <td>
                        <div className="d-flex gap-1">
                          <Button
                            variant="outline-primary"
                            size="sm"
                            onClick={() => setShowAssignModal(true)}
                          >
                            <UserPlus size={14} />
                          </Button>
                          <Button variant="outline-secondary" size="sm">
                            <Eye size={14} />
                          </Button>
                          <Button variant="outline-info" size="sm">
                            <BarChart3 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Tab>

        {/* Quality Control Tab */}
        <Tab eventKey="quality" title="Quality Control">
          <Row className="g-4">
            <Col md={6}>
              <Card>
                <Card.Header>
                  <h6 className="mb-0">Inter-Annotator Agreement</h6>
                </Card.Header>
                <Card.Body>
                  <div className="text-center">
                    <div className="h2 mb-1">87.3%</div>
                    <div className="text-muted">Average Agreement Score</div>
                  </div>
                  
                  <div className="mt-4">
                    <div className="d-flex justify-content-between mb-2">
                      <span>High Agreement (>90%)</span>
                      <Badge bg="success">234 tasks</Badge>
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                      <span>Medium Agreement (70-90%)</span>
                      <Badge bg="warning">89 tasks</Badge>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span>Low Agreement (<70%)</span>
                      <Badge bg="danger">23 tasks</Badge>
                    </div>
                  </div>
                </Card.Body>
              </Card>
            </Col>

            <Col md={6}>
              <Card>
                <Card.Header>
                  <h6 className="mb-0">Validation Status</h6>
                </Card.Header>
                <Card.Body>
                  <div className="text-center">
                    <div className="h2 mb-1">1,247</div>
                    <div className="text-muted">Total Annotations</div>
                  </div>
                  
                  <div className="mt-4">
                    <div className="d-flex justify-content-between mb-2">
                      <span>Validated</span>
                      <Badge bg="success">1,089 (87%)</Badge>
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                      <span>Pending Review</span>
                      <Badge bg="warning">123 (10%)</Badge>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span>Requires Attention</span>
                      <Badge bg="danger">35 (3%)</Badge>
                    </div>
                  </div>
                </Card.Body>
              </Card>
            </Col>
          </Row>

          <Card className="mt-4">
            <Card.Header>
              <h6 className="mb-0">Tasks Requiring Review</h6>
            </Card.Header>
            <Card.Body>
              <Alert variant="info">
                <strong>35 tasks</strong> need manual review due to low inter-annotator agreement 
                or quality concerns.
              </Alert>
              <Button variant="primary">Review Tasks</Button>
            </Card.Body>
          </Card>
        </Tab>

        {/* Active Learning Tab */}
        <Tab eventKey="active-learning" title="Active Learning">
          <Row className="g-4">
            <Col md={4}>
              <Card>
                <Card.Body className="text-center">
                  <div className="text-primary mb-2">
                    <BarChart3 size={24} />
                  </div>
                  <div className="h4 mb-1">156</div>
                  <div className="text-muted small">Uncertainty Samples</div>
                </Card.Body>
              </Card>
            </Col>
            <Col md={4}>
              <Card>
                <Card.Body className="text-center">
                  <div className="text-success mb-2">
                    <Users size={24} />
                  </div>
                  <div className="h4 mb-1">89</div>
                  <div className="text-muted small">Diversity Samples</div>
                </Card.Body>
              </Card>
            </Col>
            <Col md={4}>
              <Card>
                <Card.Body className="text-center">
                  <div className="text-warning mb-2">
                    <Settings size={24} />
                  </div>
                  <div className="h4 mb-1">73.2%</div>
                  <div className="text-muted small">Model Confidence</div>
                </Card.Body>
              </Card>
            </Col>
          </Row>

          <Card className="mt-4">
            <Card.Header>
              <h6 className="mb-0">Suggested Tasks for Annotation</h6>
            </Card.Header>
            <Card.Body>
              <p className="text-muted">
                Based on active learning algorithms, these documents would benefit most from annotation:
              </p>
              <Table size="sm">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Uncertainty Score</th>
                    <th>Diversity Score</th>
                    <th>Priority</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>floor_plan_042.pdf</td>
                    <td><Badge bg="danger">0.92</Badge></td>
                    <td><Badge bg="warning">0.67</Badge></td>
                    <td><Badge bg="danger">HIGH</Badge></td>
                    <td>
                      <Button size="sm" variant="primary">Create Task</Button>
                    </td>
                  </tr>
                  <tr>
                    <td>blueprint_layout_15.jpg</td>
                    <td><Badge bg="warning">0.78</Badge></td>
                    <td><Badge bg="success">0.84</Badge></td>
                    <td><Badge bg="warning">MEDIUM</Badge></td>
                    <td>
                      <Button size="sm" variant="outline-primary">Create Task</Button>
                    </td>
                  </tr>
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Tab>
      </Tabs>

      {/* Create Task Modal */}
      <Modal show={showTaskModal} onHide={() => setShowTaskModal(false)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Create Annotation Task</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Task Name *</Form.Label>
                  <Form.Control
                    type="text"
                    value={newTask.name}
                    onChange={(e) => setNewTask({ ...newTask, name: e.target.value })}
                    placeholder="Enter task name"
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Priority</Form.Label>
                  <Form.Select
                    value={newTask.priority}
                    onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <Form.Group className="mb-3">
              <Form.Label>Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={newTask.description}
                onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                placeholder="Describe the annotation requirements"
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label>Document ID *</Form.Label>
              <Form.Control
                type="text"
                value={newTask.documentId}
                onChange={(e) => setNewTask({ ...newTask, documentId: e.target.value })}
                placeholder="Enter document ID to annotate"
              />
              <Form.Text className="text-muted">
                The ID of the document that needs to be annotated
              </Form.Text>
            </Form.Group>

            <Row>
              <Col md={4}>
                <Form.Group className="mb-3">
                  <Form.Label>Min Annotations</Form.Label>
                  <Form.Control
                    type="number"
                    min="1"
                    value={newTask.minAnnotations}
                    onChange={(e) => setNewTask({ 
                      ...newTask, 
                      minAnnotations: Number(e.target.value) 
                    })}
                  />
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group className="mb-3">
                  <Form.Label>Max Annotations</Form.Label>
                  <Form.Control
                    type="number"
                    min="1"
                    value={newTask.maxAnnotations}
                    onChange={(e) => setNewTask({ 
                      ...newTask, 
                      maxAnnotations: Number(e.target.value) 
                    })}
                  />
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group className="mb-3">
                  <Form.Label>Requires Consensus</Form.Label>
                  <Form.Check
                    type="switch"
                    checked={newTask.requiresConsensus}
                    onChange={(e) => setNewTask({ 
                      ...newTask, 
                      requiresConsensus: e.target.checked 
                    })}
                    label="Enable consensus validation"
                  />
                </Form.Group>
              </Col>
            </Row>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowTaskModal(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleCreateTask}
            disabled={!newTask.name.trim() || !newTask.documentId.trim()}
          >
            Create Task
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Assignment Modal */}
      <Modal show={showAssignModal} onHide={() => setShowAssignModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Assign Annotation Task</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>Assign annotation tasks to annotators based on their expertise and workload.</p>
          {/* Assignment form would go here */}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowAssignModal(false)}>
            Cancel
          </Button>
          <Button variant="primary">
            Assign Task
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
};

export default AnnotationAdminPage;