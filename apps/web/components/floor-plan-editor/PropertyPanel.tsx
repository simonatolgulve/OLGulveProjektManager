'use client';

import React, { useState, useEffect } from 'react';
import { Button, Card, Form, InputGroup, Badge } from 'react-bootstrap';
import { RoomData } from './types';

interface PropertyPanelProps {
  selectedRoom: RoomData | null;
  onRoomUpdate: (room: RoomData) => void;
  onRoomDelete: () => void;
  readOnly?: boolean;
}

const roomTypes = {
  LIVING_ROOM: { label: 'Living Room', icon: '🛋️', color: '#4CAF50' },
  BEDROOM: { label: 'Bedroom', icon: '🛏️', color: '#2196F3' },
  KITCHEN: { label: 'Kitchen', icon: '🍳', color: '#FF9800' },
  BATHROOM: { label: 'Bathroom', icon: '🚿', color: '#9C27B0' },
  DINING_ROOM: { label: 'Dining Room', icon: '🍽️', color: '#795548' },
  HALLWAY: { label: 'Hallway', icon: '🚪', color: '#607D8B' },
  CLOSET: { label: 'Closet', icon: '👔', color: '#9E9E9E' },
  OFFICE: { label: 'Office', icon: '💻', color: '#FF5722' },
  BALCONY: { label: 'Balcony', icon: '🌿', color: '#8BC34A' },
  STORAGE: { label: 'Storage', icon: '📦', color: '#FFC107' },
  OTHER: { label: 'Other', icon: '❓', color: '#795548' }
};

