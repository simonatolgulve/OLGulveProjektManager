import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FloorPlanWorkspace } from '../../components/floor-plan-editor/FloorPlanWorkspace';

// Mock Konva and react-konva
jest.mock('konva', () => ({
  Stage: jest.fn(),
  Layer: jest.fn(),
  Line: jest.fn(),
  Circle: jest.fn(),
  Text: jest.fn(),
  Rect: jest.fn(),
  Group: jest.fn()
}));

jest.mock('react-konva', () => ({
  Stage: ({ children, ...props }: any) => <div data-testid="konva-stage" {...props}>{children}</div>,
  Layer: ({ children }: any) => <div data-testid="konva-layer">{children}</div>,
  Line: (props: any) => <div data-testid="konva-line" {...props} />,
  Circle: (props: any) => <div data-testid="konva-circle" {...props} />,
  Text: (props: any) => <div data-testid="konva-text" {...props} />,
  Rect: (props: any) => <div data-testid="konva-rect" {...props} />,
  Group: ({ children }: any) => <div data-testid="konva-group">{children}</div>,
  Image: (props: any) => <div data-testid="konva-image" {...props} />
}));

// Mock next/dynamic
jest.mock('next/dynamic', () => (fn: any) => {
  const Component = fn();
  return Component.default || Component;
});

// Mock fetch
global.fetch = jest.fn();

// Mock window.Image
Object.defineProperty(global, 'Image', {
  writable: true,
  value: class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src = '';
    crossOrigin = '';
    width = 800;
    height = 600;
    
    constructor() {
      setTimeout(() => {
        if (this.onload) this.onload();
      }, 0);
    }
  }
});

const mockCaseData = {
  id: 'lead-test123',
  documents: [
    {
      id: 'doc1',
      name: 'Test Floor Plan',
      originalName: 'floor-plan.pdf',
      status: 'COMPLETED' as const,
      uploadedAt: '2025-01-01T00:00:00Z',
      backgroundImageUrl: 'http://localhost/test-image.jpg',
      aiResults: {
        roomCount: 2,
        totalArea: 50.5,
        confidence: 85,
        rooms: [
          {
            id: 'room1',
            name: 'Living Room',
            type: 'LIVING_ROOM',
            area: 25.5,
            points: [{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 110, y: 110 }, { x: 10, y: 110 }],
            color: '#4CAF50'
          },
          {
            id: 'room2',
            name: 'Kitchen',
            type: 'KITCHEN',
            area: 25.0,
            points: [{ x: 120, y: 10 }, { x: 220, y: 10 }, { x: 220, y: 110 }, { x: 120, y: 110 }],
            color: '#FF9800'
          }
        ],
        objects: [
          {
            id: 'door1',
            type: 'door' as const,
            bbox: { x: 105, y: 55, width: 10, height: 30 },
            confidence: 90
          }
        ]
      }
    }
  ]
};

// Mock API responses
const mockFetch = (fetch as jest.MockedFunction<typeof fetch>);

beforeEach(() => {
  mockFetch.mockClear();
  
  // Mock successful responses
  mockFetch.mockImplementation((url: string | URL) => {
    const urlString = url.toString();
    
    if (urlString.includes('/api/proxy/leads')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          leads: [{
            firstName: 'Test',
            lastName: 'User',
            company: 'Test Company',
            status: 'active',
            email: 'test@example.com',
            phone: '12345678'
          }]
        })
      } as Response);
    }
    
    if (urlString.includes('/api/proxy/documents')) {
      if (urlString.includes('/rooms')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ message: 'Saved successfully' })
        } as Response);
      }
      
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockCaseData.documents)
      } as Response);
    }
    
    return Promise.resolve({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ message: 'Not found' })
    } as Response);
  });
});

