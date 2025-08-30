'use client';

import React, { useState, useCallback } from 'react';
import { 
  Card, 
  Form, 
  Button, 
  ButtonGroup, 
  Badge, 
  Row, 
  Col, 
  Collapse,
  InputGroup,
  Dropdown
} from 'react-bootstrap';

interface FilterOptions {
  type: 'all' | 'DOCUMENT' | 'ROOM_DETECTION' | 'MEASUREMENT' | 'MATERIAL_CLASSIFICATION' | 'OBJECT_DETECTION';
  priority: 'all' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'all' | 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CLARIFICATION';
  confidence: {
    min: number;
    max: number;
  };
  dateRange: {
    from?: string;
    to?: string;
  };
  source: string;
  assignedTo: string;
  hasDocument: boolean | null;
  hasRoom: boolean | null;
}

interface AdvancedFiltersProps {
  /** Current filter options */
  filters: FilterOptions;
  /** Callback when filters change */
  onFiltersChange: (filters: FilterOptions) => void;
  /** Statistics for filter counts */
  stats?: {
    byType: Record<string, number>;
    byPriority: Record<string, number>;
    byStatus: Record<string, number>;
    total: number;
  };
  /** Available assignees */
  assignees?: Array<{ id: string; name?: string; email: string }>;
  /** Whether filters are expanded */
  expanded?: boolean;
  /** Callback when expansion changes */
  onExpandedChange?: (expanded: boolean) => void;
}

const typeOptions = [
  { value: 'DOCUMENT', label: 'Dokument', icon: '📄' },
  { value: 'ROOM_DETECTION', label: 'Rum', icon: '🏠' },
  { value: 'MEASUREMENT', label: 'Måling', icon: '📏' },
  { value: 'MATERIAL_CLASSIFICATION', label: 'Materiale', icon: '🎨' },
  { value: 'OBJECT_DETECTION', label: 'Objekt', icon: '🔍' }
];

const priorityOptions = [
  { value: 'LOW', label: 'Lav', variant: 'secondary' },
  { value: 'MEDIUM', label: 'Mellem', variant: 'warning' },
  { value: 'HIGH', label: 'Høj', variant: 'danger' },
  { value: 'CRITICAL', label: 'Kritisk', variant: 'danger' }
];

const statusOptions = [
  { value: 'PENDING', label: 'Afventer', variant: 'warning' },
  { value: 'IN_REVIEW', label: 'Under gennemgang', variant: 'primary' },
  { value: 'APPROVED', label: 'Godkendt', variant: 'success' },
  { value: 'REJECTED', label: 'Afvist', variant: 'danger' },
  { value: 'NEEDS_CLARIFICATION', label: 'Kræver afklaring', variant: 'info' }
];

