'use client';

import { Card, Row, Col, Button, Table, Form, Badge, Alert, Spinner } from 'react-bootstrap';
import { useState, useEffect } from 'react';
import { Room } from '@/components/plans/PlanViewer';

// Define the missing types locally since shared types don't exist
interface PricebookItem {
  id: string;
  name: string;
  category: string;
  unitPrice: number;
  basePrice: string;
  unit: string;
  description?: string;
}

interface EstimateItem {
  id: string;
  roomId: string;
  materialId: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface Estimate {
  id: string;
  projectId: string;
  estimateNumber: string;
  totalAmount: number;
  status: string;
  items: EstimateItem[];
  createdAt: string;
  updatedAt: string;
}
import { MaterialSelector } from './MaterialSelector';
import { QuoteGenerationModal } from './QuoteGenerationModal';

interface EstimationTabProps {
  caseData: any;
  onUpdate: () => void;
}

interface EstimationRoom extends Room {
  selectedMaterial?: PricebookItem;
  customPrice?: number;
  projectId?: string;
  createdAt?: Date;
}

interface EstimationState {
  rooms: EstimationRoom[];
  laborHours: number;
  laborRate: number;
  transportCost: number;
  miscCosts: number;
  discount: number;
  currentEstimate?: Estimate;
}

export function EstimationTab({ caseData, onUpdate }: EstimationTabProps) {
  const [state, setState] = useState<EstimationState>({
    rooms: [],
    laborHours: 40,
    laborRate: 450,
    transportCost: 1500,
    miscCosts: 2000,
    discount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showMaterialSelector, setShowMaterialSelector] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [selectedRoomIndex, setSelectedRoomIndex] = useState<number | null>(null);

  // Load project rooms on mount
  useEffect(() => {
    const projectId = getProjectId();
    if (projectId) {
      loadProjectRooms();
      loadProjectEstimates();
    }
  }, [caseData]);

  const getProjectId = () => {
    // Handle different case data structures
    if (caseData?.type === 'project' && caseData?.projectData?.id) {
      return caseData.projectData.id;
    }
    if (caseData?.project?.id) {
      return caseData.project.id;
    }
    if (caseData?.leadData?.id && caseData?.type === 'lead') {
      // For leads, we might need to check if there's an associated project
      // For now, return null and show a message about creating a project first
      return null;
    }
    return null;
  };

  const loadProjectRooms = async () => {
    const projectId = getProjectId();
    if (!projectId) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch(`/api/proxy/rooms/project/${projectId}`);
      if (!response.ok) throw new Error('Failed to load rooms');
      
      const rooms = await response.json();
      setState(prev => ({
        ...prev,
        rooms: rooms.map((room: Room) => ({
          ...room,
          area: room.area || 0,
          selectedMaterial: undefined,
          customPrice: undefined,
        }))
      }));
    } catch (err) {
      console.error('Error loading rooms:', err);
      setError('Kunne ikke indlæse rum data');
    } finally {
      setLoading(false);
    }
  };

  const loadProjectEstimates = async () => {
    const projectId = getProjectId();
    if (!projectId) return;
    
    try {
      const response = await fetch(`/api/proxy/estimates/project/${projectId}`);
      if (!response.ok) return; // No estimates yet is OK
      
      const data = await response.json();
      if (data.estimates && data.estimates.length > 0) {
        // Load the latest estimate
        const latestEstimate = data.estimates[0];
        setState(prev => ({ ...prev, currentEstimate: latestEstimate }));
      }
    } catch (err) {
      console.error('Error loading estimates:', err);
      // Don't show error for estimates as it's not critical
    }
  };

  const calculateMaterialsTotal = () => {
    return state.rooms.reduce((total, room) => {
      const price = room.customPrice || parseFloat(room.selectedMaterial?.basePrice || '0');
      return total + ((room.area || 0) * price);
    }, 0);
  };

  const calculateLaborTotal = () => {
    return state.laborHours * state.laborRate;
  };

  const calculateSubtotal = () => {
    return calculateMaterialsTotal() + calculateLaborTotal() + state.transportCost + state.miscCosts;
  };

  const calculateDiscount = () => {
    return calculateSubtotal() * (state.discount / 100);
  };

  const calculateTotal = () => {
    return calculateSubtotal() - calculateDiscount();
  };

  const calculateTotalArea = () => {
    return state.rooms.reduce((total, room) => total + (room.area || 0), 0);
  };

  const handleSelectMaterial = (material: PricebookItem) => {
    if (selectedRoomIndex === null) return;
    
    setState(prev => ({
      ...prev,
      rooms: prev.rooms.map((room, index) => 
        index === selectedRoomIndex 
          ? { ...room, selectedMaterial: material, customPrice: parseFloat(material.basePrice) }
          : room
      )
    }));
    setSelectedRoomIndex(null);
  };

  const handleRoomUpdate = (roomIndex: number, field: string, value: any) => {
    setState(prev => ({
      ...prev,
      rooms: prev.rooms.map((room, index) => 
        index === roomIndex ? { ...room, [field]: value } : room
      )
    }));
  };

  const handleAddRoom = () => {
    const newRoom: EstimationRoom = {
      id: `temp_${Date.now()}`,
      name: 'Nyt rum',
      type: 'OTHER',
      area: 0,
      polygon: [],
      projectId: getProjectId() || '',
      createdAt: new Date(),
    };
    
    setState(prev => ({
      ...prev,
      rooms: [...prev.rooms, newRoom]
    }));
  };

  const handleRemoveRoom = (roomIndex: number) => {
    setState(prev => ({
      ...prev,
      rooms: prev.rooms.filter((_, index) => index !== roomIndex)
    }));
  };

  const handleSaveEstimate = async () => {
    const projectId = getProjectId();
    if (!projectId) {
      setError('Projekt ID mangler - opret venligst et projekt først');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      // Prepare estimate items
      const items = [
        // Material items
        ...state.rooms
          .filter(room => room.selectedMaterial && (room.area || 0) > 0)
          .map(room => ({
            description: `${room.selectedMaterial!.name} - ${room.name}`,
            quantity: room.area || 0,
            unitPrice: room.customPrice || parseFloat(room.selectedMaterial!.basePrice),
            discount: 0,
            pricebookItemId: room.selectedMaterial!.id
          })),
        // Labor item
        {
          description: 'Arbejdsløn',
          quantity: state.laborHours,
          unitPrice: state.laborRate,
          discount: 0
        },
        // Transport item
        {
          description: 'Transport',
          quantity: 1,
          unitPrice: state.transportCost,
          discount: 0
        },
        // Misc costs item
        {
          description: 'Diverse materialer',
          quantity: 1,
          unitPrice: state.miscCosts,
          discount: 0
        }
      ];

      const estimateData = {
        projectId,
        salesCaseId: caseData?.id,
        items,
        discount: state.discount / 100,
        notes: 'Gulv renovering estimat'
      };

      const response = await fetch('/api/proxy/estimates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(estimateData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || 'Failed to save estimate');
      }

      const savedEstimate = await response.json();
      setState(prev => ({ ...prev, currentEstimate: savedEstimate }));
      setSuccess('Estimat gemt succesfuldt!');
      onUpdate();

    } catch (err) {
      console.error('Error saving estimate:', err);
      setError(err instanceof Error ? err.message : 'Ukendt fejl opstod');
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0
    }).format(value);
  };

