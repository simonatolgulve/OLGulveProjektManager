'use client';

import { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Nav, Tab, Spinner, Alert } from 'react-bootstrap';
import { QAEntryList } from './components/QAEntryList';
import { QAProgressSummary } from './components/QAProgressSummary';
import { QAReportsList } from './components/QAReportsList';
import { NewQAEntryModal } from './components/NewQAEntryModal';
// Type definitions - these should come from @olgulve/shared/types but there's a build issue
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

interface ProgressType {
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

export default function QAPage() {
  const [activeTab, setActiveTab] = useState('entries');
  const [projectId, setProjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // State for different tabs
  const [qaEntries, setQAEntries] = useState<QAEntry[]>([]);
  const [progressSummary, setProgressSummary] = useState<ProgressType | null>(null);
  const [reports, setReports] = useState<QAReport[]>([]);

  // Modal states
  const [showNewEntryModal, setShowNewEntryModal] = useState(false);

  useEffect(() => {
    loadInitialData();
  }, [projectId]);

  const loadInitialData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Load data based on active tab and project
      await Promise.all([
        loadQAEntries(),
        projectId ? loadProgressSummary() : null,
        loadReports()
      ]);
    } catch (err) {
      console.error('Error loading QA data:', err);
      setError('Failed to load QA data. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const loadQAEntries = async () => {
    try {
      const params = new URLSearchParams();
      if (projectId) params.set('projectId', projectId);
      params.set('limit', '20');

      const response = await fetch(`/api/proxy/qa/entries?${params.toString()}`);
      if (!response.ok) throw new Error('Failed to fetch QA entries');

      const data = await response.json();
      setQAEntries(data.entries || []);
    } catch (err) {
      console.error('Error loading QA entries:', err);
      throw err;
    }
  };

  const loadProgressSummary = async () => {
    if (!projectId) return;

    try {
      const response = await fetch(`/api/proxy/qa/projects/${projectId}/progress`);
      if (!response.ok) throw new Error('Failed to fetch progress summary');

      const data = await response.json();
      setProgressSummary(data);
    } catch (err) {
      console.error('Error loading progress summary:', err);
      throw err;
    }
  };

  const loadReports = async () => {
    try {
      const params = new URLSearchParams();
      if (projectId) params.set('projectId', projectId);
      params.set('limit', '10');

      const response = await fetch(`/api/proxy/qa/reports?${params.toString()}`);
      if (!response.ok) throw new Error('Failed to fetch reports');

      const data = await response.json();
      setReports(data.reports || []);
    } catch (err) {
      console.error('Error loading reports:', err);
      throw err;
    }
  };

  const handleNewEntry = () => {
    setShowNewEntryModal(true);
  };

  const handleEntryCreated = () => {
    setShowNewEntryModal(false);
    loadQAEntries();
    if (projectId) loadProgressSummary();
  };

  const handleTabSelect = (tab: string | null) => {
    if (tab) {
      setActiveTab(tab);
      // Update URL without page reload
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      if (projectId) url.searchParams.set('projectId', projectId);
      window.history.pushState({}, '', url.toString());
    }
  };

  const handleProjectFilter = (newProjectId: string) => {
    setProjectId(newProjectId);
    // Update URL
    const url = new URL(window.location.href);
    if (newProjectId) {
      url.searchParams.set('projectId', newProjectId);
    } else {
      url.searchParams.delete('projectId');
    }
    window.history.pushState({}, '', url.toString());
  };

  if (loading) {
    return (
      <Container fluid className="py-4">
        <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
          <Spinner animation="border" role="status">
            <span className="visually-hidden">Loading QA data...</span>
          </Spinner>
        </div>
      </Container>
    );
  }

  return (
    <Container fluid className="py-4">
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h1 className="mb-1">Quality Assurance</h1>
              <p className="text-muted mb-0">Track project progress, material usage, and quality documentation</p>
            </div>
            <div className="d-flex gap-2">
              <button 
                className="btn btn-primary"
                onClick={handleNewEntry}
              >
                <i className="bi bi-plus-circle me-2"></i>
                New QA Entry
              </button>
            </div>
          </div>
        </Col>
      </Row>

      {error && (
        <Row className="mb-4">
          <Col>
            <Alert variant="danger" dismissible onClose={() => setError(null)}>
              <Alert.Heading>Error</Alert.Heading>
              {error}
            </Alert>
          </Col>
        </Row>
      )}

      <Row>
        <Col>
          <Card>
            <Card.Header className="bg-light">
              <Tab.Container activeKey={activeTab} onSelect={handleTabSelect}>
                <Nav variant="tabs" className="border-0">
                  <Nav.Item>
                    <Nav.Link eventKey="entries">
                      <i className="bi bi-list-check me-2"></i>
                      QA Entries
                    </Nav.Link>
                  </Nav.Item>
                  <Nav.Item>
                    <Nav.Link eventKey="progress">
                      <i className="bi bi-graph-up me-2"></i>
                      Progress
                    </Nav.Link>
                  </Nav.Item>
                  <Nav.Item>
                    <Nav.Link eventKey="reports">
                      <i className="bi bi-file-text me-2"></i>
                      Reports
                    </Nav.Link>
                  </Nav.Item>
                </Nav>
              </Tab.Container>
            </Card.Header>

            <Card.Body className="p-0">
              <Tab.Container activeKey={activeTab}>
                <Tab.Content>
                  <Tab.Pane eventKey="entries">
                    <QAEntryList 
                      entries={qaEntries}
                      projectId={projectId}
                      onProjectFilter={handleProjectFilter}
                      onRefresh={loadQAEntries}
                    />
                  </Tab.Pane>

                  <Tab.Pane eventKey="progress">
                    <QAProgressSummary 
                      summary={progressSummary}
                      projectId={projectId}
                      onProjectFilter={handleProjectFilter}
                      onRefresh={loadProgressSummary}
                    />
                  </Tab.Pane>

                  <Tab.Pane eventKey="reports">
                    <QAReportsList 
                      reports={reports}
                      projectId={projectId}
                      onProjectFilter={handleProjectFilter}
                      onRefresh={loadReports}
                    />
                  </Tab.Pane>
                </Tab.Content>
              </Tab.Container>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* New QA Entry Modal */}
      <NewQAEntryModal
        show={showNewEntryModal}
        onHide={() => setShowNewEntryModal(false)}
        onSuccess={handleEntryCreated}
        defaultProjectId={projectId}
      />
    </Container>
  );
}