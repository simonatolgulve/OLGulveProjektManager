'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { Button, ButtonGroup, Tab, Tabs, Card, Badge, Modal, Spinner } from 'react-bootstrap';
import { DocumentUpload } from '../uploads/DocumentUpload';
import { PlanViewer } from '../plans/PlanViewer';
import { DocumentsTab } from './DocumentsTab';
import { ProcessingStatusDashboard } from './ProcessingStatusDashboard';
import { showSuccessNotification, showErrorNotification, showProcessingCompleteNotification } from '../ui/NotificationSystem';
import { 
  useProjectStats, 
  useProjectDetails, 
  useDocumentAI, 
  useProjectSummary,
  useLeadSummary,
  calculateProjectSummary, 
  generateAIInsights,
  generateAIInsightsFromSummary 
} from '@/lib/hooks/useProjectData';

interface UploadedDocument {
  id: string;
  fileName: string;
  originalName: string;
  fileSize: number;
  mimeType: string;
  storageUrl: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  projectId: string;
  createdAt: string;
}

interface Room {
  id: string;
  name: string;
  type: 'LIVING_ROOM' | 'BEDROOM' | 'KITCHEN' | 'BATHROOM' | 'HALLWAY' | 'OTHER';
  area?: number;
  confidence?: number;
  polygon: { x: number; y: number }[];
  measurements?: {
    length: number;
    width: number;
    perimeter: number;
  };
  materials?: string[];
  notes?: string;
}

interface PlanDocument {
  id: string;
  fileName: string;
  originalName: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  url?: string;
  rooms?: Room[];
  analysisResults?: {
    totalArea: number;
    roomCount: number;
    confidence: number;
    detectedMaterials: string[];
  };
}

interface ThreePanelWorkspaceProps {
  children?: React.ReactNode;
  leftPanel?: React.ReactNode;
  centerPanel?: React.ReactNode;
  rightPanel?: React.ReactNode;
  onPanelToggle?: (panel: 'left' | 'right', collapsed: boolean) => void;
  projectId?: string | null;
  leadId?: string | null; // Add lead ID prop for lead-based workspaces
  caseId?: string | null; // Add case ID prop
}

interface ToolbarTool {
  id: string;
  icon: string;
  label: string;
  group: string;
}

const toolbarTools: ToolbarTool[] = [
  // Selection Tools
  { id: 'select', icon: '👆', label: 'Select', group: 'selection' },
  { id: 'pan', icon: '🤚', label: 'Pan', group: 'selection' },
  { id: 'zoom', icon: '🔍', label: 'Zoom', group: 'selection' },
  
  // Drawing Tools
  { id: 'wall', icon: '📏', label: 'Wall', group: 'drawing' },
  { id: 'door', icon: '🚪', label: 'Door', group: 'drawing' },
  { id: 'window', icon: '🪟', label: 'Window', group: 'drawing' },
  { id: 'room', icon: '🏠', label: 'Room', group: 'drawing' },
  
  // Annotation Tools
  { id: 'text', icon: '📝', label: 'Text', group: 'annotation' },
  { id: 'dimension', icon: '📐', label: 'Dimension', group: 'annotation' },
  { id: 'area', icon: '📊', label: 'Area', group: 'annotation' },
];

const toolGroups = {
  selection: 'Selection',
  drawing: 'Drawing',
  annotation: 'Annotation'
};

