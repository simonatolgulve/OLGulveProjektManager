'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Image as KonvaImage, Rect, Line, Circle, Text, Transformer } from 'react-konva';
import useImage from 'use-image';
import { Card, Row, Col, ButtonGroup, Button, Form, Badge, Alert } from 'react-bootstrap';
import { 
  Square, 
  MousePointer, 
  Pencil, 
  Circle as CircleIcon, 
  Type, 
  Ruler,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Save,
  Eye,
  EyeOff
} from 'lucide-react';
import Konva from 'konva';

// Types
type ToolType = 'select' | 'rectangle' | 'polygon' | 'point' | 'line' | 'text' | 'measurement';

interface Point {
  x: number;
  y: number;
}

interface Annotation {
  id: string;
  type: string;
  data: any;
  confidence?: number;
  notes?: string;
  isTemporary?: boolean;
}

interface AnnotationCanvasProps {
  documentUrl: string;
  taskId: string;
  assignmentId?: string;
  existingAnnotations: Annotation[];
  onAnnotationCreate: (annotation: Omit<Annotation, 'id'>) => void;
  onAnnotationUpdate: (id: string, annotation: Partial<Annotation>) => void;
  onAnnotationDelete: (id: string) => void;
  readOnly?: boolean;
}

const AnnotationCanvas: React.FC<AnnotationCanvasProps> = ({
  documentUrl,
  taskId,
  assignmentId,
  existingAnnotations,
  onAnnotationCreate,
  onAnnotationUpdate,
  onAnnotationDelete,
  readOnly = false
}) => {
  const [image] = useImage(documentUrl);
  const [selectedTool, setSelectedTool] = useState<ToolType>('select');
  const [annotations, setAnnotations] = useState<Annotation[]>(existingAnnotations);
  const [selectedAnnotation, setSelectedAnnotation] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  const [zoom, setZoom] = useState(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [confidence, setConfidence] = useState(1.0);
  const [notes, setNotes] = useState('');
  const [labelText, setLabelText] = useState('');

  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });

  // Label categories for different annotation types
  const roomLabels = ['Kitchen', 'Bathroom', 'Living Room', 'Bedroom', 'Office', 'Hallway', 'Storage', 'Other'];
  const materialLabels = ['Concrete', 'Wood', 'Tile', 'Carpet', 'Vinyl', 'Stone', 'Metal', 'Other'];

  useEffect(() => {
    setAnnotations(existingAnnotations);
  }, [existingAnnotations]);

  useEffect(() => {
    const handleResize = () => {
      const container = document.getElementById('annotation-container');
      if (container) {
        setStageSize({
          width: container.offsetWidth,
          height: Math.max(600, container.offsetHeight - 200)
        });
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (readOnly) return;

      // Tool shortcuts
      if (e.key === '1') setSelectedTool('select');
      if (e.key === '2') setSelectedTool('rectangle');
      if (e.key === '3') setSelectedTool('polygon');
      if (e.key === '4') setSelectedTool('point');
      if (e.key === '5') setSelectedTool('line');
      if (e.key === '6') setSelectedTool('text');
      if (e.key === '7') setSelectedTool('measurement');

      // Action shortcuts
      if (e.key === 'Delete' && selectedAnnotation) {
        handleDeleteAnnotation(selectedAnnotation);
      }
      if (e.ctrlKey && e.key === 'z') {
        e.preventDefault();
        // Implement undo
      }
      if (e.ctrlKey && e.key === 'y') {
        e.preventDefault();
        // Implement redo
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [readOnly, selectedAnnotation]);

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (readOnly) return;

    const stage = stageRef.current;
    if (!stage) return;

    const pos = stage.getPointerPosition();
    if (!pos) return;

    // Deselect when clicking on empty area
    if (e.target === stage) {
      setSelectedAnnotation(null);
      transformerRef.current?.nodes([]);
      return;
    }

    // Handle different tools
    switch (selectedTool) {
      case 'rectangle':
        startRectangleAnnotation(pos);
        break;
      case 'point':
        createPointAnnotation(pos);
        break;
      case 'polygon':
        handlePolygonPoint(pos);
        break;
      case 'line':
        handleLinePoint(pos);
        break;
      case 'text':
        createTextAnnotation(pos);
        break;
      case 'measurement':
        handleMeasurementPoint(pos);
        break;
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!isDrawing || readOnly) return;

    const stage = stageRef.current;
    if (!stage) return;

    const pos = stage.getPointerPosition();
    if (!pos) return;

    if (selectedTool === 'rectangle') {
      updateRectangleAnnotation(pos);
    }
  };

  const handleStageMouseUp = () => {
    if (selectedTool === 'rectangle' && isDrawing) {
      finishRectangleAnnotation();
    }
    setIsDrawing(false);
  };

  const startRectangleAnnotation = (startPos: Point) => {
    setIsDrawing(true);
    const newAnnotation: Annotation = {
      id: `temp-rect-${Date.now()}`,
      type: 'BOUNDING_BOX',
      data: {
        x: startPos.x,
        y: startPos.y,
        width: 0,
        height: 0,
        label: labelText || 'Room'
      },
      confidence,
      notes,
      isTemporary: true
    };
    setAnnotations(prev => [...prev, newAnnotation]);
  };

  const updateRectangleAnnotation = (currentPos: Point) => {
    setAnnotations(prev => prev.map(ann => {
      if (ann.isTemporary && ann.type === 'BOUNDING_BOX') {
        const startX = ann.data.x;
        const startY = ann.data.y;
        return {
          ...ann,
          data: {
            ...ann.data,
            width: currentPos.x - startX,
            height: currentPos.y - startY
          }
        };
      }
      return ann;
    }));
  };

  const finishRectangleAnnotation = () => {
    setAnnotations(prev => prev.map(ann => {
      if (ann.isTemporary && ann.type === 'BOUNDING_BOX') {
        const finalAnnotation = { ...ann, isTemporary: false };
        onAnnotationCreate(finalAnnotation);
        return finalAnnotation;
      }
      return ann;
    }));
  };

  const createPointAnnotation = (pos: Point) => {
    const annotation: Annotation = {
      id: `point-${Date.now()}`,
      type: 'POINT',
      data: {
        x: pos.x,
        y: pos.y,
        label: labelText || 'Point'
      },
      confidence,
      notes
    };
    setAnnotations(prev => [...prev, annotation]);
    onAnnotationCreate(annotation);
  };

  const createTextAnnotation = (pos: Point) => {
    const text = prompt('Enter text annotation:');
    if (!text) return;

    const annotation: Annotation = {
      id: `text-${Date.now()}`,
      type: 'TEXT',
      data: {
        x: pos.x,
        y: pos.y,
        text,
        label: 'Text Annotation'
      },
      confidence,
      notes
    };
    setAnnotations(prev => [...prev, annotation]);
    onAnnotationCreate(annotation);
  };

  const handlePolygonPoint = (pos: Point) => {
    if (isDrawing) {
      // Continue polygon
      setCurrentPath(prev => [...prev, pos]);
    } else {
      // Start new polygon
      setIsDrawing(true);
      setCurrentPath([pos]);
    }
  };

  const handleLinePoint = (pos: Point) => {
    if (currentPath.length === 0) {
      setCurrentPath([pos]);
      setIsDrawing(true);
    } else {
      // Finish line
      const annotation: Annotation = {
        id: `line-${Date.now()}`,
        type: 'LINE',
        data: {
          points: [...currentPath, pos].flatMap(p => [p.x, p.y]),
          label: labelText || 'Line'
        },
        confidence,
        notes
      };
      setAnnotations(prev => [...prev, annotation]);
      onAnnotationCreate(annotation);
      setCurrentPath([]);
      setIsDrawing(false);
    }
  };

  const handleMeasurementPoint = (pos: Point) => {
    if (currentPath.length === 0) {
      setCurrentPath([pos]);
      setIsDrawing(true);
    } else {
      // Finish measurement
      const startPoint = currentPath[0];
      const distance = Math.sqrt(
        Math.pow(pos.x - startPoint.x, 2) + Math.pow(pos.y - startPoint.y, 2)
      );
      
      const measurementValue = prompt('Enter measurement value:');
      const unit = prompt('Enter unit (e.g., m, cm, ft):') || 'px';
      
      if (measurementValue) {
        const annotation: Annotation = {
          id: `measurement-${Date.now()}`,
          type: 'MEASUREMENT',
          data: {
            points: [startPoint, pos].flatMap(p => [p.x, p.y]),
            value: Number(measurementValue),
            unit,
            pixelDistance: distance,
            label: `${measurementValue} ${unit}`
          },
          confidence,
          notes
        };
        setAnnotations(prev => [...prev, annotation]);
        onAnnotationCreate(annotation);
      }
      
      setCurrentPath([]);
      setIsDrawing(false);
    }
  };

  const finishPolygon = () => {
    if (currentPath.length >= 3) {
      const annotation: Annotation = {
        id: `polygon-${Date.now()}`,
        type: 'POLYGON',
        data: {
          points: currentPath,
          label: labelText || 'Polygon'
        },
        confidence,
        notes
      };
      setAnnotations(prev => [...prev, annotation]);
      onAnnotationCreate(annotation);
    }
    setCurrentPath([]);
    setIsDrawing(false);
  };

  const handleDeleteAnnotation = (id: string) => {
    setAnnotations(prev => prev.filter(ann => ann.id !== id));
    onAnnotationDelete(id);
    setSelectedAnnotation(null);
  };

  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev * 1.2, 5));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev / 1.2, 0.1));
  };

  const handleResetView = () => {
    setZoom(1);
    setStagePos({ x: 0, y: 0 });
  };

  const renderAnnotation = (annotation: Annotation) => {
    if (!showAnnotations && !annotation.isTemporary) return null;

    const isSelected = selectedAnnotation === annotation.id;
    const color = isSelected ? '#ff6b6b' : '#4ecdc4';
    const opacity = annotation.isTemporary ? 0.7 : 1;

    switch (annotation.type) {
      case 'BOUNDING_BOX':
        return (
          <Rect
            key={annotation.id}
            x={annotation.data.x}
            y={annotation.data.y}
            width={annotation.data.width}
            height={annotation.data.height}
            stroke={color}
            strokeWidth={2}
            fill="transparent"
            opacity={opacity}
            onClick={() => setSelectedAnnotation(annotation.id)}
            draggable={!readOnly}
          />
        );

      case 'POLYGON':
        return (
          <Line
            key={annotation.id}
            points={annotation.data.points.flatMap((p: Point) => [p.x, p.y])}
            stroke={color}
            strokeWidth={2}
            fill="rgba(78, 205, 196, 0.2)"
            closed
            opacity={opacity}
            onClick={() => setSelectedAnnotation(annotation.id)}
            draggable={!readOnly}
          />
        );

      case 'POINT':
        return (
          <Circle
            key={annotation.id}
            x={annotation.data.x}
            y={annotation.data.y}
            radius={5}
            fill={color}
            stroke="white"
            strokeWidth={2}
            opacity={opacity}
            onClick={() => setSelectedAnnotation(annotation.id)}
            draggable={!readOnly}
          />
        );

      case 'LINE':
        return (
          <Line
            key={annotation.id}
            points={annotation.data.points}
            stroke={color}
            strokeWidth={3}
            opacity={opacity}
            onClick={() => setSelectedAnnotation(annotation.id)}
            draggable={!readOnly}
          />
        );

      case 'MEASUREMENT':
        return (
          <React.Fragment key={annotation.id}>
            <Line
              points={annotation.data.points}
              stroke={color}
              strokeWidth={2}
              opacity={opacity}
              onClick={() => setSelectedAnnotation(annotation.id)}
              draggable={!readOnly}
            />
            <Text
              x={annotation.data.points[0]}
              y={annotation.data.points[1] - 20}
              text={annotation.data.label}
              fontSize={12}
              fill={color}
              opacity={opacity}
            />
          </React.Fragment>
        );

      case 'TEXT':
        return (
          <Text
            key={annotation.id}
            x={annotation.data.x}
            y={annotation.data.y}
            text={annotation.data.text}
            fontSize={14}
            fill={color}
            opacity={opacity}
            onClick={() => setSelectedAnnotation(annotation.id)}
            draggable={!readOnly}
          />
        );

      default:
        return null;
    }
  };

  const selectedToolInfo = {
    'select': { icon: MousePointer, name: 'Select', key: '1' },
    'rectangle': { icon: Square, name: 'Rectangle', key: '2' },
    'polygon': { icon: Pencil, name: 'Polygon', key: '3' },
    'point': { icon: CircleIcon, name: 'Point', key: '4' },
    'line': { icon: Pencil, name: 'Line', key: '5' },
    'text': { icon: Type, name: 'Text', key: '6' },
    'measurement': { icon: Ruler, name: 'Measurement', key: '7' }
  };

  return (
    <Card className="h-100">
      <Card.Header className="py-2">
        <Row className="align-items-center">
          <Col md={6}>
            <ButtonGroup size="sm">
              {Object.entries(selectedToolInfo).map(([tool, info]) => {
                const IconComponent = info.icon;
                return (
                  <Button
                    key={tool}
                    variant={selectedTool === tool ? 'primary' : 'outline-primary'}
                    onClick={() => setSelectedTool(tool as ToolType)}
                    disabled={readOnly}
                    title={`${info.name} (${info.key})`}
                  >
                    <IconComponent size={16} />
                  </Button>
                );
              })}
            </ButtonGroup>
          </Col>
          
          <Col md={6} className="text-end">
            <ButtonGroup size="sm" className="me-2">
              <Button variant="outline-secondary" onClick={handleZoomOut}>
                <ZoomOut size={16} />
              </Button>
              <Button variant="outline-secondary" onClick={handleResetView}>
                <RotateCcw size={16} />
              </Button>
              <Button variant="outline-secondary" onClick={handleZoomIn}>
                <ZoomIn size={16} />
              </Button>
            </ButtonGroup>
            
            <ButtonGroup size="sm">
              <Button
                variant={showAnnotations ? 'success' : 'outline-secondary'}
                onClick={() => setShowAnnotations(!showAnnotations)}
              >
                {showAnnotations ? <Eye size={16} /> : <EyeOff size={16} />}
              </Button>
              {isDrawing && selectedTool === 'polygon' && (
                <Button variant="primary" onClick={finishPolygon}>
                  Finish Polygon
                </Button>
              )}
            </ButtonGroup>
          </Col>
        </Row>
      </Card.Header>

      <Card.Body className="p-0 position-relative">
        {/* Annotation Controls */}
        <div className="position-absolute top-0 start-0 m-3 bg-white rounded p-2 shadow-sm" style={{ zIndex: 10 }}>
          <Form.Group className="mb-2">
            <Form.Label className="small mb-1">Label</Form.Label>
            <Form.Control
              size="sm"
              type="text"
              value={labelText}
              onChange={(e) => setLabelText(e.target.value)}
              placeholder="Enter label..."
              disabled={readOnly}
            />
          </Form.Group>
          
          <Form.Group className="mb-2">
            <Form.Label className="small mb-1">Confidence</Form.Label>
            <Form.Range
              min={0}
              max={1}
              step={0.1}
              value={confidence}
              onChange={(e) => setConfidence(Number(e.target.value))}
              disabled={readOnly}
            />
            <div className="small text-muted">{(confidence * 100).toFixed(0)}%</div>
          </Form.Group>
        </div>

        {/* Annotation Stats */}
        <div className="position-absolute top-0 end-0 m-3 bg-white rounded p-2 shadow-sm" style={{ zIndex: 10 }}>
          <div className="small text-muted mb-1">Annotations</div>
          <Badge bg="primary">{annotations.filter(a => !a.isTemporary).length}</Badge>
          {selectedAnnotation && (
            <div className="mt-2">
              <Button
                size="sm"
                variant="danger"
                onClick={() => handleDeleteAnnotation(selectedAnnotation)}
                disabled={readOnly}
              >
                Delete
              </Button>
            </div>
          )}
        </div>

        {/* Canvas */}
        <div id="annotation-container" className="w-100" style={{ height: '600px', overflow: 'hidden' }}>
          <Stage
            ref={stageRef}
            width={stageSize.width}
            height={stageSize.height}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            scaleX={zoom}
            scaleY={zoom}
            x={stagePos.x}
            y={stagePos.y}
            draggable={selectedTool === 'select'}
            onDragEnd={(e) => setStagePos({ x: e.target.x(), y: e.target.y() })}
          >
            <Layer>
              {image && (
                <KonvaImage
                  image={image}
                  width={image.width}
                  height={image.height}
                />
              )}
              
              {/* Render annotations */}
              {annotations.map(renderAnnotation)}
              
              {/* Render current drawing path for polygon */}
              {selectedTool === 'polygon' && currentPath.length > 0 && (
                <Line
                  points={currentPath.flatMap(p => [p.x, p.y])}
                  stroke="#ff6b6b"
                  strokeWidth={2}
                  dash={[5, 5]}
                />
              )}
              
              {/* Render current drawing path for line/measurement */}
              {(selectedTool === 'line' || selectedTool === 'measurement') && currentPath.length > 0 && (
                <Line
                  points={currentPath.flatMap(p => [p.x, p.y])}
                  stroke="#ff6b6b"
                  strokeWidth={2}
                  dash={[5, 5]}
                />
              )}
            </Layer>
          </Stage>
        </div>

        {/* Instructions */}
        <div className="position-absolute bottom-0 start-0 end-0 bg-dark bg-opacity-75 text-white p-2">
          <div className="small">
            {selectedTool === 'select' && 'Click to select annotations. Drag to move the canvas.'}
            {selectedTool === 'rectangle' && 'Click and drag to create rectangles for room detection.'}
            {selectedTool === 'polygon' && 'Click points to create polygons. Press Finish or double-click to complete.'}
            {selectedTool === 'point' && 'Click to place point annotations.'}
            {selectedTool === 'line' && 'Click two points to create lines.'}
            {selectedTool === 'text' && 'Click to place text annotations.'}
            {selectedTool === 'measurement' && 'Click two points to create measurements.'}
          </div>
        </div>
      </Card.Body>

      <Card.Footer className="py-2">
        <Row>
          <Col>
            <small className="text-muted">
              Zoom: {(zoom * 100).toFixed(0)}% | 
              Annotations: {annotations.filter(a => !a.isTemporary).length} | 
              Tool: {selectedToolInfo[selectedTool].name}
            </small>
          </Col>
          <Col className="text-end">
            <small className="text-muted">
              Use keyboard shortcuts 1-7 to switch tools. Delete key to remove selected annotation.
            </small>
          </Col>
        </Row>
      </Card.Footer>
    </Card>
  );
};

export default AnnotationCanvas;