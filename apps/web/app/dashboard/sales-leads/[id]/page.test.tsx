import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { useParams, useRouter } from 'next/navigation';
import LeadDetailPage from './page';

// Mock dependencies
jest.mock('next-auth/react');
jest.mock('next/navigation');
jest.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string) => key
  })
}));

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>;
const mockUseParams = useParams as jest.MockedFunction<typeof useParams>;
const mockUseRouter = useRouter as jest.MockedFunction<typeof useRouter>;

// Mock fetch globally
global.fetch = jest.fn();

const mockPush = jest.fn();
const mockSession = {
  user: {
    id: 'user1',
    email: 'test@example.com',
    name: 'Test User'
  }
};

const mockLead = {
  id: 'lead1',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
  phone: '+4512345678',
  company: 'Test Company',
  status: 'NEW' as const,
  notes: 'Test notes',
  source: 'Website',
  assignedToId: 'user1',
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-15T12:00:00Z',
  assignedTo: {
    id: 'user1',
    name: 'Test User',
    email: 'test@example.com'
  },
  createdBy: {
    id: 'user1',
    name: 'Test User',
    email: 'test@example.com'
  },
  statusHistory: [
    {
      id: 'history1',
      leadId: 'lead1',
      fromStatus: null,
      toStatus: 'NEW' as const,
      reason: 'Lead created',
      createdAt: '2024-01-15T10:00:00Z',
      changedBy: {
        id: 'user1',
        name: 'Test User',
        email: 'test@example.com'
      }
    }
  ]
};

const mockStatusTransitions = {
  transitions: {
    NEW: ['CONTACTED', 'CLOSED_LOST'],
    CONTACTED: ['QUALIFIED', 'CLOSED_LOST'],
    QUALIFIED: ['PROPOSAL', 'CLOSED_LOST'],
    PROPOSAL: ['NEGOTIATION', 'CLOSED_LOST'],
    NEGOTIATION: ['CLOSED_WON', 'CLOSED_LOST'],
    CLOSED_WON: [],
    CLOSED_LOST: []
  }
};

const mockUsers = [
  {
    id: 'user1',
    name: 'Test User',
    email: 'test@example.com',
    role: 'USER'
  },
  {
    id: 'user2',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'ADMIN'
  }
];

