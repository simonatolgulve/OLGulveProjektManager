'use client';

import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Badge, Spinner, Form, InputGroup, Dropdown, Modal } from 'react-bootstrap';
import { QAEntryDetailModal } from './QAEntryDetailModal';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
type QAEntryStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'APPROVED' | 'REJECTED';

interface QAEntry {
  id: string;
  entryNumber?: string;
  date: string;
  areaCompleted: string;
  description: string;
  notes?: string;
  projectId: string;
  project?: {
    id: string;
    name: string;
    description?: string;
  };
  completionPercentage?: number;
  status?: string;
  createdById?: string;
  createdBy?: {
    id: string;
    name: string;
  };
  approvedById?: string;
  approvedBy?: {
    id: string;
    name: string;
  };
  approvedAt?: string;
  photos?: any[];
  materialUsage?: any[];
  createdAt: string;
  updatedAt: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
}

interface QAEntryListProps {
  entries: QAEntry[];
  projectId?: string;
  onProjectFilter: (projectId: string) => void;
  onRefresh: () => void;
}

export function QAEntryList({ entries, projectId, onProjectFilter, onRefresh }: QAEntryListProps) {
  const [loading, setLoading] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [statusFilter, setStatusFilter] = useState<QAEntryStatus | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<QAEntry | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  // Load projects for filter dropdown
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

  const getStatusBadge = (status?: string) => {
    const actualStatus = (status || 'PENDING') as QAEntryStatus;
    const variants = {
      PENDING: 'secondary',
      IN_PROGRESS: 'warning',
      COMPLETED: 'success',
      APPROVED: 'primary',
      REJECTED: 'danger'
    };

    const labels = {
      PENDING: 'Pending',
      IN_PROGRESS: 'In Progress',
      COMPLETED: 'Completed',
      APPROVED: 'Approved',
      REJECTED: 'Rejected'
    };

    return (
      <Badge bg={variants[actualStatus] as any}>
        {labels[actualStatus]}
      </Badge>
    );
  };

  const getCompletionBadge = (percentage?: number) => {
    const pct = percentage ?? 0;
    let variant = 'danger';
    if (pct >= 75) variant = 'success';
    else if (pct >= 50) variant = 'warning';
    else if (pct >= 25) variant = 'info';

    return (
      <Badge bg={variant as any}>
        {pct.toFixed(1)}%
      </Badge>
    );
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const handleEntryClick = (entry: QAEntry) => {
    setSelectedEntry(entry);
    setShowDetailModal(true);
  };

  const handleDetailModalClose = () => {
    setShowDetailModal(false);
    setSelectedEntry(null);
    onRefresh(); // Refresh list in case entry was updated
  };

  const filteredEntries = entries.filter(entry => {
    const matchesStatus = !statusFilter || entry.status === statusFilter;
    const matchesSearch = !searchTerm || 
      entry.areaCompleted.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.entryNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.createdBy?.name?.toLowerCase().includes(searchTerm.toLowerCase());
    
    return matchesStatus && matchesSearch;
  });

  if (loading) {
    return (
      <div className="d-flex justify-content-center p-4">
        <Spinner animation="border" />
      </div>
    );
  }

  return (
    <div className="p-3">
      {/* Filters */}
      <div className="row mb-3">
        <div className="col-md-4">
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
            <Form.Label className="small text-muted">Filter by Status</Form.Label>
            <Form.Select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value as QAEntryStatus | '')}
              size="sm"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </Form.Select>
          </Form.Group>
        </div>
        <div className="col-md-5">
          <Form.Group>
            <Form.Label className="small text-muted">Search</Form.Label>
            <InputGroup size="sm">
              <Form.Control
                type="text"
                placeholder="Search by area, entry number, or description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <Button variant="outline-secondary" onClick={() => setSearchTerm('')}>
                <i className="bi bi-x"></i>
              </Button>
            </InputGroup>
          </Form.Group>
        </div>
      </div>

      {/* Results Summary */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <small className="text-muted">
          Showing {filteredEntries.length} of {entries.length} entries
        </small>
        <Button variant="outline-secondary" size="sm" onClick={onRefresh}>
          <i className="bi bi-arrow-clockwise me-1"></i>
          Refresh
        </Button>
      </div>

      {/* Entries Table */}
      {filteredEntries.length === 0 ? (
        <div className="text-center py-5">
          <div className="text-muted">
            <i className="bi bi-inbox display-1"></i>
            <h5 className="mt-3">No QA entries found</h5>
            <p>
              {entries.length === 0 
                ? "Create your first QA entry to get started"
                : "Try adjusting your filters to see more results"
              }
            </p>
          </div>
        </div>
      ) : (
        <div className="table-responsive">
          <Table hover className="mb-0">
            <thead className="table-light">
              <tr>
                <th>Entry #</th>
                <th>Date</th>
                <th>Area Completed</th>
                <th>Status</th>
                <th>Completion</th>
                <th>Photos</th>
                <th>Materials</th>
                <th>Created By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.map((entry) => (
                <tr 
                  key={entry.id} 
                  className="cursor-pointer"
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleEntryClick(entry)}
                >
                  <td>
                    <div className="fw-semibold">{entry.entryNumber}</div>
                    <small className="text-muted">{entry.project?.name}</small>
                  </td>
                  <td>
                    <div>{formatDate(entry.date)}</div>
                    <small className="text-muted">
                      {new Date(entry.createdAt).toLocaleDateString('da-DK')}
                    </small>
                  </td>
                  <td>
                    <div className="fw-semibold">{entry.areaCompleted}</div>
                    {entry.description && (
                      <small className="text-muted text-truncate d-block" style={{ maxWidth: '200px' }}>
                        {entry.description}
                      </small>
                    )}
                  </td>
                  <td>
                    {getStatusBadge(entry.status)}
                  </td>
                  <td>
                    {getCompletionBadge(entry.completionPercentage)}
                  </td>
                  <td>
                    <Badge bg="info">
                      {entry.photos?.length || 0} photos
                    </Badge>
                  </td>
                  <td>
                    <Badge bg="warning">
                      {entry.materialUsage?.length || 0} items
                    </Badge>
                  </td>
                  <td>
                    <div>{entry.createdBy?.name || 'Unknown'}</div>
                    <small className="text-muted">{(entry.createdBy as any)?.email}</small>
                  </td>
                  <td>
                    <div className="d-flex gap-1">
                      <Button 
                        variant="outline-primary" 
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEntryClick(entry);
                        }}
                      >
                        <i className="bi bi-eye"></i>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {/* Detail Modal */}
      {selectedEntry && (
        <QAEntryDetailModal
          show={showDetailModal}
          onHide={handleDetailModalClose}
          entry={selectedEntry}
        />
      )}
    </div>
  );
}