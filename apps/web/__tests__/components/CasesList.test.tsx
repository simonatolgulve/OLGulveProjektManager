import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { jest } from '@jest/globals';
import { CasesList } from '@/components/cases/CasesList';

// Mock API calls
const mockFetch = jest.fn();
global.fetch = mockFetch;

// Mock data
const mockSalesCases = [
  {
    id: '1',
    title: 'Kitchen Renovation - Apartment 2B',
    description: 'Complete kitchen flooring renovation for luxury apartment',
    status: 'ACTIVE',
    value: 85000,
    probability: 0.8,
    expectedCloseDate: '2024-12-15T00:00:00.000Z',
    createdAt: '2024-08-15T10:00:00.000Z',
    updatedAt: '2024-08-20T14:30:00.000Z',
    lead: {
      id: 'lead-1',
      firstName: 'John',
      lastName: 'Smith',
      email: 'john.smith@example.com',
      company: 'Smith Properties'
    },
    assignedUser: {
      id: 'user-1',
      firstName: 'Marie',
      lastName: 'Nielsen',
      email: 'marie@olgulve.dk'
    }
  },
  {
    id: '2', 
    title: 'Office Space Flooring',
    description: 'Premium flooring installation for corporate office',
    status: 'NEGOTIATION',
    value: 125000,
    probability: 0.6,
    expectedCloseDate: '2024-11-30T00:00:00.000Z',
    createdAt: '2024-07-20T09:00:00.000Z',
    updatedAt: '2024-08-22T11:45:00.000Z',
    lead: {
      id: 'lead-2',
      firstName: 'Anna',
      lastName: 'Hansen',
      email: 'anna@corporate.dk',
      company: 'Corporate Solutions'
    },
    assignedUser: {
      id: 'user-2',
      firstName: 'Lars',
      lastName: 'Andersen',
      email: 'lars@olgulve.dk'
    }
  },
  {
    id: '3',
    title: 'Hotel Lobby Renovation',
    description: 'Luxury marble flooring for hotel entrance',
    status: 'WON',
    value: 200000,
    probability: 1.0,
    expectedCloseDate: '2024-09-01T00:00:00.000Z',
    createdAt: '2024-06-10T08:00:00.000Z',
    updatedAt: '2024-08-25T16:00:00.000Z',
    lead: {
      id: 'lead-3',
      firstName: 'Thomas',
      lastName: 'Petersen',
      email: 'thomas@grandhotel.dk',
      company: 'Grand Hotel Copenhagen'
    },
    assignedUser: {
      id: 'user-1',
      firstName: 'Marie',
      lastName: 'Nielsen',
      email: 'marie@olgulve.dk'
    }
  }
];

const mockEmptyResponse = {
  success: true,
  data: [],
  pagination: {
    total: 0,
    page: 1,
    limit: 20,
    pages: 0
  }
};

const mockSuccessResponse = {
  success: true,
  data: mockSalesCases,
  pagination: {
    total: 3,
    page: 1,
    limit: 20,
    pages: 1
  }
};

