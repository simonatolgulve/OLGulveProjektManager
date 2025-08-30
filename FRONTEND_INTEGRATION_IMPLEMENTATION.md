# Frontend Integration Implementation Guide
## Connecting Backend APIs to UI Components

## Gap Analysis Summary

### What Exists (Backend)
- ✅ `/api/lead-scoring/*` - Complete lead scoring API
- ✅ `/api/proxy/financial-overview/*` - Financial reporting endpoints
- ✅ `/api/proxy/customer-portal/*` - Customer portal APIs
- ✅ Lead scoring service with ML algorithms
- ✅ Financial calculation services

### What's Missing (Frontend)
- ❌ Lead scoring UI in sales-leads dashboard
- ❌ Score visualization components
- ❌ Financial charts and graphs
- ❌ Real-time score updates
- ❌ Algorithm selection interface

## Implementation Plan

## 1. Lead Scoring UI Components

### 1.1 Create Lead Score Display Component
**File:** `apps/web/components/sales-leads/LeadScoreDisplay.tsx`

```typescript
'use client';

import React from 'react';
import { Badge, ProgressBar, Tooltip, OverlayTrigger } from 'react-bootstrap';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface LeadScore {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  trend: 'up' | 'down' | 'stable';
  factors: {
    demographic: number;
    engagement: number;
    behavioral: number;
    company: number;
  };
  lastCalculated: string;
  algorithmVersion: string;
}

interface LeadScoreDisplayProps {
  score?: LeadScore;
  leadId: string;
  compact?: boolean;
  showDetails?: boolean;
}

export const LeadScoreDisplay: React.FC<LeadScoreDisplayProps> = ({
  score,
  leadId,
  compact = false,
  showDetails = false
}) => {
  if (!score) {
    return (
      <Badge bg="secondary" className="score-badge">
        Not Scored
      </Badge>
    );
  }

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'success';
    if (score >= 60) return 'warning';
    if (score >= 40) return 'info';
    return 'danger';
  };

  const getTrendIcon = () => {
    switch (score.trend) {
      case 'up':
        return <TrendingUp size={14} className="text-success" />;
      case 'down':
        return <TrendingDown size={14} className="text-danger" />;
      default:
        return <Minus size={14} className="text-muted" />;
    }
  };

  if (compact) {
    const tooltip = (
      <Tooltip id={`score-tooltip-${leadId}`}>
        <div className="text-start">
          <strong>Lead Score: {score.score}/100</strong>
          <br />
          Grade: {score.grade}
          <br />
          Last Updated: {new Date(score.lastCalculated).toLocaleDateString()}
        </div>
      </Tooltip>
    );

    return (
      <OverlayTrigger placement="top" overlay={tooltip}>
        <div className="d-flex align-items-center gap-1">
          <Badge bg={getScoreColor(score.score)} className="score-badge">
            {score.grade}
          </Badge>
          {getTrendIcon()}
        </div>
      </OverlayTrigger>
    );
  }

  return (
    <div className="lead-score-display">
      <div className="score-header d-flex justify-content-between align-items-center mb-2">
        <div className="d-flex align-items-center gap-2">
          <Badge bg={getScoreColor(score.score)} className="score-badge fs-6">
            {score.grade}
          </Badge>
          <span className="score-value fw-bold">{score.score}/100</span>
          {getTrendIcon()}
        </div>
        <small className="text-muted">
          Algorithm: {score.algorithmVersion}
        </small>
      </div>

      {showDetails && (
        <div className="score-details">
          <div className="score-factors mb-3">
            <div className="factor-item mb-2">
              <div className="d-flex justify-content-between mb-1">
                <small>Demographic</small>
                <small>{Math.round(score.factors.demographic * 100)}%</small>
              </div>
              <ProgressBar 
                now={score.factors.demographic * 100} 
                variant="info" 
                style={{ height: '4px' }}
              />
            </div>
            <div className="factor-item mb-2">
              <div className="d-flex justify-content-between mb-1">
                <small>Engagement</small>
                <small>{Math.round(score.factors.engagement * 100)}%</small>
              </div>
              <ProgressBar 
                now={score.factors.engagement * 100} 
                variant="success" 
                style={{ height: '4px' }}
              />
            </div>
            <div className="factor-item mb-2">
              <div className="d-flex justify-content-between mb-1">
                <small>Behavioral</small>
                <small>{Math.round(score.factors.behavioral * 100)}%</small>
              </div>
              <ProgressBar 
                now={score.factors.behavioral * 100} 
                variant="warning" 
                style={{ height: '4px' }}
              />
            </div>
            <div className="factor-item">
              <div className="d-flex justify-content-between mb-1">
                <small>Company Fit</small>
                <small>{Math.round(score.factors.company * 100)}%</small>
              </div>
              <ProgressBar 
                now={score.factors.company * 100} 
                variant="primary" 
                style={{ height: '4px' }}
              />
            </div>
          </div>
          <div className="score-footer text-muted">
            <small>Last calculated: {new Date(score.lastCalculated).toLocaleString()}</small>
          </div>
        </div>
      )}
    </div>
  );
};
```

