'use client';

import { useState } from 'react';
import { Navbar, Nav, Container, Dropdown, Badge, Button } from 'react-bootstrap';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

interface NavigationItem {
  label: string;
  href: string;
  icon?: string;
  badge?: number;
  description?: string;
  category?: 'general' | 'sales' | 'project';
}

interface NavigationSection {
  title: string;
  key: string;
  icon: string;
  items: NavigationItem[];
}

const navigationSections: NavigationSection[] = [
  {
    title: 'Salg & Beregning',
    key: 'sales',
    icon: '💼',
    items: [
      {
        label: 'Leads',
        href: '/dashboard/sales-leads',
        icon: '👥',
        description: 'Sales lead management',
        category: 'sales'
      },
      {
        label: 'Lead Scoring',
        href: '/dashboard/lead-scoring',
        icon: '🎯',
        description: 'AI-powered lead scoring and analytics',
        category: 'sales'
      },
      {
        label: 'Nurturing Kampagner',
        href: '/dashboard/nurturing-campaigns',
        icon: '📧',
        description: 'Automated email nurturing campaigns',
        category: 'sales'
      },
      {
        label: 'Funnel Analytics',
        href: '/dashboard/funnel-analytics',
        icon: '📊',
        description: 'Conversion funnel analysis',
        category: 'sales'
      },
      {
        label: 'Prisberegning',
        href: '/dashboard/estimation',
        icon: '🧮',
        description: 'Estimation and pricing',
        category: 'sales'
      },
      {
        label: 'Tilbud',
        href: '/dashboard/quotes',
        icon: '📄',
        description: 'Quote management',
        category: 'sales'
      }
    ]
  },
  {
    title: 'Projekter',
    key: 'projects',
    icon: '🏗️',
    items: [
      {
        label: 'Aktive Projekter',
        href: '/dashboard/projects',
        icon: '🚧',
        description: 'Active project management',
        category: 'project'
      },
      {
        label: 'Kunde Portal',
        href: '/dashboard/customer-portal',
        icon: '🌐',
        description: 'Customer portal management',
        category: 'project'
      },
      {
        label: 'SUB Gulvkoder',
        href: '/dashboard/floor-codes',
        icon: '🏗️',
        description: 'Floor code estimation',
        category: 'project'
      },
      {
        label: 'Kvalitetssikring',
        href: '/dashboard/qa',
        icon: '✅',
        description: 'Quality assurance',
        category: 'project'
      },
      {
        label: 'Økonomi',
        href: '/dashboard/financial-overview',
        icon: '💰',
        description: 'Project economics',
        category: 'project'
      },
      {
        label: 'Finans Analytics',
        href: '/dashboard/financial-analytics',
        icon: '📈',
        description: 'Comprehensive financial insights',
        category: 'project'
      },
      {
        label: 'Dokumenter',
        href: '/dashboard/documents',
        icon: '📁',
        description: 'Project documents',
        category: 'project'
      },
      {
        label: 'Aftalesedler',
        href: '/dashboard/change-orders',
        icon: '📋',
        description: 'Change orders',
        category: 'project'
      }
    ]
  }
];

// General navigation items that are always visible
const generalItems: NavigationItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: '📊',
    description: 'Overview and metrics',
    category: 'general'
  },
  {
    label: 'Workspace',
    href: '/dashboard/workspace',
    icon: '🗂️',
    description: 'Document workspace',
    category: 'general'
  },
  {
    label: 'Brugere',
    href: '/dashboard/users',
    icon: '👤',
    description: 'User management',
    category: 'general'
  },
  {
    label: 'Kommunikation',
    href: '/dashboard/communications',
    icon: '📧',
    description: 'Customer communications & workflows',
    category: 'general'
  },
  {
    label: 'Annotation System',
    href: '/dashboard/annotation',
    icon: '🏷️',
    description: 'Data labeling and annotation for AI training',
    category: 'general'
  },
  {
    label: 'Diagnostics',
    href: '/dashboard/diagnostics',
    icon: '🔍',
    description: 'System diagnostics and monitoring',
    category: 'general'
  }
];

