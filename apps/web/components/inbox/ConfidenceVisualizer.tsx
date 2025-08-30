'use client';

import React, { useMemo } from 'react';
import { Card, ProgressBar, Badge, Row, Col, Alert } from 'react-bootstrap';

interface ConfidenceFactor {
  name: string;
  value: number;
  weight: number;
  description: string;
}

interface ConfidenceVisualizerProps {
  /** Overall confidence score (0-100) */
  confidence: number;
  /** Breakdown of confidence factors */
  factors?: ConfidenceFactor[];
  /** Confidence threshold for warnings */
  threshold?: number;
  /** Type of AI analysis */
  analysisType?: 'ROOM_DETECTION' | 'MEASUREMENT' | 'MATERIAL_CLASSIFICATION' | 'OBJECT_DETECTION' | 'DOCUMENT';
  /** Whether to show detailed breakdown */
  showDetails?: boolean;
  /** Custom CSS class */
  className?: string;
}

// Default confidence factors based on analysis type
const DEFAULT_FACTORS: Record<string, ConfidenceFactor[]> = {
  ROOM_DETECTION: [
    { name: 'Visual Match', value: 75, weight: 0.3, description: 'How well the detected area matches visual room patterns' },
    { name: 'Size Consistency', value: 80, weight: 0.25, description: 'Whether the room size is realistic for the type' },
    { name: 'Context Match', value: 65, weight: 0.2, description: 'How well the room fits in the overall floor plan context' },
    { name: 'Shape Recognition', value: 70, weight: 0.15, description: 'Geometric shape analysis accuracy' },
    { name: 'Boundary Clarity', value: 60, weight: 0.1, description: 'Clarity of room boundaries in the image' }
  ],
  MEASUREMENT: [
    { name: 'Scale Detection', value: 70, weight: 0.4, description: 'Accuracy of scale/measurement reference detection' },
    { name: 'Line Quality', value: 85, weight: 0.3, description: 'Quality and clarity of measurement lines' },
    { name: 'Reference Points', value: 60, weight: 0.2, description: 'Reliability of reference points used for measurements' },
    { name: 'Calculation Accuracy', value: 90, weight: 0.1, description: 'Mathematical accuracy of calculations' }
  ],
  MATERIAL_CLASSIFICATION: [
    { name: 'Texture Match', value: 65, weight: 0.35, description: 'How well detected textures match known material patterns' },
    { name: 'Color Analysis', value: 75, weight: 0.25, description: 'Color consistency with material expectations' },
    { name: 'Pattern Recognition', value: 70, weight: 0.25, description: 'Pattern matching accuracy' },
    { name: 'Lighting Conditions', value: 55, weight: 0.15, description: 'Quality of lighting in the analyzed area' }
  ],
  OBJECT_DETECTION: [
    { name: 'Object Clarity', value: 80, weight: 0.4, description: 'How clearly the object is visible in the image' },
    { name: 'Context Relevance', value: 70, weight: 0.3, description: 'How well the object fits in the detected context' },
    { name: 'Size Validation', value: 75, weight: 0.2, description: 'Whether object size is realistic' },
    { name: 'Edge Detection', value: 85, weight: 0.1, description: 'Quality of object edge detection' }
  ],
  DOCUMENT: [
    { name: 'Image Quality', value: 60, weight: 0.4, description: 'Overall quality and resolution of the document image' },
    { name: 'Text Readability', value: 70, weight: 0.3, description: 'Clarity and readability of text elements' },
    { name: 'Layout Recognition', value: 80, weight: 0.2, description: 'Accuracy of document layout analysis' },
    { name: 'Format Compliance', value: 90, weight: 0.1, description: 'How well the document matches expected formats' }
  ]
};

