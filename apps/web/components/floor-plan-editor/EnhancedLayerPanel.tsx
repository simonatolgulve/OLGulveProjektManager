'use client';

import React from 'react';
import { Card, Form, Button, Badge } from 'react-bootstrap';

interface EnhancedLayerVisibility {
  background: boolean;
  rooms: boolean;
  objects: boolean;
  measurements: boolean;
  aiConfidence: boolean;
  aiOverlay: boolean;
}

interface EnhancedLayerPanelProps {
  visibility: EnhancedLayerVisibility;
  onVisibilityChange: (visibility: EnhancedLayerVisibility) => void;
  aiProcessingStatus?: 'idle' | 'processing' | 'completed' | 'error';
  aiRoomCount?: number;
  aiObjectCount?: number;
}

export const EnhancedLayerPanel: React.FC<EnhancedLayerPanelProps> = ({
  visibility,
  onVisibilityChange,
  aiProcessingStatus = 'idle',
  aiRoomCount = 0,
  aiObjectCount = 0
}) => {
  const layers = [
    {
      id: 'background' as keyof EnhancedLayerVisibility,
      label: 'Background Image',
      icon: '🖼️',
      description: 'Floor plan background image',
      category: 'base'
    },
    {
      id: 'rooms' as keyof EnhancedLayerVisibility,
      label: 'Rooms',
      icon: '🏠',
      description: 'Room boundaries and labels',
      category: 'base',
      badge: aiRoomCount > 0 ? `${aiRoomCount}` : undefined
    },
    {
      id: 'objects' as keyof EnhancedLayerVisibility,
      label: 'Objects',
      icon: '🚪',
      description: 'Doors, windows, and fixtures',
      category: 'base',
      badge: aiObjectCount > 0 ? `${aiObjectCount}` : undefined
    },
    {
      id: 'aiConfidence' as keyof EnhancedLayerVisibility,
      label: 'AI Confidence',
      icon: '🤖',
      description: 'AI detection confidence visualization',
      category: 'ai',
      disabled: aiProcessingStatus === 'idle'
    },
    {
      id: 'aiOverlay' as keyof EnhancedLayerVisibility,
      label: 'AI Overlay',
      icon: '✨',
      description: 'AI processing overlay and indicators',
      category: 'ai',
      disabled: aiProcessingStatus === 'idle'
    },
    {
      id: 'measurements' as keyof EnhancedLayerVisibility,
      label: 'Measurements',
      icon: '📏',
      description: 'Distance measurements',
      category: 'tools'
    }
  ];

  const handleLayerToggle = (layerId: keyof EnhancedLayerVisibility) => {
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
      measurements: true,
      aiConfidence: aiProcessingStatus !== 'idle',
      aiOverlay: aiProcessingStatus !== 'idle'
    });
  };

  const hideAll = () => {
    onVisibilityChange({
      background: false,
      rooms: false,
      objects: false,
      measurements: false,
      aiConfidence: false,
      aiOverlay: false
    });
  };

  const getStatusBadge = () => {
    switch (aiProcessingStatus) {
      case 'processing':
        return <Badge bg="warning" className="ms-1">Processing</Badge>;
      case 'completed':
        return <Badge bg="success" className="ms-1">Ready</Badge>;
      case 'error':
        return <Badge bg="danger" className="ms-1">Error</Badge>;
      default:
        return null;
    }
  };

  const allVisible = Object.values(visibility).every(v => v);
  const allHidden = Object.values(visibility).every(v => !v);
  const visibleCount = Object.values(visibility).filter(v => v).length;

  // Group layers by category
  const baseLayers = layers.filter(l => l.category === 'base');
  const aiLayers = layers.filter(l => l.category === 'ai');
  const toolLayers = layers.filter(l => l.category === 'tools');

  const renderLayerGroup = (groupLayers: typeof layers, title: string) => (
    <div className="mb-3">
      <div className="small fw-semibold text-muted mb-2 d-flex align-items-center">
        {title}
        {title === 'AI Layers' && getStatusBadge()}
      </div>
      <div className="d-grid gap-2">
        {groupLayers.map((layer) => (
          <div 
            key={layer.id}
            className={`d-flex align-items-center p-2 rounded border ${
              visibility[layer.id] ? 'bg-light border-primary' : 'bg-white'
            } ${layer.disabled ? 'opacity-50' : ''}`}
          >
            <Form.Check
              type="checkbox"
              id={`layer-${layer.id}`}
              checked={visibility[layer.id]}
              onChange={() => handleLayerToggle(layer.id)}
              disabled={layer.disabled}
              className="me-2"
            />
            
            <div className="flex-grow-1">
              <label 
                htmlFor={`layer-${layer.id}`}
                className="d-flex align-items-center mb-0 cursor-pointer"
              >
                <span className="me-2">{layer.icon}</span>
                <div className="flex-grow-1">
                  <div className="small fw-semibold d-flex justify-content-between align-items-center">
                    <span>{layer.label}</span>
                    {layer.badge && (
                      <Badge bg="secondary" pill>{layer.badge}</Badge>
                    )}
                  </div>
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
                backgroundColor: visibility[layer.id] 
                  ? (layer.category === 'ai' ? '#FF9800' : '#28a745')
                  : '#dc3545',
                opacity: visibility[layer.id] ? 1 : 0.3
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <Card>
      <Card.Header className="d-flex justify-content-between align-items-center">
        <h6 className="mb-0">Enhanced Layers</h6>
        <div className="btn-group btn-group-sm">
          <Button 
            variant="outline-secondary" 
            size="sm"
            onClick={showAll}
            disabled={allVisible}
            title="Show all available layers"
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
        {/* Base Layers */}
        {renderLayerGroup(baseLayers, 'Base Layers')}

        {/* AI Layers */}
        {renderLayerGroup(aiLayers, 'AI Layers')}

        {/* Tool Layers */}
        {renderLayerGroup(toolLayers, 'Tool Layers')}

        <hr />

        {/* Layer Statistics */}
        <div className="small text-muted">
          <div className="d-flex justify-content-between mb-2">
            <span>Visible layers:</span>
            <span>{visibleCount}/{layers.length}</span>
          </div>
          {aiProcessingStatus !== 'idle' && (
            <div className="d-flex justify-content-between">
              <span>AI Status:</span>
              <span className="text-capitalize">{aiProcessingStatus}</span>
            </div>
          )}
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
                measurements: false,
                aiConfidence: false,
                aiOverlay: false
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
                measurements: false,
                aiConfidence: false,
                aiOverlay: false
              })}
            >
              🔧 Technical View
            </Button>
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => onVisibilityChange({
                background: true,
                rooms: true,
                objects: true,
                measurements: false,
                aiConfidence: true,
                aiOverlay: true
              })}
              disabled={aiProcessingStatus === 'idle'}
            >
              🤖 AI Review View
            </Button>
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => onVisibilityChange({
                background: true,
                rooms: false,
                objects: false,
                measurements: true,
                aiConfidence: false,
                aiOverlay: false
              })}
            >
              📐 Measurement View
            </Button>
          </div>
        </div>

        {/* AI Processing Status */}
        {aiProcessingStatus !== 'idle' && (
          <div className="mt-3 p-2 bg-light rounded">
            <div className="small fw-semibold mb-1">AI Processing Status</div>
            <div className="d-flex justify-content-between align-items-center">
              <span className="small text-muted">Current Status:</span>
              {getStatusBadge()}
            </div>
            {aiProcessingStatus === 'completed' && (
              <div className="small text-success mt-1">
                ✓ {aiRoomCount} rooms and {aiObjectCount} objects detected
              </div>
            )}
          </div>
        )}
      </Card.Body>
    </Card>
  );
};