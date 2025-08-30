'use client';

import { useState, useEffect } from 'react';
import { Row, Col, Card, Badge, Button, Alert, Form, ListGroup } from 'react-bootstrap';

interface ProjectTimelineTabProps {
  projectId: string;
  projectHeader: any;
  projectMetrics: any;
  onUpdate: () => void;
}

interface TimelineEvent {
  id: string;
  type: 'milestone' | 'task' | 'document' | 'system' | 'user';
  title: string;
  description: string;
  timestamp: string;
  status: 'completed' | 'in_progress' | 'pending' | 'cancelled';
  user?: string;
  metadata?: Record<string, any>;
}

interface Milestone {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  completed: boolean;
  completedAt?: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

export function ProjectTimelineTab({
  projectId,
  projectHeader,
  projectMetrics,
  onUpdate
}: ProjectTimelineTabProps) {
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [showAddMilestone, setShowAddMilestone] = useState(false);

  // Load timeline data
  useEffect(() => {
    loadTimelineData();
    loadMilestones();
  }, [projectId]);

  const loadTimelineData = async () => {
    setLoading(true);
    try {
      // Simulate API call - in real app would fetch from backend
      const mockEvents: TimelineEvent[] = [
        {
          id: '1',
          type: 'system',
          title: 'Project Created',
          description: `Project "${projectHeader.name}" was created`,
          timestamp: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'completed',
          user: 'System'
        },
        {
          id: '2',
          type: 'document',
          title: 'Floor Plan Uploaded',
          description: 'Ground floor architectural drawing uploaded for processing',
          timestamp: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'completed',
          user: 'Current User'
        },
        {
          id: '3',
          type: 'system',
          title: 'AI Processing Started',
          description: 'Automated room detection and area calculation initiated',
          timestamp: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'completed',
          user: 'AI System'
        },
        {
          id: '4',
          type: 'milestone',
          title: 'Room Detection Complete',
          description: `${projectMetrics.roomsDetected} rooms detected with ${projectMetrics.totalArea}m² total area`,
          timestamp: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'completed',
          user: 'AI System'
        },
        {
          id: '5',
          type: 'task',
          title: 'Room Validation',
          description: 'Manual review and correction of detected room boundaries',
          timestamp: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'in_progress',
          user: 'Current User'
        },
        {
          id: '6',
          type: 'task',
          title: 'Material Selection',
          description: 'Select flooring materials for each room type',
          timestamp: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'pending',
          user: 'Current User'
        },
        {
          id: '7',
          type: 'milestone',
          title: 'Cost Estimation',
          description: 'Generate detailed cost estimates based on room measurements',
          timestamp: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'pending',
          user: 'System'
        },
        {
          id: '8',
          type: 'milestone',
          title: 'Customer Quote',
          description: 'Prepare and send customer quote with all project details',
          timestamp: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          status: 'pending',
          user: 'Current User'
        }
      ];
      
      setTimelineEvents(mockEvents);
    } catch (error) {
      console.error('Failed to load timeline:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMilestones = async () => {
    try {
      // Simulate API call - in real app would fetch from backend
      const mockMilestones: Milestone[] = [
        {
          id: '1',
          title: 'Document Analysis Complete',
          description: 'All uploaded floor plans have been processed by AI',
          dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          completed: true,
          completedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
          priority: 'high'
        },
        {
          id: '2',
          title: 'Room Validation Complete',
          description: 'Manual review of all detected rooms and boundaries',
          dueDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString(),
          completed: false,
          priority: 'medium'
        },
        {
          id: '3',
          title: 'Material Selection Finalized',
          description: 'All room materials selected and approved',
          dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
          completed: false,
          priority: 'medium'
        },
        {
          id: '4',
          title: 'Customer Quote Sent',
          description: 'Comprehensive quote delivered to customer',
          dueDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
          completed: false,
          priority: 'high'
        },
        {
          id: '5',
          title: 'Project Completion',
          description: 'Final project review and documentation',
          dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
          completed: false,
          priority: 'critical'
        }
      ];
      
      setMilestones(mockMilestones);
    } catch (error) {
      console.error('Failed to load milestones:', error);
    }
  };

  // Filter events based on selected filter
  const filteredEvents = timelineEvents.filter(event => {
    if (selectedFilter === 'all') return true;
    return event.type === selectedFilter;
  });

  // Get event icon
  const getEventIcon = (type: string, status: string) => {
    const icons = {
      milestone: status === 'completed' ? '🎯' : '🏁',
      task: status === 'completed' ? '✅' : status === 'in_progress' ? '🔄' : '⏳',
      document: '📄',
      system: '⚙️',
      user: '👤'
    };
    return icons[type as keyof typeof icons] || '📌';
  };

  // Get status badge variant
  const getStatusVariant = (status: string) => {
    const variants = {
      completed: 'success',
      in_progress: 'primary',
      pending: 'warning',
      cancelled: 'danger'
    };
    return variants[status as keyof typeof variants] || 'secondary';
  };

  // Get priority badge variant
  const getPriorityVariant = (priority: string) => {
    const variants = {
      low: 'secondary',
      medium: 'info',
      high: 'warning',
      critical: 'danger'
    };
    return variants[priority as keyof typeof variants] || 'secondary';
  };

  // Format date for display
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1 && date < now) return 'I går';
    if (diffDays === 1 && date > now) return 'I morgen';
    if (diffDays <= 7 && date < now) return `${diffDays} dage siden`;
    if (diffDays <= 7 && date > now) return `Om ${diffDays} dage`;
    
    return date.toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  return (
    <div className="project-timeline-tab p-4">
      <Row>
        <Col lg={8}>
          {/* Timeline Header */}
          <div className="d-flex justify-content-between align-items-center mb-4">
            <div>
              <h4 className="mb-1">📅 Project Timeline</h4>
              <p className="text-muted mb-0">Track project progress and upcoming milestones</p>
            </div>
            <div className="d-flex gap-2">
              <Form.Select 
                size="sm" 
                value={selectedFilter} 
                onChange={(e) => setSelectedFilter(e.target.value)}
                style={{ width: 'auto' }}
              >
                <option value="all">All Events</option>
                <option value="milestone">Milestones</option>
                <option value="task">Tasks</option>
                <option value="document">Documents</option>
                <option value="system">System</option>
                <option value="user">User Actions</option>
              </Form.Select>
              <Button variant="outline-primary" size="sm">
                📤 Export Timeline
              </Button>
            </div>
          </div>

          {/* Timeline Events */}
          <Card>
            <Card.Body className="p-0">
              <div className="timeline">
                {filteredEvents.map((event, index) => (
                  <div key={event.id} className="timeline-item">
                    <div className="timeline-marker">
                      <div className={`timeline-icon bg-${getStatusVariant(event.status)}`}>
                        {getEventIcon(event.type, event.status)}
                      </div>
                      {index < filteredEvents.length - 1 && <div className="timeline-line"></div>}
                    </div>
                    
                    <div className="timeline-content">
                      <div className="d-flex justify-content-between align-items-start mb-2">
                        <div>
                          <h6 className="mb-1">{event.title}</h6>
                          <p className="text-muted mb-1">{event.description}</p>
                        </div>
                        <div className="text-end">
                          <Badge bg={getStatusVariant(event.status)} className="mb-1">
                            {event.status.replace('_', ' ')}
                          </Badge>
                          <div className="text-muted small">{formatDate(event.timestamp)}</div>
                        </div>
                      </div>
                      
                      {event.user && (
                        <div className="text-muted small">
                          👤 {event.user}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col lg={4}>
          {/* Milestones Card */}
          <Card className="mb-4">
            <Card.Header>
              <div className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0">🎯 Project Milestones</h5>
                <Button 
                  variant="outline-primary" 
                  size="sm"
                  onClick={() => setShowAddMilestone(true)}
                >
                  ➕ Add
                </Button>
              </div>
            </Card.Header>
            <Card.Body className="p-0">
              <ListGroup variant="flush">
                {milestones.map((milestone) => (
                  <ListGroup.Item key={milestone.id}>
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <div className="d-flex align-items-start">
                        <Form.Check
                          type="checkbox"
                          checked={milestone.completed}
                          onChange={(e) => {
                            // Handle milestone completion toggle
                            console.log('Toggle milestone:', milestone.id, e.target.checked);
                          }}
                          className="me-2 mt-1"
                        />
                        <div>
                          <h6 className={`mb-1 ${milestone.completed ? 'text-decoration-line-through text-muted' : ''}`}>
                            {milestone.title}
                          </h6>
                          <p className="text-muted small mb-1">{milestone.description}</p>
                          <div className="text-muted small">
                            Due: {formatDate(milestone.dueDate)}
                          </div>
                        </div>
                      </div>
                      <Badge bg={getPriorityVariant(milestone.priority)} pill>
                        {milestone.priority}
                      </Badge>
                    </div>
                    
                    {milestone.completed && milestone.completedAt && (
                      <div className="text-success small">
                        ✅ Completed {formatDate(milestone.completedAt)}
                      </div>
                    )}
                  </ListGroup.Item>
                ))}
              </ListGroup>
            </Card.Body>
          </Card>

          {/* Project Progress Summary */}
          <Card>
            <Card.Header>
              <h5 className="mb-0">📊 Progress Summary</h5>
            </Card.Header>
            <Card.Body>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span>Overall Progress</span>
                  <span className="fw-medium">{projectMetrics.completionPercentage}%</span>
                </div>
                <div className="progress" style={{ height: '8px' }}>
                  <div 
                    className="progress-bar bg-success"
                    style={{ width: `${projectMetrics.completionPercentage}%` }}
                  ></div>
                </div>
              </div>

              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span>Milestones</span>
                  <span className="fw-medium">
                    {milestones.filter(m => m.completed).length} / {milestones.length}
                  </span>
                </div>
                <div className="progress" style={{ height: '6px' }}>
                  <div 
                    className="progress-bar bg-primary"
                    style={{ width: `${(milestones.filter(m => m.completed).length / milestones.length) * 100}%` }}
                  ></div>
                </div>
              </div>

              <div className="mb-0">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span>Documents</span>
                  <span className="fw-medium">
                    {projectMetrics.documentsProcessed} / {projectMetrics.documentsTotal}
                  </span>
                </div>
                <div className="progress" style={{ height: '6px' }}>
                  <div 
                    className="progress-bar bg-info"
                    style={{ width: `${(projectMetrics.documentsProcessed / Math.max(projectMetrics.documentsTotal, 1)) * 100}%` }}
                  ></div>
                </div>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <style jsx>{`
        .timeline {
          padding: 1rem;
        }
        
        .timeline-item {
          display: flex;
          margin-bottom: 2rem;
          position: relative;
        }
        
        .timeline-item:last-child {
          margin-bottom: 0;
        }
        
        .timeline-marker {
          display: flex;
          flex-direction: column;
          align-items: center;
          margin-right: 1rem;
          position: relative;
        }
        
        .timeline-icon {
          width: 2.5rem;
          height: 2.5rem;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1rem;
          color: white;
          position: relative;
          z-index: 2;
        }
        
        .timeline-line {
          width: 2px;
          flex-grow: 1;
          background-color: var(--bs-border-color);
          margin-top: 0.5rem;
          min-height: 2rem;
        }
        
        .timeline-content {
          flex-grow: 1;
          padding: 0.5rem 0;
        }
        
        @media (max-width: 768px) {
          .timeline-icon {
            width: 2rem;
            height: 2rem;
            font-size: 0.875rem;
          }
          
          .timeline-marker {
            margin-right: 0.75rem;
          }
        }
      `}</style>
    </div>
  );
}