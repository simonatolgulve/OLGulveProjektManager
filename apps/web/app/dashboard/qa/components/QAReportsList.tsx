'use client';

import { useState, useEffect } from 'react';
import { Table, Button, Badge, Form, Modal, Alert, Spinner, Row, Col } from 'react-bootstrap';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
type QAReportType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'PROJECT_SUMMARY' | 'MATERIAL_USAGE' | 'CUSTOM';
type QAReportStatus = 'PENDING' | 'GENERATING' | 'READY' | 'FAILED';

interface QAReport {
  id: string;
  reportNumber?: string;
  type: QAReportType;
  status: QAReportStatus;
  projectId?: string;
  project?: {
    id: string;
    name: string;
  };
  dateFrom: string;
  dateTo: string;
  fileUrl?: string;
  generatedBy?: {
    id: string;
    name: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
}

interface GenerateQAReportDto {
  type: QAReportType;
  projectId?: string;
  dateFrom: string;
  dateTo: string;
  includePhotos?: boolean;
  includeMaterials?: boolean;
  format?: 'PDF' | 'EXCEL' | 'CSV';
}

interface QAReportsListProps {
  reports: QAReport[];
  projectId?: string;
  onProjectFilter: (projectId: string) => void;
  onRefresh: () => void;
}

export function QAReportsList({ reports, projectId, onProjectFilter, onRefresh }: QAReportsListProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [typeFilter, setTypeFilter] = useState<QAReportType | ''>('');
  const [statusFilter, setStatusFilter] = useState<QAReportStatus | ''>('');
  const [showGenerateModal, setShowGenerateModal] = useState(false);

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

  const getStatusBadge = (status: QAReportStatus) => {
    const variants = {
      PENDING: 'secondary',
      GENERATING: 'warning',
      READY: 'success',
      FAILED: 'danger'
    };

    const labels = {
      PENDING: 'Pending',
      GENERATING: 'Generating',
      READY: 'Ready',
      FAILED: 'Failed'
    };

    return (
      <Badge bg={variants[status] as any}>
        {labels[status]}
      </Badge>
    );
  };

  const getTypeBadge = (type: QAReportType) => {
    const variants: Record<string, string> = {
      DAILY: 'primary',
      WEEKLY: 'info',
      MONTHLY: 'secondary',
      PROJECT_SUMMARY: 'success',
      MATERIAL_USAGE: 'warning',
      CUSTOM: 'dark'
    };

    const labels: Record<string, string> = {
      DAILY: 'Daily',
      WEEKLY: 'Weekly',
      MONTHLY: 'Monthly',
      PROJECT_SUMMARY: 'Project Summary',
      MATERIAL_USAGE: 'Material Usage',
      CUSTOM: 'Custom'
    };

    return (
      <Badge bg={(variants[type] || 'secondary') as any}>
        {labels[type] || type}
      </Badge>
    );
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const handleDownload = async (report: QAReport) => {
    if (report.status !== 'READY') return;

    try {
      const response = await fetch(`/api/proxy/qa/reports/${report.id}/download`);
      if (!response.ok) {
        throw new Error('Download failed');
      }

      // For now, just show a success message since we're not actually generating PDFs
      alert(`Report "${report.reportNumber || 'Report'}" download would start here.`);
    } catch (err) {
      console.error('Download error:', err);
      alert('Download failed. Please try again.');
    }
  };

  const filteredReports = reports.filter((report: any) => {
    const matchesType = !typeFilter || report.type === typeFilter;
    const matchesStatus = !statusFilter || report.status === statusFilter;
    return matchesType && matchesStatus;
  });

  return (
    <div className="p-3">
      {/* Filters and Actions */}
      <div className="row mb-3">
        <div className="col-md-3">
          <Form.Group>
            <Form.Label className="small text-muted">Filter by Project</Form.Label>
            <Form.Select 
              value={projectId || ''} 
              onChange={(e) => onProjectFilter(e.target.value)}
              size="sm"
            >
              <option value="">All Projects</option>
              {projects.map(project => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Form.Select>
          </Form.Group>
        </div>
        <div className="col-md-3">
          <Form.Group>
            <Form.Label className="small text-muted">Filter by Type</Form.Label>
            <Form.Select 
              value={typeFilter} 
              onChange={(e) => setTypeFilter(e.target.value as QAReportType | '')}
              size="sm"
            >
              <option value="">All Types</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="PROJECT_SUMMARY">Project Summary</option>
              <option value="MATERIAL_USAGE">Material Usage</option>
              <option value="CUSTOM">Custom</option>
            </Form.Select>
          </Form.Group>
        </div>
        <div className="col-md-3">
          <Form.Group>
            <Form.Label className="small text-muted">Filter by Status</Form.Label>
            <Form.Select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value as QAReportStatus | '')}
              size="sm"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="GENERATING">Generating</option>
              <option value="READY">Ready</option>
              <option value="FAILED">Failed</option>
            </Form.Select>
          </Form.Group>
        </div>
        <div className="col-md-3 d-flex align-items-end gap-2">
          <Button 
            variant="primary" 
            size="sm" 
            onClick={() => setShowGenerateModal(true)}
            className="flex-grow-1"
          >
            <i className="bi bi-file-plus me-2"></i>
            Generate Report
          </Button>
          <Button variant="outline-secondary" size="sm" onClick={onRefresh}>
            <i className="bi bi-arrow-clockwise"></i>
          </Button>
        </div>
      </div>

      {/* Results Summary */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <small className="text-muted">
          Showing {filteredReports.length} of {reports.length} reports
        </small>
      </div>

      {/* Reports Table */}
      {filteredReports.length === 0 ? (
        <div className="text-center py-5">
          <div className="text-muted">
            <i className="bi bi-file-text display-1"></i>
            <h5 className="mt-3">No reports found</h5>
            <p>
              {reports.length === 0 
                ? "Generate your first report to get started"
                : "Try adjusting your filters to see more results"
              }
            </p>
            {reports.length === 0 && (
              <Button variant="primary" onClick={() => setShowGenerateModal(true)}>
                <i className="bi bi-file-plus me-2"></i>
                Generate Report
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="table-responsive">
          <Table hover className="mb-0">
            <thead className="table-light">
              <tr>
                <th>Report #</th>
                <th>Title</th>
                <th>Type</th>
                <th>Project</th>
                <th>Status</th>
                <th>Generated</th>
                <th>Size</th>
                <th>Generated By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.map((report) => (
                <tr key={report.id}>
                  <td>
                    <div className="fw-semibold">{report.reportNumber}</div>
                    <small className="text-muted">
                      Created: {formatDate(report.createdAt)}
                    </small>
                  </td>
                  <td>
                    <div className="fw-semibold">
                      {report.type} Report
                    </div>
                    <small className="text-muted text-truncate d-block" style={{ maxWidth: '200px' }}>
                      {report.dateFrom} - {report.dateTo}
                    </small>
                  </td>
                  <td>
                    {getTypeBadge(report.type)}
                  </td>
                  <td>
                    <div>{report.project?.name || 'Unknown'}</div>
                  </td>
                  <td>
                    {getStatusBadge(report.status)}
                  </td>
                  <td>
                    {report.updatedAt ? (
                      <div>
                        <div>{formatDate(report.updatedAt)}</div>
                      </div>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                  <td>
                    {report.status === 'READY' && report.fileUrl ? (
                      <Badge bg="info">
                        <i className="bi bi-file-pdf"></i> PDF
                      </Badge>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                  <td>
                    <div>{report.generatedBy?.name || 'Unknown'}</div>
                    <small className="text-muted">{(report.generatedBy as any)?.email}</small>
                  </td>
                  <td>
                    <div className="d-flex gap-1">
                      {report.status === 'READY' ? (
                        <Button 
                          variant="outline-primary" 
                          size="sm"
                          onClick={() => handleDownload(report)}
                        >
                          <i className="bi bi-download"></i>
                        </Button>
                      ) : report.status === 'GENERATING' ? (
                        <Button variant="outline-secondary" size="sm" disabled>
                          <Spinner animation="border" size="sm" />
                        </Button>
                      ) : (
                        <Button variant="outline-danger" size="sm" disabled>
                          <i className="bi bi-x-circle"></i>
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {/* Generate Report Modal */}
      <GenerateReportModal
        show={showGenerateModal}
        onHide={() => setShowGenerateModal(false)}
        projects={projects}
        defaultProjectId={projectId}
        onSuccess={() => {
          setShowGenerateModal(false);
          onRefresh();
        }}
      />
    </div>
  );
}

// Modal for generating reports
interface GenerateReportModalProps {
  show: boolean;
  onHide: () => void;
  projects: Project[];
  defaultProjectId?: string;
  onSuccess: () => void;
}

function GenerateReportModal({ 
  show, 
  onHide, 
  projects, 
  defaultProjectId, 
  onSuccess 
}: GenerateReportModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState<any>({
    type: 'PROJECT_SUMMARY',
    projectId: '',
    dateFrom: '',
    dateTo: '',
    includePhotos: true,
    includeMaterials: true,
    format: 'PDF'
  });

  useEffect(() => {
    if (show) {
      const today = new Date();
      const lastMonth = new Date(today);
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      
      setFormData({
        type: 'PROJECT_SUMMARY',
        projectId: defaultProjectId || '',
        dateFrom: lastMonth.toISOString().split('T')[0],
        dateTo: today.toISOString().split('T')[0],
        includePhotos: true,
        includeMaterials: true,
        format: 'PDF'
      });
      setError(null);
    }
  }, [show, defaultProjectId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.projectId) {
      setError('Please select a project');
      return;
    }

    if (!formData.dateFrom || !formData.dateTo) {
      setError('Please select a date range');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/proxy/qa/reports/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to generate report');
      }

      onSuccess();
    } catch (err) {
      console.error('Generate report error:', err);
      setError(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const handleReportTypeChange = (type: QAReportType) => {
    setFormData((prev: any) => ({
      ...prev,
      type: type
    }));
  };

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton>
        <Modal.Title>Generate QA Report</Modal.Title>
      </Modal.Header>

      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error && (
            <Alert variant="danger" className="mb-3">
              {error}
            </Alert>
          )}

          <Form.Group className="mb-3">
            <Form.Label>Project *</Form.Label>
            <Form.Select
              value={formData.projectId}
              onChange={(e) => setFormData((prev: any) => ({ 
                ...prev, 
                projectId: e.target.value 
              }))}
              required
            >
              <option value="">Select a project...</option>
              {projects.map(project => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Form.Select>
          </Form.Group>

          <Form.Group className="mb-3">
            <Form.Label>Report Type *</Form.Label>
            <Form.Select
              value={formData.type}
              onChange={(e) => handleReportTypeChange(e.target.value as QAReportType)}
              required
            >
              <option value="DAILY">Daily Report</option>
              <option value="WEEKLY">Weekly Report</option>
              <option value="MONTHLY">Monthly Report</option>
              <option value="PROJECT_SUMMARY">Project Summary</option>
              <option value="MATERIAL_USAGE">Material Usage</option>
              <option value="CUSTOM">Custom Report</option>
            </Form.Select>
          </Form.Group>

          <Row className="mb-3">
            <Col md={6}>
              <Form.Group>
                <Form.Label>Start Date *</Form.Label>
                <Form.Control
                  type="date"
                  value={formData.dateFrom}
                  onChange={(e) => setFormData((prev: any) => ({ 
                    ...prev, 
                    dateFrom: e.target.value 
                  }))}
                  required
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group>
                <Form.Label>End Date *</Form.Label>
                <Form.Control
                  type="date"
                  value={formData.dateTo}
                  onChange={(e) => setFormData((prev: any) => ({ 
                    ...prev, 
                    dateTo: e.target.value 
                  }))}
                  required
                />
              </Form.Group>
            </Col>
          </Row>

          <div className="mb-3">
            <Form.Label>Include in Report</Form.Label>
            <div>
              <Form.Check
                type="checkbox"
                label="Include Photos"
                checked={formData.includePhotos}
                onChange={(e) => setFormData((prev: any) => ({ 
                  ...prev, 
                  includePhotos: e.target.checked 
                }))}
              />
              <Form.Check
                type="checkbox"
                label="Include Material Usage"
                checked={formData.includeMaterials}
                onChange={(e) => setFormData((prev: any) => ({ 
                  ...prev, 
                  includeMaterials: e.target.checked 
                }))}
              />
            </div>
          </div>

          <Form.Group className="mb-3">
            <Form.Label>Export Format</Form.Label>
            <Form.Select
              value={formData.format}
              onChange={(e) => setFormData((prev: any) => ({ 
                ...prev, 
                format: e.target.value 
              }))}
            >
              <option value="PDF">PDF</option>
              <option value="EXCEL">Excel</option>
              <option value="CSV">CSV</option>
            </Form.Select>
          </Form.Group>
        </Modal.Body>

        <Modal.Footer>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? (
              <>
                <Spinner animation="border" size="sm" className="me-2" />
                Generating...
              </>
            ) : (
              'Generate Report'
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}