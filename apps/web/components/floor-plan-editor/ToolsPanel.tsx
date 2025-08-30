'use client';

import { useState } from 'react';
import { Card, ButtonGroup, Button, Form, ListGroup, Badge, Accordion } from 'react-bootstrap';
import { RoomData, FloorPlanDocument, DetectedObject, LayerSettings } from './types';

interface ToolsPanelProps {
  selectedTool: 'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit';
  onToolChange: (tool: 'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit') => void;
  documents: FloorPlanDocument[];
  selectedDocument: FloorPlanDocument | null;
  onDocumentSelect: (documentId: string) => void;
  rooms: RoomData[];
  objects: DetectedObject[];
  selectedRoomId?: string | null;
  onRoomUpdate?: (roomId: string, updates: Partial<RoomData>) => void;
  onRoomDelete?: (roomId: string) => void;
  layerSettings?: LayerSettings;
  onLayerSettingsChange?: (settings: LayerSettings) => void;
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

export default function ToolsPanel({ 
  selectedTool, 
  onToolChange, 
  documents, 
  selectedDocument, 
  onDocumentSelect,
  rooms,
  objects,
  selectedRoomId,
  onRoomUpdate,
  onRoomDelete,
  layerSettings,
  onLayerSettingsChange
}: ToolsPanelProps) {
  const [selectedRoomType, setSelectedRoomType] = useState<string>('LIVING_ROOM');
  const [editingRoomName, setEditingRoomName] = useState<string | null>(null);
  const [roomNameInput, setRoomNameInput] = useState<string>('');
  const [selectedShapeType, setSelectedShapeType] = useState<'rectangle' | 'circle' | 'polygon'>('rectangle');
  const [editMode, setEditMode] = useState<'move' | 'resize' | 'rotate'>('move');
  
  // Advanced tool states
  const [measurementMode, setMeasurementMode] = useState<'single' | 'continuous' | 'area'>('single');
  const [snapSettings, setSnapSettings] = useState({
    snapToGrid: true,
    snapToPoints: true,
    snapToEdges: true,
    snapDistance: 10
  });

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

  return (
    <div className="h-100 d-flex flex-column">
      {/* Tool Selection */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header className="bg-primary text-white">
          <h6 className="mb-0">🛠️ Værktøjer</h6>
        </Card.Header>
        <Card.Body className="p-3">
          <ButtonGroup vertical className="w-100" size="sm">
            <Button
              variant={selectedTool === 'select' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('select')}
              className="text-start"
            >
              <span className="me-2">👆</span>
              Vælg & Flyt
            </Button>
            <Button
              variant={selectedTool === 'draw' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('draw')}
              className="text-start"
            >
              <span className="me-2">✏️</span>
              Tegn Polygon
            </Button>
            <Button
              variant={selectedTool === 'shape' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('shape')}
              className="text-start"
            >
              <span className="me-2">⬛</span>
              Form Værktøjer
            </Button>
            <Button
              variant={selectedTool === 'edit' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('edit')}
              className="text-start"
            >
              <span className="me-2">🔧</span>
              Avanceret Edit
            </Button>
            <Button
              variant={selectedTool === 'measure' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('measure')}
              className="text-start"
            >
              <span className="me-2">📏</span>
              Mål Afstand
            </Button>
            <Button
              variant={selectedTool === 'annotate' ? 'primary' : 'outline-primary'}
              onClick={() => onToolChange('annotate')}
              className="text-start"
            >
              <span className="me-2">📝</span>
              Tilføj Note
            </Button>
          </ButtonGroup>

          {/* Tool-specific options */}
          {(selectedTool === 'draw' || selectedTool === 'shape') && (
            <div className="mt-3">
              <Form.Label className="small fw-bold">Rum Type:</Form.Label>
              <Form.Select
                size="sm"
                value={selectedRoomType}
                onChange={(e) => setSelectedRoomType(e.target.value)}
              >
                {Object.entries(roomTypes).map(([key, config]) => (
                  <option key={key} value={key}>
                    {config.icon} {config.label}
                  </option>
                ))}
              </Form.Select>
            </div>
          )}
          
          {/* Shape Tool Options */}
          {selectedTool === 'shape' && (
            <div className="mt-3">
              <Form.Label className="small fw-bold">Form Type:</Form.Label>
              <ButtonGroup size="sm" className="w-100">
                <Button
                  variant={selectedShapeType === 'rectangle' ? 'primary' : 'outline-primary'}
                  onClick={() => setSelectedShapeType('rectangle')}
                  title="Rektangel (Hold Shift for kvadrat)"
                >
                  ⬛
                </Button>
                <Button
                  variant={selectedShapeType === 'circle' ? 'primary' : 'outline-primary'}
                  onClick={() => setSelectedShapeType('circle')}
                  title="Cirkel (Hold Shift for perfekt cirkel)"
                >
                  ⭕
                </Button>
                <Button
                  variant={selectedShapeType === 'polygon' ? 'primary' : 'outline-primary'}
                  onClick={() => setSelectedShapeType('polygon')}
                  title="Polygon"
                >
                  ⬟
                </Button>
              </ButtonGroup>
            </div>
          )}
          
          {/* Edit Tool Options */}
          {selectedTool === 'edit' && (
            <div className="mt-3">
              <Form.Label className="small fw-bold">Edit Mode:</Form.Label>
              <ButtonGroup vertical size="sm" className="w-100">
                <Button
                  variant={editMode === 'move' ? 'primary' : 'outline-primary'}
                  onClick={() => setEditMode('move')}
                  className="text-start"
                >
                  <span className="me-2">↔️</span>
                  Flyt
                </Button>
                <Button
                  variant={editMode === 'resize' ? 'primary' : 'outline-primary'}
                  onClick={() => setEditMode('resize')}
                  className="text-start"
                >
                  <span className="me-2">🔍</span>
                  Ændre Størrelse
                </Button>
                <Button
                  variant={editMode === 'rotate' ? 'primary' : 'outline-primary'}
                  onClick={() => setEditMode('rotate')}
                  className="text-start"
                >
                  <span className="me-2">🔄</span>
                  Roter
                </Button>
              </ButtonGroup>
            </div>
          )}
          
          {/* Measurement Tool Options */}
          {selectedTool === 'measure' && (
            <div className="mt-3">
              <Form.Label className="small fw-bold">Måle Mode:</Form.Label>
              <Form.Select
                size="sm"
                value={measurementMode}
                onChange={(e) => setMeasurementMode(e.target.value as 'single' | 'continuous' | 'area')}
              >
                <option value="single">📏 Enkelt Afstand</option>
                <option value="continuous">📐 Kontinuerlig</option>
                <option value="area">📊 Areal Måling</option>
              </Form.Select>
            </div>
          )}
          
          {/* Snap Settings */}
          <div className="mt-3">
            <Form.Label className="small fw-bold">Snap Indstillinger:</Form.Label>
            <div className="d-flex flex-column gap-1">
              <Form.Check
                type="checkbox"
                id="snap-grid"
                label="Snap til gitter"
                checked={snapSettings.snapToGrid}
                onChange={(e) => setSnapSettings(prev => ({ ...prev, snapToGrid: e.target.checked }))}
              />
              <Form.Check
                type="checkbox"
                id="snap-points"
                label="Snap til punkter"
                checked={snapSettings.snapToPoints}
                onChange={(e) => setSnapSettings(prev => ({ ...prev, snapToPoints: e.target.checked }))}
              />
              <Form.Check
                type="checkbox"
                id="snap-edges"
                label="Snap til kanter"
                checked={snapSettings.snapToEdges}
                onChange={(e) => setSnapSettings(prev => ({ ...prev, snapToEdges: e.target.checked }))}
              />
            </div>
          </div>
        </Card.Body>
      </Card>

      {/* Expandable Sections */}
      <div className="flex-fill overflow-auto">
        <Accordion defaultActiveKey={['0', '1']} alwaysOpen>
          {/* Documents Section */}
          <Accordion.Item eventKey="0">
            <Accordion.Header>
              📄 Dokumenter ({documents.length})
            </Accordion.Header>
            <Accordion.Body className="p-0">
              <ListGroup variant="flush">
                {documents.map((doc) => (
                  <ListGroup.Item
                    key={doc.id}
                    action
                    active={selectedDocument?.id === doc.id}
                    onClick={() => onDocumentSelect(doc.id)}
                    className="d-flex flex-column align-items-start py-2"
                  >
                    <div className="d-flex justify-content-between w-100 mb-1">
                      <small className="fw-bold text-truncate">{doc.name}</small>
                      <Badge bg={getStatusVariant(doc.status)} className="ms-2">
                        {getStatusText(doc.status)}
                      </Badge>
                    </div>
                    <small className="text-muted">{doc.originalName}</small>
                    {doc.aiResults && (
                      <div className="d-flex gap-1 mt-1">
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
                  </ListGroup.Item>
                ))}
                {documents.length === 0 && (
                  <div className="text-center py-3 text-muted">
                    <div>Ingen dokumenter</div>
                    <small>Upload plantegninger i workspace</small>
                  </div>
                )}
              </ListGroup>
            </Accordion.Body>
          </Accordion.Item>

          {/* Rooms Section */}
          <Accordion.Item eventKey="1">
            <Accordion.Header>
              🏠 Rum ({rooms.length})
            </Accordion.Header>
            <Accordion.Body className="p-0">
              <ListGroup variant="flush">
                {rooms.map((room) => {
                  const roomConfig = roomTypes[room.type as keyof typeof roomTypes] || roomTypes.OTHER;
                  const isSelected = selectedRoomId === room.id;
                  const isEditing = editingRoomName === room.id;
                  
                  return (
                    <ListGroup.Item
                      key={room.id}
                      className={`py-2 ${isSelected ? 'border-primary bg-primary bg-opacity-10' : ''}`}
                    >
                      <div className="d-flex justify-content-between align-items-start">
                        <div className="d-flex align-items-center flex-grow-1">
                          <div 
                            className="me-2 rounded" 
                            style={{ 
                              width: '12px', 
                              height: '12px', 
                              backgroundColor: room.color || roomConfig.color 
                            }}
                          />
                          <div className="flex-grow-1">
                            {isEditing ? (
                              <Form.Control
                                type="text"
                                size="sm"
                                value={roomNameInput}
                                onChange={(e) => setRoomNameInput(e.target.value)}
                                onBlur={() => {
                                  if (roomNameInput.trim() && onRoomUpdate) {
                                    onRoomUpdate(room.id, { name: roomNameInput.trim() });
                                  }
                                  setEditingRoomName(null);
                                }}
                                onKeyPress={(e) => {
                                  if (e.key === 'Enter') {
                                    if (roomNameInput.trim() && onRoomUpdate) {
                                      onRoomUpdate(room.id, { name: roomNameInput.trim() });
                                    }
                                    setEditingRoomName(null);
                                  }
                                }}
                                autoFocus
                              />
                            ) : (
                              <div
                                className="small fw-bold"
                                onDoubleClick={() => {
                                  setEditingRoomName(room.id);
                                  setRoomNameInput(room.name);
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                {room.name}
                              </div>
                            )}
                            <div className="d-flex align-items-center gap-1 mt-1">
                              <Form.Select
                                size="sm"
                                value={room.type}
                                onChange={(e) => {
                                  if (onRoomUpdate) {
                                    const newType = e.target.value as any;
                                    const newColor = roomTypes[newType as keyof typeof roomTypes]?.color;
                                    onRoomUpdate(room.id, { 
                                      type: newType,
                                      color: newColor
                                    });
                                  }
                                }}
                                style={{ width: '120px', fontSize: '0.75rem' }}
                              >
                                {Object.entries(roomTypes).map(([key, config]) => (
                                  <option key={key} value={key}>
                                    {config.icon} {config.label}
                                  </option>
                                ))}
                              </Form.Select>
                              <Badge bg="secondary" className="small">
                                {room.area.toFixed(1)} m²
                              </Badge>
                            </div>
                          </div>
                        </div>
                        
                        <div className="d-flex flex-column align-items-end gap-1">
                          {room.confidence && (
                            <Badge bg={room.confidence > 80 ? 'success' : 'warning'} className="small">
                              {Math.round(room.confidence)}%
                            </Badge>
                          )}
                          
                          {isSelected && onRoomDelete && (
                            <Button
                              variant="outline-danger"
                              size="sm"
                              onClick={() => onRoomDelete(room.id)}
                              title="Slet rum"
                            >
                              🗑️
                            </Button>
                          )}
                        </div>
                      </div>
                    </ListGroup.Item>
                  );
                })}
                {rooms.length === 0 && (
                  <div className="text-center py-3 text-muted">
                    <div>Ingen rum fundet</div>
                    <small>Tegn rum eller upload dokumenter</small>
                  </div>
                )}
              </ListGroup>
            </Accordion.Body>
          </Accordion.Item>

          {/* Objects Section */}
          <Accordion.Item eventKey="2">
            <Accordion.Header>
              🔧 Objekter ({objects.length})
            </Accordion.Header>
            <Accordion.Body className="p-0">
              <ListGroup variant="flush">
                {objects.map((obj) => (
                  <ListGroup.Item
                    key={obj.id}
                    className="d-flex justify-content-between align-items-center py-2"
                  >
                    <div className="d-flex align-items-center">
                      <span className="me-2 fs-5">
                        {objectTypeIcons[obj.type]}
                      </span>
                      <div>
                        <div className="small fw-bold text-capitalize">{obj.type}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {obj.bbox.width.toFixed(0)}×{obj.bbox.height.toFixed(0)} px
                        </div>
                      </div>
                    </div>
                    {obj.confidence && (
                      <Badge bg={obj.confidence > 70 ? 'success' : 'warning'} className="small">
                        {Math.round(obj.confidence)}%
                      </Badge>
                    )}
                  </ListGroup.Item>
                ))}
                {objects.length === 0 && (
                  <div className="text-center py-3 text-muted">
                    <div>Ingen objekter fundet</div>
                    <small>AI vil finde døre og vinduer</small>
                  </div>
                )}
              </ListGroup>
            </Accordion.Body>
          </Accordion.Item>

          {/* Layer Controls */}
          <Accordion.Item eventKey="3">
            <Accordion.Header>
              👁️ Lag
            </Accordion.Header>
            <Accordion.Body>
              <div className="d-flex flex-column gap-2">
                <Form.Check
                  type="checkbox"
                  id="show-rooms"
                  label="Vis rum"
                  checked={layerSettings?.showRooms ?? true}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showRooms: e.target.checked
                  })}
                />
                <Form.Check
                  type="checkbox"
                  id="show-objects"
                  label="Vis døre & vinduer"
                  checked={layerSettings?.showObjects ?? true}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showObjects: e.target.checked
                  })}
                />
                <Form.Check
                  type="checkbox"
                  id="show-measurements"
                  label="Vis mål"
                  checked={layerSettings?.showMeasurements ?? true}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showMeasurements: e.target.checked
                  })}
                />
                <Form.Check
                  type="checkbox"
                  id="show-dimensions"
                  label="Vis dimensioner"
                  checked={layerSettings?.showDimensions ?? true}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showDimensions: e.target.checked
                  })}
                />
                <Form.Check
                  type="checkbox"
                  id="show-annotations"
                  label="Vis noter"
                  checked={layerSettings?.showAnnotations ?? true}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showAnnotations: e.target.checked
                  })}
                />
                <Form.Check
                  type="checkbox"
                  id="show-grid"
                  label="Vis gitter"
                  checked={layerSettings?.showGrid ?? false}
                  onChange={(e) => onLayerSettingsChange?.({
                    ...layerSettings!,
                    showGrid: e.target.checked
                  })}
                />
              </div>
            </Accordion.Body>
          </Accordion.Item>
        </Accordion>
      </div>

      {/* Tool Help */}
      <Card className="border-0 border-top rounded-0 mt-auto">
        <Card.Body className="p-2 bg-light">
          <small className="text-muted">
            {selectedTool === 'select' && (
              <div>
                💡 Avanceret valg og manipulering
                <br />
                <small>• Klik rum for at vælge</small>
                <br />
                <small>• Ctrl+klik for multi-valg</small>
                <br />
                <small>• Træk hjørner for at ændre form</small>
                <br />
                <small>• Dobbeltklik hjørne for at slette</small>
                <br />
                <small>• Grønne punkter tilføjer hjørner</small>
                <br />
                <small>• Delete/Backspace for at slette</small>
              </div>
            )}
            {selectedTool === 'draw' && (
              <div>
                💡 Tegn rum med polygon punkter
                <br />
                <small>• Enter eller klik "Færdig" for at afslutte</small>
                <br />
                <small>• Escape for at annullere</small>
                <br />
                <small>• Automatisk punkt optimering</small>
              </div>
            )}
            {selectedTool === 'shape' && (
              <div>
                💡 Hurtig form oprettelse
                <br />
                <small>• Klik og træk for at tegne form</small>
                <br />
                <small>• Hold Shift for begrænsning</small>
                <br />
                <small>• Automatisk snap til gitter</small>
              </div>
            )}
            {selectedTool === 'edit' && (
              <div>
                💡 Avanceret rum redigering
                <br />
                <small>• Præcis manipulation af rum</small>
                <br />
                <small>• Multi-hjørne valg med Ctrl</small>
                <br />
                <small>• Rotation og skalering</small>
              </div>
            )}
            {selectedTool === 'measure' && (
              <div>
                💡 Avancerede målinger
                <br />
                <small>• Klik to punkter for afstand</small>
                <br />
                <small>• Kontinuerlige målinger</small>
                <br />
                <small>• Areal beregninger</small>
                <br />
                <small>• Målinger gemmes automatisk</small>
              </div>
            )}
            {selectedTool === 'annotate' && (
              <div>
                💡 Interaktive noter og mærkater
                <br />
                <small>• Klik for at placere note</small>
                <br />
                <small>• Dobbeltklik for at redigere</small>
                <br />
                <small>• X knap for at slette</small>
              </div>
            )}
            <div className="mt-2 text-muted" style={{ fontSize: '0.7rem' }}>
              <strong>Genveje:</strong><br />
              • Ctrl/Cmd + G: Vis/skjul gitter<br />
              • Ctrl/Cmd + H: Snap til gitter<br />
              • Ctrl/Cmd + E: Eksporter<br />
              • Ctrl/Cmd + Z: Fortryd<br />
              • Ctrl/Cmd + Y: Gentag<br />
              • Ctrl/Cmd + A: Vælg alle<br />
              • Ctrl/Cmd + klik: Multi-valg<br />
              • Shift + træk: Begræns proportion<br />
              • +/-: Juster gitter størrelse<br />
              • Space: Pan tilstand<br />
              • Escape: Afbryd nuværende handling
            </div>
          </small>
        </Card.Body>
      </Card>
    </div>
  );
}