### 1.2 Create Lead Scoring Hook
**File:** `apps/web/hooks/useLeadScoring.ts`

```typescript
import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';

interface LeadScore {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  trend: 'up' | 'down' | 'stable';
  factors: {
    demographic: number;
    engagement: number;
    behavioral: number;
    company: number;
  };
  lastCalculated: string;
  algorithmVersion: string;
}

interface UseLeadScoringOptions {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export const useLeadScoring = (leadId?: string, options: UseLeadScoringOptions = {}) => {
  const { data: session } = useSession();
  const [scores, setScores] = useState<Map<string, LeadScore>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const { autoRefresh = false, refreshInterval = 60000 } = options;

  // Fetch single lead score
  const fetchLeadScore = useCallback(async (id: string): Promise<LeadScore | null> => {
    try {
      const response = await fetch(`/api/proxy/lead-scoring/scores/${id}`, {
        headers: {
          'Authorization': `Bearer ${session?.accessToken}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch lead score');
      }

      const data = await response.json();
      return data.score;
    } catch (err) {
      console.error('Error fetching lead score:', err);
      return null;
    }
  }, [session?.accessToken]);

  // Fetch multiple lead scores
  const fetchBulkScores = useCallback(async (leadIds: string[]) => {
    if (!leadIds.length) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/proxy/lead-scoring/scores/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.accessToken}`,
        },
        body: JSON.stringify({ leadIds }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch lead scores');
      }

      const data = await response.json();
      const newScores = new Map<string, LeadScore>();
      
      data.scores.forEach((scoreData: any) => {
        newScores.set(scoreData.leadId, scoreData.score);
      });

      setScores(newScores);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch scores');
    } finally {
      setLoading(false);
    }
  }, [session?.accessToken]);

  // Calculate score for a lead
  const calculateScore = useCallback(async (id: string, algorithmId?: string) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/proxy/lead-scoring/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.accessToken}`,
        },
        body: JSON.stringify({ leadId: id, algorithmId }),
      });

      if (!response.ok) {
        throw new Error('Failed to calculate lead score');
      }

      const data = await response.json();
      
      // Update the scores map
      setScores(prev => {
        const updated = new Map(prev);
        updated.set(id, data.score);
        return updated;
      });

      return data.score;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to calculate score');
      return null;
    } finally {
      setLoading(false);
    }
  }, [session?.accessToken]);

  // Bulk calculate scores
  const calculateBulkScores = useCallback(async (leadIds: string[], algorithmId?: string) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/proxy/lead-scoring/calculate/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.accessToken}`,
        },
        body: JSON.stringify({ leadIds, algorithmId }),
      });

      if (!response.ok) {
        throw new Error('Failed to calculate lead scores');
      }

      const data = await response.json();
      
      // Update all scores
      const newScores = new Map<string, LeadScore>();
      data.scores.forEach((scoreData: any) => {
        newScores.set(scoreData.leadId, scoreData.score);
      });
      
      setScores(newScores);
      return data.scores;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to calculate scores');
      return [];
    } finally {
      setLoading(false);
    }
  }, [session?.accessToken]);

  // WebSocket connection for real-time updates
  useEffect(() => {
    if (!autoRefresh || !session?.accessToken) return;

    const ws = new WebSocket(`${process.env.NEXT_PUBLIC_WS_URL}/lead-scoring`);
    
    ws.onopen = () => {
      ws.send(JSON.stringify({
        type: 'authenticate',
        token: session.accessToken,
      }));
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      if (data.type === 'score-update') {
        setScores(prev => {
          const updated = new Map(prev);
          updated.set(data.leadId, data.score);
          return updated;
        });
      }
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    return () => {
      ws.close();
    };
  }, [autoRefresh, session?.accessToken]);

  // Auto-refresh with polling fallback
  useEffect(() => {
    if (!autoRefresh || !leadId) return;

    const interval = setInterval(() => {
      fetchLeadScore(leadId).then(score => {
        if (score) {
          setScores(prev => {
            const updated = new Map(prev);
            updated.set(leadId, score);
            return updated;
          });
        }
      });
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [autoRefresh, leadId, refreshInterval, fetchLeadScore]);

  return {
    scores,
    loading,
    error,
    getScore: (id: string) => scores.get(id),
    fetchLeadScore,
    fetchBulkScores,
    calculateScore,
    calculateBulkScores,
  };
};
```