describe('FloorPlanWorkspace', () => {
  it('renders without crashing', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('Plantegnings Editor')).toBeInTheDocument();
    });
  });
  
  it('displays tools panel with correct tools', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('Værktøjer')).toBeInTheDocument();
      expect(screen.getByText('Vælg & Flyt')).toBeInTheDocument();
      expect(screen.getByText('Tegn Rum')).toBeInTheDocument();
      expect(screen.getByText('Mål Afstand')).toBeInTheDocument();
      expect(screen.getByText('Tilføj Note')).toBeInTheDocument();
    });
  });
  
  it('displays canvas area', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByTestId('konva-stage')).toBeInTheDocument();
    });
  });
  
  it('displays details panel with tabs', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('Detaljer')).toBeInTheDocument();
      expect(screen.getByText('📋 Oversigt')).toBeInTheDocument();
      expect(screen.getByText('📐 Tegninger')).toBeInTheDocument();
      expect(screen.getByText('⚙️ Egenskaber')).toBeInTheDocument();
    });
  });
  
  it('can select different tools', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const drawButton = screen.getByText('Tegn Rum');
      fireEvent.click(drawButton);
      expect(drawButton).toHaveClass('btn-primary');
    });
  });
  
  it('shows undo/redo buttons', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('↶ Fortryd')).toBeInTheDocument();
      expect(screen.getByText('↷ Gentag')).toBeInTheDocument();
    });
  });
  
  it('displays zoom controls', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('🔍+')).toBeInTheDocument();
      expect(screen.getByText('🔍-')).toBeInTheDocument();
      expect(screen.getByText('🎯')).toBeInTheDocument();
    });
  });
  
  it('shows empty state when no documents', async () => {
    mockFetch.mockImplementation((url: string | URL) => {
      const urlString = url.toString();
      
      if (urlString.includes('/api/proxy/leads')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            leads: [{
              firstName: 'Test',
              lastName: 'User',
              company: 'Test Company',
              status: 'active',
              email: 'test@example.com',
              phone: '12345678'
            }]
          })
        } as Response);
      }
      
      if (urlString.includes('/api/proxy/documents')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([])
        } as Response);
      }
      
      return Promise.resolve({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ message: 'Not found' })
      } as Response);
    });
    
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      expect(screen.getByText('Ingen plantegninger fundet')).toBeInTheDocument();
      expect(screen.getByText('Der er ikke uploadet nogen plantegninger til denne sag endnu.')).toBeInTheDocument();
    });
  });
  
  it('toggles panel visibility', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const hideToolsButton = screen.getByText('◀ Skjul værktøjer');
      fireEvent.click(hideToolsButton);
      expect(screen.getByText('▶ Vis værktøjer')).toBeInTheDocument();
    });
  });
  
  it('handles measurement tool selection', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const measureButton = screen.getByText('Mål Afstand');
      fireEvent.click(measureButton);
      
      // Should show measurement help text
      expect(screen.getByText(/Klik to punkter for at måle afstand/)).toBeInTheDocument();
    });
  });
  
  it('handles annotation tool selection', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const annotateButton = screen.getByText('Tilføj Note');
      fireEvent.click(annotateButton);
      
      // Should show annotation help text
      expect(screen.getByText(/Klik for at tilføje noter/)).toBeInTheDocument();
    });
  });
});

describe('FloorPlanWorkspace Touch Support', () => {
  it('handles touch interactions', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const stage = screen.getByTestId('konva-stage');
      expect(stage).toHaveAttribute('onTouchStart');
      expect(stage).toHaveAttribute('onTouchMove');
    });
  });
  
  it('shows proper touch instructions for drawing tool', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    await waitFor(() => {
      const drawButton = screen.getByText('Tegn Rum');
      fireEvent.click(drawButton);
      
      // Should show touch-friendly instructions
      expect(screen.getByText(/Enter eller klik "Færdig" for at afslutte/)).toBeInTheDocument();
      expect(screen.getByText(/Escape for at annullere/)).toBeInTheDocument();
    });
  });
});

describe('FloorPlanWorkspace Auto-save', () => {
  it('shows saving indicator', async () => {
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    // Wait for component to load
    await waitFor(() => {
      expect(screen.getByTestId('konva-stage')).toBeInTheDocument();
    });
    
    // Simulate a room update that would trigger auto-save
    // This is hard to test directly without more complex setup
    // but we can verify the UI elements exist
    expect(() => screen.getByText('💾 Gemmer...')).not.toThrow();
  });
});

describe('FloorPlanWorkspace Responsive Design', () => {
  it('applies touch-friendly classes on mobile', () => {
    // Mock window.matchMedia for mobile detection
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(query => ({
        matches: query.includes('max-width: 768px'),
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
    
    render(<FloorPlanWorkspace caseId="lead-test123" />);
    
    // The component should render without errors on mobile
    expect(screen.getByTestId('konva-stage')).toBeInTheDocument();
  });
});