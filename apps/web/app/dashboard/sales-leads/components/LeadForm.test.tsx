import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LeadForm } from './LeadForm';

// Mock fetch for API calls
global.fetch = jest.fn();

const mockOnSuccess = jest.fn();
const mockOnCancel = jest.fn();

// Valid lead data for testing
const validLeadData = {
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+45 12345678',
  company: 'Acme Corp',
  status: 'NEW' as const,
  notes: 'Test notes'
};

// Existing lead data for edit mode
const existingLead = {
  id: 'lead-1',
  firstName: 'Jane',
  lastName: 'Smith',
  email: 'jane.smith@example.com',
  phone: '+45 87654321',
  company: 'Tech Solutions',
  status: 'CONTACTED' as const,
  notes: 'Existing notes',
  createdAt: '2025-08-15T10:00:00Z',
  updatedAt: '2025-08-15T10:00:00Z'
};

describe('LeadForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ ...validLeadData, id: 'new-lead-id' })
    });
  });

  describe('New Lead Form', () => {
    it('should render all form fields', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/company/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();
    });

    it('should have correct default values for new lead', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByLabelText(/status/i)).toHaveValue('NEW'); // default status
      expect(screen.getByLabelText(/first name/i)).toHaveValue('');
      expect(screen.getByLabelText(/last name/i)).toHaveValue('');
      expect(screen.getByLabelText(/email/i)).toHaveValue('');
    });

    it('should render Create Lead button for new lead', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByRole('button', { name: /create lead/i })).toBeInTheDocument();
    });

    it('should render Cancel button', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    });
  });

  describe('Edit Lead Form', () => {
    it('should pre-populate form fields with existing lead data', () => {
      render(
        <LeadForm
          mode="edit"
          initialData={existingLead}
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByLabelText(/first name/i)).toHaveValue('Jane');
      expect(screen.getByLabelText(/last name/i)).toHaveValue('Smith');
      expect(screen.getByLabelText(/email/i)).toHaveValue('jane.smith@example.com');
      expect(screen.getByLabelText(/phone/i)).toHaveValue('+45 87654321');
      expect(screen.getByLabelText(/company/i)).toHaveValue('Tech Solutions');
      expect(screen.getByLabelText(/status/i)).toHaveValue('CONTACTED');
      expect(screen.getByLabelText(/notes/i)).toHaveValue('Existing notes');
    });

    it('should render Update Lead button for edit mode', () => {
      render(
        <LeadForm
          mode="edit"
          initialData={existingLead}
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      expect(screen.getByRole('button', { name: /update lead/i })).toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    it('should require first name', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
      });
    });

    it('should require last name', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/last name is required/i)).toBeInTheDocument();
      });
    });

    it('should require valid email format', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const emailInput = screen.getByLabelText(/email/i);
      await user.type(emailInput, 'invalid-email');

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument();
      });
    });

    it('should validate Danish phone number format', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const phoneInput = screen.getByLabelText(/phone/i);
      await user.type(phoneInput, 'invalid-phone');

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/please enter a valid danish phone number/i)).toBeInTheDocument();
      });
    });

    it('should limit notes to 1000 characters', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Fill required fields first
      await user.type(screen.getByLabelText(/first name/i), 'John');
      await user.type(screen.getByLabelText(/last name/i), 'Doe');
      await user.type(screen.getByLabelText(/email/i), 'john@example.com');

      // Set long notes directly using fireEvent for speed
      const notesInput = screen.getByLabelText(/notes/i);
      const longNotes = 'a'.repeat(1001);
      fireEvent.change(notesInput, { target: { value: longNotes } });

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/notes must be less than 1000 characters/i)).toBeInTheDocument();
      }, { timeout: 3000 });
    });
  });

  describe('Form Submission', () => {
    it('should submit new lead with valid data', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Fill form with valid data
      await user.type(screen.getByLabelText(/first name/i), validLeadData.firstName);
      await user.type(screen.getByLabelText(/last name/i), validLeadData.lastName);
      await user.type(screen.getByLabelText(/email/i), validLeadData.email);
      await user.type(screen.getByLabelText(/phone/i), validLeadData.phone);
      await user.type(screen.getByLabelText(/company/i), validLeadData.company);
      await user.type(screen.getByLabelText(/notes/i), validLeadData.notes);

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith('/api/proxy/leads', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            firstName: validLeadData.firstName,
            lastName: validLeadData.lastName,
            email: validLeadData.email,
            phone: validLeadData.phone,
            company: validLeadData.company,
            notes: validLeadData.notes
          }),
        });
      });

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalled();
      }, { timeout: 2000 });
    });

    it('should update existing lead with valid data', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="edit"
          initialData={existingLead}
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Update first name
      const firstNameInput = screen.getByLabelText(/first name/i);
      await user.clear(firstNameInput);
      await user.type(firstNameInput, 'Updated Name');

      const submitButton = screen.getByRole('button', { name: /update lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(`/api/proxy/leads/${existingLead.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            firstName: 'Updated Name',
            lastName: existingLead.lastName,
            email: existingLead.email,
            phone: existingLead.phone,
            company: existingLead.company,
            notes: existingLead.notes,
            status: existingLead.status
          }),
        });
      });

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalled();
      }, { timeout: 2000 });
    });

    it('should show loading state during submission', async () => {
      const user = userEvent.setup();
      // Mock a delayed response
      (global.fetch as jest.Mock).mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({
          ok: true,
          json: async () => validLeadData
        }), 100))
      );

      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Fill required fields
      await user.type(screen.getByLabelText(/first name/i), validLeadData.firstName);
      await user.type(screen.getByLabelText(/last name/i), validLeadData.lastName);
      await user.type(screen.getByLabelText(/email/i), validLeadData.email);

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      expect(screen.getByText(/saving/i)).toBeInTheDocument();
      expect(submitButton).toBeDisabled();
    });
  });

  describe('Error Handling', () => {
    it('should display API error messages', async () => {
      const user = userEvent.setup();
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: 'Validation Error',
          details: 'Email already exists'
        })
      });

      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Fill required fields
      await user.type(screen.getByLabelText(/first name/i), validLeadData.firstName);
      await user.type(screen.getByLabelText(/last name/i), validLeadData.lastName);
      await user.type(screen.getByLabelText(/email/i), validLeadData.email);

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/email already exists/i)).toBeInTheDocument();
      });
    });

    it('should handle network errors', async () => {
      const user = userEvent.setup();
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Network error'));

      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // Fill required fields
      await user.type(screen.getByLabelText(/first name/i), validLeadData.firstName);
      await user.type(screen.getByLabelText(/last name/i), validLeadData.lastName);
      await user.type(screen.getByLabelText(/email/i), validLeadData.email);

      const submitButton = screen.getByRole('button', { name: /create lead/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/network error/i)).toBeInTheDocument();
      }, { timeout: 5000 });
    });
  });

  describe('Cancel Functionality', () => {
    it('should call onCancel when cancel button is clicked', async () => {
      const user = userEvent.setup();
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      await user.click(cancelButton);

      expect(mockOnCancel).toHaveBeenCalled();
    });
  });

  describe('Status Field', () => {
    it('should render all status options', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const statusSelect = screen.getByLabelText(/status/i);
      expect(statusSelect).toBeInTheDocument();

      // Check for key status options
      expect(screen.getByRole('option', { name: /new/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /contacted/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /qualified/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /closed won/i })).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper form labels and ARIA attributes', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      // All form controls should have labels
      expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/company/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();
    });

    it('should mark required fields appropriately', () => {
      render(
        <LeadForm
          mode="create"
          onSuccess={mockOnSuccess}
          onCancel={mockOnCancel}
        />
      );

      const firstNameInput = screen.getByLabelText(/first name/i);
      const lastNameInput = screen.getByLabelText(/last name/i);
      const emailInput = screen.getByLabelText(/email/i);

      expect(firstNameInput).toBeRequired();
      expect(lastNameInput).toBeRequired();
      expect(emailInput).toBeRequired();
    });
  });
});