describe('LeadDetailPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    mockUseSession.mockReturnValue({
      data: mockSession,
      status: 'authenticated'
    });
    
    mockUseParams.mockReturnValue({
      id: 'lead1'
    });
    
    mockUseRouter.mockReturnValue({
      push: mockPush,
      back: jest.fn(),
      forward: jest.fn(),
      refresh: jest.fn(),
      replace: jest.fn(),
      prefetch: jest.fn()
    });

    // Setup fetch mocks
    (fetch as jest.MockedFunction<typeof fetch>).mockImplementation((url) => {
      if (url.includes('/api/proxy/leads/lead1')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockLead)
        } as Response);
      }
      
      if (url.includes('/api/proxy/leads/status-transitions')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockStatusTransitions)
        } as Response);
      }
      
      if (url.includes('/api/proxy/users')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockUsers)
        } as Response);
      }
      
      return Promise.reject(new Error('Unknown URL'));
    });
  });

  test('renders lead details correctly', async () => {
    render(<LeadDetailPage />);

    // Wait for loading to complete
    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Check lead information
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
    expect(screen.getByText('+4512345678')).toBeInTheDocument();
    expect(screen.getByText('Test Company')).toBeInTheDocument();
    expect(screen.getByText('Test notes')).toBeInTheDocument();
  });

  test('displays status and assignment information', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Check status badge
    expect(screen.getByText('status_new')).toBeInTheDocument();
    
    // Check assignment
    expect(screen.getByText('Test User')).toBeInTheDocument();
  });

  test('displays status history', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Check status history section
    expect(screen.getByText('Status History')).toBeInTheDocument();
    expect(screen.getByText('Lead created')).toBeInTheDocument();
  });

  test('opens status change modal when change status button is clicked', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Click change status button
    const changeStatusButton = screen.getByText('🔄 Change Status');
    fireEvent.click(changeStatusButton);

    // Check modal is open
    expect(screen.getByText('Change Lead Status')).toBeInTheDocument();
    expect(screen.getByText('New Status')).toBeInTheDocument();
  });

  test('opens user assignment modal when assign user button is clicked', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Click assign user button
    const assignUserButton = screen.getByText('👤 Assign User');
    fireEvent.click(assignUserButton);

    // Check modal is open
    expect(screen.getByText('Assign Lead')).toBeInTheDocument();
    expect(screen.getByText('Assign To')).toBeInTheDocument();
  });

  test('can change lead status with reason', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Open status change modal
    const changeStatusButton = screen.getByText('🔄 Change Status');
    fireEvent.click(changeStatusButton);

    // Select new status
    const statusSelect = screen.getByRole('combobox', { name: /new status/i });
    fireEvent.change(statusSelect, { target: { value: 'CONTACTED' } });

    // Add reason
    const reasonTextarea = screen.getByPlaceholderText('Explain why you\'re changing the status...');
    fireEvent.change(reasonTextarea, { target: { value: 'Customer called back' } });

    // Mock successful status update
    (fetch as jest.MockedFunction<typeof fetch>).mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          lead: { ...mockLead, status: 'CONTACTED' },
          statusHistory: {
            id: 'history2',
            leadId: 'lead1',
            fromStatus: 'NEW',
            toStatus: 'CONTACTED',
            reason: 'Customer called back',
            createdAt: '2024-01-15T14:00:00Z'
          }
        })
      } as Response)
    );

    // Submit status change
    const updateButton = screen.getByText('Update Status');
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/api/proxy/leads/lead1/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          toStatus: 'CONTACTED',
          reason: 'Customer called back'
        })
      });
    });
  });

  test('can assign lead to different user', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Open assign user modal
    const assignUserButton = screen.getByText('👤 Assign User');
    fireEvent.click(assignUserButton);

    // Select different user
    const userSelect = screen.getByRole('combobox', { name: /assign to/i });
    fireEvent.change(userSelect, { target: { value: 'user2' } });

    // Mock successful assignment update
    (fetch as jest.MockedFunction<typeof fetch>).mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          ...mockLead,
          assignedToId: 'user2',
          assignedTo: {
            id: 'user2',
            name: 'Admin User',
            email: 'admin@example.com'
          }
        })
      } as Response)
    );

    // Submit assignment change
    const updateButton = screen.getByText('Update Assignment');
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/api/proxy/leads/lead1', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          assignedToId: 'user2'
        })
      });
    });
  });

  test('navigates to edit page when edit button is clicked', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Click edit button
    const editButton = screen.getByText('✏️ Edit Lead');
    fireEvent.click(editButton);

    expect(mockPush).toHaveBeenCalledWith('/dashboard/sales-leads/lead1/edit');
  });

  test('navigates back to leads list when back button is clicked', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Click back button
    const backButton = screen.getByText('← Back to Sales Leads');
    fireEvent.click(backButton);

    expect(mockPush).toHaveBeenCalledWith('/dashboard/sales-leads');
  });

  test('handles API errors gracefully', async () => {
    // Mock fetch to return error
    (fetch as jest.MockedFunction<typeof fetch>).mockImplementationOnce(() =>
      Promise.resolve({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ error: 'Lead not found' })
      } as Response)
    );

    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.getByText('Lead not found')).toBeInTheDocument();
    });
  });

  test('shows loading state initially', () => {
    render(<LeadDetailPage />);

    expect(screen.getByText('Loading lead details...')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  test('validates status transitions', async () => {
    render(<LeadDetailPage />);

    await waitFor(() => {
      expect(screen.queryByText('Loading lead details...')).not.toBeInTheDocument();
    });

    // Open status change modal
    const changeStatusButton = screen.getByText('🔄 Change Status');
    fireEvent.click(changeStatusButton);

    // Check that only valid transitions are available
    const statusSelect = screen.getByRole('combobox', { name: /new status/i });
    
    // Should have options for valid transitions from NEW: CONTACTED and CLOSED_LOST
    expect(statusSelect).toBeInTheDocument();
    
    // The select should not have options like QUALIFIED which are not valid from NEW
    const options = statusSelect.querySelectorAll('option');
    const optionValues = Array.from(options).map(option => (option as HTMLOptionElement).value);
    
    expect(optionValues).toContain('CONTACTED');
    expect(optionValues).toContain('CLOSED_LOST');
    expect(optionValues).not.toContain('QUALIFIED');
  });
});