'use client';

import { useState, useCallback } from 'react';
import { Card, ButtonGroup, Button, Form, Dropdown, Badge, InputGroup } from 'react-bootstrap';

interface RoomData {
  id: string;
  name: string;
  type: string;
  area: number;
  points: { x: number; y: number }[];
  confidence?: number;
  color?: string;
}

interface AdvancedShapeToolsProps {
  selectedTool: 'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit';
  onToolChange: (tool: 'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit') => void;
  rooms: RoomData[];
  selectedRoomId?: string | null;
  onRoomUpdate?: (roomId: string, updates: Partial<RoomData>) => void;
  onRoomDelete?: (roomId: string) => void;
  measurementCount?: number;
  annotationCount?: number;
  multiSelectCount?: number;
  onClearMeasurements?: () => void;
  onClearAnnotations?: () => void;
  onClearMultiSelect?: () => void;
  onDeleteMultiSelect?: () => void;
  onExportData?: () => void;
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

export default function AdvancedShapeTools({
  selectedTool,
  onToolChange,
  rooms,
  selectedRoomId,
  onRoomUpdate,
  onRoomDelete,
  measurementCount = 0,
  annotationCount = 0,
  multiSelectCount = 0,
  onClearMeasurements,
  onClearAnnotations,
  onClearMultiSelect,
  onDeleteMultiSelect,
  onExportData
}: AdvancedShapeToolsProps) {
  const [selectedShapeType, setSelectedShapeType] = useState<'rectangle' | 'circle' | 'polygon'>('rectangle');
  const [editMode, setEditMode] = useState<'move' | 'resize' | 'rotate'>('move');
  const [measurementMode, setMeasurementMode] = useState<'single' | 'continuous' | 'area'>('single');
  const [snapSettings, setSnapSettings] = useState({
    snapToGrid: true,
    snapToPoints: true,
    snapToEdges: true,
    snapDistance: 10
  });

  const [precisionMode, setPrecisionMode] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const selectedRoom = rooms.find(room => room.id === selectedRoomId);
  const totalArea = rooms.reduce((sum, room) => sum + room.area, 0);

  const getToolIcon = (tool: string) => {
    switch (tool) {
      case 'select': return '👆';
      case 'draw': return '✏️';
      case 'shape': return '⬛';
      case 'edit': return '🔧';
      case 'measure': return '📏';
      case 'annotate': return '📝';
      default: return '🔹';
    }
  };

  const getToolDescription = (tool: string) => {
    switch (tool) {
      case 'select': return 'Vælg og manipuler rum';
      case 'draw': return 'Tegn rum med polygon';
      case 'shape': return 'Hurtige former';
      case 'edit': return 'Avanceret redigering';
      case 'measure': return 'Mål afstande og arealer';
      case 'annotate': return 'Tilføj noter og kommentarer';
      default: return '';
    }
  };

  return (
    <div className="h-100 d-flex flex-column">
      {/* Main Tool Selection */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header className="bg-primary text-white p-2">
          <div className="d-flex justify-content-between align-items-center">
            <h6 className="mb-0">🛠️ Avancerede Værktøjer</h6>
            <Button
              variant="outline-light"
              size="sm"
              onClick={() => setShowAdvanced(!showAdvanced)}
            >
              {showAdvanced ? '−' : '+'}
            </Button>
          </div>
        </Card.Header>
        <Card.Body className="p-2">
          <div className="row g-1">
            {['select', 'draw', 'shape', 'edit', 'measure', 'annotate'].map((tool) => (
              <div key={tool} className="col-6">
                <Button
                  variant={selectedTool === tool ? 'primary' : 'outline-primary'}
                  onClick={() => onToolChange(tool as any)}
                  className="w-100 text-start"
                  size="sm"
                  title={getToolDescription(tool)}
                >
                  <span className="me-1">{getToolIcon(tool)}</span>
                  {tool.charAt(0).toUpperCase() + tool.slice(1)}
                </Button>
              </div>
            ))}
          </div>
        </Card.Body>
      </Card>

      {/* Tool-Specific Controls */}
      {showAdvanced && (
        <Card className="border-0 border-bottom rounded-0">
          <Card.Body className="p-2">
            {/* Shape Tool Options */}
            {selectedTool === 'shape' && (
              <div>
                <Form.Label className="small fw-bold">Form Type:</Form.Label>
                <ButtonGroup size="sm" className="w-100 mb-2">
                  {[
                    { type: 'rectangle', icon: '⬛', label: 'Rektangel' },
                    { type: 'circle', icon: '⭕', label: 'Cirkel' },
                    { type: 'polygon', icon: '⬟', label: 'Polygon' }
                  ].map(({ type, icon, label }) => (
                    <Button
                      key={type}
                      variant={selectedShapeType === type ? 'primary' : 'outline-primary'}
                      onClick={() => setSelectedShapeType(type as any)}
                      title={`${label} ${type === 'rectangle' ? '(Hold Shift for kvadrat)' : type === 'circle' ? '(Hold Shift for perfekt cirkel)' : ''}`}
                    >
                      {icon}
                    </Button>
                  ))}
                </ButtonGroup>
              </div>
            )}

            {/* Edit Tool Options */}
            {selectedTool === 'edit' && (
              <div>
                <Form.Label className="small fw-bold">Edit Mode:</Form.Label>
                <ButtonGroup vertical size="sm" className="w-100 mb-2">
                  {[
                    { mode: 'move', icon: '↔️', label: 'Flyt' },
                    { mode: 'resize', icon: '🔍', label: 'Ændre Størrelse' },
                    { mode: 'rotate', icon: '🔄', label: 'Roter' }
                  ].map(({ mode, icon, label }) => (
                    <Button
                      key={mode}
                      variant={editMode === mode ? 'primary' : 'outline-primary'}
                      onClick={() => setEditMode(mode as any)}
                      className="text-start"
                    >
                      <span className="me-2">{icon}</span>
                      {label}
                    </Button>
                  ))}
                </ButtonGroup>
              </div>
            )}

            {/* Measurement Tool Options */}
            {selectedTool === 'measure' && (
              <div>
                <Form.Label className="small fw-bold">Måle Mode:</Form.Label>
                <Form.Select
                  size="sm"
                  value={measurementMode}
                  onChange={(e) => setMeasurementMode(e.target.value as any)}
                  className="mb-2"
                >
                  <option value="single">📏 Enkelt Afstand</option>
                  <option value="continuous">📐 Kontinuerlig</option>
                  <option value="area">📊 Areal Måling</option>
                </Form.Select>
                
                {measurementCount > 0 && (
                  <div className="d-flex justify-content-between align-items-center">
                    <small className="text-muted">{measurementCount} målinger</small>
                    <Button
                      variant="outline-warning"
                      size="sm"
                      onClick={onClearMeasurements}
                    >
                      🧹 Ryd
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Annotation Options */}
            {selectedTool === 'annotate' && annotationCount > 0 && (
              <div className="d-flex justify-content-between align-items-center">
                <small className="text-muted">{annotationCount} noter</small>
                <Button
                  variant="outline-warning"
                  size="sm"
                  onClick={onClearAnnotations}
                >
                  🧹 Ryd
                </Button>
              </div>
            )}
          </Card.Body>
        </Card>
      )}

      {/* Multi-Select Controls */}
      {multiSelectCount > 0 && (
        <Card className="border-0 border-bottom rounded-0">
          <Card.Body className="p-2 bg-light">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <Badge bg="primary">{multiSelectCount} valgt</Badge>
                <small className="text-muted ms-2">Multi-valg aktiv</small>
              </div>
              <ButtonGroup size="sm">
                <Button
                  variant="outline-danger"
                  onClick={onDeleteMultiSelect}
                  title="Slet valgte rum"
                >
                  🗑️
                </Button>
                <Button
                  variant="outline-secondary"
                  onClick={onClearMultiSelect}
                  title="Ryd valg"
                >
                  ✕
                </Button>
              </ButtonGroup>
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Snap Settings */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header 
          className="p-2 bg-light cursor-pointer"
          onClick={() => setPrecisionMode(!precisionMode)}
        >
          <div className="d-flex justify-content-between align-items-center">
            <small className="fw-bold">⚙️ Præcision & Snap</small>
            <small>{precisionMode ? '−' : '+'}</small>
          </div>
        </Card.Header>
        {precisionMode && (
          <Card.Body className="p-2">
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
              
              <div className="mt-2">
                <Form.Label className="small">Snap Afstand:</Form.Label>
                <InputGroup size="sm">
                  <Form.Control
                    type="range"
                    min="5"
                    max="30"
                    value={snapSettings.snapDistance}
                    onChange={(e) => setSnapSettings(prev => ({ ...prev, snapDistance: parseInt(e.target.value) }))}
                  />
                  <InputGroup.Text>{snapSettings.snapDistance}px</InputGroup.Text>
                </InputGroup>
              </div>
            </div>
          </Card.Body>
        )}
      </Card>

      {/* Current Selection Info */}
      {selectedRoom && (
        <Card className="border-0 border-bottom rounded-0">
          <Card.Header className="p-2 bg-info text-white">
            <small className="fw-bold">📋 Valgt Rum</small>
          </Card.Header>
          <Card.Body className="p-2">
            <div className="d-flex align-items-center mb-2">
              <div 
                className="me-2 rounded" 
                style={{ 
                  width: '12px', 
                  height: '12px', 
                  backgroundColor: selectedRoom.color || roomTypes[selectedRoom.type as keyof typeof roomTypes]?.color || '#9E9E9E'
                }}
              />
              <strong className="text-truncate">{selectedRoom.name}</strong>
            </div>
            
            <div className="small text-muted">
              <div>Type: {roomTypes[selectedRoom.type as keyof typeof roomTypes]?.label || selectedRoom.type}</div>
              <div>Areal: {selectedRoom.area.toFixed(1)} m²</div>
              <div>Punkter: {selectedRoom.points.length}</div>
              {selectedRoom.confidence && (
                <div>Tillid: {Math.round(selectedRoom.confidence)}%</div>
              )}
            </div>
            
            {onRoomUpdate && (
              <div className="mt-2">
                <Form.Select
                  size="sm"
                  value={selectedRoom.type}
                  onChange={(e) => {
                    const newType = e.target.value;
                    const newColor = roomTypes[newType as keyof typeof roomTypes]?.color;
                    onRoomUpdate(selectedRoom.id, { 
                      type: newType,
                      color: newColor
                    });
                  }}
                >
                  {Object.entries(roomTypes).map(([key, config]) => (
                    <option key={key} value={key}>
                      {config.icon} {config.label}
                    </option>
                  ))}
                </Form.Select>
              </div>
            )}
            
            {onRoomDelete && (
              <Button
                variant="outline-danger"
                size="sm"
                className="w-100 mt-2"
                onClick={() => onRoomDelete(selectedRoom.id)}
              >
                🗑️ Slet Rum
              </Button>
            )}
          </Card.Body>
        </Card>
      )}

      {/* Project Statistics */}
      <Card className="border-0 border-bottom rounded-0">
        <Card.Header className="p-2 bg-success text-white">
          <small className="fw-bold">📊 Projekt Oversigt</small>
        </Card.Header>
        <Card.Body className="p-2">
          <div className="small">
            <div className="d-flex justify-content-between">
              <span>Rum i alt:</span>
              <Badge bg="primary">{rooms.length}</Badge>
            </div>
            <div className="d-flex justify-content-between">
              <span>Total areal:</span>
              <Badge bg="success">{totalArea.toFixed(1)} m²</Badge>
            </div>
            {measurementCount > 0 && (
              <div className="d-flex justify-content-between">
                <span>Målinger:</span>
                <Badge bg="info">{measurementCount}</Badge>
              </div>
            )}
            {annotationCount > 0 && (
              <div className="d-flex justify-content-between">
                <span>Noter:</span>
                <Badge bg="warning">{annotationCount}</Badge>
              </div>
            )}
          </div>
          
          {onExportData && rooms.length > 0 && (
            <Button
              variant="outline-success"
              size="sm"
              className="w-100 mt-2"
              onClick={onExportData}
            >
              💾 Eksporter Data
            </Button>
          )}
        </Card.Body>
      </Card>

      {/* Tool Help */}
      <Card className="border-0 mt-auto">
        <Card.Body className="p-2 bg-light">
          <small className="text-muted">
            {selectedTool === 'select' && (
              <div>
                💡 <strong>Avanceret valg</strong>
                <br />• Ctrl+klik for multi-valg
                <br />• Træk hjørner for ændring
                <br />• Grønne punkter: tilføj hjørne
                <br />• Dobbeltklik hjørne: slet
              </div>
            )}
            {selectedTool === 'shape' && (
              <div>
                💡 <strong>Hurtige former</strong>
                <br />• Klik og træk for at tegne
                <br />• Hold Shift for begrænsning
                <br />• Automatisk snap aktiveret
              </div>
            )}
            {selectedTool === 'edit' && (
              <div>
                💡 <strong>Præcis redigering</strong>
                <br />• Avanceret manipulation
                <br />• Multi-hjørne valg
                <br />• Rotation og skalering
              </div>
            )}
            {selectedTool === 'measure' && (
              <div>
                💡 <strong>Avancerede målinger</strong>
                <br />• Permanente målinger
                <br />• Kontinuerlig mode
                <br />• Areal beregninger
              </div>
            )}
            {selectedTool === 'annotate' && (
              <div>
                💡 <strong>Smart noter</strong>
                <br />• Klik for at placere
                <br />• Dobbeltklik for redigering
                <br />• Automatisk formatering
              </div>
            )}
            {selectedTool === 'draw' && (
              <div>
                💡 <strong>Polygon tegning</strong>
                <br />• Punkt optimering
                <br />• Enter: afslut
                <br />• Escape: annuller
              </div>
            )}
            
            <div className="mt-2 pt-2 border-top">
              <strong>Genveje:</strong><br />
              Ctrl+Z: Fortryd | Ctrl+Y: Gentag<br />
              Ctrl+A: Vælg alle | Del: Slet<br />
              Space: Pan | Shift: Begræns
            </div>
          </small>
        </Card.Body>
      </Card>
    </div>
  );
}