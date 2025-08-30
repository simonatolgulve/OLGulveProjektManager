'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { Card, Badge, Button, ButtonGroup, Row, Col, Accordion, Offcanvas } from 'react-bootstrap';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

// Set up PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

export interface Room {
  id: string;
  name: string;
  type: 'LIVING_ROOM' | 'BEDROOM' | 'KITCHEN' | 'BATHROOM' | 'HALLWAY' | 'OTHER';
  area?: number;
  confidence?: number;
  polygon: { x: number; y: number }[];
  measurements?: {
    length: number;
    width: number;
    perimeter: number;
  };
  materials?: string[];
  notes?: string;
}

export interface PlanDocument {
  id: string;
  fileName: string;
  originalName: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  url?: string;
  rooms?: Room[];
  analysisResults?: {
    totalArea: number;
    roomCount: number;
    confidence: number;
    detectedMaterials: string[];
  };
}

export interface PlanViewerProps {
  /** The plan document to display */
  document: PlanDocument;
  /** Whether to show editing controls */
  editable?: boolean;
  /** Callback when a room is selected */
  onRoomSelect?: (room: Room) => void;
  /** Callback when room properties are updated */
  onRoomUpdate?: (roomId: string, updates: Partial<Room>) => void;
  /** Current selected room ID */
  selectedRoomId?: string;
  /** CSS class name for styling */
  className?: string;
}

const roomTypeConfig = {
  LIVING_ROOM: { label: 'Stue', color: '#4CAF50', icon: '🛋️' },
  BEDROOM: { label: 'Soveværelse', color: '#2196F3', icon: '🛏️' },
  KITCHEN: { label: 'Køkken', color: '#FF9800', icon: '🍳' },
  BATHROOM: { label: 'Badeværelse', color: '#9C27B0', icon: '🛁' },
  HALLWAY: { label: 'Gang', color: '#607D8B', icon: '🚪' },
  OTHER: { label: 'Andet', color: '#795548', icon: '📦' }
};