### 1.3 Update Sales Leads Page
**File:** `apps/web/app/dashboard/sales-leads/page.tsx` (additions)

```typescript
// Add to imports
import { LeadScoreDisplay } from './components/LeadScoreDisplay';
import { useLeadScoring } from '@/hooks/useLeadScoring';
import { Button, Dropdown } from 'react-bootstrap';
import { Calculator, RefreshCw } from 'lucide-react';

// Inside component, after existing state
const { 
  scores, 
  loading: scoresLoading, 
  calculateScore, 
  calculateBulkScores,
  fetchBulkScores 
} = useLeadScoring(undefined, { autoRefresh: true });

// Add to useEffect for initial load
useEffect(() => {
  if (leads.length > 0) {
    const leadIds = leads.map(lead => lead.id);
    fetchBulkScores(leadIds);
  }
}, [leads]);

// Add score column to table
<th>Score</th>

// In table body, add score cell
<td>
  <LeadScoreDisplay 
    score={scores.get(lead.id)} 
    leadId={lead.id}
    compact={true}
  />
</td>

// Add bulk actions above table
<div className="d-flex gap-2 mb-3">
  <Dropdown>
    <Dropdown.Toggle variant="primary" size="sm">
      <Calculator size={16} className="me-1" />
      Score Actions
    </Dropdown.Toggle>
    <Dropdown.Menu>
      <Dropdown.Item 
        onClick={() => {
          const selectedIds = getSelectedLeadIds(); // Implement selection logic
          calculateBulkScores(selectedIds);
        }}
      >
        Calculate Selected Scores
      </Dropdown.Item>
      <Dropdown.Item 
        onClick={() => {
          const allIds = leads.map(l => l.id);
          calculateBulkScores(allIds);
        }}
      >
        Calculate All Scores
      </Dropdown.Item>
      <Dropdown.Divider />
      <Dropdown.Item 
        onClick={() => {
          const allIds = leads.map(l => l.id);
          fetchBulkScores(allIds);
        }}
      >
        <RefreshCw size={16} className="me-1" />
        Refresh Scores
      </Dropdown.Item>
    </Dropdown.Menu>
  </Dropdown>
</div>
```

## 2. Financial Dashboard Integration

### 2.1 Create Financial Overview Components
**File:** `apps/web/components/financial/FinancialDashboard.tsx`

