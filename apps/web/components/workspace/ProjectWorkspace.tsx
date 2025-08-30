'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Container, Row, Col, Card, Badge, Button, ButtonGroup, Tabs, Tab, Alert, Spinner, ProgressBar } from 'react-bootstrap';
import { useRouter } from 'next/navigation';

// Workspace Tab Components
import { ProjectOverviewTab } from './tabs/ProjectOverviewTab';
import { FloorPlansTab } from './tabs/FloorPlansTab';
import { EstimationTab } from './tabs/EstimationTab';
import { QuotesTab } from './tabs/QuotesTab';
import { DocumentsTab } from './DocumentsTab';
import { InboxTab } from './InboxTab';
import { ProjectTimelineTab } from './tabs/ProjectTimelineTab';
import { ProjectSettingsTab } from './tabs/ProjectSettingsTab';

// Hooks and utilities
import { 
  useProjectSummary,
  useProjectDetails,
  useProjectStats 
} from '@/lib/hooks/useProjectData';

interface ProjectWorkspaceProps {
  projectId: string;
  initialTab?: string;
  className?: string;
}

interface ProjectHeader {
  id: string;
  name: string;
  status: string;
  progress: number;
  contractValue: number;
  startDate?: string;
  endDate?: string;
  clientName: string;
  clientCompany?: string;
  lastUpdated: string;
}

interface ProjectMetrics {
  documentsTotal: number;
  documentsProcessed: number;
  roomsDetected: number;
  totalArea: number;
  estimatesCreated: number;
  quotesGenerated: number;
  reviewItems: number;
  completionPercentage: number;
}

interface WorkspaceTab {
  key: string;
  label: string;
  icon: string;
  badge?: number | string;
  disabled?: boolean;
  description: string;
}

const PROJECT_STATUS_CONFIG = {
  PLANNING: { label: 'Planlægning', variant: 'info', progress: 10 },
  IN_PROGRESS: { label: 'I gang', variant: 'primary', progress: 50 },
  REVIEW: { label: 'Gennemgang', variant: 'warning', progress: 80 },
  COMPLETED: { label: 'Afsluttet', variant: 'success', progress: 100 },
  ON_HOLD: { label: 'På pause', variant: 'secondary', progress: 30 },
  CANCELLED: { label: 'Annulleret', variant: 'danger', progress: 0 }
} as const;

