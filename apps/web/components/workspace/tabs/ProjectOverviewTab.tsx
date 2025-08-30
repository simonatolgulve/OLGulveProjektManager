'use client';

import { useState, useMemo } from 'react';
import { Row, Col, Card, Badge, Button, Alert, Table, ProgressBar, ListGroup } from 'react-bootstrap';
import { useRouter } from 'next/navigation';

interface ProjectOverviewTabProps {
  projectId: string;
  projectHeader: any;
  projectMetrics: any;
  projectSummary: any;
  projectDetails: any;
  projectStats: any;
  onUpdate: () => void;
}

interface KPICard {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: 'up' | 'down' | 'stable';
  trendValue?: string;
  variant: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  icon: string;
}

interface RoomBreakdownItem {
  type: string;
  count: number;
  totalArea: number;
  averageArea: number;
}

interface RecentActivity {
  id: string;
  type: 'document' | 'estimate' | 'quote' | 'room' | 'system';
  title: string;
  description: string;
  timestamp: string;
  status?: 'success' | 'warning' | 'danger' | 'info';
}

export function ProjectOverviewTab({
  projectId,
  projectHeader,
  projectMetrics,
  projectSummary,
  projectDetails,
  projectStats,
  onUpdate
}: ProjectOverviewTabProps) {
  const router = useRouter();
  const [selectedTimeframe, setSelectedTimeframe] = useState('7d');

  // KPI Cards data
  const kpiCards = useMemo((): KPICard[] => [
    {
      title: 'Total areal',
      value: `${Math.round(projectMetrics.totalArea)} m²`,
      subtitle: `${projectMetrics.roomsDetected} rum`,
      trend: 'stable',
      variant: 'primary',
      icon: '📐'
    },
    {
      title: 'Behandlede dokumenter',
      value: projectMetrics.documentsProcessed,
      subtitle: `af ${projectMetrics.documentsTotal}`,
      trend: projectMetrics.documentsProcessed === projectMetrics.documentsTotal ? 'stable' : 'up',
      variant: 'success',
      icon: '📄'
    },
    {
      title: 'Estimater',
      value: projectMetrics.estimatesCreated,
      subtitle: projectSummary?.latestEstimate ? `Seneste: ${formatCurrency(projectSummary.latestEstimate.amount)}` : 'Ingen estimater endnu',
      trend: 'stable',
      variant: 'warning',
      icon: '💰'
    },
    {
      title: 'Completion Status',
      value: `${projectMetrics.completionPercentage}%`,
      subtitle: getStatusText(projectHeader.status),
      trend: 'up',
      variant: 'info',
      icon: '🎯'
    }
  ], [projectMetrics, projectSummary, projectHeader]);

  // Recent activities (simulated data - in real app would come from audit log)
  const recentActivities = useMemo((): RecentActivity[] => [
    {
      id: '1',
      type: 'document',
      title: 'Floor plan processed',
      description: 'Ground floor plan successfully analyzed by AI',
      timestamp: '2 timer siden',
      status: 'success'
    },
    {
      id: '2',
      type: 'room',
      title: 'New rooms detected',
      description: '3 additional rooms identified in latest upload',
      timestamp: '4 timer siden',
      status: 'info'
    },
    {
      id: '3',
      type: 'estimate',
      title: 'Estimate updated',
      description: 'Material costs recalculated based on room measurements',
      timestamp: '1 dag siden',
      status: 'warning'
    },
    {
      id: '4',
      type: 'system',
      title: 'Project status changed',
      description: `Status changed to ${getStatusText(projectHeader.status)}`,
      timestamp: '2 dage siden',
      status: 'info'
    }
  ], [projectHeader.status]);

  // Room breakdown by type
  const roomBreakdown = useMemo((): RoomBreakdownItem[] => {
    if (!projectSummary?.stats?.roomsByType) return [];
    
    return projectSummary.stats.roomsByType.map((room: any): RoomBreakdownItem => ({
      type: room.type,
      count: room.count,
      totalArea: room.totalArea,
      averageArea: room.totalArea / room.count
    }));
  }, [projectSummary]);

  // Format currency
  function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  }

  // Get status text
  function getStatusText(status: string): string {
    const statusMap: Record<string, string> = {
      PLANNING: 'Planlægning',
      IN_PROGRESS: 'I gang',
      REVIEW: 'Gennemgang',
      COMPLETED: 'Afsluttet',
      ON_HOLD: 'På pause',
      CANCELLED: 'Annulleret'
    };
    return statusMap[status] || status;
  }

  // Get room type label
  function getRoomTypeLabel(type: string): string {
    const typeMap: Record<string, string> = {
      LIVING_ROOM: 'Stue',
      BEDROOM: 'Soveværelse',
      KITCHEN: 'Køkken',
      BATHROOM: 'Badeværelse',
      HALLWAY: 'Gang',
      OTHER: 'Andet'
    };
    return typeMap[type] || type;
  }

  // Get activity icon
  function getActivityIcon(type: string): string {
    const iconMap: Record<string, string> = {
      document: '📄',
      estimate: '💰',
      quote: '📋',
      room: '🏠',
      system: '⚙️'
    };
    return iconMap[type] || '📌';
  }

  // Quick actions based on project state
  const getQuickActions = () => {
    const actions = [];

    if (projectMetrics.documentsTotal === 0) {
      actions.push({
        label: 'Upload floor plans',
        description: 'Start by uploading your floor plan documents',
        variant: 'primary',
        onClick: () => router.push(`/dashboard/projects/${projectId}?tab=floorplans`),
        icon: '📤'
      });
    }

    if (projectMetrics.documentsProcessed > 0 && projectMetrics.estimatesCreated === 0) {
      actions.push({
        label: 'Create estimate',
        description: 'Generate cost estimates based on detected rooms',
        variant: 'success',
        onClick: () => router.push(`/dashboard/projects/${projectId}?tab=estimation`),
        icon: '💰'
      });
    }

    if (projectMetrics.estimatesCreated > 0 && projectMetrics.quotesGenerated === 0) {
      actions.push({
        label: 'Generate quote',
        description: 'Create customer quote from estimates',
        variant: 'warning',
        onClick: () => router.push(`/dashboard/projects/${projectId}?tab=quotes`),
        icon: '📄'
      });
    }

    // Always show edit floor plan if documents are processed
    if (projectMetrics.documentsProcessed > 0) {
      actions.push({
        label: 'Edit floor plan',
        description: 'Use interactive editor to refine room detection',
        variant: 'info',
        onClick: () => router.push(`/dashboard/workspace?project=${projectId}`),
        icon: '✏️'
      });
    }

    return actions;
  };

  const quickActions = getQuickActions();

  return (
    <div className="project-overview-tab p-4">
      {/* KPI Cards */}
      <Row className="mb-4">
        {kpiCards.map((kpi, index) => (
          <Col key={index} lg={3} md={6} className="mb-3">
            <Card className="kpi-card h-100 border-0 shadow-sm">
              <Card.Body className="d-flex align-items-center">
                <div className="kpi-icon me-3">
                  <span style={{ fontSize: '2rem' }}>{kpi.icon}</span>
                </div>
                <div className="flex-grow-1">
                  <div className="d-flex justify-content-between align-items-start mb-1">
                    <h3 className={`h4 mb-0 text-${kpi.variant}`}>{kpi.value}</h3>
                    {kpi.trend && (
                      <Badge 
                        bg={kpi.trend === 'up' ? 'success' : kpi.trend === 'down' ? 'danger' : 'secondary'}
                        className="trend-badge"
                      >
                        {kpi.trend === 'up' ? '↗' : kpi.trend === 'down' ? '↘' : '→'}
                      </Badge>
                    )}
                  </div>
                  <div className="text-muted small fw-medium mb-1">{kpi.title}</div>
                  {kpi.subtitle && (
                    <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                      {kpi.subtitle}
                    </div>
                  )}
                </div>
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>

      <Row>
        {/* Main Content */}
        <Col lg={8}>
          {/* Quick Actions */}
          {quickActions.length > 0 && (
            <Card className="mb-4">
              <Card.Header>
                <div className="d-flex justify-content-between align-items-center">
                  <h5 className="mb-0">🚀 Foreslåede handlinger</h5>
                </div>
              </Card.Header>
              <Card.Body>
                <Row>
                  {quickActions.map((action, index) => (
                    <Col key={index} md={6} className="mb-3">
                      <Card className="quick-action-card h-100 border" style={{ cursor: 'pointer' }} onClick={action.onClick}>
                        <Card.Body className="text-center">
                          <div style={{ fontSize: '2rem' }} className="mb-2">{action.icon}</div>
                          <h6 className="mb-1">{action.label}</h6>
                          <p className="text-muted small mb-2">{action.description}</p>
                          <Button variant={action.variant} size="sm">
                            Start →
                          </Button>
                        </Card.Body>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </Card.Body>
            </Card>
          )}

          {/* Processing Status */}
          {projectSummary?.processing && (
            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">📊 AI Processing Status</h5>
              </Card.Header>
              <Card.Body>
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span>Document Processing</span>
                  <Badge bg={
                    projectSummary.processing.status === 'completed' ? 'success' :
                    projectSummary.processing.status === 'processing' ? 'warning' :
                    projectSummary.processing.status === 'failed' ? 'danger' : 'secondary'
                  }>
                    {projectSummary.processing.status === 'completed' ? 'Complete' :
                     projectSummary.processing.status === 'processing' ? 'Processing' :
                     projectSummary.processing.status === 'failed' ? 'Failed' : 'Pending'}
                  </Badge>
                </div>

                {projectSummary.processing.totalDocuments > 0 && (
                  <>
                    <ProgressBar 
                      now={(projectSummary.processing.documentsCompleted / projectSummary.processing.totalDocuments) * 100} 
                      className="mb-2"
                      variant="success"
                    />
                    <div className="d-flex justify-content-between text-muted small">
                      <span>
                        {projectSummary.processing.documentsCompleted} af {projectSummary.processing.totalDocuments} dokumenter
                      </span>
                      {projectSummary.processing.confidence > 0 && (
                        <span>Confidence: {projectSummary.processing.confidence}%</span>
                      )}
                    </div>
                  </>
                )}
              </Card.Body>
            </Card>
          )}

          {/* Room Breakdown */}
          {roomBreakdown.length > 0 && (
            <Card className="mb-4">
              <Card.Header>
                <h5 className="mb-0">🏠 Room Breakdown</h5>
              </Card.Header>
              <Card.Body>
                <Table responsive className="mb-0">
                  <thead>
                    <tr>
                      <th>Room Type</th>
                      <th>Count</th>
                      <th>Total Area</th>
                      <th>Avg. Area</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roomBreakdown.map((room: RoomBreakdownItem, index: number) => (
                      <tr key={index}>
                        <td>{getRoomTypeLabel(room.type)}</td>
                        <td>
                          <Badge bg="primary" pill>{room.count}</Badge>
                        </td>
                        <td>{Math.round(room.totalArea)} m²</td>
                        <td>{Math.round(room.averageArea)} m²</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </Card.Body>
            </Card>
          )}
        </Col>

        {/* Sidebar */}
        <Col lg={4}>
          {/* Recent Activity */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">📋 Recent Activity</h5>
            </Card.Header>
            <Card.Body className="p-0">
              <ListGroup variant="flush">
                {recentActivities.map((activity) => (
                  <ListGroup.Item key={activity.id} className="border-0">
                    <div className="d-flex align-items-start">
                      <div className="activity-icon me-2 mt-1">
                        {getActivityIcon(activity.type)}
                      </div>
                      <div className="flex-grow-1">
                        <div className="d-flex justify-content-between align-items-start mb-1">
                          <h6 className="mb-0 small">{activity.title}</h6>
                          {activity.status && (
                            <Badge 
                              bg={activity.status} 
                              pill 
                              className="ms-2"
                              style={{ fontSize: '0.625rem' }}
                            >
                              ●
                            </Badge>
                          )}
                        </div>
                        <p className="text-muted mb-1 small">{activity.description}</p>
                        <small className="text-muted">{activity.timestamp}</small>
                      </div>
                    </div>
                  </ListGroup.Item>
                ))}
              </ListGroup>
            </Card.Body>
          </Card>

          {/* Project Information */}
          <Card>
            <Card.Header>
              <h5 className="mb-0">ℹ️ Project Details</h5>
            </Card.Header>
            <Card.Body>
              <div className="mb-3">
                <strong>Client:</strong><br />
                <span>{projectHeader.clientName}</span>
                {projectHeader.clientCompany && (
                  <><br /><small className="text-muted">{projectHeader.clientCompany}</small></>
                )}
              </div>

              {projectHeader.startDate && (
                <div className="mb-3">
                  <strong>Start Date:</strong><br />
                  <span>{new Date(projectHeader.startDate).toLocaleDateString('da-DK')}</span>
                </div>
              )}

              {projectHeader.endDate && (
                <div className="mb-3">
                  <strong>End Date:</strong><br />
                  <span>{new Date(projectHeader.endDate).toLocaleDateString('da-DK')}</span>
                </div>
              )}

              <div className="mb-3">
                <strong>Last Updated:</strong><br />
                <span>{new Date(projectHeader.lastUpdated).toLocaleDateString('da-DK')}</span>
              </div>

              {projectHeader.contractValue > 0 && (
                <div className="mb-0">
                  <strong>Estimated Value:</strong><br />
                  <span className="h5 text-success mb-0">
                    {formatCurrency(projectHeader.contractValue)}
                  </span>
                </div>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </div>
  );
}