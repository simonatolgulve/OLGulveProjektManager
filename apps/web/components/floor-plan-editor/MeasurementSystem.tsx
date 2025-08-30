'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, ButtonGroup, Badge, Form, InputGroup, Dropdown } from 'react-bootstrap';

export interface MeasurementLine {
  id: string;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
  distance: number;
  label?: string;
  color?: string;
  type?: 'linear' | 'area' | 'perimeter';
  roomId?: string;
  notes?: string;
  timestamp: number;
}

export interface Annotation {
  id: string;
  position: { x: number; y: number };
  text: string;
  color?: string;
  fontSize?: number;
  isEditing?: boolean;
  type?: 'note' | 'dimension' | 'warning' | 'info';
  roomId?: string;
  timestamp: number;
}

interface MeasurementSystemProps {
  measurements: MeasurementLine[];
  annotations: Annotation[];
  onMeasurementUpdate: (measurements: MeasurementLine[]) => void;
  onAnnotationUpdate: (annotations: Annotation[]) => void;
  selectedTool: string;
  currentScale: number;
  rooms?: Array<{ id: string; name: string; color?: string }>;
}

const measurementTypes = {
  linear: { icon: '📏', label: 'Linear', color: '#FF5722' },
  area: { icon: '📊', label: 'Areal', color: '#4CAF50' },
  perimeter: { icon: '⭕', label: 'Omkreds', color: '#2196F3' }
};

const annotationTypes = {
  note: { icon: '📝', label: 'Note', color: '#FFC107' },
  dimension: { icon: '📐', label: 'Dimension', color: '#FF5722' },
  warning: { icon: '⚠️', label: 'Advarsel', color: '#FF6B6B' },
  info: { icon: 'ℹ️', label: 'Information', color: '#74C0FC' }
};

