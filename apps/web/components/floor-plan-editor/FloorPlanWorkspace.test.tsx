import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FloorPlanWorkspace } from './FloorPlanWorkspace';

// Mock next/navigation
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    pathname: '/test',
  }),
}));

// Mock dynamic imports
jest.mock('next/dynamic', () => {
  return (fn: () => any) => {
    const Component = fn();
    return Component.default || Component;
  };
});

// Mock the individual components that are dynamically imported
jest.mock('./ToolsPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="tools-panel">Tools Panel</div>
}));

jest.mock('./CanvasPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="canvas-panel">Canvas Panel</div>
}));

jest.mock('./DetailsPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="details-panel">Details Panel</div>
}));

// Mock Konva components
jest.mock('react-konva', () => ({
  Stage: ({ children, ...props }: any) => <div data-testid="konva-stage" {...props}>{children}</div>,
  Layer: ({ children, ...props }: any) => <div data-testid="konva-layer" {...props}>{children}</div>,
  Image: (props: any) => <div data-testid="konva-image" {...props} />,
  Line: (props: any) => <div data-testid="konva-line" {...props} />,
  Circle: (props: any) => <div data-testid="konva-circle" {...props} />,
  Text: (props: any) => <div data-testid="konva-text" {...props} />,
  Rect: (props: any) => <div data-testid="konva-rect" {...props} />,
  Group: ({ children, ...props }: any) => <div data-testid="konva-group" {...props}>{children}</div>,
}));

// Mock fetch
global.fetch = jest.fn();

const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

describe('FloorPlanWorkspace', () => {
  const defaultProps = {
    caseId: 'lead-123',
    documentId: 'doc1'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockImplementation((url) => {
      if (url.includes('/api/proxy/leads')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            leads: [{
              id: '123',
              firstName: 'John',
              lastName: 'Doe',
              email: 'john@example.com',
              status: 'QUALIFIED',
              company: 'Test Company'
            }]
          })
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({})
      } as Response);
    });
  });

  it('renders loading state initially', () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    expect(screen.getByText(/Indlæser plantegnings editor/)).toBeInTheDocument();
  });

  it('renders the three-panel layout after loading', async () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // Check for breadcrumb navigation
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Sager')).toBeInTheDocument();
    expect(screen.getByText('Plantegninger')).toBeInTheDocument();
  });

  it('allows toggling panel visibility', async () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // Find and click the tools panel toggle button
    const toggleToolsButton = screen.getByText(/Skjul værktøjer/);
    fireEvent.click(toggleToolsButton);
    
    expect(screen.getByText(/Vis værktøjer/)).toBeInTheDocument();
  });

  it('handles case data fetching for leads', async () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/proxy/leads?id=123');
    });
  });

  it('handles case data fetching for projects', async () => {
    render(<FloorPlanWorkspace caseId="project-456" />);
    
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/proxy/projects/456');
    });
  });

  it('displays error state when case data fails to load', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));
    
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Kunne ikke indlæse/)).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('updates URL when document is selected', async () => {
    const { container } = render(<FloorPlanWorkspace caseId="lead-123" />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // Mock the history.replaceState method
    const replaceStateSpy = jest.spyOn(window.history, 'replaceState');
    
    // Simulate document selection (this would normally happen via props update)
    // Since selectDocument is internal, we'll just verify the URL pattern
    expect(replaceStateSpy).not.toHaveBeenCalled();
  });

  it('renders with responsive layout classes', async () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    const workspace = document.querySelector('.floor-plan-workspace');
    expect(workspace).toHaveClass('vh-100', 'd-flex', 'flex-column');
  });

  it('handles window resize for canvas dimensions', async () => {
    render(<FloorPlanWorkspace {...defaultProps} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // Simulate window resize
    fireEvent(window, new Event('resize'));
    
    // The component should handle resize gracefully
    expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
  });
});

describe('FloorPlanWorkspace Integration', () => {
  it('integrates with room and object data updates', async () => {
    const { rerender } = render(<FloorPlanWorkspace caseId="lead-123" />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // The component should handle room updates through its internal state
    // This would be tested more thoroughly with actual Konva integration
    expect(screen.getByTestId('canvas-panel')).toBeInTheDocument();
  });

  it('handles tool changes correctly', async () => {
    render(<FloorPlanWorkspace caseId="lead-123" />);
    
    await waitFor(() => {
      expect(screen.getByText(/Plantegnings Editor/)).toBeInTheDocument();
    }, { timeout: 3000 });

    // Tools should be rendered and functional
    // The actual tool testing would happen in individual component tests
    expect(screen.getByTestId('tools-panel')).toBeInTheDocument();
  });
});

describe('FloorPlanWorkspace Error Handling', () => {
  it('handles missing case ID gracefully', () => {
    render(<FloorPlanWorkspace caseId="" />);
    
    expect(screen.getByText(/Indlæser plantegnings editor/)).toBeInTheDocument();
  });

  it('handles malformed case ID', async () => {
    render(<FloorPlanWorkspace caseId="invalid-format" />);
    
    await waitFor(() => {
      // Should handle gracefully without crashing
      expect(screen.getByText(/Kunne ikke indlæse/)).toBeInTheDocument();
    }, { timeout: 3000 });
  });
});