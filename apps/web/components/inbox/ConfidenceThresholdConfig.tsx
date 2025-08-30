'use client';

import React, { useState } from 'react';
import { Card, Form, Row, Col, Badge, Button } from 'react-bootstrap';

interface ConfidenceThresholdConfigProps {
  currentThreshold: number;
  onThresholdChange: (threshold: number) => void;
  stats?: {
    total: number;
    belowThreshold: number;
    byConfidenceRange: {
      critical: number; // 0-40%
      low: number; // 40-60%
      medium: number; // 60-80%
      high: number; // 80-100%
    };
  };
  className?: string;
}

const THRESHOLD_PRESETS = [
  { value: 50, label: 'Streng (50%)', description: 'Kun elementer med meget høj usikkerhed' },
  { value: 60, label: 'Høj (60%)', description: 'Elementer med høj usikkerhed' },
  { value: 70, label: 'Standard (70%)', description: 'Anbefalede indstilling' },
  { value: 80, label: 'Liberal (80%)', description: 'Inkluderer flere elementer til review' },
  { value: 90, label: 'Meget liberal (90%)', description: 'Næsten alle AI-resultater' }
];

export function ConfidenceThresholdConfig({
  currentThreshold,
  onThresholdChange,
  stats,
  className
}: ConfidenceThresholdConfigProps) {
  const [tempThreshold, setTempThreshold] = useState(currentThreshold);

  const handleSliderChange = (value: number) => {
    setTempThreshold(value);
  };

  const handleApply = () => {
    onThresholdChange(tempThreshold);
  };

  const handlePresetClick = (value: number) => {
    setTempThreshold(value);
    onThresholdChange(value);
  };

  const getThresholdColor = (threshold: number) => {
    if (threshold >= 80) return 'danger';
    if (threshold >= 70) return 'warning';
    if (threshold >= 60) return 'info';
    return 'success';
  };

  const estimatedCount = stats ? Math.round(stats.total * (1 - tempThreshold / 100)) : 0;

  return (
    <Card className={className}>
      <Card.Header>
        <h6 className="mb-0">
          🎯 Konfidenstærskel konfiguration
        </h6>
      </Card.Header>
      <Card.Body>
        <Form>
          <Row className="align-items-center mb-3">
            <Col md={8}>
              <Form.Label>Tærskel for lav tillid: {tempThreshold}%</Form.Label>
              <Form.Range
                min={30}
                max={95}
                step={5}
                value={tempThreshold}
                onChange={(e) => handleSliderChange(parseInt(e.target.value))}
              />
              <div className="d-flex justify-content-between text-muted small mt-1">
                <span>30%</span>
                <span>60%</span>
                <span>95%</span>
              </div>
            </Col>
            <Col md={4} className="text-end">
              <Badge 
                bg={getThresholdColor(tempThreshold)} 
                className="fs-6 p-2"
              >
                {tempThreshold}% tærskel
              </Badge>
              {tempThreshold !== currentThreshold && (
                <div className="mt-2">
                  <Button 
                    size="sm" 
                    variant="primary"
                    onClick={handleApply}
                  >
                    Anvend
                  </Button>
                </div>
              )}
            </Col>
          </Row>

          {/* Presets */}
          <div className="mb-3">
            <Form.Label className="small fw-bold text-muted">HURTIGE INDSTILLINGER:</Form.Label>
            <div className="d-flex flex-wrap gap-2">
              {THRESHOLD_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  size="sm"
                  variant={tempThreshold === preset.value ? 'primary' : 'outline-secondary'}
                  onClick={() => handlePresetClick(preset.value)}
                  title={preset.description}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Impact preview */}
          {stats && (
            <div className="border rounded p-3 bg-light">
              <h6 className="small fw-bold text-muted mb-2">ESTIMERET PÅVIRKNING:</h6>
              <Row className="text-center">
                <Col xs={3}>
                  <div className="fw-bold text-primary fs-5">{estimatedCount}</div>
                  <div className="small text-muted">Elementer i inbox</div>
                </Col>
                <Col xs={3}>
                  <div className="fw-bold text-success fs-5">{stats.byConfidenceRange.high}</div>
                  <div className="small text-muted">Høj tillid</div>
                </Col>
                <Col xs={3}>
                  <div className="fw-bold text-warning fs-5">{stats.byConfidenceRange.medium}</div>
                  <div className="small text-muted">Medium tillid</div>
                </Col>
                <Col xs={3}>
                  <div className="fw-bold text-danger fs-5">{stats.byConfidenceRange.low + stats.byConfidenceRange.critical}</div>
                  <div className="small text-muted">Lav tillid</div>
                </Col>
              </Row>
            </div>
          )}

          {/* Explanation */}
          <div className="mt-3">
            <div className="small text-muted">
              <strong>Hvordan det virker:</strong>
              <ul className="mt-1 mb-0">
                <li>AI-resultater med tillid under {tempThreshold}% vises i inbox</li>
                <li>Lavere tærskel = færre elementer til review (kun de mest usikre)</li>
                <li>Højere tærskel = flere elementer til review (mere grundig kontrol)</li>
                <li>Standard 70% anbefales for de fleste projekter</li>
              </ul>
            </div>
          </div>
        </Form>
      </Card.Body>
    </Card>
  );
}
