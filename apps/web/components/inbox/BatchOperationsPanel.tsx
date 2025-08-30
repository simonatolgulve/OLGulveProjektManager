'use client';

import React, { useState, useCallback } from 'react';
import { 
  Offcanvas, 
  Card, 
  Button, 
  ButtonGroup, 
  Form, 
  Alert, 
  ProgressBar,
  Badge,
  Row,
  Col,
  Spinner,
  Modal
} from 'react-bootstrap';

interface BatchOperation {
  id: string;
  name: string;
  description: string;
  icon: string;
  variant: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'secondary';
  requiresConfirmation: boolean;
  canUndo: boolean;
}

interface BatchOperationsPanelProps {
  /** Whether the panel is visible */
  show: boolean;
  /** Callback to hide the panel */
  onHide: () => void;
  /** Selected item IDs */
  selectedItems: Set<string>;
  /** All items for context */
  items: Array<{
    id: string;
    title: string;
    type: string;
    priority: string;
    confidence: number;
  }>;
  /** Callback when operation is executed */
  onExecuteOperation: (operation: string, itemIds: string[], options?: any) => Promise<void>;
  /** Whether operations are currently running */
  isLoading?: boolean;
}

const availableOperations: BatchOperation[] = [
  {
    id: 'approve',
    name: 'Godkend alle',
    description: 'Godkend alle valgte elementer og marker som behandlet',
    icon: '✅',
    variant: 'success',
    requiresConfirmation: true,
    canUndo: false
  },
  {
    id: 'reject',
    name: 'Afvis alle',
    description: 'Afvis alle valgte elementer og fjern fra inbox',
    icon: '❌',
    variant: 'danger',
    requiresConfirmation: true,
    canUndo: false
  },
  {
    id: 'mark_review',
    name: 'Marker til gennemgang',
    description: 'Sæt alle valgte elementer til "Under gennemgang"',
    icon: '👁️',
    variant: 'primary',
    requiresConfirmation: false,
    canUndo: true
  },
  {
    id: 'assign',
    name: 'Tildel til bruger',
    description: 'Tildel alle valgte elementer til en specifik bruger',
    icon: '👤',
    variant: 'info',
    requiresConfirmation: false,
    canUndo: true
  },
  {
    id: 'change_priority',
    name: 'Ændre prioritet',
    description: 'Opdater prioritet for alle valgte elementer',
    icon: '⚡',
    variant: 'warning',
    requiresConfirmation: false,
    canUndo: true
  },
  {
    id: 'export',
    name: 'Eksporter data',
    description: 'Eksporter valgte elementer til CSV eller JSON',
    icon: '📤',
    variant: 'secondary',
    requiresConfirmation: false,
    canUndo: false
  }
];

