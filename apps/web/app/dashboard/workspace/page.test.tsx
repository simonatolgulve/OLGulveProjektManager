import { render, screen } from '@testing-library/react';
import WorkspacePage from './page';

// Mock next/navigation
jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
}));

// Mock next-auth
jest.mock('next-auth/react', () => ({
  useSession: () => ({
    data: {
      user: {
        email: 'test@example.com',
        name: 'Test User',
        role: 'admin'
      }
    },
    status: 'authenticated'
  })
}));

describe('WorkspacePage', () => {
  describe('Layout Structure', () => {
    it('should render workspace layout container', () => {
      render(<WorkspacePage />);
      
      const workspaceContainer = screen.getByTestId('workspace-container');
      expect(workspaceContainer).toBeInTheDocument();
      expect(workspaceContainer).toHaveClass('container-fluid');
    });

    it('should render navigation sidebar', () => {
      render(<WorkspacePage />);
      
      const navigation = screen.getByTestId('workspace-navigation');
      expect(navigation).toBeInTheDocument();
      expect(navigation).toHaveClass('col-md-3', 'col-lg-2');
    });

    it('should render main content area', () => {
      render(<WorkspacePage />);
      
      const mainContent = screen.getByTestId('workspace-main-content');
      expect(mainContent).toBeInTheDocument();
      expect(mainContent).toHaveClass('col-md-9', 'col-lg-10');
    });
  });

  describe('Navigation Elements', () => {
    it('should render workspace navigation menu', () => {
      render(<WorkspacePage />);
      
      expect(screen.getByText('Project Workspace')).toBeInTheDocument();
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Projects')).toBeInTheDocument();
      expect(screen.getByText('Tools')).toBeInTheDocument();
    });

    it('should render navigation links with correct attributes', () => {
      render(<WorkspacePage />);
      
      const dashboardLink = screen.getByRole('link', { name: /dashboard/i });
      expect(dashboardLink).toHaveAttribute('href', '/dashboard');
      
      const projectsLink = screen.getByRole('link', { name: /projects/i });
      expect(projectsLink).toHaveAttribute('href', '/dashboard/projects');
      
      const toolsLink = screen.getByRole('link', { name: /tools/i });
      expect(toolsLink).toHaveAttribute('href', '/dashboard/tools');
    });
  });

  describe('Contextual Sections', () => {
    it('should render project overview section', () => {
      render(<WorkspacePage />);
      
      const projectOverview = screen.getByTestId('project-overview-section');
      expect(projectOverview).toBeInTheDocument();
      expect(screen.getByText('Project Overview')).toBeInTheDocument();
    });

    it('should render quick actions section', () => {
      render(<WorkspacePage />);
      
      const quickActions = screen.getByTestId('quick-actions-section');
      expect(quickActions).toBeInTheDocument();
      expect(screen.getByText('Quick Actions')).toBeInTheDocument();
    });

    it('should render recent activity section', () => {
      render(<WorkspacePage />);
      
      const recentActivity = screen.getByTestId('recent-activity-section');
      expect(recentActivity).toBeInTheDocument();
      expect(screen.getByText('Recent Activity')).toBeInTheDocument();
    });
  });

  describe('Responsive Panels', () => {
    it('should render collapsible panels with proper Bootstrap classes', () => {
      render(<WorkspacePage />);
      
      const overviewPanel = screen.getByTestId('project-overview-section');
      const actionsPanel = screen.getByTestId('quick-actions-section');
      const activityPanel = screen.getByTestId('recent-activity-section');
      
      const panels = [overviewPanel, actionsPanel, activityPanel];
      expect(panels.length).toBeGreaterThan(0);
      
      panels.forEach(panel => {
        expect(panel).toHaveClass('card');
      });
    });

    it('should have responsive navigation that collapses on small screens', () => {
      render(<WorkspacePage />);
      
      const navigation = screen.getByTestId('workspace-navigation');
      expect(navigation).toHaveClass('d-none', 'd-md-block');
    });

    it('should render mobile menu toggle for small screens', () => {
      render(<WorkspacePage />);
      
      const mobileToggle = screen.getByTestId('mobile-menu-toggle');
      expect(mobileToggle).toBeInTheDocument();
      expect(mobileToggle).toHaveClass('d-md-none');
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels for navigation', () => {
      render(<WorkspacePage />);
      
      const navigation = screen.getByTestId('workspace-navigation');
      expect(navigation).toHaveAttribute('aria-label', 'Workspace navigation');
    });

    it('should have proper heading hierarchy', () => {
      render(<WorkspacePage />);
      
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Project Workspace');
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3); // Overview, Actions, Activity
    });

    it('should have skip navigation link', () => {
      render(<WorkspacePage />);
      
      const skipLink = screen.getByText('Skip to main content');
      expect(skipLink).toBeInTheDocument();
      expect(skipLink).toHaveAttribute('href', '#main-content');
    });
  });

  describe('Bootstrap Grid System', () => {
    it('should use proper Bootstrap responsive grid classes', () => {
      render(<WorkspacePage />);
      
      const row = screen.getByTestId('workspace-row');
      expect(row).toHaveClass('row');
      
      const navigation = screen.getByTestId('workspace-navigation');
      expect(navigation).toHaveClass('col-md-3', 'col-lg-2');
      
      const mainContent = screen.getByTestId('workspace-main-content');
      expect(mainContent).toHaveClass('col-md-9', 'col-lg-10');
    });
  });
});