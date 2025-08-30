'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Card, Button, ButtonGroup, Badge, Form, Alert } from 'react-bootstrap';

interface BoundaryPoint {
  x: number;
  y: number;
}

interface BoundaryEditorProps {
  /** Original boundaries from AI detection */
  originalBoundaries?: BoundaryPoint[];
  /** Current corrected boundaries */
  boundaries?: BoundaryPoint[];
  /** Callback when boundaries change */
  onBoundariesChange?: (boundaries: BoundaryPoint[]) => void;
  /** Background image URL for reference */
  backgroundImage?: string;
  /** Whether the editor is in editing mode */
  editable?: boolean;
  /** Canvas dimensions */
  canvasWidth?: number;
  canvasHeight?: number;
  /** Current confidence level */
  confidence?: number;
  /** Room name for context */
  roomName?: string;
}

export const BoundaryEditor: React.FC<BoundaryEditorProps> = ({
  originalBoundaries = [],
  boundaries = [],
  onBoundariesChange,
  backgroundImage,
  editable = true,
  canvasWidth = 400,
  canvasHeight = 300,
  confidence = 0,
  roomName = 'Rum'
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [editMode, setEditMode] = useState<'draw' | 'edit' | 'view'>('view');
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const [currentBoundaries, setCurrentBoundaries] = useState<BoundaryPoint[]>(boundaries);

  useEffect(() => {
    setCurrentBoundaries(boundaries);
  }, [boundaries]);

  // Draw the canvas content
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Draw background image if available
    if (backgroundImage) {
      const img = new Image();
      img.onload = () => {
        ctx.globalAlpha = 0.7;
        ctx.drawImage(img, 0, 0, canvasWidth, canvasHeight);
        ctx.globalAlpha = 1;
        drawBoundaries(ctx);
      };
      img.src = backgroundImage;
    } else {
      // Draw grid background
      drawGrid(ctx);
      drawBoundaries(ctx);
    }
  }, [canvasWidth, canvasHeight, backgroundImage, currentBoundaries, originalBoundaries, selectedPointIndex]);

  const drawGrid = (ctx: CanvasRenderingContext2D) => {
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    
    // Vertical lines
    for (let x = 0; x <= canvasWidth; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
      ctx.stroke();
    }
    
    // Horizontal lines
    for (let y = 0; y <= canvasHeight; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvasWidth, y);
      ctx.stroke();
    }
  };

  const drawBoundaries = (ctx: CanvasRenderingContext2D) => {
    // Draw original boundaries (in gray, dashed)
    if (originalBoundaries.length > 0) {
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.fillStyle = 'rgba(156, 163, 175, 0.1)';
      
      drawPolygon(ctx, originalBoundaries);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw current boundaries
    if (currentBoundaries.length > 0) {
      ctx.strokeStyle = confidence < 50 ? '#dc2626' : confidence < 70 ? '#f59e0b' : '#059669';
      ctx.lineWidth = 3;
      ctx.fillStyle = `${confidence < 50 ? 'rgba(220, 38, 38, 0.15)' : confidence < 70 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(5, 150, 105, 0.15)'}`;
      
      drawPolygon(ctx, currentBoundaries);
      ctx.fill();
      ctx.stroke();

      // Draw control points if in edit mode
      if (editMode === 'edit' && editable) {
        currentBoundaries.forEach((point, index) => {
          ctx.fillStyle = index === selectedPointIndex ? '#3b82f6' : '#ffffff';
          ctx.strokeStyle = '#374151';
          ctx.lineWidth = 2;
          
          ctx.beginPath();
          ctx.arc(point.x, point.y, 6, 0, 2 * Math.PI);
          ctx.fill();
          ctx.stroke();
        });
      }
    }
  };

  const drawPolygon = (ctx: CanvasRenderingContext2D, points: BoundaryPoint[]) => {
    if (points.length === 0) return;

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    
    ctx.closePath();
  };

  // Redraw canvas when dependencies change
  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  // Canvas event handlers
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!editable) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (editMode === 'draw') {
      // Add new point
      const newBoundaries = [...currentBoundaries, { x, y }];
      setCurrentBoundaries(newBoundaries);
      onBoundariesChange?.(newBoundaries);
    } else if (editMode === 'edit') {
      // Check if clicking on existing point
      const pointIndex = findNearestPoint(x, y);
      if (pointIndex !== -1) {
        setSelectedPointIndex(pointIndex);
        setIsDrawing(true);
        setDragOffset({
          x: x - currentBoundaries[pointIndex].x,
          y: y - currentBoundaries[pointIndex].y
        });
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!editable || !isDrawing || selectedPointIndex === null) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = e.clientX - rect.left - dragOffset.x;
    const y = e.clientY - rect.top - dragOffset.y;

    const newBoundaries = [...currentBoundaries];
    newBoundaries[selectedPointIndex] = { x, y };
    setCurrentBoundaries(newBoundaries);
    onBoundariesChange?.(newBoundaries);
  };

  const handleCanvasMouseUp = () => {
    setIsDrawing(false);
    setSelectedPointIndex(null);
    setDragOffset({ x: 0, y: 0 });
  };

  const findNearestPoint = (x: number, y: number): number => {
    const threshold = 10; // 10 pixels
    
    for (let i = 0; i < currentBoundaries.length; i++) {
      const point = currentBoundaries[i];
      const distance = Math.sqrt((x - point.x) ** 2 + (y - point.y) ** 2);
      if (distance <= threshold) {
        return i;
      }
    }
    
    return -1;
  };

  // Reset to original boundaries
  const resetBoundaries = () => {
    setCurrentBoundaries(originalBoundaries);
    onBoundariesChange?.(originalBoundaries);
  };

  // Clear all boundaries
  const clearBoundaries = () => {
    setCurrentBoundaries([]);
    onBoundariesChange?.([]);
  };

  // Auto-generate rectangular boundaries
  const generateRectangle = () => {
    const margin = 20;
    const rectBoundaries: BoundaryPoint[] = [
      { x: margin, y: margin },
      { x: canvasWidth - margin, y: margin },
      { x: canvasWidth - margin, y: canvasHeight - margin },
      { x: margin, y: canvasHeight - margin }
    ];
    
    setCurrentBoundaries(rectBoundaries);
    onBoundariesChange?.(rectBoundaries);
  };

  // Calculate area from boundaries
  const calculateArea = useCallback(() => {
    if (currentBoundaries.length < 3) return 0;

    let area = 0;
    const n = currentBoundaries.length;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area += currentBoundaries[i].x * currentBoundaries[j].y;
      area -= currentBoundaries[j].x * currentBoundaries[i].y;
    }

    return Math.abs(area) / 2;
  }, [currentBoundaries]);

  const confidenceColor = confidence < 50 ? 'danger' : confidence < 70 ? 'warning' : 'success';

  return (
    <Card className="boundary-editor">
      <Card.Header className="d-flex justify-content-between align-items-center">
        <div className="d-flex align-items-center gap-2">
          <h6 className="mb-0">🏗️ Rumgrænser</h6>
          <Badge bg={confidenceColor}>
            {Math.round(confidence)}% tillid
          </Badge>
          {roomName && (
            <Badge bg="secondary">{roomName}</Badge>
          )}
        </div>
        {editable && (
          <ButtonGroup size="sm">
            <Button
              variant={editMode === 'view' ? 'primary' : 'outline-secondary'}
              onClick={() => setEditMode('view')}
            >
              👁️ Se
            </Button>
            <Button
              variant={editMode === 'draw' ? 'primary' : 'outline-secondary'}
              onClick={() => setEditMode('draw')}
            >
              ✏️ Tegn
            </Button>
            <Button
              variant={editMode === 'edit' ? 'primary' : 'outline-secondary'}
              onClick={() => setEditMode('edit')}
            >
              🎯 Rediger
            </Button>
          </ButtonGroup>
        )}
      </Card.Header>
      
      <Card.Body>
        {/* Canvas area */}
        <div 
          className="canvas-container mb-3"
          style={{
            border: '2px solid #e5e7eb',
            borderRadius: '8px',
            display: 'inline-block',
            position: 'relative'
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            style={{
              cursor: editMode === 'draw' ? 'crosshair' : editMode === 'edit' ? 'pointer' : 'default',
              display: 'block'
            }}
          />
        </div>

        {/* Controls */}
        {editable && (
          <div className="boundary-controls">
            <div className="row mb-3">
              <div className="col-12 col-md-6">
                <h6 className="small text-muted mb-2">Værktøjer</h6>
                <ButtonGroup size="sm" className="w-100">
                  <Button
                    variant="outline-primary"
                    onClick={generateRectangle}
                    disabled={editMode !== 'draw'}
                  >
                    📐 Rektangel
                  </Button>
                  <Button
                    variant="outline-warning"
                    onClick={resetBoundaries}
                    disabled={originalBoundaries.length === 0}
                  >
                    🔄 Nulstil
                  </Button>
                  <Button
                    variant="outline-danger"
                    onClick={clearBoundaries}
                  >
                    🗑️ Ryd
                  </Button>
                </ButtonGroup>
              </div>
              <div className="col-12 col-md-6">
                <h6 className="small text-muted mb-2">Information</h6>
                <div className="d-flex gap-2 align-items-center">
                  <Badge bg="info">
                    {currentBoundaries.length} punkter
                  </Badge>
                  <Badge bg="secondary">
                    ~{Math.round(calculateArea())} px²
                  </Badge>
                </div>
              </div>
            </div>

            {/* Instructions */}
            <Alert variant="info" className="small mb-0">
              <div className="d-flex align-items-start gap-2">
                <span>💡</span>
                <div>
                  <strong>Instruktioner:</strong>
                  <ul className="mb-0 mt-1">
                    <li><strong>Se:</strong> Vis kun grænser uden redigering</li>
                    <li><strong>Tegn:</strong> Klik for at tilføje nye punkter</li>
                    <li><strong>Rediger:</strong> Træk eksisterende punkter for at justere</li>
                  </ul>
                  <div className="mt-2">
                    <span className="text-muted">Gråt stiplede linjer = original AI detektion</span>
                    <br />
                    <span className="text-muted">Farvet fyldt område = korrigerede grænser</span>
                  </div>
                </div>
              </div>
            </Alert>
          </div>
        )}

        {/* Read-only information */}
        {!editable && currentBoundaries.length > 0 && (
          <Alert variant="light" className="small">
            <div className="d-flex justify-content-between align-items-center">
              <span>📐 {currentBoundaries.length} definerede punkter</span>
              <span>📏 Areal: ~{Math.round(calculateArea())} px²</span>
            </div>
          </Alert>
        )}
      </Card.Body>
    </Card>
  );
};

export default BoundaryEditor;