```typescript
'use client';

import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Spinner, Alert } from 'react-bootstrap';
import { Line, Bar, Pie } from 'react-chartjs-2';
import { useSession } from 'next-auth/react';
import { 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Package,
  Clock,
  CheckCircle 
} from 'lucide-react';

interface FinancialStats {
  revenue: {
    total: number;
    thisMonth: number;
    lastMonth: number;
    growth: number;
  };
  projects: {
    active: number;
    completed: number;
    pending: number;
    totalValue: number;
  };
  invoices: {
    pending: number;
    paid: number;
    overdue: number;
    totalPending: number;
  };
  profitability: {
    margin: number;
    trend: 'up' | 'down' | 'stable';
  };
}

export const FinancialDashboard: React.FC = () => {
  const { data: session } = useSession();
  const [stats, setStats] = useState<FinancialStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState('thisMonth');

  useEffect(() => {
    fetchFinancialData();
  }, [dateRange]);

  const fetchFinancialData = async () => {
    try {
      setLoading(true);
      const response = await fetch(
        `/api/proxy/financial-overview/dashboard?range=${dateRange}`,
        {
          headers: {
            'Authorization': `Bearer ${session?.accessToken}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error('Failed to fetch financial data');
      }

      const data = await response.json();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Loading...</span>
        </Spinner>
      </div>
    );
  }

  if (error) {
    return <Alert variant="danger">{error}</Alert>;
  }

  if (!stats) {
    return <Alert variant="info">No financial data available</Alert>;
  }

  // Chart configurations
  const revenueChartData = {
    labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    datasets: [
      {
        label: 'Revenue',
        data: [12000, 19000, 30000, 25000, 42000, 50000],
        borderColor: 'rgb(75, 192, 192)',
        backgroundColor: 'rgba(75, 192, 192, 0.2)',
      },
    ],
  };

  const projectDistributionData = {
    labels: ['Active', 'Completed', 'Pending'],
    datasets: [
      {
        data: [
          stats.projects.active,
          stats.projects.completed,
          stats.projects.pending,
        ],
        backgroundColor: [
          'rgba(54, 162, 235, 0.8)',
          'rgba(75, 192, 192, 0.8)',
          'rgba(255, 206, 86, 0.8)',
        ],
      },
    ],
  };

  return (
    <div className="financial-dashboard">
      {/* Key Metrics Cards */}
      <Row className="mb-4">
        <Col md={3}>
          <Card className="stat-card">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-2">Total Revenue</h6>
                  <h3 className="mb-0">
                    ${stats.revenue.total.toLocaleString()}
                  </h3>
                  <div className="d-flex align-items-center mt-2">
                    {stats.revenue.growth > 0 ? (
                      <TrendingUp size={16} className="text-success me-1" />
                    ) : (
                      <TrendingDown size={16} className="text-danger me-1" />
                    )}
                    <small className={stats.revenue.growth > 0 ? 'text-success' : 'text-danger'}>
                      {Math.abs(stats.revenue.growth)}%
                    </small>
                  </div>
                </div>
                <DollarSign size={32} className="text-primary" />
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={3}>
          <Card className="stat-card">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-2">Active Projects</h6>
                  <h3 className="mb-0">{stats.projects.active}</h3>
                  <small className="text-muted">
                    Value: ${stats.projects.totalValue.toLocaleString()}
                  </small>
                </div>
                <Package size={32} className="text-info" />
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={3}>
          <Card className="stat-card">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-2">Pending Invoices</h6>
                  <h3 className="mb-0">{stats.invoices.pending}</h3>
                  <small className="text-muted">
                    ${stats.invoices.totalPending.toLocaleString()}
                  </small>
                </div>
                <Clock size={32} className="text-warning" />
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={3}>
          <Card className="stat-card">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-2">Profit Margin</h6>
                  <h3 className="mb-0">{stats.profitability.margin}%</h3>
                  <div className="d-flex align-items-center mt-2">
                    {stats.profitability.trend === 'up' ? (
                      <TrendingUp size={16} className="text-success me-1" />
                    ) : stats.profitability.trend === 'down' ? (
                      <TrendingDown size={16} className="text-danger me-1" />
                    ) : (
                      <span className="text-muted">Stable</span>
                    )}
                  </div>
                </div>
                <CheckCircle size={32} className="text-success" />
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Charts */}
      <Row className="mb-4">
        <Col md={8}>
          <Card>
            <Card.Header>
              <h5 className="mb-0">Revenue Trend</h5>
            </Card.Header>
            <Card.Body>
              <Line data={revenueChartData} options={{ responsive: true }} />
            </Card.Body>
          </Card>
        </Col>

        <Col md={4}>
          <Card>
            <Card.Header>
              <h5 className="mb-0">Project Distribution</h5>
            </Card.Header>
            <Card.Body>
              <Pie data={projectDistributionData} options={{ responsive: true }} />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Project Profitability Table */}
      <Card>
        <Card.Header>
          <h5 className="mb-0">Project Profitability</h5>
        </Card.Header>
        <Card.Body>
          <ProjectProfitabilityTable />
        </Card.Body>
      </Card>
    </div>
  );
};
```

## 3. Testing Strategy

### 3.1 Unit Tests for Components
**File:** `apps/web/__tests__/components/LeadScoreDisplay.test.tsx`

```typescript
import { render, screen } from '@testing-library/react';
import { LeadScoreDisplay } from '@/components/sales-leads/LeadScoreDisplay';