export const PropertyPanel: React.FC<PropertyPanelProps> = ({
  selectedRoom,
  onRoomUpdate,
  onRoomDelete,
  readOnly = false
}) => {
  const [editedRoom, setEditedRoom] = useState<RoomData | null>(null);
  const [hasChanges, setHasChanges] = useState(false);

  // Update local state when selected room changes
  useEffect(() => {
    if (selectedRoom) {
      setEditedRoom({ ...selectedRoom });
      setHasChanges(false);
    } else {
      setEditedRoom(null);
      setHasChanges(false);
    }
  }, [selectedRoom]);

  // Handle property changes
  const handlePropertyChange = <K extends keyof RoomData>(
    key: K, 
    value: RoomData[K]
  ) => {
    if (!editedRoom || readOnly) return;

    const updatedRoom = { ...editedRoom, [key]: value };
    setEditedRoom(updatedRoom);
    setHasChanges(true);
  };

  // Save changes
  const handleSave = () => {
    if (!editedRoom || !hasChanges) return;
    
    onRoomUpdate(editedRoom);
    setHasChanges(false);
  };

  // Reset changes
  const handleReset = () => {
    if (!selectedRoom) return;
    
    setEditedRoom({ ...selectedRoom });
    setHasChanges(false);
  };

  // Calculate room metrics
  const calculateMetrics = (room: RoomData) => {
    if (room.points.length < 3) return { perimeter: 0, area: room.area };

    let perimeter = 0;
    for (let i = 0; i < room.points.length; i++) {
      const current = room.points[i];
      const next = room.points[(i + 1) % room.points.length];
      
      const distance = Math.sqrt(
        Math.pow(next.x - current.x, 2) + 
        Math.pow(next.y - current.y, 2)
      );
      
      perimeter += distance * 0.1; // Convert to approximate meters
    }

    return {
      perimeter: Math.round(perimeter * 100) / 100,
      area: Math.round(room.area * 100) / 100
    };
  };

  const getConfidenceColor = (confidence?: number) => {
    if (!confidence) return 'secondary';
    if (confidence >= 80) return 'success';
    if (confidence >= 60) return 'warning';
    return 'danger';
  };

  if (!selectedRoom || !editedRoom) {
    return (
      <Card>
        <Card.Header>
          <h6 className="mb-0">Room Properties</h6>
        </Card.Header>
        <Card.Body className="text-center text-muted">
          <div className="py-4">
            <div style={{ fontSize: '3rem', opacity: 0.3 }}>🏠</div>
            <p className="mt-2">Select a room to view its properties</p>
          </div>
        </Card.Body>
      </Card>
    );
  }

  const roomType = roomTypes[editedRoom.type as keyof typeof roomTypes] || roomTypes.OTHER;
  const metrics = calculateMetrics(editedRoom);

  return (
    <div>
      {/* Room Properties */}
      <Card className="mb-3">
        <Card.Header className="d-flex justify-content-between align-items-center">
          <h6 className="mb-0">Room Properties</h6>
          {editedRoom.confidence && (
            <Badge bg={getConfidenceColor(editedRoom.confidence)}>
              AI: {Math.round(editedRoom.confidence)}%
            </Badge>
          )}
        </Card.Header>
        <Card.Body>
          {/* Room Name */}
          <Form.Group className="mb-3">
            <Form.Label className="fw-semibold">Room Name</Form.Label>
            <Form.Control
              type="text"
              value={editedRoom.name}
              onChange={(e) => handlePropertyChange('name', e.target.value)}
              disabled={readOnly}
            />
          </Form.Group>

          {/* Room Type */}
          <Form.Group className="mb-3">
            <Form.Label className="fw-semibold">Room Type</Form.Label>
            <Form.Select
              value={editedRoom.type}
              onChange={(e) => handlePropertyChange('type', e.target.value as any)}
              disabled={readOnly}
            >
              {Object.entries(roomTypes).map(([key, config]) => (
                <option key={key} value={key}>
                  {config.icon} {config.label}
                </option>
              ))}
            </Form.Select>
          </Form.Group>

          {/* Room Color */}
          <Form.Group className="mb-3">
            <Form.Label className="fw-semibold">Color</Form.Label>
            <InputGroup>
              <Form.Control
                type="color"
                value={editedRoom.color || roomType.color}
                onChange={(e) => handlePropertyChange('color', e.target.value)}
                disabled={readOnly}
                style={{ width: '50px' }}
              />
              <Form.Control
                type="text"
                value={editedRoom.color || roomType.color}
                onChange={(e) => handlePropertyChange('color', e.target.value)}
                disabled={readOnly}
                placeholder="Hex color"
              />
            </InputGroup>
          </Form.Group>

          {/* Save/Reset Buttons */}
          {!readOnly && hasChanges && (
            <div className="d-flex gap-2">
              <Button variant="primary" size="sm" onClick={handleSave}>
                Save Changes
              </Button>
              <Button variant="outline-secondary" size="sm" onClick={handleReset}>
                Reset
              </Button>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Room Metrics */}
      <Card className="mb-3">
        <Card.Header>
          <h6 className="mb-0">Measurements</h6>
        </Card.Header>
        <Card.Body>
          <div className="row g-3">
            <div className="col-6">
              <div className="text-center">
                <div className="h5 mb-1">{metrics.area} m²</div>
                <div className="text-muted small">Area</div>
              </div>
            </div>
            <div className="col-6">
              <div className="text-center">
                <div className="h5 mb-1">{metrics.perimeter} m</div>
                <div className="text-muted small">Perimeter</div>
              </div>
            </div>
          </div>
          
          <hr />
          
          {/* Vertices count */}
          <div className="d-flex justify-content-between">
            <span className="text-muted">Vertices:</span>
            <span>{editedRoom.points.length}</span>
          </div>
          
          {/* Room ID */}
          <div className="d-flex justify-content-between">
            <span className="text-muted">Room ID:</span>
            <span className="font-monospace small">{editedRoom.id}</span>
          </div>
        </Card.Body>
      </Card>

      {/* AI Detection Info */}
      {editedRoom.confidence && (
        <Card className="mb-3">
          <Card.Header>
            <h6 className="mb-0">AI Detection</h6>
          </Card.Header>
          <Card.Body>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <span>Confidence Level:</span>
              <Badge bg={getConfidenceColor(editedRoom.confidence)}>
                {Math.round(editedRoom.confidence)}%
              </Badge>
            </div>
            
            <div className="progress mb-2" style={{ height: '8px' }}>
              <div
                className={`progress-bar bg-${getConfidenceColor(editedRoom.confidence)}`}
                style={{ width: `${editedRoom.confidence}%` }}
              />
            </div>
            
            <div className="small text-muted">
              {editedRoom.confidence >= 80 && "High confidence - AI is very sure about this room"}
              {editedRoom.confidence >= 60 && editedRoom.confidence < 80 && "Medium confidence - AI is reasonably sure"}
              {editedRoom.confidence < 60 && "Low confidence - Manual review recommended"}
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Room Actions */}
      {!readOnly && (
        <Card>
          <Card.Header>
            <h6 className="mb-0">Actions</h6>
          </Card.Header>
          <Card.Body>
            <div className="d-grid gap-2">
              <Button variant="outline-primary" size="sm">
                📐 Add Measurement
              </Button>
              <Button variant="outline-primary" size="sm">
                🔄 Duplicate Room
              </Button>
              <Button variant="outline-primary" size="sm">
                ✂️ Split Room
              </Button>
              <Button variant="outline-primary" size="sm">
                📱 Export Details
              </Button>
              
              <hr />
              
              <Button 
                variant="outline-danger" 
                size="sm" 
                onClick={onRoomDelete}
              >
                🗑️ Delete Room
              </Button>
            </div>
          </Card.Body>
        </Card>
      )}
    </div>
  );
};