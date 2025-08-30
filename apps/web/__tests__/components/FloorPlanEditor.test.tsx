/**
 * Unit tests for FloorPlanEditor component
 * Tests drawing functionality, tool selection, and state management
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FloorPlanEditor } from '@/components/plans/FloorPlanEditor';
import { mockDocuments, mockRoomSpecs } from '../fixtures/test-data';

// Mock Canvas API
const mockCanvas = {
  getContext: jest.fn(() => ({
    clearRect: jest.fn(),
    fillRect: jest.fn(),
    strokeRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    arc: jest.fn(),
    setLineDash: jest.fn(),
    drawImage: jest.fn(),
    getImageData: jest.fn(),
    putImageData: jest.fn(),
    measureText: jest.fn(() => ({ width: 100 })),
    fillText: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    scale: jest.fn(),
    translate: jest.fn(),
    canvas: { width: 800, height: 600 }
  })),
  toDataURL: jest.fn(() => 'data:image/png;base64,mock-image-data'),
  width: 800,
  height: 600
};

HTMLCanvasElement.prototype.getContext = mockCanvas.getContext;
HTMLCanvasElement.prototype.toDataURL = mockCanvas.toDataURL;

// Mock IntersectionObserver
global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// Mock file reader
global.FileReader = jest.fn().mockImplementation(() => ({
  readAsDataURL: jest.fn(),
  onload: null,
  onerror: null,
  result: 'data:image/jpeg;base64,mock-floor-plan-data'
}));

describe('FloorPlanEditor', () => {
  const defaultProps = {
    projectId: 'proj_001',
    documentId: 'doc_001',
    backgroundImageUrl: '/api/documents/doc_001/image',
    aiResults: mockDocuments.completedDocument.metadata?.aiResults,
    onSave: jest.fn(),
    onExport: jest.fn()
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('initialization', () => {
    it('should render the floor plan editor with all tools', () => {
      render(<FloorPlanEditor {...defaultProps} />);

      expect(screen.getByTestId('floor-plan-canvas')).toBeInTheDocument();
      expect(screen.getByTestId('tool-select')).toBeInTheDocument();
      expect(screen.getByTestId('tool-rectangle')).toBeInTheDocument();
      expect(screen.getByTestId('tool-text')).toBeInTheDocument();
      expect(screen.getByTestId('tool-measure')).toBeInTheDocument();
      expect(screen.getByTestId('zoom-controls')).toBeInTheDocument();
    });

    it('should load background image when provided', async () => {
      const onLoadSpy = jest.fn();
      
      render(
        <FloorPlanEditor 
          {...defaultProps} 
          onLoad={onLoadSpy}
        />
      );

      // Simulate image load
      const img = document.createElement('img');
      Object.defineProperty(img, 'complete', { value: true });
      Object.defineProperty(img, 'naturalWidth', { value: 800 });
      Object.defineProperty(img, 'naturalHeight', { value: 600 });

      await waitFor(() => {
        expect(onLoadSpy).toHaveBeenCalled();
      });
    });

    it('should render AI-detected rooms when provided', () => {
      render(<FloorPlanEditor {...defaultProps} />);

      // Check for AI-detected rooms
      expect(screen.getByText('Reception')).toBeInTheDocument();
      expect(screen.getByText('Office 1')).toBeInTheDocument();
      expect(screen.getByText('25.0 m²')).toBeInTheDocument();
      expect(screen.getByText('45.5 m²')).toBeInTheDocument();
    });
  });

  describe('tool selection', () => {
    it('should change active tool when tool button is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const rectangleTool = screen.getByTestId('tool-rectangle');
      const textTool = screen.getByTestId('tool-text');

      expect(rectangleTool).not.toHaveClass('active');
      
      await user.click(rectangleTool);
      expect(rectangleTool).toHaveClass('active');

      await user.click(textTool);
      expect(textTool).toHaveClass('active');
      expect(rectangleTool).not.toHaveClass('active');
    });

    it('should show tool-specific cursor on canvas', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');
      const rectangleTool = screen.getByTestId('tool-rectangle');

      await user.click(rectangleTool);
      
      expect(canvas).toHaveStyle('cursor: crosshair');
    });
  });

  describe('drawing functionality', () => {
    it('should create rectangle room when drawing with rectangle tool', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');
      const rectangleTool = screen.getByTestId('tool-rectangle');

      await user.click(rectangleTool);

      // Simulate drawing a rectangle
      fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
      fireEvent.mouseMove(canvas, { clientX: 200, clientY: 150 });
      fireEvent.mouseUp(canvas, { clientX: 200, clientY: 150 });

      // Check if drawing methods were called
      const ctx = mockCanvas.getContext();
      expect(ctx.strokeRect).toHaveBeenCalled();
    });

    it('should add text label when using text tool', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');
      const textTool = screen.getByTestId('tool-text');

      await user.click(textTool);
      fireEvent.click(canvas, { clientX: 150, clientY: 125 });

      // Should show text input dialog
      expect(screen.getByTestId('text-input-dialog')).toBeInTheDocument();
      
      const textInput = screen.getByLabelText('Text');
      await user.type(textInput, 'New Room');
      
      const confirmButton = screen.getByText('Add Text');
      await user.click(confirmButton);

      // Check if text was added to canvas
      const ctx = mockCanvas.getContext();
      expect(ctx.fillText).toHaveBeenCalledWith('New Room', expect.any(Number), expect.any(Number));
    });

    it('should measure distance when using measure tool', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');
      const measureTool = screen.getByTestId('tool-measure');

      await user.click(measureTool);

      // Simulate measuring
      fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
      fireEvent.mouseMove(canvas, { clientX: 200, clientY: 100 });
      fireEvent.mouseUp(canvas, { clientX: 200, clientY: 100 });

      // Should show measurement result
      expect(screen.getByText(/Distance:/)).toBeInTheDocument();
      expect(screen.getByText(/100 pixels/)).toBeInTheDocument();
    });
  });

  describe('zoom and pan functionality', () => {
    it('should zoom in when zoom in button is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const zoomInButton = screen.getByTestId('zoom-in');
      const zoomLevel = screen.getByTestId('zoom-level');

      expect(zoomLevel).toHaveTextContent('100%');

      await user.click(zoomInButton);

      expect(zoomLevel).toHaveTextContent('125%');

      // Check if canvas context was scaled
      const ctx = mockCanvas.getContext();
      expect(ctx.scale).toHaveBeenCalledWith(1.25, 1.25);
    });

    it('should zoom out when zoom out button is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const zoomOutButton = screen.getByTestId('zoom-out');
      const zoomLevel = screen.getByTestId('zoom-level');

      await user.click(zoomOutButton);

      expect(zoomLevel).toHaveTextContent('80%');

      const ctx = mockCanvas.getContext();
      expect(ctx.scale).toHaveBeenCalledWith(0.8, 0.8);
    });

    it('should reset zoom when reset button is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const zoomInButton = screen.getByTestId('zoom-in');
      const resetZoomButton = screen.getByTestId('zoom-reset');
      const zoomLevel = screen.getByTestId('zoom-level');

      // Zoom in first
      await user.click(zoomInButton);
      expect(zoomLevel).toHaveTextContent('125%');

      // Reset zoom
      await user.click(resetZoomButton);
      expect(zoomLevel).toHaveTextContent('100%');
    });

    it('should pan when dragging with select tool', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');
      const selectTool = screen.getByTestId('tool-select');

      await user.click(selectTool);

      // Simulate panning
      fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
      fireEvent.mouseMove(canvas, { clientX: 150, clientY: 150 });
      fireEvent.mouseUp(canvas, { clientX: 150, clientY: 150 });

      const ctx = mockCanvas.getContext();
      expect(ctx.translate).toHaveBeenCalledWith(50, 50);
    });
  });

  describe('layer management', () => {
    it('should show layer panel when layers button is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const layersButton = screen.getByTestId('layers-toggle');
      await user.click(layersButton);

      expect(screen.getByTestId('layers-panel')).toBeInTheDocument();
      expect(screen.getByText('Background')).toBeInTheDocument();
      expect(screen.getByText('Rooms')).toBeInTheDocument();
      expect(screen.getByText('Annotations')).toBeInTheDocument();
    });

    it('should toggle layer visibility when checkbox is clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const layersButton = screen.getByTestId('layers-toggle');
      await user.click(layersButton);

      const roomsLayerCheckbox = screen.getByTestId('layer-rooms-visible');
      expect(roomsLayerCheckbox).toBeChecked();

      await user.click(roomsLayerCheckbox);
      expect(roomsLayerCheckbox).not.toBeChecked();

      // Canvas should be redrawn without rooms layer
      const ctx = mockCanvas.getContext();
      expect(ctx.clearRect).toHaveBeenCalled();
    });
  });

  describe('room editing', () => {
    it('should open room editor when room is double-clicked', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      // Find and double-click a room
      const receptionRoom = screen.getByText('Reception');
      await user.dblClick(receptionRoom);

      expect(screen.getByTestId('room-editor-dialog')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Reception')).toBeInTheDocument();
      expect(screen.getByDisplayValue('25.0')).toBeInTheDocument();
    });

    it('should update room properties when saved', async () => {
      const user = userEvent.setup();
      const onSave = jest.fn();
      
      render(<FloorPlanEditor {...defaultProps} onSave={onSave} />);

      const receptionRoom = screen.getByText('Reception');
      await user.dblClick(receptionRoom);

      const nameInput = screen.getByDisplayValue('Reception');
      await user.clear(nameInput);
      await user.type(nameInput, 'Updated Reception');

      const areaInput = screen.getByDisplayValue('25.0');
      await user.clear(areaInput);
      await user.type(areaInput, '30.0');

      const saveButton = screen.getByText('Save Room');
      await user.click(saveButton);

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          rooms: expect.arrayContaining([
            expect.objectContaining({
              name: 'Updated Reception',
              area: 30.0
            })
          ])
        })
      );
    });

    it('should delete room when delete button is clicked', async () => {
      const user = userEvent.setup();
      const onSave = jest.fn();
      
      render(<FloorPlanEditor {...defaultProps} onSave={onSave} />);

      const receptionRoom = screen.getByText('Reception');
      await user.dblClick(receptionRoom);

      const deleteButton = screen.getByText('Delete Room');
      await user.click(deleteButton);

      // Should show confirmation dialog
      expect(screen.getByText('Are you sure you want to delete this room?')).toBeInTheDocument();
      
      const confirmButton = screen.getByText('Delete');
      await user.click(confirmButton);

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          rooms: expect.not.arrayContaining([
            expect.objectContaining({
              name: 'Reception'
            })
          ])
        })
      );
    });
  });

  describe('export functionality', () => {
    it('should export floor plan as image when export button is clicked', async () => {
      const user = userEvent.setup();
      const onExport = jest.fn();
      
      render(<FloorPlanEditor {...defaultProps} onExport={onExport} />);

      const exportButton = screen.getByTestId('export-image');
      await user.click(exportButton);

      expect(mockCanvas.toDataURL).toHaveBeenCalledWith('image/png');
      expect(onExport).toHaveBeenCalledWith('data:image/png;base64,mock-image-data');
    });

    it('should save current state when save button is clicked', async () => {
      const user = userEvent.setup();
      const onSave = jest.fn();
      
      render(<FloorPlanEditor {...defaultProps} onSave={onSave} />);

      const saveButton = screen.getByTestId('save-floor-plan');
      await user.click(saveButton);

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        rooms: expect.any(Array),
        objects: expect.any(Array)
      }));
    });
  });

  describe('keyboard shortcuts', () => {
    it('should activate tools with keyboard shortcuts', async () => {
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');

      // Test rectangle tool shortcut (R key)
      fireEvent.keyDown(canvas, { key: 'r', code: 'KeyR' });
      expect(screen.getByTestId('tool-rectangle')).toHaveClass('active');

      // Test text tool shortcut (T key)
      fireEvent.keyDown(canvas, { key: 't', code: 'KeyT' });
      expect(screen.getByTestId('tool-text')).toHaveClass('active');

      // Test select tool shortcut (V key)
      fireEvent.keyDown(canvas, { key: 'v', code: 'KeyV' });
      expect(screen.getByTestId('tool-select')).toHaveClass('active');
    });

    it('should undo/redo with keyboard shortcuts', async () => {
      render(<FloorPlanEditor {...defaultProps} />);

      const canvas = screen.getByTestId('floor-plan-canvas');

      // Test undo (Ctrl+Z)
      fireEvent.keyDown(canvas, { key: 'z', code: 'KeyZ', ctrlKey: true });
      
      // Test redo (Ctrl+Y or Ctrl+Shift+Z)
      fireEvent.keyDown(canvas, { key: 'y', code: 'KeyY', ctrlKey: true });
      
      // Should trigger state changes
      const ctx = mockCanvas.getContext();
      expect(ctx.clearRect).toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('should have proper ARIA labels for tools', () => {
      render(<FloorPlanEditor {...defaultProps} />);

      expect(screen.getByLabelText('Select tool')).toBeInTheDocument();
      expect(screen.getByLabelText('Rectangle tool')).toBeInTheDocument();
      expect(screen.getByLabelText('Text tool')).toBeInTheDocument();
      expect(screen.getByLabelText('Measure tool')).toBeInTheDocument();
    });

    it('should support keyboard navigation', async () => {
      render(<FloorPlanEditor {...defaultProps} />);

      const selectTool = screen.getByTestId('tool-select');
      
      selectTool.focus();
      expect(selectTool).toHaveFocus();

      // Tab to next tool
      fireEvent.keyDown(selectTool, { key: 'Tab' });
      expect(screen.getByTestId('tool-rectangle')).toHaveFocus();
    });

    it('should announce tool changes to screen readers', async () => {
      const user = userEvent.setup();
      render(<FloorPlanEditor {...defaultProps} />);

      const rectangleTool = screen.getByTestId('tool-rectangle');
      await user.click(rectangleTool);

      expect(screen.getByText('Rectangle tool activated')).toBeInTheDocument();
    });
  });

  describe('error handling', () => {
    it('should handle canvas context errors gracefully', () => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue(null);

      render(<FloorPlanEditor {...defaultProps} />);

      expect(screen.getByText('Canvas not supported')).toBeInTheDocument();

      // Restore original method
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    });

    it('should handle image load errors', async () => {
      const onError = jest.fn();
      
      render(
        <FloorPlanEditor 
          {...defaultProps} 
          backgroundImageUrl="/invalid-image.jpg"
          onError={onError}
        />
      );

      // Simulate image error
      const img = document.createElement('img');
      fireEvent.error(img);

      await waitFor(() => {
        expect(onError).toHaveBeenCalledWith('Failed to load background image');
      });
    });
  });
});