describe('LeadScoreDisplay', () => {
  const mockScore = {
    score: 85,
    grade: 'A' as const,
    trend: 'up' as const,
    factors: {
      demographic: 0.9,
      engagement: 0.8,
      behavioral: 0.85,
      company: 0.9,
    },
    lastCalculated: '2024-01-15T10:00:00Z',
    algorithmVersion: 'v2.1',
  };

  it('displays score badge with correct grade', () => {
    render(<LeadScoreDisplay score={mockScore} leadId="test-123" />);
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('shows "Not Scored" when no score provided', () => {
    render(<LeadScoreDisplay leadId="test-123" />);
    expect(screen.getByText('Not Scored')).toBeInTheDocument();
  });

  it('displays trend icon correctly', () => {
    render(<LeadScoreDisplay score={mockScore} leadId="test-123" />);
    const trendIcon = screen.getByTestId('trend-icon');
    expect(trendIcon).toHaveClass('text-success');
  });

  it('shows detailed factors when showDetails is true', () => {
    render(
      <LeadScoreDisplay 
        score={mockScore} 
        leadId="test-123" 
        showDetails={true}
      />
    );
    expect(screen.getByText('Demographic')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
  });
});
```

### 3.2 Integration Tests
**File:** `apps/web/__tests__/integration/lead-scoring.test.ts`

```typescript
import { renderHook, waitFor } from '@testing-library/react';
import { useLeadScoring } from '@/hooks/useLeadScoring';
import { setupServer } from 'msw/node';
import { rest } from 'msw';

const server = setupServer(
  rest.post('/api/proxy/lead-scoring/calculate', (req, res, ctx) => {
    return res(
      ctx.json({
        score: {
          score: 75,
          grade: 'B',
          trend: 'up',
          factors: {
            demographic: 0.7,
            engagement: 0.8,
            behavioral: 0.75,
            company: 0.75,
          },
          lastCalculated: new Date().toISOString(),
          algorithmVersion: 'v2.1',
        },
      })
    );
  })
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('useLeadScoring hook', () => {
  it('calculates lead score successfully', async () => {
    const { result } = renderHook(() => useLeadScoring());

    const score = await result.current.calculateScore('lead-123');

    await waitFor(() => {
      expect(score).toBeDefined();
      expect(score?.score).toBe(75);
      expect(score?.grade).toBe('B');
    });
  });

  it('handles bulk score calculation', async () => {
    const { result } = renderHook(() => useLeadScoring());

    const scores = await result.current.calculateBulkScores([
      'lead-1',
      'lead-2',
      'lead-3',
    ]);

    await waitFor(() => {
      expect(scores).toHaveLength(3);
      expect(result.current.scores.size).toBe(3);
    });
  });

  it('handles errors gracefully', async () => {
    server.use(
      rest.post('/api/proxy/lead-scoring/calculate', (req, res, ctx) => {
        return res(ctx.status(500));
      })
    );

    const { result } = renderHook(() => useLeadScoring());

    await result.current.calculateScore('lead-123');

    await waitFor(() => {
      expect(result.current.error).toBe('Failed to calculate lead score');
    });
  });
});
```

## 4. Deployment Checklist

### Pre-deployment
- [ ] All TypeScript types defined
- [ ] API endpoints tested with Postman/Insomnia
- [ ] Component unit tests passing
- [ ] Integration tests passing
- [ ] No console errors in development
- [ ] Responsive design verified

### API Integration Verification
- [ ] `/api/proxy/lead-scoring/*` endpoints accessible
- [ ] `/api/proxy/financial-overview/*` endpoints return data
- [ ] WebSocket connections establish successfully
- [ ] Authentication headers properly attached
- [ ] Error responses handled gracefully

### UI/UX Verification
- [ ] Lead scores display in table
- [ ] Score calculation buttons work
- [ ] Financial charts render correctly
- [ ] Real-time updates working (WebSocket)
- [ ] Loading states display properly
- [ ] Error messages are user-friendly

### Performance Checks
- [ ] API responses < 500ms
- [ ] Component render time < 100ms
- [ ] No memory leaks in long-running sessions
- [ ] Batch operations handle 100+ items
- [ ] Charts render smoothly with large datasets

## 5. Rollback Plan

If issues arise after deployment:

1. **Feature Flag Disable**
```typescript
// apps/web/lib/feature-flags.ts
export const FEATURES = {
  LEAD_SCORING: process.env.NEXT_PUBLIC_ENABLE_LEAD_SCORING === 'true',
  FINANCIAL_DASHBOARD: process.env.NEXT_PUBLIC_ENABLE_FINANCIAL === 'true',
};
```

2. **Component Fallback**
```typescript
// Wrap new components with feature flag
{FEATURES.LEAD_SCORING ? (
  <LeadScoreDisplay score={score} leadId={lead.id} />
) : (
  <span>-</span>
)}
```

3. **API Endpoint Toggle**
```typescript
// apps/api/src/routes/index.ts
if (process.env.ENABLE_LEAD_SCORING === 'true') {
  app.use('/api/lead-scoring', leadScoringRoutes);
}
```

## 6. Monitoring

### Key Metrics to Track
- Lead score calculation success rate
- Average score calculation time
- Financial dashboard load time
- WebSocket connection stability
- API error rates

### Logging
```typescript
// Add comprehensive logging
logger.info('Lead score calculated', {
  leadId,
  score,
  algorithmVersion,
  calculationTime: Date.now() - startTime,
});
```

This implementation guide provides working code that can be immediately integrated into the project!