export const BatchOperationsPanel: React.FC<BatchOperationsPanelProps> = ({
  show,
  onHide,
  selectedItems,
  items,
  onExecuteOperation,
  isLoading = false
}) => {
  const [selectedOperation, setSelectedOperation] = useState<BatchOperation | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [operationOptions, setOperationOptions] = useState<any>({});
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState('');

  // Get selected item details
  const selectedItemsDetails = Array.from(selectedItems).map(id => 
    items.find(item => item.id === id)
  ).filter(Boolean);

  // Calculate statistics
  const stats = {
    total: selectedItems.size,
    byType: selectedItemsDetails.reduce((acc, item) => {
      if (item) {
        acc[item.type] = (acc[item.type] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>),
    byPriority: selectedItemsDetails.reduce((acc, item) => {
      if (item) {
        acc[item.priority] = (acc[item.priority] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>),
    avgConfidence: selectedItemsDetails.reduce((sum, item) => sum + (item?.confidence || 0), 0) / selectedItemsDetails.length
  };

  const handleOperationSelect = useCallback((operation: BatchOperation) => {
    setSelectedOperation(operation);
    if (operation.requiresConfirmation) {
      setShowConfirmModal(true);
    } else {
      // For non-confirmation operations, show options directly
      setOperationOptions({});
    }
  }, []);

  const executeOperation = useCallback(async () => {
    if (!selectedOperation) return;

    try {
      setProgress(0);
      setCurrentStep(`Udfører ${selectedOperation.name.toLowerCase()}...`);
      
      await onExecuteOperation(
        selectedOperation.id, 
        Array.from(selectedItems),
        operationOptions
      );

      setProgress(100);
      setCurrentStep('Fuldført!');
      
      // Reset state after success
      setTimeout(() => {
        setSelectedOperation(null);
        setOperationOptions({});
        setProgress(0);
        setCurrentStep('');
        setShowConfirmModal(false);
        onHide();
      }, 1000);

    } catch (error) {
      console.error('Batch operation failed:', error);
      setCurrentStep('Fejl opstod!');
    }
  }, [selectedOperation, selectedItems, operationOptions, onExecuteOperation, onHide]);

  const renderOperationOptions = () => {
    if (!selectedOperation) return null;

    switch (selectedOperation.id) {
      case 'assign':
        return (
          <Form.Group className="mb-3">
            <Form.Label>Vælg bruger</Form.Label>
            <Form.Select 
              value={operationOptions.assignedTo || ''}
              onChange={(e) => setOperationOptions({...operationOptions, assignedTo: e.target.value})}
            >
              <option value="">Vælg bruger...</option>
              <option value="user1">John Doe</option>
              <option value="user2">Jane Smith</option>
              <option value="user3">Bob Johnson</option>
            </Form.Select>
          </Form.Group>
        );

      case 'change_priority':
        return (
          <Form.Group className="mb-3">
            <Form.Label>Ny prioritet</Form.Label>
            <div className="d-flex gap-2">
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map(priority => (
                <Button
                  key={priority}
                  variant={operationOptions.priority === priority ? 'primary' : 'outline-secondary'}
                  size="sm"
                  onClick={() => setOperationOptions({...operationOptions, priority})}
                >
                  {priority}
                </Button>
              ))}
            </div>
          </Form.Group>
        );

      case 'export':
        return (
          <div>
            <Form.Group className="mb-3">
              <Form.Label>Eksport format</Form.Label>
              <div className="d-flex gap-2">
                <Button
                  variant={operationOptions.format === 'csv' ? 'primary' : 'outline-secondary'}
                  size="sm"
                  onClick={() => setOperationOptions({...operationOptions, format: 'csv'})}
                >
                  📄 CSV
                </Button>
                <Button
                  variant={operationOptions.format === 'json' ? 'primary' : 'outline-secondary'}
                  size="sm"
                  onClick={() => setOperationOptions({...operationOptions, format: 'json'})}
                >
                  📋 JSON
                </Button>
              </div>
            </Form.Group>
            <Form.Group className="mb-3">
              <Form.Check
                type="checkbox"
                label="Inkluder metadata"
                checked={operationOptions.includeMetadata || false}
                onChange={(e) => setOperationOptions({
                  ...operationOptions, 
                  includeMetadata: e.target.checked
                })}
              />
            </Form.Group>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <Offcanvas show={show} onHide={onHide} placement="end" style={{ width: '400px' }}>
        <Offcanvas.Header closeButton>
          <Offcanvas.Title className="d-flex align-items-center gap-2">
            ⚡ Massehandlinger
            <Badge bg="primary">{selectedItems.size} valgt</Badge>
          </Offcanvas.Title>
        </Offcanvas.Header>
        
        <Offcanvas.Body>
          {selectedItems.size === 0 ? (
            <Alert variant="info">
              <div className="text-center">
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📋</div>
                <h6>Ingen elementer valgt</h6>
                <p className="mb-0">Vælg elementer fra listen for at bruge massehandlinger.</p>
              </div>
            </Alert>
          ) : (
            <>
              {/* Selection summary */}
              <Card className="mb-4">
                <Card.Header>
                  <h6 className="mb-0">📊 Valgte elementer ({stats.total})</h6>
                </Card.Header>
                <Card.Body>
                  <Row className="text-center">
                    <Col xs={4}>
                      <div className="fw-bold text-primary">{stats.total}</div>
                      <small className="text-muted">Total</small>
                    </Col>
                    <Col xs={4}>
                      <div className="fw-bold text-warning">{Math.round(stats.avgConfidence)}%</div>
                      <small className="text-muted">Gns. tillid</small>
                    </Col>
                    <Col xs={4}>
                      <div className="fw-bold text-info">{Object.keys(stats.byType).length}</div>
                      <small className="text-muted">Typer</small>
                    </Col>
                  </Row>
                  
                  {Object.keys(stats.byType).length > 0 && (
                    <div className="mt-3">
                      <small className="text-muted d-block mb-2">Fordeling:</small>
                      <div className="d-flex flex-wrap gap-1">
                        {Object.entries(stats.byType).map(([type, count]) => (
                          <Badge key={type} bg="light" text="dark">
                            {type}: {count}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </Card.Body>
              </Card>

              {/* Operations */}
              <div className="mb-4">
                <h6 className="text-muted mb-3">Tilgængelige handlinger</h6>
                <div className="d-grid gap-2">
                  {availableOperations.map(operation => (
                    <Button
                      key={operation.id}
                      variant={operation.variant}
                      className="d-flex align-items-center justify-content-start gap-3 p-3"
                      onClick={() => handleOperationSelect(operation)}
                      disabled={isLoading}
                    >
                      <span style={{ fontSize: '1.5rem' }}>{operation.icon}</span>
                      <div className="text-start">
                        <div className="fw-semibold">{operation.name}</div>
                        <small className="opacity-75">{operation.description}</small>
                      </div>
                    </Button>
                  ))}
                </div>
              </div>

              {/* Operation options */}
              {selectedOperation && !selectedOperation.requiresConfirmation && (
                <Card className="mb-4">
                  <Card.Header>
                    <h6 className="mb-0">⚙️ Indstillinger for {selectedOperation.name}</h6>
                  </Card.Header>
                  <Card.Body>
                    {renderOperationOptions()}
                    <div className="d-flex gap-2">
                      <Button
                        variant="success"
                        onClick={executeOperation}
                        disabled={isLoading}
                        className="flex-grow-1"
                      >
                        {isLoading ? <Spinner size="sm" className="me-2" /> : selectedOperation.icon}
                        Udfør
                      </Button>
                      <Button
                        variant="outline-secondary"
                        onClick={() => setSelectedOperation(null)}
                      >
                        Annuller
                      </Button>
                    </div>
                  </Card.Body>
                </Card>
              )}

              {/* Progress */}
              {isLoading && (
                <Card>
                  <Card.Body>
                    <div className="text-center mb-3">
                      <Spinner animation="border" variant="primary" />
                    </div>
                    <ProgressBar 
                      now={progress} 
                      label={`${progress}%`}
                      className="mb-2"
                    />
                    <small className="text-muted">{currentStep}</small>
                  </Card.Body>
                </Card>
              )}
            </>
          )}
        </Offcanvas.Body>
      </Offcanvas>

      {/* Confirmation Modal */}
      <Modal 
        show={showConfirmModal} 
        onHide={() => setShowConfirmModal(false)}
        centered
      >
        <Modal.Header closeButton>
          <Modal.Title className="d-flex align-items-center gap-2">
            {selectedOperation?.icon} Bekræft handling
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {selectedOperation && (
            <>
              <Alert variant="warning">
                <div className="d-flex align-items-start gap-2">
                  <span>⚠️</span>
                  <div>
                    <strong>Du er ved at {selectedOperation.name.toLowerCase()}</strong>
                    <div className="mt-1">
                      {selectedOperation.description}
                    </div>
                    {!selectedOperation.canUndo && (
                      <div className="mt-2">
                        <Badge bg="danger">Kan ikke fortrydes</Badge>
                      </div>
                    )}
                  </div>
                </div>
              </Alert>

              <div className="mb-3">
                <strong>Påvirkede elementer:</strong> {selectedItems.size}
                <div className="mt-1">
                  {selectedItemsDetails.slice(0, 3).filter(item => item !== undefined).map(item => item && (
                    <div key={item.id} className="text-muted small">
                      • {item.title}
                    </div>
                  ))}
                  {selectedItemsDetails.length > 3 && (
                    <div className="text-muted small">
                      ... og {selectedItemsDetails.length - 3} flere
                    </div>
                  )}
                </div>
              </div>

              {renderOperationOptions()}
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button 
            variant="outline-secondary" 
            onClick={() => setShowConfirmModal(false)}
          >
            Annuller
          </Button>
          <Button 
            variant={selectedOperation?.variant || 'primary'}
            onClick={executeOperation}
            disabled={isLoading}
          >
            {isLoading ? <Spinner size="sm" className="me-2" /> : selectedOperation?.icon}
            Bekræft og udfør
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

export default BatchOperationsPanel;