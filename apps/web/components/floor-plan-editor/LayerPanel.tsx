'use client';

import React from 'react';
import { Card, Form, Button } from 'react-bootstrap';

interface LayerVisibility {
  background: boolean;
  rooms: boolean;
  objects: boolean;
  measurements: boolean;
}

interface LayerPanelProps {
  visibility: LayerVisibility;
  onVisibilityChange: (visibility: LayerVisibility) => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  visibility,
  onVisibilityChange
}) => {
  const layers = [
    {
      id: 'background' as keyof LayerVisibility,
      label: 'Background Image',
      icon: '🖼️',
      description: 'Floor plan background image'
    },
    {
      id: 'rooms' as keyof LayerVisibility,
      label: 'Rooms',
      icon: '🏠',
      description: 'Room boundaries and labels'
    },
    {
      id: 'objects' as keyof LayerVisibility,
      label: 'Objects',
      icon: '🚪',
      description: 'Doors, windows, and fixtures'
    },
    {
      id: 'measurements' as keyof LayerVisibility,
      label: 'Measurements',
      icon: '📏',
      description: 'Distance measurements'
    }
  ];

  const handleLayerToggle = (layerId: keyof LayerVisibility) => {
    onVisibilityChange({
      ...visibility,
      [layerId]: !visibility[layerId]
    });
  };

  const showAll = () => {
    onVisibilityChange({
      background: true,
      rooms: true,
      objects: true,
      measurements: true
    });
  };

  const hideAll = () => {
    onVisibilityChange({
      background: false,
      rooms: false,
      objects: false,
      measurements: false
    });
  };

  const allVisible = Object.values(visibility).every(v => v);
  const allHidden = Object.values(visibility).every(v => !v);

  return (
    <Card>
      <Card.Header className="d-flex justify-content-between align-items-center">
        <h6 className="mb-0">Layers</h6>
        <div className="btn-group btn-group-sm">
          <Button 
            variant="outline-secondary" 
            size="sm"
            onClick={showAll}
            disabled={allVisible}
            title="Show all layers"
          >
            👁️
          </Button>
          <Button 
            variant="outline-secondary" 
            size="sm"
            onClick={hideAll}
            disabled={allHidden}
            title="Hide all layers"
          >
            🙈
          </Button>
        </div>
      </Card.Header>
      <Card.Body>
        <div className="d-grid gap-2">
          {layers.map((layer) => (
            <div 
              key={layer.id}
              className={`d-flex align-items-center p-2 rounded border ${
                visibility[layer.id] ? 'bg-light' : 'bg-white'
              }`}
            >
              <Form.Check
                type="checkbox"
                id={`layer-${layer.id}`}
                checked={visibility[layer.id]}
                onChange={() => handleLayerToggle(layer.id)}
                className="me-2"
              />
              
              <div className="flex-grow-1">
                <label 
                  htmlFor={`layer-${layer.id}`}
                  className="d-flex align-items-center mb-0 cursor-pointer"
                >
                  <span className="me-2">{layer.icon}</span>
                  <div>
                    <div className="small fw-semibold">{layer.label}</div>
                    <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                      {layer.description}
                    </div>
                  </div>
                </label>
              </div>
              
              {/* Opacity indicator */}
              <div 
                className="opacity-indicator"
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: visibility[layer.id] ? '#28a745' : '#dc3545',
                  opacity: visibility[layer.id] ? 1 : 0.3
                }}
              />
            </div>
          ))}
        </div>

        <hr />

        {/* Layer Statistics */}
        <div className="small text-muted">
          <div className="d-flex justify-content-between">
            <span>Visible layers:</span>
            <span>{Object.values(visibility).filter(v => v).length}/4</span>
          </div>
        </div>

        {/* Quick presets */}
        <div className="mt-3">
          <div className="small fw-semibold mb-2">Quick Presets:</div>
          <div className="d-grid gap-1">
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => onVisibilityChange({
                background: true,
                rooms: true,
                objects: false,
                measurements: false
              })}
            >
              📋 Layout View
            </Button>
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => onVisibilityChange({
                background: false,
                rooms: true,
                objects: true,
                measurements: false
              })}
            >
              🔧 Technical View
            </Button>
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => onVisibilityChange({
                background: true,
                rooms: false,
                objects: false,
                measurements: true
              })}
            >
              📐 Measurement View
            </Button>
          </div>
        </div>
      </Card.Body>
    </Card>
  );
};