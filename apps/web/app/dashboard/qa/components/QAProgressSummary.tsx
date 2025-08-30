'use client';

import { useState, useEffect } from 'react';
import { Row, Col, Card, Button, Form, Alert, Spinner, ProgressBar, Table } from 'react-bootstrap';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
interface QAProgressSummary {
  totalEntries: number;
  completedEntries: number;
  pendingEntries: number;
  approvedEntries?: number;
  overallCompletionPercentage: number;
  completionRate?: number;
  approvalRate?: number;
  overallCompletion?: number;
  recentActivity?: number;
  totalMaterialCost: number;
  totalPhotoCount: number;
  materialUsage?: {
    totalItems: number;
    totalQuantityRecords: number;
    totalCost: number;
  };
  averageCompletionPercentage: number;
  entriesByStatus: {
    PENDING?: number;
    IN_PROGRESS?: number;
    COMPLETED?: number;
    APPROVED?: number;
    REJECTED?: number;
  };
  entriesByProject: Array<{
    projectId: string;
    projectName: string;
    count: number;
    completionPercentage: number;
  }>;
  recentEntries: Array<{
    id: string;
    entryNumber?: string;
    date: string;
    areaCompleted: string;
    completionPercentage: number;
    status: string;
    photos?: any[];
    materialUsage?: any[];
  }>;
  progress?: {
    totalEntries: number;
    completedEntries: number;
    approvedEntries: number;
    completionRate: number;
    approvalRate: number;
    overallCompletion: number;
    recentActivity: number;
  };
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
}

interface QAProgressSummaryProps {
  summary: QAProgressSummary | null;
  projectId?: string;
  onProjectFilter: (projectId: string) => void;
  onRefresh: () => void;
}

