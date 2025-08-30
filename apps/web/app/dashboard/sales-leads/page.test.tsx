import { render, screen, waitFor, renderWithProviders, setupMockFetch, mockLeads, resetAllMocks, act } from '../../../src/test-utils';
import userEvent from '@testing-library/user-event';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import SalesLeadsPage from './page';
import { mockSession } from '../../../src/test-utils';

// Get mocked functions
const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockUseRouter = useRouter as jest.MockedFunction<typeof useRouter>
const mockUseSearchParams = useSearchParams as jest.MockedFunction<typeof useSearchParams>

// Mock leads response format
interface LeadsResponse {
  leads: typeof mockLeads
  total: number
  page: number
  limit: number
}

describe('SalesLeadsPage', () => {
  const mockPush = jest.fn()
  const mockSearchParamsGet = jest.fn()
  
  beforeEach(() => {
    resetAllMocks();
    
    // Setup mocks for hooks
    mockUseRouter.mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      forward: jest.fn(),
      refresh: jest.fn(),
      prefetch: jest.fn(),
    })
    
    mockUseSearchParams.mockReturnValue({
      get: mockSearchParamsGet,
      getAll: jest.fn(() => []),
      has: jest.fn(() => false),
      keys: jest.fn(() => []),
      values: jest.fn(() => []),
      entries: jest.fn(() => []),
      toString: jest.fn(() => ''),
      [Symbol.iterator]: jest.fn(() => [][Symbol.iterator]()),
    })
    
    // Start with authenticated session
    mockUseSession.mockReturnValue({
      data: mockSession,
      status: 'authenticated',
    })
    
    mockSearchParamsGet.mockReturnValue(null)
    
    // Setup default successful response
    setupMockFetch({ leads: mockLeads, total: 2, page: 1, limit: 10 });
  });

  describe('Component Rendering', () => {
    it('should render page title and header', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sales Leads');
        expect(screen.getByText('Manage your sales leads and pipeline')).toBeInTheDocument();
      });
    });

    it('should render Bootstrap table structure', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        expect(screen.getByRole('table')).toBeInTheDocument();
      });
    });

    it('should render table headers correctly', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Email' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Phone' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Company' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Created' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
      });
    });
  });

  describe('Data Loading', () => {
    it('should show loading spinner initially', () => {
      // Test with loading session status
      mockUseSession.mockReturnValue({
        data: null,
        status: 'loading',
      })
      
      renderWithProviders(<SalesLeadsPage />, { session: null });
      
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.getByText('Loading')).toBeInTheDocument();
    });

    it('should fetch leads from API on mount', async () => {
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith('/api/proxy/leads?page=1&limit=10');
      });
    });

    it('should display leads data in table rows', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
        expect(screen.getByText('john.doe@example.com')).toBeInTheDocument();
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
        
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
        expect(screen.getByText('jane.smith@example.com')).toBeInTheDocument();
        expect(screen.getByText('Tech Solutions')).toBeInTheDocument();
      });
    });

    it('should format phone numbers correctly', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        expect(screen.getByText('+45 12345678')).toBeInTheDocument();
        expect(screen.getByText('+45 87654321')).toBeInTheDocument();
      });
    });

    it('should display status badges with correct styling', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        const newBadge = screen.getByText('New');
        const contactedBadge = screen.getByText('Contacted');
        
        expect(newBadge).toHaveClass('badge');
        expect(contactedBadge).toHaveClass('badge');
      });
    });
  });

  describe('Error Handling', () => {
    it('should display error message when API call fails', async () => {
      // Reset and setup error mock
      resetAllMocks();
      setupMockFetch({ error: 'Network error' }, false, 500);
      
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText(/Error loading leads/)).toBeInTheDocument();
      });
    });

    it('should display error when API returns error response', async () => {
      // Reset and setup error mock
      resetAllMocks();
      setupMockFetch({ error: 'Internal Server Error' }, false, 500);
      
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText(/Error loading leads/)).toBeInTheDocument();
      });
    });
  });

  describe('Responsive Design', () => {
    it('should have responsive table wrapper', async () => {
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        const tableWrapper = screen.getByRole('table').closest('.table-responsive');
        expect(tableWrapper).toBeInTheDocument();
      });
    });

    it('should hide certain columns on small screens', async () => {
      // Mock small screen
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 576
      });
      
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        const phoneColumn = screen.getByRole('columnheader', { name: 'Phone' });
        const companyColumn = screen.getByRole('columnheader', { name: 'Company' });
        
        // These should have responsive classes
        expect(phoneColumn).toHaveClass('d-none', 'd-md-table-cell');
        expect(companyColumn).toHaveClass('d-none', 'd-lg-table-cell');
      });
    });
  });

  describe('Action Buttons', () => {
    it('should render Edit button for each lead', async () => {
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        const editButtons = screen.getAllByLabelText(/Edit lead/);
        expect(editButtons).toHaveLength(2);
      });
    });

    it('should render View button for each lead', async () => {
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        const viewButtons = screen.getAllByLabelText(/View lead details/);
        expect(viewButtons).toHaveLength(2);
      });
    });
  });

  describe('Pagination', () => {
    it('should not show pagination when total items <= limit', async () => {
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      await waitFor(() => {
        expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
      });
    });

    it('should show pagination when total items > limit', async () => {
      // Reset and setup new mock
      resetAllMocks();
      setupMockFetch({ leads: mockLeads, total: 25, page: 1, limit: 10 });
      
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument();
      });
    });
  });

  describe('Date Formatting', () => {
    it('should format created date correctly', async () => {
      await act(async () => {
        renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      });
      
      await waitFor(() => {
        // Should display formatted date (not raw ISO string)
        expect(screen.queryByText('2025-08-15T10:00:00Z')).not.toBeInTheDocument();
        expect(screen.getAllByText(/Aug 15, 2025/)).toHaveLength(2); // Two leads have this date
      });
    });
  });

  describe('Empty State', () => {
    it('should show empty state when no leads exist', async () => {
      // Reset and setup empty state mock
      resetAllMocks();
      setupMockFetch({ leads: [], total: 0, page: 1, limit: 10 });
      
      renderWithProviders(<SalesLeadsPage />, { session: mockSession });
      
      // Wait for loading to complete
      await waitFor(() => {
        expect(screen.queryByText('Loading leads...')).not.toBeInTheDocument();
      });
      
      await waitFor(() => {
        expect(screen.getByText('No leads found')).toBeInTheDocument();
        expect(screen.getByText(/Start by adding your first lead/)).toBeInTheDocument();
      });
    });
  });
});