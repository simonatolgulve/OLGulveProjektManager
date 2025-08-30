'use client';

import React from 'react';
import { Button, ButtonGroup, Card, Form } from 'react-bootstrap';

export type EditorMode = 'select' | 'draw' | 'edit' | 'delete' | 'measure' | 'split' | 'merge' | 'ai-review';

interface ToolPanelProps {
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  isDrawing: boolean;
  drawingPointsCount: number;
  onFinishDrawing: () => void;
  onCancelDrawing: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  snapToGrid: boolean;
  onSnapToGridToggle: (enabled: boolean) => void;
  showGrid: boolean;
  onShowGridToggle: (show: boolean) => void;
  readOnly?: boolean;
}

export const ToolPanel: React.FC<ToolPanelProps> = ({
  mode,
  onModeChange,
  isDrawing,
  drawingPointsCount,
  onFinishDrawing,
  onCancelDrawing,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  snapToGrid,
  onSnapToGridToggle,
  showGrid,
  onShowGridToggle,
  readOnly = false
}) => {
  const modes = [
    { id: 'select', label: 'Select', icon: '👆', description: 'Select and move rooms' },
    { id: 'draw', label: 'Draw', icon: '✏️', description: 'Draw new rooms' },
    { id: 'edit', label: 'Edit', icon: '🔧', description: 'Edit room vertices' },
    { id: 'ai-review', label: 'AI Review', icon: '🤖', description: 'Review AI detected rooms' },
    { id: 'measure', label: 'Measure', icon: '📏', description: 'Measure distances' },
    { id: 'split', label: 'Split', icon: '✂️', description: 'Split rooms' },
    { id: 'merge', label: 'Merge', icon: '🔗', description: 'Merge rooms' },
    { id: 'delete', label: 'Delete', icon: '🗑️', description: 'Delete elements' }
  ] as const;

  if (readOnly) {
    return (
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">Floor Plan Viewer</h6>
        </Card.Header>
        <Card.Body>
          <p className="text-muted small">This floor plan is read-only.</p>
          
          {/* View options */}
          <div className="mt-3">
            <h6 className="small">Display Options</h6>
            <Form.Check
              type="checkbox"
              id="show-grid-readonly"
              label="Show grid"
              checked={showGrid}
              onChange={(e) => onShowGridToggle(e.target.checked)}
            />
          </div>
        </Card.Body>
      </Card>
    );
  }

  return (
    <div>
      {/* Main Tools */}
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">Tools</h6>
        </Card.Header>
        <Card.Body>
          <div className="d-grid gap-2">
            {modes.map((tool) => (
              <Button
                key={tool.id}
                variant={mode === tool.id ? 'primary' : 'outline-secondary'}
                onClick={() => onModeChange(tool.id as EditorMode)}
                disabled={isDrawing && tool.id !== mode}
                size="sm"
                className="d-flex align-items-center justify-content-start"
                title={tool.description}
              >
                <span className="me-2">{tool.icon}</span>
                {tool.label}
              </Button>
            ))}
          </div>

          {/* Drawing status */}
          {isDrawing && (
            <div className="mt-3 p-2 bg-light rounded">
              <div className="small text-muted mb-2">
                Drawing in progress...
              </div>
              <div className="d-flex justify-content-between align-items-center">
                <span className="small">Points: {drawingPointsCount}</span>
                <ButtonGroup size="sm">
                  <Button
                    variant="success"
                    onClick={onFinishDrawing}
                    disabled={drawingPointsCount < 3}
                  >
                    ✓ Finish
                  </Button>
                  <Button
                    variant="outline-secondary"
                    onClick={onCancelDrawing}
                  >
                    ✕ Cancel
                  </Button>
                </ButtonGroup>
              </div>
              <div className="small text-muted mt-2">
                Press Enter to finish, Escape to cancel
              </div>
            </div>
          )}

          {/* Mode-specific instructions */}
          {!isDrawing && (
            <div className="mt-3">
              <div className="small text-muted">
                {mode === 'select' && 'Click to select rooms, drag to move'}
                {mode === 'draw' && 'Click to add points, finish with 3+ points'}
                {mode === 'edit' && 'Select a room to edit its vertices'}
                {mode === 'ai-review' && 'Review AI detected rooms and confidence levels'}
                {mode === 'measure' && 'Click two points to measure distance'}
                {mode === 'split' && 'Select a room and draw a line to split it'}
                {mode === 'merge' && 'Select two adjacent rooms to merge them'}
                {mode === 'delete' && 'Click on elements to delete them'}
              </div>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Edit Tools */}
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">Edit</h6>
        </Card.Header>
        <Card.Body>
          <ButtonGroup className="w-100" size="sm">
            <Button
              variant="outline-secondary"
              onClick={onUndo}
              disabled={!canUndo || isDrawing}
              title="Undo (Ctrl+Z)"
            >
              ↶ Undo
            </Button>
            <Button
              variant="outline-secondary"
              onClick={onRedo}
              disabled={!canRedo || isDrawing}
              title="Redo (Ctrl+Y)"
            >
              ↷ Redo
            </Button>
          </ButtonGroup>

          <hr />

          {/* Grid and Snap Options */}
          <div>
            <h6 className="small">Grid & Snap</h6>
            <Form.Check
              type="checkbox"
              id="snap-to-grid"
              label="Snap to grid"
              checked={snapToGrid}
              onChange={(e) => onSnapToGridToggle(e.target.checked)}
              className="mb-2"
            />
            <Form.Check
              type="checkbox"
              id="show-grid"
              label="Show grid"
              checked={showGrid}
              onChange={(e) => onShowGridToggle(e.target.checked)}
            />
          </div>
        </Card.Body>
      </Card>

      {/* Keyboard Shortcuts */}
      <Card>
        <Card.Header>
          <h6 className="mb-0">Shortcuts</h6>
        </Card.Header>
        <Card.Body>
          <div className="small text-muted">
            <div><kbd>Ctrl</kbd> + <kbd>Z</kbd> - Undo</div>
            <div><kbd>Ctrl</kbd> + <kbd>Y</kbd> - Redo</div>
            <div><kbd>Ctrl</kbd> + <kbd>R</kbd> - AI Review mode</div>
            <div><kbd>Enter</kbd> - Finish drawing</div>
            <div><kbd>Escape</kbd> - Cancel/deselect</div>
            <div><kbd>Delete</kbd> - Delete selected</div>
            <div><kbd>Space</kbd> - Pan view</div>
            <div><kbd>+</kbd>/<kbd>-</kbd> - Zoom in/out</div>
          </div>
        </Card.Body>
      </Card>
    </div>
  );
};