export const PlanViewer: React.FC<PlanViewerProps> = ({
  document,
  editable = false,
  onRoomSelect,
  onRoomUpdate,
  selectedRoomId,
  className = ''
}) => {
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showRoomOverlays, setShowRoomOverlays] = useState<boolean>(true);
  const [hoveredRoomId, setHoveredRoomId] = useState<string | null>(null);
  const [pageScale, setPageScale] = useState<number>(1);
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [showMobileRoomPanel, setShowMobileRoomPanel] = useState<boolean>(false);
  const [touchStartTime, setTouchStartTime] = useState<number>(0);
  
  // Responsive behavior detection
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const pageRef = useRef<HTMLDivElement>(null);

  const handleDocumentLoadSuccess = useCallback(({ numPages: pages }: { numPages: number }) => {
    setNumPages(pages);
    setIsLoading(false);
    setError(null);
  }, []);

  const handleDocumentLoadError = useCallback((error: Error) => {
    setIsLoading(false);
    setError('Failed to load PDF document');
    console.error('PDF load error:', error);
  }, []);

  const handlePageLoadSuccess = useCallback((page: any) => {
    const viewport = page.getViewport({ scale: 1 });
    setPageDimensions({ width: viewport.width, height: viewport.height });
  }, []);

  // Room selection handling with mobile optimization
  const handleRoomClick = useCallback((room: Room, event: React.MouseEvent) => {
    event.stopPropagation();
    if (onRoomSelect) {
      onRoomSelect(room);
    }
    // On mobile, show room panel when room is selected
    if (isMobile) {
      setShowMobileRoomPanel(true);
    }
  }, [onRoomSelect, isMobile]);
  
  // Touch handling for mobile gestures
  const handleTouchStart = useCallback(() => {
    setTouchStartTime(Date.now());
  }, []);
  
  const handleTouchEnd = useCallback(() => {
    const touchDuration = Date.now() - touchStartTime;
    // If it's a quick tap (less than 200ms), consider it a selection gesture
    if (touchDuration < 200 && isMobile && document.rooms && document.rooms.length > 0) {
      setShowMobileRoomPanel(true);
    }
  }, [touchStartTime, isMobile, document.rooms]);

  // Convert polygon coordinates to SVG path
  const getRoomPath = useCallback((polygon: { x: number; y: number }[], scale: number = 1) => {
    if (!polygon || polygon.length === 0) return '';
    
    const scaledPolygon = polygon.map(point => ({
      x: point.x * scale,
      y: point.y * scale
    }));

    const pathData = scaledPolygon.map((point, index) => {
      return `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`;
    }).join(' ') + ' Z';

    return pathData;
  }, []);

  // Room overlay component
  const RoomOverlay = ({ room, scale }: { room: Room; scale: number }) => {
    const isSelected = selectedRoomId === room.id;
    const isHovered = hoveredRoomId === room.id;
    const roomConfig = roomTypeConfig[room.type];
    
    const fillOpacity = isSelected ? 0.4 : isHovered ? 0.3 : 0.2;
    const strokeWidth = isSelected ? 3 : isHovered ? 2 : 1;

    return (
      <g
        key={room.id}
        style={{ cursor: editable ? 'pointer' : 'default' }}
        onMouseEnter={() => setHoveredRoomId(room.id)}
        onMouseLeave={() => setHoveredRoomId(null)}
        onClick={(e) => handleRoomClick(room, e as any)}
      >
        <path
          d={getRoomPath(room.polygon, scale)}
          fill={roomConfig.color}
          fillOpacity={fillOpacity}
          stroke={roomConfig.color}
          strokeWidth={strokeWidth}
          strokeOpacity={0.8}
        />
        
        {/* Room label */}
        {room.polygon.length > 0 && (
          <text
            x={room.polygon.reduce((sum, p) => sum + p.x, 0) / room.polygon.length * scale}
            y={room.polygon.reduce((sum, p) => sum + p.y, 0) / room.polygon.length * scale}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={12 * scale}
            fill="#333"
            fontWeight={isSelected ? 'bold' : 'normal'}
            style={{ pointerEvents: 'none' }}
          >
            {roomConfig.icon} {room.name}
            {room.area && (
              <tspan x={room.polygon.reduce((sum, p) => sum + p.x, 0) / room.polygon.length * scale} dy="16">
                {room.area.toFixed(1)}m²
              </tspan>
            )}
          </text>
        )}
      </g>
    );
  };

  // Navigation controls
  const goToNextPage = useCallback(() => {
    setCurrentPage(prev => Math.min(prev + 1, numPages));
  }, [numPages]);

  const goToPreviousPage = useCallback(() => {
    setCurrentPage(prev => Math.max(prev - 1, 1));
  }, []);

  return (
    <div className={`plan-viewer ${className} ${isMobile ? 'mobile' : ''}`} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Header with controls */}
      <Card className={`mb-${isMobile ? '2' : '3'}`}>
        <Card.Body className={`py-${isMobile ? '2' : '2'}`}>
          <Row className="align-items-center">
            <Col>
              <div className={`d-flex align-items-center ${isMobile ? 'gap-2' : 'gap-3'}`}>
                <h6 className="mb-0" style={{ fontSize: isMobile ? '0.9rem' : '1rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: isMobile ? '150px' : 'none' }}>
                  {isMobile && document.originalName.length > 15 ? 
                    document.originalName.substring(0, 15) + '...' : 
                    document.originalName
                  }
                </h6>
                <Badge bg={document.status === 'COMPLETED' ? 'success' : 'warning'} style={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}>
                  {isMobile ? (document.status === 'COMPLETED' ? '✓' : '...') : document.status}
                </Badge>
                {document.analysisResults && !isMobile && (
                  <Badge bg="info">
                    {document.analysisResults.roomCount} rum • {document.analysisResults.totalArea.toFixed(1)}m²
                  </Badge>
                )}
              </div>
            </Col>
            <Col xs="auto">
              <div className={`d-flex align-items-center ${isMobile ? 'gap-1' : 'gap-2'}`}>
                {/* Mobile room list button */}
                {isMobile && document.rooms && document.rooms.length > 0 && (
                  <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={() => setShowMobileRoomPanel(true)}
                    className="touch-target"
                  >
                    🏠 {document.analysisResults?.roomCount || document.rooms.length}
                  </Button>
                )}
                
                {/* Page navigation */}
                {numPages > 1 && (
                  <ButtonGroup size="sm">
                    <Button
                      variant="outline-secondary"
                      onClick={goToPreviousPage}
                      disabled={currentPage <= 1}
                      className="touch-target"
                    >
                      {isMobile ? '←' : '← Forrige'}
                    </Button>
                    {!isMobile && (
                      <Button variant="outline-secondary" disabled>
                        Side {currentPage} af {numPages}
                      </Button>
                    )}
                    <Button
                      variant="outline-secondary"
                      onClick={goToNextPage}
                      disabled={currentPage >= numPages}
                      className="touch-target"
                    >
                      {isMobile ? '→' : 'Næste →'}
                    </Button>
                  </ButtonGroup>
                )}
                
                {/* Toggle overlays */}
                <Button
                  variant={showRoomOverlays ? 'primary' : 'outline-secondary'}
                  size="sm"
                  onClick={() => setShowRoomOverlays(!showRoomOverlays)}
                  className="touch-target"
                >
                  {isMobile ? (showRoomOverlays ? '👁️' : '😵') : (showRoomOverlays ? '👁️ Skjul rum' : '👁️ Vis rum')}
                </Button>
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {/* Main viewer area */}
      <div style={{ flex: 1, display: 'flex', gap: isMobile ? '0' : '1rem' }}>
        {/* PDF Viewer */}
        <div style={{ 
          flex: 1, 
          position: 'relative', 
          border: '1px solid #dee2e6', 
          borderRadius: '0.375rem',
          touchAction: 'manipulation'
        }}>
          {isLoading && (
            <div className="d-flex justify-content-center align-items-center h-100">
              <div className="text-center">
                <div className="spinner-border text-primary mb-2" role="status">
                  <span className="visually-hidden">Loading...</span>
                </div>
                <div>Loading plan...</div>
              </div>
            </div>
          )}

          {error && (
            <div className="d-flex justify-content-center align-items-center h-100">
              <div className="text-center text-danger">
                <div style={{ fontSize: '2rem' }}>⚠️</div>
                <div>Error: {error}</div>
              </div>
            </div>
          )}

          {!isLoading && !error && document.url && (
            <TransformWrapper
              initialScale={isMobile ? 0.8 : 1}
              initialPositionX={0}
              initialPositionY={0}
              wheel={{ step: isMobile ? 0.05 : 0.1 }}
              minScale={isMobile ? 0.3 : 0.5}
              maxScale={isMobile ? 3 : 5}
              limitToBounds={false}
              doubleClick={{ disabled: !isMobile }}
              panning={{ excluded: isMobile ? [] : ['input', 'textarea', 'button', 'select'] }}
              onTransformed={(ref) => {
                setPageScale(ref.state.scale);
              }}
            >
              <TransformComponent
                wrapperStyle={{ width: '100%', height: '100%' }}
                contentStyle={{ width: '100%', height: '100%', position: 'relative' }}
              >
                <div
                  ref={pageRef}
                  style={{
                    position: 'relative',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    minHeight: '100%'
                  }}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                >
                  <Document
                    file={document.url}
                    onLoadSuccess={handleDocumentLoadSuccess}
                    onLoadError={handleDocumentLoadError}
                    loading=""
                  >
                    <div style={{ position: 'relative' }}>
                      <Page
                        pageNumber={currentPage}
                        onLoadSuccess={handlePageLoadSuccess}
                        renderAnnotationLayer={false}
                        renderTextLayer={false}
                        width={isMobile ? Math.min(window.innerWidth - 40, 400) : undefined}
                      />
                      
                      {/* Room overlays */}
                      {showRoomOverlays && document.rooms && document.rooms.length > 0 && pageDimensions && (
                        <svg
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            pointerEvents: editable ? 'auto' : 'none'
                          }}
                          viewBox={`0 0 ${pageDimensions.width} ${pageDimensions.height}`}
                          preserveAspectRatio="xMidYMid meet"
                        >
                          {document.rooms.map(room => (
                            <RoomOverlay key={room.id} room={room} scale={1} />
                          ))}
                        </svg>
                      )}
                    </div>
                  </Document>
                </div>
              </TransformComponent>
            </TransformWrapper>
          )}
        </div>

        {/* Desktop Properties Panel */}
        {!isMobile && document.rooms && document.rooms.length > 0 && (
          <div style={{ width: '300px', flexShrink: 0 }}>
            <Card>
              <Card.Header>
                <h6 className="mb-0">Rum oversigt</h6>
              </Card.Header>
              <Card.Body style={{ maxHeight: '500px', overflowY: 'auto' }}>
                <Accordion defaultActiveKey={selectedRoomId || undefined} flush>
                  {document.rooms.map(room => {
                    const roomConfig = roomTypeConfig[room.type];
                    const isSelected = selectedRoomId === room.id;
                    
                    return (
                      <Accordion.Item key={room.id} eventKey={room.id}>
                        <Accordion.Header>
                          <div className="d-flex align-items-center gap-2 w-100">
                            <span>{roomConfig.icon}</span>
                            <span className="fw-semibold">{room.name}</span>
                            <Badge 
                              bg="light" 
                              text="dark" 
                              style={{ backgroundColor: roomConfig.color + '20', color: roomConfig.color }}
                            >
                              {roomConfig.label}
                            </Badge>
                            {room.area && (
                              <span className="ms-auto text-muted small">
                                {room.area.toFixed(1)}m²
                              </span>
                            )}
                          </div>
                        </Accordion.Header>
                        <Accordion.Body>
                          <div className="space-y-3">
                            {room.area && (
                              <div>
                                <strong>Areal:</strong> {room.area.toFixed(1)}m²
                              </div>
                            )}
                            
                            {room.confidence && (
                              <div>
                                <strong>AI Tillid:</strong> {Math.round(room.confidence)}%
                                <div className="progress mt-1" style={{ height: '6px' }}>
                                  <div
                                    className={`progress-bar ${room.confidence > 80 ? 'bg-success' : room.confidence > 60 ? 'bg-warning' : 'bg-danger'}`}
                                    style={{ width: `${room.confidence}%` }}
                                  />
                                </div>
                              </div>
                            )}
                            
                            {room.measurements && (
                              <div>
                                <strong>Målinger:</strong>
                                <ul className="list-unstyled mb-0 mt-1">
                                  <li>Længde: {room.measurements.length.toFixed(1)}m</li>
                                  <li>Bredde: {room.measurements.width.toFixed(1)}m</li>
                                  <li>Omkreds: {room.measurements.perimeter.toFixed(1)}m</li>
                                </ul>
                              </div>
                            )}
                            
                            {room.materials && room.materials.length > 0 && (
                              <div>
                                <strong>Materialer:</strong>
                                <div className="mt-1">
                                  {room.materials.map((material, index) => (
                                    <Badge key={index} bg="secondary" className="me-1 mb-1">
                                      {material}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                            )}
                            
                            {room.notes && (
                              <div>
                                <strong>Noter:</strong>
                                <div className="mt-1 text-muted small">
                                  {room.notes}
                                </div>
                              </div>
                            )}
                            
                            {editable && (
                              <div className="mt-2">
                                <Button
                                  variant="outline-primary"
                                  size="sm"
                                  onClick={() => onRoomSelect?.(room)}
                                >
                                  ✏️ Rediger
                                </Button>
                              </div>
                            )}
                          </div>
                        </Accordion.Body>
                      </Accordion.Item>
                    );
                  })}
                </Accordion>
              </Card.Body>
            </Card>
          </div>
        )}
      </div>
      
      {/* Mobile Room Panel */}
      {isMobile && (
        <Offcanvas 
          show={showMobileRoomPanel} 
          onHide={() => setShowMobileRoomPanel(false)}
          placement="bottom"
          style={{ height: '70vh' }}
        >
          <Offcanvas.Header closeButton>
            <Offcanvas.Title style={{ fontSize: '1.125rem' }}>Rum oversigt</Offcanvas.Title>
          </Offcanvas.Header>
          <Offcanvas.Body style={{ padding: 'var(--space-3)', overflow: 'auto' }}>
            {document.rooms && document.rooms.length > 0 ? (
              <div className="d-flex flex-column gap-3">
                {document.rooms.map(room => {
                  const roomConfig = roomTypeConfig[room.type];
                  const isSelected = selectedRoomId === room.id;
                  
                  return (
                    <Card 
                      key={room.id} 
                      className={`touch-target ${isSelected ? 'border-primary' : ''}`}
                      onClick={() => handleRoomClick(room, {} as any)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Card.Body className="p-3">
                        <div className="d-flex justify-content-between align-items-start mb-2">
                          <div className="d-flex align-items-center gap-2">
                            <span style={{ fontSize: '1.25rem' }}>{roomConfig.icon}</span>
                            <div>
                              <div className="fw-semibold">{room.name}</div>
                              <Badge 
                                bg="light" 
                                text="dark" 
                                style={{ 
                                  backgroundColor: roomConfig.color + '20', 
                                  color: roomConfig.color,
                                  fontSize: '0.7rem'
                                }}
                              >
                                {roomConfig.label}
                              </Badge>
                            </div>
                          </div>
                          {room.area && (
                            <div className="text-end">
                              <div className="fw-bold">{room.area.toFixed(1)}m²</div>
                            </div>
                          )}
                        </div>
                        
                        {room.confidence && (
                          <div className="mb-2">
                            <div className="d-flex justify-content-between align-items-center mb-1">
                              <span style={{ fontSize: '0.875rem' }}>AI Tillid:</span>
                              <span style={{ fontSize: '0.875rem' }}>{Math.round(room.confidence)}%</span>
                            </div>
                            <div className="progress" style={{ height: '4px' }}>
                              <div
                                className={`progress-bar ${room.confidence > 80 ? 'bg-success' : room.confidence > 60 ? 'bg-warning' : 'bg-danger'}`}
                                style={{ width: `${room.confidence}%` }}
                              />
                            </div>
                          </div>
                        )}
                        
                        {room.materials && room.materials.length > 0 && (
                          <div>
                            <div style={{ fontSize: '0.875rem', marginBottom: '0.25rem' }}>Materialer:</div>
                            <div>
                              {room.materials.slice(0, 3).map((material, index) => (
                                <Badge key={index} bg="secondary" className="me-1 mb-1" style={{ fontSize: '0.7rem' }}>
                                  {material}
                                </Badge>
                              ))}
                              {room.materials.length > 3 && (
                                <Badge bg="light" text="dark" style={{ fontSize: '0.7rem' }}>
                                  +{room.materials.length - 3} mere
                                </Badge>
                              )}
                            </div>
                          </div>
                        )}
                      </Card.Body>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className="text-center text-muted">
                <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>🏠</div>
                <p>Ingen rum fundet endnu</p>
              </div>
            )}
          </Offcanvas.Body>
        </Offcanvas>
      )}
    </div>
  );
};

export default PlanViewer;