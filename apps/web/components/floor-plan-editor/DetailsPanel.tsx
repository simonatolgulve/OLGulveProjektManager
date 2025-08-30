'use client';

import { useState, useMemo } from 'react';
import { Tab, Nav, Card, Table, Badge, ListGroup, Form, Button, Alert } from 'react-bootstrap';
import { RoomData, DetectedObject, FloorPlanDocument } from './types';

interface CaseData {
  id: string;
  type: 'lead' | 'project';
  title: string;
  status: string;
  customer: {
    name: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  projectData?: any;
}

interface DetailsPanelProps {
  caseData: CaseData;
  selectedDocument: FloorPlanDocument | null;
  documents: FloorPlanDocument[];
  rooms: RoomData[];
  objects: DetectedObject[];
  onDocumentSelect: (documentId: string) => void;
}

const roomTypes = {
  LIVING_ROOM: { label: 'Stue', color: '#4CAF50', icon: '🛋️' },
  BEDROOM: { label: 'Soveværelse', color: '#2196F3', icon: '🛏️' },
  KITCHEN: { label: 'Køkken', color: '#FF9800', icon: '🍳' },
  BATHROOM: { label: 'Badeværelse', color: '#9C27B0', icon: '🚿' },
  HALLWAY: { label: 'Gang', color: '#607D8B', icon: '🚪' },
  OFFICE: { label: 'Kontor', color: '#795548', icon: '💼' },
  DINING_ROOM: { label: 'Spisestue', color: '#E91E63', icon: '🍽️' },
  OTHER: { label: 'Andet', color: '#9E9E9E', icon: '📦' }
};

const objectTypeIcons: Record<string, string> = {
  door: '🚪',
  window: '🪟',
  fixture: '🔧',
  stairs: '🔀',
  elevator: '🛗'
};

export default function DetailsPanel({
  caseData,
  selectedDocument,
  documents,
  rooms,
  objects,
  onDocumentSelect
}: DetailsPanelProps) {
  const [activeTab, setActiveTab] = useState('summary');
  
  // Enhanced calculations
  const calculations = useMemo(() => {
    const totalArea = rooms.reduce((sum, room) => sum + room.area, 0);
    const averageRoomSize = rooms.length > 0 ? totalArea / rooms.length : 0;
    const roomsByType = rooms.reduce((acc, room) => {
      acc[room.type] = (acc[room.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    const objectsByType = objects.reduce((acc, obj) => {
      acc[obj.type] = (acc[obj.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    // Calculate perimeters for each room
    const roomsWithPerimeter = rooms.map(room => {
      let perimeter = 0;
      for (let i = 0; i < room.points.length; i++) {
        const current = room.points[i];
        const next = room.points[(i + 1) % room.points.length];
        const dx = next.x - current.x;
        const dy = next.y - current.y;
        perimeter += Math.sqrt(dx * dx + dy * dy) * 0.01; // Convert to meters
      }
      return { ...room, perimeter };
    });
    
    const totalPerimeter = roomsWithPerimeter.reduce((sum, room) => sum + room.perimeter, 0);
    
    return {
      totalArea,
      averageRoomSize,
      roomsByType,
      objectsByType,
      roomsWithPerimeter,
      totalPerimeter,
      largestRoom: rooms.reduce((largest, room) => 
        room.area > (largest?.area || 0) ? room : largest, null as RoomData | null),
      smallestRoom: rooms.reduce((smallest, room) => 
        room.area < (smallest?.area || Infinity) ? room : smallest, null as RoomData | null)
    };
  }, [rooms, objects]);

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'success';
      case 'PROCESSING': return 'warning';
      case 'FAILED': return 'danger';
      default: return 'secondary';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'Analyseret';
      case 'PROCESSING': return 'Behandler';
      case 'FAILED': return 'Fejlet';
      default: return 'Afventer';
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const avgConfidence = rooms.length > 0 
    ? rooms.reduce((sum, room) => sum + (room.confidence || 0), 0) / rooms.length 
    : 0;

  return (
    <div className="h-100 d-flex flex-column">
      {/* Header */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header className="bg-info text-white">
          <h6 className="mb-0">📊 Detaljer</h6>
        </Card.Header>
      </Card>

      {/* Tab Navigation */}
      <Tab.Container activeKey={activeTab} onSelect={(k) => setActiveTab(k || 'summary')}>
        <Nav variant="tabs" className="border-bottom">
          <Nav.Item>
            <Nav.Link eventKey="summary" className="py-2 px-3">
              <small>📋 Oversigt</small>
            </Nav.Link>
          </Nav.Item>
          <Nav.Item>
            <Nav.Link eventKey="floorplans" className="py-2 px-3">
              <small>📐 Tegninger</small>
            </Nav.Link>
          </Nav.Item>
          <Nav.Item>
            <Nav.Link eventKey="analysis" className="py-2 px-3">
              <small>📊 Analyse</small>
            </Nav.Link>
          </Nav.Item>
          <Nav.Item>
            <Nav.Link eventKey="properties" className="py-2 px-3">
              <small>⚙️ Egenskaber</small>
            </Nav.Link>
          </Nav.Item>
        </Nav>

        <div className="flex-fill overflow-auto">
          <Tab.Content>
            {/* Project Summary Tab */}
            <Tab.Pane eventKey="summary">
              <div className="p-3">
                {/* Case Information */}
                <Card className="mb-3">
                  <Card.Header>
                    <h6 className="mb-0">Sag Information</h6>
                  </Card.Header>
                  <Card.Body>
                    <Table size="sm" className="mb-0">
                      <tbody>
                        <tr>
                          <td className="text-muted">Titel:</td>
                          <td>{caseData.title}</td>
                        </tr>
                        <tr>
                          <td className="text-muted">Type:</td>
                          <td>
                            <Badge bg={caseData.type === 'project' ? 'primary' : 'secondary'}>
                              {caseData.type === 'project' ? 'Projekt' : 'Lead'}
                            </Badge>
                          </td>
                        </tr>
                        <tr>
                          <td className="text-muted">Status:</td>
                          <td>
                            <Badge bg="info">{caseData.status}</Badge>
                          </td>
                        </tr>
                        <tr>
                          <td className="text-muted">Kunde:</td>
                          <td>
                            <div>{caseData.customer.name}</div>
                            {caseData.customer.company && (
                              <small className="text-muted">{caseData.customer.company}</small>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </Table>
                  </Card.Body>
                </Card>

                {/* Current Document Summary */}
                {selectedDocument && (
                  <Card className="mb-3">
                    <Card.Header>
                      <h6 className="mb-0">Aktuel Plantegning</h6>
                    </Card.Header>
                    <Card.Body>
                      <div className="d-flex justify-content-between align-items-start mb-2">
                        <div>
                          <div className="fw-bold">{selectedDocument.name}</div>
                          <small className="text-muted">{selectedDocument.originalName}</small>
                        </div>
                        <Badge bg={getStatusVariant(selectedDocument.status)}>
                          {getStatusText(selectedDocument.status)}
                        </Badge>
                      </div>
                      
                      {selectedDocument.aiResults && (
                        <Table size="sm" className="mb-0 mt-2">
                          <tbody>
                            <tr>
                              <td className="text-muted">Rum fundet:</td>
                              <td>
                                {rooms.length}
                                <br />
                                <small className="text-muted">
                                  {Object.entries(calculations.roomsByType).map(([type, count], index) => (
                                    <span key={type}>
                                      {index > 0 && ', '}
                                      {roomTypes[type as keyof typeof roomTypes]?.label || type}: {count}
                                    </span>
                                  ))}
                                </small>
                              </td>
                            </tr>
                            <tr>
                              <td className="text-muted">Total areal:</td>
                              <td>
                                {calculations.totalArea.toFixed(1)} m²
                                <br />
                                <small className="text-muted">Gennemsnit: {calculations.averageRoomSize.toFixed(1)} m² per rum</small>
                              </td>
                            </tr>
                            <tr>
                              <td className="text-muted">Total omkreds:</td>
                              <td>{calculations.totalPerimeter.toFixed(1)} m</td>
                            </tr>
                            <tr>
                              <td className="text-muted">AI tillid:</td>
                              <td>
                                <Badge bg={selectedDocument.aiResults.confidence > 80 ? 'success' : 'warning'}>
                                  {selectedDocument.aiResults.confidence}%
                                </Badge>
                              </td>
                            </tr>
                            <tr>
                              <td className="text-muted">Objekter:</td>
                              <td>
                                {objects.length}
                                <br />
                                <small className="text-muted">
                                  {Object.entries(calculations.objectsByType).map(([type, count], index) => (
                                    <span key={type}>
                                      {index > 0 && ', '}
                                      {objectTypeIcons[type as keyof typeof objectTypeIcons]} {type}: {count}
                                    </span>
                                  ))}
                                </small>
                              </td>
                            </tr>
                          </tbody>
                        </Table>
                      )}
                    </Card.Body>
                  </Card>
                )}

                {/* Statistics */}
                <Card>
                  <Card.Header>
                    <h6 className="mb-0">Statistik</h6>
                  </Card.Header>
                  <Card.Body>
                    <Table size="sm" className="mb-0">
                      <tbody>
                        <tr>
                          <td className="text-muted">Dokumenter:</td>
                          <td>{documents.length}</td>
                        </tr>
                        <tr>
                          <td className="text-muted">Rum i alt:</td>
                          <td>{rooms.length}</td>
                        </tr>
                        <tr>
                          <td className="text-muted">Total areal:</td>
                          <td>
                            {calculations.totalArea.toFixed(1)} m²
                            <br />
                            <small className="text-muted">
                              Største: {calculations.largestRoom?.name} ({calculations.largestRoom?.area.toFixed(1)} m²)
                              <br />
                              Mindste: {calculations.smallestRoom?.name} ({calculations.smallestRoom?.area.toFixed(1)} m²)
                            </small>
                          </td>
                        </tr>
                        <tr>
                          <td className="text-muted">Total omkreds:</td>
                          <td>{calculations.totalPerimeter.toFixed(1)} m</td>
                        </tr>
                        <tr>
                          <td className="text-muted">Gns. tillid:</td>
                          <td>
                            {avgConfidence > 0 && (
                              <Badge bg={avgConfidence > 80 ? 'success' : 'warning'}>
                                {Math.round(avgConfidence)}%
                              </Badge>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </Table>
                  </Card.Body>
                </Card>
              </div>
            </Tab.Pane>

            {/* Floor Plans List Tab */}
            <Tab.Pane eventKey="floorplans">
              <div className="p-3">
                <ListGroup>
                  {documents.map((doc) => (
                    <ListGroup.Item
                      key={doc.id}
                      action
                      active={selectedDocument?.id === doc.id}
                      onClick={() => onDocumentSelect(doc.id)}
                      className="d-flex flex-column align-items-start"
                    >
                      <div className="d-flex justify-content-between w-100 mb-1">
                        <div className="fw-bold">{doc.name}</div>
                        <Badge bg={getStatusVariant(doc.status)}>
                          {getStatusText(doc.status)}
                        </Badge>
                      </div>
                      
                      <div className="text-muted small mb-2">{doc.originalName}</div>
                      
                      {doc.aiResults && (
                        <div className="d-flex gap-1 flex-wrap">
                          <Badge bg="info" className="small">
                            {doc.aiResults.roomCount} rum
                          </Badge>
                          <Badge bg="secondary" className="small">
                            {doc.aiResults.totalArea.toFixed(1)} m²
                          </Badge>
                          <Badge bg={doc.aiResults.confidence > 80 ? 'success' : 'warning'} className="small">
                            {doc.aiResults.confidence}%
                          </Badge>
                        </div>
                      )}
                      
                      <div className="text-muted small mt-2">
                        Uploadet: {formatDate(doc.uploadedAt)}
                      </div>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
                
                {documents.length === 0 && (
                  <Alert variant="info" className="text-center">
                    <div>Ingen plantegninger endnu</div>
                    <small>Upload plantegninger i workspace</small>
                  </Alert>
                )}
              </div>
            </Tab.Pane>

            {/* Analysis Tab */}
            <Tab.Pane eventKey="analysis">
              <div className="p-3">
                {/* Room Analysis */}
                <Card className="mb-3">
                  <Card.Header>
                    <h6 className="mb-0">📏 Rum Analyse</h6>
                  </Card.Header>
                  <Card.Body>
                    <Table size="sm" className="mb-0">
                      <thead>
                        <tr>
                          <th>Rum</th>
                          <th>Areal</th>
                          <th>Omkreds</th>
                          <th>Form</th>
                        </tr>
                      </thead>
                      <tbody>
                        {calculations.roomsWithPerimeter.map((room) => {
                          const roomConfig = roomTypes[room.type as keyof typeof roomTypes] || roomTypes.OTHER;
                          const aspectRatio = room.points.length > 2 ? 
                            (Math.max(...room.points.map(p => p.x)) - Math.min(...room.points.map(p => p.x))) /
                            (Math.max(...room.points.map(p => p.y)) - Math.min(...room.points.map(p => p.y))) : 1;
                          const formFactor = room.perimeter * room.perimeter / (4 * Math.PI * room.area);
                          
                          return (
                            <tr key={room.id}>
                              <td>
                                <div className="d-flex align-items-center">
                                  <div 
                                    className="me-2 rounded" 
                                    style={{ 
                                      width: '8px', 
                                      height: '8px', 
                                      backgroundColor: room.color || roomConfig.color 
                                    }}
                                  />
                                  <small className="fw-bold">{room.name}</small>
                                </div>
                              </td>
                              <td><small>{room.area.toFixed(1)} m²</small></td>
                              <td><small>{room.perimeter.toFixed(1)} m</small></td>
                              <td>
                                <small>
                                  {formFactor < 1.3 ? '🟠 Rund' : 
                                   aspectRatio < 0.7 ? '🟢 Høj' :
                                   aspectRatio > 1.4 ? '🟡 Bred' : '🟦 Kvadrat'}
                                </small>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </Card.Body>
                </Card>
                
                {/* Performance Metrics */}
                <Card className="mb-3">
                  <Card.Header>
                    <h6 className="mb-0">⚡ Ydelse Mål</h6>
                  </Card.Header>
                  <Card.Body>
                    <Table size="sm" className="mb-0">
                      <tbody>
                        <tr>
                          <td className="text-muted">Arealer som andel:</td>
                          <td>
                            {Object.entries(calculations.roomsByType).map(([type, count]) => {
                              const typeArea = rooms
                                .filter(r => r.type === type)
                                .reduce((sum, r) => sum + r.area, 0);
                              const percentage = (typeArea / calculations.totalArea) * 100;
                              const roomConfig = roomTypes[type as keyof typeof roomTypes] || roomTypes.OTHER;
                              return (
                                <div key={type} className="small">
                                  {roomConfig.icon} {roomConfig.label}: {percentage.toFixed(1)}%
                                </div>
                              );
                            })}
                          </td>
                        </tr>
                        <tr>
                          <td className="text-muted">Effektivitet:</td>
                          <td>
                            <small>
                              Areal/omkreds ratio: {(calculations.totalArea / calculations.totalPerimeter).toFixed(2)}
                            </small>
                          </td>
                        </tr>
                        <tr>
                          <td className="text-muted">Kompleksitet:</td>
                          <td>
                            <small>
                              {rooms.reduce((sum, room) => sum + room.points.length, 0)} samlede punkter,
                              {rooms.length > 0 ? (rooms.reduce((sum, room) => sum + room.points.length, 0) / rooms.length).toFixed(1) : 0} per rum
                            </small>
                          </td>
                        </tr>
                      </tbody>
                    </Table>
                  </Card.Body>
                </Card>
                
                {/* Quality Assessment */}
                <Card>
                  <Card.Header>
                    <h6 className="mb-0">🏆 Kvalitets Vurdering</h6>
                  </Card.Header>
                  <Card.Body>
                    <div className="d-flex flex-column gap-2">
                      <div className="d-flex justify-content-between align-items-center">
                        <span className="small">AI Tillid:</span>
                        <Badge bg={avgConfidence > 80 ? 'success' : avgConfidence > 60 ? 'warning' : 'danger'}>
                          {Math.round(avgConfidence)}%
                        </Badge>
                      </div>
                      
                      <div className="d-flex justify-content-between align-items-center">
                        <span className="small">Rum Kompletthed:</span>
                        <Badge bg={rooms.length > 3 ? 'success' : rooms.length > 1 ? 'warning' : 'danger'}>
                          {rooms.length > 3 ? 'Høj' : rooms.length > 1 ? 'Mellem' : 'Lav'}
                        </Badge>
                      </div>
                      
                      <div className="d-flex justify-content-between align-items-center">
                        <span className="small">Objekt Detektion:</span>
                        <Badge bg={objects.length > rooms.length ? 'success' : objects.length > 0 ? 'warning' : 'danger'}>
                          {objects.length > rooms.length ? 'God' : objects.length > 0 ? 'Okay' : 'Mangler'}
                        </Badge>
                      </div>
                      
                      <hr className="my-2" />
                      
                      <div className="text-center">
                        <div className="small text-muted mb-1">Samlet Score</div>
                        <div className="h4 mb-0">
                          <Badge 
                            bg={
                              avgConfidence > 75 && rooms.length > 2 && objects.length > 0 ? 'success' :
                              avgConfidence > 50 && rooms.length > 1 ? 'warning' : 'danger'
                            }
                            className="px-3 py-2"
                          >
                            {avgConfidence > 75 && rooms.length > 2 && objects.length > 0 ? 'Udmærket' :
                             avgConfidence > 50 && rooms.length > 1 ? 'Acceptable' : 'Forbedring nødvendig'}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </Card.Body>
                </Card>
              </div>
            </Tab.Pane>

            {/* Selection Properties Tab */}
            <Tab.Pane eventKey="properties">
              <div className="p-3">
                {/* Room List */}
                <Card className="mb-3">
                  <Card.Header>
                    <h6 className="mb-0">🏠 Rum ({rooms.length})</h6>
                  </Card.Header>
                  <Card.Body className="p-0">
                    <ListGroup variant="flush">
                      {rooms.map((room) => {
                        const roomConfig = roomTypes[room.type as keyof typeof roomTypes] || roomTypes.OTHER;
                        return (
                          <ListGroup.Item key={room.id} className="d-flex flex-column">
                            <div className="d-flex justify-content-between align-items-start">
                              <div className="d-flex align-items-center">
                                <div 
                                  className="me-2 rounded" 
                                  style={{ 
                                    width: '12px', 
                                    height: '12px', 
                                    backgroundColor: room.color || roomConfig.color 
                                  }}
                                />
                                <div>
                                  <div className="fw-bold">{room.name}</div>
                                  <small className="text-muted">
                                    {roomConfig.icon} {roomConfig.label}
                                  </small>
                                </div>
                              </div>
                              {room.confidence && (
                                <Badge bg={room.confidence > 80 ? 'success' : 'warning'} className="small">
                                  {Math.round(room.confidence)}%
                                </Badge>
                              )}
                            </div>
                            
                            <Table size="sm" className="mb-0 mt-2">
                              <tbody>
                                <tr>
                                  <td className="text-muted border-0">Areal:</td>
                                  <td className="border-0">{room.area.toFixed(1)} m²</td>
                                </tr>
                                <tr>
                                  <td className="text-muted border-0">Punkter:</td>
                                  <td className="border-0">{room.points.length}</td>
                                </tr>
                              </tbody>
                            </Table>
                          </ListGroup.Item>
                        );
                      })}
                    </ListGroup>
                    
                    {rooms.length === 0 && (
                      <div className="text-center py-3 text-muted">
                        <div>Ingen rum valgt</div>
                        <small>Vælg et rum på plantegningen</small>
                      </div>
                    )}
                  </Card.Body>
                </Card>

                {/* Objects List */}
                <Card>
                  <Card.Header>
                    <h6 className="mb-0">🔧 Objekter ({objects.length})</h6>
                  </Card.Header>
                  <Card.Body className="p-0">
                    <ListGroup variant="flush">
                      {objects.map((obj) => (
                        <ListGroup.Item key={obj.id} className="d-flex justify-content-between align-items-center">
                          <div className="d-flex align-items-center">
                            <span className="me-2 fs-5">
                              {objectTypeIcons[obj.type]}
                            </span>
                            <div>
                              <div className="fw-bold text-capitalize">{obj.type}</div>
                              <small className="text-muted">
                                {obj.bbox.width.toFixed(0)}×{obj.bbox.height.toFixed(0)} px
                              </small>
                            </div>
                          </div>
                          {obj.confidence && (
                            <Badge bg={obj.confidence > 70 ? 'success' : 'warning'} className="small">
                              {Math.round(obj.confidence)}%
                            </Badge>
                          )}
                        </ListGroup.Item>
                      ))}
                    </ListGroup>
                    
                    {objects.length === 0 && (
                      <div className="text-center py-3 text-muted">
                        <div>Ingen objekter fundet</div>
                        <small>AI vil automatisk finde døre og vinduer</small>
                      </div>
                    )}
                  </Card.Body>
                </Card>
              </div>
            </Tab.Pane>
          </Tab.Content>
        </div>
      </Tab.Container>
    </div>
  );
}