export default function MeasurementSystem({
  measurements,
  annotations,
  onMeasurementUpdate,
  onAnnotationUpdate,
  selectedTool,
  currentScale,
  rooms = []
}: MeasurementSystemProps) {
  const [activeTab, setActiveTab] = useState<'measurements' | 'annotations'>('measurements');
  const [filterType, setFilterType] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'timestamp' | 'distance' | 'type'>('timestamp');
  const [editingAnnotation, setEditingAnnotation] = useState<string | null>(null);
  const [annotationText, setAnnotationText] = useState('');

  // Calculate statistics
  const totalDistance = measurements.reduce((sum, m) => sum + m.distance, 0);
  const averageDistance = measurements.length > 0 ? totalDistance / measurements.length : 0;
  const measurementsByType = measurements.reduce((acc, m) => {
    acc[m.type || 'linear'] = (acc[m.type || 'linear'] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const filteredMeasurements = measurements
    .filter(m => filterType === 'all' || m.type === filterType)
    .sort((a, b) => {
      switch (sortBy) {
        case 'distance':
          return b.distance - a.distance;
        case 'type':
          return (a.type || 'linear').localeCompare(b.type || 'linear');
        default:
          return b.timestamp - a.timestamp;
      }
    });

  const filteredAnnotations = annotations
    .filter(a => filterType === 'all' || a.type === filterType)
    .sort((a, b) => b.timestamp - a.timestamp);

  const deleteMeasurement = useCallback((id: string) => {
    onMeasurementUpdate(measurements.filter(m => m.id !== id));
  }, [measurements, onMeasurementUpdate]);

  const updateMeasurement = useCallback((id: string, updates: Partial<MeasurementLine>) => {
    onMeasurementUpdate(measurements.map(m => 
      m.id === id ? { ...m, ...updates } : m
    ));
  }, [measurements, onMeasurementUpdate]);

  const deleteAnnotation = useCallback((id: string) => {
    onAnnotationUpdate(annotations.filter(a => a.id !== id));
  }, [annotations, onAnnotationUpdate]);

  const updateAnnotation = useCallback((id: string, updates: Partial<Annotation>) => {
    onAnnotationUpdate(annotations.map(a => 
      a.id === id ? { ...a, ...updates } : a
    ));
  }, [annotations, onAnnotationUpdate]);

  const clearAllMeasurements = useCallback(() => {
    onMeasurementUpdate([]);
  }, [onMeasurementUpdate]);

  const clearAllAnnotations = useCallback(() => {
    onAnnotationUpdate([]);
  }, [onAnnotationUpdate]);

  const exportMeasurements = useCallback(() => {
    const data = {
      measurements: measurements.map(m => ({
        ...m,
        distanceMeters: (m.distance * 0.01).toFixed(3),
        roomName: rooms.find(r => r.id === m.roomId)?.name
      })),
      annotations: annotations.map(a => ({
        ...a,
        roomName: rooms.find(r => r.id === a.roomId)?.name
      })),
      statistics: {
        totalMeasurements: measurements.length,
        totalAnnotations: annotations.length,
        totalDistance: (totalDistance * 0.01).toFixed(2) + ' m',
        averageDistance: (averageDistance * 0.01).toFixed(2) + ' m'
      },
      exportDate: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `floor-plan-measurements-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }, [measurements, annotations, totalDistance, averageDistance, rooms]);

  const formatDistance = (distance: number) => (distance * 0.01).toFixed(2) + ' m';
  const formatTime = (timestamp: number) => new Date(timestamp).toLocaleTimeString('da-DK');

  return (
    <div className="h-100 d-flex flex-column">
      {/* Header with tabs */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header className="p-2">
          <div className="d-flex justify-content-between align-items-center">
            <ButtonGroup size="sm">
              <Button
                variant={activeTab === 'measurements' ? 'primary' : 'outline-primary'}
                onClick={() => setActiveTab('measurements')}
              >
                📏 Målinger ({measurements.length})
              </Button>
              <Button
                variant={activeTab === 'annotations' ? 'primary' : 'outline-primary'}
                onClick={() => setActiveTab('annotations')}
              >
                📝 Noter ({annotations.length})
              </Button>
            </ButtonGroup>
            
            <Dropdown>
              <Dropdown.Toggle variant="outline-secondary" size="sm">
                ⚙️
              </Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={exportMeasurements}>
                  💾 Eksporter Data
                </Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item 
                  onClick={clearAllMeasurements}
                  className="text-danger"
                  disabled={measurements.length === 0}
                >
                  🗑️ Ryd Målinger
                </Dropdown.Item>
                <Dropdown.Item 
                  onClick={clearAllAnnotations}
                  className="text-danger"
                  disabled={annotations.length === 0}
                >
                  🗑️ Ryd Noter
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          </div>
        </Card.Header>
      </Card>

      {/* Statistics */}
      {(measurements.length > 0 || annotations.length > 0) && (
        <Card className="border-0 border-bottom rounded-0">
          <Card.Body className="p-2 bg-light">
            <div className="row text-center">
              {activeTab === 'measurements' && (
                <>
                  <div className="col-4">
                    <div className="small text-muted">Total</div>
                    <Badge bg="primary">{formatDistance(totalDistance)}</Badge>
                  </div>
                  <div className="col-4">
                    <div className="small text-muted">Gennemsnit</div>
                    <Badge bg="secondary">{formatDistance(averageDistance)}</Badge>
                  </div>
                  <div className="col-4">
                    <div className="small text-muted">Målinger</div>
                    <Badge bg="info">{measurements.length}</Badge>
                  </div>
                </>
              )}
              {activeTab === 'annotations' && (
                <>
                  <div className="col-4">
                    <div className="small text-muted">Noter</div>
                    <Badge bg="warning">{annotations.length}</Badge>
                  </div>
                  <div className="col-4">
                    <div className="small text-muted">Typer</div>
                    <Badge bg="info">{new Set(annotations.map(a => a.type)).size}</Badge>
                  </div>
                  <div className="col-4">
                    <div className="small text-muted">I dag</div>
                    <Badge bg="success">
                      {annotations.filter(a => 
                        new Date(a.timestamp).toDateString() === new Date().toDateString()
                      ).length}
                    </Badge>
                  </div>
                </>
              )}
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Filters and sorting */}
      {((activeTab === 'measurements' && measurements.length > 0) || 
        (activeTab === 'annotations' && annotations.length > 0)) && (
        <Card className="border-0 border-bottom rounded-0">
          <Card.Body className="p-2">
            <div className="row g-2">
              <div className="col-6">
                <Form.Select
                  size="sm"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                >
                  <option value="all">Alle typer</option>
                  {activeTab === 'measurements' && 
                    Object.entries(measurementTypes).map(([key, type]) => (
                      <option key={key} value={key}>
                        {type.icon} {type.label}
                      </option>
                    ))
                  }
                  {activeTab === 'annotations' && 
                    Object.entries(annotationTypes).map(([key, type]) => (
                      <option key={key} value={key}>
                        {type.icon} {type.label}
                      </option>
                    ))
                  }
                </Form.Select>
              </div>
              <div className="col-6">
                <Form.Select
                  size="sm"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                >
                  <option value="timestamp">📅 Nyeste først</option>
                  {activeTab === 'measurements' && (
                    <option value="distance">📏 Efter afstand</option>
                  )}
                  <option value="type">🏷️ Efter type</option>
                </Form.Select>
              </div>
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Content */}
      <div className="flex-fill overflow-auto">
        {activeTab === 'measurements' && (
          <div>
            {filteredMeasurements.length > 0 ? (
              <Table size="sm" className="mb-0">
                <thead className="table-light sticky-top">
                  <tr>
                    <th>Type</th>
                    <th>Afstand</th>
                    <th>Tid</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeasurements.map((measurement) => {
                    const type = measurementTypes[measurement.type || 'linear'];
                    const room = rooms.find(r => r.id === measurement.roomId);
                    
                    return (
                      <tr key={measurement.id}>
                        <td>
                          <div className="d-flex align-items-center">
                            <span 
                              className="me-1"
                              style={{ color: type.color }}
                            >
                              {type.icon}
                            </span>
                            <small>{type.label}</small>
                          </div>
                          {room && (
                            <div className="small text-muted">{room.name}</div>
                          )}
                        </td>
                        <td>
                          <div className="fw-bold">{formatDistance(measurement.distance)}</div>
                          {measurement.label && (
                            <div className="small text-muted">{measurement.label}</div>
                          )}
                        </td>
                        <td className="small text-muted">
                          {formatTime(measurement.timestamp)}
                        </td>
                        <td>
                          <ButtonGroup size="sm">
                            <Button
                              variant="outline-primary"
                              size="sm"
                              onClick={() => {
                                const newLabel = prompt('Indtast mærkat:', measurement.label || '');
                                if (newLabel !== null) {
                                  updateMeasurement(measurement.id, { label: newLabel });
                                }
                              }}
                              title="Rediger mærkat"
                            >
                              ✏️
                            </Button>
                            <Button
                              variant="outline-danger"
                              size="sm"
                              onClick={() => deleteMeasurement(measurement.id)}
                              title="Slet måling"
                            >
                              🗑️
                            </Button>
                          </ButtonGroup>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <div className="text-center py-4 text-muted">
                <div className="fs-1 mb-2">📏</div>
                <div>Ingen målinger</div>
                <small>
                  {selectedTool === 'measure' 
                    ? 'Klik to punkter for at måle afstand'
                    : 'Skift til måle værktøj for at starte'
                  }
                </small>
              </div>
            )}
          </div>
        )}

        {activeTab === 'annotations' && (
          <div>
            {filteredAnnotations.length > 0 ? (
              <div className="p-2">
                {filteredAnnotations.map((annotation) => {
                  const type = annotationTypes[annotation.type || 'note'];
                  const room = rooms.find(r => r.id === annotation.roomId);
                  const isEditing = editingAnnotation === annotation.id;
                  
                  return (
                    <Card key={annotation.id} className="mb-2 border">
                      <Card.Body className="p-2">
                        <div className="d-flex justify-content-between align-items-start">
                          <div className="flex-fill">
                            <div className="d-flex align-items-center mb-1">
                              <span 
                                className="me-2"
                                style={{ color: type.color }}
                              >
                                {type.icon}
                              </span>
                              <Badge 
                                bg="light" 
                                text="dark"
                                className="small"
                              >
                                {type.label}
                              </Badge>
                              {room && (
                                <Badge bg="secondary" className="ms-1 small">
                                  {room.name}
                                </Badge>
                              )}
                            </div>
                            
                            {isEditing ? (
                              <div>
                                <Form.Control
                                  as="textarea"
                                  rows={2}
                                  size="sm"
                                  value={annotationText}
                                  onChange={(e) => setAnnotationText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      updateAnnotation(annotation.id, { text: annotationText, isEditing: false });
                                      setEditingAnnotation(null);
                                      setAnnotationText('');
                                    }
                                    if (e.key === 'Escape') {
                                      setEditingAnnotation(null);
                                      setAnnotationText('');
                                    }
                                  }}
                                  autoFocus
                                />
                                <div className="mt-1">
                                  <ButtonGroup size="sm">
                                    <Button
                                      variant="success"
                                      onClick={() => {
                                        updateAnnotation(annotation.id, { text: annotationText, isEditing: false });
                                        setEditingAnnotation(null);
                                        setAnnotationText('');
                                      }}
                                    >
                                      ✓
                                    </Button>
                                    <Button
                                      variant="secondary"
                                      onClick={() => {
                                        setEditingAnnotation(null);
                                        setAnnotationText('');
                                      }}
                                    >
                                      ✕
                                    </Button>
                                  </ButtonGroup>
                                </div>
                              </div>
                            ) : (
                              <div className="small">{annotation.text}</div>
                            )}
                            
                            <div className="small text-muted mt-1">
                              {formatTime(annotation.timestamp)}
                            </div>
                          </div>
                          
                          <ButtonGroup size="sm">
                            <Button
                              variant="outline-primary"
                              onClick={() => {
                                setEditingAnnotation(annotation.id);
                                setAnnotationText(annotation.text);
                              }}
                              disabled={isEditing}
                            >
                              ✏️
                            </Button>
                            <Button
                              variant="outline-danger"
                              onClick={() => deleteAnnotation(annotation.id)}
                            >
                              🗑️
                            </Button>
                          </ButtonGroup>
                        </div>
                      </Card.Body>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-4 text-muted">
                <div className="fs-1 mb-2">📝</div>
                <div>Ingen noter</div>
                <small>
                  {selectedTool === 'annotate' 
                    ? 'Klik på plantegningen for at tilføje en note'
                    : 'Skift til note værktøj for at starte'
                  }
                </small>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}