export const AdvancedFilters: React.FC<AdvancedFiltersProps> = ({
  filters,
  onFiltersChange,
  stats,
  assignees = [],
  expanded = false,
  onExpandedChange
}) => {
  const [localExpanded, setLocalExpanded] = useState(expanded);

  const handleExpandToggle = useCallback(() => {
    const newExpanded = !localExpanded;
    setLocalExpanded(newExpanded);
    onExpandedChange?.(newExpanded);
  }, [localExpanded, onExpandedChange]);

  const updateFilters = useCallback((updates: Partial<FilterOptions>) => {
    const newFilters = { ...filters, ...updates };
    onFiltersChange(newFilters);
  }, [filters, onFiltersChange]);

  const resetFilters = useCallback(() => {
    const defaultFilters: FilterOptions = {
      type: 'all',
      priority: 'all',
      status: 'all',
      confidence: { min: 0, max: 100 },
      dateRange: {},
      source: '',
      assignedTo: '',
      hasDocument: null,
      hasRoom: null
    };
    onFiltersChange(defaultFilters);
  }, [onFiltersChange]);

  const getActiveFilterCount = useCallback(() => {
    let count = 0;
    if (filters.type !== 'all') count++;
    if (filters.priority !== 'all') count++;
    if (filters.status !== 'all') count++;
    if (filters.confidence.min > 0 || filters.confidence.max < 100) count++;
    if (filters.dateRange.from || filters.dateRange.to) count++;
    if (filters.source.trim()) count++;
    if (filters.assignedTo.trim()) count++;
    if (filters.hasDocument !== null) count++;
    if (filters.hasRoom !== null) count++;
    return count;
  }, [filters]);

  const activeFilterCount = getActiveFilterCount();

  // Preset filters
  const applyPreset = useCallback((preset: string) => {
    const presets: Record<string, Partial<FilterOptions>> = {
      'critical': {
        priority: 'CRITICAL',
        status: 'PENDING'
      },
      'low_confidence': {
        confidence: { min: 0, max: 50 },
        status: 'PENDING'
      },
      'needs_review': {
        status: 'PENDING',
        type: 'all'
      },
      'room_issues': {
        type: 'ROOM_DETECTION',
        confidence: { min: 0, max: 70 }
      },
      'measurement_errors': {
        type: 'MEASUREMENT',
        confidence: { min: 0, max: 60 }
      }
    };

    if (presets[preset]) {
      updateFilters(presets[preset]);
    }
  }, [updateFilters]);

  return (
    <Card className="advanced-filters border-0 shadow-sm">
      <Card.Header className="bg-white border-bottom">
        <div className="d-flex justify-content-between align-items-center">
          <div className="d-flex align-items-center gap-2">
            <h6 className="mb-0">🔍 Filtre</h6>
            {activeFilterCount > 0 && (
              <Badge bg="primary">{activeFilterCount} aktive</Badge>
            )}
          </div>
          <div className="d-flex align-items-center gap-2">
            {/* Quick preset buttons */}
            <Dropdown>
              <Dropdown.Toggle variant="outline-secondary" size="sm">
                ⚡ Hurtigfiltre
              </Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => applyPreset('critical')}>
                  🚨 Kritiske elementer
                </Dropdown.Item>
                <Dropdown.Item onClick={() => applyPreset('low_confidence')}>
                  ⚠️ Lav tillid (&lt;50%)
                </Dropdown.Item>
                <Dropdown.Item onClick={() => applyPreset('needs_review')}>
                  👁️ Afventer gennemgang
                </Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item onClick={() => applyPreset('room_issues')}>
                  🏠 Rumdetektionsproblemer
                </Dropdown.Item>
                <Dropdown.Item onClick={() => applyPreset('measurement_errors')}>
                  📏 Målingsfejl
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>

            <Button
              variant="outline-secondary"
              size="sm"
              onClick={resetFilters}
              disabled={activeFilterCount === 0}
            >
              🔄 Nulstil
            </Button>
            <Button
              variant="outline-primary"
              size="sm"
              onClick={handleExpandToggle}
            >
              {localExpanded ? '🔼' : '🔽'} {localExpanded ? 'Skjul' : 'Avanceret'}
            </Button>
          </div>
        </div>
      </Card.Header>

      <Card.Body className="pb-2">
        {/* Basic filters - always visible */}
        <Row className="align-items-center mb-3">
          <Col xs={12} lg={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Type</Form.Label>
              <ButtonGroup size="sm" className="w-100 d-flex">
                <Button
                  variant={filters.type === 'all' ? 'primary' : 'outline-secondary'}
                  onClick={() => updateFilters({ type: 'all' })}
                  className="flex-grow-1"
                >
                  Alle
                  {stats && <Badge bg="light" text="dark" className="ms-1">{stats.total}</Badge>}
                </Button>
                {typeOptions.map(option => {
                  const count = stats?.byType[option.value.toLowerCase()] || 0;
                  return (
                    <Button
                      key={option.value}
                      variant={filters.type === option.value ? 'primary' : 'outline-secondary'}
                      onClick={() => updateFilters({ type: option.value as any })}
                      className="flex-grow-1 d-flex align-items-center justify-content-center gap-1"
                      title={option.label}
                    >
                      <span>{option.icon}</span>
                      {count > 0 && <Badge bg="light" text="dark">{count}</Badge>}
                    </Button>
                  );
                })}
              </ButtonGroup>
            </Form.Group>
          </Col>
          
          <Col xs={12} lg={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Prioritet</Form.Label>
              <ButtonGroup size="sm" className="w-100 d-flex">
                <Button
                  variant={filters.priority === 'all' ? 'primary' : 'outline-secondary'}
                  onClick={() => updateFilters({ priority: 'all' })}
                  className="flex-grow-1"
                >
                  Alle
                </Button>
                {priorityOptions.map(option => {
                  const count = stats?.byPriority[option.value.toLowerCase()] || 0;
                  return (
                    <Button
                      key={option.value}
                      variant={filters.priority === option.value ? 'primary' : 'outline-secondary'}
                      onClick={() => updateFilters({ priority: option.value as any })}
                      className="flex-grow-1"
                    >
                      {option.label}
                      {count > 0 && <Badge bg="light" text="dark" className="ms-1">{count}</Badge>}
                    </Button>
                  );
                })}
              </ButtonGroup>
            </Form.Group>
          </Col>

          <Col xs={12} lg={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1 d-flex justify-content-between">
                <span>AI Tillid</span>
                <span className="text-muted">{filters.confidence.min}-{filters.confidence.max}%</span>
              </Form.Label>
              <div className="d-flex gap-2">
                <Form.Range
                  min="0"
                  max="100"
                  step="5"
                  value={filters.confidence.min}
                  onChange={(e) => updateFilters({ 
                    confidence: { 
                      ...filters.confidence, 
                      min: parseInt(e.target.value) 
                    } 
                  })}
                  className="flex-grow-1"
                />
                <Form.Range
                  min="0"
                  max="100"
                  step="5"
                  value={filters.confidence.max}
                  onChange={(e) => updateFilters({ 
                    confidence: { 
                      ...filters.confidence, 
                      max: parseInt(e.target.value) 
                    } 
                  })}
                  className="flex-grow-1"
                />
              </div>
            </Form.Group>
          </Col>
        </Row>

        {/* Advanced filters - collapsible */}
        <Collapse in={localExpanded}>
          <div>
            <hr className="my-3" />
            
            <Row>
              <Col xs={12} lg={6}>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Status</Form.Label>
                  <Form.Select
                    size="sm"
                    value={filters.status}
                    onChange={(e) => updateFilters({ status: e.target.value as any })}
                  >
                    <option value="all">Alle statusser</option>
                    {statusOptions.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>

              <Col xs={12} lg={6}>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Tildelt til</Form.Label>
                  <Form.Select
                    size="sm"
                    value={filters.assignedTo}
                    onChange={(e) => updateFilters({ assignedTo: e.target.value })}
                  >
                    <option value="">Alle brugere</option>
                    <option value="unassigned">Ikke tildelt</option>
                    {assignees.map(assignee => (
                      <option key={assignee.id} value={assignee.id}>
                        {assignee.name || assignee.email}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>

              <Col xs={12} lg={6}>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Dato interval</Form.Label>
                  <Row>
                    <Col>
                      <Form.Control
                        type="date"
                        size="sm"
                        value={filters.dateRange.from || ''}
                        onChange={(e) => updateFilters({ 
                          dateRange: { 
                            ...filters.dateRange, 
                            from: e.target.value || undefined 
                          } 
                        })}
                        placeholder="Fra dato"
                      />
                    </Col>
                    <Col>
                      <Form.Control
                        type="date"
                        size="sm"
                        value={filters.dateRange.to || ''}
                        onChange={(e) => updateFilters({ 
                          dateRange: { 
                            ...filters.dateRange, 
                            to: e.target.value || undefined 
                          } 
                        })}
                        placeholder="Til dato"
                      />
                    </Col>
                  </Row>
                </Form.Group>
              </Col>

              <Col xs={12} lg={6}>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Kilde</Form.Label>
                  <Form.Control
                    type="text"
                    size="sm"
                    value={filters.source}
                    onChange={(e) => updateFilters({ source: e.target.value })}
                    placeholder="Søg i kilde..."
                  />
                </Form.Group>
              </Col>

              <Col xs={12}>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Relaterede data</Form.Label>
                  <div className="d-flex gap-3">
                    <Form.Check
                      type="radio"
                      name="hasDocument"
                      id="hasDocument-all"
                      label="Alle"
                      checked={filters.hasDocument === null}
                      onChange={() => updateFilters({ hasDocument: null })}
                    />
                    <Form.Check
                      type="radio"
                      name="hasDocument"
                      id="hasDocument-yes"
                      label="Med dokument"
                      checked={filters.hasDocument === true}
                      onChange={() => updateFilters({ hasDocument: true })}
                    />
                    <Form.Check
                      type="radio"
                      name="hasDocument"
                      id="hasDocument-no"
                      label="Uden dokument"
                      checked={filters.hasDocument === false}
                      onChange={() => updateFilters({ hasDocument: false })}
                    />
                  </div>
                </Form.Group>
              </Col>
            </Row>

            {/* Filter summary */}
            {activeFilterCount > 0 && (
              <div className="mt-3 p-2 bg-light rounded">
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <small className="fw-semibold">Aktive filtre:</small>
                  {filters.type !== 'all' && (
                    <Badge bg="primary" className="d-flex align-items-center gap-1">
                      Type: {typeOptions.find(t => t.value === filters.type)?.label}
                      <button 
                        className="btn-close btn-close-white ms-1"
                        style={{ fontSize: '0.6rem' }}
                        onClick={() => updateFilters({ type: 'all' })}
                      ></button>
                    </Badge>
                  )}
                  {filters.priority !== 'all' && (
                    <Badge bg="primary" className="d-flex align-items-center gap-1">
                      Prioritet: {priorityOptions.find(p => p.value === filters.priority)?.label}
                      <button 
                        className="btn-close btn-close-white ms-1"
                        style={{ fontSize: '0.6rem' }}
                        onClick={() => updateFilters({ priority: 'all' })}
                      ></button>
                    </Badge>
                  )}
                  {(filters.confidence.min > 0 || filters.confidence.max < 100) && (
                    <Badge bg="primary" className="d-flex align-items-center gap-1">
                      Tillid: {filters.confidence.min}-{filters.confidence.max}%
                      <button 
                        className="btn-close btn-close-white ms-1"
                        style={{ fontSize: '0.6rem' }}
                        onClick={() => updateFilters({ confidence: { min: 0, max: 100 } })}
                      ></button>
                    </Badge>
                  )}
                  {/* Add more active filter badges as needed */}
                </div>
              </div>
            )}
          </div>
        </Collapse>
      </Card.Body>
    </Card>
  );
};

export default AdvancedFilters;