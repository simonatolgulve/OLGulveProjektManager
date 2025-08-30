'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Card, Button, Alert, Spinner, Badge, Overlay, Tooltip } from 'react-bootstrap';

interface Room {
  id: string;
  name: string;
  type: string;
  area: number;
  polygon?: { x: number; y: number }[];
  bbox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  confidence: number;
  color?: string;
  metadata?: any;
}

interface ObjectDetection {
  id: string;
  type: 'door' | 'window' | 'fixture' | 'stairs' | 'elevator';
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  confidence: number;
  metadata?: any;
}

interface ProcessedDocument {
  documentId: string;
  documentName: string;
  status: string;
  processedImageUrl?: string;
  originalImageUrl?: string;
  results: {
    rooms: Room[];
    objects: ObjectDetection[];
    confidence: number;
  };
}

interface InteractiveDocumentViewerProps {
  documentId: string;
  onRoomSelect?: (room: Room) => void;
  onObjectSelect?: (object: ObjectDetection) => void;
  selectedRoomId?: string;
  highlightLowConfidence?: boolean;
  confidenceThreshold?: number;
  className?: string;
}

const CONFIDENCE_COLORS = {
  high: '#28a745', // Green
  medium: '#ffc107', // Yellow
  low: '#dc3545', // Red
  critical: '#6f42c1' // Purple
};

const getConfidenceLevel = (confidence: number): keyof typeof CONFIDENCE_COLORS => {
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.6) return 'medium';
  if (confidence >= 0.4) return 'low';
  return 'critical';
};