export function ProjectWorkspace({ 
  projectId, 
  initialTab = 'overview',
  className = ''
}: ProjectWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  
  // Project data hooks
  const { summary: projectSummary, loading: summaryLoading, error: summaryError } = useProjectSummary(projectId);
  const { project: projectDetails, loading: detailsLoading, error: detailsError } = useProjectDetails(projectId);
  const { stats: projectStats, loading: statsLoading, error: statsError } = useProjectStats(projectId);

  // Responsive detection
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width <= 768);
      setIsTablet(width > 768 && width <= 1024);
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Overall loading state
  const overallLoading = summaryLoading || detailsLoading || statsLoading;
  const overallError = summaryError || detailsError || statsError;

  // Memoized project header data
  const projectHeader = useMemo((): ProjectHeader | null => {
    if (!projectDetails || !projectSummary) return null;
    
    return {
      id: projectDetails.id,
      name: projectDetails.name,
      status: projectDetails.status,
      progress: PROJECT_STATUS_CONFIG[projectDetails.status as keyof typeof PROJECT_STATUS_CONFIG]?.progress || 0,
      contractValue: projectSummary.latestEstimate?.amount || 0,
      startDate: (projectDetails as any).startDate,
      endDate: (projectDetails as any).endDate,
      clientName: (projectDetails as any).clientName || 'Unknown Client',
      clientCompany: (projectDetails as any).clientCompany,
      lastUpdated: (projectDetails as any).updatedAt
    };
  }, [projectDetails, projectSummary]);

  // Memoized project metrics
  const projectMetrics = useMemo((): ProjectMetrics | null => {
    if (!projectSummary || !projectStats) return null;
    
    return {
      documentsTotal: projectSummary.stats?.floorPlanCount || 0,
      documentsProcessed: projectSummary.processing?.documentsCompleted || 0,
      roomsDetected: projectSummary.stats?.roomCount || 0,
      totalArea: projectSummary.stats?.totalArea || 0,
      estimatesCreated: projectDetails?._count?.estimates || 0,
      quotesGenerated: projectSummary.processing?.totalDocuments || 0,
      reviewItems: 0, // TODO: Implement review items count
      completionPercentage: projectHeader?.progress || 0
    };
  }, [projectSummary, projectStats, projectDetails, projectHeader]);

  // Define available tabs based on project state and permissions
  const availableTabs = useMemo((): WorkspaceTab[] => {
    if (!projectHeader || !projectMetrics) return [];

    const tabs: WorkspaceTab[] = [
      {
        key: 'overview',
        label: 'Oversigt',
        icon: '📊',
        description: 'Projekt overview med nøgletal og status'
      },
      {
        key: 'floorplans',
        label: 'Plantegninger',
        icon: '📐',
        badge: projectMetrics.documentsTotal,
        description: 'Upload og administrer gulvplan dokumenter'
      },
      {
        key: 'estimation',
        label: 'Estimering',
        icon: '💰',
        badge: projectMetrics.estimatesCreated,
        disabled: projectMetrics.documentsProcessed === 0,
        description: 'Opret omkostningsestimater baseret på rum og materialer'
      },
      {
        key: 'quotes',
        label: 'Tilbud',
        icon: '📄',
        badge: projectMetrics.quotesGenerated,
        disabled: projectMetrics.estimatesCreated === 0,
        description: 'Generer og administrer kundetilbud'
      },
      {
        key: 'documents',
        label: 'Dokumenter',
        icon: '📁',
        badge: projectMetrics.documentsTotal,
        description: 'Alle projektdokumenter og uploads'
      },
      {
        key: 'timeline',
        label: 'Tidslinje',
        icon: '⏰',
        description: 'Projekt tidslinje og milepæle'
      },
      {
        key: 'settings',
        label: 'Indstillinger',
        icon: '⚙️',
        description: 'Projekt indstillinger og konfiguration'
      }
    ];

    // Add review/inbox tab if there are items to review
    if (projectMetrics.reviewItems > 0) {
      tabs.splice(-2, 0, {
        key: 'inbox',
        label: 'Gennemgang',
        icon: '📥',
        badge: projectMetrics.reviewItems,
        description: 'AI-genererede elementer til gennemgang'
      });
    }

    return tabs;
  }, [projectHeader, projectMetrics]);

  // Status badge component
  const getStatusBadge = (status: string) => {
    const config = PROJECT_STATUS_CONFIG[status as keyof typeof PROJECT_STATUS_CONFIG] || 
                   { label: status, variant: 'secondary', progress: 0 };
    return (
      <Badge bg={config.variant} className="status-badge">
        {config.label}
      </Badge>
    );
  };

  // Format currency values
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  // Tab change handler with state preservation
  const handleTabChange = useCallback((tabKey: string | null) => {
    if (tabKey && tabKey !== activeTab) {
      setActiveTab(tabKey);
      
      // Update URL without navigation to preserve state
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tabKey);
      window.history.replaceState({}, '', url.toString());
    }
  }, [activeTab]);

  // Loading state
  if (overallLoading) {
    return (
      <Container fluid className={`project-workspace loading ${className}`}>
        <div className="d-flex align-items-center justify-content-center" style={{ minHeight: '400px' }}>
          <div className="text-center">
            <Spinner animation="border" variant="primary" className="mb-3" />
            <h5>Indlæser projekt workspace...</h5>
            <p className="text-muted">Henter projekt data og konfiguration</p>
          </div>
        </div>
      </Container>
    );
  }

  // Error state
  if (overallError || !projectHeader || !projectMetrics) {
    return (
      <Container fluid className={`project-workspace error ${className}`}>
        <Alert variant="danger" className="mb-0">
          <Alert.Heading>
            <i className="fas fa-exclamation-triangle me-2"></i>
            Fejl ved indlæsning af projekt
          </Alert.Heading>
          <p className="mb-0">
            {overallError || 'Projekt data kunne ikke indlæses. Kontrollér at projekt ID er korrekt.'}
          </p>
          <hr />
          <div className="d-flex gap-2">
            <Button variant="outline-danger" onClick={() => window.location.reload()}>
              Genindlæs
            </Button>
            <Button variant="outline-secondary" onClick={() => router.push('/dashboard/projects')}>
              Tilbage til projekter
            </Button>
          </div>
        </Alert>
      </Container>
    );
  }

  return (
    <div className={`project-workspace ${isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop'} ${className}`}>
      {/* Project Header */}
      <div className="project-header bg-white border-bottom">
        <Container fluid>
          <Row className="align-items-center py-3">
            <Col md={8}>
              <div className="d-flex align-items-start gap-3">
                <div className="flex-grow-1">
                  <div className="d-flex align-items-center gap-2 mb-1">
                    <h2 className="h4 mb-0 text-truncate">
                      {projectHeader.name}
                    </h2>
                    {getStatusBadge(projectHeader.status)}
                    <Badge bg="light" text="dark" className="ms-1">
                      ID: {projectHeader.id.slice(0, 8)}...
                    </Badge>
                  </div>
                  
                  <div className="project-meta d-flex flex-wrap gap-3 text-muted small">
                    <span>
                      <strong>Kunde:</strong> {projectHeader.clientName}
                      {projectHeader.clientCompany && ` (${projectHeader.clientCompany})`}
                    </span>
                    {projectHeader.contractValue > 0 && (
                      <span>
                        <strong>Kontraktværdi:</strong> {formatCurrency(projectHeader.contractValue)}
                      </span>
                    )}
                    <span>
                      <strong>Sidst opdateret:</strong> {new Date(projectHeader.lastUpdated).toLocaleDateString('da-DK')}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-2">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <small className="text-muted">Projekt fremgang</small>
                      <small className="fw-medium">{projectMetrics.completionPercentage}%</small>
                    </div>
                    <ProgressBar 
                      now={projectMetrics.completionPercentage} 
                      variant={PROJECT_STATUS_CONFIG[projectHeader.status as keyof typeof PROJECT_STATUS_CONFIG]?.variant || 'primary'}
                      style={{ height: '6px' }}
                    />
                  </div>
                </div>
              </div>
            </Col>
            
            <Col md={4}>
              <div className="d-flex justify-content-end gap-2">
                <ButtonGroup size="sm">
                  <Button variant="outline-secondary">
                    📤 Eksporter
                  </Button>
                  <Button variant="outline-secondary">
                    👥 Del
                  </Button>
                  <Button variant="outline-secondary">
                    ⚙️ Indstillinger
                  </Button>
                </ButtonGroup>
                
                <Button variant="primary" size="sm">
                  💾 Gem ændringer
                </Button>
              </div>
            </Col>
          </Row>
        </Container>
      </div>

      {/* Key Metrics Bar */}
      <div className="metrics-bar bg-light border-bottom">
        <Container fluid>
          <Row className="py-2">
            <Col className="d-flex justify-content-between align-items-center">
              <div className="d-flex gap-4 text-center">
                <div className="metric-item">
                  <div className="fw-bold text-primary">{projectMetrics.documentsTotal}</div>
                  <small className="text-muted">Dokumenter</small>
                </div>
                <div className="metric-item">
                  <div className="fw-bold text-success">{projectMetrics.roomsDetected}</div>
                  <small className="text-muted">Rum</small>
                </div>
                <div className="metric-item">
                  <div className="fw-bold text-warning">{Math.round(projectMetrics.totalArea)}m²</div>
                  <small className="text-muted">Total areal</small>
                </div>
                <div className="metric-item">
                  <div className="fw-bold text-info">{projectMetrics.estimatesCreated}</div>
                  <small className="text-muted">Estimater</small>
                </div>
              </div>
              
              <div className="d-flex align-items-center gap-2">
                <Button 
                  variant="link" 
                  size="sm" 
                  className="p-1"
                  onClick={() => window.location.reload()}
                  title="Opdater data"
                >
                  🔄
                </Button>
              </div>
            </Col>
          </Row>
        </Container>
      </div>

      {/* Tab Navigation and Content */}
      <Container fluid className="tab-container flex-grow-1">
        <Tabs
          activeKey={activeTab}
          onSelect={handleTabChange}
          className="project-tabs mb-0"
          variant="pills"
        >
          {availableTabs.map(tab => (
            <Tab
              key={tab.key}
              eventKey={tab.key}
              title={
                <span className={`tab-title ${tab.disabled ? 'disabled' : ''}`}>
                  <span className="tab-icon">{tab.icon}</span>
                  <span className="tab-label">{tab.label}</span>
                  {tab.badge !== undefined && Number(tab.badge) > 0 && (
                    <Badge bg="primary" pill className="ms-1">
                      {tab.badge}
                    </Badge>
                  )}
                </span>
              }
              disabled={tab.disabled}
            >
              <div className="tab-content-wrapper">
                {renderTabContent(tab.key)}
              </div>
            </Tab>
          ))}
        </Tabs>
      </Container>
    </div>
  );

  // Render tab content based on active tab
  function renderTabContent(tabKey: string) {
    const commonProps = {
      projectId,
      projectHeader,
      projectMetrics,
      onUpdate: () => {
        // Refresh project data when updates occur
        window.location.reload(); // Simple refresh for now
      }
    };

    switch (tabKey) {
      case 'overview':
        return (
          <ProjectOverviewTab
            {...commonProps}
            projectSummary={projectSummary}
            projectDetails={projectDetails}
            projectStats={projectStats}
          />
        );
      
      case 'floorplans':
        return (
          <FloorPlansTab
            caseData={{
              type: 'project',
              projectData: projectDetails,
              ...projectDetails
            }}
            onUpdate={commonProps.onUpdate}
          />
        );
      
      case 'estimation':
        return (
          <EstimationTab
            caseData={{
              type: 'project',
              projectData: projectDetails,
              ...projectDetails
            }}
            onUpdate={commonProps.onUpdate}
          />
        );
      
      case 'quotes':
        return (
          <QuotesTab
            caseData={{
              type: 'project',
              projectData: projectDetails,
              ...projectDetails
            }}
            onUpdate={commonProps.onUpdate}
          />
        );
      
      case 'documents':
        return (
          <DocumentsTab
            projectId={projectId}
            leadId={undefined}
            onDocumentProcessed={() => {}}
            onProcessingComplete={() => {}}
          />
        );
      
      case 'inbox':
        return (
          <InboxTab caseId={`project-${projectId}`} />
        );
      
      case 'timeline':
        return (
          <ProjectTimelineTab {...commonProps} />
        );
      
      case 'settings':
        return (
          <ProjectSettingsTab {...commonProps} />
        );
      
      default:
        return (
          <div className="p-4 text-center text-muted">
            <h5>Tab ikke implementeret</h5>
            <p>Denne fane er endnu ikke implementeret.</p>
          </div>
        );
    }
  }
}