describe('CasesList Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    // Default successful response
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockSuccessResponse)
    });
  });

  describe('Loading State', () => {
    it('should show loading indicator while fetching data', async () => {
      // Make fetch hang to test loading state
      mockFetch.mockImplementation(() => new Promise(() => {}));

      render(<CasesList />);

      expect(screen.getByText('Loading')).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });
  });

  describe('Data Display', () => {
    it('should render sales cases correctly', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      // Check all cases are displayed
      expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      expect(screen.getByText('Office Space Flooring')).toBeInTheDocument();
      expect(screen.getByText('Hotel Lobby Renovation')).toBeInTheDocument();

      // Check company information
      expect(screen.getByText('Smith Properties')).toBeInTheDocument();
      expect(screen.getByText('Corporate Solutions')).toBeInTheDocument();
      expect(screen.getByText('Grand Hotel Copenhagen')).toBeInTheDocument();

      // Check status badges
      expect(screen.getByText('Active')).toBeInTheDocument();
      expect(screen.getByText('Negotiation')).toBeInTheDocument();
      expect(screen.getByText('Won')).toBeInTheDocument();
    });

    it('should display case values correctly formatted', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('85.000 DKK')).toBeInTheDocument();
      });

      expect(screen.getByText('85.000 DKK')).toBeInTheDocument();
      expect(screen.getByText('125.000 DKK')).toBeInTheDocument();
      expect(screen.getByText('200.000 DKK')).toBeInTheDocument();
    });

    it('should display probability as percentage', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('80%')).toBeInTheDocument();
      });

      expect(screen.getByText('80%')).toBeInTheDocument();
      expect(screen.getByText('60%')).toBeInTheDocument();
      expect(screen.getByText('100%')).toBeInTheDocument();
    });

    it('should show assigned users', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Marie Nielsen')).toBeInTheDocument();
      });

      expect(screen.getByText('Marie Nielsen')).toBeInTheDocument();
      expect(screen.getByText('Lars Andersen')).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('should show empty state when no cases exist', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockEmptyResponse)
      });

      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText(/no sales cases found/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/start by creating your first sales case/i)).toBeInTheDocument();
      expect(screen.getByText(/Create Sales Case/i)).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle API errors gracefully', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: 'Internal server error' })
      });

      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText(/error loading sales cases/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
      expect(screen.getByText(/try again/i)).toBeInTheDocument();
    });

    it('should show retry button on error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: 'Internal server error' })
      });

      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText(/try again/i)).toBeInTheDocument();
      });

      const retryButton = screen.getByText(/try again/i);
      
      // Mock successful retry
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockSuccessResponse)
      });

      fireEvent.click(retryButton);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });
    });
  });

  describe('Filtering', () => {
    it('should filter cases by status', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      const statusFilter = screen.getByLabelText(/filter by status/i);
      fireEvent.change(statusFilter, { target: { value: 'WON' } });

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/sales-cases?status=WON'),
          expect.any(Object)
        );
      });
    });

    it('should search cases by title', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search sales cases/i);
      fireEvent.change(searchInput, { target: { value: 'kitchen' } });

      // Debounced search should trigger after delay
      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/sales-cases?search=kitchen'),
          expect.any(Object)
        );
      }, { timeout: 1000 });
    });
  });

  describe('Actions', () => {
    it('should show action buttons for each case', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      // Should have View, Edit, and Delete buttons for each case
      const viewButtons = screen.getAllByLabelText(/view case/i);
      const editButtons = screen.getAllByLabelText(/edit case/i);

      expect(viewButtons).toHaveLength(3);
      expect(editButtons).toHaveLength(3);
    });

    it('should handle case deletion', async () => {
      window.confirm = jest.fn(() => true);

      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      const deleteButtons = screen.getAllByLabelText(/delete case/i);
      
      // Mock successful deletion
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true })
      });

      fireEvent.click(deleteButtons[0]);

      await waitFor(() => {
        expect(window.confirm).toHaveBeenCalledWith(
          expect.stringContaining('Are you sure you want to delete')
        );
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/proxy/sales-cases/1'),
        expect.objectContaining({
          method: 'DELETE'
        })
      );
    });

    it('should handle case status updates', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      const statusDropdowns = screen.getAllByLabelText(/change status/i);
      
      // Mock successful status update
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ 
          success: true,
          data: { ...mockSalesCases[0], status: 'WON' }
        })
      });

      fireEvent.change(statusDropdowns[0], { target: { value: 'WON' } });

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/sales-cases/1'),
          expect.objectContaining({
            method: 'PUT',
            body: JSON.stringify({ status: 'WON' })
          })
        );
      });
    });
  });

  describe('Pagination', () => {
    it('should handle pagination when there are multiple pages', async () => {
      const paginatedResponse = {
        ...mockSuccessResponse,
        pagination: {
          total: 50,
          page: 1,
          limit: 20,
          pages: 3
        }
      };

      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(paginatedResponse)
      });

      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
      });

      const nextButton = screen.getByLabelText(/next page/i);
      fireEvent.click(nextButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/sales-cases?page=2'),
          expect.any(Object)
        );
      });
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels and roles', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByRole('table')).toBeInTheDocument();
      });

      expect(screen.getByRole('table')).toHaveAccessibleName(/sales cases/i);
      expect(screen.getByRole('columnheader', { name: /title/i })).toBeInTheDocument();
      expect(screen.getByRole('columnheader', { name: /company/i })).toBeInTheDocument();
      expect(screen.getByRole('columnheader', { name: /status/i })).toBeInTheDocument();
      expect(screen.getByRole('columnheader', { name: /value/i })).toBeInTheDocument();
      expect(screen.getByRole('columnheader', { name: /probability/i })).toBeInTheDocument();
    });

    it('should support keyboard navigation', async () => {
      render(<CasesList />);

      await waitFor(() => {
        expect(screen.getByText('Kitchen Renovation - Apartment 2B')).toBeInTheDocument();
      });

      const firstRowLink = screen.getByRole('link', { name: /kitchen renovation/i });
      expect(firstRowLink).toHaveAttribute('tabindex', '0');
      
      firstRowLink.focus();
      expect(document.activeElement).toBe(firstRowLink);
    });
  });
});