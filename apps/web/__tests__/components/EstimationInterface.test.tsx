import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jest } from '@jest/globals';
import { EstimationInterface } from '@/components/estimation/EstimationInterface';

// Mock API calls
const mockFetch = jest.fn();
global.fetch = mockFetch;

// Mock data
const mockProject = {
  id: 'project-1',
  name: 'Luxury Apartment Renovation',
  status: 'PLANNING',
  rooms: [
    {
      id: 'room-1',
      name: 'Living Room',
      area: 35.5,
      roomType: 'LIVING_ROOM',
      floorType: 'HARDWOOD'
    },
    {
      id: 'room-2', 
      name: 'Kitchen',
      area: 18.2,
      roomType: 'KITCHEN',
      floorType: 'TILE'
    },
    {
      id: 'room-3',
      name: 'Bedroom 1',
      area: 25.0,
      roomType: 'BEDROOM',
      floorType: 'LAMINATE'
    }
  ]
};

const mockEstimationTemplates = [
  {
    id: 'template-1',
    name: 'Premium Hardwood Installation',
    category: 'FLOORING',
    unit: 'm2',
    basePrice: 850,
    laborCost: 200,
    materialCost: 650,
    description: 'Premium oak hardwood with professional installation',
    isActive: true
  },
  {
    id: 'template-2',
    name: 'Ceramic Tile Installation', 
    category: 'FLOORING',
    unit: 'm2',
    basePrice: 420,
    laborCost: 150,
    materialCost: 270,
    description: 'High-quality ceramic tile with waterproof installation',
    isActive: true
  },
  {
    id: 'template-3',
    name: 'Premium Laminate Flooring',
    category: 'FLOORING', 
    unit: 'm2',
    basePrice: 320,
    laborCost: 80,
    materialCost: 240,
    description: 'Water-resistant laminate with click installation',
    isActive: true
  }
];

const mockEstimate = {
  id: 'estimate-1',
  projectId: 'project-1',
  totalAmount: 89650,
  taxAmount: 17930,
  finalAmount: 107580,
  status: 'DRAFT',
  items: [
    {
      id: 'item-1',
      roomId: 'room-1',
      templateId: 'template-1',
      quantity: 35.5,
      unitPrice: 850,
      totalPrice: 30175,
      description: 'Premium Hardwood Installation for Living Room'
    },
    {
      id: 'item-2',
      roomId: 'room-2', 
      templateId: 'template-2',
      quantity: 18.2,
      unitPrice: 420,
      totalPrice: 7644,
      description: 'Ceramic Tile Installation for Kitchen'
    }
  ],
  createdAt: '2024-08-23T10:00:00.000Z',
  updatedAt: '2024-08-23T14:30:00.000Z'
};