export function InteractiveDocumentViewer({
  documentId,
  onRoomSelect,
  onObjectSelect,
  selectedRoomId,
  highlightLowConfidence = true,
  confidenceThreshold = 0.7,
  className
}: InteractiveDocumentViewerProps) {
  const [documentData, setDocumentData] = useState<ProcessedDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [hoveredRoom, setHoveredRoom] = useState<string | null>(null);
  const [hoveredObject, setHoveredObject] = useState<string | null>(null);
  const [imageScale, setImageScale] = useState(1);
  const [imageOffset, setImageOffset] = useState({ x: 0, y: 0 });
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load document data
  useEffect(() => {
    const loadDocumentData = async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/proxy/documents/${documentId}/processed?includeImage=true`);
        
        if (!response.ok) {
          throw new Error(`Failed to load document: ${response.status}`);
        }
        
        const data = await response.json();
        setDocumentData(data);
        setError(null);
      } catch (err) {
        console.error('Failed to load document data:', err);
        setError(err instanceof Error ? err.message : 'Failed to load document');
      } finally {
        setLoading(false);
      }
    };

    if (documentId) {
      loadDocumentData();
    }
  }, [documentId]);

  // Draw overlays on canvas
  const drawOverlays = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    
    if (!canvas || !image || !documentData) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size to match displayed image size
    const rect = image.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Calculate scale factors
    const scaleX = rect.width / image.naturalWidth;
    const scaleY = rect.height / image.naturalHeight;
    
    // Draw room overlays
    documentData.results.rooms.forEach(room => {
      if (room.polygon && room.polygon.length > 0) {
        ctx.beginPath();
        
        // Draw polygon
        room.polygon.forEach((point, index) => {
          const x = point.x * scaleX;
          const y = point.y * scaleY;
          
          if (index === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        });
        ctx.closePath();
        
        // Set style based on confidence and selection state
        const confidenceLevel = getConfidenceLevel(room.confidence);
        const isSelected = selectedRoomId === room.id;
        const isHovered = hoveredRoom === room.id;
        const isLowConfidence = highlightLowConfidence && room.confidence < confidenceThreshold;
        
        if (isLowConfidence) {
          ctx.strokeStyle = CONFIDENCE_COLORS.critical;
          ctx.lineWidth = 3;
          ctx.setLineDash([5, 5]);
        } else {
          ctx.strokeStyle = room.color || CONFIDENCE_COLORS[confidenceLevel];
          ctx.lineWidth = isSelected ? 4 : isHovered ? 3 : 2;
          ctx.setLineDash([]);
        }
        
        // Fill with semi-transparent color
        const fillColor = room.color || CONFIDENCE_COLORS[confidenceLevel];
        ctx.fillStyle = `${fillColor}${isSelected ? '40' : isHovered ? '30' : '20'}`;
        
        ctx.stroke();
        ctx.fill();
        
        // Draw room label
        if (room.polygon.length > 0) {
          const centerX = room.polygon.reduce((sum, p) => sum + p.x, 0) / room.polygon.length * scaleX;
          const centerY = room.polygon.reduce((sum, p) => sum + p.y, 0) / room.polygon.length * scaleY;
          
          ctx.font = '14px Arial';
          ctx.fillStyle = isSelected || isHovered ? '#000' : '#333';
          ctx.textAlign = 'center';
          ctx.fillText(room.name, centerX, centerY - 10);
          
          if (isLowConfidence || isHovered || isSelected) {
            ctx.font = '12px Arial';
            ctx.fillText(`${Math.round(room.confidence * 100)}%`, centerX, centerY + 10);
          }
        }
      } else if (room.bbox) {
        // Draw bounding box if polygon not available
        const x = room.bbox.x * scaleX;
        const y = room.bbox.y * scaleY;
        const width = room.bbox.width * scaleX;
        const height = room.bbox.height * scaleY;
        
        const confidenceLevel = getConfidenceLevel(room.confidence);
        const isSelected = selectedRoomId === room.id;
        const isHovered = hoveredRoom === room.id;
        const isLowConfidence = highlightLowConfidence && room.confidence < confidenceThreshold;
        
        ctx.strokeStyle = isLowConfidence ? CONFIDENCE_COLORS.critical : (room.color || CONFIDENCE_COLORS[confidenceLevel]);
        ctx.lineWidth = isSelected ? 4 : isHovered ? 3 : 2;
        ctx.setLineDash(isLowConfidence ? [5, 5] : []);
        
        ctx.strokeRect(x, y, width, height);
        
        // Draw label
        ctx.font = '14px Arial';
        ctx.fillStyle = isSelected || isHovered ? '#000' : '#333';
        ctx.textAlign = 'center';
        ctx.fillText(room.name, x + width / 2, y + height / 2);
      }
    });
    
    // Draw object overlays
    documentData.results.objects.forEach(obj => {
      if (obj.bbox) {
        const x = obj.bbox.x * scaleX;
        const y = obj.bbox.y * scaleY;
        const width = obj.bbox.width * scaleX;
        const height = obj.bbox.height * scaleY;
        
        const confidenceLevel = getConfidenceLevel(obj.confidence);
        const isHovered = hoveredObject === obj.id;
        const isLowConfidence = highlightLowConfidence && obj.confidence < confidenceThreshold;
        
        ctx.strokeStyle = isLowConfidence ? CONFIDENCE_COLORS.critical : CONFIDENCE_COLORS[confidenceLevel];
        ctx.lineWidth = isHovered ? 3 : 2;
        ctx.setLineDash(isLowConfidence ? [3, 3] : []);
        
        ctx.strokeRect(x, y, width, height);
        
        // Draw object icon/label
        ctx.font = '12px Arial';
        ctx.fillStyle = isHovered ? '#000' : '#666';
        ctx.textAlign = 'center';
        const label = obj.type.charAt(0).toUpperCase() + obj.type.slice(1);
        ctx.fillText(label, x + width / 2, y - 5);
        
        if (isLowConfidence || isHovered) {
          ctx.font = '10px Arial';
          ctx.fillText(`${Math.round(obj.confidence * 100)}%`, x + width / 2, y + height + 15);
        }
      }
    });
  }, [documentData, selectedRoomId, hoveredRoom, hoveredObject, highlightLowConfidence, confidenceThreshold]);

  // Handle image load
  const handleImageLoad = () => {
    setImageLoaded(true);
    drawOverlays();
  };

  // Redraw when dependencies change
  useEffect(() => {
    if (imageLoaded) {
      drawOverlays();
    }
  }, [imageLoaded, drawOverlays]);

  // Handle canvas clicks
  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!documentData || !imageRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    // Convert to image coordinates
    const scaleX = imageRef.current.naturalWidth / rect.width;
    const scaleY = imageRef.current.naturalHeight / rect.height;
    const imageX = x * scaleX;
    const imageY = y * scaleY;
    
    // Check if click is within any room
    for (const room of documentData.results.rooms) {
      if (room.polygon && room.polygon.length > 0) {
        // Point-in-polygon test
        let inside = false;
        for (let i = 0, j = room.polygon.length - 1; i < room.polygon.length; j = i++) {
          const xi = room.polygon[i].x;
          const yi = room.polygon[i].y;
          const xj = room.polygon[j].x;
          const yj = room.polygon[j].y;
          
          if (((yi > imageY) !== (yj > imageY)) && (imageX < (xj - xi) * (imageY - yi) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
        
        if (inside) {
          onRoomSelect?.(room);
          return;
        }
      } else if (room.bbox) {
        // Check bounding box
        if (imageX >= room.bbox.x && 
            imageX <= room.bbox.x + room.bbox.width &&
            imageY >= room.bbox.y &&
            imageY <= room.bbox.y + room.bbox.height) {
          onRoomSelect?.(room);
          return;
        }
      }
    }
    
    // Check if click is within any object
    for (const obj of documentData.results.objects) {
      if (obj.bbox &&
          imageX >= obj.bbox.x && 
          imageX <= obj.bbox.x + obj.bbox.width &&
          imageY >= obj.bbox.y &&
          imageY <= obj.bbox.y + obj.bbox.height) {
        onObjectSelect?.(obj);
        return;
      }
    }
  };

  // Handle mouse move for hover effects
  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!documentData || !imageRef.current) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    // Convert to image coordinates
    const scaleX = imageRef.current.naturalWidth / rect.width;
    const scaleY = imageRef.current.naturalHeight / rect.height;
    const imageX = x * scaleX;
    const imageY = y * scaleY;
    
    let foundRoom = null;
    let foundObject = null;
    
    // Check rooms
    for (const room of documentData.results.rooms) {
      if (room.polygon && room.polygon.length > 0) {
        let inside = false;
        for (let i = 0, j = room.polygon.length - 1; i < room.polygon.length; j = i++) {
          const xi = room.polygon[i].x;
          const yi = room.polygon[i].y;
          const xj = room.polygon[j].x;
          const yj = room.polygon[j].y;
          
          if (((yi > imageY) !== (yj > imageY)) && (imageX < (xj - xi) * (imageY - yi) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
        
        if (inside) {
          foundRoom = room.id;
          break;
        }
      } else if (room.bbox) {
        if (imageX >= room.bbox.x && 
            imageX <= room.bbox.x + room.bbox.width &&
            imageY >= room.bbox.y &&
            imageY <= room.bbox.y + room.bbox.height) {
          foundRoom = room.id;
          break;
        }
      }
    }
    
    // Check objects if no room found
    if (!foundRoom) {
      for (const obj of documentData.results.objects) {
        if (obj.bbox &&
            imageX >= obj.bbox.x && 
            imageX <= obj.bbox.x + obj.bbox.width &&
            imageY >= obj.bbox.y &&
            imageY <= obj.bbox.y + obj.bbox.height) {
          foundObject = obj.id;
          break;
        }
      }
    }
    
    setHoveredRoom(foundRoom);
    setHoveredObject(foundObject);
  };

  if (loading) {
    return (
      <Card className={className}>
        <Card.Body className="d-flex align-items-center justify-content-center" style={{ minHeight: '400px' }}>
          <div className="text-center">
            <Spinner animation="border" variant="primary" className="mb-3" />
            <h5>Indlæser dokument...</h5>
            <p className="text-muted">Henter AI-resultater og billede</p>
          </div>
        </Card.Body>
      </Card>
    );
  }

  if (error || !documentData) {
    return (
      <Card className={className}>
        <Card.Body>
          <Alert variant="danger">
            <Alert.Heading>Fejl ved indlæsning</Alert.Heading>
            <p>{error || 'Kunne ikke indlæse dokument data'}</p>
            <Button 
              variant="outline-danger" 
              size="sm"
              onClick={() => window.location.reload()}
            >
              Prøv igen
            </Button>
          </Alert>
        </Card.Body>
      </Card>
    );
  }

  const lowConfidenceRooms = documentData.results.rooms.filter(r => r.confidence < confidenceThreshold);
  const lowConfidenceObjects = documentData.results.objects.filter(o => o.confidence < confidenceThreshold);

  return (
    <Card className={className}>
      <Card.Header>
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <h6 className="mb-0">{documentData.documentName}</h6>
            <small className="text-muted">
              {documentData.results.rooms.length} rum, {documentData.results.objects.length} objekter
            </small>
          </div>
          <div className="d-flex gap-2">
            <Badge bg="success">Tillid: {Math.round(documentData.results.confidence * 100)}%</Badge>
            {(lowConfidenceRooms.length > 0 || lowConfidenceObjects.length > 0) && (
              <Badge bg="warning">
                {lowConfidenceRooms.length + lowConfidenceObjects.length} lav tillid
              </Badge>
            )}
          </div>
        </div>
      </Card.Header>
      <Card.Body className="p-0">
        <div 
          ref={containerRef}
          style={{ 
            position: 'relative',
            overflow: 'hidden',
            minHeight: '400px'
          }}
        >
          {/* Background image */}
          {documentData.processedImageUrl && (
            <img
              ref={imageRef}
              src={documentData.processedImageUrl}
              alt={documentData.documentName}
              style={{
                width: '100%',
                height: 'auto',
                display: 'block'
              }}
              onLoad={handleImageLoad}
              onError={() => setError('Kunne ikke indlæse billede')}
            />
          )}
          
          {/* Overlay canvas */}
          <canvas
            ref={canvasRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              cursor: 'pointer',
              pointerEvents: 'all'
            }}
            onClick={handleCanvasClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => {
              setHoveredRoom(null);
              setHoveredObject(null);
            }}
          />
        </div>
        
        {/* Legend */}
        <div className="p-3 border-top">
          <div className="d-flex flex-wrap gap-3 align-items-center">
            <small className="fw-bold text-muted">LEGEND:</small>
            <div className="d-flex align-items-center gap-1">
              <div style={{ width: '12px', height: '12px', backgroundColor: CONFIDENCE_COLORS.high, borderRadius: '2px' }}></div>
              <small>Høj tillid (≥80%)</small>
            </div>
            <div className="d-flex align-items-center gap-1">
              <div style={{ width: '12px', height: '12px', backgroundColor: CONFIDENCE_COLORS.medium, borderRadius: '2px' }}></div>
              <small>Medium tillid (≥60%)</small>
            </div>
            <div className="d-flex align-items-center gap-1">
              <div style={{ width: '12px', height: '12px', backgroundColor: CONFIDENCE_COLORS.low, borderRadius: '2px' }}></div>
              <small>Lav tillid (≥40%)</small>
            </div>
            <div className="d-flex align-items-center gap-1">
              <div style={{ width: '12px', height: '3px', backgroundColor: CONFIDENCE_COLORS.critical, borderRadius: '2px', border: '1px dashed' }}></div>
              <small>Kritisk lav (&lt;40%)</small>
            </div>
          </div>
          {highlightLowConfidence && (lowConfidenceRooms.length > 0 || lowConfidenceObjects.length > 0) && (
            <Alert variant="info" className="mt-2 mb-0">
              <small>
                <strong>💡 Tips:</strong> Elementer med stiplede linjer har lav AI-tillid og kræver manuel gennemgang.
                Klik på et element for at vælge det.
              </small>
            </Alert>
          )}
        </div>
      </Card.Body>
    </Card>
  );
}