  if (loading && state.rooms.length === 0) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Indlæser...</span>
        </Spinner>
        <div className="mt-2">Indlæser rum data...</div>
      </div>
    );
  }

  // Show message if no project is available
  if (!getProjectId()) {
    return (
      <div className="text-center py-5">
        <Alert variant="info">
          <h5>Projekt krævet for estimering</h5>
          <p>
            For at kunne lave et estimat skal der først være oprettet et projekt. 
            {caseData?.type === 'lead' && (
              <span>
                Gå til <strong>Lead Detaljer</strong> fanen og konverter lead'et til et projekt først.
              </span>
            )}
          </p>
        </Alert>
      </div>
    );
  }

  return (
    <div>
      {/* Error and Success Messages */}
      {error && (
        <Alert variant="danger" className="mb-3">
          {error}
        </Alert>
      )}
      
      {success && (
        <Alert variant="success" className="mb-3">
          {success}
        </Alert>
      )}

      {/* Summary Cards */}
      <Row className="mb-4">
        <Col md={3}>
          <Card className="text-center">
            <Card.Body>
              <h6 className="text-muted mb-1">Total Areal</h6>
              <h4>{calculateTotalArea()} m²</h4>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="text-center">
            <Card.Body>
              <h6 className="text-muted mb-1">Antal Rum</h6>
              <h4>{state.rooms.length}</h4>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="text-center">
            <Card.Body>
              <h6 className="text-muted mb-1">Materialer</h6>
              <h4>{formatCurrency(calculateMaterialsTotal())}</h4>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3}>
          <Card className="text-center">
            <Card.Body>
              <h6 className="text-muted mb-1">Total Estimat</h6>
              <h4>{formatCurrency(calculateTotal())}</h4>
              <small className="text-muted">Inkl. moms</small>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Rooms Table */}
      <Card className="mb-4">
        <Card.Header className="d-flex justify-content-between align-items-center">
          <h5 className="mb-0">Rum og Materialer</h5>
          <Button variant="primary" size="sm" onClick={handleAddRoom}>
            ➕ Tilføj rum
          </Button>
        </Card.Header>
        <Card.Body>
          {state.rooms.length === 0 ? (
            <div className="text-center py-4 text-muted">
              Ingen rum fundet. AI processing vil automatisk tilføje rum, eller tilføj manuelt.
            </div>
          ) : (
            <Table responsive hover>
              <thead>
                <tr>
                  <th>Rum</th>
                  <th>Type</th>
                  <th>Areal (m²)</th>
                  <th>Materiale</th>
                  <th>Pris/m²</th>
                  <th>Subtotal</th>
                  <th>Handlinger</th>
                </tr>
              </thead>
              <tbody>
                {state.rooms.map((room, index) => (
                  <tr key={room.id}>
                    <td>
                      <Form.Control
                        type="text"
                        value={room.name}
                        size="sm"
                        onChange={(e) => handleRoomUpdate(index, 'name', e.target.value)}
                      />
                    </td>
                    <td>
                      <Form.Control
                        type="text"
                        value={room.type}
                        size="sm"
                        onChange={(e) => handleRoomUpdate(index, 'type', e.target.value)}
                      />
                    </td>
                    <td>
                      <Form.Control
                        type="number"
                        value={room.area || 0}
                        size="sm"
                        style={{ width: '80px' }}
                        step="0.1"
                        onChange={(e) => handleRoomUpdate(index, 'area', parseFloat(e.target.value) || 0)}
                      />
                    </td>
                    <td style={{ width: '250px' }}>
                      {room.selectedMaterial ? (
                        <div>
                          <Badge bg="success" className="me-2">
                            {room.selectedMaterial.name}
                          </Badge>
                          <Button
                            variant="outline-primary"
                            size="sm"
                            onClick={() => {
                              setSelectedRoomIndex(index);
                              setShowMaterialSelector(true);
                            }}
                          >
                            Skift
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="outline-primary"
                          size="sm"
                          onClick={() => {
                            setSelectedRoomIndex(index);
                            setShowMaterialSelector(true);
                          }}
                        >
                          Vælg materiale
                        </Button>
                      )}
                    </td>
                    <td>
                      <Form.Control
                        type="number"
                        value={room.customPrice || parseFloat(room.selectedMaterial?.basePrice || '0')}
                        size="sm"
                        style={{ width: '100px' }}
                        onChange={(e) => handleRoomUpdate(index, 'customPrice', parseFloat(e.target.value) || 0)}
                        disabled={!room.selectedMaterial}
                      />
                    </td>
                    <td>
                      <strong>
                        {formatCurrency((room.area || 0) * (room.customPrice || parseFloat(room.selectedMaterial?.basePrice || '0')))}
                      </strong>
                    </td>
                    <td>
                      <Button
                        variant="outline-danger"
                        size="sm"
                        onClick={() => handleRemoveRoom(index)}
                      >
                        🗑️
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total</th>
                  <th></th>
                  <th>{calculateTotalArea()} m²</th>
                  <th colSpan={2}></th>
                  <th>{formatCurrency(calculateMaterialsTotal())}</th>
                  <th></th>
                </tr>
              </tfoot>
            </Table>
          )}
        </Card.Body>
      </Card>

      {/* Additional Costs */}
      <Card className="mb-4">
        <Card.Header>
          <h5 className="mb-0">Ekstra Omkostninger</h5>
        </Card.Header>
        <Card.Body>
          <Row className="g-3">
            <Col md={6}>
              <Form.Group>
                <Form.Label>Arbejdsløn (timer)</Form.Label>
                <Form.Control 
                  type="number" 
                  value={state.laborHours}
                  onChange={(e) => setState(prev => ({ ...prev, laborHours: parseFloat(e.target.value) || 0 }))}
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group>
                <Form.Label>Timepris (DKK)</Form.Label>
                <Form.Control 
                  type="number" 
                  value={state.laborRate}
                  onChange={(e) => setState(prev => ({ ...prev, laborRate: parseFloat(e.target.value) || 0 }))}
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group>
                <Form.Label>Transport (DKK)</Form.Label>
                <Form.Control 
                  type="number" 
                  value={state.transportCost}
                  onChange={(e) => setState(prev => ({ ...prev, transportCost: parseFloat(e.target.value) || 0 }))}
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group>
                <Form.Label>Diverse materialer (DKK)</Form.Label>
                <Form.Control 
                  type="number" 
                  value={state.miscCosts}
                  onChange={(e) => setState(prev => ({ ...prev, miscCosts: parseFloat(e.target.value) || 0 }))}
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group>
                <Form.Label>Rabat (%)</Form.Label>
                <Form.Control 
                  type="number" 
                  min="0"
                  max="100"
                  value={state.discount}
                  onChange={(e) => setState(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 }))}
                />
              </Form.Group>
            </Col>
            <Col md={6}>
              <div className="mt-3">
                <strong>Arbejde total: {formatCurrency(calculateLaborTotal())}</strong>
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {/* Cost Summary */}
      <Card className="mb-4">
        <Card.Header>
          <h5 className="mb-0">Pris Oversigt</h5>
        </Card.Header>
        <Card.Body>
          <Table>
            <tbody>
              <tr>
                <td>Materialer:</td>
                <td className="text-end">{formatCurrency(calculateMaterialsTotal())}</td>
              </tr>
              <tr>
                <td>Arbejde:</td>
                <td className="text-end">{formatCurrency(calculateLaborTotal())}</td>
              </tr>
              <tr>
                <td>Transport:</td>
                <td className="text-end">{formatCurrency(state.transportCost)}</td>
              </tr>
              <tr>
                <td>Diverse:</td>
                <td className="text-end">{formatCurrency(state.miscCosts)}</td>
              </tr>
              <tr>
                <td><strong>Subtotal:</strong></td>
                <td className="text-end"><strong>{formatCurrency(calculateSubtotal())}</strong></td>
              </tr>
              {state.discount > 0 && (
                <tr>
                  <td>Rabat ({state.discount}%):</td>
                  <td className="text-end text-danger">-{formatCurrency(calculateDiscount())}</td>
                </tr>
              )}
              <tr className="table-active">
                <td><strong>Total:</strong></td>
                <td className="text-end"><strong>{formatCurrency(calculateTotal())}</strong></td>
              </tr>
            </tbody>
          </Table>
        </Card.Body>
      </Card>

      {/* Actions */}
      <div className="d-flex justify-content-between">
        <div className="d-flex gap-2">
          <Button 
            variant="outline-secondary"
            onClick={handleSaveEstimate}
            disabled={loading || state.rooms.length === 0}
          >
            {loading ? (
              <>
                <Spinner as="span" animation="border" size="sm" className="me-2" />
                Gemmer...
              </>
            ) : (
              <>
                💾 Gem estimat
              </>
            )}
          </Button>
          {state.currentEstimate && (
            <Badge bg="success" className="d-flex align-items-center">
              Estimat gemt: {state.currentEstimate.estimateNumber}
            </Badge>
          )}
        </div>
        <div className="d-flex gap-2">
          <Button 
            variant="primary" 
            size="lg"
            onClick={() => setShowQuoteModal(true)}
            disabled={state.rooms.length === 0 || calculateTotal() === 0}
          >
            📄 Generer Tilbud PDF
          </Button>
        </div>
      </div>

      {/* Material Selector Modal */}
      <MaterialSelector
        show={showMaterialSelector}
        onHide={() => {
          setShowMaterialSelector(false);
          setSelectedRoomIndex(null);
        }}
        onSelect={handleSelectMaterial}
      />

      {/* Quote Generation Modal */}
      <QuoteGenerationModal
        show={showQuoteModal}
        onHide={() => setShowQuoteModal(false)}
        projectId={getProjectId() || ''}
        totalAmount={calculateTotal()}
      />
    </div>
  );
}