export function ThreePanelWorkspace({
  children,
  leftPanel,
  centerPanel,
  rightPanel,
  onPanelToggle,
  projectId = null,
  leadId = null,
  caseId = null
}: ThreePanelWorkspaceProps) {
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [activeTool, setActiveTool] = useState('select');
  const [rightPanelTab, setRightPanelTab] = useState('summary');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [documents, setDocuments] = useState<PlanDocument[]>([]);
  const [selectedDocument, setSelectedDocument] = useState<PlanDocument | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  
  // Mobile state management
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const [showMobileLeftPanel, setShowMobileLeftPanel] = useState(false);
  const [showMobileRightPanel, setShowMobileRightPanel] = useState(false);
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null);
  const [touchEnd, setTouchEnd] = useState<{ x: number; y: number } | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  // Fetch real project or lead data based on context
  const { summary: projectSummary, loading: projectSummaryLoading, error: projectSummaryError } = useProjectSummary(projectId);
  const { summary: leadSummary, loading: leadSummaryLoading, error: leadSummaryError } = useLeadSummary(leadId);
  const { stats, loading: statsLoading, error: statsError } = useProjectStats(projectId);
  const { project, loading: projectLoading, error: projectError } = useProjectDetails(projectId);
  const { aiResult, loading: aiLoading } = useDocumentAI(selectedDocument?.id || null);

  // Use the appropriate summary data
  const activeSummary = projectSummary || leadSummary;
  const isLoading = projectSummaryLoading || leadSummaryLoading || projectLoading;
  const summaryError = projectSummaryError || leadSummaryError;

  // Generate AI insights from summary data
  const aiInsights = generateAIInsightsFromSummary(activeSummary);

  // Fallback to old method if no summary available
  const fallbackProjectSummary = calculateProjectSummary(stats, project);
  const fallbackAiInsights = generateAIInsights(aiResult ? [aiResult] : [], stats);

  // Update documents when project data changes
  useEffect(() => {
    if (project?.documents) {
      const planDocs: PlanDocument[] = project.documents.map(doc => ({
        id: doc.id,
        fileName: doc.filename,
        originalName: doc.originalName,
        status: doc.status,
        url: undefined, // Will be set when needed
        rooms: [],
        analysisResults: {
          totalArea: 0,
          roomCount: 0,
          confidence: 0,
          detectedMaterials: []
        }
      }));
      setDocuments(planDocs);
      
      // Select first document if none selected
      if (!selectedDocument && planDocs.length > 0) {
        setSelectedDocument(planDocs[0]);
      }
    }
  }, [project, selectedDocument]);

  // Update selected document with room data when available
  useEffect(() => {
    if (aiResult && selectedDocument) {
      const updatedDoc = {
        ...selectedDocument,
        rooms: aiResult.rooms || [],
        analysisResults: {
          totalArea: aiResult.statistics?.totalArea || 0,
          roomCount: aiResult.rooms?.length || 0,
          confidence: aiResult.statistics?.confidence || 0,
          detectedMaterials: aiResult.statistics?.detectedMaterials || []
        }
      };
      setSelectedDocument(updatedDoc);
    }
  }, [aiResult]); // Remove selectedDocument from deps to avoid infinite loop
  
  // Responsive behavior detection
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width <= 768);
      setIsTablet(width > 768 && width <= 1024);
      
      // Auto-collapse panels on mobile
      if (width <= 768) {
        setLeftCollapsed(true);
        setRightCollapsed(true);
      } else if (width <= 1024) {
        // Tablet behavior - keep panels but make them smaller
        setLeftCollapsed(false);
        setRightCollapsed(false);
      }
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  
  // Touch gesture handling
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];
    setTouchStart({ x: touch.clientX, y: touch.clientY });
    setTouchEnd(null);
  }, []);
  
  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStart) return;
    
    const touch = e.changedTouches[0];
    const touchEndPos = { x: touch.clientX, y: touch.clientY };
    setTouchEnd(touchEndPos);
    
    const deltaX = touchEndPos.x - touchStart.x;
    const deltaY = touchEndPos.y - touchStart.y;
    const minSwipeDistance = 50;
    
    // Horizontal swipe detection
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > minSwipeDistance) {
      if (deltaX > 0) {
        // Swipe right - show left panel
        if (isMobile) {
          setShowMobileLeftPanel(true);
        }
      } else {
        // Swipe left - show right panel
        if (isMobile) {
          setShowMobileRightPanel(true);
        }
      }
    }
    
    setTouchStart(null);
  }, [touchStart, isMobile]);

  const handleLeftToggle = useCallback(() => {
    if (isMobile) {
      setShowMobileLeftPanel(!showMobileLeftPanel);
    } else {
      const newCollapsed = !leftCollapsed;
      setLeftCollapsed(newCollapsed);
      onPanelToggle?.('left', newCollapsed);
    }
  }, [isMobile, showMobileLeftPanel, leftCollapsed, onPanelToggle]);

  const handleRightToggle = useCallback(() => {
    if (isMobile) {
      setShowMobileRightPanel(!showMobileRightPanel);
    } else {
      const newCollapsed = !rightCollapsed;
      setRightCollapsed(newCollapsed);
      onPanelToggle?.('right', newCollapsed);
    }
  }, [isMobile, showMobileRightPanel, rightCollapsed, onPanelToggle]);

  const handleUploadSuccess = useCallback((uploadedDocs: UploadedDocument[]) => {
    // Convert uploaded documents to plan documents
    const planDocs: PlanDocument[] = uploadedDocs.map(doc => ({
      id: doc.id,
      fileName: doc.fileName,
      originalName: doc.originalName,
      status: doc.status,
      url: doc.storageUrl,
      rooms: [], // Will be populated by AI analysis
      analysisResults: {
        totalArea: 0,
        roomCount: 0,
        confidence: 0,
        detectedMaterials: []
      }
    }));
    
    setDocuments(prev => [...prev, ...planDocs]);
    setShowUploadModal(false);
    
    // If this is the first document, select it
    if (documents.length === 0 && planDocs.length > 0) {
      setSelectedDocument(planDocs[0]);
    }
    
    // Switch to documents tab to show upload progress
    setRightPanelTab('documents');
  }, [documents.length]);

  const handleDocumentSelect = useCallback((doc: PlanDocument) => {
    setSelectedDocument(doc);
    setSelectedRoomId(null); // Reset room selection
  }, []);

  const handleRoomSelect = useCallback((room: Room) => {
    setSelectedRoomId(room.id);
  }, []);

  const renderToolbar = () => (
    <div className="toolbar">
      {Object.entries(toolGroups).map(([groupId, groupName]) => (
        <div key={groupId} className="toolbar-group">
          <div 
            className="mb-2 text-muted"
            style={{ 
              fontSize: '0.75rem', 
              fontWeight: '600',
              textTransform: 'uppercase',
              letterSpacing: '0.025em'
            }}
          >
            {groupName}
          </div>
          {toolbarTools
            .filter(tool => tool.group === groupId)
            .map(tool => (
              <button
                key={tool.id}
                className={`toolbar-button ${activeTool === tool.id ? 'active' : ''}`}
                onClick={() => setActiveTool(tool.id)}
                title={tool.label}
                aria-label={tool.label}
              >
                <span style={{ fontSize: '1.2rem' }}>{tool.icon}</span>
              </button>
            ))}
        </div>
      ))}
    </div>
  );

  const renderCanvas = () => (
    <div 
      className="canvas-container position-relative"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Canvas Header */}
      <div 
        className={`position-absolute top-0 start-0 end-0 d-flex justify-content-between align-items-center ${isMobile ? 'p-2' : 'p-3'}`}
        style={{ 
          background: 'linear-gradient(180deg, rgba(255,255,255,0.95) 0%, transparent 100%)',
          zIndex: 10 
        }}
      >
        <div className="d-flex align-items-center gap-2">
          <Button
            variant="ghost"
            size={isMobile ? "sm" : "sm"}
            onClick={handleLeftToggle}
            aria-label={isMobile ? 'Show tools drawer' : leftCollapsed ? 'Show tools panel' : 'Hide tools panel'}
            className="touch-target"
          >
            {isMobile ? '🔧' : leftCollapsed ? '👁️' : '🫥'}
          </Button>
          {!isMobile && <div className="vr mx-2" />}
          <ButtonGroup size={isMobile ? "sm" : "sm"} className={isMobile ? 'd-none d-sm-flex' : ''}>
            <Button 
              variant="outline-secondary"
              onClick={() => setShowUploadModal(true)}
              className="touch-target"
            >
              {isMobile ? '📤' : '📤 Upload Plans'}
            </Button>
            {!isMobile && (
              <>
                <Button variant="outline-secondary" className="touch-target">
                  💾 Save
                </Button>
                <Button variant="primary" className="touch-target">
                  🤖 AI Assist
                </Button>
              </>
            )}
          </ButtonGroup>
        </div>
        
        <div className="d-flex align-items-center gap-2">
          {!isMobile && (
            <div 
              className="px-2 py-1 rounded"
              style={{ 
                fontSize: '0.75rem',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)'
              }}
            >
              Scale: 1:100
            </div>
          )}
          <Button
            variant="ghost"
            size={isMobile ? "sm" : "sm"}
            onClick={handleRightToggle}
            aria-label={isMobile ? 'Show details drawer' : rightCollapsed ? 'Show details panel' : 'Hide details panel'}
            className="touch-target"
          >
            {isMobile ? '📊' : rightCollapsed ? '👁️' : '🫥'}
          </Button>
        </div>
      </div>

      {/* Main Canvas Area */}
      <div 
        className="h-100"
        style={{ padding: isMobile ? '60px 10px 10px' : '80px 20px 20px' }}
      >
        {centerPanel || (
          selectedDocument ? (
            <PlanViewer
              document={selectedDocument}
              editable={true}
              selectedRoomId={selectedRoomId || undefined}
              onRoomSelect={handleRoomSelect}
              className="h-100 floor-plan-editor"
            />
          ) : (
            <div 
              className={`h-100 d-flex align-items-center justify-content-center text-center ${isMobile ? 'p-3' : 'p-5'}`}
              style={{ color: 'var(--text-muted)' }}
            >
              <div>
                <div style={{ fontSize: isMobile ? '2rem' : '3rem', marginBottom: 'var(--space-4)' }}>
                  🏗️
                </div>
                <h4 style={{ fontSize: isMobile ? '1.25rem' : '1.5rem' }}>Floor Plan Workspace</h4>
                <p style={{ fontSize: isMobile ? '0.875rem' : '1rem' }}>
                  Upload floor plan documents to start analyzing and editing
                </p>
                <div className={`mt-3 ${isMobile ? 'd-grid gap-2' : ''}`}>
                  <Button 
                    variant="primary"
                    onClick={() => setShowUploadModal(true)}
                    className="touch-target"
                    size={isMobile ? 'lg' : undefined}
                  >
                    📤 {isMobile ? 'Upload Plans' : 'Upload Floor Plans'}
                  </Button>
                  {!isMobile && (
                    <Button variant="outline-secondary" className="ms-2 touch-target">
                      📋 Create New Floor Plan
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )
        )}
      </div>
      
      {/* Mobile Floor Plan Toolbar */}
      {isMobile && selectedDocument && (
        <div className="floor-plan-toolbar">
          {toolbarTools.slice(0, 5).map(tool => (
            <button
              key={tool.id}
              className={`toolbar-button touch-target ${activeTool === tool.id ? 'active' : ''}`}
              onClick={() => setActiveTool(tool.id)}
              title={tool.label}
              aria-label={tool.label}
            >
              <span style={{ fontSize: '1.2rem' }}>{tool.icon}</span>
            </button>
          ))}
        </div>
      )}

      {/* AI Overlay Indicators */}
      <div 
        className="position-absolute"
        style={{ 
          top: '100px', 
          right: '20px',
          zIndex: 5
        }}
      >
        <div 
          className="d-flex flex-column gap-2"
          style={{ maxWidth: '200px' }}
        >
          {isLoading ? (
            <div 
              className="p-2 rounded shadow-sm d-flex align-items-center gap-1"
              style={{
                backgroundColor: 'rgba(99, 91, 255, 0.1)',
                border: '1px solid var(--color-interactive-primary)',
                fontSize: '0.75rem'
              }}
            >
              <Spinner size="sm" />
              Loading workspace data...
            </div>
          ) : summaryError ? (
            <div 
              className="p-2 rounded shadow-sm"
              style={{
                backgroundColor: 'rgba(255, 59, 48, 0.1)',
                border: '1px solid rgba(255, 59, 48, 0.3)',
                fontSize: '0.75rem'
              }}
            >
              ⚠️ Error loading data
            </div>
          ) : (
            <div 
              className="p-2 rounded shadow-sm"
              style={{
                backgroundColor: aiInsights.type === 'error' ? 'rgba(255, 59, 48, 0.1)' :
                                aiInsights.type === 'warning' ? 'rgba(255, 149, 0, 0.1)' :
                                aiInsights.type === 'success' ? 'rgba(52, 199, 89, 0.1)' :
                                'rgba(99, 91, 255, 0.1)',
                border: aiInsights.type === 'error' ? '1px solid rgba(255, 59, 48, 0.3)' :
                        aiInsights.type === 'warning' ? '1px solid rgba(255, 149, 0, 0.3)' :
                        aiInsights.type === 'success' ? '1px solid rgba(52, 199, 89, 0.3)' :
                        '1px solid var(--color-interactive-primary)',
                fontSize: '0.75rem'
              }}
            >
              🤖 {aiInsights.message}
              {aiInsights.confidence > 0 && (
                <div className="mt-1" style={{ opacity: 0.8 }}>
                  Confidence: {aiInsights.confidence}%
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderProjectSummary = () => {
    if (isLoading) {
      return (
        <div className="d-flex align-items-center justify-content-center p-4">
          <Spinner />
          <span className="ms-2">Loading summary...</span>
        </div>
      );
    }

    if (summaryError) {
      return (
        <div className="alert alert-warning">
          <strong>Error loading summary:</strong> {summaryError}
        </div>
      );
    }

    // Use active summary or fallback to old data
    const stats = activeSummary ? 
      ('stats' in activeSummary ? activeSummary.stats : activeSummary.project) :
      {
        floorPlanCount: fallbackProjectSummary.floorPlanCount,
        totalArea: fallbackProjectSummary.totalArea,
        roomCount: fallbackProjectSummary.roomCount
      };

    const projectInfo = activeSummary ? 
      ('project' in activeSummary ? activeSummary.project : activeSummary.lead) :
      null;

    const processingInfo = activeSummary ?
      ('processing' in activeSummary ? activeSummary.processing : activeSummary.processing) :
      null;

    return (
      <div className="d-flex flex-column gap-3">
        <div>
          <h6 className="mb-2">{leadId ? 'Lead Overview' : 'Project Overview'}</h6>
          <div className="row g-2">
            <div className="col-6">
              <div 
                className="p-2 text-center rounded"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="fw-bold">{stats?.floorPlanCount || 0}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Floor Plans
                </div>
              </div>
            </div>
            <div className="col-6">
              <div 
                className="p-2 text-center rounded"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="fw-bold">
                  {stats?.totalArea ? `${Math.round(stats.totalArea)}m²` : '0m²'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Total Area
                </div>
              </div>
            </div>
          </div>
          
          {stats?.roomCount && stats.roomCount > 0 && (
            <div className="mt-2">
              <div 
                className="p-2 text-center rounded"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="fw-bold">{stats.roomCount}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Rooms Detected
                </div>
              </div>
            </div>
          )}
        </div>

        {processingInfo && (
          <div>
            <h6 className="mb-2">AI Processing Status</h6>
            <div className="d-flex align-items-center gap-2">
              <Badge bg={
                processingInfo.status === 'completed' ? 'success' :
                processingInfo.status === 'processing' ? 'warning' :
                processingInfo.status === 'failed' ? 'danger' : 'secondary'
              }>
                {processingInfo.status === 'completed' ? 'Complete' :
                 processingInfo.status === 'processing' ? 'Processing' :
                 processingInfo.status === 'failed' ? 'Failed' : 'Pending'}
              </Badge>
              {processingInfo.confidence > 0 && (
                <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                  {processingInfo.confidence}% confidence
                </span>
              )}
            </div>
            
            {processingInfo.totalDocuments > 0 && (
              <div className="mt-2" style={{ fontSize: '0.875rem' }}>
                <div>Completed: {processingInfo.documentsCompleted}/{processingInfo.totalDocuments}</div>
                {processingInfo.documentsProcessing > 0 && (
                  <div>Processing: {processingInfo.documentsProcessing}</div>
                )}
                {processingInfo.documentsFailed > 0 && (
                  <div className="text-danger">Failed: {processingInfo.documentsFailed}</div>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <h6 className="mb-2">Status</h6>
          <div className="d-flex align-items-center gap-2">
            <Badge bg={
              (projectInfo as any)?.status === 'COMPLETED' ? 'success' :
              (projectInfo as any)?.status === 'IN_PROGRESS' ? 'warning' :
              'secondary'
            }>
              {(projectInfo as any)?.status?.replace('_', ' ') || 'Unknown'}
            </Badge>
            {(projectInfo as any)?.lastUpdated && (
              <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Updated {new Date((projectInfo as any).lastUpdated).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        <div>
          <h6 className="mb-2">Quick Actions</h6>
          <div className="d-grid gap-2">
            <Button variant="outline-primary" size="sm">
              📋 View {leadId ? 'Lead' : 'Project'} Details
            </Button>
            <Button variant="outline-secondary" size="sm">
              📊 Generate Report
            </Button>
            <Button variant="outline-secondary" size="sm">
              👥 Share {leadId ? 'Lead' : 'Project'}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderFloorPlansList = () => (
    <div className="d-flex flex-column gap-2">
      {documents.length === 0 ? (
        <div 
          className="text-center p-4"
          style={{ color: 'var(--text-muted)' }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>📄</div>
          <p style={{ fontSize: '0.875rem' }}>No floor plans uploaded yet</p>
          <Button 
            variant="outline-primary" 
            size="sm"
            onClick={() => setShowUploadModal(true)}
          >
            ➕ Upload Floor Plans
          </Button>
        </div>
      ) : (
        documents.map(doc => (
          <Card 
            key={doc.id}
            className="cursor-pointer"
            style={{ 
              border: selectedDocument?.id === doc.id ? '2px solid var(--bs-primary)' : '1px solid var(--border-default)',
              transition: 'all var(--transition-fast)'
            }}
            onClick={() => handleDocumentSelect(doc)}
          >
            <Card.Body className="p-3">
              <div className="d-flex justify-content-between align-items-start">
                <div>
                  <div className="fw-medium">{doc.originalName}</div>
                  <div 
                    style={{ 
                      fontSize: '0.875rem',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {doc.analysisResults ? `${doc.analysisResults.roomCount} rooms • ${doc.analysisResults.totalArea.toFixed(1)}m²` : 'Analyzing...'}
                  </div>
                </div>
                <Badge 
                  bg={doc.status === 'COMPLETED' ? 'success' : 
                      doc.status === 'PROCESSING' ? 'warning' : 
                      doc.status === 'FAILED' ? 'danger' : 'secondary'}
                >
                  {doc.status === 'COMPLETED' ? 'Ready' :
                   doc.status === 'PROCESSING' ? 'Processing' :
                   doc.status === 'FAILED' ? 'Failed' : 'Pending'}
                </Badge>
              </div>
            </Card.Body>
          </Card>
        ))
      )}
      
      <Button 
        variant="outline-primary" 
        size="sm" 
        className="mt-2"
        onClick={() => setShowUploadModal(true)}
      >
        ➕ Upload More Plans
      </Button>
    </div>
  );

  const renderSelectionProperties = () => {
    if (!selectedDocument) {
      return (
        <div className="d-flex flex-column gap-3">
          <div 
            className="p-3 rounded"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              No document selected
            </div>
            <p className="mb-0" style={{ fontSize: '0.875rem' }}>
              Select a floor plan to view properties
            </p>
          </div>
        </div>
      );
    }

    const selectedRoom = selectedRoomId ? selectedDocument.rooms?.find(r => r.id === selectedRoomId) : null;

    return (
      <div className="d-flex flex-column gap-3">
        {selectedRoom ? (
          <>
            <div>
              <h6 className="mb-2">Room Properties</h6>
              <div className="d-flex flex-column gap-2">
                <div>
                  <strong>Name:</strong> {selectedRoom.name}
                </div>
                <div>
                  <strong>Type:</strong> {selectedRoom.type.replace('_', ' ')}
                </div>
                {selectedRoom.area && (
                  <div>
                    <strong>Area:</strong> {selectedRoom.area.toFixed(1)}m²
                  </div>
                )}
                {selectedRoom.confidence && (
                  <div>
                    <strong>AI Confidence:</strong> {Math.round(selectedRoom.confidence)}%
                  </div>
                )}
                {selectedRoom.materials && selectedRoom.materials.length > 0 && (
                  <div>
                    <strong>Materials:</strong>
                    <div className="mt-1">
                      {selectedRoom.materials.map((material, index) => (
                        <Badge key={index} bg="secondary" className="me-1 mb-1">
                          {material}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div 
            className="p-3 rounded"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              No room selected
            </div>
            <p className="mb-0" style={{ fontSize: '0.875rem' }}>
              Click on a room in the floor plan to view its properties
            </p>
          </div>
        )}
      </div>
    );
  };

  const [processingStatus, setProcessingStatus] = useState<'idle' | 'processing' | 'completed' | 'error'>('idle');

  const showNotification = (message: string, type: 'success' | 'error' | 'info') => {
    switch (type) {
      case 'success':
        showSuccessNotification(message);
        break;
      case 'error':
        showErrorNotification(message);
        break;
      case 'info':
        showSuccessNotification(message); // Use success for info
        break;
    }
  };

  const renderRightPanel = () => (
    <Tabs
      activeKey={rightPanelTab}
      onSelect={(k) => setRightPanelTab(k || 'summary')}
      className={`nav-tabs-minimal ${isMobile ? 'mobile-tabs' : ''}`}
    >
      <Tab eventKey="summary" title="Summary">
        {renderProjectSummary()}
      </Tab>
      <Tab eventKey="documents" title="Documents">
        <div className="d-flex flex-column gap-3">
          {/* Processing Status Dashboard */}
          <ProcessingStatusDashboard 
            projectId={projectId || undefined}
            leadId={leadId || undefined}
            onStatusChange={setProcessingStatus}
          />
          
          {/* Documents Management */}
          <DocumentsTab 
            projectId={projectId || undefined}
            leadId={leadId || undefined}
            onDocumentProcessed={(doc) => {
              console.log('Document processed:', doc);
              showProcessingCompleteNotification(
                doc.originalName,
                () => {
                  // Navigate to estimation tab if processing successful
                  setRightPanelTab('plans');
                }
              );
            }}
            onProcessingComplete={(docs) => {
              console.log('All processing complete:', docs);
              showNotification(
                `${docs.length} document(s) processed successfully! Ready for estimation.`, 
                'success'
              );
              
              // Auto-navigate to plans tab to show results
              setTimeout(() => {
                setRightPanelTab('plans');
              }, 2000);
            }}
          />
        </div>
      </Tab>
      <Tab eventKey="plans" title="Floor Plans">
        {renderFloorPlansList()}
      </Tab>
      <Tab eventKey="properties" title="Properties">
        {renderSelectionProperties()}
      </Tab>
    </Tabs>
  );

  return (
    <div 
      className={`workspace ${isMobile ? 'mobile' : isTablet ? 'tablet' : ''}`}
      ref={workspaceRef}
    >
      {/* Mobile Left Panel Overlay */}
      {isMobile && (
        <>
          <div 
            className={`mobile-nav-overlay ${showMobileLeftPanel ? 'show' : ''}`}
            onClick={() => setShowMobileLeftPanel(false)}
          />
          <div className={`mobile-nav-drawer ${showMobileLeftPanel ? 'open' : ''}`}>
            <div className="panel-header d-flex justify-content-between align-items-center">
              <h6 className="mb-0">Tools</h6>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => setShowMobileLeftPanel(false)}
                className="touch-target"
              >
                ✕
              </Button>
            </div>
            <div className="panel-content">
              {leftPanel || renderToolbar()}
            </div>
          </div>
        </>
      )}
      
      {/* Mobile Right Panel Overlay */}
      {isMobile && (
        <>
          <div 
            className={`mobile-nav-overlay ${showMobileRightPanel ? 'show' : ''}`}
            onClick={() => setShowMobileRightPanel(false)}
          />
          <div 
            className={`mobile-nav-drawer ${showMobileRightPanel ? 'open' : ''}`}
            style={{ left: 'auto', right: 0, transform: showMobileRightPanel ? 'translateX(0)' : 'translateX(100%)' }}
          >
            <div className="panel-header d-flex justify-content-between align-items-center">
              <h6 className="mb-0">Details</h6>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => setShowMobileRightPanel(false)}
                className="touch-target"
              >
                ✕
              </Button>
            </div>
            <div className="panel-content">
              {rightPanel || renderRightPanel()}
            </div>
          </div>
        </>
      )}

      {/* Desktop/Tablet Left Panel - Tools */}
      {!isMobile && (
        <div 
          className={`workspace-panel ${leftCollapsed ? 'collapsed' : ''}`}
          style={{ 
            width: leftCollapsed ? '0' : isTablet ? '100px' : '80px',
            minWidth: leftCollapsed ? '0' : isTablet ? '100px' : '80px'
          }}
        >
          {!leftCollapsed && (
            <>
              <div className="panel-header">
                <h6 className="mb-0" style={{ fontSize: '0.875rem' }}>Tools</h6>
              </div>
              <div className="panel-content p-2">
                {leftPanel || renderToolbar()}
              </div>
            </>
          )}
        </div>
      )}

      {/* Center Panel - Canvas */}
      <div 
        className="workspace-panel flex-grow-1"
        style={{ borderRight: rightCollapsed || isMobile ? 'none' : undefined }}
      >
        {centerPanel || renderCanvas()}
      </div>

      {/* Desktop/Tablet Right Panel - Details */}
      {!isMobile && (
        <div 
          className={`workspace-panel ${rightCollapsed ? 'collapsed' : ''}`}
          style={{ 
            width: rightCollapsed ? '0' : isTablet ? '280px' : '320px',
            minWidth: rightCollapsed ? '0' : isTablet ? '280px' : '320px'
          }}
        >
          {!rightCollapsed && (
            <>
              <div className="panel-header">
                <h6 className="mb-0" style={{ fontSize: '0.875rem' }}>Details</h6>
              </div>
              <div className="panel-content">
                {rightPanel || renderRightPanel()}
              </div>
            </>
          )}
        </div>
      )}

      {/* Upload Modal */}
      <Modal 
        show={showUploadModal} 
        onHide={() => setShowUploadModal(false)} 
        size={isMobile ? undefined : "lg"}
        fullscreen={isMobile ? "sm-down" : undefined}
      >
        <Modal.Header closeButton>
          <Modal.Title style={{ fontSize: isMobile ? '1.125rem' : '1.25rem' }}>
            Upload Floor Plan Documents
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ padding: isMobile ? 'var(--space-3)' : undefined }}>
          <DocumentUpload
            projectId={projectId || leadId || "default-project"} // Use real project/lead ID
            multiple={true}
            onUploadSuccess={handleUploadSuccess}
            onUploadError={(error) => {
              console.error('Upload failed:', error);
              // In real app, show toast notification
            }}
          />
        </Modal.Body>
      </Modal>
    </div>
  );
}