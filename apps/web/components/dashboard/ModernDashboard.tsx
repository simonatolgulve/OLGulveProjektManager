'use client';

import { Container, Row, Col, Card, Badge, Button, ListGroup, ProgressBar } from 'react-bootstrap';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useState, useEffect, useMemo } from 'react';
import { useReviewItemsCount } from '../../hooks/useReviewItemsCount';
import { 
  EmptyProjectsCard, 
  EmptyLeadsCard, 
  EmptyFinancialsCard, 
  EmptyDocumentsCard,
  EmptyActivitiesCard,
  EmptyInboxCard,
  LoadingSkeleton,
  StatCardSkeleton,
  OnboardingCard
} from '../Dashboard/EmptyStates';
import { DetailedSampleDataButton } from '../Dashboard/SampleDataButton';
// Temporarily use local types until shared types import is fixed
interface DashboardStatistics {
  activeProjects: number;
  newLeads: number;
  pendingQuotes: number;
  lowConfidenceItems: number;
  completedThisMonth: number;
  totalRevenue: number;
}

interface DashboardActivity {
  id: string;
  type: 'lead' | 'project' | 'quote' | 'document';
  action: string;
  user: string;
  time: string;
  icon: string;
  status?: string;
}

interface DashboardActivitiesResponse {
  activities: DashboardActivity[];
}

interface MainSection {
  title: string;
  description: string;
  href: string;
  icon: string;
  color: string;
  badge?: string;
}

// Main sections will be generated dynamically to include real inbox count

// Activity interface moved to shared types