describe('EstimationInterface Component', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup default API responses
    mockFetch.mockImplementation((url: string) => {
      if (url.includes('/projects/')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockProject })
        });
      }
      
      if (url.includes('/estimation-templates')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockEstimationTemplates })
        });
      }
      
      if (url.includes('/estimates')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockEstimate })
        });
      }
      
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, data: {} })
      });
    });
  });

  describe('Initial Loading', () => {
    it('should show loading state while fetching data', async () => {
      // Make fetch hang to test loading state
      mockFetch.mockImplementation(() => new Promise(() => {}));

      render(<EstimationInterface projectId="project-1" />);

      expect(screen.getByText(/loading estimation data/i)).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });

    it('should load project data and templates on mount', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Luxury Apartment Renovation')).toBeInTheDocument();
      });

      // Check if project rooms are displayed
      expect(screen.getByText('Living Room')).toBeInTheDocument();
      expect(screen.getByText('Kitchen')).toBeInTheDocument();
      expect(screen.getByText('Bedroom 1')).toBeInTheDocument();

      // Check if room areas are displayed
      expect(screen.getByText('35.5 m²')).toBeInTheDocument();
      expect(screen.getByText('18.2 m²')).toBeInTheDocument();
      expect(screen.getByText('25.0 m²')).toBeInTheDocument();
    });
  });

  describe('Room Selection and Estimation', () => {
    it('should allow selecting rooms for estimation', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Select living room
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      expect(livingRoomCheckbox).toBeChecked();
      
      // Estimation panel should appear
      expect(screen.getByText(/estimation details/i)).toBeInTheDocument();
    });

    it('should show template selection for selected rooms', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Select living room
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      // Template dropdown should be available
      await waitFor(() => {
        expect(screen.getByLabelText(/select template for living room/i)).toBeInTheDocument();
      });

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.click(templateSelect);

      // Check if templates are loaded
      expect(screen.getByText('Premium Hardwood Installation')).toBeInTheDocument();
      expect(screen.getByText('Ceramic Tile Installation')).toBeInTheDocument();
      expect(screen.getByText('Premium Laminate Flooring')).toBeInTheDocument();
    });

    it('should calculate price when template is selected', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Select living room and template
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      await waitFor(() => {
        // Price should be calculated (35.5 m² × 850 DKK = 30,175 DKK)
        expect(screen.getByText('30.175 DKK')).toBeInTheDocument();
      });

      // Check breakdown
      expect(screen.getByText(/material cost: 23.075 dkk/i)).toBeInTheDocument();
      expect(screen.getByText(/labor cost: 7.100 dkk/i)).toBeInTheDocument();
    });
  });

  describe('Quantity Adjustments', () => {
    it('should allow manual quantity adjustments', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Select room and template
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      // Adjust quantity
      const quantityInput = screen.getByLabelText(/quantity for living room/i);
      await user.clear(quantityInput);
      await user.type(quantityInput, '40');

      await waitFor(() => {
        // Price should be recalculated (40 m² × 850 DKK = 34,000 DKK)
        expect(screen.getByText('34.000 DKK')).toBeInTheDocument();
      });
    });

    it('should validate quantity inputs', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const quantityInput = screen.getByLabelText(/quantity for living room/i);
      
      // Test negative quantity
      await user.clear(quantityInput);
      await user.type(quantityInput, '-10');

      await waitFor(() => {
        expect(screen.getByText(/quantity must be positive/i)).toBeInTheDocument();
      });

      // Test zero quantity
      await user.clear(quantityInput);
      await user.type(quantityInput, '0');

      await waitFor(() => {
        expect(screen.getByText(/quantity must be greater than zero/i)).toBeInTheDocument();
      });
    });
  });

  describe('Total Calculation', () => {
    it('should calculate total estimate amount', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Select multiple rooms with different templates
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      const kitchenCheckbox = screen.getByLabelText(/select kitchen/i);

      await user.click(livingRoomCheckbox);
      await user.click(kitchenCheckbox);

      // Select templates
      const livingRoomTemplate = screen.getByLabelText(/select template for living room/i);
      const kitchenTemplate = screen.getByLabelText(/select template for kitchen/i);

      await user.selectOptions(livingRoomTemplate, 'template-1'); // 30,175 DKK
      await user.selectOptions(kitchenTemplate, 'template-2');   // 7,644 DKK

      await waitFor(() => {
        // Subtotal should be 37,819 DKK
        expect(screen.getByText(/subtotal: 37\.819 dkk/i)).toBeInTheDocument();
        
        // Tax (25%) should be 9,455 DKK
        expect(screen.getByText(/tax \(25%\): 9\.455 dkk/i)).toBeInTheDocument();
        
        // Total should be 47,274 DKK
        expect(screen.getByText(/total: 47\.274 dkk/i)).toBeInTheDocument();
      });
    });

    it('should handle custom tax rates', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      // Adjust tax rate
      const taxRateInput = screen.getByLabelText(/tax rate/i);
      await user.clear(taxRateInput);
      await user.type(taxRateInput, '20');

      await waitFor(() => {
        // Tax should be 20% of 30,175 = 6,035 DKK
        expect(screen.getByText(/tax \(20%\): 6\.035 dkk/i)).toBeInTheDocument();
        
        // Total should be 36,210 DKK
        expect(screen.getByText(/total: 36\.210 dkk/i)).toBeInTheDocument();
      });
    });
  });

  describe('Saving Estimates', () => {
    it('should save estimate draft', async () => {
      mockFetch.mockImplementation((url: string, options: any) => {
        if (options?.method === 'POST' && url.includes('/estimates')) {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () => Promise.resolve({ success: true, data: mockEstimate })
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockProject })
        });
      });

      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Create an estimate
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      // Save as draft
      const saveDraftButton = screen.getByText(/save draft/i);
      await user.click(saveDraftButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/estimates'),
          expect.objectContaining({
            method: 'POST',
            headers: expect.objectContaining({
              'Content-Type': 'application/json'
            }),
            body: expect.stringContaining('"status":"DRAFT"')
          })
        );
      });

      expect(screen.getByText(/estimate saved as draft/i)).toBeInTheDocument();
    });

    it('should finalize estimate', async () => {
      mockFetch.mockImplementation((url: string, options: any) => {
        if (options?.method === 'POST' && url.includes('/estimates')) {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () => Promise.resolve({
              success: true,
              data: { ...mockEstimate, status: 'FINALIZED' }
            })
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockProject })
        });
      });

      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Create an estimate
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      // Finalize estimate
      const finalizeButton = screen.getByText(/finalize estimate/i);
      await user.click(finalizeButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/proxy/estimates'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"status":"FINALIZED"')
          })
        );
      });

      expect(screen.getByText(/estimate finalized successfully/i)).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle API errors gracefully', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: 'Internal server error' })
      });

      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText(/error loading project data/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/try again/i)).toBeInTheDocument();
    });

    it('should handle save errors', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      // Setup estimation
      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      // Mock save error
      mockFetch.mockImplementation((url: string, options: any) => {
        if (options?.method === 'POST') {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: () => Promise.resolve({ error: 'Validation failed' })
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockProject })
        });
      });

      const saveDraftButton = screen.getByText(/save draft/i);
      await user.click(saveDraftButton);

      await waitFor(() => {
        expect(screen.getByText(/failed to save estimate/i)).toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels and roles', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByRole('region', { name: /estimation interface/i })).toBeInTheDocument();
      });

      expect(screen.getByRole('group', { name: /room selection/i })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: /estimate summary/i })).toBeInTheDocument();
    });

    it('should support keyboard navigation', async () => {
      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      
      // Test keyboard focus
      livingRoomCheckbox.focus();
      expect(document.activeElement).toBe(livingRoomCheckbox);

      // Test spacebar selection
      fireEvent.keyDown(livingRoomCheckbox, { key: ' ', code: 'Space' });
      expect(livingRoomCheckbox).toBeChecked();
    });
  });

  describe('Performance', () => {
    it('should debounce quantity input changes', async () => {
      jest.useFakeTimers();

      render(<EstimationInterface projectId="project-1" />);

      await waitFor(() => {
        expect(screen.getByText('Living Room')).toBeInTheDocument();
      });

      const livingRoomCheckbox = screen.getByLabelText(/select living room/i);
      await user.click(livingRoomCheckbox);

      const templateSelect = screen.getByLabelText(/select template for living room/i);
      await user.selectOptions(templateSelect, 'template-1');

      const quantityInput = screen.getByLabelText(/quantity for living room/i);
      
      // Rapid changes should be debounced
      await user.clear(quantityInput);
      await user.type(quantityInput, '30');
      await user.type(quantityInput, '35');
      await user.type(quantityInput, '40');

      // Fast-forward time
      jest.advanceTimersByTime(500);

      // Only the final calculation should be triggered
      await waitFor(() => {
        expect(screen.getByText('34.000 DKK')).toBeInTheDocument();
      });

      jest.useRealTimers();
    });
  });
});