export function QAProgressSummary({ summary, projectId, onProjectFilter, onRefresh }: QAProgressSummaryProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      const response = await fetch('/api/proxy/projects');
      if (!response.ok) return;
      
      const data = await response.json();
      setProjects(data.projects || []);
    } catch (err) {
      console.error('Error loading projects:', err);
    }
  };

  const getProgressColor = (percentage: number) => {
    if (percentage >= 90) return 'success';
    if (percentage >= 75) return 'info';
    if (percentage >= 50) return 'warning';
    return 'danger';
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(amount);
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  if (!projectId) {
    return (
      <div className="p-4">
        <div className="text-center py-5">
          <i className="bi bi-graph-up display-1 text-muted"></i>
          <h5 className="mt-3 text-muted">Select a Project</h5>
          <p className="text-muted mb-4">Choose a project to view progress summary and analytics.</p>
          
          <div className="d-flex justify-content-center">
            <div style={{ maxWidth: '300px', width: '100%' }}>
              <Form.Select 
                value="" 
                onChange={(e) => onProjectFilter(e.target.value)}
                size="lg"
              >
                <option value="">Select a project...</option>
                {projects.map(project => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Form.Select>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="d-flex justify-content-center p-4">
        <Spinner animation="border" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="p-4">
        <Alert variant="info">
          No progress data available for the selected project.
        </Alert>
      </div>
    );
  }

  return (
    <div className="p-4">
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h5 className="mb-1">Progress Summary</h5>
          <p className="text-muted mb-0">Quality assurance progress and analytics</p>
        </div>
        <div className="d-flex gap-2 align-items-center">
          <Form.Select 
            value={projectId} 
            onChange={(e) => onProjectFilter(e.target.value)}
            size="sm"
            style={{ width: 'auto' }}
          >
            <option value="">All Projects</option>
            {projects.map(project => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Form.Select>
          <Button variant="outline-secondary" size="sm" onClick={onRefresh}>
            <i className="bi bi-arrow-clockwise"></i>
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" className="mb-4" dismissible onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Progress Overview Cards */}
      <Row className="mb-4">
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="text-center">
              <div className="display-6 text-primary mb-2">
                <i className="bi bi-check-circle"></i>
              </div>
              <h3 className="mb-1">{summary.progress?.totalEntries ?? summary.totalEntries ?? 0}</h3>
              <p className="text-muted mb-0">Total Entries</p>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="text-center">
              <div className="display-6 text-success mb-2">
                <i className="bi bi-check-circle-fill"></i>
              </div>
              <h3 className="mb-1">{summary.progress?.completedEntries ?? summary.completedEntries ?? 0}</h3>
              <p className="text-muted mb-0">Completed</p>
              <small className="text-success">
                {(summary.progress?.completionRate ?? 0).toFixed(1)}%
              </small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="text-center">
              <div className="display-6 text-info mb-2">
                <i className="bi bi-award"></i>
              </div>
              <h3 className="mb-1">{summary.progress?.approvedEntries ?? 0}</h3>
              <p className="text-muted mb-0">Approved</p>
              <small className="text-info">
                {(summary.progress?.approvalRate ?? 0).toFixed(1)}%
              </small>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="h-100">
            <Card.Body className="text-center">
              <div className="display-6 text-warning mb-2">
                <i className="bi bi-activity"></i>
              </div>
              <h3 className="mb-1">{summary.progress?.recentActivity ?? 0}</h3>
              <p className="text-muted mb-0">Recent Activity</p>
              <small className="text-muted">Last 30 days</small>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Progress Details */}
      <Row className="mb-4">
        <Col md={8}>
          <Card>
            <Card.Header>
              <h6 className="mb-0">Overall Completion Progress</h6>
            </Card.Header>
            <Card.Body>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span>Average Completion</span>
                  <span className="fw-semibold">
                    {(summary.progress?.overallCompletion ?? 0).toFixed(1)}%
                  </span>
                </div>
                <ProgressBar 
                  now={summary.progress?.overallCompletion ?? 0} 
                  variant={getProgressColor(summary.progress?.overallCompletion ?? 0)}
                  className="mb-3"
                />
              </div>

              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span>Completion Rate</span>
                  <span className="fw-semibold">
                    {(summary.progress?.completionRate ?? 0).toFixed(1)}%
                  </span>
                </div>
                <ProgressBar 
                  now={summary.progress?.completionRate ?? 0} 
                  variant={getProgressColor(summary.progress?.completionRate ?? 0)}
                  className="mb-3"
                />
              </div>

              <div className="mb-0">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span>Approval Rate</span>
                  <span className="fw-semibold">
                    {(summary.progress?.approvalRate ?? 0).toFixed(1)}%
                  </span>
                </div>
                <ProgressBar 
                  now={summary.progress?.approvalRate ?? 0} 
                  variant={getProgressColor(summary.progress?.approvalRate ?? 0)}
                />
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={4}>
          <Card>
            <Card.Header>
              <h6 className="mb-0">Material Usage Summary</h6>
            </Card.Header>
            <Card.Body>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-muted">Total Items:</span>
                  <span className="fw-semibold">{summary.materialUsage?.totalItems ?? 0}</span>
                </div>
              </div>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-muted">Records:</span>
                  <span className="fw-semibold">{summary.materialUsage?.totalQuantityRecords ?? 0}</span>
                </div>
              </div>
              <div className="mb-0">
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-muted">Total Cost:</span>
                  <span className="fw-semibold text-primary">
                    {formatCurrency(summary.materialUsage?.totalCost ?? 0)}
                  </span>
                </div>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Recent Entries */}
      {summary.recentEntries && summary.recentEntries.length > 0 && (
        <Card>
          <Card.Header>
            <h6 className="mb-0">Recent QA Entries</h6>
          </Card.Header>
          <Card.Body className="p-0">
            <div className="table-responsive">
              <Table className="mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Entry #</th>
                    <th>Date</th>
                    <th>Area</th>
                    <th>Status</th>
                    <th>Completion</th>
                    <th>Photos</th>
                    <th>Materials</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recentEntries.slice(0, 5).map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <div className="fw-semibold">{entry.entryNumber}</div>
                      </td>
                      <td>{formatDate(entry.date)}</td>
                      <td>
                        <div className="text-truncate" style={{ maxWidth: '150px' }}>
                          {entry.areaCompleted}
                        </div>
                      </td>
                      <td>
                        <span className={`badge bg-${getStatusBadgeColor(entry.status)}`}>
                          {getStatusLabel(entry.status)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge bg-${getProgressColor(entry.completionPercentage)}`}>
                          {entry.completionPercentage.toFixed(1)}%
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-info">
                          {entry.photos?.length || 0}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-warning">
                          {entry.materialUsage?.length || 0}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </Card.Body>
        </Card>
      )}
    </div>
  );
}

function getStatusBadgeColor(status: string) {
  const colors = {
    PENDING: 'secondary',
    IN_PROGRESS: 'warning',
    COMPLETED: 'success',
    APPROVED: 'primary',
    REJECTED: 'danger'
  };
  return colors[status as keyof typeof colors] || 'secondary';
}

function getStatusLabel(status: string) {
  const labels = {
    PENDING: 'Pending',
    IN_PROGRESS: 'In Progress',
    COMPLETED: 'Completed',
    APPROVED: 'Approved',
    REJECTED: 'Rejected'
  };
  return labels[status as keyof typeof labels] || status;
}