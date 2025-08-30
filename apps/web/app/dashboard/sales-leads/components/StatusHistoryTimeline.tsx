'use client';

import { Card, Badge } from 'react-bootstrap';

// Type definitions - should come from @olgulve/shared/types but there's a build issue
type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';

interface User {
  id: string;
  email: string;
  name?: string;
  role?: string;
}

interface LeadStatusHistory {
  id: string;
  leadId: string;
  fromStatus?: LeadStatus;
  toStatus: LeadStatus;
  reason?: string;
  changedById: string;
  changedBy?: User;
  createdAt: string;
}

interface StatusHistoryTimelineProps {
  statusHistory: LeadStatusHistory[];
  maxItems?: number;
}

const StatusBadge = ({ status, size = 'sm' }: { status: string; size?: 'sm' | 'normal' }) => {
  const statusConfig = {
    NEW: { variant: 'primary', label: 'New' },
    CONTACTED: { variant: 'info', label: 'Contacted' },
    QUALIFIED: { variant: 'success', label: 'Qualified' },
    PROPOSAL: { variant: 'warning', label: 'Proposal' },
    NEGOTIATION: { variant: 'warning', label: 'Negotiation' },
    CLOSED_WON: { variant: 'success', label: 'Closed Won' },
    CLOSED_LOST: { variant: 'secondary', label: 'Closed Lost' }
  };

  const config = statusConfig[status as keyof typeof statusConfig] || { 
    variant: 'secondary', 
    label: status || 'Unknown' 
  };
  
  return (
    <Badge 
      bg={config.variant} 
      className={size === 'sm' ? 'badge-sm' : ''}
      style={size === 'sm' ? { fontSize: '0.75rem' } : {}}
    >
      {config.label}
    </Badge>
  );
};

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('da-DK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function StatusHistoryTimeline({ statusHistory, maxItems = 5 }: StatusHistoryTimelineProps) {
  if (!statusHistory || statusHistory.length === 0) {
    return (
      <Card>
        <Card.Header>
          <Card.Title className="mb-0">Status History</Card.Title>
        </Card.Header>
        <Card.Body>
          <p className="text-muted mb-0">No status changes recorded.</p>
        </Card.Body>
      </Card>
    );
  }

  const displayHistory = statusHistory.slice(0, maxItems);

  return (
    <Card>
      <Card.Header>
        <Card.Title className="mb-0">Status History</Card.Title>
      </Card.Header>
      <Card.Body>
        <div className="status-timeline">
          {displayHistory.map((history, index) => (
            <div key={history.id} className="timeline-item d-flex mb-3">
              <div className="timeline-marker flex-shrink-0 me-3">
                <div 
                  className="rounded-circle bg-light border d-flex align-items-center justify-content-center" 
                  style={{width: '32px', height: '32px'}}
                >
                  <small className="text-muted fw-bold">{index + 1}</small>
                </div>
                {index < displayHistory.length - 1 && (
                  <div 
                    className="timeline-line bg-light" 
                    style={{
                      width: '2px', 
                      height: '20px', 
                      marginLeft: '15px', 
                      marginTop: '4px'
                    }}
                  />
                )}
              </div>
              
              <div className="timeline-content flex-grow-1">
                <div className="d-flex align-items-center gap-2 mb-2">
                  {history.fromStatus && (
                    <>
                      <StatusBadge status={history.fromStatus} size="sm" />
                      <span className="text-muted">→</span>
                    </>
                  )}
                  <StatusBadge status={history.toStatus} size="sm" />
                </div>
                
                {history.reason && (
                  <p className="small text-muted mb-2" style={{ lineHeight: '1.4' }}>
                    {history.reason}
                  </p>
                )}
                
                <div className="timeline-meta">
                  <small className="text-muted">
                    {formatDate(history.createdAt)}
                    {history.changedBy && (
                      <span className="ms-1">
                        by <strong>{history.changedBy.name || history.changedBy.email}</strong>
                      </span>
                    )}
                  </small>
                </div>
              </div>
            </div>
          ))}
        </div>
        
        {statusHistory.length > maxItems && (
          <div className="mt-3 pt-3 border-top">
            <small className="text-muted">
              Showing latest {maxItems} of {statusHistory.length} changes
            </small>
          </div>
        )}
      </Card.Body>
      
      <style jsx>{`
        .status-timeline {
          position: relative;
        }
        
        .timeline-item:last-child .timeline-line {
          display: none;
        }
        
        .timeline-marker {
          position: relative;
        }
        
        .timeline-content {
          min-height: 32px;
          padding-bottom: 8px;
        }
        
        .badge-sm {
          font-size: 0.75rem;
          padding: 0.25em 0.5em;
        }
        
        .timeline-meta {
          font-size: 0.875rem;
        }
      `}</style>
    </Card>
  );
}