export const ConfidenceVisualizer: React.FC<ConfidenceVisualizerProps> = ({
  confidence,
  factors,
  threshold = 70,
  analysisType = 'ROOM_DETECTION',
  showDetails = true,
  className = ''
}) => {
  // Use provided factors or defaults based on analysis type
  const confidenceFactors = factors || DEFAULT_FACTORS[analysisType] || DEFAULT_FACTORS.ROOM_DETECTION;

  // Calculate weighted confidence from factors
  const calculatedConfidence = useMemo(() => {
    if (!confidenceFactors || confidenceFactors.length === 0) return confidence;
    
    const weightedSum = confidenceFactors.reduce((sum, factor) => {
      return sum + (factor.value * factor.weight);
    }, 0);
    
    return Math.round(weightedSum);
  }, [confidenceFactors, confidence]);

  // Determine confidence level and styling
  const confidenceLevel = useMemo(() => {
    const score = confidence || calculatedConfidence;
    
    if (score < 30) return { label: 'Kritisk lav', color: 'danger', icon: '🚨', description: 'Kræver omgående gennemgang' };
    if (score < 50) return { label: 'Meget lav', color: 'danger', icon: '⚠️', description: 'Høj risiko for fejl' };
    if (score < 70) return { label: 'Lav', color: 'warning', icon: '⚡', description: 'Manuel verifikation anbefalet' };
    if (score < 85) return { label: 'Moderat', color: 'info', icon: '✅', description: 'Acceptabel kvalitet' };
    return { label: 'Høj', color: 'success', icon: '🎯', description: 'Høj tillid til resultatet' };
  }, [confidence, calculatedConfidence]);

  const finalConfidence = confidence || calculatedConfidence;
  const isUnderThreshold = finalConfidence < threshold;

  // Get improvement suggestions
  const improvementSuggestions = useMemo(() => {
    if (!showDetails || !confidenceFactors) return [];
    
    return confidenceFactors
      .filter(factor => factor.value < 70)
      .sort((a, b) => a.value - b.value)
      .slice(0, 3)
      .map(factor => ({
        factor: factor.name,
        score: factor.value,
        suggestion: getImprovementSuggestion(factor.name, analysisType)
      }));
  }, [confidenceFactors, showDetails, analysisType]);

  return (
    <Card className={`confidence-visualizer ${className}`}>
      <Card.Header className="d-flex justify-content-between align-items-center">
        <div className="d-flex align-items-center gap-2">
          <h6 className="mb-0">📊 Tillidsanalyse</h6>
          <Badge bg={confidenceLevel.color}>
            {confidenceLevel.icon} {confidenceLevel.label}
          </Badge>
        </div>
        <div className="d-flex align-items-center gap-2">
          <span className="fw-bold" style={{ fontSize: '1.1rem' }}>
            {Math.round(finalConfidence)}%
          </span>
        </div>
      </Card.Header>

      <Card.Body>
        {/* Main confidence display */}
        <div className="mb-4">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <span className="fw-semibold">Samlet tillid</span>
            <span className="text-muted">{confidenceLevel.description}</span>
          </div>
          <ProgressBar
            variant={confidenceLevel.color}
            now={finalConfidence}
            style={{ height: '12px', borderRadius: '6px' }}
          />
          
          {isUnderThreshold && (
            <Alert variant="warning" className="mt-2 mb-0 py-2">
              <div className="d-flex align-items-center gap-2">
                <span>⚠️</span>
                <small>
                  Under tærskel ({threshold}%) - kræver manuel gennemgang
                </small>
              </div>
            </Alert>
          )}
        </div>

        {/* Detailed factor breakdown */}
        {showDetails && confidenceFactors && (
          <div>
            <h6 className="text-muted mb-3">Faktor opdeling</h6>
            <Row>
              {confidenceFactors.map((factor, index) => (
                <Col key={index} xs={12} md={6} className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span style={{ fontSize: '0.875rem', fontWeight: '500' }}>
                      {factor.name}
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      <Badge 
                        bg={factor.value < 50 ? 'danger' : factor.value < 70 ? 'warning' : 'success'}
                        style={{ fontSize: '0.7rem' }}
                      >
                        {Math.round(factor.value)}%
                      </Badge>
                      <span style={{ fontSize: '0.7rem', color: '#6c757d' }}>
                        (vægtet {Math.round(factor.weight * 100)}%)
                      </span>
                    </div>
                  </div>
                  <ProgressBar
                    variant={factor.value < 50 ? 'danger' : factor.value < 70 ? 'warning' : 'success'}
                    now={factor.value}
                    style={{ height: '6px' }}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#6c757d', marginTop: '0.25rem' }}>
                    {factor.description}
                  </div>
                </Col>
              ))}
            </Row>
          </div>
        )}

        {/* Improvement suggestions */}
        {showDetails && improvementSuggestions.length > 0 && (
          <Alert variant="info" className="mt-3">
            <div className="d-flex align-items-start gap-2">
              <span>💡</span>
              <div>
                <strong>Forbedringsforslag:</strong>
                <ul className="mb-0 mt-1">
                  {improvementSuggestions.map((suggestion, index) => (
                    <li key={index} style={{ fontSize: '0.875rem' }}>
                      <strong>{suggestion.factor}</strong> ({suggestion.score}%): {suggestion.suggestion}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Alert>
        )}

        {/* Analysis type indicator */}
        <div className="mt-3 pt-2 border-top">
          <div className="d-flex justify-content-between align-items-center">
            <small className="text-muted">
              Analyse type: <strong>{getAnalysisTypeLabel(analysisType)}</strong>
            </small>
            <small className="text-muted">
              Beregnet: {new Date().toLocaleTimeString('da-DK')}
            </small>
          </div>
        </div>
      </Card.Body>
    </Card>
  );
};

// Helper functions
function getAnalysisTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    ROOM_DETECTION: 'Rumdetektion',
    MEASUREMENT: 'Måling',
    MATERIAL_CLASSIFICATION: 'Materialeklassifikation',
    OBJECT_DETECTION: 'Objektdetektion',
    DOCUMENT: 'Dokumentanalyse'
  };
  return labels[type] || type;
}

function getImprovementSuggestion(factorName: string, analysisType: string): string {
  const suggestions: Record<string, Record<string, string>> = {
    ROOM_DETECTION: {
      'Visual Match': 'Forbedre billedkvalitet eller belysning',
      'Size Consistency': 'Verificer rumdimensioner manuelt',
      'Context Match': 'Kontroller sammenhæng med tilstødende rum',
      'Shape Recognition': 'Tjek for tydelige roomgrænser',
      'Boundary Clarity': 'Brug billede med højere opløsning'
    },
    MEASUREMENT: {
      'Scale Detection': 'Tilføj tydelig målestok eller reference',
      'Line Quality': 'Brug billede med skarpere linjer',
      'Reference Points': 'Markér tydelige referencepunkter',
      'Calculation Accuracy': 'Verificer matemdatiske beregninger'
    },
    MATERIAL_CLASSIFICATION: {
      'Texture Match': 'Brug nærbillede af materialet',
      'Color Analysis': 'Forbedre farvegengivelse i billedet',
      'Pattern Recognition': 'Vis materialet under god belysning',
      'Lighting Conditions': 'Optag under naturligt lys'
    }
  };

  return suggestions[analysisType]?.[factorName] || 'Overvej manuel verifikation';
}

export default ConfidenceVisualizer;