export function ModernDashboard() {
  const { data: session } = useSession();
  const { count: inboxCount, loading: inboxLoading } = useReviewItemsCount();
  const [statistics, setStatistics] = useState<DashboardStatistics>({
    activeProjects: 0,
    newLeads: 0,
    pendingQuotes: 0,
    lowConfidenceItems: 0,
    totalRevenue: 0,
    completedThisMonth: 0
  });

  const [recentActivities, setRecentActivities] = useState<DashboardActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [hasAnyData, setHasAnyData] = useState(false);
  
  // Responsive behavior detection
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Generate main sections with real inbox count
  const mainSections: MainSection[] = useMemo(() => [
    {
      title: 'Dashboard',
      description: 'Oversigt og statistik',
      href: '/dashboard',
      icon: '📊',
      color: 'primary'
    },
    {
      title: 'Sager',
      description: 'Alle salgssager og projekter',
      href: '/dashboard/cases',
      icon: '📁',
      color: 'success',
      badge: 'Primær arbejdsområde'
    },
    {
      title: 'Low-Confidence Inbox',
      description: 'Gennemse AI resultater',
      href: '/dashboard/inbox',
      icon: '📥',
      color: 'warning',
      badge: inboxLoading ? 'Indlæser...' : inboxCount > 0 ? `${inboxCount} nye` : 'Ingen nye'
    },
    {
      title: 'Admin',
      description: 'Prisbog og indstillinger',
      href: '/dashboard/admin',
      icon: '⚙️',
      color: 'secondary'
    }
  ], [inboxCount, inboxLoading]);

  // Hardcoded data removed - using real API data now

  useEffect(() => {
    // Fetch real dashboard data from API
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch all dashboard data in parallel
      const [statsResponse, activitiesResponse] = await Promise.all([
        fetch('/api/proxy/dashboard/stats'),
        fetch('/api/proxy/dashboard/activities?limit=10')
      ]);

      if (!statsResponse.ok) {
        throw new Error(`Failed to fetch statistics: ${statsResponse.status}`);
      }

      if (!activitiesResponse.ok) {
        throw new Error(`Failed to fetch activities: ${activitiesResponse.status}`);
      }

      const statsData: DashboardStatistics = await statsResponse.json();
      const activitiesData: DashboardActivitiesResponse = await activitiesResponse.json();

      setStatistics(statsData);
      setRecentActivities(activitiesData.activities);
      
      // Check if we have any meaningful data
      const hasData = (
        statsData.activeProjects > 0 || 
        statsData.newLeads > 0 || 
        statsData.totalRevenue > 0 ||
        activitiesData.activities.length > 0
      );
      setHasAnyData(hasData);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      setError(error instanceof Error ? error.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container fluid className={`py-${isMobile ? '3' : '4'}`}>
      {/* Welcome Section */}
      <Row className={`mb-${isMobile ? '3' : '4'}`}>
        <Col>
          <div className={`d-flex ${isMobile ? 'flex-column' : 'align-items-center justify-content-between'}`}>
            <div className={isMobile ? 'mb-3' : ''}>
              <h1 className={`${isMobile ? 'h3' : 'h2'} mb-1`}>
                Velkommen tilbage{isMobile ? '' : `, ${session?.user?.name || 'User'}`}!
              </h1>
              <p className="text-muted mb-0" style={{ fontSize: isMobile ? '0.875rem' : '1rem' }}>
                {new Date().toLocaleDateString('da-DK', { 
                  weekday: isMobile ? 'short' : 'long', 
                  year: 'numeric', 
                  month: isMobile ? 'short' : 'long', 
                  day: 'numeric' 
                })}
              </p>
            </div>
            <div className={isMobile ? 'd-block' : 'd-none d-md-block'}>
              {inboxLoading ? (
                <Badge bg="secondary" className={`${isMobile ? 'px-2 py-1' : 'px-3 py-2'}`} style={{ fontSize: isMobile ? '0.75rem' : '0.875rem' }}>
                  Indlæser...
                </Badge>
              ) : inboxCount > 0 ? (
                <Badge bg="warning" className={`${isMobile ? 'px-2 py-1' : 'px-3 py-2'}`} style={{ fontSize: isMobile ? '0.75rem' : '0.875rem' }}>
                  {inboxCount} items kræver gennemgang
                </Badge>
              ) : (
                <Badge bg="success" className={`${isMobile ? 'px-2 py-1' : 'px-3 py-2'}`} style={{ fontSize: isMobile ? '0.75rem' : '0.875rem' }}>
                  Alt er opdateret
                </Badge>
              )}
            </div>
          </div>
        </Col>
      </Row>

      {/* Main Navigation Sections */}
      <Row className={`g-${isMobile ? '2' : '3'} mb-${isMobile ? '3' : '4'}`}>
        {mainSections.map((section) => (
          <Col key={section.href} xs={12} sm={6} md={6} lg={3}>
            <Card 
              className="h-100 border-0 shadow-sm hover-card touch-target"
              style={{ 
                cursor: 'pointer',
                minHeight: isMobile ? '100px' : '120px'
              }}
              onClick={() => window.location.href = section.href}
            >
              <Card.Body className={`p-${isMobile ? '3' : '4'}`}>
                <div className={`d-flex align-items-center ${isMobile ? 'mb-2' : 'mb-3'}`}>
                  <div
                    className="d-flex align-items-center justify-content-center me-3"
                    style={{
                      width: isMobile ? '40px' : '48px',
                      height: isMobile ? '40px' : '48px',
                      backgroundColor: `var(--bs-${section.color}-bg-subtle)`,
                      borderRadius: isMobile ? '10px' : '12px',
                      fontSize: isMobile ? '1.25rem' : '1.5rem'
                    }}
                  >
                    {section.icon}
                  </div>
                  <div className="flex-grow-1">
                    <h5 className={`mb-0 ${isMobile ? 'h6' : ''}`} style={{ fontSize: isMobile ? '0.95rem' : '1.125rem' }}>
                      {section.title}
                    </h5>
                    <small className="text-muted" style={{ fontSize: isMobile ? '0.75rem' : '0.875rem' }}>
                      {isMobile && section.description.length > 20 ? 
                        section.description.substring(0, 20) + '...' : 
                        section.description
                      }
                    </small>
                  </div>
                </div>
                {section.badge && (
                  <Badge bg={section.color} className="w-100" style={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}>
                    {section.badge}
                  </Badge>
                )}
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Onboarding section for empty database */}
      {!loading && !hasAnyData && (
        <OnboardingCard />
      )}

      {/* Statistics Cards */}
      <Row className="g-3 mb-4">
        <Col md={4}>
          {loading ? (
            <StatCardSkeleton />
          ) : statistics.activeProjects === 0 ? (
            <EmptyProjectsCard />
          ) : (
            <Card className="border-0 shadow-sm">
              <Card.Body>
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">Aktive Projekter</h6>
                    <h3 className="mb-0">{statistics.activeProjects}</h3>
                  </div>
                  <div className="text-primary" style={{ fontSize: '2rem' }}>🏗️</div>
                </div>
                <ProgressBar 
                  now={Math.min(statistics.activeProjects * 10, 100)} 
                  variant="primary" 
                  className="mt-3"
                  style={{ height: '4px' }}
                />
              </Card.Body>
            </Card>
          )}
        </Col>
        <Col md={4}>
          {loading ? (
            <StatCardSkeleton />
          ) : statistics.newLeads === 0 ? (
            <EmptyLeadsCard />
          ) : (
            <Card className="border-0 shadow-sm">
              <Card.Body>
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">Nye Leads</h6>
                    <h3 className="mb-0">{statistics.newLeads}</h3>
                  </div>
                  <div className="text-success" style={{ fontSize: '2rem' }}>👥</div>
                </div>
                <ProgressBar 
                  now={Math.min(statistics.newLeads * 5, 100)} 
                  variant="success" 
                  className="mt-3"
                  style={{ height: '4px' }}
                />
              </Card.Body>
            </Card>
          )}
        </Col>
        <Col md={4}>
          {loading ? (
            <StatCardSkeleton />
          ) : statistics.totalRevenue === 0 ? (
            <EmptyFinancialsCard />
          ) : (
            <Card className="border-0 shadow-sm">
              <Card.Body>
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">Månedlig Omsætning</h6>
                    <h3 className="mb-0">
                      {new Intl.NumberFormat('da-DK', {
                        style: 'currency',
                        currency: 'DKK',
                        minimumFractionDigits: 0
                      }).format(statistics.totalRevenue)}
                    </h3>
                  </div>
                  <div className="text-warning" style={{ fontSize: '2rem' }}>💰</div>
                </div>
                <ProgressBar 
                  now={75} 
                  variant="warning" 
                  className="mt-3"
                  style={{ height: '4px' }}
                />
              </Card.Body>
            </Card>
          )}
        </Col>
      </Row>

      <Row>
        {/* Recent Activity */}
        <Col lg={8}>
          {loading ? (
            <LoadingSkeleton height="300px" />
          ) : error ? (
            <Card className="border-0 shadow-sm mb-4">
              <Card.Header className="bg-white border-bottom">
                <h5 className="mb-0">Seneste Aktivitet</h5>
              </Card.Header>
              <Card.Body>
                <div className="text-center py-4">
                  <div className="text-danger mb-2">⚠️ Fejl ved indlæsning</div>
                  <small className="text-muted">{error}</small>
                  <br />
                  <Button 
                    variant="outline-primary" 
                    size="sm" 
                    className="mt-2"
                    onClick={fetchDashboardData}
                  >
                    Prøv igen
                  </Button>
                </div>
              </Card.Body>
            </Card>
          ) : recentActivities.length === 0 ? (
            <EmptyActivitiesCard />
          ) : (
            <Card className="border-0 shadow-sm mb-4">
              <Card.Header className="bg-white border-bottom">
                <div className="d-flex justify-content-between align-items-center">
                  <h5 className="mb-0">Seneste Aktivitet</h5>
                </div>
              </Card.Header>
              <Card.Body>
                <ListGroup variant="flush">
                  {recentActivities.map((activity) => (
                    <ListGroup.Item key={activity.id} className="px-0">
                      <div className="d-flex align-items-start">
                        <div className="me-3" style={{ fontSize: '1.5rem' }}>
                          {activity.icon}
                        </div>
                        <div className="flex-grow-1">
                          <div className="d-flex justify-content-between">
                            <div>
                              <strong>{activity.action}</strong>
                              <div className="text-muted small">
                                af {activity.user}
                              </div>
                            </div>
                            <small className="text-muted">{activity.time}</small>
                          </div>
                        </div>
                      </div>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
                <Button variant="link" className="p-0 mt-3">
                  Se al aktivitet →
                </Button>
              </Card.Body>
            </Card>
          )}
        </Col>

        {/* Quick Actions */}
        <Col lg={4}>
          <Card className="border-0 shadow-sm mb-4">
            <Card.Header className="bg-white border-bottom">
              <h5 className="mb-0">Hurtige Handlinger</h5>
            </Card.Header>
            <Card.Body>
              <div className="d-grid gap-2">
                <Link href="/dashboard/cases/new" passHref>
                  <Button 
                    variant="primary"
                    className="w-100"
                  >
                  ➕ Ny Sag
                  </Button>
                </Link>
                <Link href="/dashboard/cases" passHref>
                  <Button 
                    variant="outline-primary"
                    className="w-100"
                  >
                  📄 Upload Plantegning
                  </Button>
                </Link>
                <Link href="/dashboard/cases" passHref>
                  <Button 
                    variant="outline-success"
                    className="w-100"
                  >
                  💰 Opret Tilbud
                  </Button>
                </Link>
                <Link href="/dashboard/inbox" passHref>
                  <Button 
                    variant="outline-info"
                    className="w-100"
                  >
                  📥 Gennemse Inbox ({inboxLoading ? '...' : inboxCount})
                  </Button>
                </Link>
              </div>
            </Card.Body>
          </Card>

          {/* Sample Data Generation or Notifications */}
          {!loading && !hasAnyData ? (
            <Card className="border-0 shadow-sm">
              <Card.Header className="bg-white border-bottom">
                <h5 className="mb-0">Kom i gang</h5>
              </Card.Header>
              <Card.Body>
                <DetailedSampleDataButton onSuccess={fetchDashboardData} />
              </Card.Body>
            </Card>
          ) : inboxLoading ? (
            <LoadingSkeleton height="150px" />
          ) : inboxCount === 0 ? (
            <EmptyInboxCard />
          ) : (
            <Card className="border-0 shadow-sm">
              <Card.Header className="bg-white border-bottom">
                <h5 className="mb-0">Notifikationer</h5>
              </Card.Header>
              <Card.Body>
                {inboxCount > 0 && (
                  <div className="d-flex align-items-center mb-3">
                    <Badge bg="danger" className="me-2">!</Badge>
                    <div>
                      <strong>AI Processing Complete</strong>
                      <div className="text-muted small">
                        {inboxCount} items kræver gennemgang
                      </div>
                    </div>
                  </div>
                )}
                <div className="d-flex align-items-center">
                  <Badge bg="info" className="me-2">i</Badge>
                  <div>
                    <strong>Tilbud udløber snart</strong>
                    <div className="text-muted small">
                      T-2024-012 udløber om 2 dage
                    </div>
                  </div>
                </div>
              </Card.Body>
            </Card>
          )}
        </Col>
      </Row>
    </Container>
  );
}