export function AppNavigation() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const handleSignOut = async () => {
    try {
      // Clear any client-side storage
      if (typeof window !== 'undefined') {
        // Clear session storage
        sessionStorage.clear();
        // Clear any auth-related local storage
        Object.keys(localStorage).forEach(key => {
          if (key.includes('auth') || key.includes('session') || key.includes('token')) {
            localStorage.removeItem(key);
          }
        });
        
        // Manually clear all auth cookies immediately
        const cookiesToClear = [
          'authjs.session-token',
          'authjs.csrf-token', 
          'authjs.callback-url',
          '__Secure-authjs.session-token',
          '__Secure-authjs.csrf-token',
          '__Secure-authjs.callback-url'
        ];
        
        cookiesToClear.forEach(cookieName => {
          document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${window.location.hostname}`;
          document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
        });
      }
      
      // Sign out and redirect to signin page
      await signOut({ 
        callbackUrl: '/auth/signin',
        redirect: true 
      });
    } catch (error) {
      console.error('Sign out error:', error);
      // Force redirect to signin page even on error
      window.location.href = '/auth/signin';
    }
  };

  const isActivePath = (href: string) => {
    if (href === '/dashboard') {
      return pathname === '/dashboard';
    }
    return pathname?.startsWith(href);
  };

  return (
    <Navbar 
      expand="lg" 
      className="navbar-modern shadow-sm"
      style={{ 
        backgroundColor: 'var(--bg-canvas)',
        borderBottom: '1px solid var(--border-default)'
      }}
    >
      <Container fluid className="px-4">
        {/* Brand */}
        <Navbar.Brand 
          as={Link} 
          href="/dashboard"
          className="d-flex align-items-center"
          style={{ color: 'var(--text-primary)', textDecoration: 'none' }}
        >
          <div 
            className="me-3 d-flex align-items-center justify-content-center"
            style={{
              width: '40px',
              height: '40px',
              backgroundColor: 'var(--color-interactive-primary)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--text-inverse)',
              fontSize: '1.25rem',
              fontWeight: 'bold'
            }}
          >
            OL
          </div>
          <div>
            <div className="fw-bold" style={{ fontSize: '1.1rem' }}>
              OL Gulve
            </div>
            <div 
              style={{ 
                fontSize: '0.75rem', 
                color: 'var(--text-secondary)' 
              }}
            >
              Project Manager
            </div>
          </div>
        </Navbar.Brand>

        {/* Toggle for mobile */}
        <Navbar.Toggle 
          aria-controls="main-navigation"
          onClick={() => setIsCollapsed(!isCollapsed)}
        />

        <Navbar.Collapse id="main-navigation">
          {/* Main Navigation */}
          <Nav className="me-auto">
            {/* General Items */}
            {generalItems.map((item) => (
              <Nav.Link
                key={item.href}
                as={Link}
                href={item.href}
                className={`nav-link-modern d-flex align-items-center ${
                  isActivePath(item.href) ? 'active' : ''
                }`}
                style={{
                  padding: 'var(--space-2) var(--space-4)',
                  margin: '0 var(--space-1)',
                  borderRadius: 'var(--radius-base)',
                  color: isActivePath(item.href) 
                    ? 'var(--color-interactive-primary)' 
                    : 'var(--text-secondary)',
                  backgroundColor: isActivePath(item.href) 
                    ? 'var(--color-interactive-secondary)' 
                    : 'transparent',
                  transition: 'all var(--transition-fast)',
                  textDecoration: 'none'
                }}
              >
                <span className="me-2" style={{ fontSize: '1.1rem' }}>
                  {item.icon}
                </span>
                <span className="fw-medium">{item.label}</span>
              </Nav.Link>
            ))}

            {/* Section Divider */}
            <div 
              className="mx-2 d-none d-lg-block" 
              style={{ 
                width: '1px', 
                height: '24px', 
                backgroundColor: 'var(--border-default)',
                alignSelf: 'center'
              }} 
            />

            {/* Navigation Sections */}
            {navigationSections.map((section) => (
              <Dropdown key={section.key} className="d-inline-block">
                <Dropdown.Toggle
                  variant="ghost"
                  className="nav-link-modern d-flex align-items-center border-0 bg-transparent"
                  style={{
                    padding: 'var(--space-2) var(--space-4)',
                    margin: '0 var(--space-1)',
                    borderRadius: 'var(--radius-base)',
                    color: section.items.some(item => isActivePath(item.href))
                      ? 'var(--color-interactive-primary)' 
                      : 'var(--text-secondary)',
                    backgroundColor: section.items.some(item => isActivePath(item.href))
                      ? 'var(--color-interactive-secondary)' 
                      : 'transparent',
                    transition: 'all var(--transition-fast)',
                    textDecoration: 'none'
                  }}
                >
                  <span className="me-2" style={{ fontSize: '1.1rem' }}>
                    {section.icon}
                  </span>
                  <span className="fw-medium">{section.title}</span>
                </Dropdown.Toggle>

                <Dropdown.Menu
                  style={{
                    minWidth: '220px',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: 'var(--shadow-lg)',
                    padding: 'var(--space-2)'
                  }}
                >
                  <div className="px-3 py-2 border-bottom border-light">
                    <div 
                      style={{ 
                        fontSize: '0.75rem', 
                        fontWeight: '600',
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px'
                      }}
                    >
                      {section.title}
                    </div>
                  </div>
                  
                  {section.items.map((item) => (
                    <Dropdown.Item
                      key={item.href}
                      as={Link}
                      href={item.href}
                      className={isActivePath(item.href) ? 'active' : ''}
                      style={{
                        padding: 'var(--space-2) var(--space-3)',
                        borderRadius: 'var(--radius-base)',
                        color: isActivePath(item.href)
                          ? 'var(--color-interactive-primary)'
                          : 'var(--text-secondary)',
                        backgroundColor: isActivePath(item.href)
                          ? 'var(--color-interactive-secondary)'
                          : 'transparent'
                      }}
                    >
                      <div className="d-flex align-items-center">
                        <span className="me-2" style={{ fontSize: '1rem' }}>
                          {item.icon}
                        </span>
                        <div>
                          <div className="fw-medium">{item.label}</div>
                          {item.description && (
                            <div 
                              style={{ 
                                fontSize: '0.75rem',
                                color: 'var(--text-muted)'
                              }}
                            >
                              {item.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </Dropdown.Item>
                  ))}
                </Dropdown.Menu>
              </Dropdown>
            ))}
          </Nav>

          {/* User Menu */}
          <Nav>
            <Dropdown align="end">
              <Dropdown.Toggle
                as={Button}
                variant="ghost"
                className="d-flex align-items-center border-0 bg-transparent"
                style={{
                  padding: 'var(--space-2)',
                  borderRadius: 'var(--radius-base)',
                  color: 'var(--text-secondary)'
                }}
              >
                <div className="d-flex align-items-center">
                  <div
                    className="me-2 d-flex align-items-center justify-content-center"
                    style={{
                      width: '32px',
                      height: '32px',
                      backgroundColor: 'var(--color-interactive-primary)',
                      borderRadius: '50%',
                      color: 'var(--text-inverse)',
                      fontSize: '0.875rem',
                      fontWeight: '600'
                    }}
                  >
                    {session?.user?.name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                  <div className="d-none d-lg-block text-start">
                    <div 
                      style={{ 
                        fontSize: '0.875rem', 
                        fontWeight: '500',
                        color: 'var(--text-primary)'
                      }}
                    >
                      {session?.user?.name || 'User'}
                    </div>
                    <div 
                      style={{ 
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)'
                      }}
                    >
                      {(session?.user as any)?.role || 'User'}
                    </div>
                  </div>
                </div>
              </Dropdown.Toggle>

              <Dropdown.Menu
                style={{
                  minWidth: '200px',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-lg)',
                  boxShadow: 'var(--shadow-lg)',
                  padding: 'var(--space-2)'
                }}
              >
                <div className="px-3 py-2 border-bottom border-light">
                  <div 
                    style={{ 
                      fontSize: '0.875rem', 
                      fontWeight: '500',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {session?.user?.name}
                  </div>
                  <div 
                    style={{ 
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {session?.user?.email}
                  </div>
                </div>
                
                <Dropdown.Item
                  as={Link}
                  href="/dashboard/profile"
                  style={{
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--radius-base)',
                    color: 'var(--text-secondary)'
                  }}
                >
                  👤 Profile Settings
                </Dropdown.Item>
                
                <Dropdown.Item
                  as={Link}
                  href="/dashboard/preferences"
                  style={{
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--radius-base)',
                    color: 'var(--text-secondary)'
                  }}
                >
                  🎛️ Preferences
                </Dropdown.Item>
                
                <Dropdown.Divider />
                
                <Dropdown.Item
                  onClick={handleSignOut}
                  style={{
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--radius-base)',
                    color: 'var(--bs-danger)'
                  }}
                >
                  🚪 Sign Out
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          </Nav>
        </Navbar.Collapse>
      </Container>
    </Navbar>
  );
}